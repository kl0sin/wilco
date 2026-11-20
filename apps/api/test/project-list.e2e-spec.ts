import { type ProjectListItem, projectListSchema } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// History is append-only and stamped by the database, so rows from the past are written as imports, the one kind that keeps its own `occurred_at`.
const midnight = sql`(date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')`;
const ZEROS = Array.from({ length: 14 }, () => 0);

describe('the project list', () => {
  let f: Fleet;
  let jan: Person;
  let tom: Person;
  const list = async (who: Person): Promise<ProjectListItem[]> =>
    projectListSchema.parse((await client(f.app, who).get('/projects').expect(200)).body);
  const item = async (who: Person, key: string): Promise<ProjectListItem> => {
    const found = (await list(who)).find((project) => project.key === key);
    if (!found) throw new Error(`${key} is not in the list.`);
    return found;
  };
  const time = async (at: RawBuilder<unknown>) =>
    (await one(sql<{ at: Date }>`select ${at} as at`)).at.toISOString();

  // `count` issues in the project with that status, numbered after the last one.
  const issues = (key: string, count: number, status: string, assignee: string | null) =>
    rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, assignee_id, rank, resolved_at)
      select p.id, n.last + g, t.id, s.id, 'Seeded', ${f.anna.userId}, ${assignee}, 'z' || lpad((n.last + g)::text, 8, '0'),
        case when s.category = 'done' then now() end
      from project p
      join issue_type t on t.project_id = p.id and t.position = 0
      join status s on s.project_id = p.id and s.name = ${status}
      cross join lateral (select coalesce(max(number), 0) as last from issue where project_id = p.id) n
      cross join generate_series(1, ${count}::int) g
      where p.key = ${key}`);
  // `count` history rows on the project's first issue, at that time, by that person or by an automation.
  const events = (key: string, actor: string | null, at: RawBuilder<unknown>, count = 1) =>
    rows(sql`
      insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, source, external_id)
      select i.id, i.project_id, ${at}, ${actor}, ${actor ? 'user' : 'automation'}, 'import', uuidv7(), 'field_changed', 'test', uuidv7()::text
      from issue i join project p on p.id = i.project_id, generate_series(1, ${count}::int)
      where p.key = ${key} and i.number = 1`);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    for (const [key, name] of [
      ['DSK', 'Desk'],
      ['BKL', 'Backlog'],
      ['OPS', 'Operations'],
      ['LAB', 'Lab'],
    ])
      await client(f.app, f.anna).post('/projects', { key, name, template: 'simple' }).expect(201);
    for (const key of ['FLT', 'OPS', 'LAB']) await issues(key, 1, 'To do', null);
  });
  afterAll(() => f.app.close());

  it('shows nothing to do and no history for a project without issues', async () => {
    expect(await item(f.piotr, 'DSK')).toMatchObject({
      key: 'DSK',
      name: 'Desk',
      description: null,
      assignedToMe: 0,
      activity: ZEROS,
      lastChangeAt: null,
      recentActors: [],
    });
  });
  it("counts the caller's own open issues, and stops at 100", async () => {
    await issues('FLT', 150, 'To do', f.piotr.userId);
    await issues('FLT', 4, 'Done', f.piotr.userId);
    await issues('FLT', 2, 'Closed', f.piotr.userId);
    await issues('FLT', 3, 'In progress', f.anna.userId);
    await issues('FLT', 1, 'In progress', f.piotr.userId);
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where id = (select i.id from issue i join project p on p.id = i.project_id where p.key = 'FLT' order by i.number desc limit 1)`,
    ); // the open one just above; nothing in the product deletes an issue yet
    await issues('OPS', 2, 'In progress', f.piotr.userId);
    await issues('OPS', 1, 'Done', f.piotr.userId);
    expect([
      (await item(f.piotr, 'FLT')).assignedToMe,
      (await item(f.anna, 'FLT')).assignedToMe,
      (await item(f.piotr, 'OPS')).assignedToMe,
      (await item(f.anna, 'OPS')).assignedToMe,
    ]).toEqual([100, 3, 2, 0]);
  });
  it('counts history per UTC day for fourteen days, today last', async () => {
    await events('OPS', f.anna.userId, midnight, 2);
    await events('OPS', f.anna.userId, sql`${midnight} - interval '1 microsecond'`);
    await events('OPS', f.anna.userId, sql`${midnight} - interval '13 days'`);
    await events('OPS', f.anna.userId, sql`${midnight} - interval '13 days 1 microsecond'`);
    const ops = await item(f.piotr, 'OPS');
    expect(ops.activity).toEqual([1, ...ZEROS.slice(0, 11), 1, 2]);
    expect(ops.lastChangeAt).toBe(await time(midnight));
  });
  it('leaves older history out of the days and the people, not out of the last change', async () => {
    const old = sql`now() - interval '40 days'`;
    await events('LAB', f.anna.userId, old);
    expect(await item(f.piotr, 'LAB')).toMatchObject({
      activity: ZEROS,
      lastChangeAt: await time(
        sql`(select max(e.occurred_at) from issue_event e join project p on p.id = e.project_id where p.key = 'LAB')`,
      ),
      recentActors: [],
    });
  });
  it('names at most three people who wrote history in the last 30 days, most recent first', async () => {
    await events('FLT', tom.userId, sql`now() - interval '20 days'`, 3); // a fourth person, the least recent
    await events('FLT', f.anna.userId, sql`now() - interval '10 days'`, 2);
    await events('FLT', f.anna.userId, sql`now() - interval '3 days'`, 5);
    await events('FLT', jan.userId, sql`now() - interval '1 day'`, 2);
    await events('FLT', f.piotr.userId, sql`now() - interval '2 hours'`, 10);
    await events('FLT', null, sql`now()`); // an automation has no person to show
    const people = [
      { id: f.piotr.userId, name: 'Piotr', image: null },
      { id: jan.userId, name: 'Jan S.', image: null },
      { id: f.anna.userId, name: 'Anna K.', image: null },
    ];
    const fleet = await item(f.piotr, 'FLT');
    expect(fleet.recentActors).toEqual(people);
    expect(fleet.lastChangeAt).toBe(
      await time(sql`(select max(occurred_at) from issue_event where actor_id is null)`),
    );
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect((await item(f.anna, 'FLT')).recentActors).toEqual(people); // history is history
  });
  it('puts the most recent change first, then the name', async () => {
    expect((await list(f.anna)).map((project) => project.key)).toEqual([
      'FLT',
      'OPS',
      'LAB',
      'BKL',
      'DSK',
    ]);
  });
  it('leaves out what a Member cannot see', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'LAB'`); // nothing in the product does this before milestone 6
    expect([
      (await list(f.piotr)).map((project) => project.key),
      (await list(f.anna)).map((project) => project.key),
    ]).toEqual([
      ['FLT', 'OPS', 'BKL', 'DSK'],
      ['FLT', 'OPS', 'LAB', 'BKL', 'DSK'],
    ]);
  });
  it('answers somebody without a role as before', async () => {
    await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
    await client(f.app, tom).get('/projects').expect(403, {
      statusCode: 403,
      code: 'no_organisation_role',
      message: 'You have no role in this organisation.',
    });
  });
});
