import { type RawBuilder, sql } from 'kysely';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

describe('migration 0008_project_configuration', () => {
  let anna: string;
  let fleet: string;
  let org: string;
  const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);

  beforeAll(async () => {
    await freshDatabase();
    org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    anna = (
      await one(
        sql<{
          id: string;
        }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      )
    ).id;
    fleet = (
      await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, created_by) values (${org}, 'FLT', 'Fleet', ${anna}) returning id`,
      )
    ).id;
  });

  const status = (
    name: string,
    extra: { category?: string; color?: string; resolutions?: string[] } = {},
  ) =>
    rows(
      sql`insert into status (project_id, name, category, position, color, resolutions)
        values (${fleet}, ${name}, ${extra.category ?? 'todo'}, 0, ${extra.color ?? 'st-todo'}, ${extra.resolutions ?? []}::text[])
        returning id`,
    );

  it('starts every project at configuration version 1', async () => {
    expect(
      await one(sql<{ v: number }>`select config_version as v from project where id = ${fleet}`),
    ).toEqual({ v: 1 });
  });
  it('keeps active status names unique in any case, and lets a retired name come back', async () => {
    const [done] = await status('Done', { category: 'done', color: 'st-done' });
    await expect(status('done', { category: 'done', color: 'st-done' })).rejects.toThrow(
      /status_active_name/,
    );
    await rows(sql`update status set retired_at = now() where id = ${(done as { id: string }).id}`);
    await expect(status('DONE', { category: 'done', color: 'st-done' })).resolves.toHaveLength(1);
  });
  it.each([
    ['an empty name', '  ', {}, /status_name_length/],
    ['a 51-character name', 'x'.repeat(51), {}, /status_name_length/],
    ['a colour that is not a palette token', 'Blocked', { color: '#ff0000' }, /status_color/],
    ['resolutions on a to-do status', 'Parked', { resolutions: ['Later'] }, /status_resolutions/],
    [
      '21 resolutions',
      'Shut',
      {
        category: 'done',
        color: 'st-closed',
        resolutions: Array.from({ length: 21 }, (_, i) => `R${i}`),
      },
      /status_resolutions/,
    ],
  ])('refuses %s', async (_name, name, extra, error) => {
    await expect(status(name, extra)).rejects.toThrow(error);
  });
  it('keeps type names unique among active types, 1 to 50 characters, with a drawn icon', async () => {
    const type = (name: string, icon = 'task') =>
      rows(
        sql`insert into issue_type (project_id, name, icon, level, position) values (${fleet}, ${name}, ${icon}, 'standard', 0) returning id`,
      );
    await type('Task');
    await expect(type('TASK')).rejects.toThrow(/issue_type_active_name/);
    await expect(type('Story', 'rocket')).rejects.toThrow(/issue_type_icon/);
    await expect(type('')).rejects.toThrow(/issue_type_name_length/);
  });
  it('has dropped the case-sensitive unique names of 0003', async () => {
    const names = await rows(
      sql<{
        conname: string;
      }>`select conname from pg_constraint where conname in ('issue_type_project_id_name_key', 'status_project_id_name_key')`,
    );
    expect(names).toEqual([]);
  });
  it('refuses a transition from a status to itself', async () => {
    const [todo] = (await status('To do')) as { id: string }[];
    await expect(
      rows(
        sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${fleet}, ${todo?.id}, ${todo?.id}, 'To do')`,
      ),
    ).rejects.toThrow(/workflow_transition_not_to_itself/);
  });
  it('makes a custom field with its options, and refuses options on a field that has none', async () => {
    const field = (type: string, options: unknown[]) =>
      rows(
        sql`insert into custom_field (org_id, name, type, options, position, created_by)
          values (${org}, ${`F ${type} ${options.length}`}, ${type}, ${JSON.stringify(options)}::jsonb, 0, ${anna}) returning id`,
      );
    await expect(
      field('select', [
        {
          id: '019aa0c0-0000-7000-8000-000000000001',
          label: 'Northwind',
          color: 'st-review',
          retired: false,
        },
      ]),
    ).resolves.toHaveLength(1);
    await expect(field('text', [{ id: 'x' }])).rejects.toThrow(/custom_field_options/);
    // Every option is an object: one bad row would fail the contract on every read of the project.
    await expect(field('select', [1, 2, 'x'])).rejects.toThrow(/custom_field_options/);
    await expect(field('rating', [])).rejects.toThrow(/custom_field_type/);
  });
  it('keeps active field names unique in any case', async () => {
    const named = (name: string) =>
      rows(
        sql`insert into custom_field (org_id, name, type, position, created_by) values (${org}, ${name}, 'text', 0, ${anna}) returning id`,
      );
    await named('Customer');
    await expect(named('customer')).rejects.toThrow(/custom_field_active_name/);
  });
  it.each([
    ['project', 'key'],
    ['project', 'org_id'],
    ['project', 'created_by'],
    ['issue_type', 'project_id'],
    ['status', 'project_id'],
    ['workflow_transition', 'to_status_id'],
    ['workflow_transition', 'from_status_id'],
    ['custom_field', 'type'],
    ['custom_field', 'org_id'],
    ['custom_field_project', 'field_id'],
    ['custom_field_project', 'project_id'],
  ])('gives the application role no right to update %s.%s', async (table, column) => {
    const [row] = await asApp(
      sql<{
        can: boolean;
      }>`select has_column_privilege(current_user, ${`public.${table}`}, ${column}, 'UPDATE') as can`,
    );
    expect(row).toEqual({ can: false });
  });
  it.each([
    ['project', 'name'],
    ['project', 'visibility'],
    ['project', 'archived_at'],
    ['project', 'config_version'],
    ['project', 'next_issue_number'],
    // 0007's column (the trial import): the table-level revoke above dropped its named grant too, so this migration grants it again.
    ['project', 'importing_since'],
    ['issue_type', 'retired_at'],
    ['status', 'resolutions'],
    ['status', 'category'],
    ['workflow_transition', 'name'],
    ['custom_field', 'options'],
    ['custom_field', 'retired_at'],
    ['custom_field_project', 'enabled'],
    ['custom_field_project', 'type_ids'],
  ])('lets the application role update %s.%s', async (table, column) => {
    const [row] = await asApp(
      sql<{
        can: boolean;
      }>`select has_column_privilege(current_user, ${`public.${table}`}, ${column}, 'UPDATE') as can`,
    );
    expect(row).toEqual({ can: true });
  });
  it.each([
    ['id', false],
    ['version', false],
    ['created_at', false],
    ['retired_at', false],
    ['org_id', true],
    ['name', true],
    ['type', true],
    ['options', true],
    ['position', true],
    ['created_by', true],
  ])('lets the application role insert custom_field.%s: %s', async (column, can) => {
    // The id, the version and the times come from the database, as for api_token (0005).
    const [row] = await asApp(
      sql<{
        can: boolean;
      }>`select has_column_privilege(current_user, 'public.custom_field', ${column}, 'INSERT') as can`,
    );
    expect(row).toEqual({ can });
  });
  it.each(['custom_field', 'custom_field_project', 'project', 'status', 'issue_type'])(
    'gives the application role no right to delete from %s',
    async (table) => {
      const [row] = await asApp(
        sql<{
          can: boolean;
        }>`select has_table_privilege(current_user, ${`public.${table}`}, 'DELETE') as can`,
      );
      expect(row).toEqual({ can: false });
    },
  );
  it.each(['INSERT', 'DELETE'])(
    'still lets the application role %s transitions',
    async (privilege) => {
      // One privilege per question: has_table_privilege with a list answers true when any one is held.
      const [row] = await asApp(
        sql<{
          can: boolean;
        }>`select has_table_privilege(current_user, 'public.workflow_transition', ${privilege}) as can`,
      );
      expect(row).toEqual({ can: true });
    },
  );
  it('indexes the configuration changes of a project', async () => {
    const [index] = await rows(
      sql<{
        indexdef: string;
      }>`select indexdef from pg_indexes where indexname = 'audit_log_project'`,
    );
    expect(index?.indexdef).toBe(
      "CREATE INDEX audit_log_project ON public.audit_log USING btree (target_id, id DESC) WHERE (target_type = 'project'::text)",
    );
  });
});
