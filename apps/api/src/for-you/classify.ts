import type { MentionSource } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';

// The one classification of For you (design "The read, exactly", step 3; call 38), shared by the read and the probe: each event row reaching a person P on a row issue becomes `needs`, `follow` or `never`, with its act's kind. TypeScript only folds what this answers into acts; it filters nothing.
//
// `events` is a CTE with one row per (row issue, event): row_id (the issue the row is about), rel ('own': the event is on the row's issue; 'blocker': on an issue that blocks it; 'delivery': on work that delivers it), the row issue's assignee_id, reporter_id, resolved_at and project_kind, and the event's own columns, its person values as text (new_v, old_v). `horizon` is the start of the read's six weeks. A mention is the event its text came with (a comment, its edit, a description's change or a creation) carrying an issue_mention row of P, while the text still names P. `waiting` is WAITING_SOURCES (waits.ts), the one rule of which mentions wait, passed in. Who follows is `followWhy`, and what still waits `waitingMentions`: the one rules GET /issues/:key/follow answers too.
/**
 * Why P follows an issue (design "Involvement" and "Following"), or null when P does not: one SQL expression, used by the classification below and by the follow read, so the line on the issue and the read never disagree. `issue` names the issue's columns in the query it stands in; `hand` is P's `issue_follow.state` for it (null without a row).
 * A hand stop ends every reason; the default reasons hold on an issue not resolved before the horizon, in the table's order (the assignee or owner, the reporter or raiser, a writer on it, live or deleted); a hand follow is the last reason, and holds on any issue P reads, resolved long ago or not.
 */
export function followWhy(
  user: string,
  issue: {
    id: RawBuilder<unknown>;
    assigneeId: RawBuilder<unknown>;
    reporterId: RawBuilder<unknown>;
    resolvedAt: RawBuilder<unknown>;
    projectKind: RawBuilder<unknown>;
  },
  hand: RawBuilder<unknown>,
  horizon: RawBuilder<unknown>,
): RawBuilder<string | null> {
  const me = sql`${user}::uuid`;
  const live = sql`(${issue.resolvedAt} is null or ${issue.resolvedAt} > ${horizon})`;
  const idea = sql`${issue.projectKind} = 'ideas'`;
  return sql<string | null>`case
    when ${hand} is not distinct from 'stop' then null
    when ${live} and ${issue.assigneeId} = ${me} then case when ${idea} then 'owner' else 'assigned' end
    when ${live} and ${issue.reporterId} = ${me} then case when ${idea} then 'raised' else 'reported' end
    when ${live} and exists (select from issue_comment w where w.author_id = ${me} and w.issue_id = ${issue.id}) then 'wrote'
    when ${live} and exists (select from issue_mention m where m.user_id = ${me} and m.issue_id = ${issue.id}) then 'mentioned'
    when ${hand} is not distinct from 'follow' then 'chosen'
  end`;
}

/** The text of a mention of `user`, as a body or a description holds it while it still names them. */
const naming = (user: string) => `(mention:user/${user})`;

/**
 * P's mentions on one issue that still wait for P's answer (design "Which mentions wait", "Answered"; rule (c)): one of `waiting`'s sources, within the horizon, its comment live and still naming P; no act of P's on the issue after it (any event but a reorder or an import, made in the app or with P's token); not released by P since. The read's `pending` and the follow read's `waiting` both come from here.
 */
export function waitingMentions(
  user: string,
  issueId: RawBuilder<unknown>,
  horizon: RawBuilder<unknown>,
  waiting: readonly MentionSource[],
): RawBuilder<unknown> {
  const me = sql`${user}::uuid`;
  return sql`
    select m.comment_id, m.occurred_at, m.author_id from issue_mention m
    join issue_comment c on c.id = m.comment_id and c.deleted_at is null and strpos(c.body, ${naming(user)}) > 0
    where m.user_id = ${me} and m.issue_id = ${issueId}
      and m.source = any(${[...waiting]}::text[])
      and m.occurred_at > ${horizon} and m.occurred_at <= now()
      and not exists (
        select from issue_event a
        where a.issue_id = m.issue_id and a.actor_id = ${me} and a.occurred_at > m.occurred_at
          and a.via <> 'import' and a.field_key is distinct from 'rank')
      and not exists (
        select from issue_seen s
        where s.user_id = ${me} and s.issue_id = m.issue_id and s.released_at >= m.occurred_at)`;
}

