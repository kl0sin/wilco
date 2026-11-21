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
  type Updateable,
  sql,
} from 'kysely';
import * as z from 'zod';
import { allowed, type IssueSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import {
  drifted,
  projectIdIs,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import { containsPattern, prefixPattern } from '../db/like.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, isApiError, validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { actorColumns, json } from './history-rows.js';
import { parseIssueKey } from './issue-key.js';
import {
  inBacklog,
  lockProject,
  orgZone,
  settleIn,
  settleSprints,
  stillMay,
  today,
} from './sprint-settle.js';
import { applyTransition, moveRefusals, reachableFrom } from './transition-step.js';

const refuse = {
  forbidden,
  idConflict: () => apiError(409, 'id_conflict', 'This id is already used.'),
  invalidCursor: () => apiError(400, 'invalid_cursor', 'The cursor is not valid.'),
  issueNotFound: () => apiError(404, 'issue_not_found', 'Issue not found'),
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
  sprint?: 'backlog' | number | undefined; // the backlog (decision 18) or one sprint by number; needs projectKey
  open?: boolean | undefined; // true: not done; false: done (resolved_at, M3's invariant: never a status name)
  resolvedSince?: string | undefined; // a YYYY-MM-DD day of the organisation: done on or after it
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

// With PlanningService and the sprint settle (sprint-settle.ts), the writers of `issue` and `issue_event`: every command checks permission, applies the change and writes its history in one transaction.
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
    // Hidden or missing: 404, not recorded. Readable without the right (a Viewer): 403, recorded (decision 23).
    const project = await readableProject(this.db, access, projectKey);
    const projectVisibility = project.visibility;
    if (
      !allowed(
        access.ability,
        'create',
        subject('Issue', { id: input.id ?? 'new', projectId: project.id, projectVisibility }),
      )
    ) {
      await this.audit.record({
        action: 'issue_created',
        outcome: 'denied',
        ...byCaller(caller),
        target: { type: 'project', id: project.id },
        details: { key: project.key },
      });
      throw refuse.forbidden();
    }

    return this.db.transaction().execute(async (trx) => {
      // Every create and every move in the project waits for the one before it: the number, the rank and the repeat check rely on it (decision 37).
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      // Asked again on the row as it is now: a project made private while this waited is a missing one, a lost right a plain 403.
      stillMay(access, locked, 'read');
      if (
        !allowed(
          access.ability,
          'create',
          subject('Issue', {
            id: input.id ?? 'new',
            projectId: locked.id,
            projectVisibility: locked.visibility as Visibility,
          }),
        )
      )
        throw refuse.forbidden();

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

      const [type, assignee] = await Promise.all([
        input.typeId === undefined
          ? undefined
          : trx
              .selectFrom('issue_type')
              .select('id')
              .where('project_id', '=', project.id)
              .where('id', '=', input.typeId)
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
          .orderBy('position')
          .limit(1)
          .executeTakeFirstOrThrow(),
        trx
          .selectFrom('status')
          .select('id')
          .where('project_id', '=', project.id)
          .where('category', '=', 'todo')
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
    });
  }

  // Saves the fields that differ from what is stored, with one history row each, when `version` is still the stored one.
  async update(access: Access, issueKey: string, input: UpdateIssue): Promise<Issue> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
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

  // Moves the issue to a status the workflow reaches from its current one, with the resolution that status asks for, when `version` is still the stored one.
  async transition(access: Access, issueKey: string, input: TransitionIssue): Promise<Issue> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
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
        if (input.version !== current.version) throw refuse.versionConflict(current.version);
        await applyTransition(trx, caller, current, input);
        const loaded = await this.load(trx, idIs(current.id));
        if (!loaded) throw new Error('The issue just moved cannot be read back.');
        return loaded.issue;
      }),
    );
  }

  // The start action (part B, decision 23): assigns the issue to the caller unless it is theirs and, from a to-do status, moves it to the first in-progress status the workflow reaches, writing both under one request with one new version. The board move's lock order (decision 11): the project, the caller, a due sprint settled, then the issue.
  async start(access: Access, issueKey: string): Promise<{ issue: Issue; changed: boolean }> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    // A hidden or missing project's issue is a missing issue, before the lock and after it (stillMay below); any other failure stays what it is.
    const missingIssue = (error: unknown): never => {
      throw isApiError(error, 'project_not_found') ? refuse.issueNotFound() : error;
    };
    const project = await readableProject(this.db, access, parsed.projectKey).catch(missingIssue);
    return this.audit
      .refusals(() =>
        this.db.transaction().execute(async (trx) => {
          const locked = await lockProject(trx, project.id);
          await stillActive(trx, access, project.id);
          // Before any issue is looked up, as the board move: a project made private meanwhile is a missing one, and a due sprint is settled first.
          stillMay(access, locked, 'read');
          await settleIn(trx, this.audit, project.id);
          const current = await trx
            .selectFrom('issue')
            // No join on the status: a transition that held this row (it takes no project lock) would leave the waiting row joined to its old status and lose the issue.
            .select(['id', 'project_id', 'status_id', 'resolution', 'assignee_id'])
            .where('project_id', '=', project.id)
            .where('number', '=', parsed.number)
            .where('deleted_at', 'is', null)
            .forNoKeyUpdate()
            .executeTakeFirst();
          if (!current) throw refuse.issueNotFound();
          const row = subject('Issue', {
            id: current.id,
            projectId: project.id,
            projectVisibility: locked.visibility as Visibility,
          });
          for (const [action, audited] of [
            ['update', 'issue_updated'],
            ['transition', 'issue_transitioned'],
          ] as const)
            if (!allowed(access.ability, action, row))
              throw new Denied({
                action: audited,
                outcome: 'denied',
                ...byCaller(caller),
                target: { type: 'issue', id: current.id },
                details: { key },
              });
          // With M7 this line is live code: if (locked.archived_at !== null) throw projectArchived();
          const { category } = await trx
            .selectFrom('status')
            .select('category')
            .where('id', '=', current.status_id)
            .executeTakeFirstOrThrow();
          if (category === 'done')
            throw apiError(422, 'issue_done', `${key} is done. Reopen it first.`);
          // Never another person's issue (decision 23); a concurrent start that won meanwhile is named here too.
          if (current.assignee_id !== null && current.assignee_id !== caller.userId) {
            const holder = await trx
              .selectFrom('user')
              .select('name')
              .where('id', '=', current.assignee_id)
              .executeTakeFirst();
            const name = holder?.name ?? 'someone else';
            throw apiError(
              409,
              'issue_taken',
              `${key} is assigned to ${name}${name.endsWith('.') ? '' : '.'} Ask them, or reassign it first.`,
            );
          }
          const target =
            category === 'todo'
              ? await trx
                  .selectFrom('status')
                  .select('status.id')
                  .where('status.category', '=', 'in_progress')
                  .where(reachableFrom(current))
                  .orderBy('status.position')
                  .limit(1)
                  .executeTakeFirst()
              : undefined;
          if (category === 'todo' && !target) throw moveRefusals.transitionNotAllowed();
          // The caller may be assigned: they still read the project (stillMay above), which is findAssignee's rule.
          const assign = current.assignee_id !== caller.userId;
          if (assign) {
            await trx
              .updateTable('issue')
              .set((eb) => ({
                assignee_id: caller.userId,
                // applyTransition bumps the version when it runs; an assignment alone bumps it here, so the command adds one version.
                ...(target ? {} : { version: eb('version', '+', 1), updated_at: sql`now()` }),
              }))
              .where('id', '=', current.id)
              .execute();
            await trx
              .insertInto('issue_event')
              .values({
                ...actorColumns(caller),
                issue_id: current.id,
                project_id: project.id,
                kind: 'field_changed',
                field_key: 'assignee',
                old_value: json(current.assignee_id),
                new_value: json(caller.userId),
                old_display: null,
                new_display: null,
              })
              .execute();
          }
          if (target) await applyTransition(trx, caller, current, { toStatusId: target.id });
          const loaded = await this.load(trx, idIs(current.id));
          if (!loaded) throw new Error('The issue just started cannot be read back.');
          return { issue: loaded.issue, changed: assign || target !== undefined };
        }),
      )
      .catch(missingIssue);
  }

  // A key that is malformed, unknown, deleted, in a project the caller cannot see, or refused on the ability is not found. `db` is a caller's transaction when it reads back what it just wrote (the board move).
  async get(access: Access, issueKey: string, db: Kysely<DB> = this.db): Promise<Issue> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const loaded = await this.load(db, (eb) =>
      eb.and([
        eb('project.key', '=', parsed.projectKey),
        eb('issue.number', '=', parsed.number),
        eb('issue.project_id', 'in', visibleProjectIds(db, access)),
      ]),
    );
    if (!loaded || !allowed(access.ability, 'read', subject('Issue', { ...loaded.subject })))
      throw refuse.issueNotFound();
    return loaded.issue;
  }

  // Visible, not deleted issues matching every filter, `pageSize` a page, in `order`: one query for the issue list (REST, `rank`) and `search_issues` (MCP, `updated`), decision 44. The project check runs before any filter, so a filter cannot probe a hidden project. A read, not a write path. `db` is a caller's read transaction (the board reads its cards and panel from one snapshot); that caller has settled the sprints first, as a read-only transaction cannot.
  async search(
    access: Access,
    filter: IssueFilter,
    order: IssueOrder,
    cursor: string | undefined,
    pageSize: number,
    db: Kysely<DB> = this.db,
  ): Promise<IssueList> {
    // Decoded first, as before: a cursor that is not ours is 400 whatever the project.
    const afterRank =
      order === 'rank' && cursor !== undefined ? decodeListCursor(cursor) : undefined;
    const afterTime =
      order === 'updated' && cursor !== undefined ? decodeSearchCursor(cursor) : undefined;
    const { projectKey, statuses, category, assignees, types, priorities, labels } = filter;
    const { parentKey, updatedSince, text, sprint, open, resolvedSince } = filter;
    if (order === 'rank' && projectKey === undefined)
      throw new Error('The rank order is per project.');
    if (sprint !== undefined && projectKey === undefined)
      throw new Error('A sprint is per project.');
    const project =
      projectKey === undefined ? undefined : await readableProject(db, access, projectKey);
    // A sprint's list is a sprint read: sprints whose last day passed end first (decision 17).
    if (sprint !== undefined && project && !db.isTransaction)
      await settleSprints(db, this.audit, project.id);
    // A parent that cannot exist is a filter that matches nothing, not a lookup that fails.
    const parent = parentKey === undefined ? undefined : parseIssueKey(parentKey);
    if (parent === null) return { items: [], nextCursor: null };
    const assigned = assignees?.filter((id): id is string => id !== null) ?? [];
    const unassigned = assignees?.includes(null) ?? false;

    const done = sql<boolean>`(issue.resolved_at is not null)`;
    const time = utcMicroseconds('issue.updated_at');
    // Every list is one bound array, never `in ()` (decision 15). Names and labels match case-insensitively, lowered in SQL on both sides.
    const filtered = listRows(db)
      .innerJoin('project', 'project.id', 'issue.project_id')
      .select([
        'project.key as project_key',
        'issue.project_id',
        'project.visibility',
        'issue.rank',
        done.as('done'),
        time.as('time'),
      ])
      .where('issue.project_id', 'in', visibleProjectIds(db, access))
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
      .$if(open !== undefined, (query) =>
        query.where('issue.resolved_at', open ? 'is' : 'is not', null),
      )
      .$if(resolvedSince !== undefined, (query) =>
        query.where(
          sql<SqlBool>`(issue.resolved_at at time zone ${orgZone})::date >= ${resolvedSince}::date`,
        ),
      )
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
            .where('parent.project_id', 'in', visibleProjectIds(db, access)),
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
      )
      .$if(sprint === 'backlog', (query) => query.where(inBacklog))
      .$if(typeof sprint === 'number', (query) =>
        query.where(
          // Uncorrelated, so it runs once and the list walks `issue_sprint_list` (a correlated one is asked per row of the project).
          sql<SqlBool>`issue.sprint_id = (select s.id from sprint s where s.project_id = ${project?.id ?? null}::uuid and s.number = ${sprint})`,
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
      // The open sprint only: an issue of an ended sprint, or of one whose last day passed and is not settled yet, is in the backlog (decision 24).
      .leftJoin('sprint', (join) =>
        join
          .onRef('sprint.id', '=', 'issue.sprint_id')
          .on('sprint.ended_at', 'is', null)
          .on(sql<SqlBool>`sprint.end_date >= ${today}`),
      )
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
        'sprint.number as sprint_number',
        'sprint.name as sprint_name',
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
        sprint:
          row.sprint_number === null || row.sprint_name === null
            ? null
            : { number: row.sprint_number, name: row.sprint_name },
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
// Exported for a read that answers an empty page without a query (the board without a sprint): its cursor is refused the same.
export const decodeListCursor = (cursor: string) => decodeCursor(cursor, listCursor);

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

const idIs =
  (id: string): IssueCondition =>
  (eb) =>
    eb('issue.id', '=', id);

// Someone who can be assigned in the project: an active person who can read it (decision 24). Anyone else answers like an unknown id.
function findAssignee(trx: Kysely<DB>, userId: string, projectId: string) {
  return readersOf(trx, projectIdIs(trx, projectId))
    .where('user.id', '=', userId)
    .executeTakeFirst();
}
