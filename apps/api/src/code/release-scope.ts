import type { CodeReleaseGroup, CodeReleaseState } from '@wilco/contracts';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// What a release holds (release planning design, "The data model"): its stored rows, and for the next release the fact set, which joins by itself. The plan wins: an issue with a stored row is never in the fact set, and a person's take-out (an exclusion) keeps an issue out of it.

export type Env = {
  id: string;
  name: string;
  branch: string;
  url: string | null;
  position: number;
};
/** By Done with fewer than two environments; else by environments, cut from the one before last and shipped to the last. */
export type Mode =
  { kind: 'done' } | { kind: 'environments'; cutFrom: Env; shipsTo: Env; envs: Env[] };

export async function environmentsOf(db: Kysely<DB>, projectId: string): Promise<Env[]> {
  return db
    .selectFrom('code_environment')
    .select(['id', 'name', 'branch', 'url', 'position'])
    .where('project_id', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();
}

export function modeOf(envs: Env[]): Mode {
  return envs.length < 2
    ? { kind: 'done' }
    : { kind: 'environments', cutFrom: envs.at(-2)!, shipsTo: envs.at(-1)!, envs };
}

export async function modeOfProject(db: Kysely<DB>, projectId: string): Promise<Mode> {
  return modeOf(await environmentsOf(db, projectId));
}

export const stateOf = (r: { cut_at: Date | null; shipped_at: Date | null }): CodeReleaseState =>
  r.shipped_at !== null ? 'shipped' : r.cut_at !== null ? 'open' : 'planned';

export const groupOf = (category: string): CodeReleaseGroup =>
  category === 'done' ? 'done' : category === 'in_progress' ? 'in_progress' : 'not_started';

/** The project's planned releases, oldest first: the first is the next release (design, "The next release"). */
export function plannedOf(db: Kysely<DB>, projectId: string) {
  return db
    .selectFrom('code_release')
    .select(['id', 'name', sql<string | null>`target_date::text`.as('target')])
    .where('project_id', '=', projectId)
    .where('cut_at', 'is', null)
    .orderBy('created_at')
    .orderBy('id')
    .execute();
}

export async function nextReleaseOf(
  db: Kysely<DB>,
  projectId: string,
): Promise<{ id: string; name: string } | undefined> {
  return (await plannedOf(db, projectId))[0];
}

export function openReleaseOf(db: Kysely<DB>, projectId: string) {
  return db
    .selectFrom('code_release')
    .select(['id', 'name', 'cut_from_id', 'ships_to_id'])
    .where('project_id', '=', projectId)
    .where('cut_at', 'is not', null)
    .where('shipped_at', 'is', null)
    .executeTakeFirst();
}

/** In no release's stored rows, not taken out by a person, not an epic, not deleted: the issues that may join by fact. Of one project, or of several (For you's desk reads every by-Done project at once). */
function joinsByFact(db: Kysely<DB>, projectId: string | readonly string[]) {
  return db
    .selectFrom('issue as i')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .where((eb) =>
      typeof projectId === 'string'
        ? eb('i.project_id', '=', projectId)
        : eb('i.project_id', 'in', projectId),
    )
    .where('i.deleted_at', 'is', null)
    .where('t.level', '!=', 'epic')
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('code_release_issue as r')
            .select('r.issue_id')
            .whereRef('r.issue_id', '=', 'i.id'),
        ),
      ),
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('code_release_exclusion as x')
            .select('x.issue_id')
            .whereRef('x.issue_id', '=', 'i.id'),
        ),
      ),
    );
}

