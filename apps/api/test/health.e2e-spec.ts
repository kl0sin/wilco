import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { startApp } from './support/env.js';

describe('liveness', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app?.close());

  it('GET /healthz answers ok', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
  });

  it('does not put health under the API prefix', async () => {
    await request(app.getHttpServer()).get('/api/v1/healthz').expect(404);
  });
});
