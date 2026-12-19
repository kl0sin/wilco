import type { Pace } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { type Clock, dayMinutes } from './working-time.js';

// Under this many requests answered or solved in the window, the pace says nothing.
const ENOUGH = 5;

// The pace of a project's requests over the last 30 days (Customer Service design, "Pace"): the median first reply of those first answered in the window and the median solve of those solved in it, in working minutes of each request's own clock; and how many in ten met the targets they had, judged only for a target the project has now. `clock` is the project's clock now, for the day the web counts in.
export async function paceOf(
  db: Kysely<DB>,
  projectId: string,
  now: { firstReplyTarget: boolean; solveTarget: boolean; clock: Clock },
): Promise<Pace> {
  const { rows } = await sql<{
    n: number;
    first: number | null;
    solve: number | null;
    met: number;
    judged: number;
  }>`
    with recent as (
      select r.*, r.first_replied_at > now() - interval '30 days' as replied_in,
        r.solved_at > now() - interval '30 days' as solved_in
      from service_request r
      join issue i on i.id = r.issue_id and i.deleted_at is null
      where i.project_id = ${projectId}::uuid
        and (r.first_replied_at > now() - interval '30 days' or r.solved_at > now() - interval '30 days')
    )
    select count(*)::int as n,
      percentile_cont(0.5) within group (order by first_reply_minutes) filter (where replied_in) as first,
      percentile_cont(0.5) within group (order by solve_minutes) filter (where solved_in) as solve,
      (count(*) filter (where ${now.firstReplyTarget} and replied_in and first_reply_due_at is not null and first_replied_at <= first_reply_due_at)
        + count(*) filter (where ${now.solveTarget} and solved_in and solve_due_at is not null and solved_at <= solve_due_at))::int as met,
      (count(*) filter (where ${now.firstReplyTarget} and replied_in and first_reply_due_at is not null)
        + count(*) filter (where ${now.solveTarget} and solved_in and solve_due_at is not null))::int as judged
    from recent`.execute(db);
  const row = rows[0];
  if (!row || row.n < ENOUGH) return null;
  const round = (value: number | null) => (value === null ? null : Math.round(Number(value)));
  return {
    firstReplyMinutes: round(row.first),
    solveMinutes: round(row.solve),
    onTimeInTen: row.judged === 0 ? null : Math.round((10 * row.met) / row.judged),
    dayMinutes: dayMinutes(now.clock),
  };
}
