import {
  issueSchema,
  projectSettingsSchema,
  type ProjectSettings,
  type WorkflowTarget,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe("a project's workflow", () => {
  let f: Fleet;
  let current: ProjectSettings;
  let other: string; // a status of another project
  const as = () => client(f.app, f.anna);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const statusId = (name: string) =>
    current.project.statuses.find((s) => s.name === name)?.id ?? '';
  const every = (): WorkflowTarget[] =>
    current.project.statuses.map((s) => ({ toStatusId: s.id, from: 'any' }));
  const sourcesOf = (name: string) =>
    current.project.transitions
      .filter((t) => t.toStatusId === statusId(name))
      .map((t) => t.fromStatusId);
  const put = (targets: unknown[], at = version()) =>
    as().put('/projects/FLT/workflow', { version: at, targets });

  beforeAll(async () => {
    f = await startFleet();
    await as().post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' }).expect(201);
    const sim = projectSettingsSchema.parse(
      (await as().get('/projects/SIM/settings').expect(200)).body,
    );
    other = sim.project.statuses[0]?.id ?? '';
    current = await f.settings();
  });
  afterAll(() => f?.app.close());

  it('narrows one target to explicit sources, and issues follow it', async () => {
    const targets = every().map((t) =>
      t.toStatusId === statusId('In QA')
        ? { toStatusId: t.toStatusId, from: [statusId('Ready for QA')] }
        : t,
    );
    parsed((await put(targets).expect(200)).body);
    expect(sourcesOf('In QA')).toEqual([statusId('Ready for QA')]);
    expect(
      current.project.transitions
        .filter((t) => t.toStatusId === statusId('In QA'))
        .map((t) => t.name),
    ).toEqual(['In QA']);
    expect(version()).toBe(2);
    const issue = await createIssue(f, { title: 'Pinch zoom lags' });
    expect(
      (
        await as()
          .post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: statusId('In QA') })
          .expect(422)
      ).body.code,
    ).toBe('transition_not_allowed');
    expect(issue.transitions.map((t) => t.name)).not.toContain('In QA');
    await as()
      .post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: statusId('Ready for QA') })
      .expect(200);
    const ready = issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body);
    expect(ready.transitions.map((t) => t.name)).toContain('In QA');
    expect(
      (await auditRows('workflow_changed')).map((e) => [e.outcome, e.target_id, e.details]),
    ).toEqual([['success', f.fleet.id, { statusIds: [statusId('In QA')] }]]);
  });
  it('allows a target nothing reaches', async () => {
    const targets = every().map((t) => {
      if (t.toStatusId === statusId('Ready for QA')) return { toStatusId: t.toStatusId, from: [] };
      if (t.toStatusId === statusId('In QA'))
        return { toStatusId: t.toStatusId, from: [statusId('Ready for QA')] };
      return t;
    });
    parsed((await put(targets).expect(200)).body);
    expect(sourcesOf('Ready for QA')).toEqual([]);
    expect((await auditRows('workflow_changed')).at(-1)?.details).toEqual({
      statusIds: [statusId('Ready for QA')],
    });
  });
  it('writes nothing for the same workflow again, in any order', async () => {
    const targets = every().map((t) => {
      if (t.toStatusId === statusId('Ready for QA')) return { toStatusId: t.toStatusId, from: [] };
      if (t.toStatusId === statusId('In QA'))
        return { toStatusId: t.toStatusId, from: [statusId('Ready for QA')] };
      return t;
    });
    const before = (await auditRows()).length;
    const at = version();
    parsed((await put(targets.reverse()).expect(200)).body);
    expect([version(), (await auditRows()).length]).toEqual([at, before]);
  });
  it('writes nothing for the same sources of a target in another order', async () => {
    const two = [statusId('Ready for QA'), statusId('In progress')];
    const withTwo = (from: string[]) =>
      every().map((t) => {
        if (t.toStatusId === statusId('Ready for QA'))
          return { toStatusId: t.toStatusId, from: [] };
        return t.toStatusId === statusId('In QA') ? { toStatusId: t.toStatusId, from } : t;
      });
    parsed((await put(withTwo(two)).expect(200)).body);
    const before = (await auditRows()).length;
    const at = version();
    parsed((await put(withTwo([...two].reverse())).expect(200)).body);
    expect([version(), (await auditRows()).length]).toEqual([at, before]);
  });
  it('refuses a stale version with the current one', async () => {
    expect((await put(every(), version() - 1).expect(409)).body).toMatchObject({
      code: 'version_conflict',
      version: version(),
    });
  });
  it.each<[string, (t: WorkflowTarget[]) => unknown[]]>([
    ['a status left out', (t) => t.slice(1)],
    ['a status twice', (t) => [...t, t[0]]],
    ['a status of another project', (t) => [...t.slice(1), { toStatusId: other, from: 'any' }]],
    [
      'a source that is not a status of the project',
      (t) => [{ ...t[0], from: [other] }, ...t.slice(1)],
    ],
    [
      'a move from a status to itself',
      (t) => [{ ...t[0], from: [t[0]?.toStatusId] }, ...t.slice(1)],
    ],
    [
      'a source twice',
      (t) => [{ ...t[0], from: [statusId('Done'), statusId('Done')] }, ...t.slice(1)],
    ],
  ])('refuses %s', async (_name, change) => {
    const before = (await auditRows()).length;
    expect((await put(change(every())).expect(422)).body.fields).toEqual({
      targets: 'invalid_value',
    });
    expect((await auditRows()).length).toBe(before);
  });
  it('refuses a retired status as a target or a source', async () => {
    parsed(
      (
        await as()
          .post('/projects/FLT/statuses', {
            version: version(),
            name: 'Parked',
            category: 'todo',
            color: 'st-todo',
          })
          .expect(200)
      ).body,
    );
    const parked = statusId('Parked');
    parsed(
      (
        await as()
          .post(`/projects/FLT/statuses/${parked}/retire`, { version: version() })
          .expect(200)
      ).body,
    );
    expect(
      (await put([...every(), { toStatusId: parked, from: 'any' }]).expect(422)).body.fields,
    ).toEqual({ targets: 'invalid_value' });
    const [first, ...rest] = every();
    expect((await put([{ ...first, from: [parked] }, ...rest]).expect(422)).body.fields).toEqual({
      targets: 'invalid_value',
    });
  });
  it('refuses a Member with 403 and records it', async () => {
    expect(
      (
        await client(f.app, f.piotr)
          .put('/projects/FLT/workflow', { version: version(), targets: every() })
          .expect(403)
      ).body.code,
    ).toBe('forbidden');
    expect((await auditRows('workflow_changed')).at(-1)).toMatchObject({
      outcome: 'denied',
      actor_id: f.piotr.userId,
    });
  });
  it('restores every move with every target from any status', async () => {
    parsed((await put(every()).expect(200)).body);
    expect(current.project.transitions).toHaveLength(current.project.statuses.length);
    expect(current.project.transitions.every((t) => t.fromStatusId === null)).toBe(true);
    expect(current.project.transitions.map((t) => t.name)).toEqual(
      current.project.statuses.map((s) => s.name),
    );
    expect((await auditRows('workflow_changed')).at(-1)?.details).toEqual({
      statusIds: [statusId('Ready for QA'), statusId('In QA')],
    });
  });
  it('rewrites a target stored as reached from any status and from listed ones, when sent as any', async () => {
    // A state only SQL by hand makes: the templates and this route write one or the other.
    await rows(
      sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${f.fleet.id}, ${statusId('In QA')}, ${statusId('Done')}, 'Done')`,
    );
    const at = version();
    parsed((await put(every()).expect(200)).body);
    expect(sourcesOf('Done')).toEqual([null]);
    expect(version()).toBe(at + 1);
    expect((await auditRows('workflow_changed')).at(-1)?.details).toEqual({
      statusIds: [statusId('Done')],
    });
  });
});
