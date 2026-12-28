import request from 'supertest';
import { sql } from 'kysely';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { ReadinessService } from '../src/health/readiness.service.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, resetTestDatabase } from './support/db.js';
import { startApp } from './support/env.js';

describe('GET /readyz', () => {
  it('is 200 and ready when the database is migrated', async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
    const app = await startApp();
    await request(app.getHttpServer())
      .get('/readyz')
      .expect(200, { status: 'ready', database: 'up', migrations: 'current' });
    await app.close();
  });

  it('is 503 and pending when migrations have not run', async () => {
    await resetTestDatabase();
    const app = await startApp();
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
    const db = createDb<DB>('postgres://wilco_app:wilco_app@localhost:1/wilco_test');
    expect(await new ReadinessService(db).check()).toEqual({
      status: 'not_ready',
      database: 'down',
      migrations: 'unknown',
    });
    await db.destroy();
  });

  it('is ready again after the server drops its connections', async () => {
    const db = createDb<DB>(TEST_APP_URL);
    const service = new ReadinessService(db);
    expect((await service.check()).status).toBe('ready');

    const other = createDb(TEST_APP_URL);
    await sql`select pg_terminate_backend(pid) from pg_stat_activity where usename = current_user and datname = current_database() and pid <> pg_backend_pid()`.execute(
      other,
    );
    await other.destroy();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect((await service.check()).status).toBe('ready');
    await db.destroy();
  });

  it('fails only the work in hand when the server drops a connection in use', async () => {
    const db = createDb<DB>(TEST_APP_URL);
    const other = createDb(TEST_APP_URL);
    const lost: unknown[] = [];
    const onLost = (error: unknown) => lost.push(error);
    process.on('uncaughtException', onLost);
    const drop = (pid: number) => sql`select pg_terminate_backend(${pid})`.execute(other);
    const pidOf = async (on: typeof db) =>
      (await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(on)).rows[0]!.pid;
    try {
      // While a query runs.
      await expect(
        db.connection().execute(async (one) => {
          const pid = await pidOf(one);
          const running = sql`select pg_sleep(10)`.execute(one);
          await Promise.all([running, drop(pid)]);
        }),
      ).rejects.toThrow();
      // Between two queries of a transaction.
      await expect(
        db.transaction().execute(async (trx) => {
          await drop(await pidOf(trx));
          await new Promise((resolve) => setTimeout(resolve, 200));
          await pidOf(trx);
        }),
      ).rejects.toThrow();
      expect((await new ReadinessService(db).check()).status).toBe('ready');
      expect(lost).toEqual([]);
    } finally {
      process.off('uncaughtException', onLost);
      await other.destroy();
      await db.destroy();
    }
  });
});
