import { sql, type RawBuilder } from 'kysely';
import { migrationNames } from '../src/db/migrate.js';
import { TEST_APP_URL, eventRows, freshDatabase, one, rows } from './support/db.js';

const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);
type Seed = { anna: string; project: string; type: string; status: string; issue: string };

// Rows made as the migration role, the way a later service will make them as the application role.
async function seed(): Promise<Seed> {
  const id = async (query: RawBuilder<{ id: string }>) => (await one(query)).id;
  const anna = await id(
    sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
  );
  const project = await id(
    sql`insert into project (org_id, key, name, created_by) select o.id, 'FLT', 'Fleet', ${anna} from organisation o returning id`,
  );
  const type = await id(
    sql`insert into issue_type (project_id, name, icon, level, position) values (${project}, 'Task', 'task', 'standard', 0) returning id`,
  );
  const status = await id(
    sql`insert into status (project_id, name, category, position, color) values (${project}, 'To do', 'todo', 0, 'st-todo') returning id`,
  );
  const issue = await id(
    sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${project}, 1, ${type}, ${status}, 'First', ${anna}, 'a0') returning id`,
  );
  return { anna, project, type, status, issue };
}
const event = (s: Seed, kind = 'created', via = 'web') => sql`
  insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind)
  values (${s.issue}, ${s.project}, ${s.anna}, 'user', ${via}, uuidv7(), ${kind})`;

describe('0003_projects_and_issues', () => {
  let s: Seed;
  beforeAll(async () => {
    await freshDatabase();
    s = await seed();
  });
  it('runs third and gives every row its defaults', async () => {
    expect(migrationNames().slice(0, 3)).toEqual([
      '0001_baseline',
      '0002_auth',
      '0003_projects_and_issues',
    ]);
    expect(await one(sql`select visibility, next_issue_number, archived_at from project`)).toEqual({
      visibility: 'organisation',
      next_issue_number: 1,
      archived_at: null,
    });
    expect(
      await one(
        sql`select description, priority, labels, size, custom_values, version, created_via, resolution, resolved_at, deleted_at from issue`,
      ),
    ).toEqual({
      description: '',
      priority: 'medium',
      labels: [],
      size: null,
      custom_values: {},
      version: 1,
      created_via: 'web',
      resolution: null,
      resolved_at: null,
      deleted_at: null,
    });
    expect([s.issue[14], s.project[14]]).toEqual(['7', '7']);
  });
  it('lets the application role write working rows, and never delete what history points at', async () => {
    await asApp(
      sql`update issue set title = 'First, edited', version = version + 1 where id = ${s.issue}`,
    );
    await asApp(
      sql`update project set next_issue_number = next_issue_number + 1 where id = ${s.project}`,
    );
    for (const table of ['issue', 'project', 'issue_type', 'status']) {
      await expect(asApp(sql`delete from ${sql.table(table)}`), table).rejects.toMatchObject({
        code: '42501',
      });
    }
  });
  // Each statement is built when its test runs, because the seed does not exist before.
  it.each<[what: string, statement: () => RawBuilder<unknown>, code: string]>([
    [
      'a key in lower case',
      () =>
        sql`insert into project (org_id, key, name, created_by) select id, 'flt', 'Fleet', ${s.anna} from organisation`,
      '23514',
    ],
    [
      'a key of one character',
      () =>
        sql`insert into project (org_id, key, name, created_by) select id, 'F', 'Fleet', ${s.anna} from organisation`,
      '23514',
    ],
    [
      'a key that starts with a digit',
      () =>
        sql`insert into project (org_id, key, name, created_by) select id, '1FL', 'Fleet', ${s.anna} from organisation`,
      '23514',
    ],
    [
      'a key that is taken',
      () =>
        sql`insert into project (org_id, key, name, created_by) select id, 'FLT', 'Other', ${s.anna} from organisation`,
      '23505',
    ],
    [
      'a number that is taken',
      () =>
        sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, 1, ${s.type}, ${s.status}, 'Second', ${s.anna}, 'a1')`,
      '23505',
    ],
    [
      'a rank that is taken',
      () =>
        sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, 2, ${s.type}, ${s.status}, 'Second', ${s.anna}, 'a0')`,
      '23505',
    ],
    ['an empty title', () => sql`update issue set title = '  ' where id = ${s.issue}`, '23514'],
    [
      'a priority outside the five',
      () => sql`update issue set priority = 'urgent' where id = ${s.issue}`,
      '23514',
    ],
    [
      'a size outside the five',
      () => sql`update issue set size = 'XXL' where id = ${s.issue}`,
      '23514',
    ],
    [
      'a resolution on an open issue',
      () => sql`update issue set resolution = 'Duplicate' where id = ${s.issue}`,
      '23514',
    ],
    [
      'a status category outside the three',
      () =>
        sql`insert into status (project_id, name, category, position, color) values (${s.project}, 'Waiting', 'blocked', 9, 'st-todo')`,
      '23514',
    ],
    [
      'a second transition for the same pair',
      () =>
        sql`insert into workflow_transition (project_id, to_status_id, name) values (${s.project}, ${s.status}, 'To do'), (${s.project}, ${s.status}, 'Again')`,
      '23505',
    ],
    ['a history kind outside the spec', () => event(s, 'edited'), '23514'],
    ['a channel outside the spec', () => event(s, 'created', 'fax'), '23514'],
  ])('refuses %s', async (_what, statement, code) => {
    await expect(asApp(statement())).rejects.toMatchObject({ code });
  });
  it('refuses an issue whose type or status belongs to another project', async () => {
    const other = (
      await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, created_by) select id, 'OPS', 'Operations', ${s.anna} from organisation returning id`,
      )
    ).id;
    await expect(
      asApp(
        sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${other}, 1, ${s.type}, ${s.status}, 'Stray', ${s.anna}, 'a0')`,
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
  it('orders ranks byte by byte', async () => {
    for (const [number, rank] of [
      [2, 'Zz'],
      [3, 'a1'],
      [4, 'b00'],
    ] as const) {
      await asApp(
        sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, ${number}, ${s.type}, ${s.status}, 'Ranked', ${s.anna}, ${rank})`,
      );
    }
    expect(
      (await rows(sql<{ rank: string }>`select rank from issue order by rank`)).map(
        (row) => row.rank,
      ),
    ).toEqual(['Zz', 'a0', 'a1', 'b00']);
  });
});

