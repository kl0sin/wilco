import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// Which repositories hold an epic's branch (epic branch design), apart from everything else the epic's code reads, so the issue read can ask it without importing the code service (`epicBranchCount`).

/** The repositories a project uses now, on a live installation: what every read of its code shows, as [id, full name]. */
export async function usedRepositories(
  db: Kysely<DB>,
  projectId: string,
): Promise<(readonly [string, string])[]> {
  return (
    await db
      .selectFrom('project_repository as pr')
      .innerJoin('code_repository as r', 'r.id', 'pr.repository_id')
      .innerJoin('code_installation as i', 'i.id', 'r.installation_id')
      .select(['r.id', 'r.full_name'])
      .where('pr.project_id', '=', projectId)
      .where('r.removed_at', 'is', null)
      .where('i.removed_at', 'is', null)
      .execute()
  ).map((r) => [r.id, r.full_name] as const);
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

/** The epic's branch in each of the repositories `usedIds` that holds one: a branch set by hand wins; else the branch named with the epic's key that is the base of the most pull requests, then the first heard (a deleted one counts). */
export async function epicBranchesIn(
  db: Kysely<DB>,
  epicId: string,
  usedIds: readonly string[],
): Promise<Map<string, { branch: string; found: 'key' | 'hand' }>> {
  const branches = new Map<string, { branch: string; found: 'key' | 'hand' }>();
  if (usedIds.length === 0) return branches;
  const hand = await db
    .selectFrom('epic_branch')
    .select(['repository_id', 'branch'])
    .where('issue_id', '=', epicId)
    .where('repository_id', 'in', usedIds)
    .execute();
  for (const r of hand) branches.set(r.repository_id, { branch: r.branch, found: 'hand' });
  const candidates = (
    await sql<{ repository_id: string; name: string; created_at: Date; based: number }>`
      select distinct b.repository_id, b.name, b.created_at,
        (select count(*) from code_pull_request p where p.repository_id = b.repository_id and p.base_branch = b.name)::int as based
      from code_branch b join code_issue_link l on l.branch_id = b.id
      where l.issue_id = ${epicId}::uuid and l.source = 'branch_name' and b.repository_id = any(${[...usedIds]}::uuid[])`.execute(
      db,
    )
  ).rows;
  for (const repositoryId of usedIds) {
    if (branches.has(repositoryId)) continue;
    const branch = pickBranch(
      candidates
        .filter((c) => c.repository_id === repositoryId)
        .map((c) => ({ name: c.name, based: c.based, firstHeard: c.created_at })),
    );
    if (branch !== null) branches.set(repositoryId, { branch, found: 'key' });
  }
  return branches;
}

/** How many of the repositories its project uses hold the epic's branch: the rows of its Code card (`epicRow`), told by the issue read so the issue page holds the row's room from the first paint (minors round 2). */
export async function epicBranchCount(
  db: Kysely<DB>,
  epicId: string,
  projectId: string,
): Promise<number> {
  const used = await usedRepositories(db, projectId);
  return (
    await epicBranchesIn(
      db,
      epicId,
      used.map(([id]) => id),
    )
  ).size;
}
