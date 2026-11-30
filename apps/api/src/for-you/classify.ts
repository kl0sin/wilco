import { type RawBuilder, sql } from 'kysely';

// The one classification of For you (design "The read, exactly", step 3; call 38), shared by the read and the probe: each event row reaching a person P on a row issue becomes `needs`, `follow` or `never`, with its act's kind. TypeScript only folds what this answers into acts; it filters nothing.
//
// `events` is a CTE with one row per (row issue, event): row_id (the issue the row is about), rel ('own': the event is on the row's issue; 'blocker': on an issue that blocks it; 'delivery': on work that delivers it), the row issue's assignee_id, reporter_id, resolved_at and project_kind, and the event's own columns, its person values as text (new_v, old_v). `horizon` is the start of the read's six weeks. The mention branches come with mentions; until then no mention is read.
export function classified(
  events: RawBuilder<unknown>,
  user: string,
  horizon: RawBuilder<unknown>,
): RawBuilder<unknown> {
  const me = sql`${user}::uuid`;
  const meText = sql`${user}::text`;
  return sql`
    select x.row_id, x.rel, x.id as event_id, x.issue_id as on_id, x.occurred_at as at, x.actor_id,
      x.via = 'mcp' as via_mcp, x.field_key, x.new_display, x.old_display, x.new_v, x.old_v, x.comment_id,
      cm.health,
      case x.rel when 'blocker' then 'blocker_closed' when 'delivery' then 'delivered' else k.kind end as kind,
      case
        when k.kind is null then 'never'
        -- An act on another issue reaches only as that issue's close by someone else.
        when x.rel <> 'own' then
          case when k.kind = 'moved' and ns.category = 'done' and x.actor_id <> ${me} then 'needs' else 'never' end
        -- P's own act: only one made with P's token on P's work, which P should look at.
        when x.actor_id = ${me} then
          case when x.via = 'mcp' and f.assigned then 'needs' else 'never' end
        when k.kind in ('assigned_you', 'created_assigned_you', 'answered') then 'needs'
        when k.kind in ('commented', 'updated', 'health') and f.assigned then 'needs'
        when k.kind = 'health' and f.idea and f.reported then 'needs'
        -- Heard once, though P no longer follows it.
        when k.kind = 'took_off_you' then 'follow'
        -- Who follows by default (design "Involvement"): the assignee or owner, the reporter or raiser, a writer on it; not an issue resolved before the horizon. Asked here, so only for the acts that get this far.
        when (x.resolved_at is null or x.resolved_at > ${horizon})
          and (f.assigned or f.reported
            or exists (select from issue_comment w where w.author_id = ${me} and w.issue_id = x.row_id)) then 'follow'
        else 'never'
      end as part
    from ${events} x
    -- Each lookup by its key, lateral and limited (so the planner cannot pull it up into a join it guesses badly): an index probe per act.
    left join lateral (select cm.health from issue_comment cm where cm.id = x.comment_id limit 1) cm on true
    -- Compared as text, so no other kind's value is ever cast; a plain join, so the few statuses are hashed once.
    left join status ns on x.kind = 'transitioned' and ns.id::text = x.new_v
    cross join lateral (
      select x.assignee_id is not distinct from ${me} as assigned,
        x.reporter_id = ${me} as reported,
        x.project_kind = 'ideas' as idea
    ) f
    -- The comment before this one, updates skipped: one step back on issue_comment (issue_id, id).
    left join lateral (
      select p.author_id from issue_comment p
      where x.kind = 'commented' and cm.health is null
        and p.issue_id = x.issue_id and p.id < x.comment_id and p.health is null
      order by p.id desc limit 1
    ) prev on true
    -- The assignee at creation: the created event carries none, so the first assignee change after it says who it was, else the issue's assignee now.
    left join lateral (
      select case when first.id is null then x.assignee_id::text else first.old_v end as person
      from (select) one
      left join lateral (
        select a.id, a.old_value #>> '{}' as old_v from issue_event a
        where x.kind = 'created' and a.issue_id = x.issue_id and a.field_key = 'assignee' and (a.occurred_at, a.id) > (x.occurred_at, x.id)
        order by a.occurred_at, a.id limit 1
      ) first on true
      where x.kind = 'created'
    ) born on true
    cross join lateral (
      select case
        when x.actor_id is null or x.via = 'import' or x.link_id is not null
          or x.field_key in ('rank', 'resolution')
          or x.kind not in ('created', 'field_changed', 'transitioned', 'commented', 'restored') then null
        when x.kind = 'transitioned' then 'moved'
        when x.kind = 'commented' then
          case
            when cm.health is null and prev.author_id = ${me} and x.actor_id <> ${me} then 'answered'
            when cm.health is null then 'commented'
            when cm.health = 'on_track' then 'updated'
            else 'health'
          end
        when x.kind = 'created' then
          case when born.person = ${meText} and x.actor_id <> ${me} then 'created_assigned_you' else 'created' end
        when x.kind = 'restored' then 'restored'
        when x.field_key = 'assignee' then
          case
            when x.old_v = ${meText} and x.actor_id <> ${me} then 'took_off_you'
            when x.new_v = x.actor_id::text then 'took'
            when x.new_v = ${meText} then 'assigned_you'
            else 'changed'
          end
        else 'changed'
      end as kind
    ) k`;
}
