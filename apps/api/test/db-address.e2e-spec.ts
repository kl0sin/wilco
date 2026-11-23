import { sql } from 'kysely';
import {
  freshDatabase,
  loopbackAddress,
  one,
  resetTestDatabase,
  rows,
  TEST_APP_URL,
  TEST_MIGRATION_URL,
} from './support/db.js';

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
