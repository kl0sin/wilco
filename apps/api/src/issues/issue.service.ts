import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CreateIssue,
  type HistoryChange,
  type HistoryPage,
  type Issue,
  type IssueList,
  type IssueListItem,
  LABELS_CAP,
  type TransitionIssue,
  type IssueType,
  type Priority,
  type Size,
  type StatusCategory,
  type UpdateIssue,
  type Via,
  type Visibility,
} from '@wilco/contracts';
import { generateKeyBetween } from 'fractional-indexing';
import {
  type ExpressionBuilder,
  type Expression,
  type Insertable,
  type Kysely,
  type SqlBool,
  type Transaction,
  type Updateable,
  sql,
} from 'kysely';
import * as z from 'zod';
import { allowed, type IssueSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller } from '../access/caller.js';
import { stillActive } from '../access/still-active.js';
import {
  drifted,
  lockVisibleProject,
  projectIdIs,
  projectNotFound,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import { containsPattern, prefixPattern } from '../db/like.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';
import { parseIssueKey } from './issue-key.js';

const refuse = {
  forbidden,
  // One definition of the body, the settings commands' (decision 30).
  archived: settingsError.archived,
  idConflict: () => apiError(409, 'id_conflict', 'This id is already used.'),
  invalidCursor: () => apiError(400, 'invalid_cursor', 'The cursor is not valid.'),
  issueNotFound: () => apiError(404, 'issue_not_found', 'Issue not found'),
  resolutionInvalid: () =>
    apiError(422, 'resolution_invalid', 'This resolution is not offered by this status.'),
  resolutionRequired: () => apiError(422, 'resolution_required', 'This status needs a resolution.'),
  sameStatus: () => apiError(409, 'same_status', 'The issue is already in this status.'),
  transitionNotAllowed: () =>
    apiError(422, 'transition_not_allowed', 'This move is not allowed by the workflow.'),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This issue has changed since you loaded it.', { version }),
};

type IssueTables = DB & {
  type: DB['issue_type'];
  reporter: DB['user'];
  assignee: DB['user'];
};
type IssueCondition = (
  eb: ExpressionBuilder<
    IssueTables,
    'issue' | 'project' | 'type' | 'status' | 'reporter' | 'assignee'
  >,
) => Expression<SqlBool>;
// The answer, and the row `get` checks the ability on.
type Loaded = { issue: Issue; subject: IssueSubject };

// The filters of `search`: any of a list's values (OR), every field combined with AND (decision 44). An absent list is no filter; the contracts never send an empty one. `| undefined` on every field: callers hand parsed arguments over as they are.
export type IssueFilter = {
  projectKey?: string | undefined;
  statuses?: readonly string[] | undefined; // status names, case-insensitive
  category?: StatusCategory | undefined;
  assignees?: readonly (string | null)[] | undefined; // ids; null: unassigned
  types?: readonly string[] | undefined; // type names, case-insensitive
  priorities?: readonly Priority[] | undefined;
  labels?: readonly string[] | undefined; // case-insensitive
  parentKey?: string | undefined;
  updatedSince?: string | undefined;
  text?: string | undefined; // part of the title, or the start of the key
};
// `rank`: open issues first, each group by rank, in one project: the issue list's order, so a filter removes rows and never reorders them. `updated`: most recently changed first (MCP). Each has its own cursor shape, so a cursor of the other order is 400 `invalid_cursor`.
export type IssueOrder = 'rank' | 'updated';
export const SEARCH_PAGE = 25;

// "me" is the caller (a shared link means its viewer; for a token, its owner); anything else is passed on as it is, for the service to check. The one place that reads "me", for the filters and the write tools alike (decision 44).
export function resolveMe<T extends string | null | undefined>(
  access: Access,
  word: T,
): T | string {
  return word === 'me' ? access.caller.userId : word;
}

// The assignee words of REST and MCP as the filter's ids: "none" is unassigned (null).
export function assigneeIds(access: Access, words: readonly string[]): (string | null)[] {
  return words.map((word) => (word === 'none' ? null : resolveMe(access, word)));
}

const isPrimaryKeyClash = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505' &&
  'constraint' in error &&
  error.constraint === 'issue_pkey';

// The only writer of `issue` and `issue_event`: every command checks permission, applies the change and writes its history in one transaction.
@Injectable()
export class IssueService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async create(
    access: Access,
    projectKey: string,
    input: CreateIssue,
  ): Promise<{ issue: Issue; created: boolean }> {
    const { caller } = access;
    // Hidden or missing: 404, not recorded.
    const project = await readableProject(this.db, access, projectKey);

    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // Every create in the project waits for the one before it: the number, the rank and the repeat check rely on it. It also waits for a settings command, which holds the row FOR UPDATE, and reads what that committed (decision 4): the archive and the visibility.
        const locked = await trx
          .selectFrom('project')
          .select(['id', 'archived_at', 'visibility'])
          .where('id', '=', project.id)
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        await stillActive(trx, access, project.id);
        // Checked on the row as locked, in code: a filter in the locked select would still see the visibility of before the wait. No longer readable: 404, not recorded. Readable without the right (a Viewer): 403, recorded (decision 23).
        const projectVisibility = locked.visibility as Visibility;
        if (
          !allowed(
            access.ability,
            'read',
            subject('Project', { id: project.id, visibility: projectVisibility }),
          )
        )
          throw projectNotFound();
        if (
          !allowed(
            access.ability,
            'create',
            subject('Issue', { id: input.id ?? 'new', projectId: project.id, projectVisibility }),
          )
        )
          throw new Denied({
            action: 'issue_created',
            outcome: 'denied',
            ...byCaller(caller),
            target: { type: 'project', id: project.id },
            details: { key: project.key },
          });

        if (input.id !== undefined) {
          // Not through `visibleProjectIds`, on purpose: an id used in any project is a clash, and the 409 says nothing about where.
          const used = await trx
            .selectFrom('issue')
            .select('project_id')
            .where('id', '=', input.id)
            .executeTakeFirst();
          if (used) {
            const mine =
              used.project_id === project.id &&
              (await trx
                .selectFrom('issue_event')
                .select('id')
                .where('issue_id', '=', input.id)
                .where('kind', '=', 'created')
                .where('actor_id', '=', caller.userId)
                .executeTakeFirst());
            const repeat = mine ? await this.load(trx, idIs(input.id)) : undefined;
            if (!repeat) throw refuse.idConflict();
            return { issue: repeat.issue, created: false };
          }
        }
        // After the repeat: a create that committed just before the archive and is retried gets its issue back (decision 17).
        if (locked.archived_at !== null) throw refuse.archived();

        const [type, assignee] = await Promise.all([
          input.typeId === undefined
            ? undefined
            : trx
                .selectFrom('issue_type')
                .select('id')
                .where('project_id', '=', project.id)
                .where('id', '=', input.typeId)
                .where('retired_at', 'is', null)
                .executeTakeFirst(),
          input.assigneeId == null ? undefined : findAssignee(trx, input.assigneeId, project.id),
        ]);
        const fields: Record<string, string> = {};
        if (input.typeId !== undefined && !type) fields.typeId = 'unknown';
        if (input.assigneeId != null && !assignee) fields.assigneeId = 'unknown';
        if (Object.keys(fields).length > 0) throw validationFailed(fields);

        const [defaultType, defaultStatus] = await Promise.all([
          trx
            .selectFrom('issue_type')
            .select('id')
            .where('project_id', '=', project.id)
            .where('level', '=', 'standard')
            .where('retired_at', 'is', null)
            .orderBy('position')
            .limit(1)
            .executeTakeFirstOrThrow(),
          trx
            .selectFrom('status')
            .select('id')
            .where('project_id', '=', project.id)
            .where('category', '=', 'todo')
            .where('retired_at', 'is', null)
            .orderBy('position')
            .limit(1)
            .executeTakeFirstOrThrow(),
        ]);

        const { number } = await trx
          .updateTable('project')
          .set((eb) => ({ next_issue_number: eb('next_issue_number', '+', 1) }))
          .where('id', '=', project.id)
          .returning(sql<number>`next_issue_number - 1`.as('number'))
          .executeTakeFirstOrThrow();
        // `rank` is collate "C", so this is the highest key byte by byte.
        const last = await trx
          .selectFrom('issue')
          .select('rank')
          .where('project_id', '=', project.id)
          .orderBy('rank', 'desc')
          .limit(1)
          .executeTakeFirst();

        const issueId = await trx
          .insertInto('issue')
          .values({
            ...(input.id === undefined ? {} : { id: input.id }),
            project_id: project.id,
            number,
            type_id: input.typeId ?? defaultType.id,
            status_id: defaultStatus.id,
            title: input.title,
            description: input.description ?? '',
            assignee_id: input.assigneeId ?? null,
            reporter_id: caller.userId,
            priority: input.priority ?? 'medium',
            labels: [...new Set(input.labels ?? [])],
            size: input.size ?? null,
            rank: generateKeyBetween(last?.rank ?? null, null),
            created_via: caller.via,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
          .then(
            (row) => row.id,
            (error: unknown) => {
              // The same id created at this moment in another project, which this project's lock does not hold back.
              throw isPrimaryKeyClash(error) ? refuse.idConflict() : error;
            },
          );
        // No id and no time: the database numbers the row and the trigger stamps the transaction's now().
        await trx
          .insertInto('issue_event')
          .values({
            ...actorColumns(caller),
            issue_id: issueId,
            project_id: project.id,
            kind: 'created',
          })
          .execute();
        const loaded = await this.load(trx, idIs(issueId));
        if (!loaded) throw new Error('The issue just created cannot be read back.');
        return { issue: loaded.issue, created: true };
      }),
    );
  }

  // Saves the fields that differ from what is stored, with one history row each, when `version` is still the stored one.
  async update(access: Access, issueKey: string, input: UpdateIssue): Promise<Issue> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // FOR KEY SHARE before the issue row (decision 4): it waits for a settings command, never for another issue command; the issue query below checks visibility again after the wait.
        const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
        if (!project) throw refuse.issueNotFound();
        const current = await trx
          .selectFrom('issue')
          .innerJoin('project', 'project.id', 'issue.project_id')
          // No join on the type: an edit that waited for this lock would recheck the new type_id against the old type row and lose the issue.
          .select([
            'issue.id',
            'issue.project_id',
            'project.visibility',
            'issue.version',
            'issue.title',
            'issue.description',
            'issue.type_id',
            'issue.assignee_id',
            'issue.priority',
            'issue.labels',
            'issue.size',
          ])
          .where('issue.project_id', '=', project.id)
          .where('project.key', '=', parsed.projectKey)
          .where('issue.number', '=', parsed.number)
          .where('issue.deleted_at', 'is', null)
          .where('issue.project_id', 'in', visibleProjectIds(trx, access))
          .forNoKeyUpdate('issue')
          .executeTakeFirst();
        if (!current) throw refuse.issueNotFound();
        await stillActive(trx, access, current.project_id);
        const issueSubject = {
          id: current.id,
          projectId: current.project_id,
          projectVisibility: current.visibility as Visibility,
        };
        if (!allowed(access.ability, 'update', subject('Issue', issueSubject)))
          throw new Denied({
            action: 'issue_updated',
            outcome: 'denied',
            ...byCaller(caller),
            target: { type: 'issue', id: current.id },
            details: { key },
          });
        // After the ability, so a Viewer's refusal is still recorded; before the version, so a stale version on an archived project says archived.
        if (project.archived_at !== null) throw refuse.archived();
        if (input.version !== current.version) throw refuse.versionConflict(current.version);

        const differs = <T>(sent: T | undefined, stored: T): sent is T =>
          sent !== undefined && sent !== stored;
        const labels = input.labels === undefined ? undefined : [...new Set(input.labels)];
        const labelsDiffer =
          labels !== undefined &&
          (labels.length !== current.labels.length ||
            labels.some((label, index) => label !== current.labels[index]));

        // Checked only when they change, so a stored value is never refused.
        const newType = differs(input.typeId, current.type_id) ? input.typeId : undefined;
        const newAssignee = differs(input.assigneeId, current.assignee_id)
          ? input.assigneeId
          : undefined;
        const [type, assignee] = await Promise.all([
          newType !== undefined
            ? trx
                .selectFrom('issue_type')
                .select(['id', 'name'])
                .where('project_id', '=', current.project_id)
                .where('id', '=', newType)
                .where('retired_at', 'is', null)
                .executeTakeFirst()
            : undefined,
          newAssignee == null ? undefined : findAssignee(trx, newAssignee, current.project_id),
        ]);
        const fields: Record<string, string> = {};
        if (newType !== undefined && !type) fields.typeId = 'unknown';
        if (newAssignee != null && !assignee) fields.assigneeId = 'unknown';
        if (Object.keys(fields).length > 0) throw validationFailed(fields);

        // In the fixed order of decision 10: values as JSON, SQL null where there is none.
        const changes: Pick<
          Insertable<DB['issue_event']>,
          'field_key' | 'old_value' | 'new_value' | 'old_display' | 'new_display'
        >[] = [];
        const set: Updateable<DB['issue']> = {};
        const change = (
          field: string,
          [before, after]: [unknown, unknown],
          [oldDisplay, newDisplay]: [string | null, string | null],
        ) =>
          changes.push({
            field_key: field,
            old_value: json(before),
            new_value: json(after),
            old_display: oldDisplay,
            new_display: newDisplay,
          });
        if (differs(input.title, current.title)) {
          change('title', [current.title, input.title], [current.title, input.title]);
          set.title = input.title;
        }
        if (differs(input.description, current.description)) {
          change('description', [current.description, input.description], [null, null]);
          set.description = input.description;
        }
        if (type) {
          const old = await trx
            .selectFrom('issue_type')
            .select('name')
            .where('id', '=', current.type_id)
            .executeTakeFirstOrThrow();
          change('type', [current.type_id, type.id], [old.name, type.name]);
          set.type_id = type.id;
        }
        if (differs(input.assigneeId, current.assignee_id)) {
          change('assignee', [current.assignee_id, input.assigneeId], [null, null]);
          set.assignee_id = input.assigneeId;
        }
        if (differs(input.priority, current.priority)) {
          change(
            'priority',
            [current.priority, input.priority],
            [current.priority, input.priority],
          );
          set.priority = input.priority;
        }
        if (labelsDiffer) {
          change(
            'labels',
            [current.labels, labels],
            [current.labels.join(', '), labels.join(', ')],
          );
          set.labels = labels;
        }
        if (differs(input.size, current.size)) {
          change('size', [current.size, input.size], [current.size, input.size]);
          set.size = input.size;
        }

        if (changes.length > 0) {
          await trx
            .updateTable('issue')
            .set((eb) => ({ ...set, version: eb('version', '+', 1), updated_at: sql`now()` }))
            .where('id', '=', current.id)
            .execute();
          await trx
            .insertInto('issue_event')
            .values(
              changes.map((row) => ({
                ...actorColumns(caller),
                ...row,
                issue_id: current.id,
                project_id: current.project_id,
                kind: 'field_changed',
              })),
            )
            .execute();
        }
        const loaded = await this.load(trx, idIs(current.id));
        if (!loaded) throw new Error('The issue just updated cannot be read back.');
        return loaded.issue;
      }),
    );
  }

  // Decision 7: every live issue of a retired type moves to `to`, version + 1, with one field_changed row each under the caller's request, which the settings command's audit entry shares. The caller holds the project row FOR UPDATE, so no issue command runs in between. ponytail: one statement over every issue of the type; batch if measured slow.
  async retypeAll(
    trx: Transaction<DB>,
    caller: Caller,
    projectId: string,
    from: { id: string; name: string },
    to: { id: string; name: string },
  ): Promise<number> {
    const actor = actorColumns(caller);
    const { rows } = await sql<{ moved: number }>`
      with moved as (
        update issue set type_id = ${to.id}, version = version + 1, updated_at = now()
        where project_id = ${projectId} and type_id = ${from.id} and deleted_at is null
        returning id
      ), written as (
        insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta)
        select id, ${projectId}, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
          'field_changed', 'type', to_jsonb(${from.id}::text), to_jsonb(${to.id}::text), ${from.name}, ${to.name}, '{"reason":"type_retired"}'::jsonb
        from moved
      )
      select count(*)::int as moved from moved
    `.execute(trx);
    return rows[0]?.moved ?? 0;
  }

  // Decision 7: every live issue in a retired status moves to `to`, version + 1: the resolution as a transition sets it (null unless given), resolved_at set on entering done, cleared on leaving it, kept between two done statuses (M3 decision 11). One transitioned row each (meta reason status_retired) and a field_changed resolution row where the resolution changes, under the caller's request. The workflow is bypassed on purpose: an Admin's repair, not a person's move. ponytail: one statement over every issue of the status; batch if measured slow.
  async moveAllToStatus(
    trx: Transaction<DB>,
    caller: Caller,
    projectId: string,
    from: { id: string; name: string; category: StatusCategory },
    to: { id: string; name: string; category: StatusCategory },
    resolution: string | null,
  ): Promise<number> {
    const actor = actorColumns(caller);
    const resolvedAt =
      to.category !== 'done'
        ? sql`null`
        : from.category === 'done'
          ? sql`i.resolved_at`
          : sql`now()`;
    const { rows } = await sql<{ moved: number }>`
      with old as (
        select id, resolution from issue
        where project_id = ${projectId} and status_id = ${from.id} and deleted_at is null
      ), moved as (
        update issue i set status_id = ${to.id}, resolution = ${resolution}::text, resolved_at = ${resolvedAt}, version = i.version + 1, updated_at = now()
        from old where i.id = old.id
        returning i.id, old.resolution as old_resolution, i.resolution as new_resolution
      ), written as (
        -- One insert, sorted, so each issue's rows are numbered as a move's are: the status first, then the resolution (two inserts in one statement run in no set order).
        insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta)
        select moved.id, ${projectId}, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
          row.kind, row.field_key, row.old_value, row.new_value, row.old_display, row.new_display, row.meta
        from moved cross join lateral (values
          (1, 'transitioned', 'status', to_jsonb(${from.id}::text), to_jsonb(${to.id}::text), ${from.name}::text, ${to.name}::text, '{"reason":"status_retired"}'::jsonb),
          (2, 'field_changed', 'resolution', to_jsonb(moved.old_resolution), to_jsonb(moved.new_resolution), moved.old_resolution, moved.new_resolution, '{}'::jsonb)
        ) as row(n, kind, field_key, old_value, new_value, old_display, new_display, meta)
        where row.n = 1 or moved.old_resolution is distinct from moved.new_resolution
        order by moved.id, row.n
      )
      select count(*)::int as moved from moved
    `.execute(trx);
    return rows[0]?.moved ?? 0;
  }

  // Moves the issue to a status the workflow reaches from its current one, with the resolution that status asks for, when `version` is still the stored one.
  async transition(access: Access, issueKey: string, input: TransitionIssue): Promise<Issue> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // FOR KEY SHARE before the issue row (decision 4): it waits for a settings command, never for another issue command; the issue query below checks visibility again after the wait.
        const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
        if (!project) throw refuse.issueNotFound();
        const current = await trx
          .selectFrom('issue')
          .innerJoin('project', 'project.id', 'issue.project_id')
          // No join on the status: a move that waited for this lock would recheck the new status_id against the old status row and lose the issue.
          .select([
            'issue.id',
            'issue.project_id',
            'project.visibility',
            'issue.version',
            'issue.status_id',
            'issue.resolution',
          ])
          .where('issue.project_id', '=', project.id)
          .where('project.key', '=', parsed.projectKey)
          .where('issue.number', '=', parsed.number)
          .where('issue.deleted_at', 'is', null)
          .where('issue.project_id', 'in', visibleProjectIds(trx, access))
          .forNoKeyUpdate('issue')
          .executeTakeFirst();
        if (!current) throw refuse.issueNotFound();
        await stillActive(trx, access, current.project_id);
        const issueSubject = {
          id: current.id,
          projectId: current.project_id,
          projectVisibility: current.visibility as Visibility,
        };
        if (!allowed(access.ability, 'transition', subject('Issue', issueSubject)))
          throw new Denied({
            action: 'issue_transitioned',
            outcome: 'denied',
            ...byCaller(caller),
            target: { type: 'issue', id: current.id },
            details: { key },
          });
        // After the ability, so a Viewer's refusal is still recorded; before the version, so a stale version on an archived project says archived.
        if (project.archived_at !== null) throw refuse.archived();
        if (input.version !== current.version) throw refuse.versionConflict(current.version);
        if (input.toStatusId === current.status_id) throw refuse.sameStatus();
        const from = await trx
          .selectFrom('status')
          .select(['name', 'category'])
          .where('id', '=', current.status_id)
          .executeTakeFirstOrThrow();

        // A status of this project that a transition leads to, from any status or from the current one.
        const target = await trx
          .selectFrom('status')
          .select(['status.id', 'status.name', 'status.category', 'status.resolutions'])
          .where('status.id', '=', input.toStatusId)
          .where('status.project_id', '=', current.project_id)
          .where('status.retired_at', 'is', null)
          .where((eb) =>
            eb.exists(
              eb
                .selectFrom('workflow_transition as t')
                .select('t.id')
                .where('t.project_id', '=', current.project_id)
                .whereRef('t.to_status_id', '=', 'status.id')
                .where((inner) =>
                  inner.or([
                    inner('t.from_status_id', 'is', null),
                    inner('t.from_status_id', '=', current.status_id),
                  ]),
                ),
            ),
          )
          .executeTakeFirst();
        if (!target) throw refuse.transitionNotAllowed();
        if (target.resolutions.length > 0 && input.resolution === undefined)
          throw refuse.resolutionRequired();
        if (input.resolution !== undefined && !target.resolutions.includes(input.resolution))
          throw refuse.resolutionInvalid();
        const resolution = input.resolution ?? null;
        const done = target.category === 'done';

        await trx
          .updateTable('issue')
          .set((eb) => ({
            status_id: target.id,
            resolution,
            // Set on entering the done category, cleared on leaving it, untouched between two done statuses.
            ...(done && from.category === 'done'
              ? {}
              : { resolved_at: done ? sql<Date>`now()` : null }),
            version: eb('version', '+', 1),
            updated_at: sql`now()`,
          }))
          .where('id', '=', current.id)
          .execute();
        const by = {
          ...actorColumns(caller),
          issue_id: current.id,
          project_id: current.project_id,
        };
        await trx
          .insertInto('issue_event')
          .values([
            {
              ...by,
              kind: 'transitioned',
              field_key: 'status',
              old_value: json(current.status_id),
              new_value: json(target.id),
              old_display: from.name,
              new_display: target.name,
              meta: JSON.stringify(input.note === undefined ? {} : { note: input.note }),
            },
            ...(resolution === current.resolution
              ? []
              : [
                  {
                    ...by,
                    kind: 'field_changed',
                    field_key: 'resolution',
                    old_value: json(current.resolution),
                    new_value: json(resolution),
                    old_display: current.resolution,
                    new_display: resolution,
                  },
                ]),
          ])
          .execute();
        const loaded = await this.load(trx, idIs(current.id));
        if (!loaded) throw new Error('The issue just moved cannot be read back.');
        return loaded.issue;
      }),
    );
  }

  // A key that is malformed, unknown, deleted, in a project the caller cannot see, or refused on the ability is not found.
  async get(access: Access, issueKey: string): Promise<Issue> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const loaded = await this.load(this.db, (eb) =>
      eb.and([
        eb('project.key', '=', parsed.projectKey),
        eb('issue.number', '=', parsed.number),
        eb('issue.project_id', 'in', visibleProjectIds(this.db, access)),
      ]),
    );
    if (!loaded || !allowed(access.ability, 'read', subject('Issue', { ...loaded.subject })))
      throw refuse.issueNotFound();
    return loaded.issue;
  }

  // Visible, not deleted issues matching every filter, `pageSize` a page, in `order`: one query for the issue list (REST, `rank`) and `search_issues` (MCP, `updated`), decision 44. The project check runs before any filter, so a filter cannot probe a hidden project. A read, not a write path.
  async search(
    access: Access,
    filter: IssueFilter,
    order: IssueOrder,
    cursor: string | undefined,
    pageSize: number,
  ): Promise<IssueList> {
    // Decoded first, as before: a cursor that is not ours is 400 whatever the project.
    const afterRank =
      order === 'rank' && cursor !== undefined ? decodeListCursor(cursor) : undefined;
    const afterTime =
      order === 'updated' && cursor !== undefined ? decodeSearchCursor(cursor) : undefined;
    const { projectKey, statuses, category, assignees, types, priorities, labels } = filter;
    const { parentKey, updatedSince, text } = filter;
    if (order === 'rank' && projectKey === undefined)
      throw new Error('The rank order is per project.');
    const project =
      projectKey === undefined ? undefined : await readableProject(this.db, access, projectKey);
    // A parent that cannot exist is a filter that matches nothing, not a lookup that fails.
    const parent = parentKey === undefined ? undefined : parseIssueKey(parentKey);
    if (parent === null) return { items: [], nextCursor: null };
    const assigned = assignees?.filter((id): id is string => id !== null) ?? [];
    const unassigned = assignees?.includes(null) ?? false;

    const done = sql<boolean>`(issue.resolved_at is not null)`;
    const time = utcMicroseconds('issue.updated_at');
    // Every list is one bound array, never `in ()` (decision 15). Names and labels match case-insensitively, lowered in SQL on both sides.
    const filtered = listRows(this.db)
      .innerJoin('project', 'project.id', 'issue.project_id')
      .select([
        'project.key as project_key',
        'issue.project_id',
        'project.visibility',
        'issue.rank',
        done.as('done'),
        time.as('time'),
      ])
      .where('issue.project_id', 'in', visibleProjectIds(this.db, access))
      .where('issue.deleted_at', 'is', null)
      .$if(project !== undefined, (query) =>
        query.where('issue.project_id', '=', project?.id ?? ''),
      )
      .$if(statuses !== undefined, (query) =>
        query.where(
          sql<SqlBool>`lower(status.name) in (select lower(v) from unnest(${statuses}::text[]) as v)`,
        ),
      )
      .$if(category !== undefined, (query) => query.where('status.category', '=', category ?? ''))
      .$if(assignees !== undefined, (query) =>
        query.where(
          sql<SqlBool>`(issue.assignee_id = any(${assigned}::uuid[]) or (${unassigned}::boolean and issue.assignee_id is null))`,
        ),
      )
      .$if(types !== undefined, (query) =>
        query.where(
          sql<SqlBool>`lower(type.name) in (select lower(v) from unnest(${types}::text[]) as v)`,
        ),
      )
      .$if(priorities !== undefined, (query) =>
        query.where(sql<SqlBool>`issue.priority = any(${priorities}::text[])`),
      )
      .$if(labels !== undefined, (query) =>
        query.where(
          sql<SqlBool>`exists (select from unnest(issue.labels) as l(name) where lower(l.name) in (select lower(v) from unnest(${labels}::text[]) as v))`,
        ),
      )
      // The parent must be visible too: a hidden one matches nothing, as a missing one does.
      .$if(parent !== undefined, (query) =>
        query.where('issue.parent_id', 'in', (eb) =>
          eb
            .selectFrom('issue as parent')
            .innerJoin('project as parent_project', 'parent_project.id', 'parent.project_id')
            .select('parent.id')
            .where('parent_project.key', '=', parent?.projectKey ?? '')
            .where('parent.number', '=', parent?.number ?? 0)
            .where('parent.deleted_at', 'is', null)
            .where('parent.project_id', 'in', visibleProjectIds(this.db, access)),
        ),
      )
      .$if(updatedSince !== undefined, (query) =>
        query.where(sql<SqlBool>`issue.updated_at >= ${updatedSince}::timestamptz`),
      )
      // Part of the title, or the start of the key ("FLT-4" finds FLT-4, FLT-40 …).
      .$if(text !== undefined, (query) =>
        query.where((eb) =>
          eb.or([
            eb('issue.title', 'ilike', containsPattern(text ?? '')),
            eb(
              sql<string>`project.key || '-' || issue.number`,
              'like',
              prefixPattern((text ?? '').toUpperCase()),
            ),
          ]),
        ),
      );
    // The rank order walks `issue_project_list` (migration 0006): the same expression and the same row comparison, so the planner stops after pageSize + 1 rows.
    const ordered =
      order === 'rank'
        ? filtered
            .$if(afterRank !== undefined, (query) =>
              query.where(
                sql<SqlBool>`(${done}, issue.rank) > (${afterRank?.[0]}, ${afterRank?.[1]})`,
              ),
            )
            .orderBy(done)
            .orderBy('issue.rank')
        : filtered
            .$if(afterTime !== undefined, (query) =>
              query.where(
                sql<SqlBool>`(issue.updated_at, issue.id) < (${afterTime?.[0]}::timestamptz, ${afterTime?.[1]}::uuid)`,
              ),
            )
            .orderBy('issue.updated_at', 'desc')
            .orderBy('issue.id', 'desc');
    const found = await ordered.limit(pageSize + 1).execute();

    // visibleProjectIds is the read rule in SQL (decision 14), so no row is refused here, pages are never short and the cursor never names a refused row (decisions 25, 26). A refusal means the two drifted: fail loudly.
    const page = found.slice(0, pageSize);
    for (const row of page)
      if (
        !allowed(
          access.ability,
          'read',
          subject('Issue', {
            id: row.id,
            projectId: row.project_id,
            projectVisibility: row.visibility as Visibility,
          }),
        )
      )
        throw drifted('issue', row.id);
    const last = page.at(-1);
    return {
      items: page.map((row) => toListItem(row, row.project_key)),
      nextCursor:
        found.length > pageSize && last
          ? encodeCursor(order === 'rank' ? [last.done, last.rank] : [last.time, last.id])
          : null,
    };
  }

  // The distinct labels of a readable project's live issues, each in its most common spelling, sorted case-insensitively, at most LABELS_CAP (decision 46). ponytail: one pass over the project's live rows, a seq scan with or without `issue_project_list` (18 ms at 100k issues, measured); a labels table if it is measured slow.
  async labels(access: Access, projectKey: string): Promise<string[]> {
    const project = await readableProject(this.db, access, projectKey);
    const { rows } = await sql<{ label: string }>`
      select spelling as label from (
        select lower(name) as folded, (array_agg(name order by uses desc, name collate "C"))[1] as spelling
        from (
          select l.name, count(*) as uses
          from issue i cross join lateral unnest(i.labels) as l(name)
          where i.project_id = ${project.id} and i.deleted_at is null
          group by l.name
        ) counted
        group by lower(name)
      ) labels
      order by folded, spelling
      limit ${LABELS_CAP}
    `.execute(this.db);
    return rows.map((row) => row.label);
  }

  // A page of the issue's history in whole entries (the rows of one command), newest first.
  async history(
    access: Access,
    issueKey: string,
    cursor: string | undefined,
  ): Promise<HistoryPage> {
    const after = cursor === undefined ? undefined : decodeHistoryCursor(cursor);
    const { id: issueId } = await this.get(access, issueKey);

    const time = utcMicroseconds('occurred_at');
    const groups = await this.db
      .selectFrom('issue_event')
      .select(['request_id', time.as('time'), sql<string>`max(id)::text`.as('last_id')])
      .where('issue_id', '=', issueId)
      .groupBy(['request_id', 'occurred_at'])
      .$if(after !== undefined, (query) =>
        query.having(
          sql<SqlBool>`(occurred_at, max(id)) < (${after?.[0]}::timestamptz, ${after?.[1]}::bigint)`,
        ),
      )
      .orderBy('occurred_at', 'desc')
      .orderBy(sql`max(id)`, 'desc')
      .limit(HISTORY_PAGE + 1)
      .execute();
    const page = groups.slice(0, HISTORY_PAGE);
    const last = page.at(-1);
    if (!last) return { items: [], nextCursor: null };

    const found = await this.db
      .selectFrom('issue_event')
      .select([
        'request_id',
        time.as('time'),
        'occurred_at',
        'actor_id',
        'via',
        'client_name',
        'kind',
        'field_key',
        'old_value',
        'new_value',
        'old_display',
        'new_display',
        'meta',
      ])
      .where('issue_id', '=', issueId)
      .where(
        'request_id',
        'in',
        page.map((group) => group.request_id),
      )
      .orderBy('id')
      .execute();

    const ids = (field: string | null, value: unknown) =>
      field !== null && ID_FIELDS.has(field) && typeof value === 'string' ? value : null;
    const people = new Set<string>();
    for (const row of found) {
      if (row.actor_id !== null) people.add(row.actor_id);
      if (row.field_key === 'assignee')
        for (const value of [row.old_value, row.new_value])
          if (typeof value === 'string') people.add(value);
    }
    const persons = new Map(
      people.size === 0
        ? []
        : (
            await this.db
              .selectFrom('user')
              .select(['id', 'name', 'image'])
              .where('id', 'in', [...people])
              .execute()
          ).map((person) => [person.id, person]),
    );
    const nameOf = (id: string | null) => (id === null ? null : (persons.get(id)?.name ?? null));

    const items = page.map((group) => {
      const own = found.filter(
        (row) => row.request_id === group.request_id && row.time === group.time,
      );
      const first = own[0];
      if (!first) throw new Error('A history entry has no rows.');
      const actor = first.actor_id === null ? undefined : persons.get(first.actor_id);
      return {
        requestId: group.request_id,
        occurredAt: first.occurred_at.toISOString(),
        actor: actor ? { id: actor.id, name: actor.name, image: httpsImage(actor.image) } : null,
        via: first.via as Via,
        clientName: first.client_name,
        changes: own.map((row): HistoryChange => {
          const oldId = ids(row.field_key, row.old_value);
          const newId = ids(row.field_key, row.new_value);
          const assignee = row.field_key === 'assignee';
          const note = (row.meta as { note?: unknown } | null)?.note;
          return {
            kind: row.kind as HistoryChange['kind'],
            field: row.field_key,
            oldId,
            newId,
            oldDisplay: assignee ? nameOf(oldId) : row.old_display,
            newDisplay: assignee ? nameOf(newId) : row.new_display,
            ...(typeof note === 'string' ? { note } : {}),
          };
        }),
      };
    });
    return {
      items,
      nextCursor: groups.length > HISTORY_PAGE ? encodeCursor([last.time, last.last_id]) : null,
    };
  }

  // Every issue answer is built here, with the database or a transaction, for the one issue the condition picks.
  private async load(db: Kysely<DB>, where: IssueCondition): Promise<Loaded | undefined> {
    const row = await db
      .selectFrom('issue')
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
      .innerJoin('status', 'status.id', 'issue.status_id')
      .innerJoin('user as reporter', 'reporter.id', 'issue.reporter_id')
      .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
      .select([
        'issue.id',
        'issue.project_id',
        'issue.number',
        'issue.title',
        'issue.description',
        'issue.resolution',
        'issue.priority',
        'issue.labels',
        'issue.size',
        'issue.parent_id',
        'issue.version',
        'issue.created_via',
        'issue.created_at',
        'issue.updated_at',
        'issue.resolved_at',
        'project.key as project_key',
        'project.visibility',
        'type.id as type_id',
        'type.name as type_name',
        'type.icon as type_icon',
        'type.level as type_level',
        'status.id as status_id',
        'status.name as status_name',
        'status.category as status_category',
        'status.color as status_color',
        'status.resolutions as status_resolutions',
        'reporter.id as reporter_id',
        'reporter.name as reporter_name',
        'reporter.image as reporter_image',
        'assignee.id as assignee_id',
        'assignee.name as assignee_name',
        'assignee.image as assignee_image',
      ])
      .where('issue.deleted_at', 'is', null)
      .where(where)
      .executeTakeFirst();
    if (!row) return undefined;

    // The moves from the current status: from any status or from this one, never to itself, by the position of the target.
    const transitions = await db
      .selectFrom('workflow_transition as t')
      .innerJoin('status as target', 'target.id', 't.to_status_id')
      .select(['t.id', 't.name', 't.from_status_id', 't.to_status_id'])
      .where('t.project_id', '=', row.project_id)
      .where((eb) =>
        eb.or([eb('t.from_status_id', 'is', null), eb('t.from_status_id', '=', row.status_id)]),
      )
      .where('t.to_status_id', '!=', row.status_id)
      .where('target.retired_at', 'is', null)
      .orderBy('target.position')
      .orderBy('t.id')
      .execute();

    return {
      subject: {
        id: row.id,
        projectId: row.project_id,
        projectVisibility: row.visibility as Visibility,
      },
      issue: {
        id: row.id,
        key: `${row.project_key}-${row.number}`,
        projectKey: row.project_key,
        title: row.title,
        description: row.description,
        type: {
          id: row.type_id,
          name: row.type_name,
          icon: row.type_icon,
          level: row.type_level as IssueType['level'],
        },
        status: {
          id: row.status_id,
          name: row.status_name,
          category: row.status_category as Issue['status']['category'],
          color: row.status_color,
          resolutions: row.status_resolutions,
        },
        resolution: row.resolution,
        assignee:
          row.assignee_id === null
            ? null
            : {
                id: row.assignee_id,
                name: row.assignee_name ?? '',
                image: httpsImage(row.assignee_image),
              },
        reporter: {
          id: row.reporter_id,
          name: row.reporter_name,
          image: httpsImage(row.reporter_image),
        },
        priority: row.priority as Priority,
        labels: row.labels,
        size: row.size as Size | null,
        parentId: row.parent_id,
        version: row.version,
        createdVia: row.created_via as Via,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
        resolvedAt: row.resolved_at?.toISOString() ?? null,
        transitions: transitions.map((transition) => ({
          id: transition.id,
          name: transition.name,
          fromStatusId: transition.from_status_id,
          toStatusId: transition.to_status_id,
        })),
        customValues: {},
      },
    };
  }
}

