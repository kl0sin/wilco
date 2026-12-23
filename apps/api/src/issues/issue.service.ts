import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ActivityItem,
  type ActivityPage,
  type ActivityShow,
  type StatusUpdates,
  type CreateIssue,
  type CustomValue,
  type DeletedIssue,
  type DeletedIssueList,
  type Deletion,
  EPIC_COLORS,
  type EpicColor,
  type EpicRef,
  type EpicList,
  type EpicListQuery,
  type HistoryChange,
  type HistoryEntry,
  type HistoryPage,
  type Issue,
  type IssueList,
  type IssueSearch,
  LABELS_CAP,
  type TransitionIssue,
  type IssueType,
  type Priority,
  type ProjectKind,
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
  type RawBuilder,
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
import { epicBranchCount } from '../code/epic-branches.js';
import { KYSELY } from '../db/db.module.js';
import { containsPattern, prefixPattern } from '../db/like.js';
import type { DB, Json } from '../db/db.types.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { checkValue, displayOf, lowerIds, sameValue, UUID } from '../fields/custom-values.js';
import { apiError, forbidden, isApiError, validationFailed } from '../http/api-error.js';
import { bigintId, decodeCursor, encodeCursor } from '../http/cursor.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';
import { shownFields, toProjectField } from '../projects/project-detail.js';
import { commentNotFound, readComments } from './comment-rows.js';
import { actorColumns, json, peopleById } from './history-rows.js';
import { hasLiveChild, letGoOldChildren, liveParents, lockEpic, nextEpicColor } from './epics.js';
import { countingIdeas } from './delivers.js';
import { parseIssueKey } from './issue-key.js';
import { addedMentions, writeMentionRows } from './mention-rows.js';
import { bindToDescription, visibleAttachmentEvent } from './attachment.service.js';
import { fillLinks, visibleLinkEvent } from './link-rows.js';
import { childCounts, epicList, NO_CHILDREN } from './epic-rows.js';
import { epicRef, listRows, openSprint, toListItem, withEpic } from './list-rows.js';
import {
  inBacklog,
  lockProject,
  openIssue,
  orgZone,
  settleIn,
  settleSprints,
  stillMay,
} from './sprint-settle.js';
import { afterEnteredDone, afterLeftDone, tellRequests } from '../service/request-hooks.js';
import { issueRequest } from '../service/request-reads.js';

// A customer's request and its mark, or null for both on a team issue.
const requestOf = async (db: Kysely<DB>, access: Access, issueId: string) => {
  const found = await issueRequest(db, access, issueId);
  return { request: found?.request ?? null, customer: found?.mark ?? null };
};
import { applyTransition, moveRefusals, reachableFrom } from './transition-step.js';

// Also the board's: one body for an issue that is missing, hidden or of another project.
export const issueNotFound = () => apiError(404, 'issue_not_found', 'Issue not found');
// Also the comments': one body for an id already used, by an issue or a comment.
export const idConflict = () => apiError(409, 'id_conflict', 'This id is already used.');

