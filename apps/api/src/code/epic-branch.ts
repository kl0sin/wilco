import {
  type CodeActor,
  type CodeEpicBranch,
  type CodeEpicBranchChoices,
  type CodeEpicBranchSet,
  type CodeEpicPart,
  type CodeEpicRepository,
  type CodeEpicRow,
  type CodeEpicStanding,
  EPIC_COLORS,
  type EpicColor,
  type Visibility,
} from '@wilco/contracts';
import { subject } from '@casl/ability';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { lockVisibleProject } from '../access/visible-projects.js';
import { type AuditLogService, Denied, byCaller } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { validationFailed } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { settingsError } from '../projects/config-command.js';
import { actorNames } from './actor-names.js';
import { usedRepositories } from './code.service.js';

// The epic's branch (design 2026-12-18-wilco-epic-branch, "How the page decides"): per repository the project uses, the branch the team merges the epic's children into, found by the epic's key in its name or set by hand; each child's standing there; the merges of the branch into the default branch; and the commits first pushed to it that name no issue. Only what the webhook already stores; the web builds every word.

/** A pull request as the rules read it. */
export type PullRow = {
  number: number;
  state: string;
  draft: boolean;
  head_branch: string;
  base_branch: string;
  url: string;
  opened_at: Date;
  merged_at: Date | null;
  closed_at: Date | null;
  merged_by_login: string | null;
  requested_reviewers: string[];
};
/** A commit naming a child, with the branch it was first seen on and that row's `first_push`; `merge_commit`: a pull request's merge commit; `copy`: a copy of a commit seen earlier on another branch (same author, first line and author time: a rebase merge). */
export type CommitRow = {
  sha: string;
  url: string;
  first_branch: string;
  first_push: boolean | null;
  pushed_at: Date;
  merge_commit: boolean;
  copy: boolean;
};
/** A branch named with a child. */
export type BranchRow = {
  name: string;
  last_at: Date;
  has_pull_request: boolean;
  deleted: boolean;
};
/** What names one child in one repository. */
export type ChildRows = { pullRequests: PullRow[]; commits: CommitRow[]; branches: BranchRow[] };

export type Standing = {
  standing: CodeEpicStanding;
  at: Date;
  pullRequest: PullRow | null;
  commit: CommitRow | null;
  branchName: string | null;
};

const newest = <T>(items: readonly T[], time: (item: T) => Date): T | undefined =>
  items.reduce<T | undefined>(
    (best, item) => (best === undefined || time(item) > time(best) ? item : best),
    undefined,
  );

/** A commit first pushed to the branch: its first row is there and that push was its first anywhere (`first_push` not false; null for rows heard before the mark), never a pull request's merge commit or a rebase merge's copy. */
export const firstPushedTo = (c: CommitRow, branch: string): boolean =>
  c.first_branch === branch && c.first_push !== false && !c.merge_commit && !c.copy;

