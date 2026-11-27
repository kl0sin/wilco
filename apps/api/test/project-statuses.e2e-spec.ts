import { issueSchema, projectSettingsSchema, type ProjectSettings } from '@wilco/contracts';
import { generateKeyBetween } from 'fractional-indexing';
import { sql } from 'kysely';
import {
  TEST_MIGRATION_URL,
  auditRows,
  connect,
  eventRows,
  one,
  untilWaiting,
} from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('statuses and resolutions in project settings', () => {
  let f: Fleet;
  let current: ProjectSettings;
  let simTodo: string; // a status of another project
  const as = () => client(f.app, f.anna);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const statusId = (name: string) =>
    current.project.statuses.find((s) => s.name === name)?.id ?? '';
  const statusOf = (name: string) => current.project.statuses.find((s) => s.name === name);
  const read = async (key: string) =>
    issueSchema.parse((await as().get(`/issues/${key}`).expect(200)).body);
  const moveTo = async (key: string, toStatusId: string, resolution?: string) => {
    const { version: at } = await read(key);
    await as()
      .post(`/issues/${key}/transition`, {
        version: at,
        toStatusId,
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
  };

  beforeAll(async () => {
    f = await startFleet();
    await as().post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' }).expect(201);
    const sim = projectSettingsSchema.parse(
      (await as().get('/projects/SIM/settings').expect(200)).body,
    );
    simTodo = sim.project.statuses[0]?.id ?? '';
    current = await f.settings();
  });
  afterAll(() => f?.app.close());

  it('adds a status at the end, reachable from any status', async () => {
    expect(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Blocked',
            category: 'in_progress',
            color: 'st-done',
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ color: 'invalid_value' });
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Blocked',
            category: 'in_progress',
            color: 'st-readyqa',
          })
          .expect(200)
      ).body,
    );
    expect(current.project.statuses.at(-1)).toMatchObject({
      name: 'Blocked',
      category: 'in_progress',
      color: 'st-readyqa',
      resolutions: [],
    });
    expect(current.project.transitions.filter((t) => t.toStatusId === statusId('Blocked'))).toEqual(
      [expect.objectContaining({ fromStatusId: null, name: 'Blocked' })],
    );
    expect((await auditRows('status_added')).map((e) => e.details)).toEqual([
      { statusId: statusId('Blocked') },
    ]);
  });
  it('refuses a name another active status has, in any case', async () => {
    expect(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'blocked',
            category: 'todo',
            color: 'st-todo',
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ name: 'taken' });
    expect(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('Done')}`, {
            version: version(),
            name: 'CLOSED',
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ name: 'taken' });
  });
  it('keeps resolutions on done statuses only, each once, at most 20', async () => {
    const add = (body: object) =>
      as().post('/projects/FLT/statuses', {
        version: version(),
        name: 'Parked',
        category: 'todo',
        color: 'st-todo',
        ...body,
      });
    expect((await add({ resolutions: ['Later'] }).expect(422)).body.fields).toEqual({
      resolutions: 'invalid_value',
    });
    const closed = statusId('Closed');
    const change = (resolutions: string[]) =>
      as().patch(`/projects/FLT/statuses/${closed}`, { version: version(), resolutions });
    expect((await change(['Duplicate', 'duplicate']).expect(422)).body.fields).toEqual({
      resolutions: 'taken',
    });
    expect(
      (await change(Array.from({ length: 21 }, (_, n) => `Reason ${n}`)).expect(422)).body.fields,
    ).toEqual({ resolutions: 'too_big' });
    expect(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('In QA')}`, {
            version: version(),
            resolutions: ['Passed'],
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ resolutions: 'invalid_value' });
    parsed((await change(["Won't do", 'Duplicate', 'Cannot reproduce']).expect(200)).body);
    expect(statusOf('Closed')?.resolutions).toEqual(["Won't do", 'Duplicate', 'Cannot reproduce']);
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({
      statusId: closed,
      fields: ['resolutions'],
    });
  });
  it('renames a status, keeps its transitions named after it, and old history keeps the old name', async () => {
    const issue = await createIssue(f, { title: 'Battery drains overnight' });
    await as()
      .post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: statusId('In QA') })
      .expect(200);
    parsed(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('In QA')}`, {
            version: version(),
            name: 'Testing',
          })
          .expect(200)
      ).body,
    );
    expect(
      current.project.transitions
        .filter((t) => t.toStatusId === statusId('Testing'))
        .map((t) => t.name),
    ).toEqual(['Testing']);
    expect((await eventRows(issue.id)).at(-1)?.new_display).toBe('In QA');
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({
      statusId: statusId('Testing'),
      fields: ['name'],
    });
  });
  it('renames a status to its own name in another case', async () => {
    parsed(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('Testing')}`, {
            version: version(),
            name: 'testing',
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('testing')}`, {
            version: version(),
            name: 'Testing',
          })
          .expect(200)
      ).body,
    );
    expect(statusOf('Testing')).toBeDefined();
    // The database lower-cases a final sigma as σ, JavaScript as ς: the clash check is the database's alone, and leaves out the status itself.
    for (const [from, to] of [
      ['Testing', 'ΑΣ'],
      ['ΑΣ', 'ασ'],
      ['ασ', 'Testing'],
    ] as const)
      parsed(
        (
          await as()
            .patch(`/projects/FLT/statuses/${statusId(from)}`, { version: version(), name: to })
            .expect(200)
        ).body,
      );
  });
  it('refuses a category change while issues use the status, and allows it when none do', async () => {
    expect(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('Testing')}`, {
            version: version(),
            category: 'done',
          })
          .expect(409)
      ).body,
    ).toEqual({ statusCode: 409, code: 'status_in_use', message: 'Issues use this status.' });
    parsed(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('Blocked')}`, {
            version: version(),
            category: 'todo',
          })
          .expect(200)
      ).body,
    );
    // Its colour did not fit the new category: it took the category's first (decision 14).
    expect(statusOf('Blocked')?.color).toBe('st-todo');
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({
      statusId: statusId('Blocked'),
      fields: ['color', 'category'],
    });
  });
  it('refuses a colour that does not fit the category, sent alone or with a category', async () => {
    const change = (body: object) =>
      as().patch(`/projects/FLT/statuses/${statusId('Blocked')}`, { version: version(), ...body });
    expect((await change({ color: 'st-progress' }).expect(422)).body.fields).toEqual({
      color: 'invalid_value',
    });
    expect(
      (await change({ category: 'in_progress', color: 'st-todo' }).expect(422)).body.fields,
    ).toEqual({ color: 'invalid_value' });
    parsed((await change({ color: 'st-reopened' }).expect(200)).body);
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({
      statusId: statusId('Blocked'),
      fields: ['color'],
    });
  });
  it('clears the resolutions of a done status that leaves done', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Rejected',
            category: 'done',
            color: 'st-closed',
            resolutions: ['Out of scope'],
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as()
          .patch(`/projects/FLT/statuses/${statusId('Rejected')}`, {
            version: version(),
            category: 'in_progress',
          })
          .expect(200)
      ).body,
    );
    expect(statusOf('Rejected')).toMatchObject({
      category: 'in_progress',
      color: 'st-progress',
      resolutions: [],
    });
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({
      statusId: statusId('Rejected'),
      fields: ['color', 'category', 'resolutions'],
    });
  });
  it('keeps one active status in each category', async () => {
    // Simple: one per category. A project made from it cannot lose any of its three by retire or by category.
    const sim = projectSettingsSchema.parse(
      (await as().get('/projects/SIM/settings').expect(200)).body,
    );
    const [todo, progress] = sim.project.statuses;
    expect(
      (
        await as()
          .post(`/projects/SIM/statuses/${todo?.id}/retire`, { version: sim.project.configVersion })
          .expect(409)
      ).body,
    ).toEqual({
      statusCode: 409,
      code: 'last_status_in_category',
      message: 'A project keeps at least one status in each category.',
    });
    expect(
      (
        await as()
          .patch(`/projects/SIM/statuses/${progress?.id}`, {
            version: sim.project.configVersion,
            category: 'todo',
          })
          .expect(409)
      ).body.code,
    ).toBe('last_status_in_category');
  });
  it('retires a status, moving its issues to a done status with the resolution chosen, a history row each under one request', async () => {
    const a = await createIssue(f, { title: 'Sync stalls' });
    await as()
      .post(`/issues/${a.key}/transition`, { version: 1, toStatusId: statusId('Testing') })
      .expect(200);
    const retire = (body: object) =>
      as().post(`/projects/FLT/statuses/${statusId('Testing')}/retire`, {
        version: version(),
        moveTo: statusId('Closed'),
        ...body,
      });
    expect((await retire({}).expect(422)).body.fields).toEqual({ resolution: 'required' });
    expect((await retire({ resolution: 'Fixed' }).expect(422)).body.fields).toEqual({
      resolution: 'invalid_value',
    });
    expect((await retire({ resolution: 'duplicate' }).expect(422)).body.fields).toEqual({
      resolution: 'invalid_value',
    });
    const testing = statusId('Testing');
    // Done reachable only from Testing: a transition from the status, which the retire must delete too.
    parsed(
      (
        await as()
          .put('/projects/FLT/workflow', {
            version: version(),
            targets: current.project.statuses.map((st) => ({
              toStatusId: st.id,
              from: st.id === statusId('Done') ? [testing] : 'any',
            })),
          })
          .expect(200)
      ).body,
    );
    parsed((await retire({ resolution: 'Duplicate' }).expect(200)).body);
    const moved = await read(a.key);
    expect(moved).toMatchObject({
      status: { name: 'Closed' },
      resolution: 'Duplicate',
      version: 3,
    });
    expect(moved.resolvedAt).not.toBeNull();
    const [entry] = (await auditRows('status_retired')).slice(-1);
    // Battery drains overnight, in it since the rename, moved too.
    expect(entry?.details).toEqual({
      statusId: testing,
      movedTo: statusId('Closed'),
      issuesMoved: 2,
    });
    const rowsOfA = (await eventRows(a.id)).slice(-2);
    expect(
      rowsOfA.map((r) => [
        r.kind,
        r.field_key,
        r.old_value,
        r.new_value,
        r.old_display,
        r.new_display,
        r.request_id,
      ]),
    ).toEqual([
      [
        'transitioned',
        'status',
        testing,
        statusId('Closed'),
        'Testing',
        'Closed',
        entry?.request_id,
      ],
      ['field_changed', 'resolution', null, 'Duplicate', null, 'Duplicate', entry?.request_id],
    ]);
    expect(rowsOfA[0]?.meta).toEqual({ reason: 'status_retired' });
    // Its transitions went with it, to and from it.
    expect(
      (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from workflow_transition where from_status_id = ${testing} or to_status_id = ${testing}`,
        )
      ).n,
    ).toBe(0);
    expect(
      current.project.transitions.some(
        (t) => t.toStatusId === testing || t.fromStatusId === testing,
      ),
    ).toBe(false);
    expect(current.project.statuses.some((s) => s.id === testing)).toBe(false);
  });
  it('keeps the resolved time of issues moved between two done statuses', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Shipped',
            category: 'done',
            color: 'st-done',
          })
          .expect(200)
      ).body,
    );
    const c = await createIssue(f, { title: 'Map tiles blur' });
    await moveTo(c.key, statusId('Shipped'));
    const before = await read(c.key);
    parsed(
      (
        await as()
          .post(`/projects/FLT/statuses/${statusId('Shipped')}/retire`, {
            version: version(),
            moveTo: statusId('Closed'),
            resolution: "Won't do",
          })
          .expect(200)
      ).body,
    );
    const after = await read(c.key);
    expect([after.status.name, after.resolution, after.resolvedAt]).toEqual([
      'Closed',
      "Won't do",
      before.resolvedAt,
    ]);
  });
  it('clears the resolution and the resolved time of issues moved out of done to an open status', async () => {
    const b = await createIssue(f, { title: 'Wrong totals' });
    await moveTo(b.key, statusId('Closed'), 'Duplicate');
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Shipped',
            category: 'done',
            color: 'st-done',
          })
          .expect(200)
      ).body,
    );
    parsed(
      (
        await as()
          .post(`/projects/FLT/statuses/${statusId('Closed')}/retire`, {
            version: version(),
            moveTo: statusId('In progress'),
          })
          .expect(200)
      ).body,
    );
    expect(await read(b.key)).toMatchObject({
      status: { name: 'In progress' },
      resolution: null,
      resolvedAt: null,
    });
    const rows = (await eventRows(b.id)).slice(-2);
    expect(rows.map((r) => [r.kind, r.old_display, r.new_display])).toEqual([
      ['transitioned', 'Closed', 'In progress'],
      ['field_changed', 'Duplicate', null],
    ]);
  });
  it('moves every issue that was in the status when it is retired, also one created while the retire waited', async () => {
    // A create holds the project FOR NO KEY UPDATE; the retire waits for it, then moves the new issue too.
    // A valid rank after the project's highest ('zz' is not a valid fractional-indexing key: every later create would throw on it).
    const top = await one(
      sql<{
        rank: string;
      }>`select rank from issue where project_id = ${f.fleet.id} order by rank collate "C" desc limit 1`,
    );
    const rank = generateKeyBetween(top.rank, null);
    const reopened = statusId('Reopened');
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    let retire: PromiseLike<{ status: number; body: unknown }> | undefined;
    try {
      await sql`select id from project where key = 'FLT' for no key update`.execute(trx);
      retire = Promise.resolve(
        as().post(`/projects/FLT/statuses/${reopened}/retire`, {
          version: version(),
          moveTo: statusId('To do'),
        }),
      );
      await untilWaiting(1);
      await sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) select ${f.fleet.id}, next_issue_number, ${f.type('Task').id}, ${reopened}, 'Made while waiting', ${f.anna.userId}, ${rank} from project where key = 'FLT'`.execute(
        trx,
      );
      await sql`update project set next_issue_number = next_issue_number + 1 where key = 'FLT'`.execute(
        trx,
      );
      await trx.commit().execute();
      const answer = await retire;
      expect(answer.status).toBe(200);
      parsed(answer.body);
    } finally {
      await db.destroy();
    }
    expect(
      (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from issue where status_id = ${reopened} and deleted_at is null`,
        )
      ).n,
    ).toBe(0);
    expect((await auditRows('status_retired')).at(-1)?.details).toEqual({
      statusId: reopened,
      movedTo: statusId('To do'),
      issuesMoved: 1,
    });
  });
  it('reorders statuses and the default for new issues follows the first to-do status', async () => {
    const ids = current.project.statuses.map((s) => s.id);
    const blocked = statusId('Blocked');
    const order = [blocked, ...ids.filter((id) => id !== blocked)];
    parsed(
      (
        await as()
          .put('/projects/FLT/statuses/order', { version: version(), ids: order })
          .expect(200)
      ).body,
    );
    expect(current.project.statuses.map((s) => s.id)).toEqual(order);
    expect((await auditRows('statuses_reordered')).map((e) => e.details)).toEqual([{}]);
    expect((await createIssue(f, { title: 'Starts blocked' })).status.name).toBe('Blocked');
    expect(
      (
        await as()
          .put('/projects/FLT/statuses/order', { version: version(), ids: [...order, simTodo] })
          .expect(422)
      ).body.fields,
    ).toEqual({ ids: 'invalid_value' });
  });
  it('refuses a retire into a retired status, into itself, without a destination when in use', async () => {
    const reopened = f.status('Reopened').id; // retired above
    const retire = (body: object) =>
      as().post(`/projects/FLT/statuses/${statusId('Blocked')}/retire`, {
        version: version(),
        ...body,
      });
    expect((await retire({}).expect(422)).body.fields).toEqual({ moveTo: 'required' });
    expect((await retire({ moveTo: statusId('Blocked') }).expect(422)).body.fields).toEqual({
      moveTo: 'invalid_value',
    });
    // The path id in upper case is the same status: still a retire into itself.
    expect(
      (
        await as()
          .post(`/projects/FLT/statuses/${statusId('Blocked').toUpperCase()}/retire`, {
            version: version(),
            moveTo: statusId('Blocked'),
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ moveTo: 'invalid_value' });
    expect((await retire({ moveTo: reopened }).expect(422)).body.fields).toEqual({
      moveTo: 'unknown',
    });
    expect((await retire({ moveTo: simTodo }).expect(422)).body.fields).toEqual({
      moveTo: 'unknown',
    });
    // A resolution only with a destination that asks for one.
    expect(
      (await retire({ moveTo: statusId('To do'), resolution: 'Duplicate' }).expect(422)).body
        .fields,
    ).toEqual({
      resolution: 'invalid_value',
    });
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Idle',
            category: 'todo',
            color: 'st-todo',
          })
          .expect(200)
      ).body,
    );
    expect(
      (
        await as()
          .post(`/projects/FLT/statuses/${statusId('Idle')}/retire`, {
            version: version(),
            resolution: 'Duplicate',
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ resolution: 'invalid_value' });
    const idle = statusId('Idle');
    parsed(
      (await as().post(`/projects/FLT/statuses/${idle}/retire`, { version: version() }).expect(200))
        .body,
    );
    expect((await auditRows('status_retired')).at(-1)?.details).toEqual({
      statusId: idle,
      movedTo: null,
      issuesMoved: 0,
    });
  });
  it('answers 404 for a status of another project or a retired one', async () => {
    for (const id of [simTodo, f.status('Reopened').id]) {
      expect(
        (
          await as()
            .patch(`/projects/FLT/statuses/${id}`, { version: version(), name: 'Back' })
            .expect(404)
        ).body,
      ).toEqual({ statusCode: 404, code: 'status_not_found', message: 'Status not found' });
      expect(
        (await as().post(`/projects/FLT/statuses/${id}/retire`, { version: version() }).expect(404))
          .body.code,
      ).toBe('status_not_found');
    }
    await as()
      .patch('/projects/FLT/statuses/not-a-uuid', { version: version(), name: 'X' })
      .expect(400);
  });
  // Last: it fills the project.
  it('refuses a 101st active status', async () => {
    for (let n = current.project.statuses.length; n < 100; n += 1)
      parsed(
        (
          await as()
            .post('/projects/FLT/statuses', {
              version: version(),
              name: `Stage ${n}`,
              category: 'in_progress',
              color: 'st-review',
            })
            .expect(200)
        ).body,
      );
    expect(current.project.statuses).toHaveLength(100);
    expect(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'One more',
            category: 'todo',
            color: 'st-todo',
          })
          .expect(409)
      ).body,
    ).toEqual({
      statusCode: 409,
      code: 'too_many',
      message: 'A project has at most 100 statuses.',
    });
  });
});
