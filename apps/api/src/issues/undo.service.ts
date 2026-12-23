import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { Undone, UndoMove, Visibility } from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { readableProject } from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { mayPlan } from '../code/releases.service.js';
import { suggest } from '../code/suggestions.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { settingsError } from '../projects/config-command.js';
import { cardSignals } from './board-cards.js';
import { liveParents, lockEpic } from './epics.js';
import { actorColumns, json } from './history-rows.js';
import { IssueService, issueNotFound } from './issue.service.js';
import { parseIssueKey } from './issue-key.js';
import { type Place, placeBlock, placeOf, rankRow } from './rank.js';
import { sprintsOff } from './planning.service.js';
import { lockProject, settleIn, stillMay } from './sprint-settle.js';
import { applyTransition } from './transition-step.js';

const refuse = {
  issueNotFound,
  moveNotFound: () => apiError(404, 'move_not_found', 'Move not found'),
  movedMeanwhile: () => apiError(409, 'moved_meanwhile', 'The issue was moved meanwhile.'),
  changedMeanwhile: () => apiError(409, 'changed_meanwhile', 'The issue was edited meanwhile.'),
  placeChanged: () =>
    apiError(409, 'place_changed', 'The order around its old place changed meanwhile.'),
  sprintEnded: (name: string) => apiError(409, 'sprint_ended', `${name} has ended.`),
  epicGone: (key: string) =>
    apiError(409, 'epic_gone', `${key} was deleted or is no longer an epic.`),
};

const BACK = 'back where it was';

type Row = {
  id: string;
  kind: string;
  field_key: string | null;
  old_value: unknown;
  new_value: unknown;
  old_display: string | null;
  new_display: string | null;
  meta: Record<string, unknown>;
};
// The rows a move may hold, one of each at most: a transition, its resolution, an epic, a sprint and a place; or a release change (release planning design, "Undo"), which a request writes alone.
type Part = 'status' | 'resolution' | 'parent' | 'sprint' | 'rank' | 'release';
const partOf = (row: Pick<Row, 'kind' | 'field_key'>): Part | null =>
  row.kind === 'transitioned' && row.field_key === 'status'
    ? 'status'
    : row.kind === 'field_changed' &&
        (row.field_key === 'resolution' ||
          row.field_key === 'parent' ||
          row.field_key === 'sprint' ||
          row.field_key === 'rank' ||
          row.field_key === 'release')
      ? row.field_key
      : null;

const isId = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';
const placeIn = (meta: Record<string, unknown>): Place | null => {
  const between = meta.between as { low?: unknown; high?: unknown } | undefined;
  return between && isId(between.low) && isId(between.high)
    ? { low: between.low, high: between.high }
    : null;
};