const refuse = {
  forbidden,
  // One definition of the body, the settings commands' (decision 30).
  archived: settingsError.archived,
  idConflict,
  issueNotFound,
  projectImporting: () =>
    apiError(
      409,
      'project_importing',
      'This project is being imported and takes no new issues until the import ends.',
    ),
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
// The answer, and the row `get` checks the ability on; with `deleted`, who deleted it, when, and whether a restore can go ahead now.
type Loaded = {
  issue: Issue;
  subject: IssueSubject;
  deleted?: { deletion: Deletion; restorable: boolean };
};

// The filters of `search`: any of a list's values (OR), every field combined with AND (decision 44). An absent list is no filter; the contracts never send an empty one. `| undefined` on every field: callers hand parsed arguments over as they are.
export type IssueFilter = {
  projectKey?: string | undefined;
  statuses?: readonly string[] | undefined; // status names, case-insensitive
  category?: StatusCategory | undefined;
  assignees?: readonly (string | null)[] | undefined; // ids; null: unassigned
  types?: readonly string[] | undefined; // type names, case-insensitive
  priorities?: readonly Priority[] | undefined;
  labels?: readonly string[] | undefined; // case-insensitive
  parentKey?: string | undefined; // MCP's `parent`: an epic's key, or `none`; read as `epics` with one value
  epics?: readonly string[] | undefined; // epics' keys, and `none` for a standard issue with no live epic (epics design, "Reads")
  updatedSince?: string | undefined;
  text?: string | undefined; // part of the title, or the start of the key
  textEverywhere?: boolean | undefined; // MCP's search_issues: `text` also matches the description and the live comments
  sprint?: 'backlog' | number | undefined; // the backlog (decision 18) or one sprint by number; needs projectKey
  open?: boolean | undefined; // true: not done; false: done (resolved_at, M3's invariant: never a status name)
  resolvedSince?: string | undefined; // a YYYY-MM-DD day of the organisation: done on or after it
  resolvedFrom?: string | undefined; // MCP's resolvedSince, an ISO time: done at or after it
  resolvedBefore?: string | undefined; // an ISO time: done before it
  ids?: readonly string[] | undefined; // only these issues (the board's changes outside a view)
  customer?: true | undefined; // customers' requests only (Customer Service design), done ones too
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

// With PlanningService and the sprint settle (sprint-settle.ts), the writers of `issue` and `issue_event`: every command checks permission, applies the change and writes its history in one transaction. The trial import (issue-import.ts) writes imported issues inside the same path.
// On a customer's request the title and description are the customer's (Customer Service design): the team links a new issue for its own work.
export const requestTextLocked = () =>
  apiError(
    409,
    'request_text_locked',
    "The customer wrote this request's title and description: they cannot be changed. Link a new issue for the team's own work.",
  );

// Whether the issue is a customer's request.
export const isRequest = (db: Kysely<DB>, issueId: string): Promise<boolean> =>
  db
    .selectFrom('service_request')
    .select('issue_id')
    .where('issue_id', '=', issueId)
    .executeTakeFirst()
    .then((found) => found !== undefined);

@Injectable()
export class IssueService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // `parentKey` is MCP's way to name the epic (create_issue's `parent`); REST names it by `parentId`. Both are checked alike and refused as `parentId`.
  async create(
    access: Access,
    projectKey: string,
    input: CreateIssue & { parentKey?: string },
  ): Promise<{ issue: Issue; created: boolean }> {
    const { caller } = access;
    // Hidden or missing: 404, not recorded.
    const project = await readableProject(this.db, access, projectKey);

    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // Every create and every move in the project waits for the one before it: the number, the rank and the repeat check rely on it (decision 37). It also waits for a settings command, which holds the row FOR UPDATE, and for an import's `begin`, and reads what they committed (M7 decision 4): the visibility, the archive and `importing_since`.
        const locked = await lockProject(trx, project.id);
        await stillActive(trx, access, project.id);
        // Checked on the row as locked: a project made private while this waited is a missing one (404, not recorded). Readable without the right (a Viewer): 403, recorded (decision 23).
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
            const repeat = mine ? await this.load(trx, access, idIs(input.id)) : undefined;
            if (!repeat) throw refuse.idConflict();
            return { issue: repeat.issue, created: false };
          }
        }
        // After the repeat: a create that committed just before the archive and is retried gets its issue back (decision 17).
        if (locked.archived_at !== null) throw refuse.archived();
        // After the repeat check too: a create whose answer was lost before the import began still gets its issue, and nothing is written either way.
        if (locked.importing_since !== null) throw refuse.projectImporting();

        const [type, assignee] = await Promise.all([
          input.typeId === undefined
            ? undefined
            : trx
                .selectFrom('issue_type')
                .select(['id', 'level'])
                .where('project_id', '=', project.id)
                .where('id', '=', input.typeId)
                .where('retired_at', 'is', null)
                .executeTakeFirst(),
          input.assigneeId == null ? undefined : findAssignee(trx, input.assigneeId, project.id),
        ]);
        const fields: Record<string, string> = {};
        if (input.typeId !== undefined && !type) fields.typeId = 'unknown';
        if (input.assigneeId != null && !assignee) fields.assigneeId = 'unknown';
        // The epic it is made in, read FOR SHARE under the project lock; an epic has none (epics design, "The rule").
        const isEpic = type?.level === 'epic';
        let parentId: string | null = null;
        if (input.parentId !== undefined || input.parentKey !== undefined) {
          // MCP names the epic by its key: one of another project is as unknown as a missing one.
          const named = input.parentKey === undefined ? null : parseIssueKey(input.parentKey);
          const epic =
            input.parentId !== undefined
              ? await lockEpic(trx, project.id, { id: input.parentId })
              : named?.projectKey === project.key
                ? await lockEpic(trx, project.id, { number: named.number })
                : 'unknown';
          if (typeof epic === 'string') fields.parentId = epic;
          else if (isEpic) fields.parentId = 'epic';
          else parentId = epic.id;
        }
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
        // An unknown type is refused before its values are checked: against the default type they would be refused oddly.
        if (fields.typeId === 'unknown') throw validationFailed(fields);
        // Checked as an update's against the type it is made with, nothing stored yet, and refused with the built-in fields in one answer. A required field is not asked for here (known limits). The values are part of the `created` row, as the title is: no `field_changed` rows.
        const custom = await customChanges(
          trx,
          project.id,
          type?.id ?? defaultType.id,
          {},
          input.customValues,
        );
        Object.assign(fields, custom.refused);
        if (Object.keys(fields).length > 0) throw validationFailed(fields);

        const { number } = await trx
          .updateTable('project')
          .set((eb) => ({ next_issue_number: eb('next_issue_number', '+', 1) }))
          .where('id', '=', project.id)
          .returning(sql<number>`next_issue_number - 1`.as('number'))
          .executeTakeFirstOrThrow();
        const rank = await rankAfterLast(trx, project.id);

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
            rank,
            created_via: caller.via,
            parent_id: parentId,
            epic_color: isEpic ? await nextEpicColor(trx, project.id) : null,
            ...(custom.changes.length > 0 ? { custom_values: JSON.stringify(custom.set) } : {}),
          })
          .returning('id')
          .executeTakeFirstOrThrow()
          .then(
            (row) => row.id,
            (error: unknown) => {
              // The same id created at this moment in another project, which this project's lock does not hold back.
              throw isUniqueViolation(error, 'issue_pkey') ? refuse.idConflict() : error;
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
        await writeMentionRows(trx, {
          issueId,
          projectId: project.id,
          author: caller,
          ids: addedMentions(input.description ?? ''),
          commentId: null,
        });
        const loaded = await this.load(trx, access, idIs(issueId));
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
        // FOR KEY SHARE before the issue row (decision 4): it waits for a settings command, never for another issue command; the issue query below checks visibility again after the wait. A type change takes the project as a move does (epics design, "Why these locks hold the rule"): becoming an epic lets old children go under this issue's lock, while a /order holds its moving issues and then waits on its epic, so both queue on the project first or they could deadlock.
        const project = await lockVisibleProject(
          trx,
          access,
          parsed.projectKey,
          input.typeId === undefined ? 'key share' : 'no key update',
        );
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
            'issue.custom_values',
            'issue.parent_id',
            'issue.epic_color',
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
        // A changed colour is the project Admin's (epics design, "Permissions"): after the update ability, before the archive and the version, so a Member's refusal is recorded whatever else the body holds. Checked only when it differs, so an unchanged colour is never refused.
        const newColor =
          input.epicColor !== undefined && input.epicColor !== current.epic_color
            ? input.epicColor
            : undefined;
        if (
          newColor !== undefined &&
          !allowed(
            access.ability,
            'administer',
            subject('Project', {
              id: current.project_id,
              visibility: current.visibility as Visibility,
            }),
          )
        )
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
        // A customer's request keeps the words they wrote (Customer Service design, "What the customer sent is the issue's"): its title and description are refused when they would change, so a stored value sent back is never refused.
        if (
          (differs(input.title, current.title) ||
            differs(input.description, current.description)) &&
          (await isRequest(trx, current.id))
        )
          throw requestTextLocked();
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
                .select(['id', 'name', 'level'])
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
        // A level change keeps the epics rule (epics design, "The rule"): into an epic only out of a live epic, out of one only with no live child. Read under the issue's lock, which a parent write's FOR SHARE on it waits for.
        const oldType =
          type || newColor !== undefined
            ? await trx
                .selectFrom('issue_type')
                .select(['name', 'level'])
                .where('id', '=', current.type_id)
                .executeTakeFirstOrThrow()
            : undefined;
        const levelAfter = type?.level ?? oldType?.level;
        const toEpic = type !== undefined && type.level === 'epic' && oldType?.level !== 'epic';
        const toStandard = type !== undefined && type.level !== 'epic' && oldType?.level === 'epic';
        const parentNow = toEpic
          ? (await liveParents(trx, [current.id])).get(current.id)?.parent
          : null;
        if (parentNow) fields.typeId = 'has_parent';
        if (toStandard && (await hasLiveChild(trx, current.project_id, current.id)))
          fields.typeId = 'has_children';
        if (newColor !== undefined && levelAfter !== 'epic') fields.epicColor = 'not_epic';
        // An unknown type is refused before its values are checked: against the issue's own type they would be refused oddly.
        if (fields.typeId === 'unknown') throw validationFailed(fields);
        // Checked against the type the issue has after this save; refused with the built-in fields in one answer.
        const custom = await customChanges(
          trx,
          current.project_id,
          type?.id ?? current.type_id,
          (current.custom_values ?? {}) as Record<string, CustomValue>,
          input.customValues,
        );
        Object.assign(fields, custom.refused);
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
          change('type', [current.type_id, type.id], [oldType?.name ?? null, type.name]);
          set.type_id = type.id;
          // The colour comes and goes with the level, with no row of its own: the type row says it.
          if (toEpic) set.epic_color = newColor ?? (await nextEpicColor(trx, current.project_id));
          if (toStandard) set.epic_color = null;
        }
        // A stored parent that is no longer a live epic is cleared as the issue becomes one, so no epic keeps a parent a restore could bring back.
        if (toEpic && current.parent_id !== null) {
          const stale = await trx
            .selectFrom('issue')
            .select('number')
            .where('id', '=', current.parent_id)
            .executeTakeFirstOrThrow();
          change(
            'parent',
            [current.parent_id, null],
            [`${parsed.projectKey}-${stale.number}`, null],
          );
          set.parent_id = null;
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
        if (newColor !== undefined && !toEpic) {
          change('color', [current.epic_color, newColor], [current.epic_color, newColor]);
          set.epic_color = newColor;
        }
        // After the built-in fields, in the organisation's field order (decision 23).
        for (const row of custom.changes)
          change(row.fieldId, [row.before, row.after], [row.oldDisplay, row.newDisplay]);

        if (changes.length > 0) {
          await trx
            .updateTable('issue')
            .set((eb) => ({
              ...set,
              ...(custom.changes.length > 0 ? { custom_values: custom.write } : {}),
              version: eb('version', '+', 1),
              updated_at: sql`now()`,
            }))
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
          // The files its text links (attachments design, "Routes": the description's save).
          if (set.description !== undefined)
            await bindToDescription(trx, caller, current.id, set.description);
          // Only the people the new description names and the stored one did not: saving it again asks nobody again.
          if (set.description !== undefined)
            await writeMentionRows(trx, {
              issueId: current.id,
              projectId: current.project_id,
              author: caller,
              ids: addedMentions(set.description, current.description),
              commentId: null,
            });
        }
        // Live issues still pointing at it from an earlier time as an epic are let go, so none rejoins it unasked.
        if (toEpic) await letGoOldChildren(trx, current.project_id, [current.id], caller);
        const loaded = await this.load(trx, access, idIs(current.id));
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
    const { rows } = await sql<{ id: string }>`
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
      select id from moved
    `.execute(trx);
    // The requests among them that entered done are solved (Customer Service design, "Email"); held ones moved to a won't-do status are told at once (solved-when-shipped design, settled 3).
    if (to.category === 'done' && from.category !== 'done')
      await afterEnteredDone(
        trx,
        rows.map((row) => row.id),
      );
    else if (to.category === 'done' && resolution !== null)
      await tellRequests(
        trx,
        rows.map((row) => row.id),
        null,
        null,
      );
    else if (from.category === 'done' && to.category !== 'done')
      await afterLeftDone(
        trx,
        rows.map((row) => row.id),
      );
    return rows.length;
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
        await applyTransition(trx, caller, current, input);
        const loaded = await this.load(trx, access, idIs(current.id));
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
          // After the ability, so a Viewer's refusal is still recorded (M7 decision 17). An import refuses nothing here: existing issues stay movable while one runs (M4 decision 7).
          if (locked.archived_at !== null) throw refuse.archived();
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
          const loaded = await this.load(trx, access, idIs(current.id));
          if (!loaded) throw new Error('The issue just started cannot be read back.');
          return { issue: loaded.issue, changed: assign || target !== undefined };
        }),
      )
      .catch(missingIssue);
  }

  // Spec sections 7 and 9: a project Admin deletes an issue softly (deleted_at, deleted_by and one `deleted` history row) and restores it (one `restored` row); version + 1 each. A deleted issue answers 404 to everyone, so a restore is asked for by key.
  // `version` (MCP's delete_issue): refused with version_conflict when the live issue moved on since it was read; REST's DELETE sends none.
  async remove(access: Access, issueKey: string, version?: number): Promise<void> {
    await this.setDeleted(access, issueKey, 'deleted', version);
  }

  async restore(access: Access, issueKey: string): Promise<Issue> {
    const issue = await this.setDeleted(access, issueKey, 'restored');
    if (!issue) throw new Error('The issue just restored cannot be read back.');
    return issue;
  }

  // Under the project lock creates and moves take, as both change what the project's lists hold. Order of refusals: a hidden project or a key that does not parse 404 (not recorded), no `administer` on the project for a restore or no `delete` on its issues for a delete 403 (recorded, whether the issue exists, is deleted or not; both are the project's Admins, and only `delete` is kept by a write token: MCP fields and delete design), a missing issue 404, already as asked nothing written, archived 409, a delete's stale `version` 409; a restore whose status or type was retired meanwhile 409 (where it would go is not decided: M7 decision 6). Answers the restored issue.
  private async setDeleted(
    access: Access,
    issueKey: string,
    kind: 'deleted' | 'restored',
    version?: number,
  ): Promise<Issue | undefined> {
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    const missingIssue = (error: unknown): never => {
      throw isApiError(error, 'project_not_found') ? refuse.issueNotFound() : error;
    };
    const project = await readableProject(this.db, access, parsed.projectKey).catch(missingIssue);
    const restoring = kind === 'restored';
    return this.audit
      .refusals(() =>
        this.db.transaction().execute(async (trx) => {
          const locked = await lockProject(trx, project.id);
          await stillActive(trx, access, project.id);
          stillMay(access, locked, 'read');
          const projectRow = subject('Project', {
            id: locked.id,
            visibility: locked.visibility as Visibility,
          });
          // Before the issue is looked for (security review A2-5), as getDeleted: a reader without `administer` gets the same 403 for any number, so never learns which exist. The entry names the issue when there is one (a plain read, no lock).
          const may = restoring
            ? allowed(access.ability, 'administer', projectRow)
            : allowed(
                access.ability,
                'delete',
                subject('Issue', {
                  id: 'any',
                  projectId: locked.id,
                  projectVisibility: locked.visibility as Visibility,
                }),
              );
          if (!may) {
            const named = await trx
              .selectFrom('issue')
              .select('id')
              .where('project_id', '=', project.id)
              .where('number', '=', parsed.number)
              .executeTakeFirst();
            throw new Denied({
              action: restoring ? 'issue_restored' : 'issue_deleted',
              outcome: 'denied',
              ...byCaller(caller),
              ...(named ? { target: { type: 'issue' as const, id: named.id } } : {}),
              details: { key },
            });
          }
          const current = await trx
            .selectFrom('issue')
            .select(['id', 'type_id', 'status_id', 'deleted_at', 'version'])
            .where('project_id', '=', project.id)
            .where('number', '=', parsed.number)
            .forNoKeyUpdate()
            .executeTakeFirst();
          if (!current) throw refuse.issueNotFound();
          const readBack = async () =>
            restoring ? (await this.load(trx, access, idIs(current.id)))?.issue : undefined;
          // Before the archive, as the comment delete: a repeat whose first answer was lost still gets it.
          if ((current.deleted_at === null) === restoring) return readBack();
          if (locked.archived_at !== null) throw refuse.archived();
          if (version !== undefined && version !== current.version)
            throw refuse.versionConflict(current.version);
          if (restoring) {
            const { rows } = await sql`
              select from issue_type t, status s
              where t.id = ${current.type_id} and s.id = ${current.status_id}
                and (t.retired_at is not null or s.retired_at is not null)`.execute(trx);
            if (rows.length > 0)
              throw apiError(
                409,
                'restore_retired',
                "This issue's status or type was retired after it was deleted.",
              );
          }
          await trx
            .updateTable('issue')
            .set((eb) => ({
              deleted_at: restoring ? null : sql<Date>`now()`,
              deleted_by: restoring ? null : caller.userId,
              version: eb('version', '+', 1),
              updated_at: sql`now()`,
            }))
            .where('id', '=', current.id)
            .execute();
          await trx
            .insertInto('issue_event')
            .values({
              ...actorColumns(caller),
              issue_id: current.id,
              project_id: project.id,
              kind,
            })
            .execute();
          return readBack();
        }),
      )
      .catch(missingIssue);
  }

  // A key that is malformed, unknown, deleted, in a project the caller cannot see, or refused on the ability is not found. `db` is a caller's transaction when it reads back what it just wrote (the board move).
  async get(access: Access, issueKey: string, db: Kysely<DB> = this.db): Promise<Issue> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const loaded = await this.load(db, access, (eb) =>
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

  // `GET /issues/:key/deleted` (deleted issues design, "API"): one deleted issue for the project's Admins. Every "no" is `get`'s 404: a malformed key, a hidden or missing project, a caller without `administer` (checked in memory, before any read of `issue`, so a deleted, a live and a never-used key run the same code), no such number, a live issue. A read: nothing written, no audit entry.
  async getDeleted(access: Access, issueKey: string): Promise<DeletedIssue> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const project = await readableProject(this.db, access, parsed.projectKey).catch(
      (error: unknown) => {
        throw isApiError(error, 'project_not_found') ? refuse.issueNotFound() : error;
      },
    );
    if (!administers(access, project)) throw refuse.issueNotFound();
    const loaded = await this.load(
      this.db,
      access,
      (eb) =>
        eb.and([eb('issue.project_id', '=', project.id), eb('issue.number', '=', parsed.number)]),
      true,
    );
    if (!loaded?.deleted) throw refuse.issueNotFound();
    const { deletion, restorable } = loaded.deleted;
    return { ...loaded.issue, deleted: deletion, restorable };
  }

  // `GET /projects/:key/deleted-issues` (deleted issues design, "API"): a page of the project's deleted issues for its Admins, the most recently deleted first, ties by id. The cursor is decoded first, so one that is not ours is 400 whatever the project; a caller without `administer` gets the missing project's 404, not recorded: as if not there.
  async deletedList(
    access: Access,
    projectKey: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<DeletedIssueList> {
    const after = cursor === undefined ? undefined : decodeDeletedCursor(cursor);
    const project = await readableProject(this.db, access, projectKey);
    if (!administers(access, project)) throw projectNotFound();
    const found = await deletedListQuery(this.db, project.id, after, limit).execute();
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        key: `${project.key}-${row.number}`,
        title: row.title,
        type: {
          id: row.type_id,
          name: row.type_name,
          icon: row.type_icon,
          level: row.type_level as IssueType['level'],
        },
        epicColor: row.epic_color as EpicColor | null,
        deleted: {
          at: row.deleted_at.toISOString(),
          by: { id: row.deleter_id, name: row.deleter_name, image: httpsImage(row.deleter_image) },
        },
        restorable: row.restorable,
      })),
      nextCursor: found.length > limit && last ? encodeCursor([last.time, last.id]) : null,
    };
  }

  // The issue list's page (`GET /projects/:key/issues`): the search in the project's order, each epic's row with its children's counts, so the issue's loading picture draws the share its header will (minors round 5). One grouped count when the page holds an epic, in the project the search read.
  async list(
    access: Access,
    filter: IssueFilter & { projectKey: string },
    cursor: string | undefined,
    pageSize: number,
  ): Promise<IssueList> {
    const seen: { projectId?: string | undefined } = {};
    const page = await this.search(access, filter, 'rank', cursor, pageSize, this.db, seen);
    const epics = page.items.filter((item) => item.type.level === 'epic').map((item) => item.id);
    if (epics.length === 0 || seen.projectId === undefined) return page;
    const counts = await childCounts(this.db, seen.projectId, epics);
    return {
      ...page,
      items: page.items.map((item) =>
        item.type.level === 'epic'
          ? { ...item, children: counts.get(item.id) ?? NO_CHILDREN }
          : item,
      ),
    };
  }

  // Visible, not deleted issues matching every filter, `pageSize` a page, in `order`: one query for the issue list (REST, `rank`) and `search_issues` (MCP, `updated`), decision 44. The project check runs before any filter, so a filter cannot probe a hidden project. A read, not a write path. `db` is a caller's read transaction (the board reads its cards and panel from one snapshot); that caller has settled the sprints first, as a read-only transaction cannot.
  async search(
    access: Access,
    filter: IssueFilter,
    order: IssueOrder,
    cursor: string | undefined,
    pageSize: number,
    db: Kysely<DB> = this.db,
    // Given the named project's id once read, so a caller needs no second read (the issue list's counts).
    seen: { projectId?: string | undefined } = {},
  ): Promise<IssueList> {
    // Decoded first, as before: a cursor that is not ours is 400 whatever the project.
    const afterRank =
      order === 'rank' && cursor !== undefined ? decodeListCursor(cursor) : undefined;
    const afterTime =
      order === 'updated' && cursor !== undefined ? decodeSearchCursor(cursor) : undefined;
    const { projectKey, statuses, category, assignees, types, priorities, labels } = filter;
    const { parentKey, epics, updatedSince, text, sprint, open, resolvedSince, ids } = filter;
    const { textEverywhere, resolvedFrom, resolvedBefore, customer } = filter;
    if (order === 'rank' && projectKey === undefined)
      throw new Error('The rank order is per project.');
    if (sprint !== undefined && projectKey === undefined)
      throw new Error('A sprint is per project.');
    const project =
      projectKey === undefined ? undefined : await readableProject(db, access, projectKey);
    seen.projectId = project?.id;
    // A sprint's list is a sprint read: sprints whose last day passed end first (decision 17).
    if (sprint !== undefined && project && !db.isTransaction)
      await settleSprints(db, this.audit, project.id);
    // The epic filter: its keys resolved first to live epics the caller sees, so one key walks `issue_parent_list` (epics design, "Reads"). A key that is malformed, unknown, deleted, hidden, of another project or not an epic matches nothing, never a refusal.
    const epicValues = epics ?? (parentKey === undefined ? undefined : [parentKey]);
    const noEpic = epicValues?.includes('none') ?? false;
    const epicIds =
      epicValues === undefined ? [] : await this.liveEpicIds(db, access, epicValues, project?.id);
    if (epicValues !== undefined && !noEpic && epicIds.length === 0)
      return { items: [], nextCursor: null };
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
      // A named project is searched archived or not; across projects, archived ones are left out (decision 17).
      .$if(project === undefined, (query) => query.where('project.archived_at', 'is', null))
      .$if(project !== undefined, (query) =>
        query.where('issue.project_id', '=', project?.id ?? ''),
      )
      .$if(ids !== undefined, (query) => query.where(sql<SqlBool>`issue.id = any(${ids}::uuid[])`))
      .$if(customer === true, (query) => query.where('issue.customer_company_id', 'is not', null))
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
      .$if(resolvedFrom !== undefined, (query) =>
        query.where(sql<SqlBool>`issue.resolved_at >= ${resolvedFrom}::timestamptz`),
      )
      .$if(resolvedBefore !== undefined, (query) =>
        query.where(sql<SqlBool>`issue.resolved_at < ${resolvedBefore}::timestamptz`),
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
      // Only a standard issue has an epic. `none` reads the join's own rule (`parent_type`, list-rows.ts), so a drifted parent counts as none. Two choices keep the planner's estimates near the truth, so `none` walks `issue_project_list` and stops after the page (the EXPLAIN case of epics-read.e2e-spec.ts pins it): the standard types as one uncorrelated array rather than `type.level` across the join, and `issue.parent_id is null` said on its own; without them a large project was scanned and sorted whole.
      .$if(epicValues !== undefined, (query) =>
        query
          .where(
            sql<SqlBool>`issue.type_id = any(array(select t.id from issue_type t where t.level = 'standard'${project === undefined ? sql`` : sql` and t.project_id = ${project.id}::uuid`}))`,
          )
          .where(
            epicIds.length === 1 && !noEpic
              ? sql<SqlBool>`issue.parent_id = ${epicIds[0]}::uuid`
              : sql<SqlBool>`(issue.parent_id = any(${epicIds}::uuid[]) or (${noEpic}::boolean and (issue.parent_id is null or parent_type.id is null)))`,
          ),
      )
      .$if(updatedSince !== undefined, (query) =>
        query.where(sql<SqlBool>`issue.updated_at >= ${updatedSince}::timestamptz`),
      )
      // Part of the title, or the start of the key ("FLT-4" finds FLT-4, FLT-40 …); for MCP also part of the description or of a live comment (a deleted one keeps no text). One `in` over the union of the three matches, so the planner joins it (a hashed semi-join that spills to disk when large): the texts are read once, through the trigram indexes of 0031 (issue_text_trgm, issue_comment_body_trgm; the EXPLAIN case of issue-search.e2e-spec.ts pins it), never row by row. An OR of the arms could use no index, and one past work_mem was rescanned for every row.
      .$if(text !== undefined, (query) => {
        const pattern = containsPattern(text ?? '');
        const everywhere = textEverywhere === true;
        const inProject = (alias: 't' | 'k' | 'c') =>
          project === undefined
            ? sql``
            : sql` and ${sql.ref(`${alias}.project_id`)} = ${project.id}::uuid`;
        return query.where(
          sql<SqlBool>`issue.id in (
            select t.id from issue t where t.deleted_at is null${inProject('t')} and (t.title ilike ${pattern}${everywhere ? sql` or t.description ilike ${pattern}` : sql``})
            union all
            select k.id from issue k join project kp on kp.id = k.project_id where k.deleted_at is null${inProject('k')} and kp.key || '-' || k.number like ${prefixPattern((text ?? '').toUpperCase())}${
              everywhere
                ? sql`
            union all
            select c.issue_id from issue_comment c where c.deleted_at is null${inProject('c')} and c.body ilike ${pattern}`
                : sql``
            })`,
        );
      })
      // A project with sprints off (sprints switch design): its backlog is every open issue, and a sprint an address or a saved view keeps is ignored, never an empty list.
      .$if(sprint === 'backlog', (query) =>
        query.where(project?.sprints === false ? openIssue : inBacklog),
      )
      .$if(typeof sprint === 'number' && project?.sprints !== false, (query) =>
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

  // The ids of the live epics among `values` (keys, and anything else, which matches nothing) in projects the caller sees, in `projectId` when given.
  private async liveEpicIds(
    db: Kysely<DB>,
    access: Access,
    values: readonly string[],
    projectId: string | undefined,
  ): Promise<string[]> {
    const keys = values.flatMap((value) => parseIssueKey(value) ?? []);
    if (keys.length === 0) return [];
    const found = await db
      .selectFrom('issue')
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
      .select('issue.id')
      .where((eb) =>
        eb.or(
          keys.map((key) =>
            eb.and([eb('project.key', '=', key.projectKey), eb('issue.number', '=', key.number)]),
          ),
        ),
      )
      .where('issue.deleted_at', 'is', null)
      .where('type.level', '=', 'epic')
      .where('issue.project_id', 'in', visibleProjectIds(db, access))
      .$if(projectId !== undefined, (query) =>
        query.where('issue.project_id', '=', projectId ?? ''),
      )
      .execute();
    return found.map((row) => row.id);
  }

  // `GET /projects/:key/epics`: a project read, 404 when hidden (epic-rows.ts).
  async epics(access: Access, projectKey: string, query: EpicListQuery): Promise<EpicList> {
    return epicList(this.db, await readableProject(this.db, access, projectKey), query);
  }

  // The command menu's search (`GET /issues?text=`): `search` across every project the caller reads, archived ones left out, in `search_issues`'s order, then the names of those projects. A project that became hidden between the two reads drops its rows rather than showing them nameless.
  async find(access: Access, text: string, limit: number): Promise<IssueSearch> {
    const { items } = await this.search(access, { text }, 'updated', undefined, limit);
    const keyOf = (issueKey: string) => parseIssueKey(issueKey)?.projectKey ?? '';
    const keys = [...new Set(items.map((item) => keyOf(item.key)))];
    const names = new Map(
      keys.length === 0
        ? []
        : (
            await this.db
              .selectFrom('project')
              .select(['key', 'name'])
              .where(sql<SqlBool>`key = any(${keys}::text[])`)
              .where('id', 'in', visibleProjectIds(this.db, access))
              .execute()
          ).map((project) => [project.key, project.name] as const),
    );
    return {
      items: items.flatMap((item) => {
        const key = keyOf(item.key);
        const name = names.get(key);
        return name === undefined ? [] : [{ ...item, project: { key, name } }];
      }),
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
    // One snapshot for the issue, the page, its rows and the link fill: an end hidden or deleted between them cannot leave an entry without its other end (links design, "History and Activity read links at read time").
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute((db) => this.historyIn(db, access, issueKey, after));
  }

  private async historyIn(
    db: Kysely<DB>,
    access: Access,
    issueKey: string,
    after: readonly [string, string] | undefined,
  ): Promise<HistoryPage> {
    const { id: issueId } = await this.get(access, issueKey, db);

    const time = utcMicroseconds('occurred_at');
    const groups = await db
      .selectFrom('issue_event')
      .select(['request_id', time.as('time'), sql<string>`max(id)::text`.as('last_id')])
      .where('issue_id', '=', issueId)
      // Changes only: comments are the stream's (GET /issues/:key/activity), and this answer's contract has no comment kind. A request's late notice is For you's, never a change.
      .where('kind', 'not in', ['commented', 'comment_edited', 'comment_deleted', 'request_late'])
      // A link event only when the reader may see its other end, filtered here so pages stay full.
      .where(visibleLinkEvent(db, access, 'issue_event'))
      .where(visibleAttachmentEvent('issue_event'))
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
    return {
      items: await this.changeEntries(db, access, page, issueId),
      nextCursor: groups.length > HISTORY_PAGE ? encodeCursor([last.time, last.last_id]) : null,
    };
  }

  // A page of the issue's stream (comments design, "One stream"): changes and comments, newest first, `pageSize` entries under `show`; with `through`, every entry down to and including that comment, at most THROUGH_MAX. Each comment is one entry, at its `commented` event; its edits and its delete fold into it.
  async activity(
    access: Access,
    issueKey: string,
    options: ActivityOptions,
  ): Promise<ActivityPage> {
    const { show = 'everything', cursor, through, pageSize } = options;
    // Decoded first, as history: a cursor that is not ours is 400 whatever the issue.
    const after = cursor === undefined ? undefined : decodeHistoryCursor(cursor);
    // One snapshot, as history reads.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute((db) => this.activityIn(db, access, issueKey, { show, through, pageSize }, after));
  }

  // An idea's status updates (Ideas design, "API", `GET /issues/:key/updates`): the stream's ordering query under its own filter, newest first by the commented event, a deleted one as its line; one snapshot. An issue of another kind has none.
  async updates(
    access: Access,
    issueKey: string,
    { cursor, limit }: { cursor?: string | undefined; limit: number },
  ): Promise<StatusUpdates> {
    const after = cursor === undefined ? undefined : decodeHistoryCursor(cursor);
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (db) => {
        const issue = await this.get(access, issueKey, db);
        const { rows } = await activityPageQuery(
          db,
          access,
          issue.id,
          'updates',
          { after },
          limit + 1,
        ).execute(db);
        const page = rows.slice(0, limit);
        const found = await readComments(
          db,
          page.flatMap((row) => (row.comment_id === null ? [] : [row.comment_id])),
          issue.key,
        );
        const last = page.at(-1);
        return {
          items: page.map((row) => {
            const update = row.comment_id === null ? undefined : found.get(row.comment_id);
            if (!update?.health) throw new Error(`Update ${row.comment_id} cannot be read.`);
            return { ...update, health: update.health };
          }),
          nextCursor: last && rows.length > limit ? encodeCursor([last.time, last.last_id]) : null,
        };
      });
  }

  private async activityIn(
    db: Kysely<DB>,
    access: Access,
    issueKey: string,
    {
      show,
      through,
      pageSize,
    }: { show: ActivityShow; through?: string | undefined; pageSize: number },
    after: readonly [string, string] | undefined,
  ): Promise<ActivityPage> {
    const issue = await this.get(access, issueKey, db);

    let from: [string, string] | undefined;
    if (through !== undefined) {
      if (!UUID.test(through)) throw commentNotFound();
      // Read as text to the microsecond, so `>=` takes no older entry of the same millisecond.
      const own = await sql<{ time: string; id: string }>`
        select ${utcMicroseconds('e.occurred_at')} as time, e.id::text as id from issue_event e
        where e.issue_id = ${issue.id}::uuid and e.comment_id = ${through.toLowerCase()}::uuid and e.kind = 'commented'`
        .execute(db)
        .then((result) => result.rows[0]);
      if (!own) throw commentNotFound();
      from = [own.time, own.id];
    }
    const limit = from ? THROUGH_MAX + 1 : pageSize + 1;
    const { rows: groups } = await activityPageQuery(
      db,
      access,
      issue.id,
      show,
      { after, from },
      limit,
    ).execute(db);
    const page = groups.slice(0, limit - 1);
    const last = page.at(-1);

    const changes = await this.changeEntries(
      db,
      access,
      page.filter((group) => group.comment_id === null),
      issue.id,
    );
    const comments = await readComments(
      db,
      page.flatMap((group) => (group.comment_id === null ? [] : [group.comment_id])),
      issue.key,
    );
    let change = 0;
    const items = page.map((group): ActivityItem => {
      if (group.comment_id === null) {
        const entry = changes[change++];
        if (!entry) throw new Error('A change entry of the stream has no rows.');
        return { type: 'change', ...entry };
      }
      const comment = comments.get(group.comment_id);
      if (!comment) throw new Error(`Comment ${group.comment_id} of the stream cannot be read.`);
      return { type: 'comment', ...comment };
    });
    // `through` always answers a cursor after the last entry sent, so the list goes on from there (an empty page when nothing is older).
    return {
      items,
      nextCursor:
        last && (from !== undefined || groups.length > page.length)
          ? encodeCursor([last.time, last.last_id])
          : null,
    };
  }

  // The change entries of a page, in its order: each group's rows of one request at one time, comment events left out (they are entries of their own in the stream).
  private async changeEntries(
    db: Kysely<DB>,
    access: Access,
    page: readonly { request_id: string; time: string }[],
    issueId: string,
  ): Promise<HistoryEntry[]> {
    if (page.length === 0) return [];
    const time = utcMicroseconds('occurred_at');
    const found = await db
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
        'link_id',
      ])
      .where('issue_id', '=', issueId)
      .where('comment_id', 'is', null)
      // The page's own condition again, so a hidden link event that shares a request with a visible change never rides along.
      .where(visibleLinkEvent(db, access, 'issue_event'))
      .where(visibleAttachmentEvent('issue_event'))
      .where(
        'request_id',
        'in',
        page.map((group) => group.request_id),
      )
      .orderBy('id')
      .execute();

    // A change of a custom field is keyed by the field's id: its current name, and for a person field the people, are looked up now (decision 23).
    const fieldIds = [
      ...new Set(
        found.flatMap((row) =>
          row.field_key !== null && UUID.test(row.field_key) ? [row.field_key] : [],
        ),
      ),
    ];
    const customFields = new Map(
      fieldIds.length === 0
        ? []
        : (
            await db
              .selectFrom('custom_field')
              .select(['id', 'name', 'type'])
              .where(sql<SqlBool>`id = any(${fieldIds}::uuid[])`)
              .execute()
          ).map((field) => [field.id, field]),
    );
    const isPerson = (field: string | null) =>
      field === 'assignee' || (field !== null && customFields.get(field)?.type === 'user');
    // An attachment's row has no field: its value is the file's id.
    const ids = (field: string | null, value: unknown, kind?: string) =>
      (ID_FIELDS.has(field ?? '') || isPerson(field) || kind?.startsWith('attachment_')) &&
      typeof value === 'string'
        ? value
        : null;
    const people = new Set<string>();
    for (const row of found) {
      if (row.actor_id !== null) people.add(row.actor_id);
      if (isPerson(row.field_key))
        for (const value of [row.old_value, row.new_value])
          if (typeof value === 'string') people.add(value);
    }
    const persons = await peopleById(db, people);
    // The link events' words: the other end's current key and title, read in this snapshot at the reader's visibility.
    const links = await fillLinks(
      db,
      access,
      found.flatMap((row) =>
        row.link_id === null ? [] : [{ link_id: row.link_id, issue_id: issueId }],
      ),
    );
    const nameOf = (id: string | null) => (id === null ? null : (persons.get(id)?.name ?? null));
    // The epics a `parent` row names, as they are now while each is a live epic (epics design, "History").
    const epics = await liveEpics(
      db,
      found.flatMap((row) =>
        row.field_key === 'parent'
          ? [row.old_value, row.new_value].filter((value) => typeof value === 'string')
          : [],
      ),
    );
    // null for no epic, the epic as it is now, or nothing when it is no longer a live epic.
    const epicOf = (id: string | null) => (id === null ? null : epics.get(id));
    // The release a `request_told` row names, by its name only while the reader may read its project (solved-when-shipped design, settled 4).
    const toldReleaseIds = found.flatMap((row) =>
      row.kind === 'request_told' && typeof row.new_value === 'string' ? [row.new_value] : [],
    );
    const toldReleases = new Map(
      toldReleaseIds.length === 0
        ? []
        : (
            await db
              .selectFrom('code_release')
              .select(['id', 'name'])
              .where(sql<SqlBool>`id = any(${toldReleaseIds}::uuid[])`)
              .where('project_id', 'in', visibleProjectIds(db, access))
              .execute()
          ).map((release) => [release.id, release.name]),
    );

    return page.map((group): HistoryEntry => {
      const own = found.filter(
        (row) => row.request_id === group.request_id && row.time === group.time,
      );
      const first = own[0];
      if (!first) throw new Error('A history entry has no rows.');
      const actor = first.actor_id === null ? undefined : persons.get(first.actor_id);
      // A code rule's move names the rule and its cause, as kept on the row (code rules design, decision 6).
      const { rule, cause } = (first.meta ?? {}) as { rule?: unknown; cause?: unknown };
      return {
        requestId: group.request_id,
        occurredAt: first.occurred_at.toISOString(),
        actor: actor ? { id: actor.id, name: actor.name, image: httpsImage(actor.image) } : null,
        via: first.via as Via,
        clientName: first.client_name,
        ...(rule === undefined
          ? {}
          : {
              rule: rule as NonNullable<HistoryEntry['rule']>,
              cause: cause as NonNullable<HistoryEntry['cause']>,
            }),
        changes: own.map((row): HistoryChange => {
          if (row.kind === 'request_told') {
            const meta = (row.meta ?? {}) as { people?: string[]; closed?: boolean };
            const release =
              typeof row.new_value === 'string' ? (toldReleases.get(row.new_value) ?? null) : null;
            return {
              kind: 'request_told',
              field: null,
              oldId: null,
              newId: null,
              oldDisplay: null,
              newDisplay: release,
              told: { release, people: meta.people ?? [], closed: meta.closed ?? false },
            };
          }
          // "Nothing to answer", or its Undo: the words say it, no value.
          if (row.kind === 'request_settled')
            return {
              kind: 'request_settled',
              field: null,
              oldId: null,
              newId: null,
              oldDisplay: null,
              newDisplay: null,
              undo: (row.meta as { undo?: unknown } | null)?.undo === true,
            };
          const oldId = ids(row.field_key, row.old_value, row.kind);
          const newId = ids(row.field_key, row.new_value, row.kind);
          const person = isPerson(row.field_key);
          const note = (row.meta as { note?: unknown } | null)?.note;
          const fieldName =
            row.field_key === null ? undefined : customFields.get(row.field_key)?.name;
          return {
            kind: row.kind as HistoryChange['kind'],
            field: row.field_key,
            oldId,
            newId,
            oldDisplay: person ? nameOf(oldId) : row.old_display,
            newDisplay: person ? nameOf(newId) : row.new_display,
            ...(typeof note === 'string' ? { note } : {}),
            ...(fieldName === undefined ? {} : { fieldName }),
            ...(row.link_id === null ? {} : { link: links.get(row.link_id) }),
            ...(row.field_key === 'parent' ? epicFields(epicOf(oldId), epicOf(newId)) : {}),
          };
        }),
      };
    });
  }

  // The names of people by id, for the person fields an issue holds: a stored person is named whether or not they are disabled or still read the project, as `load` names the assignee (decision 21). An empty list matches nothing.
  async peopleNames(ids: readonly string[]): Promise<Map<string, string>> {
    const people = await peopleById(this.db, ids);
    return new Map([...people].map(([id, person]) => [id, person.name]));
  }

  // Every issue answer is built here, with the database or a transaction, for the one issue the condition picks: a live one, or with `deleted` (`getDeleted` alone) a deleted one, with its deleter and the restore's own check.
  private async load(
    db: Kysely<DB>,
    access: Access,
    where: IssueCondition,
    deleted = false,
  ): Promise<Loaded | undefined> {
    const row = await withEpic(
      db.selectFrom('issue').innerJoin('issue_type as type', 'type.id', 'issue.type_id'),
    )
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('status', 'status.id', 'issue.status_id')
      .innerJoin('user as reporter', 'reporter.id', 'issue.reporter_id')
      .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
      // Any sprint it points at: the open one is its `sprint`, an ended one its `endedSprint` (decision 24; flow scan 2026-12-18).
      .leftJoin('sprint', 'sprint.id', 'issue.sprint_id')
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
        'issue.version',
        'issue.created_via',
        'issue.created_at',
        'issue.updated_at',
        'issue.resolved_at',
        'issue.custom_values',
        'project.key as project_key',
        'project.visibility',
        'project.kind as project_kind',
        'project.sprints as project_sprints',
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
        openSprint.as('sprint_open'),
      ])
      .$if(deleted, (query) =>
        query
          .innerJoin('user as deleter', 'deleter.id', 'issue.deleted_by')
          .select([
            'issue.deleted_at',
            'deleter.id as deleter_id',
            'deleter.name as deleter_name',
            'deleter.image as deleter_image',
            restorable.as('restorable'),
          ]),
      )
      .where('issue.deleted_at', deleted ? 'is not' : 'is', null)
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
    // Only the values of the fields shown for the issue's type; the rest stay stored and hidden (decision 24).
    const stored = (row.custom_values ?? {}) as Record<string, CustomValue>;
    const shown = await shownFields(db, row.project_id, row.type_id).execute();
    const customValues = Object.fromEntries(
      shown.flatMap((field) => {
        const value = stored[field.id];
        return value === undefined ? [] : [[field.id, value]];
      }),
    );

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
        parentId: row.epic_id,
        parent: epicRef(row, row.project_key),
        epicColor: row.own_color as EpicColor | null,
        // A deleted epic's children read as no epic, so it has no share to draw.
        children:
          row.type_level === 'epic' && !deleted
            ? ((await childCounts(db, row.project_id, [row.id])).get(row.id) ?? NO_CHILDREN)
            : null,
        // A live epic of a delivery project says how many repositories hold its branch, so its page holds the Code card's row from the first paint.
        ...(row.type_level === 'epic' && !deleted && row.project_kind === 'delivery'
          ? { epicBranches: await epicBranchCount(db, row.id, row.project_id) }
          : {}),
        // Left out in a project with sprints off (sprints switch design): kept, hidden, back when they are on.
        ...(row.project_sprints
          ? {
              sprint:
                row.sprint_number === null || row.sprint_name === null || !row.sprint_open
                  ? null
                  : { number: row.sprint_number, name: row.sprint_name },
              endedSprint:
                row.sprint_number === null || row.sprint_name === null || row.sprint_open
                  ? null
                  : { number: row.sprint_number, name: row.sprint_name },
            }
          : {}),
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
        customValues,
        projectKind: row.project_kind as ProjectKind,
        delivers: await deliversFor(db, access, row.id),
        ...(await requestOf(db, access, row.id)),
      },
      ...(deleted &&
      row.deleted_at &&
      row.deleter_id !== undefined &&
      row.deleter_name !== undefined
        ? {
            deleted: {
              deletion: {
                at: row.deleted_at.toISOString(),
                by: {
                  id: row.deleter_id,
                  name: row.deleter_name,
                  image: httpsImage(row.deleter_image ?? null),
                },
              },
              restorable: row.restorable ?? false,
            },
          }
        : {}),
    };
  }
}

