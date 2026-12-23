import { randomUUID } from 'node:crypto';
import { subject } from '@casl/ability';
import type { SprintList, Visibility } from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { projectNotFound } from '../access/visible-projects.js';
import type { AuditEntry, AuditLogService } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { forbidden } from '../http/api-error.js';
import { type actorColumns, json, systemColumns } from './history-rows.js';

// The organisation's day (decision 12): its settings.timeZone when PostgreSQL knows that zone, UTC otherwise, so a bad setting never fails a read. pg_timezone_names reads every zone file (about 4 ms), so it is asked only when a zone is set. ponytail: one zone for the organisation, looked up on each use; read it once per request. `PATCH /organisation` (organisation.service.ts) is the one writer: it takes only a zone both the runtime and pg_timezone_names know, so the fallback serves a row changed by hand.
// The zone is named once, so the board's days and "today" agree (part B).
export const orgZone = sql<string>`coalesce((select case when o.settings ? 'timeZone' then (select z.name from pg_timezone_names z where z.name = o.settings->>'timeZone') end from organisation o limit 1), 'UTC')`;
export const today = sql<string>`((now() at time zone ${orgZone})::date)`;

// The organisation's day as `YYYY-MM-DD`.
export async function todayOf(db: Kysely<DB>): Promise<string> {
  const { rows } = await sql<{ day: string }>`select ${today}::text as day`.execute(db);
  const day = rows[0]?.day;
  if (day === undefined) throw new Error('The database has no today.');
  return day;
}

// The backlog (decision 18): live, unfinished, and in no sprint that is still open. Over `issue` unaliased.
export const inBacklog = sql<SqlBool>`(issue.deleted_at is null and issue.resolved_at is null and (issue.sprint_id is null or exists (select from sprint s where s.id = issue.sprint_id and s.ended_at is not null)))`;
// The backlog of a project with sprints off (sprints switch design): every live, unfinished issue, whatever sprint it was in.
export const openIssue = sql<SqlBool>`(issue.deleted_at is null and issue.resolved_at is null)`;

// The project row, `for no key update`: every planning command and every create in the project wait for the one before (decision 3). It answers the row as it is now, under the lock (decision 37): its visibility, its archive (M7), whether an import runs (M4), and its name and sprints switch (sprints switch design).
export const lockProject = (trx: Kysely<DB>, projectId: string) =>
  trx
    .selectFrom('project')
    .select(['id', 'key', 'name', 'visibility', 'archived_at', 'importing_since', 'sprints'])
    .where('id', '=', projectId)
    .forNoKeyUpdate()
    .executeTakeFirstOrThrow();

// After the lock and stillActive: the caller still reads the project as it is now (else it is a missing project, unrecorded) and still holds `action` on it (else a plain 403, unrecorded, as stillActive answers a lost role). The archive is the caller's next check: PlanningService refuses every command in an archived project right after this, a create only after its repeat check (M7 decision 17).
export function stillMay(
  access: Access,
  row: { id: string; visibility: string },
  action: 'plan' | 'read',
): void {
  const project = subject('Project', { id: row.id, visibility: row.visibility as Visibility });
  if (!allowed(access.ability, 'read', project)) throw projectNotFound(); // the very refusal readableProject answers (visible-projects.ts)
  if (action !== 'read' && !allowed(access.ability, action, project)) throw forbidden();
}

// Day arithmetic on `YYYY-MM-DD` in UTC, where every day has 24 hours.
const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);
export const addDays = (day: string, days: number): string =>
  new Date((dayNumber(day) + days) * DAY).toISOString().slice(0, 10);

type SprintRow = {
  number: number;
  name: string;
  goal: string;
  version: number;
  start: string;
  end: string;
  started: boolean;
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  unsized: number;
};

// The open sprints by start date with their size tallies (decision 25), the organisation's day, the last sprint that ended, and the ended ones of the numbers `ended` asks for by name (to name one an address keeps; minors round 3: not every ended sprint on every read). A read: callers settle first (Task 6).
export async function sprintList(
  db: Kysely<DB>,
  projectId: string,
  ended: readonly number[] = [],
): Promise<SprintList> {
  // One day for the whole answer, even when the reads straddle midnight, and one look-up of the zone.
  const day = await todayOf(db);
  const { rows } = await sql<SprintRow>`
    select s.number, s.name, s.goal, s.version, s.start_date::text as start, s.end_date::text as "end",
      s.start_date <= ${day}::date as started,
      count(i.id) filter (where i.size = 'XS')::int as xs,
      count(i.id) filter (where i.size = 'S')::int as s,
      count(i.id) filter (where i.size = 'M')::int as m,
      count(i.id) filter (where i.size = 'L')::int as l,
      count(i.id) filter (where i.size = 'XL')::int as xl,
      count(i.id) filter (where i.size is null)::int as unsized
    from sprint s
    left join issue i on i.project_id = s.project_id and i.sprint_id = s.id and i.deleted_at is null
    where s.project_id = ${projectId} and s.ended_at is null
    group by s.id
    order by s.start_date`.execute(db);
  const endedOnes = db
    .selectFrom('sprint')
    .select(['number', 'name', sql<string>`end_date::text`.as('end')])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is not', null)
    .orderBy('end_date', 'desc')
    .orderBy('number', 'desc');
  const last = await endedOnes.limit(1).executeTakeFirst();
  const named = ended.length === 0 ? [] : await endedOnes.where('number', 'in', ended).execute();
  return {
    today: day,
    sprints: rows.map((row) => ({
      number: row.number,
      name: row.name,
      goal: row.goal,
      startDate: row.start,
      endDate: row.end,
      state: row.started ? 'active' : 'planned',
      version: row.version,
      tally: { XS: row.xs, S: row.s, M: row.m, L: row.l, XL: row.xl, none: row.unsized },
    })),
    lastEnded: last ? { number: last.number, name: last.name, endDate: last.end } : null,
    ended: named.map(({ number, name }) => ({ number, name })),
  };
}

