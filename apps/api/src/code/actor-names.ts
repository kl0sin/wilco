import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// A leaf, so For you's read names GitHub people without importing the code service.
// GitHub people by login (design, "Privacy"): the newest stored commit author name with that login in the project's repositories, otherwise the login itself. Never a wilco person.
export async function actorNames(
  db: Kysely<DB>,
  repositories: readonly string[],
  logins: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(logins.filter((l): l is string => l !== null))];
  if (wanted.length === 0) return new Map();
  const { rows } = await sql<{ author_login: string; author_name: string }>`
    select distinct on (author_login) author_login, author_name from code_commit
    where author_login = any(${wanted}::text[]) and repository_id = any(${repositories}::uuid[])
    order by author_login, authored_at desc`.execute(db);
  return new Map(rows.map((r) => [r.author_login, r.author_name]));
}

/** actorNames for several projects in one statement: by project id, each asked login's name in that project's repositories. */
export async function actorNamesByProject(
  db: Kysely<DB>,
  asked: ReadonlyMap<string, { repositories: readonly string[]; logins: Iterable<string> }>,
): Promise<Map<string, Map<string, string>>> {
  const repositories: [string, string][] = [];
  const logins: [string, string][] = [];
  for (const [projectId, entry] of asked) {
    for (const id of entry.repositories) repositories.push([projectId, id]);
    for (const login of entry.logins) logins.push([projectId, login]);
  }
  const names = new Map<string, Map<string, string>>();
  if (repositories.length === 0 || logins.length === 0) return names;
  const { rows } = await sql<{ project_id: string; login: string; author_name: string }>`
    select distinct on (a.project_id, a.login) a.project_id, a.login, c.author_name
    from unnest(${logins.map(([p]) => p)}::uuid[], ${logins.map(([, l]) => l)}::text[]) a(project_id, login)
    join unnest(${repositories.map(([p]) => p)}::uuid[], ${repositories.map(([, r]) => r)}::uuid[]) r(project_id, repository_id)
      on r.project_id = a.project_id
    join code_commit c on c.author_login = a.login and c.repository_id = r.repository_id
    order by a.project_id, a.login, c.authored_at desc`.execute(db);
  for (const row of rows)
    names.set(
      row.project_id,
      (names.get(row.project_id) ?? new Map()).set(row.login, row.author_name),
    );
  return names;
}
