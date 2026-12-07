import request from 'supertest';
import {
  Body,
  Controller,
  Get,
  HttpException,
  type INestApplication,
  InternalServerErrorException,
  Module,
  NotFoundException,
  Param,
  UnauthorizedException,
  Post,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Public } from '../src/access/auth.guard.js';
import { AppModule } from '../src/app.module.js';
import { configureApp, finishApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { apiError, validationFailed } from '../src/http/api-error.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';
import { startApp, testEnv } from './support/env.js';

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };
const BAD_REQUEST = { statusCode: 400, code: 'bad_request', message: 'Bad request' };
const PAYLOAD_TOO_LARGE = {
  statusCode: 413,
  code: 'payload_too_large',
  message: 'Payload too large',
};
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.googleusercontent.com; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};

// Public: these routes test the error answers, not the session guard.
@Public()
@Controller('feature')
class FeatureController {
  @Get()
  get(): { feature: true } {
    return { feature: true };
  }

  @Get('thing')
  thing(): never {
    throw new NotFoundException({
      statusCode: 404,
      code: 'thing_not_found',
      message: 'No such thing',
    });
  }

  @Get('gone')
  gone(): never {
    throw new HttpException('gone', 404);
  }

  @Get('broken')
  broken(): never {
    throw new InternalServerErrorException('connection to db-secret.example.com refused');
  }

  @Get('who')
  who(): never {
    throw new UnauthorizedException('no cookie');
  }

  @Get('crash')
  crash(): never {
    throw new Error('secret detail db-secret.example.com');
  }

  @Get('library')
  library(): never {
    throw Object.assign(new Error('Library says no'), {
      statusCode: 403,
      status: 'FORBIDDEN',
      code: 'LIB_CODE',
    });
  }

  @Get('conflict')
  conflict(): never {
    throw apiError(409, 'version_conflict', 'This issue has changed since you loaded it.', {
      version: 4,
    });
  }

  @Get('invalid')
  invalid(): never {
    throw validationFailed({ title: 'too_small' });
  }

  @Get('item/:id')
  item(@Param('id') id: string): { id: string } {
    return { id };
  }

  @Post()
  post(@Body() body: unknown): unknown {
    return body;
  }
}

@Module({ controllers: [FeatureController] })
class FeatureModule {}

const config = loadConfig(testEnv());

