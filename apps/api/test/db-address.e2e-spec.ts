import { type Kysely, sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import {
  freshDatabase,
  loopbackAddress,
  one,
  resetTestDatabase,
  rows,
  TEST_APP_URL,
  TEST_MIGRATION_URL,
} from './support/db.js';
import { startApp } from './support/env.js';

// A `localhost` URL dials [::1]:54320 first, where nothing listens; a dial that the kernel happens to send from port 54320 connects to itself and hangs until the pool's connect timeout.
describe('the test database address', () => {
  it('never names localhost', () => {
    expect(new URL(TEST_APP_URL).hostname).not.toBe('localhost');
    expect(new URL(TEST_MIGRATION_URL).hostname).not.toBe('localhost');
  });

  it('refuses a localhost URL', () => {
    expect(() =>
      loopbackAddress('postgres://wilco_app:wilco_app@localhost:54320/wilco_test'),
    ).toThrow('Use 127.0.0.1, not localhost');
  });
});

describe('resetTestDatabase', () => {
  afterAll(freshDatabase);

  // A run cut off between the drop and the create used to leave no schema `public`, and every later run failed until someone recreated it by hand.
  it('recovers a database that lost its schema public', async () => {
    await rows(sql`drop schema if exists public cascade`);
    await resetTestDatabase();
    const schema = await one(
      sql<{
        usable: boolean;
      }>`select has_schema_privilege('wilco_app', 'public', 'usage') as usable`,
    );
    expect(schema.usable).toBe(true);
  });
});

describe("the API's database pool", () => {
  it('ends a statement past DATABASE_STATEMENT_TIMEOUT_SECONDS and opens at most DATABASE_POOL_SIZE connections', async () => {
    const app = await startApp({
      DATABASE_STATEMENT_TIMEOUT_SECONDS: '1',
      DATABASE_POOL_SIZE: '2',
    });
    try {
      const db = app.get<Kysely<DB>>(KYSELY);
      await expect(sql`select pg_sleep(3)`.execute(db)).rejects.toMatchObject({ code: '57014' });
      const settings = await sql<{
        timeout: string;
      }>`select current_setting('statement_timeout') as timeout`.execute(db);
      expect(settings.rows[0]?.timeout).toBe('1s');
      // Three at once on two connections: the third waits for one.
      const started = Date.now();
      await Promise.all([1, 2, 3].map(() => sql`select pg_sleep(0.4)`.execute(db)));
      expect(Date.now() - started).toBeGreaterThanOrEqual(750);
    } finally {
      await app.close();
    }
  });
});
