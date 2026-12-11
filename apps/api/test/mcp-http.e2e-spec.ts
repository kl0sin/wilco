import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/server';
import { type INestApplication, Logger } from '@nestjs/common';
import type { CreatedToken } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, rawPost } from './support/http.js';
import { ERAS, LIST_TOOLS, mcpClient, mcpPost, tokenFor } from './support/mcp.js';

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };
const INVALID = {
  statusCode: 401,
  code: 'invalid_token',
  message:
    'This token is not valid. Create a new one in wilco under "Connect your assistant": http://localhost:3000/connect.',
};
const INVALID_HEADER =
  'Bearer realm="wilco", error_description="This token is not valid. Create a new one under Connect your assistant: http://localhost:3000/connect"';
// No bearer at all (live test 2): its own words, the /connect link, and nothing that reads as a sign-in.
const MISSING = {
  statusCode: 401,
  code: 'token_required',
  message:
    'No token was sent. wilco\'s /mcp takes a personal token, not a sign-in: create one in wilco under "Connect your assistant": http://localhost:3000/connect, and send it as the header Authorization: Bearer <token>.',
};
const MISSING_HEADER =
  'Bearer realm="wilco", error_description="No token was sent. Create one under Connect your assistant: http://localhost:3000/connect"';
const SECURITY = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
};

