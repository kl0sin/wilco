import request from 'supertest';
import { Controller, Get, type INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { configureApp, createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };

@Controller('feature')
class FeatureController {
  @Get()
  get(): { feature: true } {
    return { feature: true };
  }
}

@Module({ controllers: [FeatureController] })
class FeatureModule {}

const config = loadConfig({ DATABASE_URL: TEST_APP_URL, NODE_ENV: 'test' });

describe('routing', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reaches a route in a feature module listed in a static imports array', async () => {
    @Module({ imports: [AppModule.forRoot(config), FeatureModule] })
    class TestModule {}

    const app = await NestFactory.create(TestModule, { logger: false });
    try {
      configureApp(app, config);
      await app.init();
      await request(app.getHttpServer()).get('/api/v1/feature').expect(200, { feature: true });
      await request(app.getHttpServer()).get('/api/v1/nothing').expect(404, NOT_FOUND);
    } finally {
      await app.close();
    }
  });

  describe('without a web build', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(config);
      await app.init();
    });
    afterAll(() => app?.close());

    it.each([
      ['GET', '/'],
      ['GET', '/api/v1/x'],
      ['GET', '/api/x'],
      ['POST', '/api/x'],
      ['GET', '/mcp'],
      ['GET', '/mcp/x'],
      ['DELETE', '/anything'],
    ] as const)('answers %s %s with the JSON 404', async (method, path) => {
      const response = await request(app.getHttpServer())
        [method === 'GET' ? 'get' : method === 'POST' ? 'post' : 'delete'](path)
        .expect(404, NOT_FOUND);
      expect(response.headers['content-type']).toContain('application/json');
    });

    it('keeps the health endpoints', async () => {
      await request(app.getHttpServer()).get('/healthz').expect(200, { status: 'ok' });
      await request(app.getHttpServer()).get('/readyz').expect(200);
    });
  });
});
