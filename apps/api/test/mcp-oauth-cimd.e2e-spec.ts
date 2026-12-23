import { createHash, randomBytes } from 'node:crypto';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { type ClientDocumentNet, PUBLIC_INTERNET } from '../src/oauth/client-document.js';
import { UNUSED_CLIENTS_MAX } from '../src/oauth/oauth.service.js';
import { signInAs } from './support/auth.js';
import { freshDatabase, rows } from './support/db.js';
import { startApp, testEnv } from './support/env.js';
import { client, type Person } from './support/http.js';
import { LIST_TOOLS, mcpPost } from './support/mcp.js';

// MCP sign-in with Client ID Metadata Documents (design 2026-12-03-wilco-mcp-oauth, "CIMD"). The documents come from a local server: the app is given the test hook `clientDocumentNet`, which sends cimd.example.com, and only that host, to it over plain http. Every other host goes through the production guard unchanged.
const OAUTH = 'http://localhost:3000/mcp/oauth';
const ASM = '/.well-known/oauth-authorization-server/mcp/oauth';
const DOCS = 'https://cimd.example.com';
const RUNNER = `${DOCS}/runner`;

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};
const params = (clientId: string, challenge: string, more: object = {}) => ({
  response_type: 'code',
  client_id: clientId,
  redirect_uri: 'http://localhost:51234/callback',
  code_challenge: challenge,
  code_challenge_method: 'S256',
  state: 'state-1',
  scope: 'issues:read issues:write',
  resource: OAUTH,
  ...more,
});
const ALLOW = { name: 'Depot runner', scope: 'issues:write', expiresInDays: 30 };
const INVALID = { error: 'invalid_request', redirect: null };

