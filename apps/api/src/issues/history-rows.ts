import { type Kysely, type SqlBool, sql } from 'kysely';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';

export type PersonRow = { id: string; name: string; image: string | null };

// People by id, disabled ones included, as one bound array (M6 decision 15: arrays, never in ()); history, the comments and peopleNames read them here.
export async function peopleById(
  db: Kysely<DB>,
  ids: Iterable<string>,
): Promise<Map<string, PersonRow>> {
  const list = [...new Set(ids)];
  if (list.length === 0) return new Map();
  const rows = await db
    .selectFrom('user')
    .select(['id', 'name', 'image'])
    .where(sql<SqlBool>`id = any(${list}::uuid[])`)
    .execute();
  return new Map(rows.map((row) => [row.id, row]));
}

// A history value: JSON, and SQL null where there is none.
export const json = (value: unknown) => (value === null ? null : JSON.stringify(value));

// The caller columns of a history row. No id and no time: the database numbers the row and the trigger stamps the transaction's now().
export const actorColumns = (caller: Caller) => ({
  actor_kind: 'user',
  actor_id: caller.userId,
  via: caller.via,
  credential_kind: caller.credential.kind,
  credential_id: caller.credential.id,
  client_name: caller.clientName,
  request_id: caller.requestId,
});

// The system's columns of a history row (decision 17): no person, no credential, the automation channel, one request per settle.
export const systemColumns = (requestId: string) => ({
  actor_kind: 'system',
  actor_id: null,
  via: 'automation',
  credential_kind: null,
  credential_id: null,
  client_name: null,
  request_id: requestId,
});