const HISTORY_PAGE = 50;
// The history fields whose value is an id: the answer carries it as `oldId` and `newId`.
const ID_FIELDS = new Set(['status', 'type', 'assignee']);

// A cursor is opaque to clients: base64url of a JSON array.
const encodeCursor = (value: unknown[]): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

// Checked in full before a query sees it: whatever fails, `JSON.parse` included, is 400 `invalid_cursor`.
function decodeCursor<T>(cursor: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw refuse.invalidCursor();
  }
}

// `[done, rank]` of the last issue sent.
// No NUL: PostgreSQL refuses it in text.
const listCursor = z.tuple([z.boolean(), z.string().regex(/^[^\0]+$/)]);
const decodeListCursor = (cursor: string) => decodeCursor(cursor, listCursor);

// A column's time as PostgreSQL writes it, to the microsecond, in UTC: a JavaScript `Date` would cut it to milliseconds and skip rows. Cursors carry it.
const utcMicroseconds = (column: string) =>
  sql<string>`to_char(${sql.ref(column)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
// A time `utcMicroseconds` wrote. The round trip refuses what `Date` would roll over (30 February, 24:00) but PostgreSQL refuses.
const cursorTime = z
  .string()
  // Not the year 0000, which PostgreSQL refuses.
  .regex(/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/)
  .refine(
    (time) =>
      !Number.isNaN(Date.parse(time)) &&
      new Date(time).toISOString().slice(0, 19) === time.slice(0, 19),
  );

// `[occurredAt, lastId]` of the last entry sent: a time and a `bigint`.
const historyCursor = z.tuple([
  cursorTime,
  z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/)
    .refine((id) => BigInt(id) <= 9223372036854775807n),
]);
const decodeHistoryCursor = (cursor: string) => decodeCursor(cursor, historyCursor);

// `[updatedAt, id]` of the last issue `search` read.
const searchCursor = z.tuple([cursorTime, z.uuid()]);
const decodeSearchCursor = (cursor: string) => decodeCursor(cursor, searchCursor);

// The columns of an issue list row, for `list` and `search`, mapped by `toListItem` alone.
const listRows = (db: Kysely<DB>) =>
  db
    .selectFrom('issue')
    .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
    .innerJoin('status', 'status.id', 'issue.status_id')
    .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
    .select([
      'issue.id',
      'issue.number',
      'issue.title',
      'issue.priority',
      'issue.size',
      'issue.updated_at',
      'type.id as type_id',
      'type.name as type_name',
      'type.icon as type_icon',
      'type.level as type_level',
      'status.id as status_id',
      'status.name as status_name',
      'status.category as status_category',
      'status.color as status_color',
      'status.resolutions as status_resolutions',
      'assignee.id as assignee_id',
      'assignee.name as assignee_name',
      'assignee.image as assignee_image',
    ]);
type ListRow = Awaited<ReturnType<ReturnType<typeof listRows>['execute']>>[number];

function toListItem(row: ListRow, projectKey: string): IssueListItem {
  return {
    id: row.id,
    key: `${projectKey}-${row.number}`,
    title: row.title,
    type: {
      id: row.type_id,
      name: row.type_name,
      icon: row.type_icon,
      level: row.type_level as IssueType['level'],
    },
    status: {
      id: row.status_id,
      name: row.status_name,
      category: row.status_category as Issue['status']['category'],
      color: row.status_color,
      resolutions: row.status_resolutions,
    },
    assignee:
      row.assignee_id === null
        ? null
        : {
            id: row.assignee_id,
            name: row.assignee_name ?? '',
            image: httpsImage(row.assignee_image),
          },
    priority: row.priority as Priority,
    size: row.size as Size | null,
    updatedAt: row.updated_at.toISOString(),
  };
}

// A history value: JSON, and SQL null where there is none.
const json = (value: unknown) => (value === null ? null : JSON.stringify(value));

const idIs =
  (id: string): IssueCondition =>
  (eb) =>
    eb('issue.id', '=', id);

// The caller columns of a history row. No id and no time: the database numbers the row and the trigger stamps the transaction's now().
const actorColumns = (caller: Caller) => ({
  actor_kind: 'user',
  actor_id: caller.userId,
  via: caller.via,
  credential_kind: caller.credential.kind,
  credential_id: caller.credential.id,
  client_name: caller.clientName,
  request_id: caller.requestId,
});

// Someone who can be assigned in the project: an active person who can read it (decision 24). Anyone else answers like an unknown id.
function findAssignee(trx: Kysely<DB>, userId: string, projectId: string) {
  return readersOf(trx, projectIdIs(trx, projectId))
    .where('user.id', '=', userId)
    .executeTakeFirst();
}
