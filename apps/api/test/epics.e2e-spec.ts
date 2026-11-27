import {
  boardSchema,
  epicListSchema,
  type Issue,
  issueListSchema,
  issueSchema,
  orderPlacedSchema,
  undoneSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

const fieldError = (fields: object) => ({
  statusCode: 422,
  code: 'validation_failed',
  message: 'Some fields are not valid.',
  fields,
});

type Stored = {
  id: string;
  parent_id: string | null;
  epic_color: string | null;
  rank: string;
  version: number;
  updated_at: Date;
};

// The writers of a parent and of an epic's colour (epics design, "The rule"): /order, create, the type change, the colour, the settings level change. Parents are read back from the database: the readers are another task's.
describe('epics: the rule in every writer', () => {
  let f: Fleet;
  let harbourEpic: Issue;
  const as = (who: Person) => client(f.app, who);
  const order = (body: object, who: Person = f.anna) => as(who).post('/projects/FLT/order', body);
  const stored = (id: string) =>
    one(
      sql<Stored>`select id, parent_id, epic_color, rank, version, updated_at from issue where id = ${id}::uuid`,
    );
  const parentRows = async (id: string) =>
    (await eventRows(id)).filter((event) => event.field_key === 'parent');
  const epic = (title: string) => createIssue(f, { title, typeId: f.type('Epic').id });
  const task = (title: string, extra: object = {}) => createIssue(f, { title, ...extra });
  // A PATCH with the version read just before, as the person, answered `status`.
  const patch = async (
    issue: { key: string },
    body: object,
    status: number,
    who: Person = f.anna,
  ) => {
    const got = await as(who).get(`/issues/${issue.key}`).expect(200);
    return as(who)
      .patch(`/issues/${issue.key}`, {
        version: (got.body as { version: number }).version,
        ...body,
      })
      .expect(status);
  };
  const eventCount = async () =>
    (await one(sql<{ n: number }>`select count(*)::int as n from issue_event`)).n;
  const typeId = (name: string) =>
    one(
      sql<{
        id: string;
      }>`select id from issue_type where project_id = ${f.fleet.id}::uuid and name = ${name}`,
    ).then((row) => row.id);
  const changeType = async (id: string, body: object) =>
    as(f.anna)
      .patch(`/projects/FLT/types/${id}`, { version: await f.version(), ...body })
      .expect(200);

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' })
      .expect(201);
    const harbourEpicType = (
      await one(
        sql<{
          id: string;
        }>`select t.id from issue_type t join project p on p.id = t.project_id where p.key = 'HRB' and t.name = 'Epic'`,
      )
    ).id;
    harbourEpic = (
      await as(f.anna)
        .post('/projects/HRB/issues', { title: 'Berth plans', typeId: harbourEpicType })
        .expect(201)
    ).body as Issue;
  });
  afterAll(() => f?.app.close());

  describe('POST /projects/:key/order with a parent', () => {
    it('puts an issue in an epic with one parent row, keeping its place, version and updated_at', async () => {
      const driver = await epic('Driver app works offline in tunnels and car parks');
      const stalls = await task('Sync stalls in tunnels');
      const before = await stored(stalls.id);
      const { body } = await order({ keys: [stalls.key], parent: driver.key }).expect(200);
      const answer = orderPlacedSchema.parse(body);
      expect(answer.issues).toEqual([
        {
          key: stalls.key,
          sprint: null,
          parent: {
            key: driver.key,
            title: 'Driver app works offline in tunnels and car parks',
            color: (await stored(driver.id)).epic_color,
          },
        },
      ]);
      expect(answer.move).not.toBeNull();
      const after = await stored(stalls.id);
      expect(after).toEqual({ ...before, parent_id: driver.id });
      const written = (await eventRows(stalls.id)).filter((event) => event.kind !== 'created');
      expect(written).toEqual([
        expect.objectContaining({
          kind: 'field_changed',
          field_key: 'parent',
          old_value: null,
          new_value: driver.id,
          old_display: null,
          new_display: driver.key,
          request_id: answer.move,
          actor_id: f.anna.userId,
        }),
      ]);
      // Nothing on the epic.
      expect((await eventRows(driver.id)).map((event) => event.kind)).toEqual(['created']);

      // A repeat writes nothing and names no move.
      const again = orderPlacedSchema.parse(
        (await order({ keys: [stalls.key], parent: driver.key }).expect(200)).body,
      );
      expect(again.move).toBeNull();
      expect(again.issues[0]?.parent?.key).toBe(driver.key);
      expect(await parentRows(stalls.id)).toHaveLength(1);
    });

    it('moves an issue to another epic and takes it out, and with a place writes the parent row then the rank row in one request', async () => {
      const depot = await epic('Depot handover');
      const billing = await epic('Billing export');
      const crew = await task('Crew switcher');
      const photo = await task('Photo upload');
      await order({ keys: [crew.key], parent: depot.key }).expect(200);

      const moved = orderPlacedSchema.parse(
        (await order({ keys: [crew.key], parent: billing.key, after: photo.key }).expect(200)).body,
      );
      expect(moved.issues[0]?.parent).toMatchObject({ key: billing.key, title: 'Billing export' });
      const rowsOfMove = (await eventRows(crew.id)).filter(
        (event) => event.request_id === moved.move,
      );
      expect(rowsOfMove.map((event) => event.field_key)).toEqual(['parent', 'rank']);
      expect(rowsOfMove[0]).toMatchObject({
        old_value: depot.id,
        new_value: billing.id,
        old_display: depot.key,
        new_display: billing.key,
      });
      expect((await stored(crew.id)).parent_id).toBe(billing.id);

      const out = orderPlacedSchema.parse(
        (await order({ keys: [crew.key], parent: null }).expect(200)).body,
      );
      expect(out.issues[0]?.parent).toBeNull();
      expect(out.move).not.toBeNull();
      expect((await stored(crew.id)).parent_id).toBeNull();
      expect((await parentRows(crew.id)).at(-1)).toMatchObject({
        old_value: billing.id,
        new_value: null,
        old_display: billing.key,
        new_display: null,
      });
      // Out of no epic: nothing.
      const none = orderPlacedSchema.parse(
        (await order({ keys: [crew.key], parent: null }).expect(200)).body,
      );
      expect(none.move).toBeNull();
    });

    it('writes a block of issues with one row each and names no move', async () => {
      const stops = await epic('Stop sheet redesign');
      const a = await task('Stop sheet header');
      const b = await task('Stop sheet footer');
      const { body } = await order({ keys: [a.key, b.key], parent: stops.key }).expect(200);
      const answer = orderPlacedSchema.parse(body);
      expect(answer.move).toBeNull();
      expect(answer.issues.map((issue) => issue.parent?.key)).toEqual([stops.key, stops.key]);
      expect((await parentRows(a.id)).length + (await parentRows(b.id)).length).toBe(2);
    });

    it('refuses a parent of another project, a missing, deleted or standard one, and an epic as a child, writing nothing', async () => {
      const winter = await epic('Winter readiness');
      const gone = await epic('Old depot');
      await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
      const plain = await task('Plain task');
      const child = await task('Tyre check');
      const before = [await eventCount(), await stored(child.id)];
      const refused = async (body: object, fields: object) =>
        expect((await order(body).expect(422)).body).toEqual(fieldError(fields));
      await refused({ keys: [child.key], parent: harbourEpic.key }, { parent: 'unknown' });
      await refused({ keys: [child.key], parent: 'FLT-999' }, { parent: 'unknown' });
      await refused({ keys: [child.key], parent: gone.key }, { parent: 'unknown' });
      await refused({ keys: [child.key], parent: plain.key }, { parent: 'not_epic' });
      // The issue itself: a standard issue is no parent; an epic has none.
      await refused({ keys: [child.key], parent: child.key }, { parent: 'not_epic' });
      await refused({ keys: [winter.key], parent: winter.key }, { keys: 'epic' });
      await refused({ keys: [winter.key], parent: null }, { keys: 'epic' });
      await refused({ keys: [child.key, winter.key], parent: winter.key }, { keys: 'epic' });
      expect([await eventCount(), await stored(child.id)]).toEqual(before);
    });

    it('refuses a Viewer 403 with one audit row, and an archived project 409', async () => {
      const lane = await epic('Lane audit');
      const issue = await task('Lane marker faded');
      await as(f.anna)
        .post('/projects', {
          key: 'DPF',
          name: 'Depot floor',
          template: 'software',
          visibility: 'private',
        })
        .expect(201);
      const dpfEpicType = (
        await one(
          sql<{
            id: string;
          }>`select t.id from issue_type t join project p on p.id = t.project_id where p.key = 'DPF' and t.name = 'Epic'`,
        )
      ).id;
      const floorPlan = (
        await as(f.anna)
          .post('/projects/DPF/issues', { title: 'Floor plan', typeId: dpfEpicType })
          .expect(201)
      ).body as Issue;
      await as(f.anna).post('/projects/DPF/issues', { title: 'Forklift bay' }).expect(201);
      // Not visible to Piotr yet: a missing project, nothing recorded or written; its epic's id is as unknown to a create as a random one.
      const hidden = [(await auditRows()).length, await eventCount()];
      expect(
        (
          await as(f.piotr)
            .post('/projects/DPF/order', { keys: ['DPF-2'], parent: 'DPF-1' })
            .expect(404)
        ).body.code,
      ).toBe('project_not_found');
      const asHidden = (
        await as(f.piotr)
          .post('/projects/FLT/issues', { title: 'x', parentId: floorPlan.id })
          .expect(422)
      ).body;
      const asRandom = (
        await as(f.piotr)
          .post('/projects/FLT/issues', {
            title: 'x',
            parentId: '019aa0c0-0000-7000-8000-0000000000fe',
          })
          .expect(422)
      ).body;
      expect(asHidden).toEqual(asRandom);
      expect([(await auditRows()).length, await eventCount()]).toEqual(hidden);
      await as(f.anna)
        .put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Viewer' })
        .expect(200);
      const audits = (await auditRows('issue_updated')).length;
      await as(f.piotr)
        .post('/projects/DPF/order', { keys: ['DPF-2'], parent: 'DPF-1' })
        .expect(403);
      const denied = (await auditRows('issue_updated')).slice(audits);
      expect(denied).toHaveLength(1);
      expect(denied[0]).toMatchObject({ outcome: 'denied', actor_id: f.piotr.userId });

      const archived = await as(f.anna)
        .post('/projects/FLT/archive', { version: await f.version() })
        .expect(200);
      try {
        expect((await order({ keys: [issue.key], parent: lane.key }).expect(409)).body.code).toBe(
          'project_archived',
        );
        expect((await stored(issue.id)).parent_id).toBeNull();
        // The other new inputs: a create in an epic and a type change into one.
        await as(f.anna)
          .post('/projects/FLT/issues', { title: 'Archived child', parentId: lane.id })
          .expect(409);
        await patch(issue, { typeId: f.type('Epic').id }, 409);
        expect((await stored(issue.id)).epic_color).toBeNull();
      } finally {
        await as(f.anna)
          .post('/projects/FLT/unarchive', {
            version: (archived.body as { project: { configVersion: number } }).project
              .configVersion,
          })
          .expect(200);
      }
    });
  });

  describe('POST /projects/:key/issues with a parent', () => {
    it('creates an issue in an epic with its created row only', async () => {
      const depot = await epic('Depot handover, second wave');
      const issue = await task('Handover checklist', { parentId: depot.id });
      expect((await stored(issue.id)).parent_id).toBe(depot.id);
      expect((await eventRows(issue.id)).map((event) => event.kind)).toEqual(['created']);
    });

    it('refuses a parent of another project, a missing, deleted or standard one, and an epic with a parent', async () => {
      const gone = await epic('Retired depot');
      await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
      const plain = await task('A task, not an epic');
      const real = await epic('Real epic');
      const count = async () =>
        (
          await one(
            sql<{
              n: number;
            }>`select count(*)::int as n from issue where project_id = ${f.fleet.id}::uuid`,
          )
        ).n;
      const before = await count();
      const refused = async (body: object, fields: object) =>
        expect((await as(f.anna).post('/projects/FLT/issues', body).expect(422)).body).toEqual(
          fieldError(fields),
        );
      await refused({ title: 'x', parentId: harbourEpic.id }, { parentId: 'unknown' });
      await refused(
        { title: 'x', parentId: '019aa0c0-0000-7000-8000-0000000000ff' },
        { parentId: 'unknown' },
      );
      await refused({ title: 'x', parentId: gone.id }, { parentId: 'unknown' });
      await refused({ title: 'x', parentId: plain.id }, { parentId: 'not_epic' });
      await refused(
        { title: 'x', typeId: f.type('Epic').id, parentId: real.id },
        { parentId: 'epic' },
      );
      expect(await count()).toBe(before);
    });
  });

  describe('colours and type changes', () => {
    // A project of its own, so the colours in use are known.
    let dsp: { epicType: string; taskType: string };
    const dspIssue = async (title: string, typeId: string, extra: object = {}) =>
      (
        await as(f.anna)
          .post('/projects/DSP/issues', { title, typeId, ...extra })
          .expect(201)
      ).body as Issue;
    beforeAll(async () => {
      await as(f.anna)
        .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
        .expect(201);
      const types = await rows(
        sql<{
          id: string;
          name: string;
        }>`select t.id, t.name from issue_type t join project p on p.id = t.project_id where p.key = 'DSP'`,
      );
      dsp = {
        epicType: types.find((t) => t.name === 'Epic')?.id ?? '',
        taskType: types.find((t) => t.name === 'Task')?.id ?? '',
      };
    });

    it('gives each new epic the first colour no open epic has, then the least used, earliest on a tie', async () => {
      const made: Issue[] = [];
      for (const title of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'])
        made.push(await dspIssue(title, dsp.epicType));
      const colours = async () =>
        Promise.all(made.map(async (issue) => (await stored(issue.id)).epic_color));
      expect(await colours()).toEqual([
        'indigo',
        'violet',
        'plum',
        'olive',
        'moss',
        'indigo',
        'violet',
      ]);
      // A done epic and a deleted one free their colour: Three (plum) done, Four (olive) deleted.
      const done = (
        await one(
          sql<{
            id: string;
          }>`select s.id from status s join project p on p.id = s.project_id where p.key = 'DSP' and s.category = 'done' order by s.position limit 1`,
        )
      ).id;
      await rows(
        sql`update issue set status_id = ${done}::uuid, resolved_at = now() where id = ${made[2]?.id ?? ''}::uuid`,
      );
      await as(f.anna).delete(`/issues/${made[3]?.key}`).expect(204);
      const eight = await dspIssue('Eight', dsp.epicType);
      const nine = await dspIssue('Nine', dsp.epicType);
      const ten = await dspIssue('Ten', dsp.epicType);
      expect([
        (await stored(eight.id)).epic_color,
        (await stored(nine.id)).epic_color,
        (await stored(ten.id)).epic_color,
      ]).toEqual(['plum', 'olive', 'plum']); // the last: all five in use (indigo and violet twice), so the least used, earliest
      // A standard issue gets none.
      expect((await stored((await dspIssue('Task', dsp.taskType)).id)).epic_color).toBeNull();
    });

    it('turns a task into an epic with a colour and no row of its own, and back, clearing it', async () => {
      const issue = await task('Fuel card rollout');
      const before = await stored(issue.id);
      await patch(issue, { typeId: f.type('Epic').id }, 200);
      const after = await stored(issue.id);
      expect(after.epic_color).not.toBeNull();
      expect(after.version).toBe(before.version + 1);
      expect(
        (await eventRows(issue.id)).filter((e) => e.kind !== 'created').map((e) => e.field_key),
      ).toEqual(['type']);
      await patch(issue, { typeId: f.type('Task').id }, 200);
      expect((await stored(issue.id)).epic_color).toBeNull();
      expect(
        (await eventRows(issue.id)).filter((e) => e.kind !== 'created').map((e) => e.field_key),
      ).toEqual(['type', 'type']);
    });

    it('refuses an issue in a live epic becoming an epic, and an epic with a live child becoming standard', async () => {
      const route = await epic('Route stability');
      const child = await task('Route drift at night');
      const gone = await task('Route drift by day', { parentId: route.id });
      await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
      expect((await stored(gone.id)).parent_id).toBe(route.id);
      await order({ keys: [child.key], parent: route.key }).expect(200);
      const before = await eventCount();
      expect((await patch(child, { typeId: f.type('Epic').id }, 422)).body).toEqual(
        fieldError({ typeId: 'has_parent' }),
      );
      expect((await patch(route, { typeId: f.type('Bug').id }, 422)).body).toEqual(
        fieldError({ typeId: 'has_children' }),
      );
      expect(await eventCount()).toBe(before);

      // A deleted child does not hold the epic; a live one taken out does not either.
      await order({ keys: [child.key], parent: null }).expect(200);
      await patch(route, { typeId: f.type('Bug').id }, 200);
      expect((await stored(route.id)).epic_color).toBeNull();
    });

    it('clears a parent that is no longer a live epic when its issue becomes an epic, with one parent row', async () => {
      const winter = await epic('Winter tyres');
      const child = await task('Tyre storage');
      await order({ keys: [child.key], parent: winter.key }).expect(200);
      await as(f.anna).delete(`/issues/${winter.key}`).expect(204);
      await patch(child, { typeId: f.type('Epic').id }, 200);
      const after = await stored(child.id);
      expect(after.parent_id).toBeNull();
      expect(after.epic_color).not.toBeNull();
      const last = (await eventRows(child.id)).slice(-2);
      expect(last.map((event) => event.field_key)).toEqual(['type', 'parent']);
      expect(last[1]).toMatchObject({
        old_value: winter.id,
        new_value: null,
        old_display: winter.key,
        new_display: null,
      });
      expect(last[0]?.request_id).toBe(last[1]?.request_id);
      // Restored, the old epic does not get it back.
      await as(f.anna).post(`/issues/${winter.key}/restore`, {}).expect(200);
      expect((await stored(child.id)).parent_id).toBeNull();
    });

    it('lets go a former epic’s old children when it becomes an epic again through PATCH, one row each', async () => {
      await as(f.anna)
        .post('/projects/FLT/types', {
          version: await f.version(),
          name: 'Theme',
          icon: 'epic',
          level: 'epic',
        })
        .expect(200);
      const themeType = await typeId('Theme');
      const former = await createIssue(f, { title: 'Yard lighting', typeId: themeType });
      const old = await task('Yard lamp 4 flickers');
      const other = await task('Yard lamp 5 flickers');
      await order({ keys: [old.key, other.key], parent: former.key }).expect(200);
      await as(f.anna).delete(`/issues/${other.key}`).expect(204);
      await as(f.anna).delete(`/issues/${former.key}`).expect(204);
      await changeType(themeType, { level: 'standard' });
      await as(f.anna).post(`/issues/${former.key}/restore`, {}).expect(200);
      // Standard now, and its old child still points at it.
      expect((await stored(old.id)).parent_id).toBe(former.id);
      const rowsBefore = (await parentRows(old.id)).length;
      const oldBefore = await stored(old.id);

      await patch(former, { typeId: f.type('Epic').id }, 200);
      expect((await stored(former.id)).epic_color).not.toBeNull();
      expect((await stored(old.id)).parent_id).toBeNull();
      const letGo = (await parentRows(old.id)).slice(rowsBefore);
      expect(letGo).toEqual([
        expect.objectContaining({
          old_value: former.id,
          new_value: null,
          old_display: former.key,
          new_display: null,
          meta: { reason: 'epic_let_go' },
        }),
      ]);
      // A let-go is planning, as /order is: no version, no updated_at.
      expect(await stored(old.id)).toEqual({ ...oldBefore, parent_id: null });
      // A deleted old child is left alone.
      expect((await stored(other.id)).parent_id).toBe(former.id);
    });

    it('gives the level change colours, clears parents and lets go old children', async () => {
      await as(f.anna)
        .post('/projects/FLT/types', {
          version: await f.version(),
          name: 'Saga',
          icon: 'epic',
          level: 'epic',
        })
        .expect(200);
      const saga = await typeId('Saga');
      const former = await createIssue(f, { title: 'Night shifts', typeId: saga });
      const child = await task('Night shift handover');
      await order({ keys: [child.key], parent: former.key }).expect(200);
      await as(f.anna).delete(`/issues/${former.key}`).expect(204);
      await changeType(saga, { level: 'standard' });
      // An issue of the type while it is standard: no colour, and a parent, then deleted.
      const route = await epic('Night routes');
      const plain = await createIssue(f, { title: 'Night bus', typeId: saga });
      await order({ keys: [plain.key], parent: route.key }).expect(200);
      await as(f.anna).delete(`/issues/${plain.key}`).expect(204);
      expect((await stored(plain.id)).epic_color).toBeNull();
      const formerColour = (await stored(former.id)).epic_color;
      const rowsBefore = (await parentRows(child.id)).length;
      const plainRows = (await parentRows(plain.id)).length;

      await changeType(saga, { level: 'epic' });
      expect((await stored(former.id)).epic_color).toBe(formerColour);
      const plainNow = await stored(plain.id);
      expect(plainNow.epic_color).not.toBeNull();
      expect(plainNow.parent_id).toBeNull();
      // No history row on the type's own issues, as the level change writes none.
      expect(await parentRows(plain.id)).toHaveLength(plainRows);
      expect((await stored(child.id)).parent_id).toBeNull();
      expect((await parentRows(child.id)).slice(rowsBefore)).toEqual([
        expect.objectContaining({
          old_value: former.id,
          new_value: null,
          old_display: former.key,
          meta: { reason: 'epic_let_go' },
        }),
      ]);
      // Restored, it is an epic with no old child.
      await as(f.anna).post(`/issues/${former.key}/restore`, {}).expect(200);
      expect((await stored(child.id)).parent_id).toBeNull();
    });
  });

  describe('the colour through PATCH', () => {
    it('lets a project Admin change an epic’s colour with one color row', async () => {
      const issue = await epic('Billing export, colour');
      const before = await stored(issue.id);
      const next = before.epic_color === 'moss' ? 'indigo' : 'moss';
      await patch(issue, { epicColor: next }, 200);
      const after = await stored(issue.id);
      expect(after.epic_color).toBe(next);
      expect(after.version).toBe(before.version + 1);
      expect((await eventRows(issue.id)).at(-1)).toMatchObject({
        field_key: 'color',
        old_value: before.epic_color,
        new_value: next,
        old_display: before.epic_color,
        new_display: next,
      });
    });

    it('refuses a Member a changed colour 403 with one row, before an archive, and saves an unchanged one', async () => {
      const issue = await epic('Depot handover, colour');
      const colour = (await stored(issue.id)).epic_color;
      const other = colour === 'moss' ? 'indigo' : 'moss';
      const audits = (await auditRows('issue_updated')).length;
      await patch(issue, { epicColor: other }, 403, f.piotr);
      const denied = (await auditRows('issue_updated')).slice(audits);
      expect(denied).toHaveLength(1);
      expect(denied[0]).toMatchObject({ outcome: 'denied', actor_id: f.piotr.userId });
      expect((await stored(issue.id)).epic_color).toBe(colour);

      await patch(issue, { epicColor: colour, title: 'Depot handover, colour kept' }, 200, f.piotr);

      const archived = await as(f.anna)
        .post('/projects/FLT/archive', { version: await f.version() })
        .expect(200);
      try {
        await patch(issue, { epicColor: other, version: 1 }, 403, f.piotr);
        await patch(issue, { epicColor: other }, 409);
      } finally {
        await as(f.anna)
          .post('/projects/FLT/unarchive', {
            version: (archived.body as { project: { configVersion: number } }).project
              .configVersion,
          })
          .expect(200);
      }
    });

    it('refuses a colour on a standard issue, and on one turning standard', async () => {
      const issue = await task('Not an epic');
      expect((await patch(issue, { epicColor: 'plum' }, 422)).body).toEqual(
        fieldError({ epicColor: 'not_epic' }),
      );
      const becoming = await epic('Turning standard');
      const own = (await stored(becoming.id)).epic_color;
      expect(
        (
          await patch(
            becoming,
            { epicColor: own === 'olive' ? 'moss' : 'olive', typeId: f.type('Task').id },
            422,
          )
        ).body,
      ).toEqual(fieldError({ epicColor: 'not_epic' }));
      // Becoming an epic with a colour named: that colour.
      await patch(issue, { epicColor: 'plum', typeId: f.type('Epic').id }, 200);
      expect((await stored(issue.id)).epic_color).toBe('plum');
    });
  });

  it('the database refuses a parent in another project and an issue as its own parent', async () => {
    const issue = await task('Owner writes');
    await expect(
      rows(sql`update issue set parent_id = ${harbourEpic.id}::uuid where id = ${issue.id}::uuid`),
    ).rejects.toThrow(/issue_parent_same_project/);
    await expect(
      rows(sql`update issue set parent_id = id where id = ${issue.id}::uuid`),
    ).rejects.toThrow(/issue_parent_not_self/);
  });
});