/** Code names the issue `issue` (an alias), in a branch that matters (solved-when-shipped design, settled 2): a merged pull request names it, or a commit naming it is on its repository's default branch, or it reached an environment. A branch alone, or a commit on a branch nobody merged, does not. */
export function codeNamesIssue(issue: string): RawBuilder<boolean> {
  const id = sql.ref(`${issue}.id`);
  return sql<boolean>`(exists (
    select from code_issue_link l
    left join code_pull_request pr on pr.id = l.pull_request_id
    where l.issue_id = ${id} and (pr.merged_at is not null or exists (
      select from code_branch_commit bc
      join code_branch b on b.id = bc.branch_id
      join code_repository repo on repo.id = b.repository_id
      where bc.commit_id = l.commit_id and b.name = repo.default_branch)))
    or exists (select from issue_environment ie where ie.issue_id = ${id}))`;
}

/** By Done (design, "Releases without environments"): the Done issues (`resolved_at` set) that may join by fact, `reached_at` when they reached Done. No bound by the newest Ship: an issue Done again with its earlier time would otherwise be in no release ever. A customer's request joins only when code names it (solved-when-shipped design): an answered question stays out; the work that fixes it joins as any issue. */
export function doneSet(db: Kysely<DB>, projectId: string | readonly string[]) {
  return joinsByFact(db, projectId)
    .select(['i.id', 'i.resolved_at as reached_at'])
    .where('i.resolved_at', 'is not', null)
    .where(
      sql<boolean>`(not exists (select from service_request sr where sr.issue_id = i.id) or ${codeNamesIssue('i')})`,
    );
}

/** By environments: the issues on `cutFrom`, not on `shipsTo`, that may join by fact, `reached_at` when they reached `cutFrom`. */
export function cutSet(db: Kysely<DB>, projectId: string, cutFrom: string, shipsTo: string) {
  return joinsByFact(db, projectId)
    .innerJoin('issue_environment as at', (join) =>
      join.onRef('at.issue_id', '=', 'i.id').on('at.environment_id', '=', cutFrom),
    )
    .select(['i.id', 'at.reached_at'])
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('issue_environment as s')
            .select('s.issue_id')
            .whereRef('s.issue_id', '=', 'i.id')
            .where('s.environment_id', '=', shipsTo),
        ),
      ),
    );
}

/** The fact set of the next release: by Done the Done issues; by environments what is on `cutFrom` and not on `shipsTo`, but nothing while a release is open (it joins that one as `after`). With `issueIds`, only that issue or those issues when they are in the set (an empty list answers none). */
export async function factSetOf(
  db: Kysely<DB>,
  projectId: string,
  mode: Mode,
  issueIds?: string | readonly string[],
): Promise<{ id: string; reached_at: Date | null }[]> {
  const ids = typeof issueIds === 'string' ? [issueIds] : issueIds;
  if (ids?.length === 0) return [];
  if (mode.kind === 'done') {
    const set = doneSet(db, projectId);
    return (ids === undefined ? set : set.where('i.id', 'in', ids)).execute();
  }
  if (await openReleaseOf(db, projectId)) return [];
  const set = cutSet(db, projectId, mode.cutFrom.id, mode.shipsTo.id);
  return (ids === undefined ? set : set.where('i.id', 'in', ids)).execute();
}

/* ===== A request's fix (solved-when-shipped design, "Its fix, and when it ships") ===== */

/** What one issue of a request's fix has: its stored row's release, shipped or not; whether it is in its project's next release by fact; by environments, whether it reached the last environment or one before it (by Done always `none`); whether it is a blocker reopened after the request's Done. */
export type FixFact = {
  stored: { shipped: boolean } | null;
  inNextByFact: boolean;
  environment: 'none' | 'before_last' | 'last';
  reopened: boolean;
};
export type FixState = 'on_its_way' | 'out' | 'nothing';

/** A blocker reopened after the request's Done is on its way until it is Done again, whatever its release or environment says (owner, 2026-12-22). Else out once a shipped release holds it or the last environment has it; on its way while a release not shipped holds it (stored, or the next release by fact) or it is on an environment before the last; else it holds nothing. */
export function fixStateOf(fact: FixFact): FixState {
  if (fact.reopened) return 'on_its_way';
  if (fact.stored?.shipped || fact.environment === 'last') return 'out';
  if (fact.stored || fact.inNextByFact || fact.environment === 'before_last') return 'on_its_way';
  return 'nothing';
}