/** A child's standing in one repository (design, "A child's standing", the first that holds), or null: it has no part there. A pull request whose head is the epic's branch (its way into main) or the default branch (a sync) is never a child's, whatever it names. `commits`: every commit naming the child in the repository, with the branch it was first seen on. */
export function standingOf(
  rows: ChildRows,
  branch: string,
  defaultBranch: string,
): Standing | null {
  const own = rows.pullRequests.filter(
    (p) => p.head_branch !== branch && p.head_branch !== defaultBranch,
  );
  const into = own.filter((p) => p.base_branch === branch);
  const part = (
    standing: CodeEpicStanding,
    at: Date,
    more: Partial<Omit<Standing, 'standing' | 'at'>> = {},
  ): Standing => ({ standing, at, pullRequest: null, commit: null, branchName: null, ...more });
  const mergedIn = newest(
    into.filter((p) => p.merged_at !== null),
    (p) => p.merged_at!,
  );
  if (mergedIn) return part('in', mergedIn.merged_at!, { pullRequest: mergedIn });
  const pushed = newest(
    rows.commits.filter((c) => firstPushedTo(c, branch)),
    (c) => c.pushed_at,
  );
  if (pushed) return part('pushed', pushed.pushed_at, { commit: pushed });
  const skipped = newest(
    own.filter((p) => p.base_branch === defaultBranch && p.merged_at !== null),
    (p) => p.merged_at!,
  );
  if (skipped) return part('skipped', skipped.merged_at!, { pullRequest: skipped });
  const way = newest(
    into.filter((p) => p.state === 'open'),
    (p) => p.opened_at,
  );
  if (way) return part('way', way.opened_at, { pullRequest: way });
  const named = newest(
    rows.branches.filter((b) => !b.deleted && !b.has_pull_request),
    (b) => b.last_at,
  );
  if (named) return part('branch', named.last_at, { branchName: named.name });
  const closed = newest(
    into.filter((p) => p.state === 'closed' && p.merged_at === null),
    (p) => p.closed_at ?? p.opened_at,
  );
  if (closed) return part('closed', closed.closed_at ?? closed.opened_at, { pullRequest: closed });
  // Its own code that goes elsewhere: a pull request into another branch (all into the epic's branch were taken above), else a commit on another branch with no pull request.
  const elsewhere = newest(own, (p) => p.merged_at ?? p.closed_at ?? p.opened_at);
  if (elsewhere)
    return part('outside', elsewhere.merged_at ?? elsewhere.closed_at ?? elsewhere.opened_at, {
      pullRequest: elsewhere,
      branchName: elsewhere.base_branch,
    });
  const loose = newest(
    rows.commits.filter((c) => c.first_branch !== branch && !c.merge_commit && !c.copy),
    (c) => c.pushed_at,
  );
  if (loose)
    return part('outside', loose.pushed_at, { commit: loose, branchName: loose.first_branch });
  return null;
}

/** The merge of the epic's branch into the default branch that took what reached the branch at `at`: the first merged at or after it (GitHub merges a pull request's head as it is at the merge), or null. */
export function mergeThatTook(
  merges: readonly { number: number; mergedAt: Date }[],
  at: Date,
): number | null {
  let took: { number: number; mergedAt: Date } | null = null;
  for (const m of merges)
    if (m.mergedAt >= at && (took === null || m.mergedAt < took.mergedAt)) took = m;
  return took?.number ?? null;
}

