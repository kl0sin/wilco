import { sql, type RawBuilder } from 'kysely';
import { migrationNames } from '../src/db/migrate.js';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);
const bind = (principalType: string, scopeType: string, role: string) => sql`
  insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
  select o.id, ${principalType}::text, u.id, ${scopeType}::text, o.id, ${role}::text from organisation o, "user" u where u.email = 'anna@example.com'`;
const entry = (outcome: string) =>
  sql`insert into audit_log (org_id, actor_kind, via, action, outcome) select id, 'system', 'web', 'sign_in', ${outcome}::text from organisation`;

describe('0002_auth', () => {
  beforeAll(freshDatabase);
  it('runs after the baseline and seeds the one organisation', async () => {
    expect(migrationNames().slice(0, 2)).toEqual(['0001_baseline', '0002_auth']);
    expect(await rows(sql`select name from organisation`)).toEqual([{ name: 'wilco' }]);
  });
  it('lets the application role create a person with a uuidv7 id, and never delete one', async () => {
    const user = await one(
      sql<{
        id: string;
        kind: string;
        disabled_at: Date | null;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id, kind, disabled_at`,
      TEST_APP_URL,
    );
    expect(user.id[14]).toBe('7');
    expect(user).toMatchObject({ kind: 'internal', disabled_at: null });
    await expect(asApp(sql`delete from "user"`)).rejects.toMatchObject({ code: '42501' });
  });
  it('keeps people and bindings within their rules', async () => {
    await asApp(bind('user', 'organisation', 'Member'));
    await expect(asApp(bind('user', 'organisation', 'Member'))).rejects.toMatchObject({
      code: '23505',
    });
    const invalid = [
      bind('group', 'organisation', 'Member'),
      bind('user', 'team', 'Member'),
      bind('user', 'organisation', 'Boss'),
      sql`insert into "user" (name, email, kind) values ('Tom R.', 'tom@example.com', 'robot')`,
    ];
    for (const statement of invalid)
      await expect(asApp(statement)).rejects.toMatchObject({ code: '23514' });
  });
});

describe('audit_log is append-only', () => {
  const changes = [
    ['update', sql`update audit_log set action = 'edited'`],
    ['delete', sql`delete from audit_log`],
    ['truncate', sql`truncate audit_log`],
  ] as const;
  beforeAll(async () => {
    await freshDatabase();
    await asApp(entry('success'));
  });
  it.each(changes)('the application role has no right to %s', async (_label, statement) => {
    await expect(asApp(statement)).rejects.toMatchObject({ code: '42501' });
  });
  it.each(changes)('the trigger stops the owner of the table on %s', async (_label, statement) => {
    await expect(rows(statement)).rejects.toThrow('audit_log is append-only');
  });
  it('still holds the entry, numbered by the database, and takes no outcome outside the spec', async () => {
    expect(await rows(sql`select id::int, action, details from audit_log`)).toEqual([
      { id: 1, action: 'sign_in', details: {} },
    ]);
    await expect(asApp(entry('maybe'))).rejects.toMatchObject({ code: '23514' });
  });
});