// Undo of a move (undo design): the caller's own rows of one request on one issue (or a code rule's move, which anyone who may move the issue puts back: code rules design, decision 6), still its newest changes, written back as a new move under the same rights, workflow and locks as the board's move. The client names the request only; every value written back is read from history.
@Injectable()
export class UndoService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly issues: IssueService,
    private readonly audit: AuditLogService,
  ) {}

  async undo(access: Access, projectKey: string, input: UndoMove): Promise<Undone> {
    const { caller } = access;
    const project = await readableProject(this.db, access, projectKey);
    const card = parseIssueKey(input.key);
    if (!card || card.projectKey !== project.key) throw refuse.issueNotFound();
    const key = `${project.key}-${card.number}`;
    const move = input.move;

    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // The board move's order (decision 11): the project, the caller, a due sprint settled, then the issue.
        const locked = await lockProject(trx, project.id);
        await stillActive(trx, access, project.id);
        stillMay(access, locked, 'read');
        await settleIn(trx, this.audit, project.id);
        const current = await trx
          .selectFrom('issue')
          .select(['id', 'project_id', 'status_id', 'resolution', 'rank', 'sprint_id'])
          .where('project_id', '=', project.id)
          .where('number', '=', card.number)
          .where('deleted_at', 'is', null)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!current) throw refuse.issueNotFound();

        const rows = (await trx
          .selectFrom('issue_event')
          .select([
            sql<string>`id::text`.as('id'),
            'kind',
            'field_key',
            'old_value',
            'new_value',
            'old_display',
            'new_display',
            'meta',
            'source',
            'via',
          ])
          .where('issue_id', '=', current.id)
          .where('request_id', '=', move)
          // The caller's own move, or a code rule's, which anyone who may move the issue puts back (code rules design, decision 6).
          .where((eb) =>
            eb.or([
              eb.and([eb('actor_kind', '=', 'user'), eb('actor_id', '=', caller.userId)]),
              eb.and([eb('actor_kind', '=', 'automation'), sql<SqlBool>`meta ? 'rule'`]),
            ]),
          )
          .where('comment_id', 'is', null)
          .where('link_id', 'is', null)
          // By the column, not the text the id is answered as ("100" sorts before "99").
          .orderBy(sql`issue_event.id`)
          .execute()) as (Row & { source: string | null; via: string })[];
        const parts = new Map<Part, Row>();
        for (const row of rows) {
          const part = partOf(row);
          if (
            part === null ||
            parts.has(part) ||
            row.source !== null ||
            row.via === 'import' ||
            // A retired status's or type's bulk move, and a sprint's end carrying its issues: no person's move of this issue.
            'reason' in row.meta ||
            'sprintEnded' in row.meta ||
            // Ship or Cut moving unfinished work is not undone; an undo carries no earlier row to put back.
            'shipped' in row.meta ||
            (part === 'release' && typeof row.meta.before !== 'object')
          )
            throw refuse.moveNotFound();
          parts.set(part, row);
        }
        const status = parts.get('status');
        const resolution = parts.get('resolution');
        const parent = parts.get('parent');
        const sprint = parts.get('sprint');
        const rank = parts.get('rank');
        const release = parts.get('release');
        const between = rank && placeIn(rank.meta);
        const last = rows.at(-1);
        if (!last || (resolution && !status) || (rank && !between)) throw refuse.moveNotFound();
        const category = async (id: unknown) =>
          (
            await trx
              .selectFrom('status')
              .select('category')
              .where('id', '=', String(id))
              .executeTakeFirstOrThrow()
          ).category;
        const [from, to] = status
          ? [await category(status.old_value), await category(status.new_value)]
          : [null, null];
        const leftDone = from === 'done' && to !== 'done';
        const resolvedAt = status?.meta.resolvedAt;
        if (leftDone && typeof resolvedAt !== 'string') throw refuse.moveNotFound();
        // A block is not undoable: the request wrote no row on another issue. Rows of one request share the transaction's time, so issue_event_project finds them.
        const elsewhere = await trx
          .selectFrom('issue_event')
          .select('id')
          .where('project_id', '=', project.id)
          .where(
            sql<SqlBool>`occurred_at = (select e.occurred_at from issue_event e where e.id = ${last.id}::bigint)`,
          )
          .where('request_id', '=', move)
          .where('issue_id', '<>', current.id)
          .limit(1)
          .executeTakeFirst();
        // A release change may be one of many issues of one request (the adder, the epic's issues, set_release): each is undone on its own.
        if (elsewhere && !release) throw refuse.moveNotFound();

        const answer = async (): Promise<Undone> => {
          const issue = await this.issues.get(access, key, trx);
          const signals = await cardSignals(trx, {
            ids: [issue.id],
            viewer: caller.userId,
            since: null,
            from: '9999-12-31',
            usual: new Map(),
          });
          return {
            key: issue.key,
            status: issue.status,
            resolution: issue.resolution,
            sprint: issue.sprint ?? null,
            parent: issue.parent,
            lastChange: signals.get(issue.id)?.lastChange ?? null,
            version: issue.version,
          };
        };
        const row = subject('Issue', {
          id: current.id,
          projectId: project.id,
          projectVisibility: locked.visibility as Visibility,
        });
        const denied = (action: 'issue_transitioned' | 'issue_updated') =>
          new Denied({
            action,
            outcome: 'denied',
            ...byCaller(caller),
            target: { type: 'issue', id: current.id },
            details: { key },
          });
        if (status && !allowed(access.ability, 'transition', row))
          throw denied('issue_transitioned');
        if ((rank || sprint || parent) && !allowed(access.ability, 'update', row))
          throw denied('issue_updated');
        if (release && !mayPlan(access, project.id, locked.visibility as Visibility))
          throw denied('issue_updated');
        // The same undo again (a retry after a lost answer, or a second person's Put back of a rule's move): it happened, whatever came after it; after the rights, so only one who may make the move reads it as done.
        const again = await trx
          .selectFrom('issue_event')
          .select('id')
          .where('issue_id', '=', current.id)
          .where(sql<SqlBool>`meta->>'undoes' = ${move}`)
          .limit(1)
          .executeTakeFirst();
        if (again) return answer();

        if (locked.archived_at !== null) throw settingsError.archived();

        // Still the issue's newest changes: every writer of these rows holds the issue row's lock (or the project row's), so ids order them. Comments and imported Jira history change nothing here. Link events are written under FOR KEY SHARE only and are left out, so they never order a move: a link changes no status, sprint or place, and one to an issue the undoer cannot see must not refuse the Undo.
        const later = await trx
          .selectFrom('issue_event')
          .select(['kind', 'field_key'])
          .where('issue_id', '=', current.id)
          .where(sql<SqlBool>`id > ${last.id}::bigint`)
          .where('comment_id', 'is', null)
          .where('link_id', 'is', null)
          .where('source', 'is', null)
          .execute();
        if (later.some((change) => partOf(change) !== null)) throw refuse.movedMeanwhile();
        if (later.length > 0) throw refuse.changedMeanwhile();

        const sprintOf = (id: string | null) =>
          id === null
            ? undefined
            : trx
                .selectFrom('sprint')
                .select(['name', 'ended_at'])
                .where('id', '=', id)
                .executeTakeFirstOrThrow();
        const undoes = JSON.stringify({ undoes: move });
        const by = { ...actorColumns(caller), issue_id: current.id, project_id: project.id };

        // The epic first, as the move wrote it (epics design, "Undo"): the one it left must still be a live epic of this project, read FOR SHARE. The issue is still standard: a type change since would be a later row.
        if (parent) {
          const back = parent.old_value as string | null;
          const epic = back === null ? null : await lockEpic(trx, project.id, { id: back });
          if (typeof epic === 'string') throw refuse.epicGone(parent.old_display ?? key);
          const now = (await liveParents(trx, [current.id])).get(current.id)?.parent ?? null;
          await trx
            .updateTable('issue')
            .set({ parent_id: back })
            .where('id', '=', current.id)
            .execute();
          await trx
            .insertInto('issue_event')
            .values({
              ...by,
              kind: 'field_changed',
              field_key: 'parent',
              old_value: json(now?.id ?? null),
              new_value: json(back),
              old_display: now ? `${project.key}-${now.number}` : null,
              new_display: parent.old_display,
              meta: undoes,
            })
            .execute();
        }

        if (sprint) {
          // A project with sprints off takes no sprint, an Undo's included (sprints switch design).
          if (!locked.sprints) throw sprintsOff(locked.name);
          const back = sprint.old_value as string | null;
          const was = await sprintOf(back);
          // Open at the move (named on its row) and ended since: the list it left is gone.
          if (was && sprint.old_display !== null && was.ended_at !== null)
            throw refuse.sprintEnded(was.name);
          const now = await sprintOf(current.sprint_id);
          await trx
            .updateTable('issue')
            .set({ sprint_id: back })
            .where('id', '=', current.id)
            .execute();
          await trx
            .insertInto('issue_event')
            .values({
              ...by,
              kind: 'field_changed',
              field_key: 'sprint',
              old_value: json(current.sprint_id),
              new_value: json(back),
              old_display: now && now.ended_at === null ? now.name : null,
              new_display: was && was.ended_at === null ? was.name : null,
              meta: undoes,
            })
            .execute();
        }

        if (rank && between) {
          const ends = await trx
            .selectFrom('issue')
            .select(['id', 'rank'])
            .where(
              'id',
              'in',
              [between.low, between.high].filter((id) => id !== null),
            )
            .execute();
          const rankOf = (id: string | null) =>
            id === null ? null : (ends.find((end) => end.id === id)?.rank ?? undefined);
          const low = rankOf(between.low);
          const high = rankOf(between.high);
          if (low === undefined || high === undefined) throw refuse.placeChanged();
          const ids = [between.low, between.high].filter((id) => id !== null);
          // Neither neighbour moved since, alone or in a block (a rebalance writes no row and keeps the order)...
          const movedSince =
            ids.length > 0 &&
            (await trx
              .selectFrom('issue_event')
              .select('id')
              .where('issue_id', 'in', ids)
              .where('field_key', '=', 'rank')
              .where(sql<SqlBool>`id > ${last.id}::bigint`)
              .limit(1)
              .executeTakeFirst()) !== undefined;
          // ...and no row of the whole order lies between them now (at the start, the recorded row is still first). At the end the gap has no bound, and every issue created since goes there: one created after the move and never placed since stands after the old place, so it is left out and the card goes back before the first of them.
          const filedSince =
            high === null
              ? sql<SqlBool>`exists (select 1 from issue_event e where e.issue_id = issue.id and e.kind = 'created' and e.id > ${last.id}::bigint)
                  and not exists (select 1 from issue_event e where e.issue_id = issue.id and e.field_key = 'rank' and e.id > ${last.id}::bigint)`
              : sql<SqlBool>`false`;
          const { rows: gap } = await sql<{ taken: boolean | null; first: string | null }>`
            select bool_or(not (${filedSince})) as taken, min(rank) as first from issue
            where project_id = ${project.id} and id <> ${current.id}
              and (${low}::text is null or rank > ${low})
              and (${high}::text is null or rank < ${high})`.execute(trx);
          if (movedSince || gap[0]?.taken) throw refuse.placeChanged();
          const was = await placeOf(trx, project.id, current.rank);
          const [placed] =
            (await placeBlock(trx, project.id, [current], {
              low,
              high: high ?? gap[0]?.first ?? null,
              words: BACK,
            })) ?? [];
          if (placed !== undefined)
            await trx
              .insertInto('issue_event')
              .values(
                rankRow(caller, project.id, current, placed, BACK, { between: was, undoes: move }),
              )
              .execute();
        }

        if (release) await undoRelease(trx, current.id, project.id, release, by, undoes);

        if (status) {
          // A done issue stays in its sprint when the sprint ends, and an ended sprint's issue is in the backlog: when the sprint ended after the move, leaving done would not put it back in the list it left. When it had ended before, the issue left the backlog and goes back there. With sprints off the project has one list, every open issue, so the issue goes back to it, and no refusal names a hidden sprint (sprints switch design).
          if (to === 'done' && from !== 'done' && locked.sprints && current.sprint_id !== null) {
            const endedSince = await trx
              .selectFrom('sprint')
              .select('name')
              .where('id', '=', current.sprint_id)
              // In SQL: the two times keep their microseconds.
              .where('ended_at', '>', (eb) =>
                eb.selectFrom('issue_event').select('occurred_at').where('id', '=', status.id),
              )
              .executeTakeFirst();
            if (endedSince) throw refuse.sprintEnded(endedSince.name);
          }
          const back = resolution ? (resolution.old_value as string | null) : current.resolution;
          await applyTransition(
            trx,
            caller,
            current,
            {
              toStatusId: String(status.old_value),
              ...(back === null ? {} : { resolution: back }),
            },
            { undoes: move, ...(leftDone ? { resolvedAt: resolvedAt as string } : {}) },
          );
        }
        return answer();
      }),
    );
  }
}

