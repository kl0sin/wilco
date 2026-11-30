import { sql } from 'kysely';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, one, resetTestDatabase, rows } from './support/db.js';

// What the database itself guarantees about saved views (migration 0022), whatever the code does: the four pages, a name of one to sixty characters, one live name per project whatever its case, a removed view freeing its name, and the list's index.
describe('migration 0022_project_views', () => {
  let project = '';
  let anna = '';
  const insert = (name: string, page = 'board', url = TEST_MIGRATION_URL) =>
    one(
      sql<{
        id: string;
      }>`insert into project_view (project_id, page, name, query, position, created_by, updated_by)
        values (${project}::uuid, ${page}, ${name}, 'type=Bug', 0, ${anna}::uuid, ${anna}::uuid) returning id`,
      url,
    );

  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    const org = await one(
      sql<{ id: string }>`insert into organisation (name) values ('Fleet') returning id`,
    );
    anna = (
      await one(
        sql<{
          id: string;
        }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      )
    ).id;
    project = (
      await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, created_by) values (${org.id}::uuid, 'DSP', 'Dispatch', ${anna}::uuid) returning id`,
      )
    ).id;
  });

  it('has the columns of the design, a version from 1 and no removal', async () => {
    const columns = await rows(
      sql<{
        column_name: string;
      }>`select column_name from information_schema.columns where table_name = 'project_view' order by column_name`,
    );
    expect(columns.map((c) => c.column_name)).toEqual([
      'created_at',
      'created_by',
      'id',
      'name',
      'page',
      'position',
      'project_id',
      'query',
      'removed_at',
      'updated_at',
      'updated_by',
      'version',
    ]);
    const { id } = await insert('Customer bugs');
    const row = await one(
      sql<{
        version: number;
        removed_at: Date | null;
      }>`select version, removed_at from project_view where id = ${id}::uuid`,
    );
    expect(row).toEqual({ version: 1, removed_at: null });
  });

  it('takes only the four pages and a name of one to sixty characters', async () => {
    await expect(insert('Roadmap', 'roadmap')).rejects.toThrow(/check/);
    await expect(insert('')).rejects.toThrow(/check/);
    await expect(insert('x'.repeat(61))).rejects.toThrow(/check/);
    await expect(insert('x'.repeat(60), 'ideas')).resolves.toBeTruthy();
  });

  it('keeps one live name per project whatever its case; a removed view frees it', async () => {
    const { id } = await insert('Tablet work');
    await expect(insert('TABLET WORK', 'issues')).rejects.toThrow(/project_view_name/);
    await one(sql`update project_view set removed_at = now() where id = ${id}::uuid returning id`);
    await expect(insert('tablet work')).resolves.toBeTruthy();
  });

  it('lists live views by position through its index', async () => {
    const index = await rows(
      sql<{
        indexdef: string;
      }>`select indexdef from pg_indexes where indexname = 'project_view_list'`,
    );
    expect(index[0]?.indexdef).toMatch(/\(project_id, "position"\) WHERE \(removed_at IS NULL\)/);
  });

  it('lets the application role remove a view only by stamping it, never by a delete', async () => {
    const { id } = await insert('Night shift', 'board', TEST_APP_URL);
    await expect(
      one(sql`delete from project_view where id = ${id}::uuid returning id`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
    await expect(
      one(
        sql`update project_view set project_id = project_id where id = ${id}::uuid returning id`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