// The idea the issue's own counting link builds (Ideas design, "The delivers link", rule 4), when the reader may read it: a token limited away from the board gets null, on every answer of an issue.
async function deliversFor(
  db: Kysely<DB>,
  access: Access,
  issueId: string,
): Promise<Issue['delivers']> {
  const idea = (await countingIdeas(db, [issueId], access)).get(issueId);
  if (!idea?.visible) return null;
  const readable = subject('Issue', {
    id: idea.ideaId,
    projectId: idea.projectId,
    projectVisibility: idea.visibility,
  });
  if (!allowed(access.ability, 'read', readable)) throw drifted('issue', idea.ideaId);
  return { key: idea.key, title: idea.title };
}

// The project Admin's right, from the caller's ability in memory: deleting, restoring and the two reads of deleted issues.
const administers = (access: Access, project: { id: string; visibility: Visibility }) =>
  allowed(
    access.ability,
    'administer',
    subject('Project', { id: project.id, visibility: project.visibility }),
  );

// What `restore` checks before it writes (`restore_retired`): its type and its status are both still live. Over the `type` and `status` joins of `load` and the list.
const restorable = sql<boolean>`(type.retired_at is null and status.retired_at is null)`;

// A page of a project's deleted issues and one row more, newest first, ties by id: the same order and row comparison as `issue_deleted_by_project` (0015), so the planner walks it and stops after the page. Exported so the EXPLAIN of the plan explains the query the service runs.
export function deletedListQuery(
  db: Kysely<DB>,
  projectId: string,
  after: readonly [string, string] | undefined,
  limit: number,
) {
  return (
    db
      .selectFrom('issue')
      .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
      .innerJoin('status', 'status.id', 'issue.status_id')
      // Users are disabled, never deleted: the deleter is always there.
      .innerJoin('user as deleter', 'deleter.id', 'issue.deleted_by')
      .select([
        'issue.id',
        'issue.number',
        'issue.title',
        'issue.epic_color',
        'issue.deleted_at',
        utcMicroseconds('issue.deleted_at').as('time'),
        'type.id as type_id',
        'type.name as type_name',
        'type.icon as type_icon',
        'type.level as type_level',
        'deleter.id as deleter_id',
        'deleter.name as deleter_name',
        'deleter.image as deleter_image',
        restorable.as('restorable'),
      ])
      .where('issue.project_id', '=', projectId)
      .where('issue.deleted_at', 'is not', null)
      .$if(after !== undefined, (query) =>
        query.where(
          sql<SqlBool>`(issue.deleted_at, issue.id) < (${after?.[0]}::timestamptz, ${after?.[1]}::uuid)`,
        ),
      )
      .orderBy('issue.deleted_at', 'desc')
      .orderBy('issue.id', 'desc')
      .limit(limit + 1)
      .$narrowType<{ deleted_at: Date }>()
  );
}