describe('routing', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  describe('a module composed with configureApp and finishApp', () => {
    let app: INestApplication;
    beforeAll(async () => {
      @Module({ imports: [AppModule.forRoot(config), FeatureModule] })
      class TestModule {}

      app = await NestFactory.create(TestModule, { logger: false });
      configureApp(app, config);
      await finishApp(app);
    });
    afterAll(() => app?.close());

    it('keeps an idle socket open past common clients’ and proxies’ idle pools (65 s), headers timed just above it', () => {
      const server = app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number };
      expect([server.keepAliveTimeout, server.headersTimeout]).toEqual([65_000, 66_000]);
    });

    it('reaches a route in a feature module listed in a static imports array', async () => {
      await request(app.getHttpServer()).get('/api/v1/feature').expect(200, { feature: true });
      await request(app.getHttpServer()).get('/api/v1/nothing').expect(404, NOT_FOUND);
    });

    it('keeps the body of a deliberate 404 that carries its own code', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/feature/thing')
        .expect(404, { statusCode: 404, code: 'thing_not_found', message: 'No such thing' });
    });

    it('sends a coded body whole, with what it carries', async () => {
      await request(app.getHttpServer()).get('/api/v1/feature/conflict').expect(409, {
        statusCode: 409,
        code: 'version_conflict',
        message: 'This issue has changed since you loaded it.',
        version: 4,
      });
    });

    it('answers a validation failure with its fields', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/feature/invalid')
        .expect(422, {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { title: 'too_small' },
        });
    });

    it('gives a 404 without a code the generic body', async () => {
      await request(app.getHttpServer()).get('/api/v1/feature/gone').expect(404, NOT_FOUND);
    });

    it('answers an unmatched path outside /api/v1 with the JSON 404', async () => {
      const response = await request(app.getHttpServer()).get('/elsewhere').expect(404, NOT_FOUND);
      expect(response.headers['content-type']).toContain('application/json');
    });

    it('answers malformed JSON with the JSON 400', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/feature')
        .set('Content-Type', 'application/json')
        .send('{"broken":')
        .expect(400, BAD_REQUEST);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
    });

    it('gives a 5xx without a code the generic body, never its message', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/feature/broken')
        .expect(500, {
          statusCode: 500,
          code: 'internal_server_error',
          message: 'Internal server error',
        });
      expect(response.text).not.toContain('secret');
    });

    it.each([
      ['a plain Error', '/api/v1/feature/crash', ['secret']],
      [
        'an error shaped like a library error',
        '/api/v1/feature/library',
        ['Library says no', 'LIB_CODE'],
      ],
    ])('answers %s with the generic 500 and nothing from it', async (_name, path, leaks) => {
      const response = await request(app.getHttpServer()).get(path).expect(500, {
        statusCode: 500,
        code: 'internal_server_error',
        message: 'Internal server error',
      });
      for (const leak of leaks) expect(response.text).not.toContain(leak);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
    });

    it('keeps private answers out of caches: no-store under /api/v1 and /api/auth, errors included, and nothing outside them', async () => {
      const server = app.getHttpServer();
      const cacheOf = async (path: string) =>
        (await request(server).get(path)).headers['cache-control'];
      expect([
        await cacheOf('/api/v1/feature'),
        await cacheOf('/api/v1/feature/who'),
        await cacheOf('/api/v1/nothing'),
        await cacheOf('/api/v1/auth/methods'),
        await cacheOf('/api/auth/get-session'),
        await cacheOf('/healthz'),
      ]).toEqual(['no-store', 'no-store', 'no-store', 'no-store', 'no-store', undefined]);
    });

    it('names a 401 without a code unauthenticated', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/feature/who')
        .expect(401, { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' });
    });

    it('answers malformed JSON outside /api/v1 with the JSON 400', async () => {
      const response = await request(app.getHttpServer())
        .post('/elsewhere')
        .set('Content-Type', 'application/json')
        .send('{"broken":')
        .expect(400, BAD_REQUEST);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
    });

    it('answers an oversized body with the JSON 413', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/feature')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ text: 'x'.repeat(200 * 1024) }))
        .expect(413, PAYLOAD_TOO_LARGE);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
    });

    it('keeps its own body limit, not the smaller one of the Better Auth routes', async () => {
      const body = { text: 'x'.repeat(64 * 1024) };
      await request(app.getHttpServer())
        .post('/api/v1/feature')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body))
        .expect(201, body);
    });

    it('answers a malformed URL with the JSON 400', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/feature/item/%E0%A4%A')
        .expect(400, BAD_REQUEST);
      expect(response.headers).toMatchObject(SECURITY_HEADERS);
    });
  });

  describe('without a web build', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await startApp();
    });
    afterAll(() => app?.close());

    it.each([
      ['GET', '/'],
      ['GET', '/api/v1/x'],
      ['GET', '/api/x'],
      ['POST', '/api/x'],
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

  describe('remote images', () => {
    it('lets pages load pictures from any https host only with WILCO_REMOTE_IMAGES=true', async () => {
      const app = await startApp({ WILCO_REMOTE_IMAGES: 'true' });
      try {
        const policy = (await request(app.getHttpServer()).get('/healthz')).headers[
          'content-security-policy'
        ];
        expect(policy).toContain("img-src 'self' data: https: blob:;");
      } finally {
        await app.close();
      }
    });
  });

  describe('HSTS', () => {
    it('tells browsers to keep to https for a year only when the base URL is https', async () => {
      const secure = await startApp({
        WILCO_BASE_URL: 'https://wilco.example.com',
        DEV_SIGN_IN: undefined,
      });
      const plain = await startApp();
      try {
        expect([
          (await request(secure.getHttpServer()).get('/healthz')).headers[
            'strict-transport-security'
          ],
          (await request(plain.getHttpServer()).get('/healthz')).headers[
            'strict-transport-security'
          ],
        ]).toEqual(['max-age=31536000', undefined]);
      } finally {
        await Promise.all([secure.close(), plain.close()]);
      }
    });
  });
});
