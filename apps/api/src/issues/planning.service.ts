import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ChangeSprint,
  type CreateSprint,
  OPEN_SPRINTS_CAP,
  type PlacedIssues,
  type PlaceIssues,
  SPRINT_NUMBER,
  type SprintList,
  type Visibility,
} from '@wilco/contracts';
import { generateNKeysBetween } from 'fractional-indexing';
import { type Kysely, type SqlBool, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { readableProject } from '../access/visible-projects.js';
import {
  type AuditDetails,
  AuditLogService,
  byCaller,
  Denied,
} from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { settingsError } from '../projects/config-command.js';
import { actorColumns, json } from './history-rows.js';
import { parseIssueKey } from './issue-key.js';
import {
  addDays,
  carryOver,
  daysBetween,
  inBacklog,
  lockProject,
  settleIn,
  settleSprints,
  sprintList,
  stillMay,
  todayOf,
} from './sprint-settle.js';

const refuse = {
  sprintNotFound: () => apiError(404, 'sprint_not_found', 'Sprint not found'),
  sprintEnded: () => apiError(409, 'sprint_ended', 'This sprint has ended.'),
  sprintNotActive: () =>
    apiError(409, 'sprint_not_active', 'Only the running sprint can end early.'),
  tooManySprints: () =>
    apiError(422, 'too_many_sprints', `A project has at most ${OPEN_SPRINTS_CAP} open sprints.`),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This sprint has changed since you loaded it.', { version }),
};

type ReadableProject = { id: string; key: string; visibility: string };
// A key longer than this is rewritten with the whole project's order (decision 8).
export const RANK_REBALANCE_LENGTH = 64;

type Moving = {
  id: string;
  number: number;
  rank: string;
  sprint_id: string | null;
  sprint_number: number | null;
  sprint_name: string | null;
  sprint_ended: boolean;
  done: boolean;
};
// The list a body moves issues into: a sprint, or the backlog (null).
type Target = { id: string; number: number; name: string } | null;
type Between = { low: string | null; high: string | null; words: string };
type SprintAction = 'sprint_created' | 'sprint_changed' | 'sprint_ended';
// A refusal's action with the details of that very action, so the entry type-checks without a cast.
type SprintRefusal = { [A in SprintAction]: { action: A; details: AuditDetails[A] } }[SprintAction];

// A sprint number from the path: anything that cannot be one is a sprint that is not there (M3 decision 4).
const sprintNumber = (raw: string): number | null => (SPRINT_NUMBER.test(raw) ? Number(raw) : null);

// The MCP words (decision 26) are not sprint names (decision 13).
const RESERVED = new Set(['current', 'next', 'backlog']);
// Compared as a reader sees the name: compatibility forms folded (fullwidth letters) and invisible format characters (a zero-width space, a soft hyphen) dropped.
const reservedName = (name: string | undefined) =>
  name !== undefined &&
  RESERVED.has(
    name
      .normalize('NFKC')
      .replace(/\p{Cf}/gu, '')
      .trim()
      .toLocaleLowerCase('en'),
  );

// Plans the project's order and sprints: with IssueService the writer of `issue` and `issue_event`; write-path.spec.ts pins which files may write `sprint`.
@Injectable()
export class PlanningService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async sprints(access: Access, projectKey: string): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    await settleSprints(this.db, this.audit, project.id);
    return sprintList(this.db, project.id);
  }

  // Moves issues as one block next to one anchor and, with `sprint`, into a sprint or the backlog, writing a rank row and a sprint row per issue that changed; never `version` or `updated_at` (decisions 3 to 8, 19).
  async place(access: Access, projectKey: string, input: PlaceIssues): Promise<PlacedIssues> {
    const project = await readableProject(this.db, access, projectKey);
    // The right first, before any key is read or the lock taken (decision 20); asked again per issue under the lock for a role lost while this waited.
    const may = subject('Issue', {
      id: 'any',
      projectId: project.id,
      projectVisibility: project.visibility as Visibility,
    });
    if (!allowed(access.ability, 'update', may)) {
      const first = parseIssueKey(input.keys[0] ?? '');
      await this.audit.record({
        action: 'issue_updated',
        outcome: 'denied',
        ...byCaller(access.caller),
        target: { type: 'project', id: project.id },
        details: { key: first ? `${first.projectKey}-${first.number}` : project.key },
      });
      throw forbidden();
    }
    // A key of another project is not an issue of this one: the answer for a missing key.
    const numberOf = (key: string, field: string): number => {
      const parsed = parseIssueKey(key);
      if (!parsed || parsed.projectKey !== project.key)
        throw validationFailed({ [field]: 'unknown' });
      return parsed.number;
    };
    const numbers = input.keys.map((key) => numberOf(key, 'keys'));
    // The one write path refuses one issue twice itself: a caller may skip the contracts (decision 41).
    if (new Set(numbers).size !== numbers.length) throw validationFailed({ keys: 'repeated' });
    const anchorField: 'before' | 'after' | undefined =
      input.before !== undefined ? 'before' : input.after !== undefined ? 'after' : undefined;
    const anchor =
      anchorField === undefined
        ? undefined
        : { field: anchorField, number: numberOf(input[anchorField] ?? '', anchorField) };

    return this.audit.refusals(() =>
      this.inPlan(access, project.id, 'read', async (trx, locked) => {
        const found = await trx
          .selectFrom('issue')
          .leftJoin('sprint', 'sprint.id', 'issue.sprint_id')
          .select([
            'issue.id',
            'issue.number',
            'issue.rank',
            'issue.sprint_id',
            'sprint.number as sprint_number',
            'sprint.name as sprint_name',
            sql<boolean>`sprint.ended_at is not null`.as('sprint_ended'),
            sql<boolean>`issue.resolved_at is not null`.as('done'),
          ])
          .where('issue.project_id', '=', project.id)
          .where('issue.deleted_at', 'is', null)
          .where(sql<SqlBool>`issue.number = any(${numbers}::int[])`)
          // The issue rows too, after the project row (no cycle: an edit or a transition never waits on the project row while it holds an issue row), so a close this waited for is seen as done (decision 38).
          .forNoKeyUpdate('issue')
          .execute();
        const moving: Moving[] = [];
        for (const number of numbers) {
          const row = found.find((issue) => issue.number === number);
          if (!row) throw validationFailed({ keys: 'unknown' });
          moving.push(row);
        }
        for (const row of moving)
          if (
            !allowed(
              access.ability,
              'update',
              subject('Issue', {
                id: row.id,
                projectId: project.id,
                projectVisibility: locked.visibility as Visibility,
              }),
            )
          )
            throw new Denied({
              action: 'issue_updated',
              outcome: 'denied',
              ...byCaller(access.caller),
              target: { type: 'issue', id: row.id },
              details: { key: `${project.key}-${row.number}` },
            });

        const target =
          input.sprint === undefined ? undefined : await openSprint(trx, project.id, input.sprint);
        const ids = moving.map((row) => row.id);
        const between = await neighbours(trx, project, ids, input.at, anchor, target);
        // Decision 7: when the rows strictly between the neighbours are exactly the moved ones in this order, they keep their keys. ponytail: judged in the whole order, so a row of another list or a deleted row in the gap makes a move that changes nothing on screen write once (new keys, a rank row); the repeat is a no-op. Judge it within the target list if those rows ever matter.
        let ranks: string[] | null = null;
        if (between) {
          const { rows: inGap } = await sql<{ id: string }>`
            select id from issue
            where project_id = ${project.id}
              and (${between.low}::text is null or rank > ${between.low})
              and (${between.high}::text is null or rank < ${between.high})
            order by rank`.execute(trx);
          const inPlace = inGap.length === ids.length && inGap.every((row, i) => row.id === ids[i]);
          if (!inPlace) ranks = generateNKeysBetween(between.low, between.high, ids.length);
        }
        // An issue of an ended sprint is already in the backlog (decision 18): sending it there changes nothing.
        const movesSprint = (row: Moving): boolean =>
          target !== undefined &&
          (target === null
            ? row.sprint_id !== null && !row.sprint_ended
            : row.sprint_id !== target.id);
        const sprintAfter = (row: Moving): string | null =>
          movesSprint(row) ? (target?.id ?? null) : row.sprint_id;
        // A done issue stays in the sprint it was done in (decision 38).
        if (moving.some((row) => row.done && movesSprint(row)))
          throw validationFailed({ keys: 'done' });

        if (ranks !== null || moving.some(movesSprint)) {
          const newRanks = moving.map((row, i) => ranks?.[i] ?? row.rank);
          await sql`
            update issue set rank = v.rank, sprint_id = v.sprint_id
            from unnest(${ids}::uuid[], ${newRanks}::text[], ${moving.map(sprintAfter)}::uuid[]) as v(id, rank, sprint_id)
            where issue.id = v.id`.execute(trx);
          if (ranks?.some((rank) => rank.length > RANK_REBALANCE_LENGTH)) {
            await rebalance(trx, project.id);
            const fresh = await trx
              .selectFrom('issue')
              .select(['id', 'rank'])
              .where(sql<SqlBool>`id = any(${ids}::uuid[])`)
              .execute();
            ranks = moving.map(
              (row) => fresh.find((issue) => issue.id === row.id)?.rank ?? row.rank,
            );
          }
          const by = {
            ...actorColumns(access.caller),
            project_id: project.id,
            kind: 'field_changed',
          };
          const history = moving.flatMap((row, i) => [
            ...(movesSprint(row)
              ? [
                  {
                    ...by,
                    issue_id: row.id,
                    field_key: 'sprint',
                    old_value: json(row.sprint_id),
                    new_value: json(target?.id ?? null),
                    // An ended sprint's issue was in the backlog: it is shown as coming from there.
                    old_display: row.sprint_ended ? null : row.sprint_name,
                    new_display: target?.name ?? null,
                  },
                ]
              : []),
            ...(ranks !== null && between
              ? [
                  {
                    ...by,
                    issue_id: row.id,
                    field_key: 'rank',
                    old_value: json(row.rank),
                    new_value: json(ranks[i]),
                    old_display: null,
                    new_display:
                      i === 0 ? between.words : `after ${project.key}-${moving[i - 1]?.number}`,
                  },
                ]
              : []),
          ]);
          if (history.length > 0) await trx.insertInto('issue_event').values(history).execute();
        }
        return {
          issues: moving.map((row) => ({
            key: `${project.key}-${row.number}`,
            sprint: movesSprint(row)
              ? target === null || target === undefined
                ? null
                : { number: target.number, name: target.name }
              : row.sprint_number !== null && row.sprint_name !== null && !row.sprint_ended
                ? { number: row.sprint_number, name: row.sprint_name }
                : null,
          })),
        };
      }),
    );
  }

  async createSprint(access: Access, projectKey: string, input: CreateSprint): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    await this.mayPlan(access, project, {
      action: 'sprint_created',
      details: { projectId: project.id },
    });
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.inPlan(access, project.id, 'plan', async (trx) => {
      const open = await trx
        .selectFrom('sprint')
        .select([
          sql<string>`end_date::text`.as('end'),
          sql<number>`end_date - start_date + 1`.as('days'),
        ])
        .where('project_id', '=', project.id)
        .where('ended_at', 'is', null)
        .orderBy('start_date', 'desc')
        .execute();
      if (open.length >= OPEN_SPRINTS_CAP) throw refuse.tooManySprints();
      const last = open[0];
      // The chain (decision 13): the first sprint names its day; every later one starts the day after the last ends.
      let start: string;
      if (last) {
        if (input.startDate !== undefined) throw validationFailed({ startDate: 'chained' });
        start = addDays(last.end, 1);
      } else {
        if (input.startDate === undefined) throw validationFailed({ startDate: 'required' });
        const day = await todayOf(trx);
        if (input.startDate < day) throw validationFailed({ startDate: 'too_small' });
        if (input.startDate > addDays(day, 365)) throw validationFailed({ startDate: 'too_big' });
        start = input.startDate;
      }
      const days = input.weeks !== undefined ? input.weeks * 7 : (last?.days ?? 14);
      const { next } = await trx
        .selectFrom('sprint')
        .select(sql<number>`coalesce(max(number), 0) + 1`.as('next'))
        .where('project_id', '=', project.id)
        .executeTakeFirstOrThrow();
      const { id } = await trx
        .insertInto('sprint')
        .values({
          project_id: project.id,
          number: next,
          name: input.name ?? `Sprint ${next}`,
          goal: input.goal ?? '',
          start_date: start,
          end_date: addDays(start, days - 1),
          created_by: access.caller.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(
        {
          action: 'sprint_created',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id },
          details: { projectId: project.id, number: next },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  async changeSprint(
    access: Access,
    projectKey: string,
    raw: string,
    input: ChangeSprint,
  ): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    const number = sprintNumber(raw);
    // The right first, so a refusal is recorded whatever the path holds; never the raw path in the record.
    await this.mayPlan(access, project, {
      action: 'sprint_changed',
      details: number === null ? { projectId: project.id } : { projectId: project.id, number },
    });
    if (number === null) throw refuse.sprintNotFound();
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.inPlan(access, project.id, 'plan', async (trx) => {
      const day = await todayOf(trx);
      const sprint = await trx
        .selectFrom('sprint')
        .select([
          'id',
          'name',
          'goal',
          'version',
          'ended_at',
          sql<string>`start_date::text`.as('start'),
          sql<string>`end_date::text`.as('end'),
          sql<boolean>`start_date <= ${day}::date`.as('started'),
          sql<boolean>`exists (select from sprint e where e.project_id = sprint.project_id and e.ended_at is null and e.start_date < sprint.start_date)`.as(
            'chained',
          ),
        ])
        .where('project_id', '=', project.id)
        .where('number', '=', number)
        .executeTakeFirst();
      if (!sprint) throw refuse.sprintNotFound();
      if (sprint.ended_at !== null) throw refuse.sprintEnded();
      if (input.version !== sprint.version) throw refuse.versionConflict(sprint.version);

      // A moved start moves the whole sprint; a new end changes its length (decision 14).
      const start = input.startDate ?? sprint.start;
      const end = input.endDate ?? addDays(sprint.end, daysBetween(sprint.start, start));
      const fields: Record<string, string> = {};
      if (start !== sprint.start) {
        if (sprint.started) fields.startDate = 'started';
        else if (sprint.chained) fields.startDate = 'chained';
        else if (start < day) fields.startDate = 'too_small';
        else if (start > addDays(day, 365)) fields.startDate = 'too_big';
      }
      if (end < start || end < day) fields.endDate = 'too_small';
      else if (daysBetween(start, end) >= 28) fields.endDate = 'too_big';
      if (Object.keys(fields).length > 0) throw validationFailed(fields);

      const changed = (
        [
          ['name', input.name !== undefined && input.name !== sprint.name],
          ['goal', input.goal !== undefined && input.goal !== sprint.goal],
          ['startDate', start !== sprint.start],
          ['endDate', end !== sprint.end],
        ] as const
      ).flatMap(([field, differs]) => (differs ? [field] : []));
      if (changed.length === 0) return sprintList(trx, project.id);

      await trx
        .updateTable('sprint')
        .set((eb) => ({
          name: input.name ?? sprint.name,
          goal: input.goal ?? sprint.goal,
          start_date: start,
          end_date: end,
          version: eb('version', '+', 1),
        }))
        .where('id', '=', sprint.id)
        .execute();
      // The rest of the chain moves by the same days, so it stays whole.
      const shift = daysBetween(sprint.end, end);
      const shifted =
        shift === 0
          ? 0
          : Number(
              (
                await sql`
                  update sprint set start_date = start_date + ${shift}::int, end_date = end_date + ${shift}::int, version = version + 1
                  where project_id = ${project.id} and ended_at is null and id <> ${sprint.id} and start_date > ${sprint.start}::date`.execute(
                  trx,
                )
              ).numAffectedRows ?? 0,
            );
      await this.audit.record(
        {
          action: 'sprint_changed',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id: sprint.id },
          // How many later sprints moved with it (decision 14): no date changes without a record.
          details: { projectId: project.id, number, fields: changed, shifted },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  // Ends the running sprint today (decision 15): its unfinished issues move to the next sprint, which begins today, or to the backlog; every planned sprint moves earlier by the days saved.
  async endSprint(access: Access, projectKey: string, raw: string): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    const number = sprintNumber(raw);
    // The right first, so a refusal is recorded whatever the path holds; never the raw path in the record.
    await this.mayPlan(access, project, {
      action: 'sprint_ended',
      details: number === null ? { projectId: project.id } : { projectId: project.id, number },
    });
    if (number === null) throw refuse.sprintNotFound();
    return this.inPlan(access, project.id, 'plan', async (trx) => {
      const day = await todayOf(trx);
      const sprint = await trx
        .selectFrom('sprint')
        .select([
          'id',
          'number',
          'name',
          'ended_at',
          sql<boolean>`start_date <= ${day}::date`.as('started'),
        ])
        .where('project_id', '=', project.id)
        .where('number', '=', number)
        .executeTakeFirst();
      if (!sprint) throw refuse.sprintNotFound();
      if (sprint.ended_at !== null || !sprint.started) throw refuse.sprintNotActive();
      await trx
        .updateTable('sprint')
        .set((eb) => ({ end_date: day, version: eb('version', '+', 1) }))
        .where('id', '=', sprint.id)
        .execute();
      const next = await trx
        .selectFrom('sprint')
        .select(['id', 'name', sql<string>`start_date::text`.as('start')])
        .where('project_id', '=', project.id)
        .where('ended_at', 'is', null)
        .where('id', '<>', sprint.id)
        .orderBy('start_date')
        .limit(1)
        .executeTakeFirst();
      // The chain moves earlier by the days saved, so the next sprint begins today and stays whole.
      const saved = next ? daysBetween(day, next.start) : 0;
      const shifted =
        saved > 0
          ? Number(
              (
                await sql`
                  update sprint set start_date = start_date - ${saved}::int, end_date = end_date - ${saved}::int, version = version + 1
                  where project_id = ${project.id} and ended_at is null and id <> ${sprint.id}`.execute(
                  trx,
                )
              ).numAffectedRows ?? 0,
            )
          : 0;
      await carryOver(
        trx,
        this.audit,
        project.id,
        [sprint],
        next ? { id: next.id, name: next.name } : null,
        actorColumns(access.caller),
        byCaller(access.caller),
        true,
        shifted,
      );
      return sprintList(trx, project.id);
    });
  }

  // Every planning command's start, held once: the project lock (decision 3), the caller still active and still allowed on the project as it is now (decision 37), then due sprints settled, all before `work` sees the project.
  private inPlan<T>(
    access: Access,
    projectId: string,
    action: 'plan' | 'read',
    work: (trx: Kysely<DB>, locked: { visibility: string }) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, projectId);
      await stillActive(trx, access, projectId);
      // A project made private while this waited: a missing project now.
      stillMay(access, locked, action);
      // After the ability, as M7 orders it: an archived project takes no planning, and nothing in it is settled (decision 37).
      if (locked.archived_at !== null) throw settingsError.archived();
      await settleIn(trx, this.audit, projectId);
      return work(trx, locked);
    });
  }

  // Readable without the right (a Viewer, a read token): 403, recorded before any lock is taken (decision 20).
  private async mayPlan(
    access: Access,
    project: ReadableProject,
    refusal: SprintRefusal,
  ): Promise<void> {
    const row = subject('Project', {
      id: project.id,
      visibility: project.visibility as Visibility,
    });
    if (allowed(access.ability, 'plan', row)) return;
    await this.audit.record({
      ...refusal,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'project', id: project.id },
    });
    throw forbidden();
  }
}

// The sprint a body names by number (decision 23): unknown is a field error, ended is 409.
async function openSprint(
  trx: Kysely<DB>,
  projectId: string,
  number: number | null,
): Promise<Target> {
  if (number === null) return null;
  const sprint = await trx
    .selectFrom('sprint')
    .select(['id', 'number', 'name', 'ended_at'])
    .where('project_id', '=', projectId)
    .where('number', '=', number)
    .executeTakeFirst();
  if (!sprint) throw validationFailed({ sprint: 'unknown' });
  if (sprint.ended_at !== null) throw refuse.sprintEnded();
  return { id: sprint.id, number: sprint.number, name: sprint.name };
}

// Where the block goes (decisions 3, 4): the anchor's rank and its neighbour, both read under the project lock, among every row of the project but the moved ones (deleted rows keep their ranks: the unique key covers them). Null: no place was sent, the order is kept.
async function neighbours(
  trx: Kysely<DB>,
  project: ReadableProject,
  ids: readonly string[],
  at: 'top' | 'bottom' | undefined,
  anchor: { field: 'before' | 'after'; number: number } | undefined,
  target: Target | undefined,
): Promise<Between | null> {
  const others = sql<SqlBool>`issue.project_id = ${project.id} and not (issue.id = any(${ids}::uuid[]))`;
  const below = async (rank: string) =>
    (
      await sql<{
        rank: string;
      }>`select rank from issue where ${others} and rank < ${rank} order by rank desc limit 1`.execute(
        trx,
      )
    ).rows[0]?.rank ?? null;
  const above = async (rank: string) =>
    (
      await sql<{
        rank: string;
      }>`select rank from issue where ${others} and rank > ${rank} order by rank limit 1`.execute(
        trx,
      )
    ).rows[0]?.rank ?? null;

  if (anchor) {
    const row = await trx
      .selectFrom('issue')
      .select('rank')
      .where('project_id', '=', project.id)
      .where('number', '=', anchor.number)
      .where('deleted_at', 'is', null)
      .where(sql<SqlBool>`not (id = any(${ids}::uuid[]))`)
      .executeTakeFirst();
    if (!row) throw validationFailed({ [anchor.field]: 'unknown' });
    const key = `${project.key}-${anchor.number}`;
    return anchor.field === 'before'
      ? { low: await below(row.rank), high: row.rank, words: `before ${key}` }
      : { low: row.rank, high: await above(row.rank), words: `after ${key}` };
  }
  if (at === undefined) return null;
  const inList = target
    ? sql<SqlBool>`issue.sprint_id = ${target.id} and issue.deleted_at is null`
    : inBacklog;
  const words = `${at} of ${target ? target.name : 'the backlog'}`;
  const { rows } = await sql<{ rank: string }>`
    select rank from issue where ${others} and ${inList}
    order by rank ${sql.raw(at === 'top' ? 'asc' : 'desc')} limit 1`.execute(trx);
  const edge = rows[0]?.rank;
  if (edge === undefined) {
    // An empty list: after the last issue of the whole order, where a new issue would go (decision 4).
    const last =
      (
        await sql<{
          rank: string;
        }>`select rank from issue where ${others} order by rank desc limit 1`.execute(trx)
      ).rows[0]?.rank ?? null;
    return { low: last, high: null, words };
  }
  return at === 'top'
    ? { low: await below(edge), high: edge, words }
    : { low: edge, high: await above(edge), words };
}

// Short, evenly spread keys for the whole project in its current order (decision 8): the order does not change, so no history and no version. ponytail: every row of the project in one statement; a window around the long keys if it is ever measured slow.
async function rebalance(trx: Kysely<DB>, projectId: string): Promise<void> {
  const rows = await trx
    .selectFrom('issue')
    .select('id')
    .where('project_id', '=', projectId)
    .orderBy('rank')
    .execute();
  const keys = generateNKeysBetween(null, null, rows.length);
  await sql`
    update issue set rank = v.rank
    from unnest(${rows.map((row) => row.id)}::uuid[], ${keys}::text[]) as v(id, rank)
    where issue.id = v.id`.execute(trx);
}
