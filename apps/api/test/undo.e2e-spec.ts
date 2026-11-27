import {
  boardMovedSchema,
  type Issue,
  orderPlacedSchema,
  type UndoMove,
  undoneSchema,
} from '@wilco/contracts';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import type { DB } from '../src/db/db.types.js';
import { cardSignals } from '../src/issues/board-cards.js';
import { rebalance } from '../src/issues/rank.js';
import {
  auditRows,
  connect,
  eventRows,
  one,
  rows,
  TEST_APP_URL,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import {
  createIssue,
  day,
  type Fleet,
  moveCard,
  pastSprint,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedLink } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Holds a row lock in a transaction of the test's own until `release` is called, then runs `then` in it before the commit (board-races' helper).
function hold(statement: RawBuilder<unknown>, ...then: RawBuilder<unknown>[]) {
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
      for (const step of then) await step.execute(trx);
    })
    .finally(() => db.destroy());
  return { ready, release, done };
}

const projectRow = (key = 'FLT') => sql`select 1 from project where key = ${key} for no key update`;

// One fleet per block, with the helpers every block uses.
function undoFleet() {
  const t = {} as {
    f: Fleet;
    id(name: string): string;
    numberOf(key: string): number;
    issue(title: string): Promise<Issue>;
    state(key: string): Promise<{
      id: string;
      status_id: string;
      resolution: string | null;
      resolved_at: string | null;
      sprint_id: string | null;
      version: number;
      updated_at: string;
    }>;
    order(): Promise<number[]>;
    drop(body: object, who?: Person): Promise<string | null>;
    place(body: object, who?: Person): Promise<string | null>;
    undo(body: UndoMove, who?: Person): ReturnType<ReturnType<typeof client>['post']>;
    written(): Promise<number>;
  };
  beforeAll(async () => {
    t.f = await startFleet();
  });
  afterAll(() => t.f?.app.close());
  t.id = (name) => t.f.status(name).id;
  t.numberOf = (key) => Number(key.split('-')[1]);
  t.issue = (title) => createIssue(t.f, { title });
  t.state = (key) =>
    one(
      sql<{
        id: string;
        status_id: string;
        resolution: string | null;
        resolved_at: string | null;
        sprint_id: string | null;
        version: number;
        updated_at: string;
      }>`select id, status_id, resolution, resolved_at::text as resolved_at, sprint_id, version, updated_at::text as updated_at from issue where project_id = ${t.f.fleet.id}::uuid and number = ${t.numberOf(key)}`,
    );
  // The project's one order, every row (deleted ones too): the board's columns and the backlog's lists are filters of it.
  t.order = async () =>
    (
      await rows(
        sql<{
          number: number;
        }>`select number from issue where project_id = ${t.f.fleet.id}::uuid order by rank`,
      )
    ).map((row) => row.number);
  t.drop = async (body, who = t.f.anna) =>
    boardMovedSchema.parse((await moveCard(t.f, body, who).expect(200)).body).move;
  t.place = async (body, who = t.f.anna) =>
    orderPlacedSchema.parse(
      (await client(t.f.app, who).post('/projects/FLT/order', body).expect(200)).body,
    ).move;
  t.undo = (body, who = t.f.anna) => client(t.f.app, who).post('/projects/FLT/undo', body);
  t.written = async () => (await eventRows()).length;
  return t;
}

