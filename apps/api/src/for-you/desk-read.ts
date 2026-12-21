import type { PersonRef, StatusCategory, Visibility } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { actorNamesByProject } from '../code/actor-names.js';
import { type Env, doneSet, factSetOf, modeOf } from '../code/release-scope.js';
import type { DB } from '../db/db.types.js';
import { countingLink } from '../issues/delivers.js';
import { openSprint } from '../issues/list-rows.js';
import { today, todayOf } from '../issues/sprint-settle.js';
import { httpsImage } from '../people/https-image.js';
import { requestTold } from '../service/request-hooks.js';
import { type MarkColumns, markOf, requestLive, wroteAfterDone } from '../service/request-reads.js';
import type { DeskFact } from './desk.js';

// The desk's facts (2026-12-21 For you home design, "The read the API needs"): one row per issue, for my work (assigned to the reader, open or done in the last seven days) and for every row the read already holds, read in the read's own transaction. Every project goes through visibleProjectIds and `archived_at is null`, every issue `deleted_at is null`, a blocker or a delivering item through the same set, all in this SQL; nothing is filtered after the rows are read. Each lookup by its key, lateral and limited, so each is an index probe.

type FactRow = MarkColumns & {
  id: string;
  number: number;
  title: string;
  project_id: string;
  project_key: string;
  project_name: string;
  visibility: Visibility;
  project_kind: string;
  type_name: string;
  type_icon: string;
  status_name: string;
  status_color: string;
  first_stage: boolean;
  priority: string;
  mine: boolean;
  work: boolean;
  resolved_at: Date | null;
  since: Date;
  back_id: string | null;
  back_name: string | null;
  back_image: string | null;
  sprint_id: string | null;
  sprint_name: string | null;
  sprint_start: string | null;
  sprint_end: string | null;
  release_id: string | null;
  release_name: string | null;
  release_target: string | null;
  release_shipped: boolean | null;
  customer_turn: boolean;
  blocker_key: string | null;
  blocker_status: string | null;
  blocker_assignee_id: string | null;
  blocker_assignee_name: string | null;
  blocker_assignee_image: string | null;
  blocker_project_id: string | null;
  blocker_visibility: Visibility | null;
  blocker_more: boolean | null;
  review_number: number | null;
  review_logins: string[] | null;
  review_repositories: string[] | null;
  built_key: string | null;
  built_project_id: string | null;
  built_project_name: string | null;
  built_visibility: Visibility | null;
  built_assignee_id: string | null;
  built_assignee_name: string | null;
  built_assignee_image: string | null;
  built_more: boolean | null;
  uses_repository: boolean;
  has_pull_request: boolean;
  today: string;
};

const person = (id: string | null, name: string | null, image: string | null): PersonRef | null =>
  id === null ? null : { id, name: name ?? '', image: httpsImage(image) };

function factOf(row: FactRow): DeskFact {
  return {
    id: row.id,
    key: `${row.project_key}-${row.number}`,
    number: row.number,
    title: row.title,
    kind: row.project_kind === 'ideas' ? 'idea' : 'issue',
    project: {
      id: row.project_id,
      key: row.project_key,
      name: row.project_name,
      visibility: row.visibility,
    },
    type: { name: row.type_name, icon: row.type_icon },
    status: {
      name: row.status_name,
      color: row.status_color,
      category: row.status_category as StatusCategory,
    },
    firstStage: row.first_stage,
    priority: row.priority,
    mine: row.mine,
    resolvedAt: row.resolved_at,
    since: row.since,
    movedBack: null,
    sprint:
      row.sprint_id === null
        ? null
        : {
            id: row.sprint_id,
            name: row.sprint_name ?? '',
            startDate: row.sprint_start ?? '',
            endDate: row.sprint_end ?? '',
          },
    release:
      row.release_id === null
        ? null
        : {
            id: row.release_id,
            name: row.release_name ?? '',
            target: row.release_target,
            shipped: row.release_shipped === true,
          },
    request: markOf(row),
    customerTurn: row.customer_turn,
    blocker:
      row.blocker_key === null || row.blocker_project_id === null
        ? null
        : {
            key: row.blocker_key,
            status: row.blocker_status ?? '',
            assignee: person(
              row.blocker_assignee_id,
              row.blocker_assignee_name,
              row.blocker_assignee_image,
            ),
            more: row.blocker_more === true,
            project: {
              id: row.blocker_project_id,
              visibility: row.blocker_visibility as Visibility,
            },
          },
    review:
      row.review_number === null
        ? null
        : {
            number: row.review_number,
            logins: row.review_logins ?? [],
            repositoryIds: row.review_repositories ?? [],
          },
    built:
      row.built_key === null || row.built_project_id === null
        ? null
        : {
            project: {
              id: row.built_project_id,
              name: row.built_project_name ?? '',
              visibility: row.built_visibility as Visibility,
            },
            key: row.built_key,
            assignee: person(
              row.built_assignee_id,
              row.built_assignee_name,
              row.built_assignee_image,
            ),
            more: row.built_more === true,
          },
    usesRepository: row.uses_repository,
    hasPullRequest: row.has_pull_request,
  };
}

