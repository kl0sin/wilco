import { issueKeysIn } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

/** The issues a set of texts names through one repository (design, "How a key is matched"): `issueKeysIn` finds every key, and one query keeps those whose project is a delivery project of the organisation, uses the repository, and has a live issue of that number. So `UTF-8` names nothing, and a repository ticked for Dispatch never links into a project that does not use it. Answers key → issue id. */
export async function issuesNamed(
  db: Kysely<DB>,
  orgId: string,
  repositoryId: string,
  texts: Iterable<string>,
): Promise<Map<string, string>> {
  const keys = [...new Set([...texts].flatMap((text) => issueKeysIn(text)))];
  if (keys.length === 0) return new Map();
  const { rows } = await sql<{ key: string; id: string }>`
    select k.key, i.id
    from unnest(${keys}::text[]) as k(key)
    join project p on p.key = split_part(k.key, '-', 1) and p.org_id = ${orgId}::uuid and p.kind = 'delivery'
    join project_repository pr on pr.project_id = p.id and pr.repository_id = ${repositoryId}::uuid
    join issue i on i.project_id = p.id and i.number::bigint = split_part(k.key, '-', 2)::bigint and i.deleted_at is null`.execute(
    db,
  );
  return new Map(rows.map((row) => [row.key, row.id]));
}