type Before = {
  release: string | null;
  added: string | null;
  addedBy: string | null;
  addedAt: string | null;
  from: string | null;
  epic: string | null;
  excluded: boolean;
};

// Undo of a release change (release planning design, "Undo"): the earlier row and exclusion put back while the issue is still where the change put it and both releases are planned; a suggestion's Move goes back out of an open or shipped release (the trigger's one exemption) and the suggestion is pending again; the code is asked again, as planning asks it.
async function undoRelease(
  trx: Kysely<DB>,
  issueId: string,
  projectId: string,
  change: Row,
  by: Record<string, unknown>,
  undoes: string,
): Promise<void> {
  const before = change.meta.before as Before;
  const isMove = typeof change.meta.suggestion === 'string';
  const now = await trx
    .selectFrom('code_release_issue')
    .select('release_id')
    .where('issue_id', '=', issueId)
    .forUpdate()
    .executeTakeFirst();
  if ((now?.release_id ?? null) !== (change.new_value as string | null))
    throw refuse.movedMeanwhile();
  const releases = new Map(
    (
      await trx
        .selectFrom('code_release')
        .select(['id', 'name', 'cut_at'])
        .where('project_id', '=', projectId)
        .execute()
    ).map((r) => [r.id, r]),
  );
  const planned = (id: string | null) => id === null || releases.get(id)?.cut_at === null;
  if ((!isMove && !planned(now?.release_id ?? null)) || !planned(before.release))
    throw refuse.movedMeanwhile();
  const row = {
    added: before.added ?? 'planned',
    added_by: before.addedBy,
    added_at:
      before.addedAt === null ? sql<Date>`now()` : sql<Date>`${before.addedAt}::timestamptz`,
    from_release_id: before.from,
    epic_id: before.epic,
  };
  if (before.release === null)
    await trx.deleteFrom('code_release_issue').where('issue_id', '=', issueId).execute();
  else if (now !== undefined)
    await trx
      .updateTable('code_release_issue')
      .set({ ...row, release_id: before.release })
      .where('issue_id', '=', issueId)
      .execute();
  else
    await trx
      .insertInto('code_release_issue')
      .values({ ...row, release_id: before.release, issue_id: issueId })
      .execute();
  if (before.excluded)
    await trx
      .insertInto('code_release_exclusion')
      .values({ issue_id: issueId, excluded_by: (by.actor_id as string | null) ?? null })
      .onConflict((oc) => oc.column('issue_id').doNothing())
      .execute();
  else await trx.deleteFrom('code_release_exclusion').where('issue_id', '=', issueId).execute();
  if (isMove)
    await trx
      .updateTable('code_release_suggestion')
      .set({
        answer: null,
        answered_by: null,
        answered_at: null,
        answered_via: null,
        answered_client: null,
      })
      .where('id', '=', change.meta.suggestion as string)
      .execute();
  // Back in a planned release, the issue gets the check planning it gives: a take-out had deleted its pending suggestion.
  await suggest(trx, projectId, [issueId]);
  // The change reversed: from where it put the issue back to where it was (the next release's fact set included).
  await trx
    .insertInto('issue_event')
    .values({
      ...(by as ReturnType<typeof actorColumns> & { issue_id: string; project_id: string }),
      kind: 'field_changed',
      field_key: 'release',
      old_value: json(change.new_value),
      new_value: json(change.old_value),
      old_display: change.new_display,
      new_display: change.old_display,
      meta: undoes,
    })
    .execute();
}