export type FixIssue = {
  requestId: string;
  issueId: string;
  projectId: string;
  /** Its project's name, for a reader of it in another project ("Depot floor staging"). */
  projectName: string;
  key: string;
  /** The request's own issue. */
  self: boolean;
  done: boolean;
  state: FixState;
  /** A blocker not done now that left the done category after the request's current Done: it holds the request until it is Done again, and has no release or environment to name. */
  reopened: boolean;
  /** The release that holds it: its stored row's, else its project's next release while it is in its fact set. */
  release: {
    id: string;
    name: string;
    target: string | null;
    projectId: string;
    projectName: string;
  } | null;
  /** By environments, the furthest environment it reached, while only an environment holds it. */
  environment: string | null;
};

/** The requests among `ids` that would join their project's fact set by Done once Done: by fact, and named by code (a request joins only so). */
function joinsWhenDone(db: Kysely<DB>, projectId: string, ids: readonly string[]) {
  return joinsByFact(db, projectId)
    .select('i.id')
    .where('i.id', 'in', ids)
    .where(codeNamesIssue('i'));
}

/** Each request's fix: its own issue and every live issue that blocks it through a live `blocks` link, each with its state. `asIfDone`: the request counts as Done for its project's fact set by Done (the Move panel's question, and the request page's). The one place the rule lives: every read and the telling call it, inside their transaction. A blocker is reopened for a request when it is not done now and its history has a move out of the done category (any writer: a move, a board drop, a code rule, an Undo, a retired status; a move's `meta.resolvedAt` says so even after the status it left is made one not done) after the request's current `resolved_at`; a blocker open at the request's Done still holds nothing (call 2), and a request not Done has none reopened. */
export async function fixOf(
  db: Kysely<DB>,
  requestIds: readonly string[],
  asIfDone = false,
): Promise<Map<string, FixIssue[]>> {
  const fixes = new Map<string, FixIssue[]>();
  if (requestIds.length === 0) return fixes;
  // ponytail: "after the request's Done" compares two now()s, each its transaction's start: a reopen whose transaction began before the request's Done and committed after it reads as before it, and the pass tells 10 minutes later. A window of milliseconds; `>` and `>=` are alike today, as no writer moves a request into done and its blocker out of it in one transaction. Compare commit order (a sequence stamped at commit) if it ever matters.
  const { rows: candidates } = await sql<{
    request_id: string;
    issue_id: string;
    project_id: string;
    project_name: string;
    key: string;
    self: boolean;
    done: boolean;
    reopened: boolean;
  }>`
    select r.issue_id as request_id, x.id as issue_id, x.project_id, p.name as project_name,
      p.key || '-' || x.number as key, x.id = r.issue_id as self, s.category = 'done' as done,
      (x.id <> r.issue_id and s.category <> 'done' and exists (
        select from issue_event e
        left join status os on os.id::text = e.old_value #>> '{}'
        left join status ns on ns.id::text = e.new_value #>> '{}'
        where e.issue_id = x.id and e.kind = 'transitioned' and e.field_key = 'status'
          and e.occurred_at > ri.resolved_at
          and (e.meta ? 'resolvedAt' or (os.category = 'done' and ns.category <> 'done')))) as reopened
    from service_request r
    join issue ri on ri.id = r.issue_id
    cross join lateral (
      select r.issue_id as id
      union
      select l.from_issue_id from issue_link l
      where l.to_issue_id = r.issue_id and l.kind = 'blocks' and l.removed_at is null
    ) c
    join issue x on x.id = c.id and x.deleted_at is null
    join project p on p.id = x.project_id
    join status s on s.id = x.status_id
    where r.issue_id = any(${[...requestIds]}::uuid[])
    order by r.issue_id, x.id <> r.issue_id, p.key, x.number`.execute(db);
  if (candidates.length === 0) return fixes;
  const ids = [...new Set(candidates.map((c) => c.issue_id))];
  const { rows: storedRows } = await sql<{
    issue_id: string;
    id: string;
    name: string;
    target: string | null;
    project_id: string;
    project_name: string;
    shipped: boolean;
  }>`
    select ri.issue_id, rel.id, rel.name, rel.target_date::text as target, rel.project_id,
      rp.name as project_name, rel.shipped_at is not null as shipped
    from code_release_issue ri
    join code_release rel on rel.id = ri.release_id
    join project rp on rp.id = rel.project_id
    where ri.issue_id = any(${ids}::uuid[])`.execute(db);
  const stored = new Map(storedRows.map((row) => [row.issue_id, row]));
  // Per project: its mode, its next release, which of its issues are in that release's fact set, and by environments how far each got.
  const inNext = new Map<string, FixIssue['release']>();
  const reached = new Map<string, { where: FixFact['environment']; name: string | null }>();
  for (const projectId of new Set(candidates.map((c) => c.project_id))) {
    const own = candidates.filter((c) => c.project_id === projectId && !stored.has(c.issue_id));
    if (own.length === 0) continue;
    const ownIds = [...new Set(own.map((c) => c.issue_id))];
    const envs = await environmentsOf(db, projectId);
    const mode = modeOf(envs);
    const next = (await plannedOf(db, projectId))[0];
    const release = next
      ? {
          id: next.id,
          name: next.name,
          target: next.target,
          projectId,
          projectName: own[0]!.project_name,
        }
      : null;
    if (mode.kind === 'done') {
      if (release === null) continue;
      const asDone = asIfDone ? own.filter((c) => c.self && !c.done).map((c) => c.issue_id) : [];
      const fact = [
        ...(await factSetOf(db, projectId, mode, ownIds)),
        ...(asDone.length === 0 ? [] : await joinsWhenDone(db, projectId, asDone).execute()),
      ];
      for (const { id } of fact) inNext.set(id, release);
      continue;
    }
    if (release !== null)
      for (const { id } of await factSetOf(db, projectId, mode, ownIds)) inNext.set(id, release);
    const position = new Map(envs.map((env) => [env.id, env.position]));
    const { rows: arrived } = await sql<{ issue_id: string; environment_id: string }>`
      select issue_id, environment_id from issue_environment
      where issue_id = any(${ownIds}::uuid[]) and environment_id = any(${envs.map((env) => env.id)}::uuid[])`.execute(
      db,
    );
    for (const issueId of ownIds) {
      const there = arrived
        .filter((a) => a.issue_id === issueId)
        .map((a) => envs.find((env) => env.id === a.environment_id)!)
        .sort((a, b) => position.get(b.id)! - position.get(a.id)!);
      if (there.length === 0) continue;
      reached.set(issueId, {
        where: there.some((env) => env.id === mode.shipsTo.id) ? 'last' : 'before_last',
        name: there[0]!.name,
      });
    }
  }
  for (const c of candidates) {
    const row = stored.get(c.issue_id);
    const env = reached.get(c.issue_id);
    const state = fixStateOf({
      stored: row ? { shipped: row.shipped } : null,
      inNextByFact: inNext.has(c.issue_id),
      environment: env?.where ?? 'none',
      reopened: c.reopened,
    });
    const release = c.reopened
      ? null
      : row
        ? {
            id: row.id,
            name: row.name,
            target: row.target,
            projectId: row.project_id,
            projectName: row.project_name,
          }
        : (inNext.get(c.issue_id) ?? null);
    const list = fixes.get(c.request_id) ?? [];
    list.push({
      requestId: c.request_id,
      issueId: c.issue_id,
      projectId: c.project_id,
      projectName: c.project_name,
      key: c.key,
      self: c.self,
      done: c.done,
      state,
      reopened: c.reopened,
      release,
      environment:
        state === 'on_its_way' && release === null && !c.reopened ? (env?.name ?? null) : null,
    });
    fixes.set(c.request_id, list);
  }
  return fixes;
}