describe('Undo puts every move back exactly', () => {
  const t = undoFleet();
  let anchor: Issue;

  beforeAll(async () => {
    anchor = await t.issue('Anchor in Code review');
    await t.drop({
      key: anchor.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('Code review'),
    });
  });

  // The issue's status, resolution, closing time and list, and the whole order, before the move equal those after its Undo.
  async function putsBack(key: string, move: () => Promise<string | null>) {
    const { version: _v, updated_at: _u, ...before } = await t.state(key);
    const order = await t.order();
    const ref = await move();
    expect(ref).toMatch(UUID);
    const changed = await t.state(key);
    expect([changed.status_id, changed.sprint_id, await t.order()]).not.toEqual([
      before.status_id,
      before.sprint_id,
      order,
    ]);
    const { body } = await t.undo({ key, move: ref ?? '' }).expect(200);
    const { version: _v2, updated_at: _u2, ...after } = await t.state(key);
    expect(after).toEqual(before);
    expect(await t.order()).toEqual(order);
    return { ref, body: undoneSchema.parse(body) };
  }

  it('a drop next to a card in another column, with the rows it writes', async () => {
    const [a, b] = [await t.issue('Sync stalls'), await t.issue('Crew switcher')];
    await t.issue('Read-only tokens');
    const before = await t.state(a.key);
    const { ref, body } = await putsBack(a.key, () =>
      t.drop({
        key: a.key,
        fromStatusId: t.id('To do'),
        toStatusId: t.id('Code review'),
        before: anchor.key,
      }),
    );
    expect(body).toMatchObject({
      key: a.key,
      status: { name: 'To do' },
      resolution: null,
      sprint: null,
      version: before.version + 2,
      lastChange: { kind: 'transitioned', newDisplay: 'To do', actor: { id: t.f.anna.userId } },
    });
    const events = await eventRows(a.id);
    const move = events.filter((row) => row.request_id === ref);
    const undone = events.filter((row) => (row.meta as { undoes?: string }).undoes === ref);
    expect(move.map((row) => [row.kind, row.field_key])).toEqual([
      ['transitioned', 'status'],
      ['field_changed', 'rank'],
    ]);
    // The move recorded the rows it sat between in the whole order: the anchor (now in Code review) and the next card.
    expect(move[1]?.meta).toEqual({ between: { low: anchor.id, high: b.id } });
    expect(undone.map((row) => [row.kind, row.field_key, row.new_display])).toEqual([
      ['field_changed', 'rank', 'back where it was'],
      ['transitioned', 'status', 'To do'],
    ]);
    expect(new Set(undone.map((row) => row.request_id)).size).toBe(1);
    expect(undone[0]?.request_id).not.toBe(ref);
    // History is only added to: the move's rows are still there, unchanged.
    expect(events.slice(0, events.length - 2)).toEqual(
      (await eventRows(a.id)).slice(0, events.length - 2),
    );
  });

  it('a reorder within a column, which changes no version and no updated_at', async () => {
    const [a, b] = [await t.issue('Photo upload'), await t.issue('Offline tiles')];
    const before = await t.state(b.key);
    await putsBack(b.key, () =>
      t.drop({
        key: b.key,
        fromStatusId: t.id('To do'),
        toStatusId: t.id('To do'),
        before: a.key,
      }),
    );
    const after = await t.state(b.key);
    expect([after.version, after.updated_at]).toEqual([before.version, before.updated_at]);
  });

  it('a drop into a column without a place', async () => {
    const a = await t.issue('Dark map style');
    await putsBack(a.key, () =>
      t.drop({ key: a.key, fromStatusId: t.id('To do'), toStatusId: t.id('Ready for QA') }),
    );
  });

  it('a drop through the move panel with a resolution, into done', async () => {
    const a = await t.issue('Duplicate of the tiles');
    await putsBack(a.key, () =>
      t.drop({
        key: a.key,
        fromStatusId: t.id('To do'),
        toStatusId: t.id('Closed'),
        resolution: 'Duplicate',
        note: 'Same as the tiles',
      }),
    );
  });

  it('a drop onto the folded Done, and between two done statuses', async () => {
    const a = await t.issue('Done by a drop');
    await putsBack(a.key, () =>
      t.drop({ key: a.key, fromStatusId: t.id('To do'), toStatusId: t.id('Done') }),
    );
    await t.drop({ key: a.key, fromStatusId: t.id('To do'), toStatusId: t.id('Done') });
    await putsBack(a.key, () =>
      t.drop({
        key: a.key,
        fromStatusId: t.id('Done'),
        toStatusId: t.id('Closed'),
        resolution: "Won't do",
      }),
    );
  });

  it('a drop out of done, with its closing time to the microsecond', async () => {
    const a = await t.issue('Reopened after review');
    await t.drop({
      key: a.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('Closed'),
      resolution: 'No repro',
    });
    await rows(
      sql`update issue set resolved_at = '2026-11-20 10:11:12.345678+00' where id = ${a.id}::uuid`,
    );
    const resolvedAt = (await t.state(a.key)).resolved_at;
    await putsBack(a.key, () =>
      t.drop({
        key: a.key,
        fromStatusId: t.id('Closed'),
        toStatusId: t.id('Code review'),
        before: anchor.key,
      }),
    );
    expect((await t.state(a.key)).resolved_at).toBe(resolvedAt);
    const left = (await eventRows(a.id)).find(
      (row) => row.kind === 'transitioned' && row.new_display === 'Code review',
    );
    expect(left?.meta).toEqual({ resolvedAt });
  });

  it('a backlog reorder, into a sprint, out of one, between sprints, out of an ended sprint', async () => {
    await planSprint(t.f, { startDate: await day(0) });
    await planSprint(t.f);
    const [a, b] = [await t.issue('Plan the berth'), await t.issue('Tide table')];
    await putsBack(b.key, () => t.place({ keys: [b.key], before: a.key }));
    const { ref } = await putsBack(a.key, () => t.place({ keys: [a.key], sprint: 1, at: 'top' }));
    // The undo's sprint row and rank row both name the move they undo.
    expect(
      (await eventRows(a.id))
        .filter((row) => (row.meta as { undoes?: string }).undoes === ref)
        .map((row) => row.field_key),
    ).toEqual(['sprint', 'rank']);
    await t.place({ keys: [a.key], sprint: 1, at: 'top' });
    await putsBack(a.key, () => t.place({ keys: [a.key], sprint: null, at: 'bottom' }));
    await putsBack(a.key, () => t.place({ keys: [a.key], sprint: 2, after: b.key }));
    const ended = await pastSprint(t.f, {
      number: 90,
      start: await day(-40),
      end: await day(-30),
      ended: true,
    });
    await rows(sql`update issue set sprint_id = ${ended.id}::uuid where id = ${b.id}::uuid`);
    await putsBack(b.key, () => t.place({ keys: [b.key], sprint: 2, at: 'bottom' }));
    expect((await t.state(b.key)).sprint_id).toBe(ended.id);
  });

  it('the newest issue, moved and then followed by issues others filed, goes back before them', async () => {
    const planned = await t.issue('Already in Sprint 2');
    await t.place({ keys: [planned.key], sprint: 2, at: 'top' });
    const newest = async (move: (key: string) => Promise<string | null>) => {
      const c = await t.issue('Filed and planned at once');
      const { version: _v, updated_at: _u, ...before } = await t.state(c.key);
      const order = await t.order();
      const ref = (await move(c.key)) ?? '';
      // The move took it from the end of the whole order to a place before another row.
      expect(
        (await eventRows(c.id)).find((row) => row.request_id === ref && row.field_key === 'rank')
          ?.meta,
      ).toMatchObject({ between: { high: null } });
      const filed = await createIssue(t.f, { title: 'Filed by Piotr meanwhile' }, t.f.piotr);
      await t.undo({ key: c.key, move: ref }).expect(200);
      const { version: _v2, updated_at: _u2, ...after } = await t.state(c.key);
      expect(after).toEqual(before);
      expect(await t.order()).toEqual([...order, t.numberOf(filed.key)]);
    };
    await newest((key) => t.place({ keys: [key], sprint: 2, at: 'top' }));
    await newest((key) =>
      t.drop({
        key,
        fromStatusId: t.id('To do'),
        toStatusId: t.id('Code review'),
        before: anchor.key,
      }),
    );
    // An issue filed since and then moved has a place somebody chose: it still refuses.
    const c = await t.issue('Planned, then a filed issue moved');
    const ref = (await t.place({ keys: [c.key], sprint: 2, at: 'top' })) ?? '';
    const filed = await createIssue(t.f, { title: 'Filed and moved' }, t.f.piotr);
    const next = await createIssue(t.f, { title: 'Filed after it' }, t.f.piotr);
    await t.place({ keys: [filed.key], after: next.key }, t.f.piotr);
    const { body } = await t.undo({ key: c.key, move: ref }).expect(409);
    expect(body).toMatchObject({ code: 'place_changed' });
  });

  it('a move whose key rewrites the whole order, and one rewritten after the move', async () => {
    const [x, y, q] = [
      await t.issue('Long key low'),
      await t.issue('Long key high'),
      await t.issue('Moved into the narrow gap'),
    ];
    const { rank } = await one(
      sql<{
        rank: string;
      }>`select max(rank) as rank from issue where project_id = ${t.f.fleet.id}::uuid and id <> all(${[x.id, y.id, q.id]}::uuid[])`,
    );
    await rows(sql`update issue set rank = ${`${rank}${'V'.repeat(63)}`} where id = ${x.id}::uuid`);
    await rows(
      sql`update issue set rank = ${`${rank}${'V'.repeat(62)}W`} where id = ${y.id}::uuid`,
    );
    await rows(sql`update issue set rank = ${`${rank}X`} where id = ${q.id}::uuid`);
    await putsBack(q.key, () => t.place({ keys: [q.key], before: y.key }));
    const long = await one(
      sql<{
        n: number;
      }>`select max(length(rank))::int as n from issue where project_id = ${t.f.fleet.id}::uuid`,
    );
    expect(long.n).toBeLessThan(64);
    const order = await t.order();
    const ref = await t.place({ keys: [q.key], before: x.key });
    const db = connect(TEST_MIGRATION_URL) as Kysely<DB>;
    try {
      await rebalance(db, t.f.fleet.id);
    } finally {
      await db.destroy();
    }
    await t.undo({ key: q.key, move: ref ?? '' }).expect(200);
    expect(await t.order()).toEqual(order);
  });

  it('a transition from the issue page and one through MCP', async () => {
    const a = await t.issue('Moved on its page');
    const before = await t.state(a.key);
    const moved = await client(t.f.app, t.f.anna)
      .post(`/issues/${a.key}/transition`, { version: before.version, toStatusId: t.id('In QA') })
      .expect(200);
    await t.undo({ key: a.key, move: moved.headers['x-request-id'] as string }).expect(200);
    expect((await t.state(a.key)).status_id).toBe(before.status_id);

    const mcp = await mcpClient(
      t.f.app,
      (await tokenFor(t.f.app, t.f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      const { version } = await t.state(a.key);
      const answer = await callTool(mcp, 'transition_issue', {
        key: a.key,
        version,
        to: 'In progress',
      });
      expect(answer.isError).toBe(false);
    } finally {
      await mcp.close();
    }
    const last = (await eventRows(a.id)).at(-1);
    expect(last?.via).toBe('mcp');
    await t.undo({ key: a.key, move: last?.request_id ?? '' }).expect(200);
    expect((await t.state(a.key)).status_id).toBe(before.status_id);
  });

  it('answers the same undo again without writing, also after a later move', async () => {
    const a = await t.issue('Undone twice');
    const ref = await t.drop({
      key: a.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('In QA'),
    });
    const first = (await t.undo({ key: a.key, move: ref ?? '' }).expect(200)).body;
    const seen = await t.written();
    expect((await t.undo({ key: a.key, move: ref ?? '' }).expect(200)).body).toEqual(first);
    expect(await t.written()).toBe(seen);
    await t.drop(
      { key: a.key, fromStatusId: t.id('To do'), toStatusId: t.id('In progress') },
      t.f.piotr,
    );
    const after = await t.written();
    const again = undoneSchema.parse(
      (await t.undo({ key: a.key, move: ref ?? '' }).expect(200)).body,
    );
    expect(again.status.name).toBe('In progress');
    expect(await t.written()).toBe(after);
  });

  it('an undo of an undo is a move like any other', async () => {
    const [a] = [await t.issue('Back and forth'), await t.issue('Its neighbour')];
    const order = await t.order();
    const ref = await t.drop({
      key: a.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('Code review'),
      before: anchor.key,
    });
    const moved = await t.order();
    await t.undo({ key: a.key, move: ref ?? '' }).expect(200);
    expect(await t.order()).toEqual(order);
    const back = (await eventRows(a.id)).at(-1)?.request_id ?? '';
    await t.undo({ key: a.key, move: back }).expect(200);
    expect(await t.order()).toEqual(moved);
    expect((await t.state(a.key)).status_id).toBe(t.id('Code review'));
  });

  it('names the earlier move when a repeat wrote nothing, and none when it wrote a new place', async () => {
    const [a, b] = [await t.issue('Dropped twice'), await t.issue('Second card of review')];
    await t.drop({ key: b.key, fromStatusId: t.id('To do'), toStatusId: t.id('Code review') });
    const body = { key: a.key, fromStatusId: t.id('To do'), toStatusId: t.id('Code review') };
    const ref = await t.drop({ ...body, after: anchor.key });
    expect(await t.drop({ ...body, after: anchor.key })).toBe(ref);
    expect(await t.drop({ ...body, after: b.key })).toBeNull();
    expect(
      await t.drop({
        key: a.key,
        fromStatusId: t.id('Code review'),
        toStatusId: t.id('Code review'),
        after: b.key,
      }),
    ).toBeNull();
  });

  it('answers no move for a block, and refuses its reference', async () => {
    const [a, b] = [await t.issue('Block one'), await t.issue('Block two')];
    expect(await t.place({ keys: [a.key, b.key], sprint: 1, at: 'top' })).toBeNull();
    const ref = (await eventRows(a.id)).at(-1)?.request_id ?? '';
    const seen = await t.written();
    expect((await t.undo({ key: a.key, move: ref }).expect(404)).body).toMatchObject({
      code: 'move_not_found',
    });
    // A block sent to a list without a place writes sprint rows only, and is no undoable move either.
    expect(await t.place({ keys: [a.key, b.key], sprint: 2 })).toBeNull();
    const sprintOnly = (await eventRows(b.id)).at(-1);
    expect(sprintOnly?.field_key).toBe('sprint');
    expect(
      (await t.undo({ key: b.key, move: sprintOnly?.request_id ?? '' }).expect(404)).body,
    ).toMatchObject({ code: 'move_not_found' });
    expect(await t.written()).toBe(seen + 2);
  });

  it('counts the days in the status from the undo, so the stuck flag goes', async () => {
    const a = await t.issue('Stuck in progress');
    await rows(
      sql`update issue set status_id = ${t.id('In progress')}::uuid, created_at = now() - interval '30 days' where id = ${a.id}::uuid`,
    );
    const db = connect(TEST_APP_URL) as Kysely<DB>;
    const stuck = async () =>
      (
        await cardSignals(db, {
          ids: [a.id],
          viewer: t.f.anna.userId,
          since: null,
          from: '9999-12-31',
          usual: new Map([[t.id('In progress'), { median: 1, stays: 10 }]]),
        })
      ).get(a.id)?.stuck ?? null;
    try {
      expect(await stuck()).toEqual({ days: 30, usualDays: 1 });
      const ref = await t.drop({
        key: a.key,
        fromStatusId: t.id('In progress'),
        toStatusId: t.id('Code review'),
      });
      await t.undo({ key: a.key, move: ref ?? '' }).expect(200);
      expect(await stuck()).toBeNull();
    } finally {
      await db.destroy();
    }
  });

  it('a start that only moved the status, through MCP', async () => {
    const a = await createIssue(t.f, {
      title: 'Started by its owner',
      assigneeId: t.f.anna.userId,
    });
    const mcp = await mcpClient(
      t.f.app,
      (await tokenFor(t.f.app, t.f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      expect((await callTool(mcp, 'start_issue', { key: a.key })).isError).toBe(false);
    } finally {
      await mcp.close();
    }
    const last = (await eventRows(a.id)).at(-1);
    expect([last?.kind, last?.via]).toEqual(['transitioned', 'mcp']);
    await t.undo({ key: a.key, move: last?.request_id ?? '' }).expect(200);
    expect((await t.state(a.key)).status_id).toBe(t.id('To do'));
  });

  it('a sprint ended early by a person carries issues, which is no move to undo', async () => {
    const carried = await rows(
      sql<{
        id: string;
      }>`select i.id from issue i join sprint s on s.id = i.sprint_id where s.project_id = ${t.f.fleet.id}::uuid and s.number = 1 and i.resolved_at is null and i.deleted_at is null`,
    );
    expect(carried).toHaveLength(1);
    await client(t.f.app, t.f.anna).post('/projects/FLT/sprints/1/end').expect(200);
    const row = (await eventRows(carried[0]?.id)).at(-1);
    expect([row?.field_key, row?.actor_id, row?.meta]).toEqual([
      'sprint',
      t.f.anna.userId,
      { sprintEnded: 1 },
    ]);
    const issue = await one(
      sql<{
        number: number;
      }>`select number from issue where id = ${carried[0]?.id}::uuid`,
    );
    const seen = await t.written();
    expect(
      (await t.undo({ key: `FLT-${issue.number}`, move: row?.request_id ?? '' }).expect(404)).body,
    ).toMatchObject({ code: 'move_not_found' });
    expect(await t.written()).toBe(seen);
  });
});

describe('Undo refuses what it cannot put back, and writes nothing', () => {
  const t = undoFleet();
  let x: Issue;
  let q: Issue;
  let y: Issue;
  let z: Issue;
  let anchor: Issue;

  // X, Q, Y, Z in To do; Anna drops Q into In progress before the anchor there, and Q sat between X and Y.
  async function scene(): Promise<string> {
    x = await t.issue('Left neighbour');
    q = await t.issue('Moved card');
    y = await t.issue('Right neighbour');
    z = await t.issue('Another card');
    return (
      (await t.drop({
        key: q.key,
        fromStatusId: t.id('To do'),
        toStatusId: t.id('In progress'),
        before: anchor.key,
      })) ?? ''
    );
  }
  async function refused(move: string, status: number, code: string, key = q.key) {
    const seen = await t.written();
    const order = await t.order();
    const named = key.startsWith('FLT-') && key !== 'FLT-999' ? key : q.key;
    const state = await t.state(named);
    const { body } = await t.undo({ key, move }).expect(status);
    expect(body).toMatchObject({ statusCode: status, code });
    expect(await t.written()).toBe(seen);
    expect(await t.order()).toEqual(order);
    expect(await t.state(named)).toEqual(state);
    return body as { message: string };
  }

  beforeAll(async () => {
    await planSprint(t.f, { startDate: await day(0) });
    await planSprint(t.f);
    anchor = await t.issue('Anchor in progress');
    await t.drop({
      key: anchor.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('In progress'),
    });
  });

  it('after the card was moved by someone else', async () => {
    const ref = await scene();
    await t.drop(
      { key: q.key, fromStatusId: t.id('In progress'), toStatusId: t.id('In QA') },
      t.f.piotr,
    );
    expect(await refused(ref, 409, 'moved_meanwhile')).toMatchObject({
      message: 'The issue was moved meanwhile.',
    });
  });

  it('after someone reordered the card alone', async () => {
    const x2 = await t.issue('A card above');
    const ref = await t.place({ keys: [x2.key], at: 'top', sprint: null });
    await t.place({ keys: [x2.key], at: 'bottom', sprint: null }, t.f.piotr);
    await refused(ref ?? '', 409, 'moved_meanwhile', x2.key);
  });

  it('after a neighbour moved, a card was dropped into the gap, or both neighbours moved as a block', async () => {
    let ref = await scene();
    await t.place({ keys: [x.key], at: 'top', sprint: null }, t.f.piotr);
    expect(await refused(ref, 409, 'place_changed')).toMatchObject({
      message: 'The order around its old place changed meanwhile.',
    });
    ref = await scene();
    await t.place({ keys: [z.key], after: x.key }, t.f.piotr);
    await refused(ref, 409, 'place_changed');
    ref = await scene();
    await t.place({ keys: [x.key, y.key], at: 'top', sprint: null }, t.f.piotr);
    await refused(ref, 409, 'place_changed');
    // An unrelated card created at the end, a neighbour's status changed without a place, and a comment, refuse nothing.
    ref = await scene();
    await t.issue('Created after the move');
    await t.drop({ key: x.key, fromStatusId: t.id('To do'), toStatusId: t.id('In QA') }, t.f.piotr);
    await client(t.f.app, t.f.piotr)
      .post(`/issues/${q.key}/comments`, { body: 'Picked this up' })
      .expect(201);
    await t.undo({ key: q.key, move: ref }).expect(200);
  });

  it('after an edit, a sprint settle, and an imported change that does not refuse', async () => {
    let ref = await scene();
    await client(t.f.app, t.f.piotr)
      .patch(`/issues/${q.key}`, { version: (await t.state(q.key)).version, title: 'Renamed' })
      .expect(200);
    expect(await refused(ref, 409, 'changed_meanwhile')).toMatchObject({
      message: 'The issue was edited meanwhile.',
    });

    const a = await t.issue('Carried over');
    ref = (await t.place({ keys: [a.key], sprint: 1, at: 'top' })) ?? '';
    await rows(
      sql`update sprint set start_date = ${await day(-3)}::date, end_date = ${await day(-1)}::date where project_id = ${t.f.fleet.id}::uuid and number = 1`,
    );
    await client(t.f.app, t.f.anna).get('/projects/FLT/sprints').expect(200);
    await refused(ref, 409, 'moved_meanwhile', a.key);

    ref = await scene();
    await rows(
      sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta, source, external_id, occurred_at)
        values (${q.id}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.anna.userId}::uuid, 'import', gen_random_uuid(), 'field_changed', 'priority', '"low"', '"high"', 'low', 'high', '{}', 'jira', 'JRA-1-late', now() - interval '1 year')`,
    );
    await t.undo({ key: q.key, move: ref }).expect(200);
  });

  it('a reference that is not the caller’s own move of this issue', async () => {
    let ref = await scene();
    await refused(ref, 404, 'move_not_found', x.key);
    await refused(ref, 404, 'issue_not_found', 'FLT-999');
    const piotrs = await t.drop(
      { key: z.key, fromStatusId: t.id('To do'), toStatusId: t.id('In QA') },
      t.f.piotr,
    );
    await refused(piotrs ?? '', 404, 'move_not_found', z.key);
    const edit = await client(t.f.app, t.f.anna)
      .patch(`/issues/${z.key}`, { version: (await t.state(z.key)).version, title: 'Edited' })
      .expect(200);
    await refused(edit.headers['x-request-id'] as string, 404, 'move_not_found', z.key);
    await refused('019aa0c0-0000-7000-8000-0000000000ff', 404, 'move_not_found');
    // An imported Jira transition of Anna's, under a request history shows.
    const imported = '019aa0c0-0000-7000-8000-0000000000ee';
    await rows(
      sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta, source, external_id)
        values (${q.id}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.anna.userId}::uuid, 'import', ${imported}::uuid, 'transitioned', 'status', ${JSON.stringify(t.id('In progress'))}::jsonb, ${JSON.stringify(t.id('To do'))}::jsonb, 'In progress', 'To do', '{}', 'jira', 'JRA-1-1')`,
    );
    await refused(imported, 404, 'move_not_found');
    // A key of another project is no card of this one.
    ref = await scene();
    await refused(ref, 404, 'issue_not_found', 'HRB-1');
  });

  it('the way back the workflow no longer allows, a retired status, a resolution no longer offered', async () => {
    let ref = await scene();
    const todo = t.id('To do');
    await rows(sql`delete from workflow_transition where to_status_id = ${todo}::uuid`);
    try {
      await refused(ref, 422, 'transition_not_allowed');
    } finally {
      await rows(
        sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${t.f.fleet.id}::uuid, null, ${todo}::uuid, 'To do')`,
      );
    }
    await t.undo({ key: q.key, move: ref }).expect(200);

    const reopened = t.id('Reopened');
    const a = await t.issue('From a retired status');
    await t.drop({ key: a.key, fromStatusId: todo, toStatusId: reopened });
    ref =
      (await t.drop({ key: a.key, fromStatusId: reopened, toStatusId: t.id('In progress') })) ?? '';
    await rows(sql`update status set retired_at = now() where id = ${reopened}::uuid`);
    try {
      await refused(ref, 422, 'transition_not_allowed', a.key);
    } finally {
      await rows(sql`update status set retired_at = null where id = ${reopened}::uuid`);
    }

    const closed = t.id('Closed');
    const b = await t.issue('Closed as a duplicate');
    await t.drop({ key: b.key, fromStatusId: todo, toStatusId: closed, resolution: 'Duplicate' });
    ref = (await t.drop({ key: b.key, fromStatusId: closed, toStatusId: todo })) ?? '';
    await rows(
      sql`update status set resolutions = array['Won''t do', 'No repro'] where id = ${closed}::uuid`,
    );
    try {
      await refused(ref, 422, 'resolution_invalid', b.key);
    } finally {
      await rows(
        sql`update status set resolutions = array['Duplicate', 'Won''t do', 'No repro'] where id = ${closed}::uuid`,
      );
    }
  });

  it('a move older than this change, which recorded neither its old place nor its closing time', async () => {
    const insert = (
      issue: string,
      request: string,
      kind: string,
      field: string,
      from: unknown,
      to: unknown,
    ) =>
      rows(
        sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value)
          values (${issue}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.anna.userId}::uuid, 'web', ${request}::uuid, ${kind}, ${field}, ${JSON.stringify(from)}::jsonb, ${JSON.stringify(to)}::jsonb)`,
      );
    const a = await t.issue('Reordered last week');
    const reordered = '019aa0c0-0000-7000-8000-0000000000c1';
    await insert(a.id, reordered, 'field_changed', 'rank', 'a0', 'a1');
    await refused(reordered, 404, 'move_not_found', a.key);

    const b = await t.issue('Reopened last week');
    await t.drop({ key: b.key, fromStatusId: t.id('To do'), toStatusId: t.id('Done') });
    const reopened = '019aa0c0-0000-7000-8000-0000000000c2';
    await rows(
      sql`update issue set status_id = ${t.id('To do')}::uuid, resolved_at = null where id = ${b.id}::uuid`,
    );
    await insert(b.id, reopened, 'transitioned', 'status', t.id('Done'), t.id('To do'));
    await refused(reopened, 404, 'move_not_found', b.key);
    expect((await t.state(b.key)).resolved_at).toBeNull();
  });

  it('rows no person’s single move writes: two of one kind, a resolution alone, a bulk move, an import', async () => {
    const todo = t.id('To do');
    const progress = t.id('In progress');
    // Each issue is put in In progress, with history rows of Anna's that would undo back to To do if trusted.
    const crafted = async (
      title: string,
      events: {
        kind: string;
        field: string;
        from: unknown;
        to: unknown;
        meta?: object;
        via?: string;
      }[],
    ) => {
      const a = await t.issue(title);
      await rows(sql`update issue set status_id = ${progress}::uuid where id = ${a.id}::uuid`);
      const request = (await one(sql<{ id: string }>`select uuidv7() as id`)).id;
      for (const e of events)
        await rows(
          sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value, meta)
            values (${a.id}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.anna.userId}::uuid, ${e.via ?? 'web'}, ${request}::uuid, ${e.kind}, ${e.field}, ${JSON.stringify(e.from)}::jsonb, ${JSON.stringify(e.to)}::jsonb, ${JSON.stringify(e.meta ?? {})}::jsonb)`,
        );
      await refused(request, 404, 'move_not_found', a.key);
    };
    const status = { kind: 'transitioned', field: 'status', from: todo, to: progress };
    await crafted('Two transitions in one request', [status, status]);
    await crafted('A resolution without a transition', [
      { kind: 'field_changed', field: 'resolution', from: null, to: 'Duplicate' },
    ]);
    await crafted('Moved off a retired status', [
      { ...status, meta: { reason: 'status retired' } },
    ]);
    await crafted('Imported without a source', [{ ...status, via: 'import' }]);
  });

  it('an old status that now asks for a resolution', async () => {
    const done = t.id('Done');
    const a = await t.issue('Done without a resolution');
    await t.drop({ key: a.key, fromStatusId: t.id('To do'), toStatusId: done });
    const ref =
      (await t.drop({ key: a.key, fromStatusId: done, toStatusId: t.id('In progress') })) ?? '';
    await rows(sql`update status set resolutions = array['Fixed'] where id = ${done}::uuid`);
    try {
      await refused(ref, 422, 'resolution_required', a.key);
    } finally {
      await rows(sql`update status set resolutions = '{}' where id = ${done}::uuid`);
    }
    await t.undo({ key: a.key, move: ref }).expect(200);
  });

  it('a sprint that has ended since, for a sprint move and for a done issue left in it', async () => {
    await planSprint(t.f);
    await planSprint(t.f);
    const sprints = await rows(
      sql<{
        id: string;
        number: number;
      }>`select id, number from sprint where project_id = ${t.f.fleet.id}::uuid and ended_at is null order by start_date`,
    );
    const [open, next] = sprints;
    const a = await t.issue('Planned twice');
    await t.place({ keys: [a.key], sprint: open?.number, at: 'top' });
    let ref = (await t.place({ keys: [a.key], sprint: next?.number, at: 'top' })) ?? '';
    const b = await t.issue('Closed in the sprint');
    await t.place({ keys: [b.key], sprint: open?.number, at: 'top' });
    const done = await t.drop({
      key: b.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('Done'),
    });
    await rows(sql`update sprint set ended_at = now() where id = ${open?.id}::uuid`);
    expect(await refused(ref, 409, 'sprint_ended', a.key)).toMatchObject({
      message: `Sprint ${open?.number} has ended.`,
    });
    ref = done ?? '';
    await refused(ref, 409, 'sprint_ended', b.key);
  });

  it('a role lowered to Viewer, a project made private, an archived project', async () => {
    const as = client(t.f.app, t.f.anna);
    await as
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as.post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    await as.put(`/projects/HRB/members/${t.f.piotr.userId}`, { role: 'Member' }).expect(200);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    const status = async (name: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`select id from status where project_id = ${harbour}::uuid and name = ${name}`,
        )
      ).id;
    const moved = boardMovedSchema.parse(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/board/move', {
            key: 'HRB-1',
            fromStatusId: await status('To do'),
            toStatusId: await status('In progress'),
          })
          .expect(200)
      ).body,
    );
    // And a reorder of his: a move with no transition, which only the right to update allows back.
    await as.post('/projects/HRB/issues', { title: 'Tide gauge' }).expect(201);
    const reordered = orderPlacedSchema.parse(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/order', { keys: ['HRB-1'], after: 'HRB-2' })
          .expect(200)
      ).body,
    );
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${t.f.piotr.userId}::uuid and scope_id = ${harbour}::uuid`,
    );
    const updates = (await auditRows('issue_updated')).length;
    expect(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/undo', { key: 'HRB-1', move: reordered.move })
          .expect(403)
      ).body,
    ).toMatchObject({ code: 'forbidden' });
    expect((await auditRows('issue_updated')).slice(updates)).toMatchObject([
      { outcome: 'denied', actor_id: t.f.piotr.userId, details: { key: 'HRB-1' } },
    ]);
    const denied = (await auditRows('issue_transitioned')).length;
    const seen = await t.written();
    expect(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/undo', { key: 'HRB-1', move: moved.move })
          .expect(403)
      ).body,
    ).toEqual({ statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' });
    expect(await t.written()).toBe(seen);
    expect((await auditRows('issue_transitioned')).slice(denied)).toMatchObject([
      { outcome: 'denied', actor_id: t.f.piotr.userId, details: { key: 'HRB-1' } },
    ]);
    await rows(
      sql`delete from role_binding where principal_id = ${t.f.piotr.userId}::uuid and scope_id = ${harbour}::uuid`,
    );
    expect(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/undo', { key: 'HRB-1', move: moved.move })
          .expect(404)
      ).body,
    ).toEqual({ statusCode: 404, code: 'project_not_found', message: 'Project not found' });

    const ref = await scene();
    await rows(sql`update project set archived_at = now() where key = 'FLT'`);
    try {
      await refused(ref, 409, 'project_archived');
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
    await t.undo({ key: q.key, move: ref }).expect(200);
  });
});

describe('Undo under concurrent writes', () => {
  const t = undoFleet();

  async function underLock(
    move: () => Promise<string | null>,
    key: string,
    ...change: RawBuilder<unknown>[]
  ) {
    const ref = (await move()) ?? '';
    const seen = await t.written();
    const lock = hold(projectRow(), ...change);
    await lock.ready;
    const answer = t.undo({ key, move: ref }).then((r) => r);
    await untilWaiting(1);
    lock.release();
    await lock.done;
    return { answer: await answer, seen };
  }

  it('waits for a transition holding only the issue row, and sees it', async () => {
    const c = await t.issue('Raced on the row');
    const ref =
      (await t.drop({ key: c.key, fromStatusId: t.id('To do'), toStatusId: t.id('In QA') })) ?? '';
    const lock = hold(
      sql`select 1 from issue where id = ${c.id}::uuid for no key update`,
      sql`update issue set status_id = ${t.id('In progress')}::uuid, version = version + 1 where id = ${c.id}::uuid`,
      sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value)
        values (${c.id}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.piotr.userId}::uuid, 'web', gen_random_uuid(), 'transitioned', 'status', ${JSON.stringify(t.id('In QA'))}::jsonb, ${JSON.stringify(t.id('In progress'))}::jsonb)`,
    );
    await lock.ready;
    const answer = t.undo({ key: c.key, move: ref }).then((r) => r);
    await untilWaiting(1);
    lock.release();
    await lock.done;
    const r = await answer;
    expect([r.status, r.body.code]).toEqual([409, 'moved_meanwhile']);
    expect((await t.state(c.key)).status_id).toBe(t.id('In progress'));
  });

  it('waits for the project made private, and answers as if it were never there', async () => {
    const c = await t.issue('Raced by privacy');
    const ref =
      (await t.drop(
        { key: c.key, fromStatusId: t.id('To do'), toStatusId: t.id('In QA') },
        t.f.piotr,
      )) ?? '';
    const seen = await t.written();
    const lock = hold(
      projectRow(),
      sql`update project set visibility = 'private' where key = 'FLT'`,
    );
    await lock.ready;
    const answer = t.undo({ key: c.key, move: ref }, t.f.piotr).then((r) => r);
    await untilWaiting(1);
    lock.release();
    await lock.done;
    try {
      const r = await answer;
      expect([r.status, r.body.code]).toEqual([404, 'project_not_found']);
      expect(await t.written()).toBe(seen);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });

  it('two undos at once on adjacent cards: one finds its gap gone, the other puts its card back', async () => {
    const [x, a, b, y] = [
      await t.issue('X'),
      await t.issue('A'),
      await t.issue('B'),
      await t.issue('Y'),
    ];
    const order = await t.order();
    const refA = (await t.place({ keys: [a.key], at: 'top', sprint: null })) ?? '';
    const refB = (await t.place({ keys: [b.key], at: 'top', sprint: null }, t.f.piotr)) ?? '';
    const lock = hold(projectRow());
    await lock.ready;
    const first = t.undo({ key: a.key, move: refA }).then((r) => r);
    const second = t.undo({ key: b.key, move: refB }, t.f.piotr).then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const [ra, rb] = [await first, await second];
    expect([ra.status, ra.body.code]).toEqual([409, 'place_changed']);
    expect(rb.status).toBe(200);
    const now = await t.order();
    // B is back between X and Y; A stays where Anna dropped it, at the top.
    expect(now.filter((n) => n !== t.numberOf(a.key))).toEqual(
      order.filter((n) => n !== t.numberOf(a.key)),
    );
    expect(now[0]).toBe(t.numberOf(a.key));
    expect([t.numberOf(x.key), t.numberOf(y.key)]).toEqual([
      now[now.indexOf(t.numberOf(b.key)) - 1],
      now[now.indexOf(t.numberOf(b.key)) + 1],
    ]);
  });

  it('waits for a move, an edit, a sprint change, an archive and a role change, and sees each', async () => {
    const id = (name: string) => t.id(name);
    const a = await t.issue('Raced card');
    const drop = (key: string) => () =>
      t.drop({ key, fromStatusId: id('To do'), toStatusId: id('In progress') });
    const moved = (issue: string, kind: string, field: string) =>
      sql`insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, request_id, kind, field_key, old_value, new_value)
        values (${issue}::uuid, ${t.f.fleet.id}::uuid, 'user', ${t.f.piotr.userId}::uuid, 'web', gen_random_uuid(), ${kind}, ${field}, '"a"', '"b"')`;

    let race = await underLock(drop(a.key), a.key, moved(a.id, 'transitioned', 'status'));
    expect([race.answer.status, race.answer.body.code]).toEqual([409, 'moved_meanwhile']);
    expect(await t.written()).toBe(race.seen + 1);

    const b = await t.issue('Raced edit');
    race = await underLock(drop(b.key), b.key, moved(b.id, 'field_changed', 'title'));
    expect([race.answer.status, race.answer.body.code]).toEqual([409, 'changed_meanwhile']);

    await planSprint(t.f, { startDate: await day(0) });
    await planSprint(t.f);
    const c = await t.issue('Raced sprint');
    await t.place({ keys: [c.key], sprint: 1, at: 'top' });
    race = await underLock(
      () => t.place({ keys: [c.key], sprint: 2, at: 'top' }),
      c.key,
      sql`update sprint set ended_at = now() where project_id = ${t.f.fleet.id}::uuid and number = 1`,
    );
    expect([race.answer.status, race.answer.body.code]).toEqual([409, 'sprint_ended']);

    const d = await t.issue('Raced archive');
    race = await underLock(
      drop(d.key),
      d.key,
      sql`update project set archived_at = now() where key = 'FLT'`,
    );
    try {
      expect([race.answer.status, race.answer.body.code]).toEqual([409, 'project_archived']);
      expect(await t.written()).toBe(race.seen);
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }

    // A role lowered while the undo waits, in a private project where Piotr is a Member (board-races' case).
    const as = client(t.f.app, t.f.anna);
    await as
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as.post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    await as.put(`/projects/HRB/members/${t.f.piotr.userId}`, { role: 'Member' }).expect(200);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    const status = async (name: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`select id from status where project_id = ${harbour}::uuid and name = ${name}`,
        )
      ).id;
    const { move } = boardMovedSchema.parse(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/HRB/board/move', {
            key: 'HRB-1',
            fromStatusId: await status('To do'),
            toStatusId: await status('In progress'),
          })
          .expect(200)
      ).body,
    );
    const seen = await t.written();
    const lock = hold(projectRow('HRB'));
    await lock.ready;
    const answer = client(t.f.app, t.f.piotr)
      .post('/projects/HRB/undo', { key: 'HRB-1', move })
      .then((r) => r);
    await untilWaiting(1);
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${t.f.piotr.userId}::uuid and scope_id = ${harbour}::uuid`,
    );
    lock.release();
    await lock.done;
    expect([(await answer).status, (await answer).body]).toEqual([
      403,
      { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
    ]);
    expect(await t.written()).toBe(seen);
  });
});