/** Among the branches named with the epic's key in one repository: the base of the most pull requests, then the first heard, then by name. */
export function pickBranch(
  candidates: readonly { name: string; based: number; firstHeard: Date }[],
): string | null {
  const [first] = [...candidates].sort(
    (a, b) =>
      b.based - a.based ||
      a.firstHeard.getTime() - b.firstHeard.getTime() ||
      a.name.localeCompare(b.name),
  );
  return first?.name ?? null;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** git's or GitHub's merge of the default branch into another, by its first line ("Merge branch 'main' into …", "Merge remote-tracking branch 'origin/main' into …"). */
export function isMainMerge(firstLine: string, defaultBranch: string): boolean {
  const name = escaped(defaultBranch);
  return new RegExp(
    `^Merge (?:branch '${name}'|remote-tracking branch '[^']+/${name}')(?: of \\S+)? into `,
  ).test(firstLine);
}

// The commits on the epic's branch a read looks at for "Commits that name no issue", before the merges of `main` are taken out; at most this many, newest first.
const LOOSE = 100;
// ponytail: a fixed window; a branch with more than 200 merges of main among its newest commits shows fewer than 100.
const LOOSE_WINDOW = LOOSE + 200;

/** A live epic of a delivery project, or the missing issue's 404 (a standard issue, a deleted one, an Ideas project's). */
async function liveEpic(db: Kysely<DB>, epicId: string) {
  const epic = await db
    .selectFrom('issue as i')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .select([
      'i.number',
      'i.title',
      'i.epic_color',
      'i.deleted_at',
      't.level',
      'p.id as project_id',
      'p.key',
      'p.name',
      'p.kind',
    ])
    .where('i.id', '=', epicId)
    .executeTakeFirstOrThrow();
  if (epic.kind !== 'delivery' || epic.level !== 'epic' || epic.deleted_at !== null)
    throw issueNotFound();
  return epic;
}

/** The repositories a project uses now, by name. */
const usedByName = async (db: Kysely<DB>, projectId: string) =>
  (await usedRepositories(db, projectId)).sort((a, b) => a[1].localeCompare(b[1]));

type Head = {
  repositoryId: string;
  fullName: string;
  defaultBranch: string;
  /** The epic's branch there, or null. */
  branch: string | null;
  found: 'key' | 'hand';
  /** The pull requests from the branch into the default branch, newest first. */
  toMain: Awaited<ReturnType<typeof pullsToMain>>;
};

const pullsToMain = (db: Kysely<DB>, repositoryId: string, branch: string, defaultBranch: string) =>
  db
    .selectFrom('code_pull_request')
    .selectAll()
    .where('repository_id', '=', repositoryId)
    .where('head_branch', '=', branch)
    .where('base_branch', '=', defaultBranch)
    .orderBy('opened_at', 'desc')
    .orderBy('number', 'desc')
    .execute();

/** The epic's branch per repository the project uses: a branch set by hand wins; else the branch named with the epic's key that is the base of the most pull requests, then the first heard (a deleted one counts); with its pull requests into the default branch. `unbranched`: the used repositories with none. */
async function epicHeads(
  db: Kysely<DB>,
  epicId: string,
  used: readonly (readonly [string, string])[],
): Promise<{ heads: Head[]; unbranched: string[] }> {
  const usedIds = used.map(([id]) => id);
  const defaults = new Map(
    (
      await db
        .selectFrom('code_repository')
        .select(['id', 'default_branch'])
        .where('id', 'in', usedIds)
        .execute()
    ).map((r) => [r.id, r.default_branch ?? 'main']),
  );
  const hand = new Map(
    (
      await db
        .selectFrom('epic_branch')
        .select(['repository_id', 'branch'])
        .where('issue_id', '=', epicId)
        .where('repository_id', 'in', usedIds)
        .execute()
    ).map((r) => [r.repository_id, r.branch]),
  );
  const candidates = (
    await sql<{ repository_id: string; name: string; created_at: Date; based: number }>`
      select distinct b.repository_id, b.name, b.created_at,
        (select count(*) from code_pull_request p where p.repository_id = b.repository_id and p.base_branch = b.name)::int as based
      from code_branch b join code_issue_link l on l.branch_id = b.id
      where l.issue_id = ${epicId}::uuid and l.source = 'branch_name' and b.repository_id = any(${usedIds}::uuid[])`.execute(
      db,
    )
  ).rows;
  const heads: Head[] = [];
  const unbranched: string[] = [];
  for (const [repositoryId, fullName] of used) {
    const defaultBranch = defaults.get(repositoryId)!;
    const set = hand.get(repositoryId);
    const branch =
      set ??
      pickBranch(
        candidates
          .filter((c) => c.repository_id === repositoryId)
          .map((c) => ({ name: c.name, based: c.based, firstHeard: c.created_at })),
      );
    if (branch === null) unbranched.push(fullName);
    heads.push({
      repositoryId,
      fullName,
      defaultBranch,
      branch,
      found: set === undefined ? 'key' : 'hand',
      toMain: branch === null ? [] : await pullsToMain(db, repositoryId, branch, defaultBranch),
    });
  }
  return { heads, unbranched };
}

/** The children something of their own names in a used repository (design, "No code yet"): a branch, a commit or a pull request naming them, never a pull request whose head is the default branch or the epic's branch there (the branch's way into main, a sync), nor such a pull request's merge commit (a squash may list the children). */
async function namedChildren(
  db: Kysely<DB>,
  childIds: readonly string[],
  heads: readonly Head[],
): Promise<Set<string>> {
  const named = new Set<string>();
  if (childIds.length === 0) return named;
  for (const { repositoryId, defaultBranch, branch } of heads) {
    const notChildren = branch === null ? [defaultBranch] : [defaultBranch, branch];
    const { rows } = await sql<{ issue_id: string }>`
      select distinct l.issue_id from code_issue_link l
      left join code_pull_request p on p.id = l.pull_request_id
      left join code_branch b on b.id = l.branch_id
      left join code_commit c on c.id = l.commit_id
      where l.issue_id = any(${childIds}::uuid[])
        and coalesce(p.repository_id, b.repository_id, c.repository_id) = ${repositoryId}::uuid
        and (p.id is null or p.head_branch <> all(${notChildren}::text[]))
        and (c.id is null or not exists (
          select 1 from code_pull_request mp
          where mp.repository_id = c.repository_id and mp.merge_commit_sha = c.sha
            and mp.head_branch = any(${notChildren}::text[])
        ))`.execute(db);
    for (const row of rows) named.add(row.issue_id);
  }
  return named;
}

/** The epic's Code card row (`codeEpicRowSchema`), read with the issue's code: null for anything but a live epic of a delivery project that uses a repository. */
export async function epicRow(db: Kysely<DB>, issueId: string): Promise<CodeEpicRow | null> {
  const issue = await db
    .selectFrom('issue as i')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .select(['p.id as project_id', 'p.kind', 't.level', 'i.deleted_at'])
    .where('i.id', '=', issueId)
    .executeTakeFirstOrThrow();
  if (issue.kind !== 'delivery' || issue.level !== 'epic' || issue.deleted_at !== null) return null;
  const used = await usedByName(db, issue.project_id);
  if (used.length === 0) return null;
  const { heads, unbranched } = await epicHeads(db, issueId, used);
  return {
    repositories: heads.flatMap(({ fullName, branch, found, toMain }) => {
      if (branch === null) return [];
      const open = toMain.find((p) => p.state === 'open' && p.merged_at === null);
      const last = toMain
        .filter((p) => p.merged_at !== null)
        .sort((a, b) => b.merged_at!.getTime() - a.merged_at!.getTime() || b.number - a.number)[0];
      return [
        {
          repository: fullName,
          branch,
          found,
          intoMain:
            open === undefined
              ? null
              : { number: open.number, state: open.draft ? ('draft' as const) : ('open' as const) },
          merges:
            last === undefined
              ? []
              : [{ number: last.number, mergedAt: last.merged_at!.toISOString() }],
        },
      ];
    }),
    unbranched,
  };
}

/** `codeEpicBranchSchema` for a live epic of a delivery project (anything else is the missing issue's 404). */
export async function epicBranch(db: Kysely<DB>, epicId: string): Promise<CodeEpicBranch> {
  const epic = await liveEpic(db, epicId);
  const answer: CodeEpicBranch = {
    connected: false,
    epic: {
      key: `${epic.key}-${epic.number}`,
      title: epic.title,
      color: (epic.epic_color ?? EPIC_COLORS[0]) as EpicColor,
      project: { key: epic.key, name: epic.name },
    },
    repositories: [],
    unbranched: [],
    children: [],
  };
  const used = await usedByName(db, epic.project_id);
  if (used.length === 0) return answer;
  answer.connected = true;
  const usedIds = used.map(([id]) => id);

  // The epic's live children of standard level, in the epic list's order: open ones first, each by rank.
  const children = await db
    .selectFrom('issue as c')
    .innerJoin('issue_type as t', 't.id', 'c.type_id')
    .innerJoin('status as s', 's.id', 'c.status_id')
    .leftJoin('user as u', 'u.id', 'c.assignee_id')
    .select([
      'c.id',
      'c.number',
      'c.title',
      's.category',
      'u.id as assignee_id',
      'u.name as assignee_name',
      'u.image as assignee_image',
    ])
    .where('c.project_id', '=', epic.project_id)
    .where('c.parent_id', '=', epicId)
    .where('c.deleted_at', 'is', null)
    .where('t.level', '=', 'standard')
    .orderBy(sql`c.resolved_at is not null`)
    .orderBy('c.rank')
    .execute();
  const childIds = children.map((c) => c.id);
  const keyOf = new Map(children.map((c) => [c.id, `${epic.key}-${c.number}`]));
  const { heads, unbranched } = await epicHeads(db, epicId, used);
  answer.unbranched = unbranched;
  const named = await namedChildren(db, childIds, heads);
  answer.children = children.map((c) => ({
    key: keyOf.get(c.id)!,
    title: c.title,
    done: c.category === 'done',
    named: named.has(c.id),
    assignee:
      c.assignee_id === null
        ? null
        : { id: c.assignee_id, name: c.assignee_name!, image: c.assignee_image },
  }));

  const logins: (string | null)[] = [];
  type Pending = {
    repository: CodeEpicRepository;
    merges: { number: number; url: string; mergedAt: Date; by: string | null }[];
    intoMain: PullRow | null;
    parts: { key: string; standing: Standing }[];
    loose: {
      sha: string;
      first_line: string;
      author_login: string | null;
      author_name: string;
      at: Date;
      url: string;
    }[];
  };
  const pending: Pending[] = [];
  for (const { repositoryId, fullName, defaultBranch, branch, found, toMain } of heads) {
    if (branch === null) continue;
    // Keyed on (repository, name): a branch set by hand may have no stored row.
    const row = await db
      .selectFrom('code_branch')
      .select(['created_at', 'deleted_at'])
      .where('repository_id', '=', repositoryId)
      .where('name', '=', branch)
      .executeTakeFirst();
    const firstInto = await db
      .selectFrom('code_pull_request')
      .select((eb) => eb.fn.min('opened_at').as('at'))
      .where('repository_id', '=', repositoryId)
      .where('base_branch', '=', branch)
      .executeTakeFirst();
    const merges = toMain
      .filter((p) => p.merged_at !== null)
      .map((p) => ({ number: p.number, url: p.url, mergedAt: p.merged_at!, by: p.merged_by_login }))
      .sort((a, b) => b.mergedAt.getTime() - a.mergedAt.getTime() || b.number - a.number);
    const open = toMain.find((p) => p.state === 'open' && p.merged_at === null);
    const intoMain = open === undefined ? null : asPull(open);

    const pulls =
      childIds.length === 0
        ? []
        : await db
            .selectFrom('code_pull_request as p')
            .innerJoin('code_issue_link as l', 'l.pull_request_id', 'p.id')
            .select('l.issue_id')
            .selectAll('p')
            .distinct()
            .where('l.issue_id', 'in', childIds)
            .where('p.repository_id', '=', repositoryId)
            .execute();
    const commits =
      childIds.length === 0
        ? []
        : (
            await sql<CommitRow & { issue_id: string }>`
              select distinct l.issue_id, c.sha, c.url, seen.name as first_branch, seen.first_push,
                seen.pushed_at, ${mergeCommit(sql.ref('c'))} as merge_commit, ${copyElsewhere(sql.ref('c'), sql.ref('seen.first_seen_at'))} as copy
              from code_commit c
              join code_issue_link l on l.commit_id = c.id
              cross join lateral (
                select b.name, bc.first_push, bc.first_seen_at, coalesce(bc.pushed_at, bc.first_seen_at) as pushed_at
                from code_branch_commit bc join code_branch b on b.id = bc.branch_id
                where bc.commit_id = c.id order by bc.first_seen_at, b.name limit 1
              ) seen
              where l.issue_id = any(${childIds}::uuid[]) and c.repository_id = ${repositoryId}::uuid`.execute(
              db,
            )
          ).rows;
    const branches =
      childIds.length === 0
        ? []
        : (
            await sql<BranchRow & { issue_id: string }>`
              select distinct l.issue_id, b.name, b.deleted_at is not null as deleted,
                coalesce((
                  select max(c.authored_at) from code_branch_commit bc join code_commit c on c.id = bc.commit_id
                  where bc.branch_id = b.id
                ), b.created_at) as last_at,
                exists (
                  select 1 from code_pull_request p where p.repository_id = b.repository_id and p.head_branch = b.name
                ) as has_pull_request
              from code_branch b join code_issue_link l on l.branch_id = b.id
              where l.issue_id = any(${childIds}::uuid[]) and l.source = 'branch_name'
                and b.repository_id = ${repositoryId}::uuid and b.name <> ${branch}`.execute(db)
          ).rows;
    const parts: Pending['parts'] = [];
    for (const child of children) {
      const standing = standingOf(
        {
          pullRequests: pulls.filter((p) => p.issue_id === child.id).map(asPull),
          commits: commits.filter((c) => c.issue_id === child.id),
          branches: branches.filter((b) => b.issue_id === child.id),
        },
        branch,
        defaultBranch,
      );
      if (standing !== null) parts.push({ key: keyOf.get(child.id)!, standing });
    }

    // Commits first pushed to the branch that name no issue, never a pull request's merge commit, a rebase merge's copy or a merge of the default branch.
    const loose = (
      await sql<Pending['loose'][number]>`
        select c.sha, c.first_line, c.author_login, c.author_name, c.url,
          coalesce(bc.pushed_at, bc.first_seen_at) as at
        from code_branch b
        join code_branch_commit bc on bc.branch_id = b.id
        join code_commit c on c.id = bc.commit_id
        where b.repository_id = ${repositoryId}::uuid and b.name = ${branch}
          and bc.first_push is not false
          and not exists (
            select 1 from code_branch_commit e join code_branch eb on eb.id = e.branch_id
            where e.commit_id = c.id and e.branch_id <> b.id
              and (e.first_seen_at < bc.first_seen_at or (e.first_seen_at = bc.first_seen_at and eb.name < b.name))
          )
          and not exists (select 1 from code_issue_link l where l.commit_id = c.id)
          and not ${mergeCommit(sql.ref('c'))}
          and not ${copyElsewhere(sql.ref('c'), sql.ref('bc.first_seen_at'))}
        order by at desc, c.sha
        limit ${LOOSE_WINDOW}`.execute(db)
    ).rows
      .filter((c) => !isMainMerge(c.first_line, defaultBranch))
      .slice(0, LOOSE);

    logins.push(
      ...merges.map((m) => m.by),
      ...(intoMain?.requested_reviewers ?? []),
      ...parts.flatMap(({ standing: s }) => [
        s.pullRequest?.merged_by_login ?? null,
        ...(s.pullRequest?.requested_reviewers ?? []),
      ]),
    );
    pending.push({
      repository: {
        repository: fullName,
        branch,
        found,
        deleted: row?.deleted_at != null,
        startedAt: iso(row?.created_at ?? firstInto?.at ?? null),
        defaultBranch,
        intoMain: null,
        merges: [],
        parts: [],
        loose: [],
      },
      merges,
      intoMain,
      parts,
      loose,
    });
  }

  const names = await actorNames(db, usedIds, logins);
  const actor = (login: string): CodeActor => ({ login, name: names.get(login) ?? login });
  const waiting = (p: PullRow) =>
    p.state === 'open' && p.merged_at === null ? p.requested_reviewers.map(actor) : [];
  for (const { repository, merges, intoMain, parts, loose } of pending) {
    const took = (at: Date) => mergeThatTook(merges, at);
    repository.intoMain =
      intoMain === null
        ? null
        : {
            number: intoMain.number,
            state: intoMain.draft ? 'draft' : 'open',
            url: intoMain.url,
            openedAt: intoMain.opened_at.toISOString(),
            waitingFor: waiting(intoMain),
          };
    repository.merges = merges.map((m) => ({
      number: m.number,
      url: m.url,
      mergedAt: m.mergedAt.toISOString(),
      mergedBy: m.by === null ? null : actor(m.by),
    }));
    repository.parts = parts.map(({ key, standing: s }): CodeEpicPart => {
      const p = s.pullRequest;
      return {
        key,
        standing: s.standing,
        at: s.at.toISOString(),
        pullRequest:
          p === null
            ? null
            : {
                number: p.number,
                state:
                  p.merged_at !== null
                    ? 'merged'
                    : p.state === 'closed'
                      ? 'closed'
                      : p.draft
                        ? 'draft'
                        : 'open',
                url: p.url,
                waitingFor: waiting(p),
                mergedBy:
                  p.merged_at !== null && p.merged_by_login !== null
                    ? actor(p.merged_by_login)
                    : null,
              },
        commit: s.commit === null ? null : { sha: s.commit.sha, url: s.commit.url },
        branchName: s.branchName,
        inMain: s.standing === 'in' || s.standing === 'pushed' ? took(s.at) : null,
      };
    });
    repository.loose = loose.map((c) => ({
      sha: c.sha,
      firstLine: c.first_line,
      author: { login: c.author_login, name: c.author_name },
      at: c.at.toISOString(),
      url: c.url,
      inMain: took(c.at),
    }));
    answer.repositories.push(repository);
  }
  return answer;
}

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());