/** The live requests whose fix has one of these issues: the request itself, or a live `blocks` link from one of them to it. */
export async function requestsFixedBy(
  db: Kysely<DB>,
  issueIds: readonly string[],
): Promise<string[]> {
  if (issueIds.length === 0) return [];
  const ids = [...issueIds];
  const { rows } = await sql<{ issue_id: string }>`
    select r.issue_id from service_request r
    join issue i on i.id = r.issue_id and i.deleted_at is null
    where r.issue_id = any(${ids}::uuid[]) or exists (
      select from issue_link l
      where l.to_issue_id = r.issue_id and l.kind = 'blocks' and l.removed_at is null
        and l.from_issue_id = any(${ids}::uuid[]))`.execute(db);
  return rows.map((row) => row.issue_id);
}

/** A release's scope: its stored rows, then the fact set's issues that have none (the plan wins). */
export function mergeScope<S extends { issue_id: string }>(
  stored: readonly S[],
  fact: readonly { id: string; reached_at: Date | null }[],
): { stored: S[]; fact: { id: string; reached_at: Date | null }[] } {
  const held = new Set(stored.map((s) => s.issue_id));
  return { stored: [...stored], fact: fact.filter((f) => !held.has(f.id)) };
}

/** The name rule (design, "Names"): the newest name's second number raised, the rest dropped (2.3.1 → 2.4); the first release 1.0. */
export function nextReleaseName(newest: string | undefined): string {
  const m = newest === undefined ? null : /^(\d+)(?:\.(\d+))?/.exec(newest);
  return m === null ? '1.0' : `${m[1]}.${Number(m[2] ?? 0) + 1}`;
}