export function classified(
  events: RawBuilder<unknown>,
  user: string,
  horizon: RawBuilder<unknown>,
  waiting: readonly MentionSource[],
): RawBuilder<unknown> {
  const me = sql`${user}::uuid`;
  const meText = sql`${user}::text`;
  return sql`
    select x.row_id, x.rel, x.id as event_id, x.issue_id as on_id, x.occurred_at as at, x.actor_id,
      x.via = 'mcp' as via_mcp, x.via = 'portal' as via_portal, x.field_key, x.new_display, x.old_display, x.new_v, x.old_v, x.comment_id, x.late_target,
      cm.health,
      -- A mention with a move names the status it was moved to: the writer's newest move at or before it.
      case when k.kind = 'mentioned' and mn.source = 'comment_with_move' then (
        select t.new_display from issue_event t
        where t.issue_id = x.issue_id and t.kind = 'transitioned' and t.field_key = 'status'
          and t.actor_id = x.actor_id and t.occurred_at <= x.occurred_at
        order by t.occurred_at desc, t.id desc limit 1)
      end as moved_to,
      -- A mention that waits (rule (c)): true while it still does, false once answered or released; null for every other act.
      case when k.kind = 'mentioned' and mn.source = any(${[...waiting]}::text[]) then exists (
        select from (${waitingMentions(user, sql`x.issue_id`, horizon, waiting)}) w where w.comment_id = x.comment_id)
      end as pending,
      case x.rel when 'blocker' then 'blocker_closed' when 'delivery' then 'delivered' else k.kind end as kind,
      case
        when k.kind is null then 'never'
        -- A late request needs its assignee and whoever hears about the project's requests; nobody else (Customer Service design, "Late").
        when k.kind = 'late' then
          case when x.rel = 'own' and (f.assigned or exists (
            select from project_service_watcher pw join issue li on li.project_id = pw.project_id
            where li.id = x.issue_id and pw.user_id = ${me})) then 'needs' else 'never' end
        -- An act on another issue reaches only as that issue's close by someone else.
        when x.rel <> 'own' then
          case when k.kind = 'moved' and ns.category = 'done' and x.actor_id <> ${me} then 'needs' else 'never' end
        -- P's own act: only one made with P's token on P's work, which P should look at.
        when x.actor_id = ${me} then
          case when x.via = 'mcp' and f.assigned then 'needs' else 'never' end
        -- An assignment of an issue that is done by now needs nothing: the work is finished (flow scan 2026-12-18). A reopen makes it count again. Nor one given on to someone else since (call 5 of the 2026-12-21 For you home design): the take-off is heard once below; given back, it needs the person again.
        when k.kind in ('assigned_you', 'created_assigned_you') and (x.resolved_at is not null or not f.assigned) then 'never'
        when k.kind in ('assigned_you', 'created_assigned_you', 'answered', 'mentioned', 'mentioned_in_description') then 'needs'
        when k.kind in ('commented', 'updated', 'health') and f.assigned then 'needs'
        when k.kind = 'health' and f.idea and f.reported then 'needs'
        -- A hand stop holds whatever else is true; Needs you, above, still reaches.
        when hf.state = 'stop' then 'never'
        -- Heard once, though P no longer follows it.
        when k.kind = 'took_off_you' then 'follow'
        -- Who follows (followWhy): asked here, so only for the acts that get this far.
        when ${followWhy(user, { id: sql`x.row_id`, assigneeId: sql`x.assignee_id`, reporterId: sql`x.reporter_id`, resolvedAt: sql`x.resolved_at`, projectKind: sql`x.project_kind` }, sql`hf.state`, horizon)} is not null then 'follow'
        else 'never'
      end as part
    from ${events} x
    -- Each lookup by its key, lateral and limited (so the planner cannot pull it up into a join it guesses badly): an index probe per act.
    left join lateral (
      select cm.health, cm.deleted_at is null and strpos(cm.body, ${naming(user)}) > 0 as names_me
      from issue_comment cm where cm.id = x.comment_id limit 1
    ) cm on true
    -- P's mention row written with this text, in its transaction (so at its time): a comment's or its edit's by the comment, a description's by the issue.
    left join lateral (
      select mn.source from issue_mention mn
      where x.rel = 'own' and mn.user_id = ${me} and mn.occurred_at = x.occurred_at and mn.issue_id = x.issue_id
        and case
          when x.kind in ('commented', 'comment_edited') then mn.comment_id = x.comment_id
          when x.kind = 'created' or x.field_key = 'description' then mn.comment_id is null
          else false
        end
      limit 1
    ) mn on true
    -- A description mention reaches while the description still names P. Limited as the other lookups: without it the planner pulled the lateral up into a hash join of every issue.
    left join lateral (
      select strpos(coalesce(d.description, ''), ${naming(user)}) > 0 as names_me
      from issue d where mn.source = 'description' and d.id = x.issue_id limit 1
    ) dn on true
    -- P's hand choice on the row's issue, by its key.
    left join lateral (select hf.state from issue_follow hf where hf.user_id = ${me} and hf.issue_id = x.row_id limit 1) hf on true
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
        when x.kind = 'request_late' then 'late'
        when x.actor_id is null or x.via = 'import' or x.link_id is not null then null
        -- A mention, while its text still names P; one in a description that came with a creation assigned to P is told as that while P still has it, and on its own once it was given on (call 5).
        when mn.source <> 'description' and cm.names_me then 'mentioned'
        when mn.source = 'description' and dn.names_me
          and not (x.kind = 'created' and born.person is not distinct from ${meText} and f.assigned) then 'mentioned_in_description'
        when x.field_key in ('rank', 'resolution')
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