const asPull = (p: {
  number: number;
  state: string;
  draft: boolean;
  head_branch: string;
  base_branch: string;
  url: string;
  opened_at: Date;
  merged_at: Date | null;
  closed_at: Date | null;
  merged_by_login: string | null;
  requested_reviewers: unknown;
}): PullRow => ({
  number: p.number,
  state: p.state,
  draft: p.draft,
  head_branch: p.head_branch,
  base_branch: p.base_branch,
  url: p.url,
  opened_at: p.opened_at,
  merged_at: p.merged_at,
  closed_at: p.closed_at,
  merged_by_login: p.merged_by_login,
  requested_reviewers: p.requested_reviewers as string[],
});

// A commit GitHub made from a pull request: its SHA is a pull request's merge commit in the same repository (matched at read time, so a push heard first is covered).
const mergeCommit = (c: ReturnType<typeof sql.ref>) => sql<boolean>`exists (
  select 1 from code_pull_request mp where mp.repository_id = ${c}.repository_id and mp.merge_commit_sha = ${c}.sha
)`;

// A rebase merge's copy: a commit with the same author, first line and author time seen earlier on another branch (issueCode's rule, with the earlier one as the original).
const copyElsewhere = (c: ReturnType<typeof sql.ref>, seenAt: ReturnType<typeof sql.ref>) =>
  sql<boolean>`exists (
    select 1 from code_commit o join code_branch_commit obc on obc.commit_id = o.id
    where o.repository_id = ${c}.repository_id and o.id <> ${c}.id
      and o.first_line = ${c}.first_line and o.authored_at = ${c}.authored_at
      and coalesce(o.author_login, o.author_name) = coalesce(${c}.author_login, ${c}.author_name)
      and obc.first_seen_at < ${seenAt}
  )`;