/** The name a new release takes: after the newest planned release, else the newest cut one, skipping taken names. */
export async function freshReleaseName(db: Kysely<DB>, projectId: string): Promise<string> {
  const all = await db
    .selectFrom('code_release')
    .select(['name', 'cut_at', 'created_at'])
    .where('project_id', '=', projectId)
    .execute();
  const taken = new Set(all.map((r) => r.name));
  const planned = all
    .filter((r) => r.cut_at === null)
    .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  const cut = all
    .filter((r) => r.cut_at !== null)
    .sort((a, b) => b.cut_at!.getTime() - a.cut_at!.getTime());
  let name = nextReleaseName((planned[0] ?? cut[0])?.name);
  while (taken.has(name)) name = nextReleaseName(name);
  return name;
}

/** Makes the next release when no planned one is left (after Ship or Cut, and for a new delivery project), by wilco. */
export async function ensureNextRelease(trx: Kysely<DB>, projectId: string): Promise<void> {
  if (await nextReleaseOf(trx, projectId)) return;
  await trx
    .insertInto('code_release')
    .values({ project_id: projectId, name: await freshReleaseName(trx, projectId) })
    .execute();
}

/** Status counts of issues by id (deleted ones left out), for the share bar. */
export async function countsOf(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<{ todo: number; inProgress: number; done: number }> {
  const counts = { todo: 0, inProgress: 0, done: 0 };
  if (ids.length === 0) return counts;
  const { rows } = await sql<{ category: string; n: number }>`
    select s.category, count(*)::int as n from issue i join status s on s.id = i.status_id
    where i.id = any(${[...ids]}::uuid[]) and i.deleted_at is null group by s.category`.execute(db);
  for (const r of rows)
    if (r.category === 'done') counts.done += r.n;
    else if (r.category === 'in_progress') counts.inProgress += r.n;
    else counts.todo += r.n;
  return counts;
}