describe('issue_event is append-only', () => {
  const changes = [
    ['update', sql`update issue_event set kind = 'deleted'`],
    ['delete', sql`delete from issue_event`],
    ['truncate', sql`truncate issue_event`],
  ] as const;
  beforeAll(async () => {
    await freshDatabase();
    await asApp(event(await seed()));
  });
  it.each(changes)('the application role has no right to %s', async (_label, statement) => {
    await expect(asApp(statement)).rejects.toMatchObject({ code: '42501' });
  });
  it.each(changes)('the trigger stops the owner of the table on %s', async (_label, statement) => {
    await expect(rows(statement)).rejects.toThrow('issue_event is append-only');
  });
  it('still holds the row, numbered by the database, with the same time twice', async () => {
    const [row, ...more] = await eventRows();
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      id: '1',
      kind: 'created',
      actor_kind: 'user',
      via: 'web',
      visibility: 'internal',
      meta: {},
      field_key: null,
      old_value: null,
      new_value: null,
    });
    expect(row?.occurred_at).toEqual(row?.recorded_at);
  });
});

describe('history keeps the id and the time the database gives it', () => {
  let s: Seed;
  beforeAll(async () => {
    await freshDatabase();
    s = await seed();
  });
  it.each<[table: string, column: string, statement: () => RawBuilder<unknown>]>([
    [
      'issue_event',
      'id',
      () =>
        sql`insert into issue_event (id, issue_id, project_id, actor_kind, via, request_id, kind) overriding system value values (999, ${s.issue}, ${s.project}, 'user', 'web', uuidv7(), 'created')`,
    ],
    [
      'issue_event',
      'recorded_at',
      () =>
        sql`insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, recorded_at) values (${s.issue}, ${s.project}, 'user', 'web', uuidv7(), 'created', '2000-01-01T12:00:00Z')`,
    ],
    [
      'audit_log',
      'id',
      () =>
        sql`insert into audit_log (id, org_id, actor_kind, via, action, outcome) overriding system value select 999, id, 'system', 'web', 'sign_in', 'success' from organisation`,
    ],
    [
      'audit_log',
      'occurred_at',
      () =>
        sql`insert into audit_log (org_id, actor_kind, via, action, outcome, occurred_at) select id, 'system', 'web', 'sign_in', 'success', '2000-01-01T12:00:00Z' from organisation`,
    ],
  ])(
    'lets the application role choose neither the id nor the time of %s (%s)',
    async (_table, _column, statement) => {
      await expect(asApp(statement())).rejects.toMatchObject({ code: '42501' });
    },
  );
  const imported = (
    s: Seed,
    {
      project = s.project,
      via = 'import',
      source = 'jira' as string | null,
      externalId = 'X-9' as string | null,
      occurredAt = '2000-01-01T12:00:00Z',
    } = {},
  ) => sql`
    insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, occurred_at, source, external_id)
    values (${s.issue}, ${project}, 'user', ${via}, uuidv7(), 'created', ${occurredAt}, ${source}, ${externalId})`;
  it.each<[what: string, statement: () => RawBuilder<unknown>, code: string]>([
    [
      'a source on a row that is not an import',
      () => imported(s, { via: 'web', externalId: 'X-2' }),
      '23514',
    ],
    ['a source without an external id', () => imported(s, { externalId: null }), '23514'],
    [
      'an imported time later than the row was written',
      () => imported(s, { externalId: 'X-4', occurredAt: '2999-01-01T12:00:00Z' }),
      '23514',
    ],
  ])('refuses %s', async (_what, statement, code) => {
    await expect(asApp(statement())).rejects.toMatchObject({ code });
  });
  it('refuses a history row whose project is not the project of its issue', async () => {
    const other = (
      await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, created_by) select id, 'OPS', 'Operations', ${s.anna} from organisation returning id`,
      )
    ).id;
    await expect(
      asApp(imported(s, { project: other, via: 'web', source: null, externalId: null })),
    ).rejects.toMatchObject({ code: '23503' });
  });
  it('pins the search path of the history triggers', async () => {
    expect(
      await rows(
        sql`select proname, proconfig from pg_proc where proname in ('reject_history_change', 'stamp_issue_event') order by proname`,
      ),
    ).toEqual([
      { proname: 'reject_history_change', proconfig: ['search_path=pg_catalog'] },
      { proname: 'stamp_issue_event', proconfig: ['search_path=pg_catalog'] },
    ]);
  });
  it('keeps the time an import brings, and stamps every other row', async () => {
    const write = (source: string | null) =>
      one(
        sql<{ id: string }>`
      insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, occurred_at, source, external_id)
      values (${s.issue}, ${s.project}, 'user', ${source === null ? 'web' : 'import'}, uuidv7(), 'created', '2000-01-01T12:00:00Z', ${source}, ${source === null ? null : 'X-1'})
      returning id`,
        TEST_APP_URL,
      );
    const [stamped, imported] = [await write(null), await write('jira')];
    const events = await eventRows(s.issue);
    const row = (id: string) => events.find((event) => event.id === id);
    expect(row(stamped.id)?.occurred_at).toEqual(row(stamped.id)?.recorded_at);
    expect(Date.now() - (row(stamped.id)?.occurred_at.getTime() ?? 0)).toBeLessThan(60_000);
    expect([
      row(imported.id)?.occurred_at.toISOString(),
      Date.now() - (row(imported.id)?.recorded_at.getTime() ?? 0) < 60_000,
    ]).toEqual(['2000-01-01T12:00:00.000Z', true]);
  });
});
