import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ForYou,
  type ForYouItem,
  type ForYouLook,
  type ForYouQuery,
  mentionsIn,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import {
  drifted,
  projectIdIs,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { countingLink } from '../issues/delivers.js';
import { classified } from './classify.js';
import { comingOf, type DeskFact, planOf, standsOf, withActs, workItemOf, workOf } from './desk.js';
import { readDesk } from './desk-read.js';
import { type ActRow, FOR_YOU_CAP, fold, type MentionNames } from './for-you-rows.js';
import { WAITING_SOURCES } from './waits.js';

/** The six weeks nothing older than reaches a person (design call 2), in seconds; one provider, so the end-to-end specs set it in seconds. 4a adds COMES_WITH beside it. */
export const FOR_YOU_SETTINGS = Symbol('FOR_YOU_SETTINGS');
export type ForYouSettings = { horizonSeconds: number };
export const FOR_YOU_HORIZON_SECONDS = 42 * 24 * 60 * 60;

type Window = {
  // The look the new window starts from (the stored one, or `since`); null on a first look.
  look: RawBuilder<unknown>;
  // Only the rows of this project, Needs you only (design call 47).
  projectId: string | null;
  // When the page's visit began: a carried-over Needs-you act opened since then stays for the visit. The read only; the probe never has one.
  visit?: string | undefined;
  // The probe: drive 1 reads only the person's issues with an event after the look, over their whole horizon (all of a row's acts decide its part, as in the read). The blockers and deliveries stay whole: their acts always need the person, so a row whose own issue did not move is new only by them, and when its own issue moved they decide its part.
  probe?: boolean;
};

// For you, worked out when the person looks (design "The read, exactly"): nothing is stored per notification. One repeatable-read, read-only transaction whose first statement is now(), as the board's read. Every project goes through visibleProjectIds, the archived and deleted rules and the link rules in the same SQL; nothing is filtered after the rows are read.
@Injectable()
export class ForYouService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(FOR_YOU_SETTINGS) private readonly settings: ForYouSettings,
  ) {}

  async read(access: Access, query: ForYouQuery): Promise<ForYou> {
    // A hidden or missing key answers exactly as a missing one, before anything is read.
    const project = query.project
      ? await readableProject(this.db, access, query.project)
      : undefined;
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        // The look stays in SQL, to the microsecond; the answer names it.
        const stored = sql`(select seen_at from for_you_look where user_id = ${access.caller.userId}::uuid)`;
        const lookSql = query.since === undefined ? stored : sql`${query.since}::timestamptz`;
        const { rows: clock } = await sql<{ now: Date; look: Date | null }>`
          select now() as now, ${lookSql} as look`.execute(trx);
        const now = clock[0]?.now;
        if (!now) throw new Error('The database answered no time.');
        const look = clock[0]?.look ?? null;
        // The planner's guess of the acts' number is far above what the person's sets hold; compiling the query for it costs more than running it.
        await sql`set local jit = off`.execute(trx);
        const window: Window = {
          look: lookSql,
          projectId: project?.id ?? null,
          visit: query.visit,
        };
        const cap = project ? null : FOR_YOU_CAP;
        const { rows } = await sql<ActRow>`
          ${this.acts(trx, access, window)},
          -- Asks first (a mention still waiting on the person), newest ask first; then newest first.
          per_row as (
            select row_id, part, max(at) as row_at, bool_and(opened) as opened,
              row_number() over (
                partition by part
                order by max(at) filter (where pending) desc nulls last, max(at) desc, row_id
              ) as n
            from picked group by row_id, part
          )
          select a.row_id, a.part, w.n, w.row_at, w.opened as row_opened, a.pending, a.moved_to,
            a.event_id, a.kind, a.at, a.via_mcp, a.via_portal, a.field_key, a.new_display, a.old_display, a.health,
            a.actor_id, actor.name as actor_name, actor.image as actor_image,
            a.new_v, nu.name as new_name, nu.image as new_image,
            a.old_v, ou.name as old_name, ou.image as old_image,
            cf.name as custom_name,
            a.comment_id, case when cm.deleted_at is null then cm.body end as body, a.late_target,
            op.key || '-' || oi.number as on_key, op.id as on_project_id, op.visibility as on_visibility,
            rp.key as project_key, rp.id as project_id, rp.visibility, rp.kind as project_kind,
            rp.key || '-' || r.number as key, r.title,
            t.name as type_name, t.icon as type_icon,
            st.name as status_name, st.color as status_color, st.category as status_category,
            (select coalesce(cc.short_name, cc.name) from service_request sr join customer_company cc on cc.id = sr.company_id
              where sr.issue_id = r.id) as customer,
            -- A customer's message on the request after its current Done: after the tell of that Done (solved, or closed with a resolution), else while its fix was on its way (solved-when-shipped design, "For you").
            case when a.kind = 'commented' and a.via_portal and a.on_id = r.id and a.at > r.resolved_at then (
              select case when sr.told_at >= r.resolved_at and a.at >= sr.told_at
                then case when r.resolution is null then 'solved' else 'closed' end else 'fixed' end
              from service_request sr where sr.issue_id = r.id) end as after
          from picked a
          join per_row w on w.row_id = a.row_id and w.part = a.part
          join issue r on r.id = a.row_id
          join project rp on rp.id = r.project_id
          join issue_type t on t.id = r.type_id
          join status st on st.id = r.status_id
          join issue oi on oi.id = a.on_id
          join project op on op.id = oi.project_id
          left join "user" actor on actor.id = a.actor_id
          left join "user" nu on a.field_key = 'assignee' and nu.id::text = a.new_v
          left join "user" ou on a.field_key = 'assignee' and ou.id::text = a.old_v
          left join custom_field cf on cf.id::text = a.field_key
          left join issue_comment cm on cm.id = a.comment_id
          where ${cap === null ? sql`a.part = 'needs'` : sql`w.n <= ${cap + 1}`}
          order by a.part, w.n, a.at, a.event_id`.execute(trx);
        for (const row of rows) this.checkRead(access, row);
        const folded = fold(rows, cap, access.caller.userId, await this.mentionNames(trx, rows));
        const answer = { readAt: now.toISOString(), look: look?.toISOString() ?? null, ...folded };
        // The foot lines (`?project=`) read no work, no facts and no strip (2026-12-21 For you home design, "What does not change").
        return project ? answer : this.desk(trx, access, answer, rows);
      });
  }

  /** The desk (2026-12-21 For you home design, "The read the API needs"): my work in its groups, what is coming for my open work, and every row's facts, in the read's own snapshot. Each issue once: an issue in Needs you is in no group of my work, and a followed issue of my work drawn in its group leaves Moved on what you follow, its acts told on its work row. The strip reads all of my open work, wherever its row stands. */
  private async desk(
    trx: Kysely<DB>,
    access: Access,
    answer: ForYou,
    rows: readonly ActRow[],
  ): Promise<ForYou> {
    const { mine, facts, names, today } = await readDesk(
      trx,
      access,
      rows.map((row) => row.row_id),
    );
    const stands = (fact: DeskFact) => standsOf(fact, names.get(fact.project.id) ?? new Map());
    // Every project a fact names: the issue's own, its blocker's, its delivering work's.
    for (const fact of facts.values()) {
      this.readable(access, fact.project.id, fact.project.visibility, fact.id);
      if (fact.blocker)
        this.readable(access, fact.blocker.project.id, fact.blocker.project.visibility, fact.id);
      if (fact.built)
        this.readable(access, fact.built.project.id, fact.built.project.visibility, fact.id);
    }
    // Each issue once (design "Which group an issue is in"): Needs you over my work, my work over Moved on what you follow, whose acts on my work are told on its row (call 4).
    const inNeeds = new Set(answer.needs.map((item) => item.issue.key));
    const told = new Map(answer.follow.map((item) => [item.issue.key, item]));
    const work = mine.filter((fact) => !inNeeds.has(fact.key));
    const { work: groups, olderWork } = workOf(
      work.map((fact) => {
        const item = { ...workItemOf(fact), stands: stands(fact) };
        const acts = told.get(fact.key);
        return { fact, item: acts ? withActs(item, acts) : item };
      }),
    );
    // The rows drawn in my work, after the cut: a row cut past a hundred keeps its acts under Moved, once.
    const ofMine = new Set(
      Object.values(groups)
        .flat()
        .map((item) => item.issue.key),
    );
    const withFacts = (item: ForYouItem): ForYouItem => {
      const fact = facts.get(item.issue.key);
      // The read's rows and the facts go through the same filters in one snapshot: a row with no facts is a drift.
      if (!fact) throw drifted('issue', item.issue.key);
      return {
        ...item,
        issue: { ...item.issue, request: fact.request },
        since: fact.since.toISOString(),
        plan: planOf(fact),
        stands: stands(fact),
      };
    };
    return {
      ...answer,
      needs: answer.needs.map(withFacts),
      follow: answer.follow.filter((item) => !ofMine.has(item.issue.key)).map(withFacts),
      work: groups,
      coming: comingOf(
        mine.filter((fact) => fact.resolvedAt === null),
        today,
      ),
      older: { ...answer.older, work: olderWork },
    };
  }

  /** The current names of the people the quoted comments mention, per row project: only that project's readers now (as the issue draws a mention), so anyone else keeps the stored words. One read per project whose comments mention someone, in the read's own snapshot. */
  private async mentionNames(trx: Kysely<DB>, rows: readonly ActRow[]): Promise<MentionNames> {
    const asked = new Map<string, Set<string>>();
    for (const row of rows) {
      const ids = row.body ? mentionsIn(row.body) : [];
      if (ids.length === 0) continue;
      const set = asked.get(row.project_id) ?? new Set<string>();
      for (const id of ids) set.add(id);
      asked.set(row.project_id, set);
    }
    const names = new Map<string, Map<string, string>>();
    for (const [project, ids] of asked) {
      const readers = await readersOf(trx, projectIdIs(trx, project))
        .where('user.id', 'in', [...ids])
        .execute();
      names.set(project, new Map(readers.map((reader) => [reader.id, reader.name])));
    }
    return names;
  }

  /** The sidebar's probe (design "The probe"): does a part hold a row new since the last look and not opened (call 38)? The read's own acts, drives, classification and filters, as one `exists` over the acts the read would tell: a row's newest told act is after the look and not opened exactly when some told act is. Of the person's own issues, only those with an event after the look are read, each over its whole horizon, so its part is decided as the read decides it; no quotes, no names. It does not stop at its first row: the sets it reads are hashed whole first, so a yes costs what a no does. */
  async isNew(access: Access): Promise<boolean> {
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const look = sql`(select seen_at from for_you_look where user_id = ${access.caller.userId}::uuid)`;
        await sql`set local jit = off`.execute(trx);
        const { rows } = await sql<{ new: boolean }>`
          ${this.acts(trx, access, { look, projectId: null, probe: true })}
          select exists (select from picked where fresh and not opened) as new`.execute(trx);
        return rows[0]?.new === true;
      });
  }

  /** Stamps the person's look with the time the page was read: the answer's readAt, never later than the database's now() and never before the stored stamp. Not history, not audited. */
  async look(access: Access, { readAt }: ForYouLook): Promise<void> {
    await sql`
      insert into for_you_look (user_id, seen_at)
      values (${access.caller.userId}::uuid, least(now(), ${readAt}::timestamptz))
      on conflict (user_id) do update set seen_at = greatest(for_you_look.seen_at, excluded.seen_at)`.execute(
      this.db,
    );
  }

  // A row the SQL let through that the read rule refuses: the two have drifted (a 500), never a row dropped here.
  private checkRead(
    access: Access,
    row: Pick<ActRow, 'project_id' | 'visibility' | 'on_project_id' | 'on_visibility' | 'row_id'>,
  ): void {
    this.readable(access, row.project_id, row.visibility, row.row_id);
    this.readable(access, row.on_project_id, row.on_visibility, row.row_id);
  }

  // checkRead for one project a row names: the row's own, a blocker's, a delivering item's.
  private readable(access: Access, id: string, visibility: string, rowId: string): void {
    if (
      !allowed(
        access.ability,
        'read',
        subject('Project', { id, visibility: visibility as Visibility }),
      )
    )
      throw drifted('issue', rowId);
  }

  /**
   * The CTEs up to `picked`: one row per act shown, with its part, whether it is opened and whether it is new since the look (`fresh`). Two drives (design "The read, exactly"):
   * 1. Needs you, from the person's own small sets over the horizon (`mine`, `src`), each issue's events read through issue_event_issue;
   * 2. On what you follow, from the window since the look through issue_event_project over the projects the person reads, each event's issue followed by them. Left out with `project` (Needs you only).
   */
  private acts(
    db: Kysely<DB>,
    access: Access,
    { look, projectId, visit, probe = false }: Window,
  ): RawBuilder<unknown> {
    const me = sql`${access.caller.userId}::uuid`;
    const meText = sql`${access.caller.userId}::text`;
    const horizon = sql`(now() - make_interval(secs => ${this.settings.horizonSeconds}))`;
    const since = sql`greatest(${look}, ${horizon})`;
    // Opened, or released, during the page's visit.
    const openedInVisit =
      visit === undefined
        ? sql`false`
        : sql`coalesce(seen.seen_at >= ${visit}::timestamptz or seen.released_at >= ${visit}::timestamptz, false)`;
    const inProject = projectId === null ? sql`true` : sql`r.project_id = ${projectId}::uuid`;
    const columns = sql`e.id, e.issue_id, e.occurred_at, e.actor_id, e.via, e.kind, e.field_key,
      e.new_value #>> '{}' as new_v, e.old_value #>> '{}' as old_v, e.new_display, e.old_display, e.comment_id, e.link_id,
      case when e.kind = 'request_late' then e.meta ->> 'target' end as late_target`;
    // Drive 2: the issues with an event in the window (`moved`), kept when the person may follow them (assigned, reporter, a writer, a hand follow: one hashed set from the person's own indexes, so no issue is read for the rest; the classification's followWhy decides, a hand stop included), then their events in the window.
    const follows =
      projectId === null
        ? sql`
          union
          select f.id as row_id, 'own' as rel, f.assignee_id, f.reporter_id, f.resolved_at, f.kind as project_kind, ${columns}
          from (
            select distinct w.issue_id from moved w
            where w.issue_id in (
              select i.id from issue i where i.assignee_id = ${me} and i.deleted_at is null
              union all
              select i.id from issue i where i.reporter_id = ${me} and i.deleted_at is null
              union all
              select c.issue_id from issue_comment c where c.author_id = ${me}
              union all
              select h.issue_id from issue_follow h where h.user_id = ${me} and h.state = 'follow'
              union all
              select m.issue_id from issue_mention m where m.user_id = ${me}
            )
          ) moved
          cross join lateral (
            select r.id, r.assignee_id, r.reporter_id, r.resolved_at, (select kind from vis where vis.id = r.project_id) as kind
            from issue r
            where r.id = moved.issue_id and r.deleted_at is null
              and (r.resolved_at is null or r.resolved_at > ${horizon}
                or exists (select from issue_follow h where h.user_id = ${me} and h.issue_id = r.id and h.state = 'follow'))
            limit 1
          ) f
          cross join lateral (
            select * from issue_event e
            where e.issue_id = f.id and e.occurred_at > ${since} and e.occurred_at <= now()
          ) e`
        : sql``;
    const events = sql`events`;
    return sql`
      with vis as materialized (
        select p.id, p.kind from project p
        where p.id in ${visibleProjectIds(db, access)} and p.archived_at is null
      ),
      -- The issues with an event in the window, once per event, from issue_event_project alone (its index holds the issue): drive 2's start and the probe's rows.
      moved as materialized (
        select w.issue_id from vis
        cross join lateral (
          select e.issue_id from issue_event e
          where e.project_id = vis.id and e.occurred_at > ${since} and e.occurred_at <= now()
        ) w
      ),
      mine as (
        select i.id from issue i
        where i.assignee_id = ${me} and i.deleted_at is null and (i.resolved_at is null or i.resolved_at > ${horizon})
        union
        select i.id from issue i
        where i.reporter_id = ${me} and i.deleted_at is null and (i.resolved_at is null or i.resolved_at > ${horizon})
          and i.project_id in (select id from vis where kind = 'ideas')
        union
        select c.issue_id from issue_comment c where c.author_id = ${me}
        union
        select e.issue_id from issue_event e
        where e.field_key = 'assignee' and (e.new_value #>> '{}') = ${meText}
          and e.occurred_at > ${horizon} and e.occurred_at <= now()
        union
        select e.issue_id from issue_event e
        where e.field_key = 'assignee' and (e.old_value #>> '{}') = ${meText}
          and e.occurred_at > ${horizon} and e.occurred_at <= now()
        union
        select m.issue_id from issue_mention m
        where m.user_id = ${me} and m.occurred_at > ${horizon} and m.occurred_at <= now()
        union
        -- A late request of a project whose requests the person hears about (Customer Service design, "Late").
        select e.issue_id from project_service_watcher pw
        join issue_event e on e.project_id = pw.project_id and e.kind = 'request_late'
          and e.occurred_at > ${horizon} and e.occurred_at <= now()
        where pw.user_id = ${me}
      ),
      -- Each issue by its key, then the projects hashed once against all of them.
      mine_rows as materialized (
        select r.id, r.project_id, r.assignee_id, r.reporter_id, r.resolved_at
        from mine m
        cross join lateral (
          select r.id, r.project_id, r.assignee_id, r.reporter_id, r.resolved_at from issue r
          where r.id = m.id and r.deleted_at is null limit 1
        ) r
        ${probe ? sql`where m.id in (select issue_id from moved)` : sql``}
      ),
      src as (
        -- The row issue's own columns ride along, so the classification reads no issue again.
        select r.id as row_id, r.id as on_id, 'own' as rel, r.assignee_id, r.reporter_id, r.resolved_at, v.kind
        from mine_rows r
        join vis v on v.id = r.project_id
        where ${inProject}
        union all
        -- The issues that block the person's open assigned issues by a live link, readable and live (the rule of visibleLinkEvent).
        select r.id, b.id, 'blocker', r.assignee_id, r.reporter_id, r.resolved_at, null
        from issue r
        join issue_link l on l.to_issue_id = r.id and l.kind = 'blocks' and l.removed_at is null
        join issue b on b.id = l.from_issue_id and b.deleted_at is null and b.project_id in (select id from vis)
        where r.assignee_id = ${me} and r.deleted_at is null and r.resolved_at is null
          and r.project_id in (select id from vis) and ${inProject}
        union all
        -- The work that delivers the person's ideas by the counting link, only in a project they read (design open question 3).
        select r.id, w.id, 'delivery', r.assignee_id, r.reporter_id, r.resolved_at, 'ideas'
        from issue r
        join issue_link l on l.to_issue_id = r.id
        join issue w on w.id = l.from_issue_id and w.deleted_at is null and w.project_id in (select id from vis)
        where (r.assignee_id = ${me} or r.reporter_id = ${me}) and r.deleted_at is null
          and (r.resolved_at is null or r.resolved_at > ${horizon})
          and r.project_id in (select id from vis where kind = 'ideas') and ${inProject}
          and ${countingLink}
      ),
      events as (
        select s.row_id, s.rel, s.assignee_id, s.reporter_id, s.resolved_at, s.kind as project_kind, ${columns}
        from src s
        cross join lateral (
          select * from issue_event e
          where e.issue_id = s.on_id and e.occurred_at > ${horizon} and e.occurred_at <= now()
        ) e
        ${follows}
      ),
      acts as (${classified(events, access.caller.userId, horizon, WAITING_SOURCES)}),
      shown as (
        select a.*, coalesce(seen.seen_at >= a.at, false) as opened, a.at > ${since} as fresh
        from acts a
        left join issue_seen seen on seen.user_id = ${me} and seen.issue_id = a.row_id
        -- Needs you: new since the look, or older within the horizon and still pending (not opened since; a waiting mention until answered or released: the carry-over), or opened during the page's visit (it stays, quiet, until the next visit). On what you follow: there for one look.
        where (a.part = 'needs' and (a.at > ${since} or coalesce(a.pending, not coalesce(seen.seen_at >= a.at, false)) or ${openedInVisit}))
          or (a.part = 'follow' and a.at > ${since})
      ),
      -- One part per row: Needs you when any act shown needs the person, and then only those acts are told.
      picked as (
        select sh.* from shown sh
        where sh.part = 'needs'
          or not exists (select from shown n where n.row_id = sh.row_id and n.part = 'needs')
      )`;
  }
}