describe('MCP sign-in with client ID metadata documents', () => {
  let docs: Server;
  let app: INestApplication;
  let anna: Person;
  const asked: string[] = [];
  afterAll(async () => {
    await app.close();
    await new Promise((done) => docs.close(done));
  });
  beforeAll(async () => {
    docs = createServer((req, res) => {
      // Only wilco's own fetches count: anything else on this computer may probe a local port.
      if (req.headers['user-agent'] === 'wilco') asked.push(req.url ?? '');
      const document = (clientId: string) => ({
        client_id: clientId,
        client_name: 'Depot runner',
        redirect_uris: ['http://localhost/callback'],
        token_endpoint_auth_method: 'none',
      });
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/runner') return res.end(JSON.stringify(document(RUNNER)));
      if (req.url === '/impostor') return res.end(JSON.stringify(document(RUNNER)));
      if (req.url?.startsWith('/many-'))
        return res.end(JSON.stringify(document(`${DOCS}${req.url}`)));
      if (req.url === '/reset') {
        res.write('{"client_id":');
        return setTimeout(() => res.socket?.destroy(), 20);
      }
      res.statusCode = 404;
      res.end('{}');
    });
    await new Promise<void>((done) => docs.listen(0, '127.0.0.1', done));
    const { port } = docs.address() as AddressInfo;
    const net: ClientDocumentNet = {
      resolve: (host) =>
        host === 'cimd.example.com'
          ? Promise.resolve({ address: '127.0.0.1', family: 4 })
          : PUBLIC_INTERNET.resolve(host),
      request: (options, answer) =>
        options.hostname === 'cimd.example.com'
          ? httpRequest({ ...options, protocol: 'http:', port }, answer)
          : PUBLIC_INTERNET.request(options, answer),
    };
    await freshDatabase();
    app = await createApp({
      ...loadConfig(testEnv({ WILCO_MCP_CIMD: 'true' })),
      clientDocumentNet: net,
    });
    await app.listen(0, '127.0.0.1');
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
  });

  const preview = (p: object) => client(app, anna).get('/oauth/authorize').query(p).expect(200);
  const signIn = async () => {
    const { verifier, challenge } = pkce();
    const p = params(RUNNER, challenge);
    const allowed = await client(app, anna)
      .post('/oauth/authorize', { params: p, decision: 'allow', token: ALLOW })
      .expect(200);
    const code = new URL(allowed.body.redirect as string).searchParams.get('code') ?? '';
    const token = await request(app.getHttpServer())
      .post('/api/v1/oauth/token')
      .type('form')
      .send({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: p.redirect_uri,
        client_id: RUNNER,
        resource: OAUTH,
      })
      .expect(200);
    return token.body.access_token as string;
  };
  const tools = (secret: string) =>
    mcpPost(app, '/mcp/oauth').set('Authorization', `Bearer ${secret}`).send(LIST_TOOLS);

  it('advertises CIMD and still registers clients dynamically', async () => {
    const metadata = await request(app.getHttpServer()).get(ASM).expect(200);
    expect(metadata.body).toMatchObject({
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: ['none'],
    });
    await request(app.getHttpServer())
      .post('/api/v1/oauth/register')
      .send({ client_name: 'Claude Code (wilco)', redirect_uris: ['http://127.0.0.1/callback'] })
      .expect(201);
  });

  it('signs in a client named by its document, and two installs keep their own tokens', async () => {
    expect((await preview(params(RUNNER, pkce().challenge))).body).toEqual({
      client: {
        name: 'Depot runner',
        redirectHost: 'localhost',
        document: { host: 'cimd.example.com', url: RUNNER },
      },
      access: 'issues:write',
      earlier: null,
    });
    const first = await signIn();
    // A second computer shares the client id; its sign-in replaces nothing (decision 8, "CIMD").
    expect((await preview(params(RUNNER, pkce().challenge))).body).toMatchObject({ earlier: null });
    const second = await signIn();
    await tools(first).expect(200);
    await tools(second).expect(200);
    // The preview and the Allow seconds later read one fetch.
    expect(asked.filter((path) => path === '/runner')).toHaveLength(1);
  });

  it('refuses a document whose client_id is another URL, and a redirect it does not list', async () => {
    expect((await preview(params(`${DOCS}/impostor`, pkce().challenge))).body).toEqual(INVALID);
    // A connection that breaks mid-document is a refusal too, never a 500.
    expect((await preview(params(`${DOCS}/reset`, pkce().challenge))).body).toEqual(INVALID);
    expect(
      (
        await preview(
          params(RUNNER, pkce().challenge, { redirect_uri: 'https://depot.example.com/cb' }),
        )
      ).body,
    ).toEqual(INVALID);
    await client(app, anna)
      .post('/oauth/authorize', {
        params: params(`${DOCS}/impostor`, pkce().challenge),
        decision: 'allow',
        token: ALLOW,
      })
      .expect(400);
  });

  it('never fetches from this host, a private network, the cloud metadata address or another port', async () => {
    for (const id of [
      'https://127.0.0.1/client',
      'https://localhost/client',
      'https://[::1]/client',
      'https://10.0.0.7/client',
      'https://169.254.169.254/latest/meta-data',
      'https://cimd.example.com:8443/runner',
      `http://cimd.example.com/runner`,
    ])
      expect((await preview(params(id, pkce().challenge))).body, id).toEqual(INVALID);
    expect(asked.filter((path) => path !== '/runner' && !path.startsWith('/impostor'))).toEqual([
      '/reset',
    ]);
  });

  it('keeps CIMD rows out of the room DCR keeps, and clears the unused ones on an Allow', async () => {
    // The probe: a member Allows new CIMD URLs and never exchanges a code. Those rows must not fill the cap that guards registration for everyone.
    await rows(
      sql`insert into oauth_client (id, name, redirect_uris) select ${DOCS} || '/stale-' || n, 'Stale', array['http://localhost/callback'] from generate_series(1, ${UNUSED_CLIENTS_MAX}) n`,
    );
    const many = `${DOCS}/many-1`;
    await client(app, anna)
      .post('/oauth/authorize', {
        params: params(many, pkce().challenge),
        decision: 'allow',
        token: ALLOW,
      })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/oauth/register')
      .send({ client_name: 'Depot runner', redirect_uris: ['http://127.0.0.1/callback'] })
      .expect(201);
    // A day on, the next CIMD Allow clears the rows that never got a token; a client with tokens stays.
    await rows(sql`update oauth_client set created_at = now() - interval '25 hours'`);
    await rows(sql`update oauth_code set expires_at = now() - interval '1 minute'`);
    await client(app, anna)
      .post('/oauth/authorize', {
        params: params(`${DOCS}/many-2`, pkce().challenge),
        decision: 'allow',
        token: ALLOW,
      })
      .expect(200);
    const left = await rows<{ id: string }>(
      sql`select id from oauth_client where id like 'https://%' order by id`,
    );
    expect(left.map((row) => row.id)).toEqual([`${DOCS}/many-2`, RUNNER]);
  });
});

describe('MCP sign-in with CIMD off', () => {
  it('advertises no CIMD on an install that is not public, and takes no URL as a client', async () => {
    await freshDatabase();
    // The default: WILCO_MCP_CIMD follows WILCO_PUBLIC, which is false here.
    const app = await startApp();
    const metadata = await request(app.getHttpServer()).get(ASM).expect(200);
    expect(metadata.body).not.toHaveProperty('client_id_metadata_document_supported');
    const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    const answer = await client(app, anna)
      .get('/oauth/authorize')
      .query(params(RUNNER, pkce().challenge))
      .expect(200);
    expect(answer.body).toEqual(INVALID);
    await app.close();
  });
});
