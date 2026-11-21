import { sql, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import { expect, vi } from 'vitest';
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

// One pool per address for the helpers below, closed after each file by setup.ts. A pool per statement caused rare connect timeouts.
const pools = new Map<string, Kysely<DB>>();

function pooled(url: string): Kysely<DB> {
  let db = pools.get(url);
  if (db === undefined) {
    db = createDb<DB>(url);
    pools.set(url, db);
  }
  return db;
}

export async function closeTestPools(): Promise<void> {
  const open = [...pools.values()];
  pools.clear();
  await Promise.all(open.map((db) => db.destroy()));
}

export async function rows<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T[]> {
  return (await query.execute(pooled(url))).rows;
}

export async function one<T>(query: RawBuilder<T>, url = TEST_MIGRATION_URL): Promise<T> {
  const result = await rows(query, url);
  if (result.length !== 1 || result[0] === undefined) {
    throw new Error(`Expected exactly one row, got ${result.length}.`);
  }
  return result[0];
}

// Resolves once exactly `waiters` backends of the test database wait on a lock: a request started under a held lock has reached it, so the test releases at a known point instead of after a sleep.
export async function untilWaiting(waiters: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const waiting = await one(
        sql<{
          n: number;
        }>`select count(distinct pid)::int as n from pg_locks where not granted and pid in (select pid from pg_stat_activity where datname = current_database())`,
      );
      expect(waiting.n).toBe(waiters);
    },
    { timeout: 5000, interval: 20 },
  );
}

// A session of this database waiting for a lock while it holds one on `issue`: only a command's transaction does both (it locks the issue row, then stillActive waits on a token or a binding). Sessions of other databases on the same server, and the fire-and-forget `touch`, never match.
export const WRITE_WAITING = sql<{ one: number }>`
  select 1 as one from pg_locks waiting
  where not waiting.granted
    and exists (
      select 1 from pg_locks held
      where held.pid = waiting.pid
        and held.database = (select oid from pg_database where datname = current_database())
        and held.relation = 'issue'::regclass
    )`;

// Every audit entry, or those with that action, oldest first.
export async function auditRows(action?: string): Promise<Selectable<DB['audit_log']>[]> {
  let query = pooled(TEST_MIGRATION_URL).selectFrom('audit_log').selectAll().orderBy('id');
  if (action !== undefined) query = query.where('action', '=', action);
  return await query.execute();
}

// Every history row, or those of one issue, oldest first.
export async function eventRows(issueId?: string): Promise<Selectable<DB['issue_event']>[]> {
  let query = pooled(TEST_MIGRATION_URL).selectFrom('issue_event').selectAll().orderBy('id');
  if (issueId !== undefined) query = query.where('issue_id', '=', issueId);
  return await query.execute();
}

// A settings command in flight, played by hand: it holds the project row of `key` FOR UPDATE, does `during` once the request waits, then commits, and answers what the request answered.
export async function holdingProject<T>(
  during: (trx: Kysely<unknown>) => Promise<unknown>,
  request: () => PromiseLike<T>,
  key = 'FLT',
): Promise<T> {
  const db = connect(TEST_MIGRATION_URL);
  const trx = await db.startTransaction().execute();
  try {
    await sql`select id from project where key = ${key} for update`.execute(trx);
    // supertest sends only once something calls then(): Promise.resolve does, now.
    const answer = Promise.resolve(request());
    await untilWaiting(1);
    await during(trx);
    await trx.commit().execute();
    return await answer;
  } finally {
    await db.destroy();
  }
}