const HISTORY_PAGE = 50;
// The most entries `through` answers: a comment further back than this is not among them.
const THROUGH_MAX = 500;

export type ActivityOptions = {
  show?: ActivityShow | undefined;
  cursor?: string | undefined;
  through?: string | undefined;
  pageSize: number;
};

// The stream's ordering query (comments design, "One stream, read by one ordering query"): one entry per request, time and comment, edits and deletes folded away, a link event only when the reader may see its other end (links design); `after` a cursor's position, `from` the `through` comment's own. Exported so the cost spec explains the query the service runs.
export function activityPageQuery(
  db: Kysely<DB>,
  access: Access,
  issueId: string,
  show: ActivityShow | 'updates',
  {
    after,
    from,
  }: {
    after?: readonly [string, string] | undefined;
    from?: readonly [string, string] | undefined;
  },
  limit: number,
) {
  const shown =
    show === 'comments'
      ? sql`and e.kind = 'commented' and c.deleted_at is null and c.health is null`
      : show === 'updates'
        ? sql`and e.kind = 'commented' and c.health is not null`
        : show === 'changes'
          ? sql`and (e.kind <> 'commented' or c.deleted_at is not null)`
          : sql``;
  const bound = after
    ? sql`having (e.occurred_at, max(e.id)) < (${after[0]}::timestamptz, ${after[1]}::bigint)`
    : from
      ? sql`having (e.occurred_at, max(e.id)) >= (${from[0]}::timestamptz, ${from[1]}::bigint)`
      : sql``;
  return sql<{ request_id: string; comment_id: string | null; time: string; last_id: string }>`
    select e.request_id, e.comment_id,
      to_char(e.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as time,
      max(e.id)::text as last_id
    from issue_event e
    left join issue_comment c on c.id = e.comment_id
    where e.issue_id = ${issueId}::uuid
      and e.kind not in ('comment_edited', 'comment_deleted', 'request_late')
      and ${visibleLinkEvent(db, access, 'e')}
      and ${visibleAttachmentEvent('e')}
      ${shown}
    group by e.request_id, e.occurred_at, e.comment_id
    ${bound}
    order by e.occurred_at desc, max(e.id) desc
    limit ${limit}`;
}
// A `parent` change's epics: null for none, the epic as it is now, or absent (undefined) when it is no longer a live epic.
const epicFields = (
  old: EpicRef | null | undefined,
  now: EpicRef | null | undefined,
): Pick<HistoryChange, 'oldEpic' | 'newEpic'> => ({
  ...(old === undefined ? {} : { oldEpic: old }),
  ...(now === undefined ? {} : { newEpic: now }),
});

