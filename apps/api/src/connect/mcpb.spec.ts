import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../config/config.js';
import { buildMcpb, mcpbDownload } from './mcpb.js';

// The bridge as `npm ci` leaves it, in small: its entry point, a dependency, and what stays out: a link, a source map, .bin and npm's hidden lockfile.
function bridge(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wilco-mcpb-'));
  const put = (path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  put('package.json', '{"dependencies":{"mcp-remote":"0.16.7"}}');
  put('node_modules/mcp-remote/dist/proxy.js', 'console.log("bridge");\n'.repeat(50));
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
    DEV_SIGN_IN: base.startsWith('https:') ? 'false' : 'true',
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
      'node_modules/mcp-remote/dist/proxy.js',
      'node_modules/undici/index.js',
    ]);
    const read = (name: string) => JSON.parse(execFileSync('unzip', ['-p', file, name]).toString());
    expect(read('client.json')).toEqual({ client_name: 'Claude Desktop' });
    const manifest = read('manifest.json');
    expect(manifest).toMatchObject({
      manifest_version: '0.3',
      name: 'wilco',
      homepage: 'https://wilco.example.com/connect',
      server: { type: 'node', entry_point: 'node_modules/mcp-remote/dist/proxy.js' },
      compatibility: { runtimes: { node: '>=20.18.1' } },
    });
    expect(manifest.server.mcp_config).toEqual({
      command: 'node',
      args: [
        '${__dirname}/node_modules/mcp-remote/dist/proxy.js',
        'https://wilco.example.com/mcp/oauth',
        '--transport',
        'http-only',
        '--static-oauth-client-metadata',
        '@${__dirname}/client.json',
        '--auth-success-url',
        'https://wilco.example.com/connect',
      ],
    });
    // The same files make the same bytes.
    expect(
      buildMcpb(dir, 'https://wilco.example.com')!.equals(
        buildMcpb(dir, 'https://wilco.example.com')!,
      ),
    ).toBe(true);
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
