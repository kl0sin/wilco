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
