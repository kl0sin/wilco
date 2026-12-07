import { createHash, randomBytes } from 'node:crypto';
import { type AddressInfo, connect } from 'node:net';
import {
  Client,
  type OAuthClientProvider,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import type { INestApplication } from '@nestjs/common';
import { tokenListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { UNUSED_CLIENTS_MAX } from '../src/oauth/oauth.service.js';
import { cookieOf, googleSignIn, signInAs } from './support/auth.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { LIST_TOOLS, mcpPost, tokenFor } from './support/mcp.js';

// MCP sign-in on /mcp/oauth (design 2026-12-03-wilco-mcp-oauth). The test app's base is http://localhost:3000 while it listens on a spare port, so the SDK client's requests to that origin are sent to the app's port and any other origin fails the test: nothing ever reaches port 3000.
const BASE = 'http://localhost:3000';
const OAUTH = `${BASE}/mcp/oauth`;
const REDIRECT = 'http://127.0.0.1/callback';
const PRM = '/.well-known/oauth-protected-resource/mcp/oauth';
const ASM = '/.well-known/oauth-authorization-server/mcp/oauth';

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

function register(app: INestApplication, body: object = {}) {
  return request(app.getHttpServer())
    .post('/api/v1/oauth/register')
    .send({ client_name: 'Claude Code (wilco)', redirect_uris: [REDIRECT], ...body });
}

type Params = Record<string, string | undefined>;
// An authorization request of a client, PKCE and state included, the redirect on a port the client picked.
function params(clientId: string, challenge: string, more: Params = {}): Params {
  return {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: 'http://127.0.0.1:53172/callback',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'state-1',
    scope: 'issues:read issues:write',
    resource: OAUTH,
    ...more,
  };
}

const ALLOW = { name: 'Claude Code', scope: 'issues:write', expiresInDays: 30 };
const decide = (app: INestApplication, who: Person, body: object) =>
  client(app, who).post('/oauth/authorize', body);

// Allow as the person; answers the redirect's parameters.
async function allow(
  app: INestApplication,
  who: Person,
  p: Params,
  token: object = ALLOW,
): Promise<Record<string, string>> {
  const answer = await decide(app, who, { params: p, decision: 'allow', token }).expect(200);
  return Object.fromEntries(new URL(answer.body.redirect as string).searchParams);
}

const exchange = (app: INestApplication, form: Params) =>
  request(app.getHttpServer())
    .post('/api/v1/oauth/token')
    .type('form')
    .send(Object.fromEntries(Object.entries(form).filter(([, v]) => v !== undefined)));

// The whole sign-in through the API: register, Allow as the person, exchange. Answers the token endpoint's body and the client id.
async function signIn(app: INestApplication, who: Person, token: object = ALLOW) {
  const clientId = (await register(app).expect(201)).body.client_id as string;
  const { verifier, challenge } = pkce();
  const p = params(clientId, challenge);
  const { code } = await allow(app, who, p, token);
  const answer = await exchange(app, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: p.redirect_uri,
    client_id: clientId,
    resource: OAUTH,
  }).expect(200);
  return { body: answer.body as { access_token: string; scope: string }, clientId };
}

const tools = (app: INestApplication, secret: string, path = '/mcp/oauth') =>
  mcpPost(app, path).set('Authorization', `Bearer ${secret}`).send(LIST_TOOLS);

describe('MCP sign-in on /mcp/oauth', () => {
  let f: Fleet;
  let dpf: string;
  afterAll(() => f.app.close());
  beforeAll(async () => {
    f = await startFleet();
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    dpf = (await client(f.app, f.anna).get('/projects/DPF').expect(200)).body.id as string;
  });

  it('lets a standard MCP OAuth client discover, register, sign in and list tools', async () => {
    const { port } = f.app.getHttpServer().address() as AddressInfo;
    const seen: string[] = [];
    const toApp = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      seen.push(`${url.pathname}`);
      if (url.origin !== BASE) throw new Error(`The client dialled ${url.origin}.`);
      url.port = String(port);
      return input instanceof Request ? fetch(new Request(url, input)) : fetch(url, init);
    }) as typeof fetch;
    let info: unknown;
    let stored: unknown;
    let verifier = '';
    let authorization: URL | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl: 'http://127.0.0.1:53999/callback',
      clientMetadata: {
        client_name: 'wilco-e2e',
        redirect_uris: ['http://127.0.0.1/callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
      state: () => 'sdk-state',
      clientInformation: () => info as never,
      saveClientInformation: (value) => {
        info = value;
      },
      tokens: () => stored as never,
      saveTokens: (value) => {
        stored = value;
      },
      redirectToAuthorization: (url) => {
        authorization = url;
      },
      saveCodeVerifier: (value) => {
        verifier = value;
      },
      codeVerifier: () => verifier,
    };
    const transport = () =>
      new StreamableHTTPClientTransport(new URL(OAUTH), { authProvider: provider, fetch: toApp });
    const first = transport();
    await expect(new Client({ name: 'wilco-e2e', version: '1' }).connect(first)).rejects.toThrow(
      UnauthorizedError,
    );
    expect(seen).toContain(PRM);
    expect(seen).toContain(ASM);
    expect(seen).toContain('/api/v1/oauth/register');
    expect(
      seen.some((path) => path.startsWith('/.well-known/') && ![PRM, ASM].includes(path)),
    ).toBe(false);
    // The browser part: the consent page's Allow, as Anna.
    if (!authorization) throw new Error('The client never asked for the browser.');
    expect(authorization.origin + authorization.pathname).toBe(`${BASE}/connect/authorize`);
    const asked = Object.fromEntries(authorization.searchParams);
    expect(asked).toMatchObject({
      resource: OAUTH,
      code_challenge_method: 'S256',
      state: 'sdk-state',
    });
    const back = await allow(f.app, f.anna, asked);
    expect(back).toMatchObject({ state: 'sdk-state', iss: OAUTH });
    await first.finishAuth(new URLSearchParams(back));
    const mcp = new Client({ name: 'wilco-e2e', version: '1' });
    await mcp.connect(transport());
    const listed = await mcp.listTools();
    expect(listed.tools.map((tool) => tool.name)).toContain('create_issue');
    await mcp.close();
    // What the assistant holds is an ordinary personal token, listed with the client's name and its id kept.
    const list = tokenListSchema.parse(
      (await client(f.app, f.anna).get('/tokens').expect(200)).body,
    );
    expect(list.oauthUrl).toBe(OAUTH);
    expect(list.items[0]).toMatchObject({ name: 'Claude Code', scope: 'issues:write' });
    // "Your connections" tells a sign-in from a token, by the name the client registered.
    expect(list.items[0]).toMatchObject({ kind: 'sign-in', clientName: 'wilco-e2e' });
    const created = (await auditRows('token_created')).at(-1);
    expect(created?.details).toMatchObject({
      oauthClientId: (info as { client_id: string }).client_id,
    });
  });

  it('publishes the two documents under the path only', async () => {
    const server = request(f.app.getHttpServer());
    expect((await server.get(PRM).expect(200)).body).toEqual({
      resource: OAUTH,
      authorization_servers: [OAUTH],
      scopes_supported: ['issues:read', 'issues:write'],
      bearer_methods_supported: ['header'],
      resource_name: 'wilco',
    });
    expect((await server.get(ASM).expect(200)).body).toEqual({
      issuer: OAUTH,
      authorization_endpoint: `${BASE}/connect/authorize`,
      token_endpoint: `${BASE}/api/v1/oauth/token`,
      registration_endpoint: `${BASE}/api/v1/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['issues:read', 'issues:write'],
      authorization_response_iss_parameter_supported: true,
    });
    await server.post(PRM).expect(404);
    await server.get(`${ASM}/x`).expect(404);
  });

  it('answers 404, not a fault, to a request target that is not a URL', async () => {
    const { port } = f.app.getHttpServer().address() as AddressInfo;
    const head = await new Promise<string>((resolve, reject) => {
      const socket = connect(port, '127.0.0.1', () =>
        socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'),
      );
      let text = '';
      socket.on('data', (chunk) => (text += String(chunk)));
      socket.on('end', () => resolve(text));
      socket.on('error', reject);
    });
    expect(head.split('\r\n')[0]).toBe('HTTP/1.1 404 Not Found');
  });

  it('leaves /mcp and the root exactly as they were', async () => {
    const server = request(f.app.getHttpServer());
    for (const path of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-authorization-server',
      '/.well-known/openid-configuration',
    ])
      expect((await server.get(path).expect(404)).body).toMatchObject({ code: 'not_found' });
    const missing = await mcpPost(f.app).send(LIST_TOOLS).expect(401);
    expect(missing.headers['www-authenticate']).toBe(
      'Bearer realm="wilco", error_description="No token was sent. Create one under Connect your assistant: http://localhost:3000/connect"',
    );
    expect(missing.headers['www-authenticate']).not.toContain('resource_metadata');
    const bad = await mcpPost(f.app)
      .set('Authorization', `Bearer wilco_${'0'.repeat(64)}`)
      .send(LIST_TOOLS)
      .expect(401);
    expect(bad.headers['www-authenticate']).toBe(
      'Bearer realm="wilco", error_description="This token is not valid. Create a new one under Connect your assistant: http://localhost:3000/connect"',
    );
    // A token from either way works on both paths.
    const made = await tokenFor(f.app, f.anna);
    await tools(f.app, made.secret, '/mcp/oauth').expect(200);
    const { body } = await signIn(f.app, f.anna);
    await tools(f.app, body.access_token, '/mcp').expect(200);
    await mcpPost(f.app, '/mcp/oauth/x').send(LIST_TOOLS).expect(404);
  });

  it("answers /mcp/oauth's 401 with where to sign in", async () => {
    const missing = await mcpPost(f.app, '/mcp/oauth').send(LIST_TOOLS).expect(401);
    expect(missing.headers['www-authenticate']).toBe(
      `Bearer resource_metadata="${BASE}${PRM}", scope="issues:read issues:write"`,
    );
    expect(missing.body).toEqual({
      statusCode: 401,
      code: 'token_required',
      message:
        'Sign in again from your assistant: in Claude Code run /mcp, in Codex run codex mcp login wilco.',
    });
    const bad = await tools(f.app, `wilco_${'1'.repeat(64)}`).expect(401);
    expect(bad.headers['www-authenticate']).toBe(
      `Bearer resource_metadata="${BASE}${PRM}", scope="issues:read issues:write", error="invalid_token"`,
    );
    expect(bad.body.code).toBe('invalid_token');
  });

  it('refuses a second exchange of a code and revokes the token it gave', async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const { verifier, challenge } = pkce();
    const p = params(clientId, challenge);
    const { code } = await allow(f.app, f.anna, p);
    const form = {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: p.redirect_uri,
      client_id: clientId,
    };
    const first = await exchange(f.app, form).expect(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body).toMatchObject({ token_type: 'Bearer', scope: 'issues:write' });
    expect(first.body.expires_in).toBeGreaterThan(29 * 86_400);
    await tools(f.app, first.body.access_token).expect(200);
    const again = await exchange(f.app, form).expect(400);
    expect(again.body.error).toBe('invalid_grant');
    expect(again.headers['cache-control']).toBe('no-store');
    await tools(f.app, first.body.access_token).expect(401);
    expect((await auditRows('token_revoked')).at(-1)?.details).toEqual({ reason: 'code_reused' });
  });

  it('refuses a wrong verifier, redirect, client or resource, and the code is spent', async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const other = (await register(f.app).expect(201)).body.client_id as string;
    const attempt = async (wrong: Params, error = 'invalid_grant') => {
      const { verifier, challenge } = pkce();
      const p = params(clientId, challenge);
      const { code } = await allow(f.app, f.anna, p);
      const form = {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: p.redirect_uri,
        client_id: clientId,
      };
      expect((await exchange(f.app, { ...form, ...wrong })).body.error).toBe(error);
      // The right values do not bring the code back.
      expect((await exchange(f.app, form).expect(400)).body.error).toBe('invalid_grant');
    };
    await attempt({ code_verifier: pkce().verifier });
    await attempt({ redirect_uri: 'http://127.0.0.1:1/callback' });
    await attempt({ client_id: other });
    await attempt({ client_id: 'nobody' }, 'invalid_client');
    await attempt({ resource: `${BASE}/mcp` });
    expect((await exchange(f.app, { grant_type: 'password' }).expect(400)).body.error).toBe(
      'unsupported_grant_type',
    );
  });

  it('refuses an expired code', async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const { verifier, challenge } = pkce();
    const p = params(clientId, challenge);
    const { code } = await allow(f.app, f.anna, p);
    await rows(
      sql`update oauth_code set expires_at = now() - interval '1 second', created_at = now() - interval '61 seconds' where client_id = ${clientId}`,
    );
    const answer = await exchange(f.app, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: p.redirect_uri,
      client_id: clientId,
    }).expect(400);
    expect(answer.body.error).toBe('invalid_grant');
  });

  it('sends Deny back as access_denied with state and iss', async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const p = params(clientId, pkce().challenge);
    const answer = await decide(f.app, f.anna, { params: p, decision: 'deny' }).expect(200);
    const back = new URL(answer.body.redirect as string);
    expect(back.origin + back.pathname).toBe('http://127.0.0.1:53172/callback');
    expect(Object.fromEntries(back.searchParams)).toMatchObject({
      error: 'access_denied',
      state: 'state-1',
      iss: OAUTH,
    });
  });

  it('gives a limited consent a token limited to DPF', async () => {
    const { body } = await signIn(f.app, f.anna, {
      ...ALLOW,
      scope: 'issues:read',
      projectIds: [dpf],
    });
    expect(body.scope).toBe('issues:read');
    const row = await one(
      sql<{
        project_ids: string[];
        scope: string;
      }>`select project_ids, scope from api_token where prefix = ${body.access_token.slice(0, 14)}`,
    );
    expect(row).toEqual({ project_ids: [dpf], scope: 'issues:read' });
  });

  it("replaces the same client's earlier token and keeps another client's", async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const once = async () => {
      const { verifier, challenge } = pkce();
      const p = params(clientId, challenge);
      const { code } = await allow(f.app, f.anna, p);
      return (
        await exchange(f.app, {
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: p.redirect_uri,
          client_id: clientId,
        }).expect(200)
      ).body.access_token as string;
    };
    const other = (await signIn(f.app, f.anna)).body.access_token;
    const first = await once();
    // The consent page says this replaces an earlier connection.
    const preview = await client(f.app, f.anna)
      .get('/oauth/authorize')
      .query(params(clientId, pkce().challenge))
      .expect(200);
    expect(preview.body).toMatchObject({
      client: { name: 'Claude Code (wilco)', redirectHost: '127.0.0.1' },
      access: 'issues:write',
      earlier: { lastUsedAt: null },
    });
    const second = await once();
    await tools(f.app, first).expect(401);
    await tools(f.app, second).expect(200);
    await tools(f.app, other).expect(200);
    expect((await auditRows('token_revoked')).at(-1)?.details).toEqual({ reason: 'replaced' });
  });

  it('stops the assistant at once when the token is revoked after consent', async () => {
    const { body } = await signIn(f.app, f.anna);
    await tools(f.app, body.access_token).expect(200);
    const list = tokenListSchema.parse(
      (await client(f.app, f.anna).get('/tokens').expect(200)).body,
    );
    const token = list.items.find((item) => body.access_token.startsWith(item.prefix));
    await client(f.app, f.anna).post(`/tokens/${token?.id}/revoke`).expect(200);
    const after = await tools(f.app, body.access_token).expect(401);
    expect(after.headers['www-authenticate']).toContain('error="invalid_token"');
  });

  it('ends the grant when the person signs out before the exchange', async () => {
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const { verifier, challenge } = pkce();
    const p = params(clientId, challenge);
    const { code } = await allow(f.app, jan, p);
    await request(f.app.getHttpServer())
      .post('/api/auth/sign-out')
      .set('Cookie', jan.cookie)
      .set('Origin', BASE)
      .expect(200);
    const answer = await exchange(f.app, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: p.redirect_uri,
      client_id: clientId,
    }).expect(400);
    expect(answer.body.error).toBe('invalid_grant');
  });

  it('refuses a person disabled between consent and exchange', async () => {
    const maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const { verifier, challenge } = pkce();
    const p = params(clientId, challenge);
    const { code } = await allow(f.app, maja, p);
    await client(f.app, f.anna).post(`/users/${maja.userId}/disable`).expect(200);
    const answer = await exchange(f.app, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: p.redirect_uri,
      client_id: clientId,
    }).expect(400);
    expect(answer.body.error).toBe('invalid_grant');
  });

  it("gives a Viewer of DPF a token for DPF, whose writes the Viewer's role still refuses", async () => {
    await client(f.app, f.anna)
      .put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const { body } = await signIn(f.app, f.piotr, { ...ALLOW, projectIds: [dpf] });
    expect(body.scope).toBe('issues:write');
    const created = await mcpPost(f.app, '/mcp/oauth')
      .set('Authorization', `Bearer ${body.access_token}`)
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'create_issue', arguments: { project: 'DPF', title: 'Sweep aisle 4' } },
      })
      .expect(200);
    expect(created.text).toContain('"isError":true');
    expect(created.text).toContain('not allowed');
  });

  it('refuses a project the person cannot see on the page, in the token page’s words', async () => {
    const ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const p = params(clientId, pkce().challenge);
    const answer = await decide(f.app, ewa, {
      params: p,
      decision: 'allow',
      token: { ...ALLOW, projectIds: [dpf] },
    }).expect(422);
    expect(answer.body).toMatchObject({
      code: 'validation_failed',
      fields: { projectIds: 'not_found' },
    });
  });

  it('does not redirect an unknown client or redirect, and redirects its own errors with state and iss', async () => {
    const clientId = (await register(f.app).expect(201)).body.client_id as string;
    const preview = (p: Params) =>
      client(f.app, f.anna).get('/oauth/authorize').query(p).expect(200);
    expect((await preview(params('nobody', pkce().challenge))).body).toEqual({
      error: 'invalid_request',
      redirect: null,
    });
    expect(
      (
        await preview(
          params(clientId, pkce().challenge, { redirect_uri: 'http://127.0.0.1/other' }),
        )
      ).body,
    ).toEqual({ error: 'invalid_request', redirect: null });
    await decide(f.app, f.anna, {
      params: params('nobody', pkce().challenge),
      decision: 'allow',
      token: ALLOW,
    }).expect(400);
    for (const wrong of [{ code_challenge: undefined }, { code_challenge_method: 'plain' }]) {
      const answer = (await preview(params(clientId, pkce().challenge, wrong))).body;
      expect(answer.error).toBe('invalid_request');
      expect(Object.fromEntries(new URL(answer.redirect).searchParams)).toMatchObject({
        error: 'invalid_request',
        state: 'state-1',
        iss: OAUTH,
      });
    }
    const target = (await preview(params(clientId, pkce().challenge, { resource: `${BASE}/mcp` })))
      .body;
    expect(target.error).toBe('invalid_target');
  });

  it('refuses custom schemes and more than five redirects at registration', async () => {
    const scheme = await register(f.app, { redirect_uris: ['cursor://anysphere/oauth'] }).expect(
      400,
    );
    expect(scheme.body.error).toBe('invalid_redirect_uri');
    const many = Array.from({ length: 6 }, (_, i) => `http://127.0.0.1/cb${i}`);
    expect((await register(f.app, { redirect_uris: many }).expect(400)).body.error).toBe(
      'invalid_redirect_uri',
    );
    const named = await register(f.app, { client_name: '\u0007' }).expect(201);
    expect(named.body).toMatchObject({
      client_name: 'Assistant',
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code'],
      response_types: ['code'],
    });
  });
});

describe('MCP sign-in after Google', () => {
  it('returns to the consent page with its whole query after a Google sign-in', async () => {
    await freshDatabase();
    const app = await startApp();
    const consent = `/connect/authorize?${new URLSearchParams(params('c1', pkce().challenge) as Record<string, string>)}`;
    const answer = await googleSignIn(
      app,
      { sub: 'g-anna', email: 'anna@example.com', name: 'Anna K.', hd: 'example.com' },
      {},
      consent,
    );
    expect(answer.status).toBe(302);
    expect(answer.headers.location).toBe(consent);
    await app.close();
  });
});

describe('MCP sign-in limits', () => {
  it('clears clients that never got a token after a day', async () => {
    const f = await startFleet();
    const stale = (await register(f.app).expect(201)).body.client_id as string;
    const used = (await signIn(f.app, f.anna)).clientId;
    await rows(
      sql`update oauth_client set created_at = now() - interval '25 hours' where id in (${stale}, ${used})`,
    );
    await register(f.app).expect(201);
    const left = await rows(
      sql<{ id: string }>`select id from oauth_client where id in (${stale}, ${used})`,
    );
    expect(left.map((row) => row.id)).toEqual([used]);
    await f.app.close();
  });
  it('answers the 21st registration of an address in an hour with 429', async () => {
    const f = await startFleet();
    for (let i = 0; i < 20; i++) await register(f.app).expect(201);
    const answer = await register(f.app).expect(429);
    expect(answer.body.error).toBe('rate_limited');
    expect(Number(answer.headers['retry-after'])).toBeGreaterThan(0);
    await f.app.close();
  });

  it('refuses a registration that is not JSON before it counts toward the limit', async () => {
    const f = await startFleet();
    const form = () =>
      request(f.app.getHttpServer())
        .post('/api/v1/oauth/register')
        .type('form')
        .send('redirect_uris[]=https%3A%2F%2Fevil.example%2Fcb');
    for (let i = 0; i < 21; i++)
      expect((await form().expect(400)).body.error).toBe('invalid_client_metadata');
    expect(await rows(sql`select id from oauth_client`)).toEqual([]);
    await register(f.app).set('Content-Type', 'application/json; charset=utf-8').expect(201);
    await f.app.close();
  });

  // Security review A2-6: a flood of registrations from many addresses never refuses the next one; the oldest clients that never got a token make room.
  it('makes room for a registration by dropping the oldest clients without a token', async () => {
    const f = await startFleet();
    await rows(
      sql`insert into oauth_client (id, name, redirect_uris, created_at) select 'unused-' || n, 'Assistant', array['http://127.0.0.1/cb'], now() - make_interval(secs => ${UNUSED_CLIENTS_MAX} - n) from generate_series(1, ${UNUSED_CLIENTS_MAX}) n`,
    );
    const made = (await register(f.app).expect(201)).body.client_id as string;
    const ids = (await rows(sql<{ id: string }>`select id from oauth_client`)).map((r) => r.id);
    expect(ids).toHaveLength(UNUSED_CLIENTS_MAX);
    expect(ids).not.toContain('unused-1');
    expect(ids).toEqual(expect.arrayContaining(['unused-2', `unused-${UNUSED_CLIENTS_MAX}`, made]));
    await f.app.close();
  });

  it('does not count a missing bearer on /mcp/oauth toward the failure limit', async () => {
    const f = await startFleet();
    for (let i = 0; i < 35; i++) await mcpPost(f.app, '/mcp/oauth').send(LIST_TOOLS).expect(401);
    await mcpPost(f.app).send(LIST_TOOLS).expect(401);
    await f.app.close();
  });
});

describe('MCP sign-in on a plain-http base that is not loopback', () => {
  it('answers 404 on /mcp/oauth and both documents, and lists no OAuth address', async () => {
    // Not this computer: Google only, as loadConfig requires. A fresh database, so no earlier development sign-in holds Anna's address.
    await freshDatabase();
    const app = await startApp({ WILCO_BASE_URL: 'http://wilco.lan', DEV_SIGN_IN: 'false' });
    const server = request(app.getHttpServer());
    await server.get(PRM).expect(404);
    await server.get(ASM).expect(404);
    await mcpPost(app, '/mcp/oauth').set('Host', 'wilco.lan').send(LIST_TOOLS).expect(404);
    await server
      .post('/api/v1/oauth/register')
      .send({ redirect_uris: [REDIRECT] })
      .expect(404);
    const anna = cookieOf(
      await googleSignIn(app, {
        sub: 'g-anna',
        email: 'anna@example.com',
        name: 'Anna K.',
        hd: 'example.com',
      }),
    );
    const list = await server.get('/api/v1/tokens').set('Cookie', anna).expect(200);
    expect(list.body.oauthUrl).toBeNull();
    // No Claude Desktop add-on either: its address answers the JSON 404, not the web app's page.
    expect(list.body.mcpbUrl).toBeNull();
    const mcpb = await server.get('/connect/wilco.mcpb').expect(404);
    expect(mcpb.body).toMatchObject({ statusCode: 404 });
    await app.close();
  });
});

describe('WILCO_PUBLIC', () => {
  it('says the install is public on an https base only', async () => {
    // A real host: Google only, as loadConfig requires.
    const https = await startApp({
      WILCO_BASE_URL: 'https://wilco.example.com',
      DEV_SIGN_IN: 'false',
      WILCO_PUBLIC: 'true',
    });
    const jan = cookieOf(
      await googleSignIn(https, {
        sub: 'g-jan',
        email: 'jan@example.com',
        name: 'Jan S.',
        hd: 'example.com',
      }),
    );
    const onHttps = await request(https.getHttpServer())
      .get('/api/v1/tokens')
      .set('Cookie', jan)
      .expect(200);
    expect(onHttps.body).toMatchObject({
      oauthUrl: 'https://wilco.example.com/mcp/oauth',
      public: true,
    });
    await https.close();
    // Loopback http with the setting is this computer, never the internet.
    const loopback = await startApp({ WILCO_PUBLIC: 'true' });
    const anna = await signInAs(loopback, 'anna@example.com', 'Anna K.');
    const onLoopback = await request(loopback.getHttpServer())
      .get('/api/v1/tokens')
      .set('Cookie', anna.cookie)
      .expect(200);
    expect(onLoopback.body).toMatchObject({ oauthUrl: OAUTH, public: false });
    await loopback.close();
  });
});
