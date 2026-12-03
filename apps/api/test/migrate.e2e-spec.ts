import { sql } from 'kysely';
import { migrateToLatest, migrationNames } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, resetTestDatabase } from './support/db.js';

describe('migrations', () => {
  beforeEach(resetTestDatabase);

  it('applies every shipped migration to an empty database', async () => {
    const { applied } = await migrateToLatest(TEST_MIGRATION_URL);
    expect(applied).toEqual(migrationNames());
    expect(applied[0]).toBe('0001_baseline');
  });

  it("ends with the token's last client (0028)", () => {
    expect(migrationNames().at(-1)).toBe('0028_token_last_client');
  });

  it('applies nothing the second time', async () => {
    await migrateToLatest(TEST_MIGRATION_URL);
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([]);
  });

  it('survives two runs at once', async () => {
    const [a, b] = await Promise.all([
      migrateToLatest(TEST_MIGRATION_URL),
      migrateToLatest(TEST_MIGRATION_URL),
    ]);
    expect([...a.applied, ...b.applied].sort()).toEqual(migrationNames());
  });
});

describe('application role', () => {
  beforeEach(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reads and writes working tables', async () => {
    const db = connect(TEST_APP_URL);
    await sql`insert into organisation (name) values ('Fleet')`.execute(db);
    const { rows } = await sql<{
      name: string;
    }>`select name from organisation where name = 'Fleet'`.execute(db);
    expect(rows).toEqual([{ name: 'Fleet' }]);
    await db.destroy();
  });

  it('reads which migrations are applied', async () => {
    const db = connect(TEST_APP_URL);
    const { rows } = await sql<{
      name: string;
    }>`select name from kysely_migration order by name`.execute(db);
    expect(rows.map((row) => row.name)).toEqual(migrationNames());
    await db.destroy();
  });

  it.each([
    ['create a table', sql`create table sneaky (id int)`],
    ['drop a table', sql`drop table organisation`],
    ['alter a table', sql`alter table organisation add column extra text`],
    ['truncate a table', sql`truncate organisation`],
    ['create a temporary table', sql`create temp table sneaky (id int)`],
    ['rewrite migration history', sql`delete from kysely_migration`],
  ])('cannot %s', async (_label, statement) => {
    const db = connect(TEST_APP_URL);
    await expect(statement.execute(db)).rejects.toMatchObject({ code: '42501' });
    await db.destroy();
  });
});
