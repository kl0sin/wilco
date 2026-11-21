import { sql } from 'kysely';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

describe('migration 0006_project_access', () => {
  let anna: { id: string };
  let fleet: { id: string };
  const bind = (scope: 'organisation' | 'project', scopeId: string, role: string, url?: string) =>
    rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
        select o.id, 'user', ${anna.id}::uuid, ${scope}, ${scopeId}::uuid, ${role} from organisation o returning id`,
      url,
    );

  beforeAll(async () => {
    await freshDatabase();
    anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    fleet = await one(
      sql<{ id: string }>`insert into project (org_id, key, name, created_by)
        select o.id, 'FLT', 'Fleet', ${anna.id}::uuid from organisation o returning id`,
    );
  });

  it.each(['Admin', 'Member', 'Viewer'])(
    'takes the project role %s, as the application role too',
    async (role) => {
      const [binding] = await bind('project', fleet.id, role, TEST_APP_URL);
      expect(binding).toBeDefined();
      await rows(sql`delete from role_binding where scope_type = 'project'`);
    },
  );
  it.each([
    ['an organisation role in a project', 'Owner'],
    ['an unknown role', 'Auditor'],
    ['a role in another case', 'viewer'],
  ])('refuses %s', async (_name, role) => {
    await expect(bind('project', fleet.id, role)).rejects.toThrow(
      /violates check constraint "role_binding_project_role"/,
    );
  });
  it('still refuses a project role for the organisation', async () => {
    const { id: org } = await one(sql<{ id: string }>`select id from organisation`);
    await expect(bind('organisation', org, 'Viewer')).rejects.toThrow(/violates check constraint/);
  });
  it('keeps one binding per person and project', async () => {
    await bind('project', fleet.id, 'Member');
    await expect(bind('project', fleet.id, 'Admin')).rejects.toThrow(/duplicate key/);
  });
  it('lets the application role change a binding role and nothing else of it', async () => {
    const [binding] = await rows(sql<{ id: string }>`select id from role_binding limit 1`);
    if (!binding) throw new Error('No binding to change.');
    await rows(sql`update role_binding set role = role where id = ${binding.id}`, TEST_APP_URL);
    for (const column of ['principal_id', 'scope_type', 'scope_id', 'org_id', 'principal_type'])
      await expect(
        rows(
          sql`update role_binding set ${sql.ref(column)} = ${sql.ref(column)} where id = ${binding.id}`,
          TEST_APP_URL,
        ),
      ).rejects.toThrow(/permission denied/);
  });
  it('has the two indexes the members and the issue list read through', async () => {
    const indexes = await rows(
      sql<{
        indexdef: string;
      }>`select indexdef from pg_indexes where indexname in ('role_binding_by_project', 'issue_project_list') order by indexname`,
    );
    expect(indexes.map((index) => index.indexdef)).toEqual([
      'CREATE INDEX issue_project_list ON public.issue USING btree (project_id, ((resolved_at IS NOT NULL)), rank) WHERE (deleted_at IS NULL)',
      "CREATE INDEX role_binding_by_project ON public.role_binding USING btree (scope_id) WHERE (scope_type = 'project'::text)",
    ]);
  });
});
