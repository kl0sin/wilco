import type { Issue } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { connect, eventRows, one, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

// Holds a row lock in a transaction of the test's own until `release` is called (planning-races' helper).
function hold(statement: RawBuilder<unknown>) {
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
    })
    .finally(() => db.destroy());
  return { ready, release, done };
}

const issueRow = (id: string) => sql`select 1 from issue where id = ${id}::uuid for no key update`;

// The rule under concurrent writes (epics design, "Why these locks hold the rule"): whichever command commits second sees the other, so no order of two requests leaves a standard parent, an epic with a parent, or a standard issue with live children. Each case fixes the order the two requests reach a held row in, and is run both ways.
describe('epics under concurrent writes', () => {
  let f: Fleet;
  const as = () => client(f.app, f.anna);
  const epic = (title: string) => createIssue(f, { title, typeId: f.type('Epic').id });
  const task = (title: string) => createIssue(f, { title });
  const version = async (key: string) =>
    ((await as().get(`/issues/${key}`).expect(200)).body as Issue).version;
  const stored = (id: string) =>
    one(
      sql<{
        parent_id: string | null;
        epic_color: string | null;
        level: string;
        deleted: boolean;
      }>`select i.parent_id, i.epic_color, t.level, i.deleted_at is not null as deleted from issue i join issue_type t on t.id = i.type_id where i.id = ${id}::uuid`,
    );
  const parentRows = async (id: string) =>
    (await eventRows(id)).filter((event) => event.field_key === 'parent');
  // Two requests that reach `row` one after the other while the test holds it, released together.
  const race = async (
    row: string,
    first: () => PromiseLike<{ status: number; body: unknown }>,
    second: () => PromiseLike<{ status: number; body: unknown }>,
  ) => {
    const lock = hold(issueRow(row));
    await lock.ready;
    const a = Promise.resolve(first());
    await untilWaiting(1);
    const b = Promise.resolve(second());
    await untilWaiting(2);
    lock.release();
    await lock.done;
    return Promise.all([a, b]);
  };
  const field = (answer: { body: unknown }) => (answer.body as { fields?: object }).fields;

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('an epic turning standard first: the join is refused as not an epic', async () => {
    const route = await epic('Route stability');
    const child = await task('Route drift at night');
    const v = await version(route.key);
    const [change, join] = await race(
      route.id,
      () => as().patch(`/issues/${route.key}`, { version: v, typeId: f.type('Bug').id }),
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: route.key }),
    );
    expect(change.status).toBe(200);
    expect([join.status, field(join)]).toEqual([422, { parent: 'not_epic' }]);
    expect(await stored(child.id)).toMatchObject({ parent_id: null });
    expect(await stored(route.id)).toMatchObject({ level: 'standard', epic_color: null });
    expect(await parentRows(child.id)).toEqual([]);
  });

  it('an issue joining first: the epic turning standard is refused as having children', async () => {
    const route = await epic('Route stability, again');
    const child = await task('Route drift at dawn');
    const v = await version(route.key);
    const [join, change] = await race(
      route.id,
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: route.key }),
      () => as().patch(`/issues/${route.key}`, { version: v, typeId: f.type('Bug').id }),
    );
    expect(join.status).toBe(200);
    expect([change.status, field(change)]).toEqual([422, { typeId: 'has_children' }]);
    expect(await stored(child.id)).toMatchObject({ parent_id: route.id });
    expect(await stored(route.id)).toMatchObject({ level: 'epic' });
    expect(await parentRows(child.id)).toHaveLength(1);
  });

  it('a delete of the epic first: the join is refused as unknown', async () => {
    const depot = await epic('Depot handover');
    const child = await task('Handover keys');
    const [removed, join] = await race(
      depot.id,
      () => as().delete(`/issues/${depot.key}`),
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: depot.key }),
    );
    expect(removed.status).toBe(204);
    expect([join.status, field(join)]).toEqual([422, { parent: 'unknown' }]);
    expect(await stored(child.id)).toMatchObject({ parent_id: null });
  });

  // Both succeed in this order, as the design allows: deleting an epic writes nothing on its children, which read as no epic until it is restored.
  it('a join first: the delete follows, and the child keeps a parent that reads as none', async () => {
    const depot = await epic('Depot handover, again');
    const child = await task('Handover badges');
    const [join, removed] = await race(
      depot.id,
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: depot.key }),
      () => as().delete(`/issues/${depot.key}`),
    );
    expect([join.status, removed.status]).toEqual([200, 204]);
    expect(await stored(child.id)).toMatchObject({ parent_id: depot.id });
    expect(await stored(depot.id)).toMatchObject({ deleted: true });
  });

  it('an issue becoming an epic first: being given a parent is refused, as an epic has none', async () => {
    const billing = await epic('Billing export');
    const issue = await task('Billing exports in CSV');
    const v = await version(issue.key);
    const [change, join] = await race(
      issue.id,
      () => as().patch(`/issues/${issue.key}`, { version: v, typeId: f.type('Epic').id }),
      () => as().post('/projects/FLT/order', { keys: [issue.key], parent: billing.key }),
    );
    expect(change.status).toBe(200);
    expect([join.status, field(join)]).toEqual([422, { keys: 'epic' }]);
    expect(await stored(issue.id)).toMatchObject({ level: 'epic', parent_id: null });
  });

  it('an issue given a parent first: becoming an epic is refused as having a parent', async () => {
    const billing = await epic('Billing export, again');
    const issue = await task('Billing exports in JSON');
    const v = await version(issue.key);
    const [join, change] = await race(
      issue.id,
      () => as().post('/projects/FLT/order', { keys: [issue.key], parent: billing.key }),
      () => as().patch(`/issues/${issue.key}`, { version: v, typeId: f.type('Epic').id }),
    );
    expect(join.status).toBe(200);
    expect([change.status, field(change)]).toEqual([422, { typeId: 'has_parent' }]);
    expect(await stored(issue.id)).toMatchObject({ level: 'standard', parent_id: billing.id });
  });

  // The let-go is one update that rechecks its condition after waiting on the child's row: a child given another epic meanwhile keeps it.
  it('a stale child given another epic while its former epic becomes an epic again keeps the new epic, with no let-go row', async () => {
    const former = await task('Yard lighting');
    const stops = await epic('Stop sheet redesign');
    const child = await task('Yard lamp 4 flickers');
    // A pointer left from a time `former` was an epic (deleted, its type turned standard, restored): the full path is in epics.e2e-spec.ts.
    await rows(sql`update issue set parent_id = ${former.id}::uuid where id = ${child.id}::uuid`);
    const v = await version(former.key);
    // The test holds the target epic: the /order locks the child and waits on the epic; the PATCH then locks `former` and its let-go waits on the child.
    const [join, change] = await race(
      stops.id,
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: stops.key }),
      () => as().patch(`/issues/${former.key}`, { version: v, typeId: f.type('Epic').id }),
    );
    expect([join.status, change.status]).toEqual([200, 200]);
    expect(await stored(child.id)).toMatchObject({ parent_id: stops.id });
    expect(await stored(former.id)).toMatchObject({ level: 'epic' });
    // One row, the /order's: from no live epic (the stale pointer read as none) to the new one.
    expect(await parentRows(child.id)).toEqual([
      expect.objectContaining({ old_value: null, new_value: stops.id, new_display: stops.key }),
    ]);
  });

  // The pair itself: a /order moving a stale child of X into X, and X becoming an epic. Neither answers 5xx; the /order, first on the project, finds X still standard; the PATCH then lets the child go.
  it('a /order putting a stale child into its former epic while that becomes an epic again: no deadlock', async () => {
    const former = await task('Depot gate');
    const child = await task('Gate sensor 2 sticks');
    await rows(sql`update issue set parent_id = ${former.id}::uuid where id = ${child.id}::uuid`);
    const v = await version(former.key);
    const [join, change] = await race(
      child.id,
      () => as().post('/projects/FLT/order', { keys: [child.key], parent: former.key }),
      () => as().patch(`/issues/${former.key}`, { version: v, typeId: f.type('Epic').id }),
    );
    expect([join.status, field(join), change.status]).toEqual([422, { parent: 'not_epic' }, 200]);
    expect(await stored(child.id)).toMatchObject({ parent_id: null });
    expect(await stored(former.id)).toMatchObject({ level: 'epic' });
    expect(await parentRows(child.id)).toEqual([
      expect.objectContaining({ old_value: former.id, new_value: null, new_display: null }),
    ]);
  });

  // A /order holds the project, then its moving issues, then the epic FOR SHARE; a PATCH holds the issue and its let-go then waits on old children. Were the PATCH to take the project FOR KEY SHARE only, a /order moving a stale child of X into X while X becomes an epic would hold the child and wait on X while the PATCH held X and waited on the child: a deadlock, answered 500. A PATCH naming a type takes the project as a move does, first, so the two queue there instead.
  it('a PATCH naming a type waits for a move holding the project; one changing the title does not', async () => {
    const yard = await task('Yard lighting, again');
    const lock = hold(sql`select 1 from project where id = ${f.fleet.id}::uuid for no key update`);
    await lock.ready;
    const titled = await as()
      .patch(`/issues/${yard.key}`, { version: yard.version, title: 'Yard lighting, renamed' })
      .expect(200);
    const typed = Promise.resolve(
      as().patch(`/issues/${yard.key}`, {
        version: (titled.body as Issue).version,
        typeId: f.type('Epic').id,
      }),
    );
    await untilWaiting(1);
    lock.release();
    await lock.done;
    expect((await typed).status).toBe(200);
    expect(await stored(yard.id)).toMatchObject({ level: 'epic' });
  });
});
