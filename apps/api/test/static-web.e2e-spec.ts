import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';

const WEB_DIST = fileURLToPath(new URL('./fixtures/web', import.meta.url));

describe('serving the web app', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL, NODE_ENV: 'test', WEB_DIST }));
    await app.init();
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

  it.each(['/api/v1/nothing-here', '/api/nothing', '/mcp'])(
    'answers %s with a JSON 404, not the app',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(404);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.text).not.toContain('<app-root>');
    },
  );

  it('answers a nested /mcp path with a JSON 404', async () => {
    const response = await request(app.getHttpServer()).get('/mcp/anything').expect(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.text).not.toContain('<app-root>');
  });

  it('answers a POST under /api with a JSON 404', async () => {
    const response = await request(app.getHttpServer()).post('/api/x').expect(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.text).not.toContain('<app-root>');
  });

  it('serves no file from outside the web directory', async () => {
    const response = await request(app.getHttpServer()).get('/..%2f..%2fpackage.json');
    // send refuses the escape, so the fallback answers with the app instead.
    expect(response.text).not.toContain('"name"');
    expect(response.text).toContain('<app-root>');
  });

  it('keeps the health endpoints', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/readyz').expect(200);
  });

  it('does not mistake a path that only starts like a reserved one', async () => {
    const response = await request(app.getHttpServer()).get('/apiary').expect(200);
    expect(response.text).toContain('<app-root>');
  });
});

describe('without a web build', () => {
  it('serves no HTML', async () => {
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL, NODE_ENV: 'test' }));
    try {
      await app.init();
      await request(app.getHttpServer()).get('/').expect(404);
    } finally {
      await app.close();
    }
  });
});