describe('Undo and links', () => {
  const t = undoFleet();
  let hidden: string;

  // HRB-1 in a private project Piotr is not in: the other end of a link he cannot see.
  beforeAll(async () => {
    const as = client(t.f.app, t.f.anna);
    await as
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as.post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    hidden = (
      await one(
        sql<{
          id: string;
        }>`select i.id from issue i join project p on p.id = i.project_id where p.key = 'HRB' and i.number = 1`,
      )
    ).id;
    await client(t.f.app, t.f.piotr).get('/issues/HRB-1').expect(404);
  });

  it('a link added to the card after a drop does not refuse its Undo, its other end hidden from the undoer', async () => {
    const card = await t.issue('Route sheet prints twice');
    const move = await t.drop(
      { key: card.key, fromStatusId: t.id('To do'), toStatusId: t.id('In progress') },
      t.f.piotr,
    );
    await seedLink(hidden, card.id, 'blocks', t.f.anna.userId);
    const { body } = await t.undo({ key: card.key, move: move ?? '' }, t.f.piotr).expect(200);
    expect(undoneSchema.parse(body).status.id).toBe(t.id('To do'));
    expect((await t.state(card.key)).status_id).toBe(t.id('To do'));
  });

  it('a link event in the move’s own request is not taken for a row of the move', async () => {
    const card = await t.issue('Depot printer drops the second page');
    const other = await t.issue('Route sheet shows yesterday’s depot');
    const move = await t.drop(
      { key: card.key, fromStatusId: t.id('To do'), toStatusId: t.id('In progress') },
      t.f.piotr,
    );
    await seedLink(card.id, other.id, 'relates', t.f.piotr.userId, { requestId: move ?? '' });
    await t.undo({ key: card.key, move: move ?? '' }, t.f.piotr).expect(200);
    expect((await t.state(card.key)).status_id).toBe(t.id('To do'));
  });
});

