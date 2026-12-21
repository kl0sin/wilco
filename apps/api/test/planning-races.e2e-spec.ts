import { issueSchema, sprintListSchema } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import {
  auditRows,
  connect,
  eventRows,
  one,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import {
  createIssue,
  day,
  type Fleet,
  pastSprint,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';

// Holds a row lock in a transaction of the test's own until `release` is called; `then` runs in that transaction right before it commits.
function hold(statement: RawBuilder<unknown>, then?: RawBuilder<unknown>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const ready = new Promise<void>((resolve) => (locked = resolve));
  const db = connect(TEST_MIGRATION_URL);
  const done = db
    .transaction()
    .execute(async (trx) => {
      await statement.execute(trx);
      locked();
      await gate;
      if (then) await then.execute(trx);
    })
    .finally(() => db.destroy());
  return { ready, release, done };
}

const projectRow = (key: string) => sql`select 1 from project where key = ${key} for no key update`;
const eventCount = async () =>
  (await one(sql<{ n: number }>`select count(*)::int as n from issue_event`)).n;
const auditCount = async () =>
  (await one(sql<{ n: number }>`select count(*)::int as n from audit_log`)).n;
const missing = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };

describe('planning under concurrent writes', () => {
  let f: Fleet;
  let harbour: string;
  const flt = (n: number) =>
    one(
      sql<{
        id: string;
        version: number;
        rank: string;
        sprint_id: string | null;
      }>`select id, version, rank, sprint_id from issue where project_id = ${f.fleet.id}::uuid and number = ${n}`,
    );
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens', 'Photo upload'])
      await createIssue(f, { title });
    harbour = (
      await client(f.app, f.anna)
        .post('/projects', {
          key: 'HRB',
          name: 'Harbour',
          template: 'simple',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
    for (const title of ['Berth plan', 'Tide table'])
      await client(f.app, f.anna).post('/projects/HRB/issues', { title }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('serialises two moves and a create in one project into one order', async () => {
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const first = client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: ['FLT-1'], after: 'FLT-4' })
      .then((r) => r);
    const second = client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: ['FLT-2'], before: 'FLT-1' })
      .then((r) => r);
    const created = client(f.app, f.anna)
      .post('/projects/FLT/issues', { title: 'Dark map style' })
      .then((r) => r);
    await untilWaiting(3);
    lock.release();
    await lock.done;
    const answers = await Promise.all([first, second, created]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 201]);
    const order = await rows(
      sql<{
        number: number;
        rank: string;
      }>`select number, rank from issue where project_id = ${f.fleet.id}::uuid order by rank`,
    );
    expect(new Set(order.map((row) => row.rank)).size).toBe(order.length);
    const numbers = order.map((row) => row.number);
    const [one1, two] = [await flt(1), await flt(2)];
    const rankRow = async (id: string) =>
      (await eventRows(id)).filter((event) => event.field_key === 'rank');
    const [moveOne, moveTwo] = [await rankRow(one1.id), await rankRow(two.id)];
    expect([moveOne.length, moveTwo.length]).toEqual([1, 1]);
    // Whichever move ran last decided where its issue is: right next to its anchor.
    if (BigInt(moveTwo[0]!.id) > BigInt(moveOne[0]!.id))
      expect(numbers.indexOf(2)).toBe(numbers.indexOf(1) - 1);
    else expect(numbers.indexOf(1)).toBe(numbers.indexOf(4) + 1);
    expect(
      (await eventRows(issueSchema.parse(answers[2].body).id)).map((event) => event.kind),
    ).toEqual(['created']);
  });

  it('runs a move and an edit of the same issue without a deadlock', async () => {
    const before = await flt(1);
    const lock = hold(
      sql`select 1 from issue where project_id = ${f.fleet.id}::uuid and number = 1 for no key update`,
    );
    await lock.ready;
    const edit = client(f.app, f.anna)
      .patch('/issues/FLT-1', {
        version: before.version,
        title: 'Sync stalls when the clock changes',
      })
      .then((r) => r);
    const move = client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: ['FLT-1'], after: 'FLT-3' })
      .then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const [edited, moved] = await Promise.all([edit, move]);
    expect([edited.status, moved.status]).toEqual([200, 200]);
    expect(issueSchema.parse(edited.body).version).toBe(before.version + 1);
    const after = await flt(1);
    expect(after.version).toBe(before.version + 1);
    expect(after.rank).not.toBe(before.rank);
  });

  it('refuses a role lowered while a move waits', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    const [events, audits] = [await eventCount(), await auditCount()];
    const lock = hold(projectRow('HRB'));
    await lock.ready;
    const move = client(f.app, f.piotr)
      .post('/projects/HRB/order', { keys: ['HRB-1'], after: 'HRB-2' })
      .then((r) => r);
    await untilWaiting(1);
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${f.piotr.userId} and scope_id = ${harbour}::uuid`,
    );
    lock.release();
    await lock.done;
    const answer = await move;
    expect(answer.status).toBe(403);
    expect(answer.body).toMatchObject({ code: 'forbidden' });
    expect([await eventCount(), await auditCount()]).toEqual([events, audits]);
  });

  it('refuses a move into a project made private while it waited', async () => {
    const [events, audits] = [await eventCount(), await auditCount()];
    const ranks = await rows(
      sql`select id, rank from issue where project_id = ${f.fleet.id}::uuid order by id`,
    );
    try {
      for (const write of [
        () =>
          client(f.app, f.piotr).post('/projects/FLT/order', { keys: ['FLT-1'], after: 'FLT-3' }),
        () => client(f.app, f.piotr).post('/projects/FLT/issues', { title: 'Sneaked in' }),
      ]) {
        const lock = hold(
          projectRow('FLT'),
          sql`update project set visibility = 'private' where key = 'FLT'`,
        );
        await lock.ready;
        const answer = write().then((r) => r);
        await untilWaiting(1);
        lock.release();
        await lock.done;
        const { status, body } = await answer;
        expect([status, body]).toEqual([404, missing]);
        await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
      }
      expect([await eventCount(), await auditCount()]).toEqual([events, audits]);
      expect(
        await rows(
          sql`select id, rank from issue where project_id = ${f.fleet.id}::uuid order by id`,
        ),
      ).toEqual(ranks);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });

  it('refuses every planning command in an archived project, and settles nothing in it', async () => {
    const as = client(f.app, f.anna);
    const arc = (
      await as.post('/projects', { key: 'ARC', name: 'Archive', template: 'simple' }).expect(201)
    ).body.id as string;
    for (const title of ['Old berth', 'Old tide']) await as.post('/projects/ARC/issues', { title });
    // A Simple project starts without sprints (0044); this one runs them, so its due sprint is read.
    await rows(sql`update project set sprints = true where id = ${arc}::uuid`);
    const due = await pastSprint(f, {
      number: 1,
      start: await day(-14),
      end: await day(-1),
      project: arc,
    });
    await rows(sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${arc}::uuid`);
    const archived = {
      statusCode: 409,
      code: 'project_archived',
      message: 'This project is archived.',
    };
    const [events, audits] = [await eventCount(), await auditCount()];
    // Archived while the first command waited for the lock: it reads the archive under the lock (decision 37).
    const lock = hold(
      projectRow('ARC'),
      sql`update project set archived_at = now() where key = 'ARC'`,
    );
    await lock.ready;
    const waiting = as
      .post('/projects/ARC/order', { keys: ['ARC-1'], after: 'ARC-2' })
      .then((r) => r);
    await untilWaiting(1);
    lock.release();
    await lock.done;
    const first = await waiting;
    expect([first.status, first.body]).toEqual([409, archived]);
    for (const [method, path, body] of [
      ['post', '/projects/ARC/order', { keys: ['ARC-1'], after: 'ARC-2' }],
      ['post', '/projects/ARC/sprints', {}],
      ['patch', '/projects/ARC/sprints/1', { version: 1, name: 'Renamed' }],
      ['post', '/projects/ARC/sprints/1/end', {}],
    ] as const) {
      const { status, body: answer } = await (method === 'post'
        ? as.post(path, body)
        : as.patch(path, body));
      expect([path, status, answer]).toEqual([path, 409, archived]);
    }
    // Reads still answer, and settle nothing: the due sprint stays open.
    const list = sprintListSchema.parse((await as.get('/projects/ARC/sprints').expect(200)).body);
    expect(list.sprints.map((s) => s.number)).toEqual([1]);
    expect(
      await one(
        sql<{
          ended: boolean;
        }>`select ended_at is not null as ended from sprint where id = ${due.id}::uuid`,
      ),
    ).toEqual({ ended: false });
    expect([await eventCount(), await auditCount()]).toEqual([events, audits]);

    // A Viewer is refused on the ability first, and that refusal is recorded, as M7 orders it (decision 37). Private, so the binding is all Piotr holds there.
    await rows(sql`update project set visibility = 'private' where key = 'ARC'`);
    await rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${f.piotr.userId}::uuid, 'project', ${arc}::uuid, 'Viewer' from organisation o`,
    );
    const viewer = client(f.app, f.piotr);
    for (const [request, action] of [
      [
        () => viewer.post('/projects/ARC/order', { keys: ['ARC-1'], after: 'ARC-2' }),
        'issue_updated',
      ],
      [() => viewer.post('/projects/ARC/sprints', {}), 'sprint_created'],
    ] as const) {
      const { status, body: answer } = await request();
      expect([status, answer.code]).toEqual([403, 'forbidden']);
      expect((await auditRows(action)).at(-1)).toMatchObject({
        actor_id: f.piotr.userId,
        outcome: 'denied',
      });
    }
  });

  it('settles once when two readers arrive together', async () => {
    const due = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    await rows(
      sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${f.fleet.id}::uuid and number in (3, 4)`,
    );
    const [events, ended] = [await eventCount(), (await auditRows('sprint_ended')).length];
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const reads = [1, 2].map(() =>
      client(f.app, f.anna)
        .get('/projects/FLT/sprints')
        .then((r) => r),
    );
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const [a, b] = await Promise.all(reads);
    expect([a?.status, b?.status]).toEqual([200, 200]);
    expect(sprintListSchema.parse(a?.body)).toEqual(sprintListSchema.parse(b?.body));
    expect((await eventCount()) - events).toBe(2);
    expect((await auditRows('sprint_ended')).length - ended).toBe(1);
  });

  it('ends a sprint and moves an issue into it in either order, and leaves no unfinished issue in an ended sprint', async () => {
    await planSprint(f, { startDate: await day(0) });
    const fifth = issueSchema.parse(
      (await client(f.app, f.anna).get('/issues/FLT-5').expect(200)).body,
    );
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const end = client(f.app, f.anna)
      .post('/projects/FLT/sprints/2/end')
      .then((r) => r);
    const move = client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: [fifth.key], sprint: 2 })
      .then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const [ended, moved] = await Promise.all([end, move]);
    expect(ended.status).toBe(200);
    expect([200, 409]).toContain(moved.status);
    if (moved.status === 409) expect(moved.body).toMatchObject({ code: 'sprint_ended' });
    expect(
      await rows(
        sql`select number from issue where project_id = ${f.fleet.id}::uuid and resolved_at is null and sprint_id = (select id from sprint where project_id = ${f.fleet.id}::uuid and number = 2)`,
      ),
    ).toEqual([]);
  });
});

