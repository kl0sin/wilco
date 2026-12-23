import { historyPageSchema, type Issue, sprintListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one, rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, place, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

const sprints = async (f: Fleet) =>
  sprintListSchema.parse(
    (await client(f.app, f.anna).get('/projects/FLT/sprints').expect(200)).body,
  );
const sprintOf = async (issue: Issue) =>
  (
    await one(
      sql<{ sprint_id: string | null }>`select sprint_id from issue where id = ${issue.id}::uuid`,
    )
  ).sprint_id;
const sprintRow = async (id: string) =>
  one(
    sql<{
      ended_at: Date | null;
      version: number;
      start: string;
      end: string;
    }>`select ended_at, version, start_date::text as start, end_date::text as "end" from sprint where id = ${id}::uuid`,
  );
const counts = async () =>
  one(
    sql<{
      events: number;
      audits: number;
    }>`select (select count(*) from issue_event)::int as events, (select count(*) from audit_log)::int as audits`,
  );
const close = (f: Fleet, issue: Issue) =>
  client(f.app, f.anna)
    .post(`/issues/${issue.key}/transition`, {
      version: issue.version,
      toStatusId: f.status('Done').id,
    })
    .expect(200);
// Puts issues into a sprint the product would not let them into (one in the past) as the migration role.
const putInto = (sprintId: string, issues: Issue[]) =>
  rows(
    sql`update issue set sprint_id = ${sprintId}::uuid where id = any(${issues.map((issue) => issue.id)}::uuid[])`,
  );

describe('a sprint whose last day has passed', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('moves unfinished issues to the next sprint and leaves done ones', async () => {
    const first = await pastSprint(f, { number: 1, start: await day(-20), end: await day(-7) });
    const second = await pastSprint(f, { number: 2, start: await day(-6), end: await day(7) });
    const open = await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    const done = await createIssue(f, { title: 'Crew switcher in the header' });
    await close(f, done);
    await putInto(first.id, [open, done]);
    const versionBefore = (await sprintRow(first.id)).version;

    const response = await client(f.app, f.anna).get('/projects/FLT/sprints').expect(200);
    const list = sprintListSchema.parse(response.body);
    expect(list.sprints.map((sprint) => sprint.number)).toEqual([2]);
    expect(list.lastEnded).toEqual({ number: 1, name: 'Sprint 1', endDate: await day(-7) });
    expect(await sprintOf(open)).toBe(second.id);
    expect(await sprintOf(done)).toBe(first.id);
    // The ended sprint by name, and the done issue still in it: its read names it as ended while its open sprint stays none (decision 24); the moved one reads its new sprint and no ended one (flow scan 2026-12-18). An ended sprint is named only when asked for by its number, the one an address keeps (minors round 3).
    expect(list.ended).toEqual([]);
    const endedOf = async (query: string) =>
      sprintListSchema.parse(
        (await client(f.app, f.anna).get(`/projects/FLT/sprints?${query}`).expect(200)).body,
      ).ended;
    expect([await endedOf('ended=1'), await endedOf('ended=2'), await endedOf('ended=9')]).toEqual([
      [{ number: 1, name: 'Sprint 1' }],
      [],
      [],
    ]);
    await client(f.app, f.anna).get('/projects/FLT/sprints?ended=first').expect(400);
    const read = async (issue: Issue) => {
      const body = (await client(f.app, f.anna).get(`/issues/${issue.key}`).expect(200))
        .body as Issue;
      return [body.sprint, body.endedSprint];
    };
    expect(await read(done)).toEqual([null, { number: 1, name: 'Sprint 1' }]);
    expect(await read(open)).toEqual([{ number: 2, name: 'Sprint 2' }, null]);
    const [row] = (await eventRows(open.id)).filter((event) => event.field_key === 'sprint');
    expect(row).toMatchObject({
      kind: 'field_changed',
      actor_kind: 'system',
      actor_id: null,
      via: 'automation',
      credential_kind: null,
      client_name: null,
      old_value: first.id,
      new_value: second.id,
      old_display: 'Sprint 1',
      new_display: 'Sprint 2',
      meta: { sprintEnded: 1 },
    });
    expect(row?.request_id).not.toBe(response.headers['x-request-id']);
    expect((await eventRows(done.id)).filter((event) => event.field_key === 'sprint')).toEqual([]);
    const entries = await auditRows('sprint_ended');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      outcome: 'success',
      actor_kind: 'system',
      actor_id: null,
      credential_kind: null,
      via: 'automation',
      ip: null,
      user_agent: null,
      target_type: 'sprint',
      target_id: first.id,
      request_id: row?.request_id,
    });
    expect(entries[0]?.details).toEqual({
      projectId: f.fleet.id,
      number: 1,
      early: false,
      moved: 1,
      shifted: 0,
    });
    expect((await sprintRow(first.id)).version).toBe(versionBefore + 1);
    // The issue's history reads the system's entry: no person, the automation channel.
    const history = historyPageSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${open.key}/history`).expect(200)).body,
    );
    expect(history.items[0]).toMatchObject({ actor: null, via: 'automation', clientName: null });
  });

  it('settles nothing and writes nothing when nothing is due', async () => {
    const before = await counts();
    await sprints(f);
    await sprints(f);
    expect(await counts()).toEqual(before);
  });
});

describe('a sprint that ends with no sprint after it', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('moves them to the backlog when no sprint follows', async () => {
    const only = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    const open = await createIssue(f, { title: 'Sync stalls' });
    await putInto(only.id, [open]);
    expect((await sprints(f)).sprints).toEqual([]);
    expect(await sprintOf(open)).toBeNull();
    const [row] = (await eventRows(open.id)).filter((event) => event.field_key === 'sprint');
    expect(row).toMatchObject({ old_display: 'Sprint 1', new_value: null, new_display: null });
  });
});

describe('several sprints that ended between two reads', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('writes one row per issue however many sprints ended meanwhile', async () => {
    const one1 = await pastSprint(f, { number: 1, start: await day(-40), end: await day(-28) });
    const two = await pastSprint(f, { number: 2, start: await day(-27), end: await day(-14) });
    const three = await pastSprint(f, { number: 3, start: await day(-13), end: await day(0) });
    const a = await createIssue(f, { title: 'Sync stalls' });
    const b = await createIssue(f, { title: 'Crew switcher' });
    await putInto(one1.id, [a]);
    await putInto(two.id, [b]);
    expect((await sprints(f)).sprints.map((sprint) => sprint.number)).toEqual([3]);
    for (const [issue, from] of [
      [a, 'Sprint 1'],
      [b, 'Sprint 2'],
    ] as const) {
      const moved = (await eventRows(issue.id)).filter((event) => event.field_key === 'sprint');
      expect(moved).toHaveLength(1);
      expect(moved[0]).toMatchObject({
        old_display: from,
        new_display: 'Sprint 3',
        new_value: three.id,
      });
      expect(await sprintOf(issue)).toBe(three.id);
    }
    const entries = await auditRows('sprint_ended');
    expect(entries.map((entry) => entry.details)).toEqual([
      { projectId: f.fleet.id, number: 1, early: false, moved: 1, shifted: 0 },
      { projectId: f.fleet.id, number: 2, early: false, moved: 1, shifted: 0 },
    ]);
    // One settle: one request for both entries and both rows.
    expect(new Set(entries.map((entry) => entry.request_id)).size).toBe(1);
  });

  it('ends a sprint whose last day is today only tomorrow', async () => {
    const [sprint] = (await sprints(f)).sprints;
    expect(sprint).toMatchObject({ number: 3, endDate: await day(0), state: 'active' });
  });
});

describe('a sprint due while a planning command runs', () => {
  let f: Fleet;
  let due: { id: string };
  let open: Issue;
  beforeAll(async () => {
    f = await startFleet();
    due = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    open = await createIssue(f, { title: 'Sync stalls' });
    await putInto(due.id, [open]);
  });
  afterAll(() => f?.app.close());

  it('settles inside a planning command, and a refusal rolls the settle back with it', async () => {
    const before = await counts();
    const { body } = await client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: [open.key], sprint: 1 })
      .expect(409);
    expect(body).toMatchObject({ code: 'sprint_ended' });
    expect((await sprintRow(due.id)).ended_at).toBeNull();
    expect(await counts()).toEqual(before);
    await sprints(f);
    expect((await sprintRow(due.id)).ended_at).not.toBeNull();
    expect((await eventRows(open.id)).filter((event) => event.field_key === 'sprint')).toHaveLength(
      1,
    );
    expect(await auditRows('sprint_ended')).toHaveLength(1);
  });
});

describe('planning a sprint while one is overdue', () => {
  let f: Fleet;
  let open: Issue;
  beforeAll(async () => {
    f = await startFleet();
    open = await createIssue(f, { title: 'Sync stalls' });
  });
  afterAll(() => f?.app.close());

  it('settles before it plans: a first day is asked again once the overdue sprint has ended', async () => {
    const overdue = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    await putInto(overdue.id, [open]);
    // Unsettled, sprint 1 would still be open and the new sprint chained to it (422 `chained`).
    const list = sprintListSchema.parse(
      (
        await client(f.app, f.anna)
          .post('/projects/FLT/sprints', { startDate: await day(0) })
          .expect(201)
      ).body,
    );
    expect(list.sprints.map((sprint) => [sprint.number, sprint.startDate])).toEqual([
      [2, await day(0)],
    ]);
    expect(list.lastEnded).toMatchObject({ number: 1 });
    expect(await sprintOf(open)).toBeNull();
    expect((await auditRows('sprint_ended'))[0]).toMatchObject({
      actor_kind: 'system',
      via: 'automation',
    });
  });

  it('settles before it changes a sprint: the next one is no longer chained', async () => {
    const overdue = await pastSprint(f, { number: 3, start: await day(-7), end: await day(-1) });
    await rows(
      sql`update sprint set start_date = ${await day(1)}::date, end_date = ${await day(7)}::date where project_id = ${f.fleet.id}::uuid and number = 2`,
    );
    // Unsettled, sprint 3 is an earlier open sprint and sprint 2's first day is `chained`.
    const { body } = await client(f.app, f.anna)
      .patch('/projects/FLT/sprints/2', { version: 1, startDate: await day(2) })
      .expect(200);
    expect(sprintListSchema.parse(body).sprints[0]).toMatchObject({
      number: 2,
      startDate: await day(2),
      endDate: await day(8),
    });
    expect((await sprintRow(overdue.id)).ended_at).not.toBeNull();
  });
});

describe('ending a sprint early', () => {
  let f: Fleet;
  let ids: Record<number, string>;
  let open: Issue;
  let done: Issue;
  beforeAll(async () => {
    f = await startFleet();
    ids = {
      1: (await pastSprint(f, { number: 1, start: await day(-3), end: await day(10) })).id,
      2: (await pastSprint(f, { number: 2, start: await day(11), end: await day(24) })).id,
      3: (await pastSprint(f, { number: 3, start: await day(25), end: await day(31) })).id,
    };
    open = await createIssue(f, { title: 'Sync stalls' });
    done = await createIssue(f, { title: 'Crew switcher' });
    await place(f, { keys: [open.key, done.key], sprint: 1 });
    await close(f, done);
  });
  afterAll(() => f?.app.close());

  it('refuses to end a planned or an ended sprint', async () => {
    await pastSprint(f, { number: 9, start: await day(-30), end: await day(-20), ended: true });
    const before = await counts();
    for (const number of [2, 9]) {
      const { body } = await client(f.app, f.anna)
        .post(`/projects/FLT/sprints/${number}/end`)
        .expect(409);
      expect(body).toMatchObject({ code: 'sprint_not_active' });
    }
    for (const number of [99, 'abc'])
      await client(f.app, f.anna).post(`/projects/FLT/sprints/${number}/end`).expect(404);
    expect(await counts()).toEqual(before);
  });

  it('refuses a Viewer 403 and records sprint_ended denied once', async () => {
    // Piotr is an organisation Member: a Viewer in FLT once FLT is private and he is bound so.
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
    await client(f.app, f.anna)
      .put(`/projects/FLT/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const before = (await auditRows('sprint_ended')).length;
    const events = (await counts()).events;
    for (const number of ['1', 'abc'])
      await client(f.app, f.piotr).post(`/projects/FLT/sprints/${number}/end`).expect(403);
    const denied = (await auditRows('sprint_ended')).slice(before);
    expect(
      denied.map((entry) => [entry.outcome, entry.actor_id, entry.target_type, entry.details]),
    ).toEqual([
      ['denied', f.piotr.userId, 'project', { projectId: f.fleet.id, number: 1 }],
      ['denied', f.piotr.userId, 'project', { projectId: f.fleet.id }],
    ]);
    expect((await sprintRow(ids[1]!)).ended_at).toBeNull();
    expect((await counts()).events).toBe(events);
    await client(f.app, f.anna).delete(`/projects/FLT/members/${f.piotr.userId}`).expect(204);
    await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
  });

  it('ends a sprint early and starts the next one today', async () => {
    const response = await client(f.app, f.anna).post('/projects/FLT/sprints/1/end').expect(200);
    const list = sprintListSchema.parse(response.body);
    expect(
      list.sprints.map((sprint) => [sprint.number, sprint.startDate, sprint.endDate, sprint.state]),
    ).toEqual([
      [2, await day(0), await day(13), 'active'],
      [3, await day(14), await day(20), 'planned'],
    ]);
    expect(list.lastEnded).toEqual({ number: 1, name: 'Sprint 1', endDate: await day(0) });
    const first = await sprintRow(ids[1]!);
    expect(first.ended_at).not.toBeNull();
    expect(first.end).toBe(await day(0));
    expect(await sprintOf(open)).toBe(ids[2]);
    expect(await sprintOf(done)).toBe(ids[1]);
    const [row] = (await eventRows(open.id))
      .filter((event) => event.field_key === 'sprint')
      .slice(-1);
    expect(row).toMatchObject({
      actor_kind: 'user',
      actor_id: f.anna.userId,
      via: 'web',
      request_id: response.headers['x-request-id'],
      old_display: 'Sprint 1',
      new_display: 'Sprint 2',
      meta: { sprintEnded: 1 },
    });
    const [entry] = (await auditRows('sprint_ended')).filter((e) => e.outcome === 'success');
    expect(entry).toMatchObject({
      actor_kind: 'user',
      actor_id: f.anna.userId,
      via: 'web',
      target_id: ids[1],
    });
    expect(entry?.details).toEqual({
      projectId: f.fleet.id,
      number: 1,
      early: true,
      moved: 1,
      shifted: 2,
    });
  });
});

describe('ending the last sprint early', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('ends early with no next sprint, and its issues go to the backlog', async () => {
    const only = await pastSprint(f, { number: 1, start: await day(-3), end: await day(10) });
    const open = await createIssue(f, { title: 'Sync stalls' });
    await place(f, { keys: [open.key], sprint: 1 });
    const list = sprintListSchema.parse(
      (await client(f.app, f.anna).post('/projects/FLT/sprints/1/end').expect(200)).body,
    );
    expect(list.sprints).toEqual([]);
    expect(list.lastEnded).toEqual({ number: 1, name: 'Sprint 1', endDate: await day(0) });
    expect(await sprintOf(open)).toBeNull();
    expect((await sprintRow(only.id)).ended_at).not.toBeNull();
    expect((await auditRows('sprint_ended'))[0]?.details).toEqual({
      projectId: f.fleet.id,
      number: 1,
      early: true,
      moved: 1,
      shifted: 0,
    });
  });
});