// The live epics among `ids`, by id, with their key, current title and colour. Read in the caller's snapshot.
async function liveEpics(db: Kysely<DB>, ids: readonly unknown[]): Promise<Map<string, EpicRef>> {
  const wanted = [
    ...new Set(ids.filter((id): id is string => typeof id === 'string' && UUID.test(id))),
  ];
  if (wanted.length === 0) return new Map();
  const found = await db
    .selectFrom('issue')
    .innerJoin('project', 'project.id', 'issue.project_id')
    .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
    .select(['issue.id', 'project.key', 'issue.number', 'issue.title', 'issue.epic_color'])
    .where(sql<SqlBool>`issue.id = any(${wanted}::uuid[])`)
    .where('issue.deleted_at', 'is', null)
    .where('type.level', '=', 'epic')
    .execute();
  return new Map(
    found.map((row) => [
      row.id,
      {
        key: `${row.key}-${row.number}`,
        title: row.title,
        color: (row.epic_color ?? EPIC_COLORS[0]) as EpicColor,
      },
    ]),
  );
}

// The history fields whose value is an id: the answer carries it as `oldId` and `newId`.
const ID_FIELDS = new Set(['status', 'type', 'assignee', 'parent']); // a custom field's rows are keyed by its id (UUID)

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
const historyCursor = z.tuple([cursorTime, bigintId]);
const decodeHistoryCursor = (cursor: string) => decodeCursor(cursor, historyCursor);

