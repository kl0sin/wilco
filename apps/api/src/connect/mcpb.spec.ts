import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../config/config.js';
import { MCPB_DIR, buildMcpb, mcpbDownload } from './mcpb.js';

// mcp-remote in small: once loaded, it says the arguments it got, closes a server that has an idle connection (as a browser leaves one to the sign-in callback) and says when that is done, and answers each line it reads with its method.
const PROXY = `const { createServer } = require('node:http');
const { connect } = require('node:net');
console.log(JSON.stringify({ args: process.argv.slice(2) }));
const server = createServer().listen(0, '127.0.0.1', () =>
  connect(server.address().port, '127.0.0.1').on('error', () => {}),
);
server.once('connection', () => setTimeout(() => server.close(() => console.log('{"closed":true}')), 50));
process.stdin.on('data', (chunk) => {
  for (const line of String(chunk).split('\\n').filter(Boolean)) console.log(JSON.stringify({ read: JSON.parse(line).method }));
});
// With --auth-success-url, its sign-in callback as 0.16.7 answers it (express's res.send): Deny a plain-text 400, Allow a 303 to that address; it calls itself once each way and says what came back.
const success = process.argv.indexOf('--auth-success-url');
if (success !== -1) {
  const callback = createServer((req, res) => {
    if (new URL(req.url, 'http://127.0.0.1').searchParams.has('error')) {
      const text = 'Authorization failed. You may close this window and return to the CLI.';
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Length', Buffer.byteLength(text));
      return res.end(text, 'utf8');
    }
    res.statusCode = req.url.startsWith('/oauth/callback') ? 303 : 400;
    res.setHeader('Location', process.argv[success + 1]);
    res.end();
  }).listen(0, '127.0.0.1', async () => {
    const at = (path) =>
      fetch('http://127.0.0.1:' + callback.address().port + path, { redirect: 'manual' }).then(async (r) => ({
        status: r.status,
        location: r.headers.get('location'),
        body: await r.text(),
      }));
    const denied = await at('/oauth/callback?error=access_denied&state=s');
    const allowed = await at('/oauth/callback?code=c&state=s');
    const elsewhere = await at('/other?error=x');
    console.log(JSON.stringify({ denied, allowed, elsewhere }));
    callback.close();
  });
}
`;

// Claude Desktop's nodeHost, as its app.asar has it: it imports the entry in its own process and gives it a stdin of its own (a Readable whose methods it puts on process.stdin, `off` not among them), into which it pushes each message with a newline.
const HOST = `import { Readable } from 'node:stream';
import { Socket } from 'node:net';
import { pathToFileURL } from 'node:url';
const [entry, ...rest] = process.argv.slice(2);
const source = process.stdin;
const inner = new Readable({ read() {} });
// Here the messages come on file descriptor 0 (Desktop sends them over a message port).
let text = '';
const port = new Socket({ fd: 0, readable: true });
port.on('data', (chunk) => {
  text += chunk;
  for (let end; (end = text.indexOf('\\n')) !== -1; text = text.slice(end + 1)) inner.push(text.slice(0, end) + '\\n');
});
port.on('end', () => inner.push(null));
for (const name of ['read', 'push', 'unshift', 'pause', 'resume', 'pipe', 'unpipe', 'on', 'once', 'removeListener', 'removeAllListeners', 'setEncoding', 'destroy', 'isPaused'])
  source[name] = inner[name].bind(inner);
for (const name of ['readableHighWaterMark', 'readableLength', 'destroyed'])
  Object.defineProperty(source, name, { get: () => inner[name], configurable: true });
process.argv = ['node', entry, ...rest];
await import(pathToFileURL(entry).href);
`;

