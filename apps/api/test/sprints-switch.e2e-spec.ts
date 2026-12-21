import {
  configChangePageSchema,
  type ProjectDetail,
  projectDetailSchema,
  projectSettingsSchema,
  sprintListSchema,
} from '@wilco/contracts';
import { auditRows } from './support/db.js';
import { createIssue, day, type Fleet, place, planSprint, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// A project without sprints (sprints switch design): Software team on, Simple off, Ideas none; switched by the project's Admins in Settings › General; off hides, never deletes.
describe('the sprints switch', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const read = async (key: string, who: Person = f.anna): Promise<ProjectDetail> =>
    projectDetailSchema.parse((await as(who).get(`/projects/${key}`).expect(200)).body);
  const sprintsOf = async (key = 'FLT') =>
    sprintListSchema.parse((await as(f.anna).get(`/projects/${key}/sprints`).expect(200)).body);
  const turn = (sprints: boolean, version: number, who: Person = f.anna, key = 'FLT') =>
    as(who).patch(`/projects/${key}`, { version, sprints });

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'simple' })
      .expect(201);
    await as(f.anna)
      .post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('a Software team project starts with sprints on, a Simple one off, Ideas off', async () => {
    expect((await read('FLT')).sprints).toBe(true);
    expect((await read('DPF')).sprints).toBe(false);
    expect((await read('IDEA')).sprints).toBe(false);
    // The project list says it too.
    const list = (await as(f.anna).get('/projects').expect(200)).body as ProjectDetail[];
    expect(list.map((p) => [p.key, p.sprints])).toEqual(
      expect.arrayContaining([
        ['FLT', true],
        ['DPF', false],
        ['IDEA', false],
      ]),
    );
  });

  it('an Admin switches sprints off and on; each writes one entry', async () => {
    const version = await f.version();
    const off = projectSettingsSchema.parse((await turn(false, version).expect(200)).body);
    expect(off.project).toMatchObject({ sprints: false, configVersion: version + 1 });
    expect((await read('FLT')).sprints).toBe(false);
    // The same value again changes nothing.
    const same = projectSettingsSchema.parse((await turn(false, version + 1).expect(200)).body);
    expect(same.project.configVersion).toBe(version + 1);
    await turn(true, version + 1).expect(200);
    expect((await read('FLT')).sprints).toBe(true);
    expect((await auditRows('project_sprints_changed')).map((e) => e.details)).toEqual([
      { from: true, to: false },
      { from: false, to: true },
    ]);
    const changes = configChangePageSchema.parse(
      (await as(f.anna).get('/projects/FLT/changes').expect(200)).body,
    );
    expect(
      changes.items
        .filter((c) => c.action === 'project_sprints_changed')
        .map((c) => [c.actor?.id, c.enabled]),
    ).toEqual([
      [f.anna.userId, true],
      [f.anna.userId, false],
    ]);
  });

  it('a Member cannot switch', async () => {
    const before = (await auditRows()).length;
    const refused = await turn(false, await f.version(), f.piotr).expect(403);
    expect(refused.body.code).toBe('forbidden');
    expect((await read('FLT')).sprints).toBe(true);
    // Recorded as every refused general change is (visibility too).
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome])).toEqual([
      ['project_updated', 'denied'],
    ]);
  });

  it('an Ideas project has no sprints to switch on', async () => {
    const version = (await read('IDEA')).configVersion;
    const refused = await turn(true, version, f.anna, 'IDEA').expect(422);
    expect(refused.body).toMatchObject({ code: 'validation_failed', fields: { sprints: 'ideas' } });
    expect((await read('IDEA')).sprints).toBe(false);
  });

  it('switching off is refused while a sprint runs', async () => {
    await planSprint(f, { startDate: await day(0) });
    const version = await f.version();
    const refused = await turn(false, version).expect(409);
    expect(refused.body).toMatchObject({ code: 'sprint_running', message: 'End Sprint 1 first.' });
    expect((await read('FLT')).sprints).toBe(true);
    expect(await f.version()).toBe(version);
    await as(f.anna).post('/projects/FLT/sprints/1/end').expect(200);
  });

  it('planned sprints come back as they were', async () => {
    await planSprint(f, { startDate: await day(3), goal: 'Night shift' });
    const one = await createIssue(f, { title: 'Scanner at gate 3' });
    const two = await createIssue(f, { title: 'Dock door sensor' });
    await place(f, { keys: [one.key, two.key], sprint: 2 });
    const before = await sprintsOf();
    expect(before.sprints.map((s) => [s.number, s.state, s.goal])).toEqual([
      [2, 'planned', 'Night shift'],
    ]);
    const inSprint = async () =>
      (
        (await as(f.anna).get('/projects/FLT/issues?sprint=2').expect(200)).body as {
          items: { key: string }[];
        }
      ).items.map((i) => i.key);
    expect(await inSprint()).toEqual([one.key, two.key]);

    const version = await f.version();
    await turn(false, version).expect(200);
    await turn(true, version + 1).expect(200);

    expect(await sprintsOf()).toEqual(before);
    expect(await inSprint()).toEqual([one.key, two.key]);
  });
});
