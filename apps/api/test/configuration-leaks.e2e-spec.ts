import { customFieldSchema, type Issue, projectSettingsSchema } from '@wilco/contracts';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows } from './support/db.js';
import { TEST_ORIGIN } from './support/env.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';
import { type SettingsRoute, settingsRoutes } from './support/settings-routes.js';

// The sweep of milestone 7 (Review Focus 6): SEC is private (Anna's), Tom an organisation Member without a binding, Piotr a Viewer of SEC.
describe('project configuration does not leak', () => {
  let f: Fleet;
  let tom: Person;
  let secType: string;
  let secStatus: string;
  const as = (who: Person) => client(f.app, who);
  const send = (who: Person, { method, path, body }: SettingsRoute) =>
    method === 'get' ? as(who).get(path) : as(who)[method](path, body);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await as(f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' })
      .expect(201);
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    const sec = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/SEC/settings').expect(200)).body,
    );
    secType = sec.project.types[0]?.id ?? '';
    secStatus = sec.project.statuses[0]?.id ?? '';
  });
  afterAll(() => f?.app.close());

  it('answers exactly like a missing key', async () => {
    const id = await uuidv7();
    const before = (await auditRows()).length;
    const routes = settingsRoutes('SEC', id);
    expect(routes).toHaveLength(15);
    for (const [hidden, missing] of routes.map((route, n) => [
      route,
      settingsRoutes('NOPE', id)[n],
    ])) {
      const answer = await send(tom, hidden as SettingsRoute);
      const other = await send(tom, missing as SettingsRoute);
      expect([hidden?.path, answer.status, answer.body.code, answer.body]).toEqual([
        hidden?.path,
        404,
        'project_not_found',
        other.body,
      ]);
    }
    expect((await auditRows()).length).toBe(before);
  });

  it('refuses a Viewer 403 on every settings command and records each refusal once, with its action', async () => {
    const id = await uuidv7();
    const routes = settingsRoutes('SEC', id);
    for (const route of routes.filter((r) => r.action === null))
      await send(f.piotr, route).expect(200);
    const commands = routes.filter((r) => r.action !== null);
    expect(commands).toHaveLength(13);
    for (const route of commands) {
      const before = (await auditRows()).length;
      const refused = await send(f.piotr, route).expect(403);
      expect(refused.body.code).toBe('forbidden');
      expect(
        (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.actor_id]),
      ).toEqual([[route.action, 'denied', f.piotr.userId]]);
    }
  });

  it('answers a status, type or field id of another project like a missing one', async () => {
    const version = await f.version();
    const missing = await uuidv7();
    const retired = customFieldSchema.parse(
      (await as(f.anna).post('/fields', { name: 'Old code', type: 'text' }).expect(201)).body,
    );
    await as(f.anna).post(`/fields/${retired.id}/retire`, { version: 1 }).expect(200);
    for (const [path, body, other, code] of [
      [`/types/${secType}`, { version, name: 'Mine' }, `/types/${missing}`, 'type_not_found'],
      [`/types/${secType}/retire`, { version }, `/types/${missing}/retire`, 'type_not_found'],
      [
        `/statuses/${secStatus}`,
        { version, name: 'Mine' },
        `/statuses/${missing}`,
        'status_not_found',
      ],
      [
        `/statuses/${secStatus}/retire`,
        { version },
        `/statuses/${missing}/retire`,
        'status_not_found',
      ],
    ] as const) {
      const method = path.endsWith('/retire') ? 'post' : 'patch';
      const foreign = await as(f.anna)[method](`/projects/FLT${path}`, body).expect(404);
      const unknown = await as(f.anna)[method](`/projects/FLT${other}`, body).expect(404);
      expect([foreign.body.code, foreign.body]).toEqual([code, unknown.body]);
    }
    const field = { version, enabled: true, required: false, typeIds: null };
    const gone = await as(f.anna).put(`/projects/FLT/fields/${retired.id}`, field).expect(404);
    const unknown = await as(f.anna).put(`/projects/FLT/fields/${missing}`, field).expect(404);
    expect([gone.body.code, gone.body]).toEqual(['field_not_found', unknown.body]);
    expect(await f.version()).toBe(version);
  });

  it('lets no token reach a settings route', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    for (const route of [...settingsRoutes('FLT', await uuidv7()), FIELDS_ROUTE]) {
      const call = request(f.app.getHttpServer())
        [route.method](`/api/v1${route.path}`)
        .set('Origin', TEST_ORIGIN)
        .set('Authorization', `Bearer ${token.secret}`);
      const answer = await (route.method === 'get' ? call : call.send(route.body));
      expect([route.path, answer.status, answer.body.code]).toEqual([
        route.path,
        401,
        'unauthenticated',
      ]);
    }
  });

  it('keeps an archived project readable and every write refused', async () => {
    await as(f.anna)
      .post('/projects', { key: 'ARC', name: 'Archive', template: 'software' })
      .expect(201);
    const issue = (await as(f.anna).post('/projects/ARC/issues', { title: 'Frozen' }).expect(201))
      .body as Issue;
    const settings = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/ARC/settings').expect(200)).body,
    );
    const version = settings.project.configVersion;
    await as(f.anna).post('/projects/ARC/archive', { version }).expect(200);
    const before = [(await eventRows()).length, (await auditRows()).length];
    for (const path of [
      '/projects/ARC',
      '/projects/ARC/settings',
      '/projects/ARC/changes',
      `/issues/${issue.key}`,
    ])
      await as(f.piotr).get(path).expect(200);
    const archived = (answer: request.Response) =>
      expect([answer.status, answer.body.code]).toEqual([409, 'project_archived']);
    archived(await as(f.anna).post('/projects/ARC/issues', { title: 'More' }));
    archived(await as(f.anna).patch(`/issues/${issue.key}`, { version: 1, title: 'Thawed' }));
    const done = settings.project.statuses.find((s) => s.name === 'Done')?.id;
    archived(
      await as(f.anna).post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: done }),
    );
    archived(
      await as(f.anna).post('/projects/ARC/types', {
        version: version + 1,
        name: 'Spike',
        icon: 'task',
        level: 'standard',
      }),
    );
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      expect(
        (await callTool(mcp, 'create_issue', { project: 'ARC', title: 'More' })).structured,
      ).toEqual({ error: { code: 'project_archived', message: 'This project is archived.' } });
    } finally {
      await mcp.close();
    }
    // Nothing written: no history; the audit log gained only the token made for the MCP call.
    expect((await eventRows()).length).toBe(before[0]);
    expect((await auditRows()).slice(before[1] ?? 0).map((e) => e.action)).toEqual([
      'token_created',
    ]);
  });
});

const FIELDS_ROUTE: SettingsRoute = {
  method: 'post',
  path: '/fields',
  body: { name: 'Customer', type: 'text' },
  action: 'custom_field_created',
};