// The bridge as `npm ci` leaves it, in small, with the real entry point: mcp-remote, a dependency, and what stays out: a link, a source map, .bin and npm's hidden lockfile.
function bridge(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wilco-mcpb-'));
  const put = (path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put('package.json', '{"dependencies":{"mcp-remote":"0.16.7"}}');
  put('bridge.mjs', readFileSync(join(MCPB_DIR, 'bridge.mjs'), 'utf8'));
  writeFileSync(join(dir, 'icon.png'), readFileSync(join(MCPB_DIR, 'icon.png')));
  put('host.mjs', HOST);
  put('node_modules/mcp-remote/dist/proxy.js', PROXY);
  put('node_modules/mcp-remote/dist/proxy.js.map', '{}');
  put('node_modules/undici/index.js', 'module.exports = {};');
  put('node_modules/.package-lock.json', '{}');
  mkdirSync(join(dir, 'node_modules/.bin'));
  symlinkSync('../mcp-remote/dist/proxy.js', join(dir, 'node_modules/.bin/mcp-remote'));
  symlinkSync('mcp-remote', join(dir, 'node_modules/linked'));
  return dir;
}

const env = (base: string) =>
  loadConfig({
    DATABASE_URL: 'postgres://wilco_app:secret@127.0.0.1:54320/wilco',
    WILCO_BASE_URL: base,
    BETTER_AUTH_SECRET: 'fleet-test-secret-fleet-test-secret-01',
    ALLOWED_EMAIL_DOMAINS: 'example.com',
    OWNER_EMAIL: 'anna@example.com',
    // Off this computer, Google only, as loadConfig requires.
    DEV_SIGN_IN: /^http:\/\/localhost[:/]/.test(base) ? 'true' : 'false',
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
  });

// Calls the handler as Express would and keeps what it wrote.
function call(handler: ReturnType<typeof mcpbDownload>, url: string, headers = {}, method = 'GET') {
  const out = {
    status: 0,
    headers: {} as Record<string, unknown>,
    body: undefined as unknown,
    next: false,
  };
  const res = {
    set statusCode(value: number) {
      out.status = value;
    },
    get statusCode() {
      return out.status;
    },
    setHeader: (name: string, value: unknown) => (out.headers[name.toLowerCase()] = value),
    getHeader: (name: string) => out.headers[name.toLowerCase()],
    end: (body?: unknown) => (out.body = body),
  } as unknown as ServerResponse;
  handler({ url, method, headers } as IncomingMessage, res, () => (out.next = true));
  return out;
}

describe('the Claude Desktop add-on', () => {
  let dir: string;
  let out: string;
  beforeEach(() => {
    dir = bridge();
    out = mkdtempSync(join(tmpdir(), 'wilco-mcpb-out-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  });

  it('is a zip any unzip reads, with the manifest filled in for this install', () => {
    const file = join(out, 'wilco.mcpb');
    writeFileSync(file, buildMcpb(dir, 'https://wilco.example.com')!);
    // unzip -t checks every entry's CRC; -Z1 lists the names.
    expect(execFileSync('unzip', ['-t', file]).toString()).toContain('No errors detected');
    expect(execFileSync('unzip', ['-Z1', file]).toString().trim().split('\n')).toEqual([
      'manifest.json',
      'client.json',
      'package.json',
      'bridge.mjs',
      'icon.png',
      'node_modules/mcp-remote/dist/proxy.js',
      'node_modules/undici/index.js',
    ]);
    const read = (name: string) => JSON.parse(execFileSync('unzip', ['-p', file, name]).toString());
    expect(read('client.json')).toEqual({ client_name: 'Claude Desktop' });
    const manifest = read('manifest.json');
    expect(manifest).toMatchObject({
      manifest_version: '0.3',
      name: 'wilco',
      version: '1.3.0',
      homepage: 'https://wilco.example.com/connect',
      icon: 'icon.png',
      server: { type: 'node', entry_point: 'bridge.mjs' },
      compatibility: { runtimes: { node: '>=20.18.1' } },
    });
    expect(manifest.server.mcp_config).toEqual({
      command: 'node',
      args: [
        '${__dirname}/bridge.mjs',
        'https://wilco.example.com/mcp/oauth',
        '--transport',
        'http-only',
        '--static-oauth-client-metadata',
        '@${__dirname}/client.json',
        '--auth-success-url',
        'https://wilco.example.com/connect/done',
      ],
    });
    // The same files make the same bytes.
    expect(
      buildMcpb(dir, 'https://wilco.example.com')!.equals(
        buildMcpb(dir, 'https://wilco.example.com')!,
      ),
    ).toBe(true);
  });

  // Claude Desktop first checks the protocol in a throw-away copy (server/discover, then initialize as "<server>-era-probe") and closes it; mcp-remote would sign in there too. Run as node runs it, and as Desktop's nodeHost does.
  it.each([[[]], [['host.mjs']]])(
    "answers Desktop's protocol check itself and loads mcp-remote only for a real session, handing it that session's messages (%j)",
    (host: string[]) => {
      const run = (...messages: object[]) =>
        spawnSync(
          process.execPath,
          [...host.map((file) => join(dir, file)), join(dir, 'bridge.mjs')],
          {
            input: messages.map((message) => `${JSON.stringify(message)}\n`).join(''),
            timeout: 10_000,
          },
        );
      const lines = (out: Buffer) =>
        out
          .toString()
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
      const discover = { jsonrpc: '2.0', id: 'server-discover-probe-1', method: 'server/discover' };
      const refused = {
        jsonrpc: '2.0',
        id: 'server-discover-probe-1',
        error: { code: -32601, message: 'Method not found' },
      };

      // The probe copy: answered at once, and it leaves when its input closes, mcp-remote never loaded.
      const probe = run(discover);
      expect(probe.status).toBe(0);
      expect(lines(probe.stdout)).toEqual([refused]);

      // The probe copy as Desktop really runs it: after "method not found" its era-probe client finishes a legacy handshake in the same copy, then closes it. Answered here too, mcp-remote never loaded.
      const eraProbe = run(
        discover,
        {
          jsonrpc: '2.0',
          id: 0,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'wilco-era-probe', version: '1.0.0' },
          },
        },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
      );
      expect(eraProbe.status).toBe(0);
      expect(lines(eraProbe.stdout)).toEqual([
        refused,
        {
          jsonrpc: '2.0',
          id: 0,
          result: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            serverInfo: { name: 'wilco', version: '1.3.0' },
          },
        },
      ]);

      // A session: mcp-remote gets the User-Agent header and reads initialize and what follows, each once; closing its callback server does not wait for the idle connection.
      const session = run(
        discover,
        { jsonrpc: '2.0', id: 0, method: 'initialize' },
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      );
      expect(session.status).toBe(0);
      const got = lines(session.stdout);
      expect(got[0]).toEqual(refused);
      expect(got.slice(1)).toEqual(
        expect.arrayContaining([
          { args: ['--header', 'User-Agent:Claude Desktop'] },
          { closed: true },
          { read: 'initialize' },
          { read: 'tools/list' },
        ]),
      );
      expect(got).toHaveLength(5);
    },
  );

  // On Deny, mcp-remote 0.16.7 answers its callback with plain text; the browser goes to wilco's "Not connected" instead. Allow, and any other answer, stay as mcp-remote sends them.
  it("sends the browser to wilco's Not connected page after Deny", () => {
    const run = spawnSync(
      process.execPath,
      [
        join(dir, 'bridge.mjs'),
        'https://wilco.example.com/mcp/oauth',
        '--auth-success-url',
        'https://wilco.example.com/connect/done',
      ],
      {
        input: `${JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize' })}\n`,
        timeout: 10_000,
      },
    );
    expect(run.status).toBe(0);
    const said = run.stdout
      .toString()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .find((line) => 'denied' in line);
    expect(said).toEqual({
      denied: {
        status: 303,
        location: 'https://wilco.example.com/connect/done?result=denied',
        body: '',
      },
      allowed: { status: 303, location: 'https://wilco.example.com/connect/done', body: '' },
      elsewhere: {
        status: 400,
        location: null,
        body: 'Authorization failed. You may close this window and return to the CLI.',
      },
    });
  });

  it('is served as an attachment with an ETag, on its exact path only', () => {
    const handler = mcpbDownload(env('http://localhost:3000'), dir);
    const got = call(handler, '/connect/wilco.mcpb');
    expect(got.status).toBe(200);
    expect(got.headers['content-disposition']).toBe('attachment; filename="wilco.mcpb"');
    expect((got.body as Buffer).subarray(0, 4).toString('hex')).toBe('504b0304');
    const etag = String(got.headers['etag']);
    expect(etag).toMatch(/^"[\w-]{43}"$/);
    expect(call(handler, '/connect/wilco.mcpb', { 'if-none-match': etag }).status).toBe(304);
    // A weak tag and a list match too (RFC 9110 compares If-None-Match weakly).
    expect(call(handler, '/connect/wilco.mcpb', { 'if-none-match': `W/${etag}` }).status).toBe(304);
    expect(call(handler, '/connect/wilco.mcpb', { 'if-none-match': `"old", ${etag}` }).status).toBe(
      304,
    );
    expect(call(handler, '/connect/wilco.mcpb', { 'if-none-match': '"old"' }).status).toBe(200);
    expect(call(handler, '/connect/wilco.mcpb', {}, 'POST').status).toBe(404);
    expect(call(handler, '/connect').next).toBe(true);
  });

  it('answers the JSON 404 where sign-in is off or the bridge is not installed', () => {
    expect(call(mcpbDownload(env('http://wilco.lan'), dir), '/connect/wilco.mcpb').status).toBe(
      404,
    );
    expect(
      call(mcpbDownload(env('http://localhost:3000'), out), '/connect/wilco.mcpb').status,
    ).toBe(404);
  });
});