/** My work's facts (`mine`), the facts of every issue read (my work and `rowIds`, the read's rows) by key, the GitHub people the review facts name (by project id, then login) and the organisation's day. */
export async function readDesk(
  trx: Kysely<DB>,
  access: Access,
  rowIds: readonly string[],
): Promise<{
  mine: readonly DeskFact[];
  facts: ReadonlyMap<string, DeskFact>;
  names: ReadonlyMap<string, ReadonlyMap<string, string>>;
  today: string;
}> {
  const me = sql`${access.caller.userId}::uuid`;
  // Mine and open: the blockers, pull requests and delivering work are read only for these.
  const mineOpen = sql`(issue.assignee_id is not distinct from ${me} and issue.resolved_at is null)`;
  const { rows } = await sql<FactRow>`
    with vis as materialized (
      select p.id from project p
      where p.id in ${visibleProjectIds(trx, access)} and p.archived_at is null
    ),
    -- The repositories each readable project uses now, on a live installation (usedRepositories).
    used as materialized (
      select pr.project_id, pr.repository_id from project_repository pr
      join code_repository r on r.id = pr.repository_id and r.removed_at is null
      join code_installation ci on ci.id = r.installation_id and ci.removed_at is null
      where pr.project_id in (select id from vis)
    ),
    ids as (
      select unnest(${[...new Set(rowIds)]}::uuid[]) as id
      union
      -- My open work (issue_assignee_open) and my work done in the last seven days (issue_assignee), each repeating its index's predicate.
      select i.id from issue i
      where i.assignee_id = ${me} and i.resolved_at is null and i.deleted_at is null
        and i.project_id in (select id from vis)
      union
      select i.id from issue i
      where i.assignee_id = ${me} and i.resolved_at > now() - interval '7 days' and i.deleted_at is null
        and i.project_id in (select id from vis)
    ),
    -- Each issue by its key, then the projects hashed once against all of them (as the read's mine_rows).
    rows as materialized (
      select i.id, i.number, i.title, i.priority, i.resolved_at, i.resolution, i.project_id, i.type_id,
        i.status_id, i.sprint_id, i.assignee_id, i.created_at
      from ids cross join lateral (
        select * from issue i where i.id = ids.id and i.deleted_at is null limit 1
      ) i
    )
    select issue.id, issue.number, issue.title, issue.priority, issue.resolved_at,
      p.id as project_id, p.key as project_key, p.name as project_name, p.visibility, p.kind as project_kind,
      t.name as type_name, t.icon as type_icon,
      st.name as status_name, st.color as status_color, st.category as status_category,
      -- Only an idea asks whether it stands at its project's first stage.
      p.kind = 'ideas' and not exists (
        select from status s2
        where s2.project_id = issue.project_id and s2.retired_at is null and s2.position < st.position
      ) as first_stage,
      issue.assignee_id is not distinct from ${me} as mine,
      issue.assignee_id is not distinct from ${me}
        and (issue.resolved_at is null or issue.resolved_at > now() - interval '7 days') as work,
      coalesce(mv.at, issue.created_at) as since,
      back.id as back_id, back.name as back_name, back.image as back_image,
      sprint.id as sprint_id, sprint.name as sprint_name,
      sprint.start_date::text as sprint_start, sprint.end_date::text as sprint_end,
      rel.id as release_id, rel.name as release_name, rel.target_date::text as release_target, rel.shipped_at is not null as release_shipped,
      coalesce(req_company.short_name, req_company.name) as req_mark,
      ${requestLive} as req_live,
      req.created_at as req_created_at, req.waiting_since as req_waiting_since,
      req.first_reply_due_at as req_first_reply_due_at, req.first_reply_minutes as req_first_reply_minutes,
      req.solve_due_at as req_solve_due_at, req.solve_minutes as req_solve_minutes, req.clock as req_clock,
      issue.resolved_at as req_resolved_at, issue.resolution as req_resolution,
      ${requestTold('req', 'issue')} as req_told, ${wroteAfterDone('req', 'issue')} as req_wrote_after_done,
      coalesce(${requestLive} and req.first_replied_at is not null and req.waiting_since is null
        and issue.resolved_at is null, false) as customer_turn,
      blk.key as blocker_key, blk.status as blocker_status,
      blk.assignee_id as blocker_assignee_id, blk.assignee_name as blocker_assignee_name, blk.assignee_image as blocker_assignee_image,
      blk.project_id as blocker_project_id, blk.visibility as blocker_visibility, blk.more as blocker_more,
      rev.number as review_number, rev.logins as review_logins,
      case when rev.number is not null then
        array(select u.repository_id::text from used u where u.project_id = issue.project_id order by u.repository_id)
      end as review_repositories,
      blt.key as built_key, blt.project_id as built_project_id, blt.project_name as built_project_name,
      blt.visibility as built_visibility, blt.assignee_id as built_assignee_id,
      blt.assignee_name as built_assignee_name, blt.assignee_image as built_assignee_image, blt.more as built_more,
      exists (select from used u where u.project_id = issue.project_id) as uses_repository,
      ${mineOpen} and exists (
        select from code_issue_link cl
        join code_pull_request cp on cp.id = cl.pull_request_id
        where cl.issue_id = issue.id
          and cp.repository_id in (select u.repository_id from used u where u.project_id = issue.project_id)
      ) as has_pull_request,
      ${today}::text as today
    from rows issue
    join vis on vis.id = issue.project_id
    join project p on p.id = issue.project_id
    join issue_type t on t.id = issue.type_id
    join status st on st.id = issue.status_id
    -- Its open sprint, none in a project with sprints off (sprints switch design).
    left join sprint on sprint.id = issue.sprint_id and ${openSprint} and p.sprints
    left join service_request req on req.issue_id = issue.id
    left join customer_company req_company on req_company.id = req.company_id
    -- Its newest move: when it reached its status, and whether someone else sent it back to a to-do status from a later one.
    left join lateral (
      select e.occurred_at as at, e.actor_id, e.actor_kind, e.new_value #>> '{}' as new_v, e.old_value #>> '{}' as old_v
      from issue_event e
      where e.issue_id = issue.id and e.kind = 'transitioned' and e.field_key = 'status'
      order by e.occurred_at desc, e.id desc limit 1
    ) mv on true
    left join lateral (
      select u.id, u.name, u.image from "user" u
      where ${mineOpen} and mv.actor_kind = 'user' and u.id = mv.actor_id and mv.actor_id <> ${me}
        and exists (select from status ns where ns.id = (mv.new_v)::uuid and ns.category = 'todo')
        and exists (select from status os where os.id = (mv.old_v)::uuid and os.category in ('in_progress', 'done'))
      limit 1
    ) back on true
    -- Its stored release (code_release_issue.issue_id is unique, so plain joins); the next release by fact is read after.
    left join code_release_issue rel_issue on rel_issue.issue_id = issue.id
    left join code_release rel on rel.id = rel_issue.release_id
    -- The newest live blocks link from a live, open, readable issue (the rule of visibleLinkEvent). Here and in the delivering work the readable set is one array, built once, not a semi-join per row.
    left join lateral (
      select bp.key || '-' || b.number as key, bs.name as status, b.assignee_id,
        bu.name as assignee_name, bu.image as assignee_image, bp.id as project_id, bp.visibility,
        exists (
          select from issue_link bl2
          join issue b2 on b2.id = bl2.from_issue_id and b2.deleted_at is null and b2.resolved_at is null
            and b2.project_id = any(array(select id from vis))
          where bl2.to_issue_id = issue.id and bl2.kind = 'blocks' and bl2.removed_at is null and bl2.id <> bl.id
        ) as more
      from issue_link bl
      join issue b on b.id = bl.from_issue_id and b.deleted_at is null and b.resolved_at is null
      join project bp on bp.id = b.project_id and bp.id = any(array(select id from vis))
      join status bs on bs.id = b.status_id
      left join "user" bu on bu.id = b.assignee_id
      where ${mineOpen} and bl.to_issue_id = issue.id and bl.kind = 'blocks' and bl.removed_at is null
      order by bl.created_at desc, bl.id desc limit 1
    ) blk on true
    -- The newest open, unmerged pull request linked to it, of a repository its project uses, with a reviewer asked.
    left join lateral (
      select cp.number, cp.requested_reviewers as logins
      from code_issue_link cl
      join code_pull_request cp on cp.id = cl.pull_request_id
      where ${mineOpen} and cl.issue_id = issue.id
        and cp.state = 'open' and cp.merged_at is null and jsonb_array_length(cp.requested_reviewers) > 0
        and cp.repository_id in (select u.repository_id from used u where u.project_id = issue.project_id)
      order by cp.opened_at desc, cp.number desc limit 1
    ) rev on true
    -- An idea's newest open delivering work by the counting link, readable, an epic first.
    left join lateral (
      select wp.id as project_id, wp.name as project_name, wp.visibility, wp.key || '-' || w.number as key,
        w.assignee_id, wu.name as assignee_name, wu.image as assignee_image,
        exists (
          select from issue_link l
          join issue w2 on w2.id = l.from_issue_id and w2.deleted_at is null and w2.resolved_at is null
            and w2.project_id = any(array(select id from vis))
          where l.to_issue_id = issue.id and ${countingLink} and w2.id <> w.id
        ) as more
      from issue_link l
      join issue w on w.id = l.from_issue_id and w.deleted_at is null and w.resolved_at is null
      join project wp on wp.id = w.project_id and wp.id = any(array(select id from vis))
      join issue_type wt on wt.id = w.type_id
      left join "user" wu on wu.id = w.assignee_id
      where ${mineOpen} and p.kind = 'ideas' and l.to_issue_id = issue.id and ${countingLink}
      order by wt.level = 'epic' desc, w.updated_at desc, w.id limit 1
    ) blt on true`.execute(trx);

  const facts = rows.map((row) => {
    const fact = factOf(row);
    const by = person(row.back_id, row.back_name, row.back_image);
    return { row, fact: by ? { ...fact, movedBack: { by, at: row.since } } : fact };
  });
  await releasesByFact(
    trx,
    facts.filter(({ row }) => row.project_kind === 'delivery').map(({ fact }) => fact),
  );
  return {
    mine: facts.filter(({ row }) => row.work).map(({ fact }) => fact),
    facts: new Map(facts.map(({ fact }) => [fact.key, fact])),
    // The organisation's day, for the strip's sprints: on every row, asked alone only for an empty desk.
    today: rows[0]?.today ?? (await todayOf(trx)),
    names: await reviewerNames(
      trx,
      facts.map(({ fact }) => fact),
    ),
  };
}

