import { sql, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import { createDb } from '../../src/db/create-db.js';
import type { DB } from '../../src/db/db.types.js';
import { migrateToLatest } from '../../src/db/migrate.js';

export const TEST_MIGRATION_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  'postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco_test';

export const TEST_APP_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://wilco_app:wilco_app@localhost:54320/wilco_test';

export function connect(url: string): Kysely<unknown> {
  return createDb(url);
}

// Leaves an empty schema `public` in the state init.sql creates it in, so every migration runs from scratch.
export async function resetTestDatabase(): Promise<void> {
  const db = connect(TEST_MIGRATION_URL);
  try {
    await sql`drop schema public cascade`.execute(db);
    await sql`create schema public`.execute(db);
    await sql`grant usage on schema public to wilco_app`.execute(db);
  } finally {
    await db.destroy();
  }
}

export async function freshDatabase(): Promise<void> {
  await resetTestDatabase();
  await migrateToLatest(TEST_MIGRATION_URL);
}

// Runs one statement on a new connection and closes it.
export async function rows<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T[]> {
  const db = connect(url);
  try {
    return (await query.execute(db)).rows;
  } finally {
    await db.destroy();
  }
}

export async function one<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T> {
  const result = await rows(query, url);
  if (result.length !== 1 || result[0] === undefined) {
    throw new Error(`Expected exactly one row, got ${result.length}.`);
  }
  return result[0];
}

// Every audit entry, or those with that action, oldest first.
export async function auditRows(action?: string): Promise<Selectable<DB['audit_log']>[]> {
  const db = createDb<DB>(TEST_MIGRATION_URL);
  try {
    let query = db.selectFrom('audit_log').selectAll().orderBy('id');
    if (action !== undefined) query = query.where('action', '=', action);
    return await query.execute();
  } finally {
    await db.destroy();
  }
}
