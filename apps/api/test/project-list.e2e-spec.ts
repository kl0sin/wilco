import { type ProjectListItem, projectListSchema } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// History is append-only and stamped by the database, so rows from the past are written as imports, the one kind that keeps its own `occurred_at`.
const ZEROS = Array.from({ length: 14 }, () => 0);
const DAY = 86_400_000;
// The database's UTC day as `YYYY-MM-DD`, and an instant counted from that day's UTC midnight in plain timestamps, which no session time zone shifts.
const utcDay = async () =>
  (await one(sql<{ day: string }>`select (now() at time zone 'UTC')::date::text as day`)).day;
const instant = (day: string, offset: string) =>
  sql`((${day}::date)::timestamp + ${offset}::interval) at time zone 'UTC'`;
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(day) - days * DAY).toISOString().slice(0, 10);
const BAD_IMAGES = [
  'http://example.com/a.png',
  'javascript:alert(1)',
  'data:image/png;base64,AAAA',
  '//example.com/a.png',
  'not an address',
];

describe('the project list', () => {
  let f: Fleet;
  let jan: Person;
  let tom: Person;
  const raw = async (who: Person, path = '/projects') =>
    (await client(f.app, who).get(path).expect(200)).text;
  const list = async (who: Person): Promise<ProjectListItem[]> =>
    projectListSchema.parse(JSON.parse(await raw(who)));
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
  // `count` history rows on the project's issue `number`, at that time, by that person or by an automation.
  const events = (
    key: string,
    actor: string | null,
    at: RawBuilder<unknown>,
    count = 1,
    number = 1,
  ) =>
    rows(sql`
      insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, source, external_id)
      select i.id, i.project_id, ${at}, ${actor}, ${actor ? 'user' : 'automation'}, 'import', uuidv7(), 'field_changed', 'test', uuidv7()::text
      from issue i join project p on p.id = i.project_id, generate_series(1, ${count}::int)
      where p.key = ${key} and i.number = ${number}`);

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
  afterAll(() => f?.app.close());

  it('shows nothing to do and no history for a project without issues', async () => {
    expect(await item(f.piotr, 'DSK')).toMatchObject({
      key: 'DSK',
      name: 'Desk',
      description: null,
      assignedToMe: 0,
      activity: ZEROS,
      lastChangeAt: null,
      recentActors: [],
      visibility: 'organisation',
      kind: 'delivery',
      role: 'Member',
    });
    expect(await item(f.anna, 'DSK')).toMatchObject({
      key: 'DSK',
      visibility: 'organisation',
      role: 'Admin',
    });
  });
  it('sends the fields of a list item and nothing else, so no total that grows with the data', async () => {
    const answer = JSON.parse(await raw(f.anna)) as Record<string, unknown>[];
    expect(Object.keys(answer[0] ?? {}).sort()).toEqual([
      'activity',
      'archivedAt',
      'assignedToMe',
      'customerService',
      'description',
      'id',
      'key',
      'kind',
      'lastChangeAt',
      'name',
      'recentActors',
      'role',
      'sprints',
      'visibility',
    ]);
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
    // Every row is placed from one reading of the day, and the answer is taken while the day stays the same, so a run across midnight UTC still knows which day the server counted.
    const d0 = await utcDay();
    const placed: [offset: string, daysFromD0: number, count: number][] = [
      ['0', 0, 2],
      ['-1 microsecond', -1, 1],
      ['-13 days', -13, 1],
      ['-13 days -1 microsecond', -14, 1],
    ];
    for (const [offset, , count] of placed)
      await events('OPS', f.anna.userId, instant(d0, offset), count);
    let [before, after, ops] = ['', '-', null as ProjectListItem | null];
    while (before !== after) {
      before = await utcDay();
      ops = await item(f.piotr, 'OPS');
      after = await utcDay();
    }
    const shift = (Date.parse(before) - Date.parse(d0)) / DAY;
    const expected = [...ZEROS];
    for (const [, days, count] of placed) {
      const index = 13 + days - shift;
      if (index >= 0 && index < 14) expected[index] = (expected[index] ?? 0) + count;
    }
    if (shift === 0) expect(expected).toEqual([1, ...ZEROS.slice(0, 11), 1, 2]);
    expect(ops?.activity).toEqual(expected);
    expect(ops?.lastChangeAt).toBe(`${d0}T00:00:00.000Z`);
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
    const text = await raw(f.piotr);
    expect(text).not.toMatch(/@|email/i); // checked before parsing, which would drop an unknown key
    const fleet = await item(f.piotr, 'FLT');
    expect(fleet.recentActors).toEqual(people);
    expect(fleet.lastChangeAt).toBe(
      await time(sql`(select max(occurred_at) from issue_event where actor_id is null)`),
    );
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect((await item(f.anna, 'FLT')).recentActors).toEqual(people); // history is history
  });
  it('sends https images only, in the list and in an issue', async () => {
    await rows(
      sql`update "user" set image = 'https://example.com/p.png' where id = ${f.piotr.userId}`,
    );
    await rows(
      sql`update issue set assignee_id = ${f.piotr.userId} where number = 1 and project_id = ${f.fleet.id}`,
    );
    for (const image of BAD_IMAGES) {
      await rows(sql`update "user" set image = ${image} where id = ${f.anna.userId}`);
      const actors = (await item(f.piotr, 'FLT')).recentActors;
      const issue = JSON.parse(await raw(f.piotr, '/issues/FLT-1'));
      expect(
        [
          actors.map((person) => person.image),
          issue.reporter,
          issue.assignee,
          JSON.stringify(issue).includes(image),
        ],
        image,
      ).toEqual([
        ['https://example.com/p.png', null, null],
        { id: f.anna.userId, name: 'Anna K.', image: null },
        { id: f.piotr.userId, name: 'Piotr', image: 'https://example.com/p.png' },
        false,
      ]);
    }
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
  it('leaves the history of a deleted issue out', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'GON', name: 'Gone', template: 'simple' })
      .expect(201);
    await issues('GON', 2, 'To do', null);
    const kept = daysBefore(await utcDay(), 2);
    await events('GON', f.anna.userId, instant(kept, '0'), 1, 2);
    await events('GON', jan.userId, sql`now()`, 3, 1);
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where number = 1 and project_id = (select id from project where key = 'GON')`,
    ); // nothing in the product deletes an issue yet
    const gone = await item(f.anna, 'GON');
    expect([
      gone.lastChangeAt,
      gone.recentActors.map((person) => person.id),
      gone.activity.reduce((sum, day) => sum + day, 0),
    ]).toEqual([`${kept}T00:00:00.000Z`, [f.anna.userId], 1]);
  });
});