// The branches the form offers in one repository: the base branches of its pull requests that name an issue of the epic's own project, other than its default branch, newest pull request first (design, "Permissions and privacy": a repository another project shares never tells this project's readers that project's branch names).
const OFFERED = 50;

/** The pull requests whose base branches a project's epics may be set to: in the repository, into another branch than its default, naming an issue of the project. */
const offeredPulls = (repositoryId: string, projectId: string) => sql`
  select p.base_branch, p.opened_at from code_pull_request p join code_repository r on r.id = p.repository_id
  where p.repository_id = ${repositoryId}::uuid and p.base_branch <> coalesce(r.default_branch, 'main')
    and exists (
      select 1 from code_issue_link l join issue i on i.id = l.issue_id
      where l.pull_request_id = p.id and i.project_id = ${projectId}::uuid
    )`;

/** `codeEpicBranchChoicesSchema`: per repository the project uses, the branch set by hand and the branches offered. */
export async function epicBranchChoices(
  db: Kysely<DB>,
  epicId: string,
): Promise<CodeEpicBranchChoices> {
  const epic = await liveEpic(db, epicId);
  const used = await usedByName(db, epic.project_id);
  const repositories: CodeEpicBranchChoices['repositories'] = [];
  for (const [repositoryId, repository] of used) {
    const set = await db
      .selectFrom('epic_branch')
      .select('branch')
      .where('issue_id', '=', epicId)
      .where('repository_id', '=', repositoryId)
      .executeTakeFirst();
    const { rows } = await sql<{ base_branch: string }>`
      select o.base_branch from (${offeredPulls(repositoryId, epic.project_id)}) o
      group by o.base_branch order by max(o.opened_at) desc, o.base_branch limit ${OFFERED}`.execute(
      db,
    );
    repositories.push({
      repository,
      set: set?.branch ?? null,
      offered: rows.map((r) => r.base_branch),
    });
  }
  return { repositories };
}

