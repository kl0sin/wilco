import type { INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import request from 'supertest';
import { PUBLIC } from '../src/access/auth.guard.js';
import { PORTAL } from '../src/access/portal.js';
import { MCPB_PATH } from '../src/connect/mcpb.js';
import { signInAs } from './support/auth.js';
import { customerSession } from './support/customers.js';
import { freshDatabase } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';
import type { Person } from './support/http.js';

// The routes that may answer a customer session with something other than 401 or 403, each with its reason. A public route never reads a session, so its answer is the same for everyone. This list must equal the routes carrying Public() or Portal(), so a new public or portal route fails here until someone adds it on purpose.
const OPEN: Record<string, string> = {
  'GET /api/v1/auth/methods': 'public: which sign-in methods this install offers',
  'GET /api/v1/mcp-files/:ticket': 'public: a signed ticket stands in for a session',
  'PUT /api/v1/mcp-files/:ticket': 'public: a signed ticket stands in for a session',
  'GET /healthz': 'public: liveness',
  'GET /readyz': 'public: readiness',
  'POST /api/v1/oauth/register': "public: MCP sign-in's client registration",
  'POST /api/v1/oauth/token': "public: MCP sign-in's token exchange, by code",
  'GET /api/v1/portal/hello': "public: the organisation's name on the portal's sign-in pages",
  'POST /api/v1/portal/sign-in': "public: a sign-in link's token starts a customer's session",
  'POST /api/v1/sign-in/link': "public: a team link's token starts a team member's session",
  'GET /api/v1/portal/me': 'portal: the customer, their company and the organisation',
  'GET /api/v1/portal/projects': "portal: the products the customer's company may ask about",
  'GET /api/v1/portal/requests': "portal: the company's requests",
  'GET /api/v1/portal/requests/:number': "portal: one of the company's requests",
  'POST /api/v1/portal/requests': 'portal: a customer raises a request',
  'POST /api/v1/portal/requests/:number/replies': 'portal: a customer writes on their request',
  'POST /api/v1/portal/requests/:number/files':
    'portal: a customer sends a file with their request',
  'GET /api/v1/portal/files/:id': "portal: a file of the company's request the customer may open",
  'GET /api/v1/portal/files/:id/thumb': "portal: a picture's thumbnail, by the same rule",
  'GET /api/v1/portal/files/:id/download': 'portal: the original of such a file, as a download',
};

const ID = '0190b5a0-0000-7000-8000-000000000000';
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

// The separation's proof (Customer Service design, "The separation, in the API"): a customer session reaches nothing of the team's, on any route Nest has, nor on what is mounted beside it.
describe('a customer session outside the portal', () => {
  let app: INestApplication;
  let lena: Person;
  const call = (method: string, path: string, who: Person | null = lena) => {
    const pending = request(app.getHttpServer())
      [method.toLowerCase() as Method](path)
      .set('Origin', TEST_ORIGIN);
    return who ? pending.set('Cookie', who.cookie) : pending;
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    await signInAs(app, 'anna@example.com', 'Anna K.');
    lena = await customerSession(app, 'lena@northwind.example', 'Lena P.');
  });
  afterAll(() => app?.close());

  // The top-level Express router stack, as me.e2e-spec.ts walks it: one Nest handler is one route with one method.
  const nestRoutes = () =>
    (
      app.getHttpAdapter().getInstance() as {
        router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
      }
    ).router.stack.flatMap(({ route }) => {
      const methods = route ? Object.keys(route.methods) : [];
      return route && methods.length === 1 ? [`${methods[0]!.toUpperCase()} ${route.path}`] : [];
    });

  it('is refused as portal_only on every Nest route that is not open', async () => {
    const routes = nestRoutes();
    expect(routes).toContain('GET /api/v1/me');
    expect(routes.length).toBeGreaterThan(100);
    const leaks: string[] = [];
    for (const route of routes) {
      if (route in OPEN) continue;
      const [method = '', path = ''] = route.split(' ');
      const response = await call(method, path.replaceAll(/:\w+/g, ID));
      if (response.status !== 403 || response.body?.code !== 'portal_only')
        leaks.push(`${route} answered ${response.status} ${response.body?.code ?? ''}`);
    }
    expect(leaks).toEqual([]);
  });

  it.each([
    ['GET', '/api/v1/me'],
    ['GET', '/api/v1/live'],
    ['GET', '/api/v1/projects'],
    ['POST', '/api/v1/tokens'],
    ['GET', '/api/v1/oauth/authorize'],
  ])('is refused on %s %s', async (method, path) => {
    const response = await call(method, path).expect(403);
    expect(response.body).toMatchObject({ code: 'portal_only' });
  });

  it('is refused on /mcp, which takes a bearer only', async () => {
    // As an assistant sends it, on wilco's own host and with no Origin: the SDK's guards refuse any other first.
    const response = await request(app.getHttpServer())
      .post('/mcp')
      .set('Host', 'localhost')
      .set('Cookie', lena.cookie)
      .send({})
      .expect(401);
    expect(response.body).toMatchObject({ code: 'token_required' });
  });

  it('gets the same public answer as without a cookie outside Nest', async () => {
    for (const path of [
      '/.well-known/oauth-protected-resource/mcp/oauth',
      '/.well-known/oauth-authorization-server/mcp/oauth',
      MCPB_PATH,
    ]) {
      const anonymous = await call('GET', path, null);
      const customer = await call('GET', path);
      expect([path, customer.status]).toEqual([path, anonymous.status]);
    }
    const webhook = await call('POST', '/api/v1/code/github/webhook').send({});
    expect(webhook.status).toBe(
      (await call('POST', '/api/v1/code/github/webhook', null).send({})).status,
    );
    expect(webhook.status).toBeGreaterThanOrEqual(400);
    // Better Auth's routes that are not opened answer 404, with a cookie or without.
    await call('GET', '/api/auth/list-sessions').expect(404);
    await call('POST', '/api/auth/update-user').send({ name: 'x' }).expect(404);
  });

  it('may sign out', async () => {
    const again = await customerSession(app, 'marek@northwind.example', 'Marek D.');
    await call('POST', '/api/auth/sign-out', again).send({}).expect(200);
    await call('GET', '/api/v1/me', again).expect(401);
  });

  it('meets exactly the routes marked Public() or Portal() in OPEN', () => {
    const marked = new Set<string>();
    for (const module of app.get(ModulesContainer).values())
      for (const wrapper of module.controllers.values()) {
        const type = wrapper.metatype as (new (...args: never[]) => unknown) | null;
        if (!type) continue;
        const onClass = (key: string) => Reflect.getMetadata(key, type) === true;
        const base = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          const handler = (type.prototype as Record<string, unknown>)[name];
          if (typeof handler !== 'function') continue;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
          if (method === undefined) continue;
          const open =
            onClass(PUBLIC) ||
            onClass(PORTAL) ||
            Reflect.getMetadata(PUBLIC, handler) === true ||
            Reflect.getMetadata(PORTAL, handler) === true;
          if (!open) continue;
          const paths = [Reflect.getMetadata(PATH_METADATA, handler) ?? ''].flat() as string[];
          for (const path of paths) {
            const joined = [base, path].filter((part) => part && part !== '/').join('/');
            const prefixed = ['healthz', 'readyz'].includes(joined) ? joined : `api/v1/${joined}`;
            marked.add(`${RequestMethod[method]} /${prefixed.replace(/^\/+/, '')}`);
          }
        }
      }
    expect([...marked].sort()).toEqual(Object.keys(OPEN).sort());
  });
});
