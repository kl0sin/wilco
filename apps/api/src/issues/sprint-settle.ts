import type { SprintList } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// The organisation's day (decision 12): its settings.timeZone when PostgreSQL knows that zone, UTC otherwise, so a bad setting never fails a read. ponytail: one zone for the organisation, looked up in pg_timezone_names on each use; a zone per project when a team elsewhere shares the install.
export const today = sql<string>`((now() at time zone coalesce((select z.name from organisation o join pg_timezone_names z on z.name = o.settings->>'timeZone' limit 1), 'UTC'))::date)`;

// The organisation's day as `YYYY-MM-DD`.
export async function todayOf(db: Kysely<DB>): Promise<string> {
  const { rows } = await sql<{ day: string }>`select ${today}::text as day`.execute(db);
  const day = rows[0]?.day;
  if (day === undefined) throw new Error('The database has no today.');
  return day;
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

// The open sprints by start date with their size tallies (decision 25), the organisation's day and the last sprint that ended. A read: callers settle first (Task 6).
export async function sprintList(db: Kysely<DB>, projectId: string): Promise<SprintList> {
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
  const ended = await db
    .selectFrom('sprint')
    .select(['number', 'name', sql<string>`end_date::text`.as('end')])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is not', null)
    .orderBy('end_date', 'desc')
    .orderBy('number', 'desc')
    .limit(1)
    .executeTakeFirst();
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
    lastEnded: ended ? { number: ended.number, name: ended.name, endDate: ended.end } : null,
  };
}