// A raw 2026-07-28 request through fetch, which answers once the headers arrive, so an endless event stream cannot hang the test.
async function modernPost(
  app: INestApplication,
  secret: string,
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<Response> {
  const { port } = app.getHttpServer().address() as AddressInfo;
  return fetch(`http://localhost:${port}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': method,
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 7,
      method,
      params: {
        ...params,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': { name: 'wilco-e2e', version: '1' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    }),
    signal: AbortSignal.timeout(5_000),
  });
}

// Fewer than 30 failed bearers in this whole file: the failure limit has its own file (mcp-limits, Task 13).
describe('the /mcp endpoint over HTTP', () => {
  let f: Fleet;
  let good: CreatedToken;
  beforeAll(async () => {
    f = await startFleet();
    good = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
  });
  afterAll(() => f?.app.close());

  it('answers only /mcp itself', async () => {
    for (const path of ['/mcp/', '/mcp/x', '/mcp//', '/MCP', '/mcp/x.js']) {
      const response = await mcpPost(f.app, path)
        .set('Authorization', `Bearer ${good.secret}`)
        .send(LIST_TOOLS)
        .expect(404, NOT_FOUND);
      expect(response.headers).toMatchObject(SECURITY);
      expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    }
    await mcpPost(f.app, '/mcp?probe=1')
      .set('Authorization', `Bearer ${good.secret}`)
      .send(LIST_TOOLS)
      .expect(200);
  });
  it('refuses a foreign Host or Origin before it looks at the bearer', async () => {
    const host = await mcpPost(f.app)
      .set('Host', 'rebind.example.com')
      .send(LIST_TOOLS)
      .expect(403);
    expect(JSON.parse(host.text)).toEqual({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Invalid Host: rebind.example.com' },
      id: null,
    });
    expect(host.headers).toMatchObject(SECURITY);
    expect(host.headers['x-request-id']).toBeDefined();
    const origin = await mcpPost(f.app)
      .set('Origin', 'https://evil.example.com')
      .set('Authorization', `Bearer ${good.secret}`)
      .send(LIST_TOOLS)
      .expect(403);
    expect(JSON.parse(origin.text).error.message).toBe('Invalid Origin: evil.example.com');
    await mcpPost(f.app)
      .set('Origin', 'null')
      .set('Authorization', `Bearer ${good.secret}`)
      .send(LIST_TOOLS)
      .expect(403);
    await mcpPost(f.app)
      .set('Origin', 'http://localhost:4200')
      .set('Authorization', `Bearer ${good.secret}`)
      .send(LIST_TOOLS)
      .expect(200);
  });
  it('answers every bad bearer with the same 401, and a request with none with its own', async () => {
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const revoked = await tokenFor(f.app, f.anna);
    await client(f.app, f.anna).post(`/tokens/${revoked.token.id}/revoke`).expect(200);
    const expired = await tokenFor(f.app, f.anna);
    // Ended a day ago, not a second after creation: that token would still be live while the cases run.
    await rows(
      sql`update api_token set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = ${expired.token.id}`,
    );
    const disabled = await tokenFor(f.app, jan);
    await client(f.app, f.anna).post(`/users/${jan.userId}/disable`).expect(200);
    const unknown = `wilco_${'0'.repeat(64)}`;
    const cases: [string, (call: request.Test) => request.Test][] = [
      ['a malformed token', (call) => call.set('Authorization', 'Bearer wilco_123')],
      ['an unknown token', (call) => call.set('Authorization', `Bearer ${unknown}`)],
      ['a revoked token', (call) => call.set('Authorization', `Bearer ${revoked.secret}`)],
      ['an expired token', (call) => call.set('Authorization', `Bearer ${expired.secret}`)],
      [
        'a token of a disabled person',
        (call) => call.set('Authorization', `Bearer ${disabled.secret}`),
      ],
    ];
    const none: typeof cases = [
      ['no header', (call) => call],
      ['another scheme', (call) => call.set('Authorization', `Basic ${good.secret}`)],
      ['a session cookie', (call) => call.set('Cookie', f.anna.cookie)],
    ];
    for (const [list, body, header] of [
      [cases, INVALID, INVALID_HEADER],
      [none, MISSING, MISSING_HEADER],
    ] as const)
      for (const [name, prepare] of list) {
        const response = await prepare(mcpPost(f.app)).send(LIST_TOOLS);
        expect([
          name,
          response.status,
          response.body,
          response.headers['www-authenticate'],
        ]).toEqual([name, 401, body, header]);
        expect(response.headers).toMatchObject(SECURITY);
        expect(JSON.stringify([response.body, header])).not.toMatch(
          /oauth|sign in|resource_metadata/i,
        );
      }
    const query = await request(f.app.getHttpServer())
      .post(`/mcp?access_token=${good.secret}`)
      .set('Host', 'localhost')
      .set('Accept', 'application/json, text/event-stream')
      .send(LIST_TOOLS);
    expect([query.status, query.body]).toEqual([401, MISSING]);
  });
  it('never takes a session cookie on /mcp nor a bearer on /api/v1', async () => {
    await mcpPost(f.app).set('Cookie', f.anna.cookie).send(LIST_TOOLS).expect(401);
    await request(f.app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${good.secret}`)
      .expect(401);
  });
  it('answers a token whose owner lost every role like every dead token: 401', async () => {
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    const token = await tokenFor(f.app, tom);
    await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
    const dead = await mcpPost(f.app)
      .set('Authorization', `Bearer ${token.secret}`)
      .send(LIST_TOOLS)
      .expect(401);
    const unknown = await mcpPost(f.app)
      .set('Authorization', `Bearer wilco_${'0'.repeat(64)}`)
      .send(LIST_TOOLS)
      .expect(401);
    expect([dead.body, dead.headers['www-authenticate']]).toEqual([
      unknown.body,
      unknown.headers['www-authenticate'],
    ]);
  });
  it('leaves GET, DELETE and a body over 512 kB to the SDK', async () => {
    const auth = { Authorization: `Bearer ${good.secret}`, Host: 'localhost' };
    const get = await request(f.app.getHttpServer())
      .get('/mcp')
      .set(auth)
      .set('Accept', 'text/event-stream')
      .expect(405);
    expect(get.headers.allow).toBe('POST');
    await request(f.app.getHttpServer()).delete('/mcp').set(auth).expect(405);
    const big = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: { pad: 'x'.repeat(512 * 1024) },
    });
    const headers = {
      ...auth,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
    };
    // Raw node:http, as auth.e2e-spec does for /api/auth: supertest would add a Content-Length beside Transfer-Encoding.
    for (const chunked of [false, true]) {
      const response = await rawPost(f.app, '/mcp', big, { headers, chunked });
      expect([chunked, response.status, JSON.parse(response.body).error.message]).toEqual([
        chunked,
        413,
        'Payload Too Large: Request body must not exceed 524288 bytes',
      ]);
      expect(response.headers['x-request-id']).toBeDefined();
    }
  });
  it('refuses subscriptions/listen in JSON, never opening a stream that would outlive its token', async () => {
    const response = await modernPost(f.app, good.secret, 'subscriptions/listen', {
      notifications: { toolsListChanged: true },
    });
    try {
      expect([response.status, response.headers.get('content-type')]).toEqual([
        200,
        'application/json',
      ]);
      expect(await response.json()).toEqual({
        jsonrpc: '2.0',
        id: 7,
        error: { code: -32603, message: 'Subscription limit reached' },
      });
    } finally {
      await response.body?.cancel().catch(() => undefined);
    }
  });
  it('logs a failure inside the SDK: our own with its stack, the transport error by name, code, opening words and method', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const register = vi.spyOn(McpServer.prototype, 'registerTool').mockImplementation(() => {
      throw new Error('registerTool exploded');
    });
    try {
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${good.secret}`)
        .send(LIST_TOOLS)
        .expect(500);
      expect((await modernPost(f.app, good.secret, 'tools/list')).status).toBe(500);
      const stacks = error.mock.calls.map(([line]) => String(line));
      expect(stacks).toHaveLength(2);
      for (const stack of stacks) expect(stack).toMatch(/registerTool exploded\n\s+at /);
      register.mockRestore();
      const transport = () =>
        warn.mock.calls
          .map(([line]) => line as Record<string, unknown>)
          .filter((line) => line?.msg === 'mcp transport error');
      const before = transport().length;
      // An Mcp-Name that does not match the body: the SDK's rejection quotes the header, so the message is logged by its opening words only, with the exchange's method.
      const mismatch = await modernPost(
        f.app,
        good.secret,
        'tools/call',
        { name: 'list_projects', arguments: {} },
        { 'Mcp-Name': 'wilco_abc' },
      );
      expect(mismatch.status).toBe(400);
      expect(transport().length).toBeGreaterThan(before);
      for (const line of transport())
        expect(Object.keys(line).sort()).toEqual([
          'cause',
          'code',
          'error',
          'method',
          'msg',
          'requestId',
        ]);
      expect(transport().at(-1)).toMatchObject({
        method: 'tools/call',
        cause: expect.stringMatching(/^Rejected inbound request/),
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
      expect(JSON.stringify([error.mock.calls, warn.mock.calls])).not.toContain('wilco_abc');
    } finally {
      register.mockRestore();
      error.mockRestore();
      warn.mockRestore();
    }
  });
  // Both endpoints build their server through the same build(); a personal token is taken on /mcp/oauth too.
  it.each(ERAS.flatMap((era) => ['/mcp', '/mcp/oauth'].map((path) => [era, path] as const)))(
    "names wilco's icons on the install's own address (%s, %s)",
    async (era, path) => {
      const mcp = await mcpClient(f.app, good.secret, era, 'wilco-e2e', path);
      try {
        const info = mcp.getServerVersion();
        expect(info?.websiteUrl).toBe('http://localhost:3000/');
        expect(info?.icons).toEqual([
          { src: 'http://localhost:3000/icon-192.png', mimeType: 'image/png', sizes: ['192x192'] },
          { src: 'http://localhost:3000/icon-512.png', mimeType: 'image/png', sizes: ['512x512'] },
          { src: 'http://localhost:3000/favicon.svg', mimeType: 'image/svg+xml', sizes: ['any'] },
        ]);
      } finally {
        await mcp.close();
      }
    },
  );
  it.each(ERAS)(
    'connects in the %s era, stamps the last use and logs one line without the secret',
    async (era) => {
      const log = vi.spyOn(Logger.prototype, 'log');
      const mcp = await mcpClient(f.app, good.secret, era);
      try {
        expect(mcp.getNegotiatedProtocolVersion()).toBe(
          era === 'modern' ? '2026-07-28' : '2025-11-25',
        );
        // At least the three of Task 9 for this write token; Task 12 pins the exact lists.
        expect((await mcp.listTools()).tools.map((tool) => tool.name)).toEqual(
          expect.arrayContaining(['find_users', 'get_project_schema', 'list_projects']),
        );
        const lines = log.mock.calls
          .map(([line]) => line as Record<string, unknown>)
          .filter((line) => line?.msg === 'mcp request');
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.at(-1)).toMatchObject({
          era,
          tokenId: good.token.id,
          userAgent: 'wilco-e2e-agent/1',
        });
        expect(JSON.stringify(log.mock.calls)).not.toContain(good.secret.slice(6));
      } finally {
        await mcp.close();
        log.mockRestore();
      }
      const { at } = await one(
        sql<{
          at: Date | null;
        }>`select last_used_at as at from api_token where id = ${good.token.id}`,
      );
      expect(at).not.toBeNull();
    },
  );
});
