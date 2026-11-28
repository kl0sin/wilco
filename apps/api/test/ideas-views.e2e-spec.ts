import {
  type BoardField,
  boardViewSchema,
  configChangePageSchema,
  customFieldSchema,
  type FieldRole,
  ideasBoardSchema,
  shownViewSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { startBoard } from './support/ideas.js';

// A person's view of the Ideas board and the board's default (Ideas design, "Data", "Permissions and visibility", "API"; plan task 5.1). Anna K. is the Owner; Jan S. an organisation Member put on the board; Ewa N. an organisation Member off it, who reads everything and keeps a view of her own.
describe('the views of the Ideas board', () => {
  let f: Fleet;
  let jan: Person;
  let ewa: Person;
  let fields: BoardField[];
  let projectId: string;
  const as = (who: Person) => client(f.app, who);
  const boardOf = async (who: Person) =>
    ideasBoardSchema.parse((await as(who).get('/ideas').expect(200)).body);
  const role = (r: FieldRole) => {
    const found = fields.find((field) => field.role === r);
    if (!found) throw new Error(`The board has no ${r} field.`);
    return `field:${found.id}` as const;
  };
  const viewRows = () =>
    rows(
      sql<{
        user_id: string | null;
        columns: string[];
        group_by: string;
        sort_by: string;
        updated_at: Date;
        updated_by: string;
      }>`select user_id, columns, group_by, sort_by, updated_at, updated_by from board_view order by user_id nulls first`,
    );
  const rowOf = async (who: Person | null) =>
    (await viewRows()).find((r) => r.user_id === (who?.userId ?? null));
  const configVersion = async () =>
    (await as(f.anna).get('/projects/IDEA/settings').expect(200)).body.project
      .configVersion as number;
  const refused = (fields: Record<string, string>) => ({
    statusCode: 422,
    code: 'validation_failed',
    message: 'Some fields are not valid.',
    fields,
  });

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await startBoard(f);
    await as(f.anna).put(`/projects/IDEA/members/${jan.userId}`, { role: 'Member' }).expect(200);
    const board = await boardOf(f.anna);
    fields = board.fields;
    projectId = (await rows(sql<{ id: string }>`select id from project where key = 'IDEA'`))[0]!.id;
  });
  afterAll(() => f?.app.close());

  it('opens everyone on the board’s default, which is nobody’s own', async () => {
    for (const who of [f.anna, jan, ewa]) {
      const board = await boardOf(who);
      expect(board.view).toEqual({ ...board.boardView, mine: false });
    }
  });

  it('keeps a person’s own view and answers it as kept, theirs alone', async () => {
    const view = {
      columns: ['owner', role('effort')],
      group: 'owner',
      sort: `${role('effort')}:reverse`,
    };
    const kept = shownViewSchema.parse((await as(jan).put('/ideas/view', view).expect(200)).body);
    expect(kept).toEqual({ ...view, mine: true });
    expect((await boardOf(jan)).view).toEqual({ ...view, mine: true });
    const anna = await boardOf(f.anna);
    expect(anna.view).toEqual({ ...anna.boardView, mine: false });
    // Last write wins: a second save replaces the first.
    const again = { ...view, group: 'health', sort: 'title' };
    await as(jan).put('/ideas/view', again).expect(200);
    expect((await boardOf(jan)).view).toEqual({ ...again, mine: true });
    expect((await viewRows()).filter((r) => r.user_id === jan.userId)).toHaveLength(1);
  });

  it('lets a person off the board keep a view of their own, and reset it to the board’s', async () => {
    const view = { columns: ['health'], group: 'none', sort: 'updated' };
    await as(ewa).put('/ideas/view', view).expect(200);
    expect((await boardOf(ewa)).view).toEqual({ ...view, mine: true });
    const board = await boardOf(ewa);
    expect(shownViewSchema.parse((await as(ewa).delete('/ideas/view').expect(200)).body)).toEqual({
      ...board.boardView,
      mine: false,
    });
    expect((await boardOf(ewa)).view.mine).toBe(false);
    expect(await rowOf(ewa)).toBeUndefined();
    // Nothing to reset is the same answer.
    await as(ewa)
      .delete('/ideas/view')
      .expect(200)
      .expect({ ...board.boardView, mine: false });
  });

  it('refuses a malformed column, group or sort with 422, and writes nothing', async () => {
    const before = await viewRows();
    const view = { columns: ['health'], group: 'stage', sort: 'rank' };
    await as(jan)
      .put('/ideas/view', { ...view, columns: ['title'] })
      .expect(422)
      .expect(refused({ 'columns.0': 'invalid_union' }));
    await as(jan)
      .put('/ideas/view', { ...view, group: 'horizon' })
      .expect(422)
      .expect(refused({ group: 'invalid_union' }));
    await as(jan)
      .put('/ideas/view', { ...view, sort: 'rank:reverse' })
      .expect(422)
      .expect(refused({ sort: 'invalid_union' }));
    await as(jan)
      .put('/ideas/view', { ...view, mine: true })
      .expect(422)
      .expect(refused({ mine: 'unrecognized_keys' }));
    await as(jan)
      .put('/ideas/view', { ...view, columns: Array.from({ length: 61 }, () => 'health') })
      .expect(422);
    await as(jan)
      .put('/ideas/view/default', { ...view, group: 'field:area' })
      .expect(422);
    expect(await viewRows()).toEqual(before);
  });

  it('refuses a group on a field that cannot group: several of a list, text, a date', async () => {
    const before = await viewRows();
    for (const r of ['segments', 'customers', 'goal', 'start'] as const)
      for (const path of ['/ideas/view', '/ideas/view/default'])
        await as(jan)
          .put(path, { columns: [], group: role(r), sort: 'rank' })
          .expect(422)
          .expect(refused({ group: 'not_groupable' }));
    expect(await viewRows()).toEqual(before);
    // One of a list groups; so do the built-in groups.
    await as(jan)
      .put('/ideas/view', { columns: [], group: role('area'), sort: 'rank' })
      .expect(200);
  });

  it('drops the ids of fields not shown in Ideas and answers 200 with the view as kept', async () => {
    // A field of the organisation that is not switched on in Ideas, and an id that names no field.
    const elsewhere = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Release train', type: 'select' }).expect(201))
        .body,
    );
    const nobody = 'field:019aa0c0-0000-7000-8000-0000000000ee';
    const board = await boardOf(jan);
    const kept = (
      await as(jan)
        .put('/ideas/view', {
          columns: ['health', `field:${elsewhere.id}`, role('area'), nobody, 'health'],
          group: `field:${elsewhere.id}`,
          sort: `${nobody}:reverse`,
        })
        .expect(200)
    ).body;
    // The board's group stands in for a group it cannot draw, our order for such a sort; a column twice is kept once.
    expect(kept).toEqual({
      columns: ['health', role('area')],
      group: board.boardView.group,
      sort: 'rank',
      mine: true,
    });
    expect(await rowOf(jan)).toMatchObject({
      columns: ['health', role('area')],
      group_by: board.boardView.group,
      sort_by: 'rank',
    });
  });

  it('keeps a stored view through a field retired, switched off and restored, rewriting nothing', async () => {
    const area = role('area');
    const areaId = area.slice(6);
    const view = { columns: ['health', area, 'owner'], group: area, sort: `${area}:reverse` };
    await as(jan).put('/ideas/view', view).expect(200);
    const stored = await rowOf(jan);
    const fallen = async () => {
      const board = await boardOf(jan);
      expect(board.view).toEqual({
        columns: ['health', 'owner'],
        group: board.boardView.group,
        sort: 'rank',
        mine: true,
      });
      expect(board.items).toEqual((await boardOf(f.anna)).items); // the list is all there
      expect(await rowOf(jan)).toEqual(stored);
    };
    const version = async () =>
      customFieldSchema.parse(
        (await as(f.anna).get('/fields').expect(200)).body.find(
          (x: { id: string }) => x.id === areaId,
        ),
      ).version;

    await as(f.anna)
      .post(`/fields/${areaId}/retire`, { version: await version() })
      .expect(200);
    await fallen();
    await as(f.anna)
      .post(`/fields/${areaId}/restore`, { version: await version() })
      .expect(200);
    expect((await boardOf(jan)).view).toEqual({ ...view, mine: true });

    // A page loaded before a retire still saves: the retired field is dropped, the rest kept.
    await as(f.anna)
      .post(`/fields/${areaId}/retire`, { version: await version() })
      .expect(200);
    const board = await boardOf(jan);
    expect((await as(jan).put('/ideas/view', view).expect(200)).body).toEqual({
      columns: ['health', 'owner'],
      group: board.boardView.group,
      sort: 'rank',
      mine: true,
    });
    await as(f.anna)
      .post(`/fields/${areaId}/restore`, { version: await version() })
      .expect(200);
    await as(jan).put('/ideas/view', view).expect(200);
    const stillStored = await rowOf(jan);

    const ideaType = (await as(f.anna).get('/projects/IDEA').expect(200)).body.types[0].id;
    const switchTo = async (enabled: boolean) =>
      as(f.anna)
        .put(`/projects/IDEA/fields/${areaId}`, {
          version: await configVersion(),
          enabled,
          required: false,
          typeIds: [ideaType],
        })
        .expect(200);
    await switchTo(false);
    expect(await rowOf(jan)).toEqual(stillStored);
    const off = await boardOf(jan);
    expect(off.view).toEqual({
      columns: ['health', 'owner'],
      group: off.boardView.group,
      sort: 'rank',
      mine: true,
    });
    await switchTo(true);
    expect((await boardOf(jan)).view).toEqual({ ...view, mine: true });
  });

  it('lets anyone on the board make their view the board’s default, changing nobody’s own', async () => {
    await as(ewa)
      .put('/ideas/view', { columns: ['health'], group: 'none', sort: 'title' })
      .expect(200);
    const own = await viewRows();
    const before = (await auditRows('board_view_default_changed')).length;
    const view = {
      columns: ['health', 'update', role('effort'), role('horizon'), 'owner'],
      group: role('horizon'),
      sort: `${role('effort')}:reverse`,
    };
    expect(
      boardViewSchema.parse((await as(jan).put('/ideas/view/default', view).expect(200)).body),
    ).toEqual(view);
    expect((await boardOf(f.anna)).view).toEqual({ ...view, mine: false });
    expect((await boardOf(f.anna)).boardView).toEqual(view);
    // Every own row exactly as it was, Jan's included.
    const after = await viewRows();
    expect(after.filter((r) => r.user_id !== null)).toEqual(own.filter((r) => r.user_id !== null));
    expect((await boardOf(ewa)).view).toEqual({
      columns: ['health'],
      group: 'none',
      sort: 'title',
      mine: true,
    });
    // Recorded with the columns, the group and the sort as ids, never counted.
    const entries = (await auditRows('board_view_default_changed')).slice(before);
    expect(
      entries.map((e) => [e.outcome, e.actor_id, e.target_type, e.target_id, e.details]),
    ).toEqual([['success', jan.userId, 'project', projectId, view]]);

    // Last write wins: Anna's default replaces Jan's in the one row.
    const anna = { columns: ['health', 'owner'], group: 'stage', sort: 'rank' };
    await as(f.anna).put('/ideas/view/default', anna).expect(200).expect(anna);
    const defaults = (await viewRows()).filter((r) => r.user_id === null);
    expect(defaults.map((r) => [r.columns, r.group_by, r.sort_by, r.updated_by])).toEqual([
      [anna.columns, 'stage', 'rank', f.anna.userId],
    ]);
  });

  it('drops the ids of fields not shown from a default too', async () => {
    const nobody = 'field:019aa0c0-0000-7000-8000-0000000000ee';
    await as(jan)
      .put('/ideas/view/default', { columns: ['health', nobody], group: nobody, sort: nobody })
      .expect(200)
      .expect({ columns: ['health'], group: 'stage', sort: 'rank' });
  });

  it('refuses a person off the board the default with 403, recorded, and changes nothing', async () => {
    const before = await viewRows();
    const entries = (await auditRows()).length;
    await as(ewa)
      .put('/ideas/view/default', { columns: ['health'], group: 'none', sort: 'title' })
      .expect(403);
    expect(await viewRows()).toEqual(before);
    expect(
      (await auditRows()).slice(entries).map((e) => [e.action, e.outcome, e.actor_id, e.target_id]),
    ).toEqual([['board_view_default_changed', 'denied', ewa.userId, projectId]]);
  });

  it('says the default in Settings › Changes with its columns, group and sort, the fields by name', async () => {
    const view = {
      columns: ['health', role('effort'), 'owner'],
      group: role('horizon'),
      sort: `${role('effort')}:reverse`,
    };
    await as(jan).put('/ideas/view/default', view).expect(200);
    const changes = configChangePageSchema.parse(
      (await as(f.anna).get('/projects/IDEA/changes').expect(200)).body,
    );
    const made = changes.items.find((c) => c.action === 'board_view_default_changed');
    expect(made).toMatchObject({ actor: { id: jan.userId, name: 'Jan S.' }, subject: null });
    const effort = fields.find((x) => x.role === 'effort')!;
    const horizon = fields.find((x) => x.role === 'horizon')!;
    expect(made?.view).toEqual({
      ...view,
      fields: {
        [effort.id]: { name: effort.name, type: 'select', scale: true },
        [horizon.id]: { name: horizon.name, type: 'select', scale: false },
      },
    });
    expect(
      changes.items.filter((c) => c.action !== 'board_view_default_changed'),
    ).not.toContainEqual(expect.objectContaining({ view: expect.anything() }));
  });

  it('changes no view on an archived board: the default, an own view and its reset answer 409, and the stored rows stay', async () => {
    await as(ewa)
      .put('/ideas/view', { columns: ['owner'], group: 'owner', sort: 'title' })
      .expect(200);
    const before = await viewRows();
    await as(f.anna)
      .post('/projects/IDEA/archive', { version: await configVersion() })
      .expect(200);
    try {
      const archived = {
        statusCode: 409,
        code: 'project_archived',
        message: 'This project is archived.',
      };
      const view = { columns: ['health'], group: 'stage', sort: 'rank' };
      await as(jan).put('/ideas/view/default', view).expect(409).expect(archived);
      for (const who of [jan, ewa]) {
        await as(who).put('/ideas/view', view).expect(409).expect(archived);
        await as(who).delete('/ideas/view').expect(409).expect(archived);
      }
      expect(await viewRows()).toEqual(before);
    } finally {
      await as(f.anna)
        .post('/projects/IDEA/unarchive', { version: await configVersion() })
        .expect(200);
      await as(ewa).delete('/ideas/view').expect(200);
    }
  });

  it('answers 404 ideas_board_not_found to every view command while there is no board it reads', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'IDEA'`);
    try {
      const view = { columns: [], group: 'stage', sort: 'rank' };
      await as(ewa).put('/ideas/view', view).expect(404).expect({
        statusCode: 404,
        code: 'ideas_board_not_found',
        message: 'Ideas board not found',
      });
      await as(ewa).delete('/ideas/view').expect(404).expect({
        statusCode: 404,
        code: 'ideas_board_not_found',
        message: 'Ideas board not found',
      });
      await as(ewa).put('/ideas/view/default', view).expect(404).expect({
        statusCode: 404,
        code: 'ideas_board_not_found',
        message: 'Ideas board not found',
      });
    } finally {
      await rows(sql`update project set visibility = 'organisation_read' where key = 'IDEA'`);
    }
  });

  it('keeps the role matrix: a Viewer binding keeps a view only, an Admin binding does all, signed out none', async () => {
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    const maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    await as(f.anna).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna).put(`/projects/IDEA/members/${maja.userId}`, { role: 'Admin' }).expect(200);
    const board = await boardOf(f.anna);
    const { columns, group, sort } = board.boardView;
    const view = { columns, group, sort };
    const field = board.fields.find((x) => x.role === 'category')!;
    const routes = (who: Person) => [
      () => as(who).put('/ideas/view', view),
      () => as(who).put('/ideas/view/default', view),
      () => as(who).post('/ideas/fields', { name: `Lane ${who.userId}`, type: 'text' }),
      () => as(who).patch(`/ideas/fields/${field.id}`, { version: field.version, name: 'Kind' }),
      () => as(who).delete('/ideas/view'),
    ];
    const [put, makeDefault, add, patch, reset] = routes(tom);
    await put!().expect(200);
    await makeDefault!().expect(403);
    await add!().expect(403);
    await patch!().expect(403);
    await reset!().expect(200);
    const [, majaDefault, majaAdd] = routes(maja);
    await majaDefault!().expect(200);
    await majaAdd!().expect(201);
    for (const send of routes({ cookie: '', userId: 'nobody' })) await send().expect(401);
  });
});
