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
