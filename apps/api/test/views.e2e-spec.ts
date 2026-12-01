import { type ProjectView, projectViewListSchema, projectViewSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { auditRows, one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { TEST_ORIGIN } from './support/env.js';
import { tokenFor } from './support/mcp.js';

// Saved views (design 2026-11-30-wilco-views, "Routes and contracts"): read by whoever reads the project, written by its Members and Admins, refused and recorded for a Viewer and a read token, each write audited by ids.
describe('saved views', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const view = (body: unknown) => projectViewSchema.parse(body);
  const save = async (name: string, query = 'type=Bug', page = 'board', who = f.anna) =>
    view((await as(who).post('/projects/FLT/views', { page, name, query }).expect(201)).body);
  const list = async (who = f.anna, key = 'FLT') =>
    projectViewListSchema.parse((await as(who).get(`/projects/${key}/views`).expect(200)).body);
  const names = async () => (await list()).map((each) => each.name);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('saves a view at the end of the list, in canonical form, made and changed by its maker', async () => {
    const made = await save('Customer bugs', 'scope=sprint&label=customer reported&type=Bug');
    expect(made).toMatchObject({
      page: 'board',
      name: 'Customer bugs',
      query: 'type=Bug&label=customer+reported&scope=sprint',
      position: 0,
      version: 1,
      createdBy: { id: f.anna.userId, name: 'Anna K.' },
      updatedBy: { id: f.anna.userId, name: 'Anna K.' },
    });
    const second = await save('Tablet work', 'label=tablet', 'issues', f.piotr);
    expect(second.position).toBe(1);
    expect(await names()).toEqual(['Customer bugs', 'Tablet work']);
    const entries = await auditRows('view_created');
    expect(entries.map((e) => [e.outcome, e.target_type, e.target_id, e.details])).toEqual([
      ['success', 'project', f.fleet.id, { viewId: made.id, page: 'board' }],
      ['success', 'project', f.fleet.id, { viewId: second.id, page: 'issues' }],
    ]);
  });

  it('refuses a query its page does not keep, never dropping a value', async () => {
    for (const query of ['status=Done', 'text=pump', 'priority=urgent', '', 'view=x'])
      expect(
        (
          await as(f.anna)
            .post('/projects/FLT/views', { page: 'board', name: 'X', query })
            .expect(422)
        ).body.code,
      ).toBe('view_query');
  });

  it('refuses a name another view holds, whatever its case', async () => {
    const { body } = await as(f.anna)
      .post('/projects/FLT/views', { page: 'board', name: 'customer BUGS', query: 'type=Bug' })
      .expect(409);
    expect(body.code).toBe('view_name_taken');
  });

  it('renames and changes a view at the version read, and refuses a stale version', async () => {
    const [bugs] = await list();
    if (!bugs) throw new Error('No view.');
    const renamed = view(
      (
        await as(f.piotr)
          .patch(`/projects/FLT/views/${bugs.id}`, { version: 1, name: 'Bugs' })
          .expect(200)
      ).body,
    );
    expect(renamed).toMatchObject({ name: 'Bugs', version: 2, updatedBy: { id: f.piotr.userId } });
    expect(renamed.createdBy.id).toBe(f.anna.userId);
    const stale = await as(f.anna)
      .patch(`/projects/FLT/views/${bugs.id}`, { version: 1, query: 'type=Task' })
      .expect(409);
    expect(stale.body.code).toBe('view_changed');
    await as(f.anna)
      .patch(`/projects/FLT/views/${bugs.id}`, { version: 2, name: 'Tablet work' })
      .expect(409);
    const entries = await auditRows('view_changed');
    expect(entries.map((e) => [e.outcome, e.details])).toEqual([
      ['success', { viewId: bugs.id, fields: ['name'] }],
    ]);
  });

  it('orders the views by every id once', async () => {
    const before = await list();
    const ids = before.map((each) => each.id).toReversed();
    await as(f.anna)
      .put('/projects/FLT/views/order', { ids: ids.slice(1) })
      .expect(422);
    await as(f.anna)
      .put('/projects/FLT/views/order', { ids: [...ids, ids[0]] })
      .expect(422);
    const after = projectViewListSchema.parse(
      (await as(f.anna).put('/projects/FLT/views/order', { ids }).expect(200)).body,
    );
    expect(after.map((each) => each.id)).toEqual(ids);
    expect((await auditRows('views_reordered')).map((e) => e.details)).toEqual([{}]);
  });

  it('removes a view softly and puts it back with the same id at its old place, unless it changed meanwhile', async () => {
    const [first, second] = await list();
    if (!first || !second) throw new Error('Two views expected.');
    await as(f.anna)
      .delete(`/projects/FLT/views/${first.id}?version=${first.version + 1}`)
      .expect(409);
    const removed = view(
      (
        await as(f.anna)
          .delete(`/projects/FLT/views/${first.id}?version=${first.version}`)
          .expect(200)
      ).body,
    );
    expect(await names()).toEqual([second.name]);
    // The stale version of the removal is refused, so an old Undo never overwrites a later one.
    await as(f.anna)
      .post(`/projects/FLT/views/${first.id}/restore`, { version: first.version })
      .expect(409);
    const back = view(
      (
        await as(f.anna)
          .post(`/projects/FLT/views/${first.id}/restore`, { version: removed.version })
          .expect(201)
      ).body,
    );
    expect(back.id).toBe(first.id);
    expect((await list()).map((each) => each.id)).toEqual([first.id, second.id]);
  });

  it('refuses to put a view back onto a name taken meanwhile', async () => {
    const gone = await save('Night shift');
    const removed = view(
      (await as(f.anna).delete(`/projects/FLT/views/${gone.id}?version=1`).expect(200)).body,
    );
    await save('NIGHT shift');
    const { body } = await as(f.anna)
      .post(`/projects/FLT/views/${gone.id}/restore`, { version: removed.version })
      .expect(409);
    expect(body.code).toBe('view_name_taken');
  });

  it('refuses a Viewer and a read token 403 and records it; a non-reader meets a missing project', async () => {
    await as(f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    const hidden = await as(f.piotr).get('/projects/HRB/views').expect(404);
    expect(hidden.body).toEqual((await as(f.piotr).get('/projects/NOPE/views').expect(404)).body);
    await as(f.anna)
      .post('/projects/HRB/views', { page: 'board', name: 'Mine', query: 'type=Bug' })
      .expect(201);
    await as(f.anna).put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    expect((await list(f.piotr, 'HRB')).map((each) => each.name)).toEqual(['Mine']);
    const audited = (await auditRows()).length;
    await as(f.piotr)
      .post('/projects/HRB/views', { page: 'board', name: 'Yours', query: 'type=Bug' })
      .expect(403);
    const [mine] = await list(f.piotr, 'HRB');
    if (!mine) throw new Error('A view expected.');
    await as(f.piotr)
      .patch(`/projects/HRB/views/${mine.id}`, { version: 1, name: 'Ours' })
      .expect(403);
    // A token reaches no REST route: the same 401 as on every other.
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    await request(f.app.getHttpServer())
      .post('/api/v1/projects/HRB/views')
      .set('Authorization', `Bearer ${token.secret}`)
      .set('Origin', TEST_ORIGIN)
      .send({ page: 'board', name: 'Token', query: 'type=Bug' })
      .expect(401);
    const entries = (await auditRows()).slice(audited);
    expect(
      entries
        .filter((e) => e.action.startsWith('view'))
        .map((e) => [e.action, e.outcome, e.target_id, e.details]),
    ).toEqual([
      ['view_created', 'denied', harbour, { page: 'board' }],
      ['view_changed', 'denied', harbour, { viewId: mine.id }],
    ]);
    expect(await names()).not.toContain('Ours');
  });

  it('refuses every write in an archived project', async () => {
    const version = await f.version();
    const [some] = await list();
    if (!some) throw new Error('A view expected.');
    await as(f.anna).post('/projects/FLT/archive', { version }).expect(200);
    const refused = await as(f.anna)
      .patch(`/projects/FLT/views/${some.id}`, { version: some.version, name: 'Late' })
      .expect(409);
    expect(refused.body.code).toBe('project_archived');
    await as(f.anna)
      .post('/projects/FLT/unarchive', { version: version + 1 })
      .expect(200);
  });

  it('keeps fifty views at most and says so without the number', async () => {
    const live = (await list()).length;
    for (let at = live; at < 50; at += 1) await save(`View ${at}`);
    const { body } = await as(f.anna)
      .post('/projects/FLT/views', { page: 'board', name: 'One more', query: 'type=Bug' })
      .expect(409);
    expect(body.code).toBe('views_full');
    expect(body.message).not.toMatch(/\d/);
  });

  it("rewrites saved queries when a status or a type is renamed, in the rename's own transaction", async () => {
    const saved: ProjectView[] = await list();
    const removable = saved.slice(-3);
    for (const each of removable)
      await as(f.anna).delete(`/projects/FLT/views/${each.id}?version=${each.version}`).expect(200);
    const mixed = await save('Mixed', 'status=in progress&status=Done&type=bug', 'issues');
    await as(f.anna)
      .patch(`/projects/FLT/statuses/${f.status('In progress').id}`, {
        version: await f.version(),
        name: 'Doing',
      })
      .expect(200);
    await as(f.anna)
      .patch(`/projects/FLT/types/${f.type('Bug').id}`, {
        version: await f.version(),
        name: 'Defect',
      })
      .expect(200);
    const after = (await list()).find((each) => each.id === mixed.id);
    expect(after?.query).toBe('status=Doing&status=Done&type=Defect');
    const stored = await rows(
      sql<{ query: string }>`select query from project_view where id = ${mixed.id}::uuid`,
    );
    expect(stored).toEqual([{ query: 'status=Doing&status=Done&type=Defect' }]);
    // Each rewrite is a change: a write read before it is stale, so it cannot bring the old name back.
    expect(after?.version).toBe(mixed.version + 2);
    const stale = await as(f.piotr)
      .patch(`/projects/FLT/views/${mixed.id}`, {
        version: mixed.version,
        query: 'status=In progress&type=Bug',
      })
      .expect(409);
    expect(stale.body.code).toBe('view_changed');
    // A removed view is rewritten too, at its removal's version, so its Undo still puts it back, renamed.
    const [gone] = removable;
    if (!gone) throw new Error('A removed view expected.');
    const back = view(
      (
        await as(f.anna)
          .post(`/projects/FLT/views/${gone.id}/restore`, { version: gone.version + 1 })
          .expect(201)
      ).body,
    );
    expect(back.query).toBe('type=Defect');
  });

  it('names each view in Settings › Changes as it is named now, removed ones too', async () => {
    const { body } = await as(f.anna).get('/projects/FLT/changes').expect(200);
    const viewEntries = (body.items as { action: string; subject: string | null }[]).filter((e) =>
      e.action.startsWith('view'),
    );
    expect(viewEntries.length).toBeGreaterThan(0);
    expect(viewEntries.every((e) => e.action === 'views_reordered' || e.subject !== null)).toBe(
      true,
    );
  });
});