// `[updatedAt, id]` of the last issue `search` read.
const searchCursor = z.tuple([cursorTime, z.uuid()]);
const decodeSearchCursor = (cursor: string) => decodeCursor(cursor, searchCursor);

// `[deletedAt, id]` of the last deleted issue sent, the time to the microsecond (deleted issues design, "API").
const deletedCursor = z.tuple([cursorTime, z.uuid()]);
const decodeDeletedCursor = (cursor: string) => decodeCursor(cursor, deletedCursor);

// The rank of a new issue: after the project's highest. `rank` is collate "C", so the highest is byte by byte.
export async function rankAfterLast(trx: Kysely<DB>, projectId: string): Promise<string> {
  const last = await trx
    .selectFrom('issue')
    .select('rank')
    .where('project_id', '=', projectId)
    .orderBy('rank', 'desc')
    .limit(1)
    .executeTakeFirst();
  return generateKeyBetween(last?.rank ?? null, null);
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

// One changed custom value, as history writes it (decision 23).
type CustomChange = {
  fieldId: string;
  before: CustomValue | null;
  after: CustomValue | null;
  oldDisplay: string | null;
  newDisplay: string | null;
};

// The custom values a save changes (decisions 21 to 23): each sent value that differs from the stored one, checked against the fields the project shows for `typeId`, whose rows are read for share, last in the lock order. A value equal to the stored one is never checked, so a retired option or a person who lost access stays. Record keys are not lower-cased by the contract: lower-cased here, and a key repeated after that is refused rather than one of them silently kept. `write` is the new `custom_values`: the changed keys set, the cleared ones removed; `set` alone is what a create stores.
async function customChanges(
  trx: Kysely<DB>,
  projectId: string,
  typeId: string,
  stored: Readonly<Record<string, CustomValue>>,
  sent: UpdateIssue['customValues'],
): Promise<{
  refused: Record<string, string>;
  changes: CustomChange[];
  set: Record<string, CustomValue>;
  write: RawBuilder<Json>;
}> {
  const none = { refused: {}, changes: [], set: {}, write: sql<Json>`custom_values` };
  if (sent === undefined) return none;
  const entries = Object.entries(sent).map(([id, value]) => [id.toLowerCase(), value] as const);
  const patch = new Map(entries);
  if (patch.size !== entries.length) return { ...none, refused: { customValues: 'invalid_value' } };
  if (patch.size === 0) return none;
  const rows = await shownFields(trx, projectId, typeId)
    .where(sql<SqlBool>`f.id = any(${[...patch.keys()]}::uuid[])`)
    .forShare('f')
    .execute();
  const refused: Record<string, string> = {};
  for (const id of patch.keys())
    if (!rows.some((row) => row.id === id)) refused[`customValues.${id}`] = 'unknown';
  const changes: CustomChange[] = [];
  for (const field of rows.map(toProjectField)) {
    const key = `customValues.${field.id}`;
    const before = stored[field.id] ?? null;
    const value = lowerIds(field.type, patch.get(field.id) ?? null);
    if (sameValue(value, before)) continue;
    const checked = checkValue(field, value, before);
    if (!checked.ok) refused[key] = checked.code;
    // Trimmed text equal to the stored one, or an empty value for an empty field: nothing changes, nothing is asked.
    else if (sameValue(checked.value, before)) continue;
    else if (checked.value === null && field.required) refused[key] = 'required';
    else if (
      field.type === 'user' &&
      typeof checked.value === 'string' &&
      !(await findAssignee(trx, checked.value, projectId))
    )
      refused[key] = 'invalid_value';
    else
      changes.push({
        fieldId: field.id,
        before,
        after: checked.value,
        oldDisplay: displayOf(field, before),
        newDisplay: displayOf(field, checked.value),
      });
  }
  const set = Object.fromEntries(
    changes.flatMap((c) => (c.after === null ? [] : [[c.fieldId, c.after]])),
  );
  const cleared = changes.filter((c) => c.after === null).map((c) => c.fieldId);
  return {
    refused,
    changes,
    set,
    write: sql<Json>`(custom_values || ${JSON.stringify(set)}::jsonb) - ${cleared}::text[]`,
  };
}
