import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';

describe('liveness', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp(
      loadConfig({
        DATABASE_URL: 'postgres://wilco_app:wilco_app@localhost:54320/wilco_test',
        NODE_ENV: 'test',
      }),
    );
    await app.init();
  });
  afterAll(() => app.close());

  it('GET /healthz answers ok', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
  });

  it('does not put health under the API prefix', async () => {
    await request(app.getHttpServer()).get('/api/v1/healthz').expect(404);
  });
});
