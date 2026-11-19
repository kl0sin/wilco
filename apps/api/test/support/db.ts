import { sql, type Kysely } from 'kysely';
import { createDb } from '../../src/db/create-db.js';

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
