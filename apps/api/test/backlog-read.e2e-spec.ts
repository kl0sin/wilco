import { issueListSchema, issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { one, rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, place, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

const moveTo = (f: Fleet, key: string, status: string) =>
  client(f.app, f.anna)
    .post(`/issues/${key}/transition`, { version: 1, toStatusId: f.status(status).id })
    .expect(200);

describe("the backlog and a sprint's list", () => {
  let f: Fleet;
  const keys = async (query: string) =>
    issueListSchema
      .parse((await client(f.app, f.anna).get(`/projects/FLT/issues?${query}`).expect(200)).body)
      .items.map((item) => item.key);
  beforeAll(async () => {
    f = await startFleet();
    for (const title of [
      'Sync stalls',
      'Crew switcher',
      'Read-only tokens',
      'Photo upload',
      'Dark map style',
      'Offline maps',
    ])
      await createIssue(f, { title });
    await client(f.app, f.anna)
      .post('/projects/FLT/sprints', { startDate: await day(0) })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('lists the backlog as the open issues in no running or planned sprint, in the one order', async () => {
    await place(f, { keys: ['FLT-1', 'FLT-2'], sprint: 1 });
    await moveTo(f, 'FLT-3', 'Done');
    const ended = await pastSprint(f, {
      number: 9,
      start: await day(-30),
      end: await day(-20),
      ended: true,
    });
    await rows(
      sql`update issue set sprint_id = ${ended.id}::uuid where project_id = ${f.fleet.id}::uuid and number = 6`,
    );
    // The order decides, not the number: FLT-5 goes first.
    await place(f, { keys: ['FLT-5'], sprint: null, at: 'top' });
    expect(await keys('sprint=backlog')).toEqual(['FLT-5', 'FLT-4', 'FLT-6']);
    expect(await keys('sprint=1')).toEqual(['FLT-1', 'FLT-2']);
  });

  it('keeps a reopened issue of an ended sprint in the backlog', async () => {
    // FLT-6 sits in ended sprint 9: done there, it leaves the backlog; reopened, it is back.
    await moveTo(f, 'FLT-6', 'Done');
    expect(await keys('sprint=backlog')).toEqual(['FLT-5', 'FLT-4']);
    await client(f.app, f.anna)
      .post('/issues/FLT-6/transition', { version: 2, toStatusId: f.status('Reopened').id })
      .expect(200);
    expect(await keys('sprint=backlog')).toEqual(['FLT-5', 'FLT-4', 'FLT-6']);
  });

  it("lists a sprint's issues with done ones at its foot", async () => {
    await moveTo(f, 'FLT-1', 'Done');
    expect(await keys('sprint=1')).toEqual(['FLT-2', 'FLT-1']);
  });

  it('pages the backlog with the list cursor', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string =
        cursor === null ? 'sprint=backlog&limit=2' : `sprint=backlog&limit=2&cursor=${cursor}`;
      const page = issueListSchema.parse(
        (await client(f.app, f.anna).get(`/projects/FLT/issues?${query}`).expect(200)).body,
      );
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(['FLT-5', 'FLT-4', 'FLT-6']);
  });

  it('answers an unknown sprint number with an empty page', async () => {
    const { body } = await client(f.app, f.anna).get('/projects/FLT/issues?sprint=99').expect(200);
    expect(body).toEqual({ items: [], nextCursor: null });
  });

  it('refuses a sprint key that is neither the backlog nor a number', async () => {
    for (const value of ['Sprint%201', '0', '01', 'Backlog']) {
      const { body } = await client(f.app, f.anna)
        .get(`/projects/FLT/issues?sprint=${value}`)
        .expect(400);
      // The key is named, the value is not echoed.
      expect(body).toEqual({
        statusCode: 400,
        code: 'invalid_request',
        message: 'Invalid sprint.',
      });
    }
  });

  it('keeps the list without a sprint key as it was', async () => {
    expect(await keys('')).toEqual(['FLT-2', 'FLT-5', 'FLT-4', 'FLT-6', 'FLT-1', 'FLT-3']);
  });

  it('gives each backlog row the labels the issue reports, in its order', async () => {
    await client(f.app, f.anna)
      .patch('/issues/FLT-4', { version: 1, labels: ['offline', 'Maps'] })
      .expect(200);
    const backlog = issueListSchema.parse(
      (await client(f.app, f.anna).get('/projects/FLT/issues?sprint=backlog').expect(200)).body,
    );
    expect(backlog.items.map(({ key, labels }) => [key, labels])).toEqual([
      ['FLT-5', []],
      ['FLT-4', ['offline', 'Maps']],
      ['FLT-6', []],
    ]);
  });

  it('shows the open sprint an issue is in, and none for an ended one or for none', async () => {
    const issue = async (key: string) =>
      (await client(f.app, f.anna).get(`/issues/${key}`).expect(200)).body as Record<
        string,
        unknown
      >;
    expect(issueSchema.parse(await issue('FLT-2')).sprint).toEqual({ number: 1, name: 'Sprint 1' });
    expect(issueSchema.parse(await issue('FLT-1')).sprint).toEqual({ number: 1, name: 'Sprint 1' });
    const none = await issue('FLT-4');
    expect('sprint' in none).toBe(true);
    expect(none.sprint).toBeNull();
    await client(f.app, f.anna).post('/projects/FLT/sprints/1/end').expect(200);
    // FLT-1 is done and stays in sprint 1, which has ended: none.
    expect(
      (
        await one(
          sql<{
            n: number;
          }>`select number as n from sprint where id = (select sprint_id from issue where project_id = ${f.fleet.id}::uuid and number = 1)`,
        )
      ).n,
    ).toBe(1);
    expect((await issue('FLT-1')).sprint).toBeNull();
  });
});

describe('a sprint whose last day passed before anyone read it', () => {
  let f: Fleet;
  let due: { id: string };
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sync stalls' });
    due = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    await rows(
      sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${f.fleet.id}::uuid`,
    );
  });
  afterAll(() => f?.app.close());

  const endedAt = async () =>
    (
      await one(
        sql<{ ended_at: Date | null }>`select ended_at from sprint where id = ${due.id}::uuid`,
      )
    ).ended_at;

  it('shows no sprint on the issue already, and a GET of one issue does not settle', async () => {
    const { body } = await client(f.app, f.anna).get('/issues/FLT-1').expect(200);
    expect(issueSchema.parse(body).sprint).toBeNull();
    expect(await endedAt()).toBeNull();
  });

  it('settles before it lists a sprint', async () => {
    const page = issueListSchema.parse(
      (await client(f.app, f.anna).get('/projects/FLT/issues?sprint=backlog').expect(200)).body,
    );
    expect(page.items.map((item) => item.key)).toEqual(['FLT-1']);
    expect(await endedAt()).not.toBeNull();
  });
});
