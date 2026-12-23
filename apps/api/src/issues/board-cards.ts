import type { BoardCard, LastChange, PersonRef, Via } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { orgZone, today } from './sprint-settle.js';

export const STUCK_WINDOW_DAYS = 56; // about two two-week sprints of history (decision 20)
export const STUCK_MIN_STAYS = 10;

export type Usual = { median: number; stays: number }; // days
export type CardSignals = Pick<
  BoardCard,
  'resolution' | 'lastChange' | 'ticks' | 'changed' | 'stuck'
>;

// Past twice the usual stay and past the usual stay plus two days, with enough history (decision 20).
export function isStuck(days: number, usual: Usual | undefined): boolean {
  if (!usual || usual.stays < STUCK_MIN_STAYS) return false;
  return days > Math.max(2 * usual.median, usual.median + 2);
}

// The median of completed stays per status over the project's last 56 days of moves. The planner reads issue_event_project when the project holds a small share of the history, and scans issue_event when it holds most of it (the usual single-project install: 55 ms at 200 000 rows). A stay ended by M7's bulk retire of a status, and any stay of a deleted issue, count for nothing (decision 20). ponytail: one aggregate per board read; cache per project when measured slow.
export async function usualStays(db: Kysely<DB>, projectId: string): Promise<Map<string, Usual>> {
  const { rows } = await sql<{ status_id: string; median: number; stays: string }>`
    select status_id, percentile_cont(0.5) within group (order by stay_days) as median, count(*) as stays
    from (
      select e.new_value #>> '{}' as status_id,
        extract(epoch from lead(e.occurred_at) over w - e.occurred_at) / 86400 as stay_days,
        lead(coalesce(e.meta->>'reason', '')) over w as ended_by
      from issue_event e
      join issue i on i.id = e.issue_id and i.deleted_at is null
      where e.project_id = ${projectId}::uuid
        and e.kind = 'transitioned'
        and e.occurred_at >= now() - make_interval(days => ${STUCK_WINDOW_DAYS})
      window w as (partition by e.issue_id order by e.occurred_at, e.id)
    ) moves
    where stay_days is not null and ended_by <> 'status_retired'
    group by status_id`.execute(db);
  return new Map(
    rows.map((row) => [row.status_id, { median: Number(row.median), stays: Number(row.stays) }]),
  );
}

type Row = {
  id: string;
  resolution: string | null;
  category: string;
  status_id: string;
  kind: string | null;
  field_key: string | null;
  new_display: string | null;
  actor_id: string | null;
  via: string | null;
  client_name: string | null;
  actor_name: string | null;
  actor_image: string | null;
  last_at: Date | null;
  ticks: string[];
  changed: boolean;
  days: number; // whole calendar days of the organisation since the card entered its status
};

// Who did what last, the days with a change in the window, changed since the visit, and stuck, for one page of cards: four probes per card on issue_event_issue (decisions 9, 19, 20, 21). Rank rows count for nothing here, and neither do a request's late notices nor comment events (comments design, open question 11) nor link events, which would also light a card for a link to an issue its reader cannot see (links design, open question 8).
export async function cardSignals(
  db: Kysely<DB>,
  {
    ids,
    viewer,
    since,
    from,
    usual,
  }: {
    ids: readonly string[];
    viewer: string;
    since: string | null;
    from: string;
    usual: Map<string, Usual>;
  },
): Promise<Map<string, CardSignals>> {
  if (ids.length === 0) return new Map();
  const { rows } = await sql<Row>`
    select i.id, i.resolution, s.category, i.status_id,
      last.kind, last.field_key, last.new_display, last.actor_id, last.via, last.client_name, last.occurred_at as last_at,
      u.name as actor_name, u.image as actor_image,
      coalesce((
        select array_agg(d order by d) from (
          select distinct ((e.occurred_at at time zone ${orgZone})::date)::text as d
          from issue_event e
          where e.issue_id = i.id and e.field_key is distinct from 'rank' and e.kind not in ('commented', 'comment_edited', 'comment_deleted', 'request_late', 'request_told', 'request_settled') and e.link_id is null
            and (e.occurred_at at time zone ${orgZone})::date >= ${from}::date
        ) days
      ), '{}') as ticks,
      (${since}::timestamptz is not null and exists (
        select from issue_event e
        where e.issue_id = i.id and e.occurred_at > ${since}::timestamptz
          and e.field_key is distinct from 'rank' and e.actor_id is distinct from ${viewer}::uuid
          and e.kind not in ('commented', 'comment_edited', 'comment_deleted', 'request_late', 'request_told', 'request_settled') and e.link_id is null
      )) as changed,
      (${today} - (coalesce((select max(e.occurred_at) from issue_event e where e.issue_id = i.id and e.kind = 'transitioned'), i.created_at) at time zone ${orgZone})::date) as days
    from issue i
    join status s on s.id = i.status_id
    left join lateral (
      select e.kind, e.field_key, e.new_display, e.actor_id, e.via, e.client_name, e.occurred_at
      from issue_event e
      where e.issue_id = i.id and e.field_key is distinct from 'rank' and e.kind not in ('commented', 'comment_edited', 'comment_deleted', 'request_late', 'request_told', 'request_settled') and e.link_id is null
      order by e.occurred_at desc, e.id desc
      limit 1
    ) last on true
    left join "user" u on u.id = last.actor_id
    where i.id = any(${ids}::uuid[])`.execute(db);
  return new Map(
    rows.map((row) => {
      // Calendar days from the database clock in the organisation's zone (decision 20), never Node's clock.
      const days = Number(row.days);
      const usualHere = usual.get(row.status_id);
      // usualDays may be 0: the web says "usually under a day".
      const stuck =
        row.category === 'in_progress' && usualHere && isStuck(days, usualHere)
          ? { days, usualDays: Math.round(usualHere.median) }
          : null;
      const actor: PersonRef | null =
        row.actor_id === null
          ? null
          : { id: row.actor_id, name: row.actor_name ?? '', image: httpsImage(row.actor_image) };
      const lastChange: LastChange | null =
        row.kind === null || row.last_at === null
          ? null
          : {
              kind: row.kind,
              field: row.field_key,
              newDisplay: row.new_display,
              actor,
              via: row.via as Via,
              clientName: row.client_name,
              at: row.last_at.toISOString(),
            };
      return [
        row.id,
        { resolution: row.resolution, lastChange, ticks: row.ticks, changed: row.changed, stuck },
      ];
    }),
  );
}