/** `PUT /issues/:key/epic-branch`: whoever may edit the epic sets its branch in a repository the project uses, or clears the setting (`branch: null`). Refusals in order: not an epic 404, no `update` on it 403 (recorded), an archived project 409, a repository the project does not use, its default branch, or a branch the form does not offer (`not_offered`, unless it is the one already set) 422. One audit row per change, none when nothing changes. Under the project's key share and the epic's row lock, as an issue edit. */
export async function setEpicBranch(
  db: Kysely<DB>,
  audit: AuditLogService,
  access: Access,
  key: string,
  epicId: string,
  body: CodeEpicBranchSet,
): Promise<void> {
  const parsed = parseIssueKey(key);
  if (!parsed) throw issueNotFound();
  await audit.refusals(() =>
    db.transaction().execute(async (trx) => {
      const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
      if (!project || project.kind !== 'delivery') throw issueNotFound();
      const epic = await trx
        .selectFrom('issue as i')
        .innerJoin('issue_type as t', 't.id', 'i.type_id')
        .select(['i.id', 't.level'])
        .where('i.id', '=', epicId)
        .where('i.project_id', '=', project.id)
        .where('i.deleted_at', 'is', null)
        .forNoKeyUpdate('i')
        .executeTakeFirst();
      if (!epic || epic.level !== 'epic') throw issueNotFound();
      await stillActive(trx, access, project.id);
      const target = { type: 'issue' as const, id: epicId };
      if (
        !allowed(
          access.ability,
          'update',
          subject('Issue', {
            id: epicId,
            projectId: project.id,
            projectVisibility: project.visibility as Visibility,
          }),
        )
      )
        throw new Denied({
          action: 'epic_branch_set',
          outcome: 'denied',
          ...byCaller(access.caller),
          target,
          details: {},
        });
      if (project.archived_at !== null) throw settingsError.archived();
      const repository = (await usedRepositories(trx, project.id)).find(
        ([, name]) => name === body.repository,
      );
      if (repository === undefined) throw validationFailed({ repository: 'not_used' });
      const [repositoryId] = repository;
      const { default_branch } = await trx
        .selectFrom('code_repository')
        .select('default_branch')
        .where('id', '=', repositoryId)
        .executeTakeFirstOrThrow();
      if (body.branch === (default_branch ?? 'main'))
        throw validationFailed({ branch: 'default_branch' });
      const stored = await trx
        .selectFrom('epic_branch')
        .select('branch')
        .where('issue_id', '=', epicId)
        .where('repository_id', '=', repositoryId)
        .executeTakeFirst();
      const { branch } = body;
      if ((stored?.branch ?? null) === branch) return;
      // Only a branch the form offers: the same answer for another project's branch and a name nobody uses, so it tells nothing.
      if (branch !== null) {
        const { rows: offered } = await sql`
          select 1 from (${offeredPulls(repositoryId, project.id)}) o where o.base_branch = ${branch} limit 1`.execute(
          trx,
        );
        if (offered.length === 0) throw validationFailed({ branch: 'not_offered' });
      }
      if (branch === null)
        await trx
          .deleteFrom('epic_branch')
          .where('issue_id', '=', epicId)
          .where('repository_id', '=', repositoryId)
          .execute();
      else
        await trx
          .insertInto('epic_branch')
          .values({
            issue_id: epicId,
            repository_id: repositoryId,
            branch,
            set_by: access.caller.userId,
          })
          .onConflict((oc) =>
            oc.columns(['issue_id', 'repository_id']).doUpdateSet({
              branch,
              set_by: access.caller.userId,
              set_at: sql<Date>`now()`,
            }),
          )
          .execute();
      await audit.record(
        {
          action: 'epic_branch_set',
          outcome: 'success',
          ...byCaller(access.caller),
          target,
          details: { repositoryId, branch },
        },
        trx,
      );
    }),
  );
}
