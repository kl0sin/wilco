import request from 'supertest';
import { sql } from 'kysely';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { createDb } from '../src/db/create-db.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { ReadinessService } from '../src/health/readiness.service.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';

describe('GET /readyz', () => {
  it('is 200 and ready when the database is migrated', async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL, NODE_ENV: 'test' }));
    await app.init();
    await request(app.getHttpServer())
      .get('/readyz')
      .expect(200, { status: 'ready', database: 'up', migrations: 'current' });
    await app.close();
  });

  it('is 503 and pending when migrations have not run', async () => {
    await resetTestDatabase();
    const app = await createApp(loadConfig({ DATABASE_URL: TEST_APP_URL, NODE_ENV: 'test' }));
    await app.init();
    await request(app.getHttpServer())
      .get('/readyz')
      .expect(503, { status: 'not_ready', database: 'up', migrations: 'pending' });
    await request(app.getHttpServer()).get('/healthz').expect(200);
    await app.close();
  });
});

describe('ReadinessService', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reports a database it cannot reach as down', async () => {
    const db = createDb('postgres://wilco_app:wilco_app@localhost:1/wilco_test');
    expect(await new ReadinessService(db as never).check()).toEqual({
      status: 'not_ready',
      database: 'down',
      migrations: 'unknown',
    });
    await db.destroy();
  });

  it('is ready again after the server drops its connections', async () => {
    const db = createDb(TEST_APP_URL);
    const service = new ReadinessService(db as never);
    expect((await service.check()).status).toBe('ready');

    const other = createDb(TEST_APP_URL);
    await sql`select pg_terminate_backend(pid) from pg_stat_activity where usename = current_user and pid <> pg_backend_pid()`.execute(
      other,
    );
    await other.destroy();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect((await service.check()).status).toBe('ready');
    await db.destroy();
  });
});
