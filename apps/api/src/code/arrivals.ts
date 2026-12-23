import type { CodeReachedHow } from '@wilco/contracts';
import { issueKeysIn } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { branchMatches } from './environments.service.js';
import { issuesNamed } from './link-keys.js';
import { cutSet, requestsFixedBy } from './release-scope.js';
import type { Reached } from './rule-runs.js';
import { suggest } from './suggestions.js';
import { tellRequests } from '../service/request-hooks.js';

// Where an issue's code has landed (design, "Reached an environment" and "Cutting and filling a release"), worked inside the webhook's transaction. An arrival keeps the earliest time heard and only moves earlier; at the same time a better anchor (the design's order) takes its place. Every rule stays within one project: an environment's arrivals are its own project's issues, and promotion runs only between environments of one project on one repository.

export type Environment = {
  id: string;
  project_id: string;
  project_key: string;
  position: number;
  repository_id: string;
  branch: string;
};

type Arrival = {
  issue_id: string;
  sha: string;
  how: CodeReachedHow;
  pull_request_id: string | null;
  by_login: string | null;
};

const HOW_ORDER: CodeReachedHow[] = [
  'merge_commit',
  'branch_commit',
  'key_in_message',
  'pull_request_in_message',
  'promotion',
];
// "(#128)" (a squash) or "Merge pull request #128" (a merge commit).
const PULL_IN_MESSAGE = /\(#([1-9][0-9]{0,9})\)|Merge pull request #([1-9][0-9]{0,9})/g;

/** The environments, of any project, whose repository is this one and whose branch or pattern matches the branch. */
export async function environmentsFor(
  db: Kysely<DB>,
  repositoryId: string,
  branch: string,
): Promise<Environment[]> {
  return (await environmentsOfRepository(db, repositoryId)).filter((e) =>
    branchMatches(e.branch, branch),
  );
}

function environmentsOfRepository(db: Kysely<DB>, repositoryId: string): Promise<Environment[]> {
  return db
    .selectFrom('code_environment as e')
    .innerJoin('project as p', 'p.id', 'e.project_id')
    .select([
      'e.id',
      'e.project_id',
      'p.key as project_key',
      'e.position',
      'e.repository_id',
      'e.branch',
    ])
    .where('e.repository_id', '=', repositoryId)
    .orderBy('e.project_id')
    .orderBy('e.position')
    .execute();
}

// The project's environments in order.
function environmentsOfProject(db: Kysely<DB>, projectId: string) {
  return db
    .selectFrom('code_environment')
    .select(['id', 'position', 'repository_id', 'branch'])
    .where('project_id', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();
}

// Writes arrivals at one environment, the first anchor found per issue; earlier wins, and at the same time the better anchor. An issue that reaches it for the first time goes into `reached`, for the rules (code rules design).
async function arrive(
  trx: Kysely<DB>,
  environmentId: string,
  at: Date,
  arrivals: readonly Arrival[],
  reached: Reached[],
): Promise<void> {
  const once = new Map<string, Arrival>();
  for (const a of arrivals) if (!once.has(a.issue_id)) once.set(a.issue_id, a);
  const rows = [...once.values()];
  if (rows.length === 0) return;
  const { rows: written } = await sql<{ issue_id: string; first: boolean }>`
    insert into issue_environment as ie (issue_id, environment_id, reached_at, sha, how, pull_request_id, by_login)
    select issue_id, ${environmentId}::uuid, ${at}::timestamptz, sha, how, pull_request_id, by_login from unnest(
      ${rows.map((r) => r.issue_id)}::uuid[], ${rows.map((r) => r.sha)}::text[], ${rows.map((r) => r.how)}::text[],
      ${rows.map((r) => r.pull_request_id)}::uuid[], ${rows.map((r) => r.by_login)}::text[]
    ) as a(issue_id, sha, how, pull_request_id, by_login)
    on conflict (issue_id, environment_id) do update set
      reached_at = excluded.reached_at, sha = excluded.sha, how = excluded.how,
      pull_request_id = excluded.pull_request_id, by_login = coalesce(excluded.by_login, ie.by_login)
    where excluded.reached_at < ie.reached_at
      or (excluded.reached_at = ie.reached_at
        and array_position(${HOW_ORDER}::text[], excluded.how) < array_position(${HOW_ORDER}::text[], ie.how))
    returning new.issue_id, old.issue_id is null as first`.execute(trx);
  for (const row of written)
    if (row.first) {
      const a = once.get(row.issue_id)!;
      reached.push({
        environmentId,
        issueId: a.issue_id,
        at,
        sha: a.sha,
        pullRequestId: a.pull_request_id,
        byLogin: a.by_login,
      });
    }
}

// Takes the environment's row first, so a cut (which locks its cut-from environment) and an arrival there never cross.
const lockEnvironment = (trx: Kysely<DB>, id: string) =>
  trx.selectFrom('code_environment').select('id').where('id', '=', id).forUpdate().execute();

const isFirst = async (trx: Kysely<DB>, environment: Environment) =>
  (await environmentsOfProject(trx, environment.project_id))[0]?.id === environment.id;

export type Push = {
  orgId: string;
  repositoryId: string;
  branchId: string;
  branch: string;
  after: string | null;
  created: boolean;
  pushedAt: Date;
  pusher: string | null;
  commits: readonly { id: string; message: string }[];
};

/** A push to environments' branch (design, rules 1 to 5): the environment's head, the arrivals, then the open release's growth and its shipping. */
export async function arrivePush(
  trx: Kysely<DB>,
  environments: readonly Environment[],
  reached: Reached[],
  push: Push,
): Promise<void> {
  const shas = [
    ...new Set([...push.commits.map((c) => c.id), ...(push.after ? [push.after] : [])]),
  ];
  const order = new Map(shas.map((sha, at) => [sha, at]));
  const bySha = <T extends { sha: string }>(rows: T[]) =>
    rows.sort((a, b) => order.get(a.sha)! - order.get(b.sha)!);

  // 1. A merged pull request's merge commit; 2. a commit of a branch linked to the issue, only where it was first heard: a branch that merged main in lists main's commits too.
  // This holds while main is a branch wilco keeps (an environment's); a commit of a branch it does not keep, first heard on the feature branch, would still count.
  const merged = bySha(
    (
      await sql<{
        issue_id: string;
        project_id: string;
        sha: string;
        pull_request_id: string;
        merged_by: string | null;
      }>`
        select l.issue_id, i.project_id, p.merge_commit_sha as sha, p.id as pull_request_id, p.merged_by_login as merged_by
        from code_pull_request p
        join code_issue_link l on l.pull_request_id = p.id
        join issue i on i.id = l.issue_id
        where p.repository_id = ${push.repositoryId} and p.merged_at is not null
          and p.merge_commit_sha = any(${shas}::text[])`.execute(trx)
    ).rows,
  );
  const ofBranch = bySha(
    (
      await sql<{
        issue_id: string;
        project_id: string;
        sha: string;
        pull_request_id: string | null;
        merged_by: string | null;
      }>`
        select l.issue_id, i.project_id, c.sha, pr.id as pull_request_id, pr.merged_by_login as merged_by
        from code_commit c
        join code_branch_commit bc on bc.commit_id = c.id
        join code_branch b on b.id = bc.branch_id and b.id <> ${push.branchId}
        join code_issue_link l on l.branch_id = b.id
        join issue i on i.id = l.issue_id
        left join lateral (
          select p.id, p.merged_by_login from code_pull_request p
          where p.repository_id = b.repository_id and p.head_branch = b.name and p.from_fork is not true and p.merged_at is not null
          order by p.merged_at desc limit 1
        ) pr on true
        where c.repository_id = ${push.repositoryId} and c.sha = any(${shas}::text[])
          and not exists (select 1 from code_branch_commit o where o.commit_id = c.id and o.seen < bc.seen)`.execute(
        trx,
      )
    ).rows,
  );
  // A commit first heard on a branch whose name holds no key, carried here by the merge of that branch's pull request in the same push: its key-in-message arrival takes that pull request and its merger, as the Code section's fold names it ("merged in #300").
  const carried = new Map(
    (
      await sql<{ sha: string; pull_request_id: string; merged_by: string | null }>`
        select c.sha, p.id as pull_request_id, p.merged_by_login as merged_by
        from code_commit c
        join code_branch_commit bc on bc.commit_id = c.id
        join code_branch b on b.id = bc.branch_id and b.id <> ${push.branchId}
        join code_pull_request p on p.repository_id = b.repository_id and p.head_branch = b.name and p.from_fork is not true
          and p.merged_at is not null and p.merge_commit_sha = any(${shas}::text[])
        where c.repository_id = ${push.repositoryId} and c.sha = any(${shas}::text[])
          and not exists (select 1 from code_branch_commit o where o.commit_id = c.id and o.seen < bc.seen)`.execute(
        trx,
      )
    ).rows.map((r) => [r.sha, r] as const),
  );
  // 3. The key in a message; 4. a pull request of the repository named in one.
  const named = await issuesNamed(
    trx,
    push.orgId,
    push.repositoryId,
    push.commits.map((c) => c.message),
  );
  const numbers = new Map<number, string>(); // pull request number → the first commit naming it
  for (const c of push.commits)
    for (const m of c.message.matchAll(PULL_IN_MESSAGE)) {
      const number = Number(m[1] ?? m[2]);
      if (!numbers.has(number)) numbers.set(number, c.id);
    }
  const inMessage =
    numbers.size === 0
      ? []
      : (
          await sql<{
            issue_id: string;
            project_id: string;
            number: number;
            pull_request_id: string;
            merged_by: string | null;
          }>`
            select l.issue_id, i.project_id, p.number, p.id as pull_request_id, p.merged_by_login as merged_by
            from code_pull_request p
            join code_issue_link l on l.pull_request_id = p.id
            join issue i on i.id = l.issue_id
            where p.repository_id = ${push.repositoryId} and p.number = any(${[...numbers.keys()]}::int[])`.execute(
            trx,
          )
        ).rows
          .map((r) => ({ ...r, sha: numbers.get(r.number)! }))
          .sort((a, b) => order.get(a.sha)! - order.get(b.sha)!);

  for (const environment of environments) {
    await lockEnvironment(trx, environment.id);
    if (push.after !== null)
      await trx
        .updateTable('code_environment')
        .set({ head_sha: push.after, head_branch: push.branch, last_arrival_at: push.pushedAt })
        .where('id', '=', environment.id)
        .where((eb) =>
          eb.or([eb('last_arrival_at', 'is', null), eb('last_arrival_at', '<=', push.pushedAt)]),
        )
        .execute();
    const first = await isFirst(trx, environment);
    const own = (row: { project_id: string }) => row.project_id === environment.project_id;
    const by = (merger: string | null) => (first ? (merger ?? push.pusher) : push.pusher);
    const arrivals: Arrival[] = [
      ...merged.filter(own).map((r) => ({
        issue_id: r.issue_id,
        sha: r.sha,
        how: 'merge_commit' as const,
        pull_request_id: r.pull_request_id,
        by_login: by(r.merged_by),
      })),
      ...ofBranch.filter(own).map((r) => ({
        issue_id: r.issue_id,
        sha: r.sha,
        how: 'branch_commit' as const,
        pull_request_id: r.pull_request_id,
        by_login: by(r.merged_by),
      })),
      ...push.commits.flatMap((c) =>
        issueKeysIn(c.message).flatMap((key) => {
          const issue_id = named.get(key);
          return issue_id === undefined || !key.startsWith(`${environment.project_key}-`)
            ? []
            : [
                {
                  issue_id,
                  sha: c.id,
                  how: 'key_in_message' as const,
                  pull_request_id: carried.get(c.id)?.pull_request_id ?? null,
                  by_login: carried.has(c.id) ? by(carried.get(c.id)!.merged_by) : push.pusher,
                },
              ];
        }),
      ),
      ...inMessage.filter(own).map((r) => ({
        issue_id: r.issue_id,
        sha: r.sha,
        how: 'pull_request_in_message' as const,
        pull_request_id: r.pull_request_id,
        by_login: by(r.merged_by),
      })),
      // 5. A branch created at a commit seen on an earlier environment's branch: what reached that one at or before it.
      ...(push.created && push.after !== null
        ? (await promotedFrom(trx, environment, push.after, 'before')).map((issue_id) => ({
            issue_id,
            sha: push.after!,
            how: 'promotion' as const,
            pull_request_id: null,
            by_login: push.pusher,
          }))
        : []),
    ];
    await arrive(trx, environment.id, push.pushedAt, arrivals, reached);
    await grow(trx, environment.id, true);
    await suggest(
      trx,
      environment.project_id,
      arrivals.map((a) => a.issue_id),
      environment.id,
    );
    await ship(trx, environment.id, push.pushedAt, { shas });
  }
}

// The issues that reached an earlier environment of the project (`before`), or the one given (`at`), at a commit seen on its branch at or before `sha` was.
async function promotedFrom(
  trx: Kysely<DB>,
  environment: Environment,
  sha: string,
  which: 'before' | { branch: string },
): Promise<string[]> {
  const sources = (await environmentsOfProject(trx, environment.project_id)).filter(
    (e) =>
      e.repository_id === environment.repository_id &&
      (which === 'before' ? e.position < environment.position : e.id === environment.id),
  );
  if (sources.length === 0) return [];
  // Where `sha` was seen, on branches of the repository, in the order heard.
  const seen = await trx
    .selectFrom('code_branch_commit as bc')
    .innerJoin('code_commit as c', 'c.id', 'bc.commit_id')
    .innerJoin('code_branch as b', 'b.id', 'bc.branch_id')
    .select(['b.id as branch_id', 'b.name', 'bc.seen'])
    .where('c.repository_id', '=', environment.repository_id)
    .where('c.sha', '=', sha)
    .execute();
  const found = new Set<string>();
  for (const source of sources)
    for (const at of seen) {
      if (which === 'before' ? !branchMatches(source.branch, at.name) : at.name !== which.branch)
        continue;
      const { rows } = await sql<{ issue_id: string }>`
        select ie.issue_id from issue_environment ie
        where ie.environment_id = ${source.id}
          and exists (
            select 1 from code_branch_commit bc join code_commit c on c.id = bc.commit_id
            where bc.branch_id = ${at.branch_id} and c.repository_id = ${environment.repository_id}
              and c.sha = ie.sha and bc.seen <= ${at.seen})`.execute(trx);
      for (const r of rows) found.add(r.issue_id);
    }
  return [...found];
}

export type MergedPullRequest = {
  id: string;
  repositoryId: string;
  headBranch: string;
  baseBranch: string;
  headSha: string;
  mergeCommitSha: string | null;
  mergedAt: Date;
  mergedBy: string | null;
};

/** A merged pull request (design, "Reached an environment"): its merge commit looked up among commits already seen on environment branches (the push often comes first), then rule 6, the promotion pull request from one environment's branch into the next one's. */
export async function arrivePullRequest(
  trx: Kysely<DB>,
  reached: Reached[],
  pr: MergedPullRequest,
): Promise<void> {
  const environments = await environmentsOfRepository(trx, pr.repositoryId);
  if (environments.length === 0) return;
  const issues = async (projectId: string) =>
    (
      await trx
        .selectFrom('code_issue_link as l')
        .innerJoin('issue as i', 'i.id', 'l.issue_id')
        .select('l.issue_id')
        .where('l.pull_request_id', '=', pr.id)
        .where('i.project_id', '=', projectId)
        .execute()
    ).map((r) => r.issue_id);

  if (pr.mergeCommitSha !== null) {
    const seen = await trx
      .selectFrom('code_branch_commit as bc')
      .innerJoin('code_commit as c', 'c.id', 'bc.commit_id')
      .innerJoin('code_branch as b', 'b.id', 'bc.branch_id')
      .select(['b.name', sql<Date>`coalesce(bc.pushed_at, bc.first_seen_at)`.as('at')])
      .where('c.repository_id', '=', pr.repositoryId)
      .where('c.sha', '=', pr.mergeCommitSha)
      .execute();
    for (const environment of environments) {
      const at = seen
        .filter((s) => branchMatches(environment.branch, s.name))
        .map((s) => s.at)
        .sort((a, b) => a.getTime() - b.getTime())[0];
      if (at === undefined) continue;
      await lockEnvironment(trx, environment.id);
      const by = (await isFirst(trx, environment)) ? pr.mergedBy : null;
      await arrive(
        trx,
        environment.id,
        at,
        (await issues(environment.project_id)).map((issue_id) => ({
          issue_id,
          sha: pr.mergeCommitSha!,
          how: 'merge_commit' as const,
          pull_request_id: pr.id,
          by_login: by,
        })),
        reached,
      );
      await grow(trx, environment.id, false);
      await suggest(
        trx,
        environment.project_id,
        await issues(environment.project_id),
        environment.id,
      );
      await ship(trx, environment.id, at, null);
    }
  }

  // 6. From environment E's branch into the next environment's: what reached E at or before the head.
  for (const from of environments.filter((e) => branchMatches(e.branch, pr.headBranch))) {
    const order = await environmentsOfProject(trx, from.project_id);
    const next = order[order.findIndex((e) => e.id === from.id) + 1];
    if (
      next === undefined ||
      next.repository_id !== pr.repositoryId ||
      !branchMatches(next.branch, pr.baseBranch)
    )
      continue;
    await lockEnvironment(trx, next.id);
    const promoted = await promotedFrom(trx, from, pr.headSha, { branch: pr.headBranch });
    await arrive(
      trx,
      next.id,
      pr.mergedAt,
      promoted.map((issue_id) => ({
        issue_id,
        sha: pr.mergeCommitSha ?? pr.headSha,
        how: 'promotion' as const,
        pull_request_id: pr.id,
        by_login: pr.mergedBy,
      })),
      reached,
    );
    await grow(trx, next.id, false);
    await suggest(trx, from.project_id, promoted, next.id);
    await ship(trx, next.id, pr.mergedAt, { pr });
  }
}

// While a release is open, what reaches its cut-from environment and is in no release (and not taken out by a person) joins it, and its `to` follows that environment's head on a push (promotion is wholesale).
async function grow(trx: Kysely<DB>, environmentId: string, push: boolean): Promise<void> {
  const open = await trx
    .selectFrom('code_release')
    .select(['id', 'project_id', 'cut_from_id', 'ships_to_id'])
    .where('cut_from_id', '=', environmentId)
    .where('cut_at', 'is not', null)
    .where('shipped_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!open) return;
  await sql`
    insert into code_release_issue (release_id, issue_id, added)
    select ${open.id}::uuid, s.id, 'after' from (${cutSet(trx, open.project_id, environmentId, open.ships_to_id!)}) s
    on conflict do nothing`.execute(trx);
  if (push)
    await sql`
      update code_release r set to_sha = e.head_sha, to_branch = e.head_branch
      from code_environment e
      where r.id = ${open.id} and e.id = ${environmentId} and e.head_sha is not null and e.head_branch is not null`.execute(
      trx,
    );
}

// An open release ships (design): a push to its ships-to environment carrying `to`; a merged promotion pull request into it whose head is `to` or was seen on the cut-from branch after it (`to` then becomes the head); or, the cherry-pick fallback, every issue of it on the ships-to environment.
async function ship(
  trx: Kysely<DB>,
  environmentId: string,
  at: Date,
  how: { shas: readonly string[] } | { pr: MergedPullRequest } | null,
): Promise<void> {
  const open = await trx
    .selectFrom('code_release')
    .select(['id', 'name', 'to_sha', 'to_branch', 'cut_from_id'])
    .where('ships_to_id', '=', environmentId)
    .where('cut_at', 'is not', null)
    .where('shipped_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!open) return;
  // Found by its ships-to environment, so it was cut by environments: it has a last commit and a branch.
  let to = open.to_sha!;
  let carried = false;
  if (how !== null && 'shas' in how) carried = how.shas.includes(to);
  if (how !== null && 'pr' in how) {
    const head = how.pr.headSha;
    if (head === to) carried = true;
    else {
      const { rows } = await sql<{ later: boolean }>`
        select h.seen > t.seen as later
        from code_branch b
        join code_branch_commit h on h.branch_id = b.id join code_commit hc on hc.id = h.commit_id and hc.sha = ${head}
        join code_branch_commit t on t.branch_id = b.id join code_commit tc on tc.id = t.commit_id and tc.sha = ${open.to_sha}
        where b.repository_id = ${how.pr.repositoryId} and b.name = ${open.to_branch}`.execute(trx);
      if (rows[0]?.later) {
        carried = true;
        to = head;
      }
    }
  }
  if (!carried) {
    const { rows } = await sql<{ all_there: boolean }>`
      select count(*) > 0 and bool_and(e.issue_id is not null) as all_there
      from code_release_issue ri
      join issue i on i.id = ri.issue_id and i.deleted_at is null
      left join issue_environment e on e.issue_id = ri.issue_id and e.environment_id = ${environmentId}
      where ri.release_id = ${open.id}`.execute(trx);
    carried = rows[0]?.all_there === true;
  }
  if (!carried) return;
  await trx
    .updateTable('code_release')
    .set({ shipped_at: at, to_sha: to })
    .where('id', '=', open.id)
    .execute();
  // The customers whose fix it ended hear their request is solved (solved-when-shipped design, "Telling"), by nobody: production told it.
  const held = await trx
    .selectFrom('code_release_issue')
    .select('issue_id')
    .where('release_id', '=', open.id)
    .execute();
  await tellRequests(
    trx,
    await requestsFixedBy(
      trx,
      held.map((row) => row.issue_id),
    ),
    { id: open.id, name: open.name },
    null,
  );
}
