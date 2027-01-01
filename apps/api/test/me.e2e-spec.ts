import { createMongoAbility, subject } from '@casl/ability';
import type { INestApplication } from '@nestjs/common';
import { meSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { countQueries, freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { LIST_TOOLS, mcpPost, tokenFor } from './support/mcp.js';
import { startBoard, startDelivery, startIdeasOf } from './support/ideas.js';

// Routes anyone may call without a session. Adding a route to this list is a decision, not a fix for a failing test.
// The two OAuth endpoints are public by the MCP sign-in design: a client registers and trades its code before it holds any session or token.
const PUBLIC_ROUTES = [
  'GET /api/v1/auth/methods',
  // The MCP file links carry their own signed ticket instead of a session (attachments design, "Over MCP").
  'GET /api/v1/mcp-files/:ticket',
  // The support portal's sign-in pages (Customer Service design, "Sign-in for customers").
  'GET /api/v1/portal/hello',
  'GET /healthz',
  'GET /readyz',
  'POST /api/v1/oauth/register',
  'POST /api/v1/oauth/token',
  'POST /api/v1/portal/sign-in',
  'POST /api/v1/sign-in/link',
  'PUT /api/v1/mcp-files/:ticket',
];

describe('who am I', () => {
  let app: INestApplication;
  const me = (cookie?: string) => {
    const call = request(app.getHttpServer()).get('/api/v1/me');
    return cookie ? call.set('Cookie', cookie) : call;
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app?.close());
  it('tells anyone which sign-in methods are on', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/methods')
      .expect(200, { google: true, email: false, dev: true });
    const noGoogle = await startApp({
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    await request(noGoogle.getHttpServer())
      .get('/api/v1/auth/methods')
      .expect(200, { google: false, email: false, dev: true });
    await noGoogle.close();
  });
  it('answers 401 as JSON without a session, and with a made-up cookie', async () => {
    const response = await me().expect(401);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body.code).toBe('unauthenticated');
    await me('better-auth.session_token=made-up.value').expect(401);
  });
  it.each([
    ['anna@example.com', 'Anna K.', 'Owner', true],
    ['piotr@example.com', 'Piotr', 'Member', false],
  ] as const)('describes %s', async (email, name, role, mayNameOwners) => {
    const person = await signInAs(app, email, name);
    const body = meSchema.parse((await me(person.cookie).expect(200)).body);
    expect(body.user).toEqual({ id: person.userId, name, email, image: null, avatar: null });
    expect(body.organisationRole).toBe(role);
    // The install's setting, so the web draws a remote picture as a link where the CSP would block it.
    expect(body.remoteImages).toBe(false);
    const ability = createMongoAbility(body.rules as never);
    expect(ability.can('read', 'Organisation')).toBe(true);
    expect(ability.can('nameOwner', 'Organisation')).toBe(mayNameOwners);
    // The rules go to the browser: no ids and no addresses in them.
    const rules = JSON.stringify(body.rules);
    expect(rules).not.toContain(person.userId);
    expect(rules).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });
  it('sends no token rule to the browser, so the rules still name no one', async () => {
    const person = await signInAs(app, 'anna@example.com', 'Anna K.');
    const body = meSchema.parse((await me(person.cookie).expect(200)).body);
    expect(body.rules.filter((rule) => [rule.subject].flat().includes('Token'))).toEqual([]);
  });
  it('sends the project and issue rules to the browser', async () => {
    for (const [email, name, mayCreate, mayReadPrivate] of [
      ['anna@example.com', 'Anna K.', true, true],
      ['piotr@example.com', 'Piotr', false, false],
    ] as const) {
      const person = await signInAs(app, email, name);
      const ability = createMongoAbility(
        meSchema.parse((await me(person.cookie).expect(200)).body).rules as never,
      );
      expect([
        ability.can('create', 'Project'),
        ability.can('read', 'Project'),
        ability.can('transition', 'Issue'),
      ]).toEqual([mayCreate, true, true]);
      // The conditions reach the browser too, not only the actions.
      expect([
        ability.can('read', subject('Project', { visibility: 'organisation' })),
        ability.can('read', subject('Project', { visibility: 'private' })),
        ability.can('update', subject('Issue', { projectVisibility: 'private' })),
      ]).toEqual([true, mayReadPrivate, mayReadPrivate]);
    }
  });
  it('stops a disabled person who still has a session', async () => {
    const jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect(await rows(sql`select 1 from session where user_id = ${jan.userId}`)).toHaveLength(1);
    const response = await me(jan.cookie).expect(401);
    expect(response.body.code).toBe('unauthenticated');
  });
  it('ends a session 30 days after its sign-in, however often it was used', async () => {
    const maja = await signInAs(app, 'maja@example.com', 'Maja W.');
    // Used every day since: Better Auth moved its end each time, never its start.
    const signedIn = (age: string) =>
      rows(
        sql`update session set created_at = now() - ${age}::interval where user_id = ${maja.userId}`,
      );
    await signedIn('29 days 23 hours');
    await me(maja.cookie).expect(200);
    await signedIn('30 days 1 minute');
    expect((await me(maja.cookie).expect(401)).body.code).toBe('unauthenticated');
    expect(await rows(sql`select 1 from session where user_id = ${maja.userId}`)).toEqual([]);
  });
  // Connect and people design: the sidebar's Connect row stands out until one of the person's own assistants has connected, by a sign-in or a token that was used, while that connection still works.
  it('says whether one of my assistants has connected', async () => {
    const olek = await signInAs(app, 'olek@example.com', 'Olek B.');
    const ewa = await signInAs(app, 'ewa@example.com', 'Ewa N.');
    const connected = async (who: { cookie: string }) =>
      meSchema.parse((await me(who.cookie).expect(200)).body).assistantConnected;
    const token = async (who: { userId: string }, name: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, expires_at) select id, ${who.userId}, ${name}, sha256(convert_to(${name}, 'UTF8')), 'wilco_' || left(md5(${name}), 8), 'issues:read', now() + interval '7 days' from organisation returning id`,
        )
      ).id;
    expect(await connected(olek)).toBe(false);
    // A token made but never used is no connection; someone else's use is not mine.
    const made = await token(olek, 'olek');
    const other = await token(ewa, 'ewa1');
    await rows(sql`update api_token set last_used_at = now() where id = ${other}`);
    expect(await connected(olek)).toBe(false);
    expect(await connected(ewa)).toBe(true);
    await rows(sql`update api_token set last_used_at = now() where id = ${made}`);
    expect(await connected(olek)).toBe(true);
    // A connection that ended, revoked or expired, connects nobody: Connect stands out again.
    await rows(
      sql`update api_token set created_at = now() - interval '3 days', expires_at = now() - interval '1 minute' where id = ${made}`,
    );
    expect(await connected(olek)).toBe(false);
    await rows(
      sql`update api_token set expires_at = now() + interval '7 days', revoked_at = now() where id = ${made}`,
    );
    expect(await connected(olek)).toBe(false);
    // A sign-in counts once it exists: the assistant itself traded its code for it.
    const jan = await signInAs(app, 'jan.s@example.com', 'Jan S.');
    await rows(
      sql`insert into oauth_client (id, name, redirect_uris) values ('me-client', 'Claude Code (wilco)', '{http://127.0.0.1/cb}')`,
    );
    const signIn = await token(jan, 'jan1');
    expect(await connected(jan)).toBe(false);
    await rows(sql`update api_token set oauth_client_id = 'me-client' where id = ${signIn}`);
    expect(await connected(jan)).toBe(true);
  });
  it('stamps when I was last seen in a browser, at most once an hour', async () => {
    const ewa = await signInAs(app, 'ewa.n@example.com', 'Ewa N.');
    const seen = async () =>
      (
        await one(
          sql<{ at: Date | null }>`select last_seen_at as at from "user" where id = ${ewa.userId}`,
        )
      ).at;
    await me(ewa.cookie).expect(200);
    expect(Date.now() - (await seen())!.getTime()).toBeLessThan(60_000);
    // Within the hour nothing is written.
    await rows(
      sql`update "user" set last_seen_at = now() - interval '59 minutes' where id = ${ewa.userId}`,
    );
    const within = await seen();
    // The session already carries the stamp, so the guard does not even send the update.
    const { queries } = await countQueries(() => me(ewa.cookie).expect(200));
    expect(queries.filter((text) => /last_seen_at" = now\(\)/.test(text))).toEqual([]);
    expect(await seen()).toEqual(within);
    // Past it, the visit is stamped again.
    await rows(
      sql`update "user" set last_seen_at = now() - interval '61 minutes' where id = ${ewa.userId}`,
    );
    const stamped = await countQueries(() => me(ewa.cookie).expect(200));
    expect(stamped.queries.filter((text) => /last_seen_at" = now\(\)/.test(text))).toHaveLength(1);
    expect(Date.now() - (await seen())!.getTime()).toBeLessThan(60_000);
    // Two quick visits write once: the second finds the stamp the first left.
    await rows(sql`update "user" set last_seen_at = null where id = ${ewa.userId}`);
    const twice = await countQueries(async () => {
      await me(ewa.cookie).expect(200);
      await me(ewa.cookie).expect(200);
    });
    expect(twice.queries.filter((text) => /last_seen_at" = now\(\)/.test(text))).toHaveLength(1);
    // An assistant's call with a token is no visit.
    const { secret } = await tokenFor(app, ewa);
    await rows(sql`update "user" set last_seen_at = null where id = ${ewa.userId}`);
    await mcpPost(app).set('Authorization', `Bearer ${secret}`).send(LIST_TOOLS).expect(200);
    expect(await seen()).toBeNull();
    // A refused request is no visit.
    await rows(
      sql`update "user" set last_seen_at = null, disabled_at = now() where id = ${ewa.userId}`,
    );
    await me(ewa.cookie).expect(401);
    expect(await seen()).toBeNull();
  });
  it('stops a person with no organisation role', async () => {
    const tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
    const response = await me(tom.cookie).expect(403);
    expect(response.body.code).toBe('no_organisation_role');
  });
  it('leaves health public, and an unknown path is a 404 without a session, never a 401', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/readyz').expect(200);
    const notFound = { statusCode: 404, code: 'not_found', message: 'Not found' };
    for (const path of ['/api/v1/x', '/api/x', '/mcp/x'])
      await request(app.getHttpServer()).get(path).expect(404, notFound);
    await request(app.getHttpServer()).post('/api/v1/x').send({}).expect(404, notFound); // no origin either: the guard never ran
  });
  it('guards every Nest route except the public ones', async () => {
    // Reads only the top-level Express router stack: routes inside a mounted sub-router or a plain middleware (Better Auth under /api/auth, milestone 5's /mcp mount outside Nest) are not listed here, so /mcp has its own enumeration test in mcp-http.e2e-spec.ts.
    const stack = (
      app.getHttpAdapter().getInstance() as {
        router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
      }
    ).router.stack;
    // A Nest handler is one Express route with one method. Nest also adds a route for every method on each path outside the global prefix, which only answers the JSON 404; any other route of several methods (an `@All()` handler) fails here, so it gets a decision too.
    const layers = stack.flatMap(({ route }) =>
      route ? [{ path: route.path, methods: Object.keys(route.methods) }] : [],
    );
    expect(layers.filter((l) => l.methods.length !== 1).map((l) => l.path)).toEqual([
      '/healthz',
      '/readyz',
    ]);
    const routes = layers
      .filter((l) => l.methods.length === 1)
      .map((l) => `${l.methods[0]?.toUpperCase()} ${l.path}`);
    expect(routes).toContain('GET /api/v1/me');
    const open: string[] = [];
    for (const route of routes) {
      const [method = '', path = ''] = route.split(' ');
      // Any path parameter gets a well-formed id, so the request reaches the route.
      const url = path.replaceAll(/:\w+/g, '0190b5a0-0000-7000-8000-000000000000');
      const response = await request(app.getHttpServer())[
        method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'
      ](url);
      if (response.status !== 401) open.push(route);
    }
    expect(open.sort()).toEqual(PUBLIC_ROUTES);
  });
  it('sends no rule that names a project to a Member who holds a project binding', async () => {
    const piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    const unbound = meSchema.parse((await me(piotr.cookie).expect(200)).body).rules;
    const { id } = await one(
      sql<{ id: string }>`insert into project (org_id, key, name, visibility, created_by)
        select o.id, 'SEC', 'Secret', 'private', ${piotr.userId}::uuid from organisation o returning id`,
    );
    // Admin: every project rule level (read, write, administer) is in the ability.
    await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
      select o.id, 'user', ${piotr.userId}::uuid, 'project', ${id}::uuid, 'Admin' from organisation o`);
    const body = meSchema.parse((await me(piotr.cookie).expect(200)).body);
    // The rules of the organisation role alone, whatever key a project rule conditions on.
    expect(body.rules).toEqual(unbound);
    expect(JSON.stringify(body.rules)).not.toContain(id);
    expect(
      body.rules.some((rule) =>
        Object.keys(rule.conditions ?? {}).some((key) => key === 'id' || key === 'projectId'),
      ),
    ).toBe(false);
  });
});

// Every Ideas the caller reads (Ideas per project design, "`Me.ideasBoards`"; plan task 2.1): the organisation's first, then each project's own by its project's name, with the role inherited from the project. Dispatch (DSP) is the organisation's, Jan S. its bound Member; Depot floor (DPF) is private to Anna K.; Ewa N. holds no binding.
describe('who am I: the Ideas I read', () => {
  let f: Fleet;
  let jan: Person;
  let ewa: Person;
  const boards = async (who: Person) =>
    meSchema.parse((await client(f.app, who).get('/me').expect(200)).body).ideasBoards;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await startDelivery(f, 'DSP', 'Dispatch');
    await startDelivery(f, 'DPF', 'Depot floor', 'private');
    await client(f.app, f.anna)
      .put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' })
      .expect(200);
  });
  afterAll(() => f?.app.close());

  it('is empty while no Ideas exists', async () => {
    expect(await boards(jan)).toEqual([]);
  });

  it('lists the organisation’s first, then each project’s own by name, each with the caller’s place on it', async () => {
    await startIdeasOf(f, 'DSP');
    await startIdeasOf(f, 'DPF');
    await startBoard(f);
    expect(await boards(f.anna)).toEqual([
      { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false },
      { key: 'DPFI', parentKey: 'DPF', name: 'Depot floor', onBoard: true, archived: false },
      { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', onBoard: true, archived: false },
    ]);
    expect(await boards(jan)).toEqual([
      { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: false, archived: false },
      { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', onBoard: true, archived: false },
    ]);
    // Ewa reads Dispatch through the organisation, so its Ideas too; Depot floor's not at all.
    expect((await boards(ewa)).map((board) => board.key)).toEqual(['IDEA', 'DSPI']);
    const me = meSchema.parse((await client(f.app, jan).get('/me').expect(200)).body);
    expect({ ...me.ideasBoards[0], parentKey: undefined, name: undefined }).toEqual({
      ...me.ideasBoard,
      parentKey: undefined,
      name: undefined,
    });
  });

  it('says an Ideas archived by Undo is archived, and drops one whose project went private', async () => {
    const version = async (key: string) =>
      (
        (await client(f.app, f.anna).get(`/projects/${key}/settings`).expect(200)).body as {
          project: { configVersion: number };
        }
      ).project.configVersion;
    await client(f.app, f.anna)
      .post('/projects/DSPI/archive', { version: await version('DSPI') })
      .expect(200);
    expect((await boards(jan)).find((board) => board.key === 'DSPI')?.archived).toBe(true);
    await client(f.app, f.anna).post('/projects/DSP/ideas').expect(200);
    await client(f.app, f.anna)
      .patch('/projects/DSP', { version: await version('DSP'), visibility: 'private' })
      .expect(200);
    expect((await boards(ewa)).map((board) => board.key)).toEqual(['IDEA']);
    expect((await boards(jan)).map((board) => board.key)).toEqual(['IDEA', 'DSPI']);
  });
});
