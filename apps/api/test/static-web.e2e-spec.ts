import { get } from 'node:http';
import type { AddressInfo, Server } from 'node:net';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';
import { startApp } from './support/env.js';

const WEB_DIST = fileURLToPath(new URL('./fixtures/web', import.meta.url));
// The content of fixtures/outside.txt, a file next to the web root that must never be served.
const SENTINEL = 'wilco-traversal-sentinel-7f3c';
const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.googleusercontent.com; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};

// node:http sends the path exactly as given, without normalising `..`, unlike a URL-based client.
async function getRawPath(server: Server, path: string): Promise<string> {
  const listening = server.listening ? server : server.listen(0, '127.0.0.1');
  await new Promise((resolve) =>
    listening.listening ? resolve(null) : listening.once('listening', resolve),
  );
  const { port } = listening.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    get({ host: '127.0.0.1', port, path }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => resolve(body));
    }).on('error', reject);
  });
}

describe('serving the web app', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    app = await startApp({ WEB_DIST });
  });
  // Guarded so that a failed beforeAll reports its own error, not a TypeError from here.
  afterAll(() => app?.close());

  it('serves the app at the root', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);
    expect(response.text).toContain('<app-root>');
  });

  it('serves the app for a deep link', async () => {
    const response = await request(app.getHttpServer()).get('/projects/FLT/issues/449').expect(200);
    expect(response.text).toContain('<app-root>');
  });

  it.each(['/main-OLD12345.js', '/chunk-X.css', '/media/font-OLD12345.woff2', '/missing.ico'])(
    'answers the missing file %s with a JSON 404, not the app',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(404, NOT_FOUND);
      expect(response.headers['content-type']).toContain('application/json');
    },
  );

  // Fetchers of a site's icon ask for /favicon.ico whatever the page links; the fixture is a copy of apps/web/public/favicon.ico.
  it('serves favicon.ico as an icon', async () => {
    const response = await request(app.getHttpServer()).get('/favicon.ico').expect(200);
    expect(response.headers['content-type']).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)/);
    expect((response.body as Buffer).readUInt16LE(2)).toBe(1);
  });

  it.each([
    ['/index.html', '<app-root>'],
    ['/main-ABCD1234.js', ''],
    ['/projects/FLT.v2/issues', '<app-root>'],
    // A release's page: its name ends in what looks like an extension.
    ['/projects/DSP/releases/1.0', '<app-root>'],
    ['/projects/DSP/releases/2.4.rc1', '<app-root>'],
  ])('still serves %s', async (path, text) => {
    const response = await request(app.getHttpServer()).get(path).expect(200);
    expect(response.text).toContain(text);
  });

  it.each([
    '/api/v1/nothing-here',
    '/api/nothing',
    '/mcp/anything',
    '/API/x',
    '/mcp/x.js',
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
    '/.well-known/openid-configuration',
  ])('answers %s with a JSON 404, not the app', async (path) => {
    const response = await request(app.getHttpServer()).get(path).expect(404, NOT_FOUND);
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('answers a POST under /api with a JSON 404', async () => {
    const response = await request(app.getHttpServer()).post('/api/x').expect(404, NOT_FOUND);
    expect(response.headers['content-type']).toContain('application/json');
  });

  it.each(['/..%2foutside.txt', '/../outside.txt'])(
    'serves no file from outside the web directory for %s',
    async (path) => {
      expect(await getRawPath(app.getHttpServer(), path)).not.toContain(SENTINEL);
    },
  );

  it('answers a malformed URL with the JSON 400, not the app', async () => {
    const response = await request(app.getHttpServer())
      .get('/projects/%E0%A4%A')
      .expect(400, { statusCode: 400, code: 'bad_request', message: 'Bad request' });
    expect(response.headers).toMatchObject(SECURITY_HEADERS);
  });

  it('keeps the health endpoints', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/readyz').expect(200);
  });

  it.each(['/healthz', '/', '/api/v1/nothing-here', '/api/nothing'])(
    'sets the security headers on %s',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
      expect(response.headers['x-powered-by']).toBeUndefined();
    },
  );

  it.each(['/', '/index.html', '/projects/FLT/issues/449'])(
    'asks the browser to revalidate index.html for %s',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(200);
      expect(response.text).toContain('<app-root>');
      expect(response.headers['cache-control']).toBe('no-cache');
    },
  );

  it.each(['/main-ABCD1234.js', '/media/font-ABCD1234.woff2', '/chunk-u8I8U6q0.js'])(
    'lets the browser keep the hashed file %s for a year',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(200);
      expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    },
  );

  it.each(['/assets/logo-ABCD1234.txt', '/chunk-settings.js'])(
    'does not cache %s, a file without a build hash, for a year',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(200);
      expect(response.headers['cache-control']).not.toContain('immutable');
    },
  );

  it('does not mistake a path that only starts like a reserved one', async () => {
    const response = await request(app.getHttpServer()).get('/apiary').expect(200);
    expect(response.text).toContain('<app-root>');
  });
});

describe('without a web build', () => {
  it('answers / with the JSON 404', async () => {
    const app = await startApp();
    try {
      await request(app.getHttpServer()).get('/').expect(404, NOT_FOUND);
    } finally {
      await app.close();
    }
  });
});