describe('Undo and epics', () => {
  const t = undoFleet();
  const epic = (title: string) => createIssue(t.f, { title, typeId: t.f.type('Epic').id });
  const parentOf = async (id: string) =>
    (
      await one(
        sql<{
          parent_id: string | null;
          rank: string;
        }>`select parent_id, rank from issue where id = ${id}::uuid`,
      )
    ).parent_id;
  const rankOf = async (id: string) =>
    (await one(sql<{ rank: string }>`select rank from issue where id = ${id}::uuid`)).rank;
  const undoRows = async (id: string, move: string) =>
    (await eventRows(id)).filter((event) => (event.meta as { undoes?: string }).undoes === move);

  it('puts a parent back for each gesture, exactly what the request wrote', async () => {
    const driver = await epic('Driver app works offline in tunnels and car parks');
    const depot = await epic('Depot handover');
    const row = await t.issue('Sync stalls in tunnels');
    const neighbour = await t.issue('Crew switcher');

    // Into an epic, keeping the place.
    const rank = await rankOf(row.id);
    const into = await t.place({ keys: [row.key], parent: driver.key });
    await t.undo({ key: row.key, move: into ?? '' }).expect(200);
    expect([await parentOf(row.id), await rankOf(row.id)]).toEqual([null, rank]);
    expect(await undoRows(row.id, into ?? '')).toEqual([
      expect.objectContaining({
        field_key: 'parent',
        old_value: driver.id,
        new_value: null,
        old_display: driver.key,
        new_display: null,
      }),
    ]);

    // Between two rows of another group: the parent and the place, one Undo for both.
    await t.place({ keys: [row.key], parent: driver.key });
    const order = await t.order();
    const between = await t.place({ keys: [row.key], parent: depot.key, after: neighbour.key });
    expect(await parentOf(row.id)).toBe(depot.id);
    await t.undo({ key: row.key, move: between ?? '' }).expect(200);
    expect(await parentOf(row.id)).toBe(driver.id);
    expect(await t.order()).toEqual(order);
    expect((await undoRows(row.id, between ?? '')).map((event) => event.field_key)).toEqual([
      'parent',
      'rank',
    ]);

    // Out of an epic.
    const out = await t.place({ keys: [row.key], parent: null });
    await t.undo({ key: row.key, move: out ?? '' }).expect(200);
    expect(await parentOf(row.id)).toBe(driver.id);
  });

  it('refuses after a later parent change, as moved meanwhile', async () => {
    const billing = await epic('Billing export');
    const stops = await epic('Stop sheet redesign');
    const row = await t.issue('Invoice rounding');
    const move = await t.place({ keys: [row.key], parent: billing.key });
    await t.place({ keys: [row.key], parent: stops.key });
    const written = await t.written();
    expect((await t.undo({ key: row.key, move: move ?? '' }).expect(409)).body.code).toBe(
      'moved_meanwhile',
    );
    expect(await t.written()).toBe(written);
    expect(await parentOf(row.id)).toBe(stops.id);
  });

  it('refuses when the epic it would go back to was deleted or is no longer an epic', async () => {
    const winter = await epic('Winter readiness');
    const row = await t.issue('Snow chains in vans');
    await t.place({ keys: [row.key], parent: winter.key });
    const out = await t.place({ keys: [row.key], parent: null });
    await client(t.f.app, t.f.anna).delete(`/issues/${winter.key}`).expect(204);
    const written = await t.written();
    expect((await t.undo({ key: row.key, move: out ?? '' }).expect(409)).body).toMatchObject({
      code: 'epic_gone',
      message: `${winter.key} was deleted or is no longer an epic.`,
    });
    expect(await t.written()).toBe(written);
    expect(await parentOf(row.id)).toBeNull();

    // Restored and turned into a Bug: no epic either.
    await client(t.f.app, t.f.anna).post(`/issues/${winter.key}/restore`, {}).expect(200);
    const { version } = await t.state(winter.key);
    await client(t.f.app, t.f.anna)
      .patch(`/issues/${winter.key}`, { version, typeId: t.f.type('Bug').id })
      .expect(200);
    expect((await t.undo({ key: row.key, move: out ?? '' }).expect(409)).body.code).toBe(
      'epic_gone',
    );
  });

  // The shared case with the links work: a parent row is a part of a move, so it refuses an earlier drop's Undo.
  it('a parent change after a drop refuses the drop’s Undo as moved meanwhile', async () => {
    const route = await epic('Route stability');
    const card = await t.issue('Route drift at night');
    const drop = await t.drop({
      key: card.key,
      fromStatusId: t.id('To do'),
      toStatusId: t.id('In progress'),
    });
    await t.place({ keys: [card.key], parent: route.key });
    expect((await t.undo({ key: card.key, move: drop ?? '' }).expect(409)).body.code).toBe(
      'moved_meanwhile',
    );
    expect((await t.state(card.key)).status_id).toBe(t.id('In progress'));
  });

  it('refuses a parent Undo to someone lowered to Viewer, recorded once', async () => {
    const as = client(t.f.app, t.f.anna);
    await as
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as.put(`/projects/DPF/members/${t.f.piotr.userId}`, { role: 'Member' }).expect(200);
    const dpf = (await one(sql<{ id: string }>`select id from project where key = 'DPF'`)).id;
    const epicType = (
      await one(
        sql<{
          id: string;
        }>`select id from issue_type where project_id = ${dpf}::uuid and name = 'Epic'`,
      )
    ).id;
    await as.post('/projects/DPF/issues', { title: 'Floor plan', typeId: epicType }).expect(201);
    const child = (await as.post('/projects/DPF/issues', { title: 'Forklift bay' }).expect(201))
      .body as Issue;
    const moved = orderPlacedSchema.parse(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/DPF/order', { keys: ['DPF-2'], parent: 'DPF-1' })
          .expect(200)
      ).body,
    );
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${t.f.piotr.userId}::uuid and scope_id = ${dpf}::uuid`,
    );
    const updates = (await auditRows('issue_updated')).length;
    const written = await t.written();
    expect(
      (
        await client(t.f.app, t.f.piotr)
          .post('/projects/DPF/undo', { key: 'DPF-2', move: moved.move })
          .expect(403)
      ).body,
    ).toMatchObject({ code: 'forbidden' });
    expect((await auditRows('issue_updated')).slice(updates)).toMatchObject([
      { outcome: 'denied', actor_id: t.f.piotr.userId, details: { key: 'DPF-2' } },
    ]);
    expect(await t.written()).toBe(written);
    expect(await parentOf(child.id)).not.toBeNull();
  });

  it('answers no move for a block of keys, and refuses its request', async () => {
    const depot = await epic('Depot keys');
    const [a, b] = [await t.issue('Key box A'), await t.issue('Key box B')];
    expect(await t.place({ keys: [a.key, b.key], parent: depot.key })).toBeNull();
    const request = (await eventRows(a.id)).at(-1)?.request_id ?? '';
    expect((await t.undo({ key: a.key, move: request }).expect(404)).body.code).toBe(
      'move_not_found',
    );
    expect(await parentOf(a.id)).toBe(depot.id);
  });

  it('refuses a let-go of an old child, which is no person’s move of it', async () => {
    const as = client(t.f.app, t.f.anna);
    await as
      .post('/projects/FLT/types', {
        version: await t.f.version(),
        name: 'Theme',
        icon: 'epic',
        level: 'epic',
      })
      .expect(200);
    const theme = (
      await one(
        sql<{
          id: string;
        }>`select id from issue_type where project_id = ${t.f.fleet.id}::uuid and name = 'Theme'`,
      )
    ).id;
    const former = await createIssue(t.f, { title: 'Yard lighting', typeId: theme });
    const child = await t.issue('Yard lamp 4 flickers');
    await t.place({ keys: [child.key], parent: former.key });
    await as.delete(`/issues/${former.key}`).expect(204);
    await as
      .patch(`/projects/FLT/types/${theme}`, { version: await t.f.version(), level: 'standard' })
      .expect(200);
    await as
      .patch(`/projects/FLT/types/${theme}`, { version: await t.f.version(), level: 'epic' })
      .expect(200);
    expect(await parentOf(child.id)).toBeNull();
    const letGo = (await eventRows(child.id)).at(-1);
    expect(letGo).toMatchObject({ field_key: 'parent', meta: { reason: 'epic_let_go' } });
    expect(
      (await t.undo({ key: child.key, move: letGo?.request_id ?? '' }).expect(404)).body.code,
    ).toBe('move_not_found');
  });
});