/** The reviewers' names (actorNames: the newest commit name with that login in the project's repositories, else the login), for every project with a review fact in one statement. */
async function reviewerNames(
  trx: Kysely<DB>,
  facts: readonly DeskFact[],
): Promise<Map<string, ReadonlyMap<string, string>>> {
  const asked = new Map<string, { repositories: string[]; logins: Set<string> }>();
  for (const { project, review } of facts) {
    if (review === null) continue;
    const entry = asked.get(project.id) ?? {
      repositories: review.repositoryIds,
      logins: new Set(),
    };
    for (const login of review.logins) entry.logins.add(login);
    asked.set(project.id, entry);
  }
  return actorNamesByProject(trx, asked);
}

/** The next release by fact (release planning design, "The next release"; as the issue's Details say it): for the facts without a stored release, each project's next release when the issue is in its fact set. Sets `release` in place. Each project's next release with its environments in one statement (as `plannedOf` and `environmentsOf` read one); every by-Done project's set in one more, asked only for done facts (only a done one may be in it); a by-environments set per project. */
async function releasesByFact(trx: Kysely<DB>, facts: DeskFact[]): Promise<void> {
  const byProject = new Map<string, DeskFact[]>();
  for (const fact of facts)
    if (fact.release === null)
      byProject.set(fact.project.id, [...(byProject.get(fact.project.id) ?? []), fact]);
  if (byProject.size === 0) return;
  const { rows: next } = await sql<{
    project_id: string;
    id: string;
    name: string;
    target: string | null;
    envs: Env[];
  }>`
    select distinct on (r.project_id) r.project_id, r.id, r.name, r.target_date::text as target,
      (select coalesce(json_agg(json_build_object('id', e.id, 'name', e.name, 'branch', e.branch, 'url', e.url,
          'position', e.position) order by e.position, e.id), '[]')
        from code_environment e where e.project_id = r.project_id) as envs
    from code_release r
    where r.project_id = any(${[...byProject.keys()]}::uuid[]) and r.cut_at is null
    order by r.project_id, r.created_at, r.id`.execute(trx);
  const held = new Set<string>();
  const byDone = next.filter((release) => modeOf(release.envs).kind === 'done');
  const done = byDone.flatMap((release) =>
    (byProject.get(release.project_id) ?? []).filter((fact) => fact.resolvedAt !== null),
  );
  if (done.length > 0)
    for (const row of await doneSet(
      trx,
      byDone.map((release) => release.project_id),
    )
      .where(
        'i.id',
        'in',
        done.map((fact) => fact.id),
      )
      .execute())
      held.add(row.id);
  for (const release of next) {
    const mode = modeOf(release.envs);
    if (mode.kind === 'done') continue;
    const asked = (byProject.get(release.project_id) ?? []).map((fact) => fact.id);
    for (const row of await factSetOf(trx, release.project_id, mode, asked)) held.add(row.id);
  }
  for (const release of next)
    for (const fact of byProject.get(release.project_id) ?? [])
      if (held.has(fact.id))
        fact.release = {
          id: release.id,
          name: release.name,
          target: release.target,
          shipped: false,
        };
}
