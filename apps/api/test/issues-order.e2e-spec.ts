import type { HttpException } from '@nestjs/common';
import { type Issue, placedIssuesSchema, sprintListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { PlanningService } from '../src/issues/planning.service.js';
import { auditRows, eventRows, one, rows } from './support/db.js';
import {
  createIssue,
  day,
  type Fleet,
  ownerAccess,
  pastSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';

// Every rank of the project, deleted rows included: what a refused request must leave as it was.
const ranks = async (projectId: string) =>
  rows(
    sql<{
      number: number;
      rank: string;
      sprint_id: string | null;
    }>`select number, rank, sprint_id from issue where project_id = ${projectId}::uuid order by number`,
  );
const eventCount = async () =>
  (await one(sql<{ n: number }>`select count(*)::int as n from issue_event`)).n;
const fieldError = (fields: object) => ({
  statusCode: 422,
  code: 'validation_failed',
  message: expect.any(String),
  fields,
});

describe('placing issues', () => {
  let f: Fleet;
  let issues: Issue[];
  let harbourId: string;
  const order = async () =>
    (
      await rows(
        sql<{
          key: string;
        }>`select 'FLT-' || number as key from issue where project_id = ${f.fleet.id}::uuid and deleted_at is null order by rank`,
      )
    ).map((row) => row.key);
  const place = (body: object, who = f.anna, key = 'FLT') =>
    client(f.app, who).post(`/projects/${key}/order`, body);
  const sprintIds = async () =>
    Object.fromEntries(
      (
        await rows(
          sql<{
            number: number;
            id: string;
          }>`select number, id from sprint where project_id = ${f.fleet.id}::uuid`,
        )
      ).map((row) => [row.number, row.id]),
    ) as Record<number, string>;
  // A refused request writes nothing: no rank, no sprint, no history.
  const refusedWithoutWrites = async (body: object, status: number, answer: object) => {
    const [before, events] = [await ranks(f.fleet.id), await eventCount()];
    const { body: refusal } = await place(body).expect(status);
    expect(refusal).toEqual(answer);
    expect(await ranks(f.fleet.id)).toEqual(before);
    expect(await eventCount()).toBe(events);
  };

  beforeAll(async () => {
    f = await startFleet();
    issues = [];
    for (const title of [
      'Sync stalls when the device clock changes',
      'Crew switcher in the header',
      'Read-only tokens for assistants',
      'Photo upload from the job sheet',
      'Dark map style',
      'Offline maps',
    ])
      issues.push(await createIssue(f, { title }));
    // FLT-6 is deleted: it keeps its rank at the end of the order, and it is no key and no anchor.
    await rows(sql`update issue set deleted_at = now() where id = ${issues[5]!.id}::uuid`);
    await client(f.app, f.anna)
      .post('/projects/FLT/sprints', { startDate: await day(0), weeks: 2 })
      .expect(201);
    await client(f.app, f.anna).post('/projects/FLT/sprints', {}).expect(201);
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'simple', visibility: 'private' })
      .expect(201);
    // A Simple project starts without sprints (sprints switch design): these cases plan in it.
    await client(f.app, f.anna).patch('/projects/HRB', { version: 1, sprints: true }).expect(200);
    harbourId = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    for (const title of ['Berth plan', 'Tide table'])
      await client(f.app, f.anna).post('/projects/HRB/issues', { title }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('places issues right before and right after an anchor, in the order sent', async () => {
    expect(await order()).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5']);
    const { body } = await place({ keys: ['FLT-4', 'FLT-5'], before: 'FLT-2' }).expect(200);
    expect(placedIssuesSchema.parse(body)).toEqual({
      issues: [
        { key: 'FLT-4', sprint: null, parent: null },
        { key: 'FLT-5', sprint: null, parent: null },
      ],
    });
    expect(await order()).toEqual(['FLT-1', 'FLT-4', 'FLT-5', 'FLT-2', 'FLT-3']);
    await place({ keys: ['FLT-1'], after: 'FLT-3' }).expect(200);
    expect(await order()).toEqual(['FLT-4', 'FLT-5', 'FLT-2', 'FLT-3', 'FLT-1']);
  });

  it("writes one rank row per moved issue under the caller's request, and keeps version and updated_at", async () => {
    const before = await one(
      sql<{
        version: number;
        updated_at: Date;
      }>`select version, updated_at from issue where id = ${issues[1]!.id}::uuid`,
    );
    const seen = (await eventRows(issues[1]!.id)).length;
    await place({ keys: ['FLT-2', 'FLT-3'], before: 'FLT-4' }).expect(200);
    const after = await one(
      sql<{
        version: number;
        updated_at: Date;
      }>`select version, updated_at from issue where id = ${issues[1]!.id}::uuid`,
    );
    expect(after).toEqual(before);
    const [row] = (await eventRows(issues[1]!.id)).slice(seen);
    expect(row).toMatchObject({
      kind: 'field_changed',
      field_key: 'rank',
      actor_kind: 'user',
      actor_id: f.anna.userId,
      via: 'web',
      old_display: null,
      new_display: 'before FLT-4',
    });
    expect(typeof row?.old_value).toBe('string');
    const [third] = (await eventRows(issues[2]!.id)).slice(-1);
    expect(third).toMatchObject({
      field_key: 'rank',
      new_display: 'after FLT-2',
      request_id: row?.request_id,
    });
    expect(await order()).toEqual(['FLT-2', 'FLT-3', 'FLT-4', 'FLT-5', 'FLT-1']);
  });

  it('writes nothing for a move that leaves the issues where they are', async () => {
    const [before, events] = [await ranks(f.fleet.id), await eventCount()];
    await place({ keys: ['FLT-2', 'FLT-3'], before: 'FLT-4' }).expect(200);
    expect(await ranks(f.fleet.id)).toEqual(before);
    expect(await eventCount()).toBe(events);
  });

  it('places at the top and the bottom of the backlog and of a sprint', async () => {
    await place({ keys: ['FLT-1', 'FLT-2'], sprint: 1 }).expect(200);
    // Right before the sprint's first other issue (FLT-1), so right after FLT-5 in the whole order.
    await place({ keys: ['FLT-2'], sprint: 1, at: 'top' }).expect(200);
    expect(await order()).toEqual(['FLT-3', 'FLT-4', 'FLT-5', 'FLT-2', 'FLT-1']);
    // The backlog's first issue is FLT-3; the sprint's issues above or below it do not count.
    await place({ keys: ['FLT-5'], sprint: null, at: 'top' }).expect(200);
    expect(await order()).toEqual(['FLT-5', 'FLT-3', 'FLT-4', 'FLT-2', 'FLT-1']);
    await place({ keys: ['FLT-3'], sprint: null, at: 'bottom' }).expect(200);
    expect(await order()).toEqual(['FLT-5', 'FLT-4', 'FLT-3', 'FLT-2', 'FLT-1']);
    const last = async (issue: Issue) => (await eventRows(issue.id)).slice(-1)[0]?.new_display;
    expect(await last(issues[1]!)).toBe('top of Sprint 1');
    expect(await last(issues[4]!)).toBe('top of the backlog');
    expect(await last(issues[2]!)).toBe('bottom of the backlog');
  });

  it('places into an empty sprint after the whole order', async () => {
    const { body } = await place({ keys: ['FLT-4'], sprint: 2, at: 'top' }).expect(200);
    expect(placedIssuesSchema.parse(body).issues).toEqual([
      { key: 'FLT-4', sprint: { number: 2, name: 'Sprint 2' }, parent: null },
    ]);
    const { top } = await one(
      sql<{
        top: number;
      }>`select number as top from issue where project_id = ${f.fleet.id}::uuid order by rank desc limit 1`,
    );
    expect(top).toBe(4); // above every rank, deleted FLT-6's included
  });

  it('moves issues into a sprint and back, and writes the sprint row with frozen names', async () => {
    const ids = await sprintIds();
    const before = await order();
    const seen = (await eventRows(issues[2]!.id)).length;
    const { body } = await place({ keys: ['FLT-3'], sprint: 2 }).expect(200);
    expect(placedIssuesSchema.parse(body).issues).toEqual([
      { key: 'FLT-3', sprint: { number: 2, name: 'Sprint 2' }, parent: null },
    ]);
    expect(await order()).toEqual(before);
    const into = (await eventRows(issues[2]!.id)).slice(seen);
    expect(into).toHaveLength(1);
    expect(into[0]).toMatchObject({
      kind: 'field_changed',
      field_key: 'sprint',
      old_value: null,
      new_value: ids[2],
      old_display: null,
      new_display: 'Sprint 2',
    });
    const list = sprintListSchema.parse(
      (await client(f.app, f.anna).get('/projects/FLT/sprints').expect(200)).body,
    );
    const version = list.sprints.find((sprint) => sprint.number === 2)?.version;
    await client(f.app, f.anna)
      .patch('/projects/FLT/sprints/2', { version, name: 'Sprint two' })
      .expect(200);
    const { body: back } = await place({ keys: ['FLT-3'], sprint: null }).expect(200);
    expect(placedIssuesSchema.parse(back).issues).toEqual([
      { key: 'FLT-3', sprint: null, parent: null },
    ]);
    const rowsNow = (await eventRows(issues[2]!.id)).slice(seen);
    expect(rowsNow).toHaveLength(2);
    expect(rowsNow[1]).toMatchObject({
      field_key: 'sprint',
      old_value: ids[2],
      new_value: null,
      old_display: 'Sprint two',
      new_display: null,
    });
    expect(rowsNow[0]?.new_display).toBe('Sprint 2');
  });

  it('writes both rows for a move into a sprint at a place, sprint first', async () => {
    const seen = (await eventRows(issues[4]!.id)).length;
    await place({ keys: ['FLT-5'], sprint: 2, at: 'bottom' }).expect(200);
    const written = (await eventRows(issues[4]!.id)).slice(seen);
    expect(written.map((row) => row.field_key)).toEqual(['sprint', 'rank']);
    expect(written[1]?.new_display).toBe('bottom of Sprint two');
    expect(written[0]?.request_id).toBe(written[1]?.request_id);
  });

  it('refuses to change the sprint of a done issue', async () => {
    // FLT-1 is done in sprint 1, FLT-3 done in no sprint.
    for (const key of ['FLT-1', 'FLT-3'])
      await client(f.app, f.anna)
        .post(`/issues/${key}/transition`, { version: 1, toStatusId: f.status('Done').id })
        .expect(200);
    const done = fieldError({ keys: 'done' });
    await refusedWithoutWrites({ keys: ['FLT-1'], sprint: 2 }, 422, done);
    await refusedWithoutWrites({ keys: ['FLT-1'], sprint: null }, 422, done);
    await refusedWithoutWrites({ keys: ['FLT-3'], sprint: 1 }, 422, done);
    // The order alone may change: the API reorders a done issue within its list.
    await place({ keys: ['FLT-1'], after: 'FLT-4' }).expect(200);
    await place({ keys: ['FLT-1'], sprint: 1 }).expect(200); // already there: no change, no refusal
  });

  it('refuses a key twice even when a caller skips the contract', async () => {
    const events = await eventCount();
    const refusal = await f.app
      .get(PlanningService)
      .place(await ownerAccess(f.anna.userId), 'FLT', { keys: ['FLT-1', 'FLT-1'], after: 'FLT-3' })
      .then(
        () => 'answered',
        (error: HttpException) => error.getResponse(),
      );
    expect(refusal).toEqual(fieldError({ keys: 'repeated' }));
    expect(await eventCount()).toBe(events);
  });

  it('takes an epic like any issue', async () => {
    await createIssue(f, { title: 'Desk replies by email', typeId: f.type('Epic').id });
    const { body } = await place({ keys: ['FLT-7'], sprint: 1 }).expect(200);
    expect(placedIssuesSchema.parse(body).issues).toEqual([
      { key: 'FLT-7', sprint: { number: 1, name: 'Sprint 1' }, parent: null },
    ]);
  });

  it('refuses an anchor that is deleted, unknown, in another project, or among the moved issues', async () => {
    for (const anchor of ['FLT-99', 'HRB-1', 'FLT-6'])
      await refusedWithoutWrites(
        { keys: ['FLT-2'], before: anchor },
        422,
        fieldError({ before: 'unknown' }),
      );
    await refusedWithoutWrites(
      { keys: ['FLT-2'], after: 'FLT-2' },
      422,
      fieldError({ after: 'unknown' }),
    );
  });

  it('refuses a key that is missing, deleted or of another project', async () => {
    for (const key of ['FLT-99', 'FLT-6', 'HRB-1'])
      // With a key that would move: nothing of the request is applied.
      await refusedWithoutWrites(
        { keys: ['FLT-4', key], before: 'FLT-5' },
        422,
        fieldError({ keys: 'unknown' }),
      );
  });

  it('refuses an unknown sprint as a field and an ended one as 409', async () => {
    await refusedWithoutWrites(
      { keys: ['FLT-4'], sprint: 99 },
      422,
      fieldError({ sprint: 'unknown' }),
    );
    await pastSprint(f, { number: 9, start: await day(-30), end: await day(-20), ended: true });
    await refusedWithoutWrites({ keys: ['FLT-4'], sprint: 9 }, 409, {
      statusCode: 409,
      code: 'sprint_ended',
      message: 'This sprint has ended.',
    });
  });

  it('takes an open issue of an ended sprint as one in the backlog', async () => {
    // Decision 16: FLT-4 sits in ended sprint 9 (the case above), so it is shown in the backlog.
    const ended = (await sprintIds())[9]!;
    await rows(sql`update issue set sprint_id = ${ended}::uuid where id = ${issues[3]!.id}::uuid`);
    const [before, events] = [await ranks(f.fleet.id), await eventCount()];
    const { body } = await place({ keys: ['FLT-4'], sprint: null }).expect(200);
    expect(placedIssuesSchema.parse(body).issues).toEqual([
      { key: 'FLT-4', sprint: null, parent: null },
    ]);
    expect(await ranks(f.fleet.id)).toEqual(before);
    expect(await eventCount()).toBe(events);
    const seen = (await eventRows(issues[3]!.id)).length;
    const { body: moved } = await place({ keys: ['FLT-4'], sprint: 2 }).expect(200);
    expect(placedIssuesSchema.parse(moved).issues).toEqual([
      { key: 'FLT-4', sprint: { number: 2, name: 'Sprint two' }, parent: null },
    ]);
    const written = (await eventRows(issues[3]!.id)).slice(seen);
    expect(written).toHaveLength(1);
    // The value says where it was held, the display where it was shown: the backlog.
    expect(written[0]).toMatchObject({
      field_key: 'sprint',
      old_value: ended,
      old_display: null,
      new_value: (await sprintIds())[2],
      new_display: 'Sprint two',
    });
  });

  it('refuses a Viewer 403 and records the first refused issue once', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const [before, events, audits] = [
      await ranks(harbourId),
      await eventCount(),
      (await auditRows('issue_updated')).length,
    ];
    const { body } = await place({ keys: ['HRB-1'], after: 'HRB-2' }, f.piotr, 'HRB').expect(403);
    expect(body).toMatchObject({ code: 'forbidden' });
    expect(await ranks(harbourId)).toEqual(before);
    expect(await eventCount()).toBe(events);
    const denied = (await auditRows('issue_updated')).slice(audits);
    expect(denied).toHaveLength(1);
    expect(denied[0]).toMatchObject({ outcome: 'denied', actor_id: f.piotr.userId });
    expect(denied[0]?.details).toEqual({ key: 'HRB-1' });
  });

  // The right is asked before the keys are read and before the project lock is taken, as the sprint commands ask it (decision 20).
  it('refuses a Viewer 403 and records it for a key that is not there too', async () => {
    const audits = (await auditRows('issue_updated')).length;
    const { body } = await place({ keys: ['HRB-99'], after: 'HRB-2' }, f.piotr, 'HRB').expect(403);
    expect(body).toMatchObject({ code: 'forbidden' });
    const denied = (await auditRows('issue_updated')).slice(audits);
    expect(denied).toHaveLength(1);
    expect(denied[0]).toMatchObject({ outcome: 'denied', actor_id: f.piotr.userId });
    expect(denied[0]?.details).toEqual({ key: 'HRB-99' });
  });
});

describe('placing issues in a gap that has grown long', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens'])
      await createIssue(f, { title });
  });
  afterAll(() => f?.app.close());

  it('rebalances long keys and keeps the order', async () => {
    // Two valid keys that share 68 characters: any key between them is longer than 64.
    await rows(
      sql`update issue set rank = case number when 1 then ${`a0${'V'.repeat(67)}`} when 2 then ${`a0${'V'.repeat(66)}W`} end where project_id = ${f.fleet.id}::uuid and number in (1, 2)`,
    );
    const events = (await eventRows()).length;
    await client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: ['FLT-3'], after: 'FLT-1' })
      .expect(200);
    const after = await ranks(f.fleet.id);
    expect(after.every((row) => row.rank.length <= 4)).toBe(true);
    expect([...after].sort((a, b) => (a.rank < b.rank ? -1 : 1)).map((row) => row.number)).toEqual([
      1, 3, 2,
    ]);
    const written = (await eventRows()).slice(events);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      field_key: 'rank',
      new_value: after.find((row) => row.number === 3)?.rank,
    });
  });
});