describe('moving an issue closed while the move waited', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sync stalls' });
    await planSprint(f, { startDate: await day(0) });
    await client(f.app, f.anna)
      .post('/projects/FLT/order', { keys: ['FLT-1'], sprint: 1 })
      .expect(200);
  });
  afterAll(() => f?.app.close());

  // Decision 38: the move reads the issue under its row lock, so it sees the close it waited for.
  it.each([null, 2])(
    'refuses to move a done issue closed while the move waited (sprint %s)',
    async (sprint) => {
      if (sprint === 2) await planSprint(f);
      const issue = issueSchema.parse(
        (await client(f.app, f.anna).get('/issues/FLT-1').expect(200)).body,
      );
      if (issue.resolvedAt !== null) {
        // The case before closed it: reopen, so this case closes it again.
        await rows(
          sql`update issue set resolved_at = null, resolution = null, status_id = ${f.status('To do').id}::uuid, version = version + 1 where id = ${issue.id}::uuid`,
        );
      }
      const open = issueSchema.parse(
        (await client(f.app, f.anna).get('/issues/FLT-1').expect(200)).body,
      );
      const before = await one(
        sql<{
          sprint_id: string | null;
        }>`select sprint_id from issue where id = ${issue.id}::uuid`,
      );
      const events = await eventCount();
      const lock = hold(sql`select 1 from issue where id = ${issue.id}::uuid for no key update`);
      await lock.ready;
      const close = client(f.app, f.anna)
        .post('/issues/FLT-1/transition', {
          version: open.version,
          toStatusId: f.status('Done').id,
        })
        .then((r) => r);
      await untilWaiting(1);
      const move = client(f.app, f.anna)
        .post('/projects/FLT/order', { keys: ['FLT-1'], sprint })
        .then((r) => r);
      await untilWaiting(2);
      lock.release();
      await lock.done;
      const [closed, moved] = await Promise.all([close, move]);
      expect(closed.status).toBe(200);
      expect([moved.status, moved.body]).toEqual([
        422,
        expect.objectContaining({ fields: { keys: 'done' } }),
      ]);
      const after = await one(
        sql<{
          sprint_id: string | null;
          done: boolean;
        }>`select sprint_id, resolved_at is not null as done from issue where id = ${issue.id}::uuid`,
      );
      expect(after).toEqual({ sprint_id: before.sprint_id, done: true });
      // Only the close's own rows: the move wrote nothing.
      const written = (await eventRows(issue.id)).slice(-((await eventCount()) - events));
      expect(written.map((row) => row.kind)).toEqual(['transitioned']);
    },
  );
});