// The join of the writers and the readers: what a write answers is what every read then shows, through the commands alone.
describe('epics: every writer answers what every reader then shows', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('a create, an /order and its Undo answer the epic the issue, the list, the board and the epics list show', async () => {
    const anna = client(f.app, f.anna);
    const issueOf = async (key: string) =>
      issueSchema.parse((await anna.get(`/issues/${key}`).expect(200)).body);
    const shownEverywhere = async (key: string) => {
      const row = issueListSchema
        .parse((await anna.get('/projects/FLT/issues?limit=100').expect(200)).body)
        .items.find((item) => item.key === key);
      const card = boardSchema
        .parse((await anna.get('/projects/FLT/board?scope=open').expect(200)).body)
        .cards.find((item) => item.key === key);
      const issue = await issueOf(key);
      expect(row?.parent).toEqual(issue.parent);
      expect(card?.parent).toEqual(issue.parent);
      return issue.parent;
    };
    const driver = await createIssue(f, {
      title: 'Driver app works offline in tunnels and car parks',
      typeId: f.type('Epic').id,
    });
    const depot = await createIssue(f, { title: 'Depot handover', typeId: f.type('Epic').id });
    // The colour the create gave is the one the epics list and every tag read.
    const listed = epicListSchema.parse((await anna.get('/projects/FLT/epics').expect(200)).body);
    expect(listed.items.map(({ key, color }) => ({ key, color }))).toEqual([
      { key: driver.key, color: driver.epicColor },
      { key: depot.key, color: depot.epicColor },
    ]);
    const driverRef = { key: driver.key, title: driver.title, color: driver.epicColor };
    const depotRef = { key: depot.key, title: depot.title, color: depot.epicColor };

    const child = await createIssue(f, { title: 'Offline queue for stops', parentId: driver.id });
    expect([child.parentId, child.parent]).toEqual([driver.id, driverRef]);
    expect(await shownEverywhere(child.key)).toEqual(driverRef);

    const moved = orderPlacedSchema.parse(
      (await anna.post('/projects/FLT/order', { keys: [child.key], parent: depot.key }).expect(200))
        .body,
    );
    expect(moved.issues[0]?.parent).toEqual(depotRef);
    expect(await shownEverywhere(child.key)).toEqual(depotRef);

    const undone = undoneSchema.parse(
      (await anna.post('/projects/FLT/undo', { key: child.key, move: moved.move }).expect(200))
        .body,
    );
    expect(undone.parent).toEqual(driverRef);
    expect(await shownEverywhere(child.key)).toEqual(driverRef);

    // Deleted through the command, the epic is no epic anywhere; restored, it is again.
    await anna.delete(`/issues/${driver.key}`).expect(204);
    expect(await shownEverywhere(child.key)).toBeNull();
    expect((await issueOf(child.key)).parentId).toBeNull();
    await anna.post(`/issues/${driver.key}/restore`).expect(200);
    expect(await shownEverywhere(child.key)).toEqual(driverRef);
  });
});