type Ending = { id: string; number: number; name: string };
type HistoryActor = ReturnType<typeof actorColumns> | ReturnType<typeof systemColumns>;

// Ends `ended` and moves their unfinished live issues (resolved_at is null, decision 16) to `next`, or to the backlog when it is null, one history row per issue under `by`; done issues stay where they were done. The caller holds the project lock.
export async function carryOver(
  trx: Kysely<DB>,
  audit: AuditLogService,
  projectId: string,
  ended: readonly Ending[],
  next: { id: string; name: string } | null,
  by: HistoryActor,
  entry: Pick<AuditEntry, 'actor' | 'origin'>,
  early: boolean,
  shifted: number, // planned sprints an early end moved earlier; 0 for a settle
): Promise<void> {
  const ids = ended.map((sprint) => sprint.id);
  // PostgreSQL 18 answers the row as it was before the update as `old`.
  const { rows: moved } = await sql<{ id: string; from_sprint: string }>`
    update issue set sprint_id = ${next?.id ?? null}
    where project_id = ${projectId} and sprint_id = any(${ids}::uuid[]) and resolved_at is null and deleted_at is null
    returning issue.id, old.sprint_id as from_sprint`.execute(trx);
  const of = new Map(ended.map((sprint) => [sprint.id, sprint]));
  if (moved.length > 0)
    await trx
      .insertInto('issue_event')
      .values(
        moved.map((row) => ({
          ...by,
          issue_id: row.id,
          project_id: projectId,
          kind: 'field_changed',
          field_key: 'sprint',
          old_value: json(row.from_sprint),
          new_value: json(next?.id ?? null),
          old_display: of.get(row.from_sprint)?.name ?? null,
          new_display: next?.name ?? null,
          meta: JSON.stringify({ sprintEnded: of.get(row.from_sprint)?.number }),
        })),
      )
      .execute();
  // Stamped as this statement runs, after the project lock, not at the transaction's start: a move that held the lock first is always before the end (an Undo of a move into Done compares the two).
  await sql`update sprint set ended_at = statement_timestamp(), version = version + 1 where id = any(${ids}::uuid[])`.execute(
    trx,
  );
  for (const sprint of ended)
    await audit.record(
      {
        action: 'sprint_ended',
        outcome: 'success',
        ...entry,
        target: { type: 'sprint', id: sprint.id },
        details: {
          projectId,
          number: sprint.number,
          early,
          moved: moved.filter((row) => row.from_sprint === sprint.id).length,
          shifted,
        },
      },
      trx,
    );
}

// The open sprints whose last day has passed, oldest first.
const due = (db: Kysely<DB>, projectId: string) =>
  db
    .selectFrom('sprint')
    .select(['id', 'number', 'name'])
    .where('project_id', '=', projectId)
    // Nothing is settled in an archived project (decision 37): its sprints stay as they were archived. Nor in one with sprints off (sprints switch design): its hidden sprints come back as they were, and settle at the first read after.
    .where('project_id', 'in', (eb) =>
      eb
        .selectFrom('project')
        .select('id')
        .where('archived_at', 'is', null)
        .where('sprints', '=', true),
    )
    .where('ended_at', 'is', null)
    .where(sql<SqlBool>`end_date < ${today}`)
    .orderBy('start_date');

// Ends every open sprint of the project whose last day has passed and moves its unfinished issues to the first open sprint that has not ended by today, or to the backlog (decision 16). The caller holds the project lock. Written by the system, never by whoever caused it (decision 17).
export async function settleIn(
  trx: Kysely<DB>,
  audit: AuditLogService,
  projectId: string,
): Promise<void> {
  const ending = await due(trx, projectId).execute();
  if (ending.length === 0) return;
  const next = await trx
    .selectFrom('sprint')
    .select(['id', 'name'])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is', null)
    .where(sql<SqlBool>`end_date >= ${today}`)
    .orderBy('start_date')
    .limit(1)
    .executeTakeFirst();
  const requestId = randomUUID();
  await carryOver(
    trx,
    audit,
    projectId,
    ending,
    next ?? null,
    systemColumns(requestId),
    {
      actor: { kind: 'system', userId: null, credential: null },
      // The system's entry: never the reader's channel, address or client (decision 17).
      origin: { via: 'automation', ip: null, userAgent: null, clientName: null, requestId },
    },
    false,
    0,
  );
}

// Run first by every sprint read (decision 17). It looks without a lock and opens a transaction only when a sprint is due, so an ordinary read stays a read; two readers arriving together settle once (the second finds nothing under the lock). ponytail: settle on read; a pg-boss job at the day boundary when jobs arrive.
export async function settleSprints(
  db: Kysely<DB>,
  audit: AuditLogService,
  projectId: string,
): Promise<void> {
  if (!(await due(db, projectId).limit(1).executeTakeFirst())) return;
  await db.transaction().execute(async (trx) => {
    await lockProject(trx, projectId);
    await settleIn(trx, audit, projectId);
  });
}
