import { sql, type Kysely } from 'kysely';
import request from 'supertest';
import type { Caller } from '../src/access/caller.js';
import { AuditLogService, byCaller } from '../src/audit/audit-log.service.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { organisationId } from '../src/db/organisation.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, auditRows, freshDatabase, one } from './support/db.js';
import { startApp } from './support/env.js';

const origin = {
  via: 'web',
  ip: '203.0.113.9',
  userAgent: 'Fleet/1.0',
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
} as const;

beforeAll(freshDatabase);

// Runs first, on the freshly migrated database, while nothing points at the organisation row yet.
describe('organisationId', () => {
  // Changes the organisation table in a transaction that is always rolled back, so the database keeps its one row.
  const withOrganisations = async (count: number): Promise<void> => {
    const owner = createDb<DB>(TEST_MIGRATION_URL);
    try {
      await owner.transaction().execute(async (trx) => {
        await trx.deleteFrom('organisation').execute();
        for (let index = 0; index < count; index++) {
          await trx
            .insertInto('organisation')
            .values({ name: `Fleet ${index}` })
            .execute();
        }
        await organisationId(trx);
        throw new Error('organisationId did not fail');
      });
    } finally {
      await owner.destroy();
    }
  };

  it('names the one organisation, whatever it is called', async () => {
    const db = createDb<DB>(TEST_APP_URL);
    try {
      const organisation = await one(
        sql<{ id: string }>`update organisation set name = 'Fleet' returning id`,
      );
      expect(await organisationId(db)).toBe(organisation.id);
    } finally {
      await db.destroy();
    }
  });
  it('fails clearly when there is no organisation row', async () => {
    await expect(withOrganisations(0)).rejects.toThrow(
      'There is no organisation row. Run the migrate command.',
    );
  });
  it('fails clearly when there is more than one organisation row', async () => {
    await expect(withOrganisations(2)).rejects.toThrow('There is more than one organisation row.');
  });
});

describe('AuditLogService', () => {
  let db: Kysely<DB>;
  let audit: AuditLogService;
  let caller: Caller;

  beforeAll(async () => {
    db = createDb<DB>(TEST_APP_URL);
    audit = new AuditLogService(db);
    const anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    caller = {
      ...origin,
      userId: anna.id,
      credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
    };
  });
  afterAll(() => db?.destroy());
  it('writes who, how, from where and what', async () => {
    await audit.record({
      ...byCaller(caller),
      action: 'user_disabled',
      outcome: 'success',
      target: { type: 'user', id: caller.userId },
      details: { tokensRevoked: 0 },
    });
    const organisation = await one(sql<{ id: string }>`select id from organisation`);
    const [entry] = await auditRows('user_disabled');
    expect(entry).toMatchObject({
      org_id: organisation.id,
      actor_id: caller.userId,
      actor_kind: 'user',
      via: 'web',
      credential_kind: 'session',
      credential_id: caller.credential.id,
      ip: '203.0.113.9',
      user_agent: 'Fleet/1.0',
      target_type: 'user',
      target_id: caller.userId,
      outcome: 'success',
      request_id: origin.requestId,
      details: { tokensRevoked: 0 },
    });
    expect(Date.now() - new Date(entry?.occurred_at ?? 0).getTime()).toBeLessThan(60_000);
  });
  it('writes an attempt by somebody it does not know', async () => {
    await audit.record({
      actor: { kind: 'user', userId: null, credential: null },
      origin: { ...origin, ip: null, userAgent: null },
      action: 'sign_in_rejected',
      outcome: 'denied',
    });
    expect(await auditRows('sign_in_rejected')).toMatchObject([
      {
        actor_id: null,
        credential_kind: null,
        credential_id: null,
        ip: null,
        target_id: null,
        outcome: 'denied',
        details: {},
      },
    ]);
  });
  it('is undone together with the transaction it was written in', async () => {
    const attempt = db.transaction().execute(async (trx) => {
      await audit.record({ ...byCaller(caller), action: 'user_enabled', outcome: 'success' }, trx);
      throw new Error('rolled back');
    });
    await expect(attempt).rejects.toThrow('rolled back');
    expect(await auditRows('user_enabled')).toEqual([]);
  });
});

describe('request context in the running app', () => {
  it('gives every response its own request id, never the one the client sent', async () => {
    const app = await startApp({ TRUSTED_PROXIES: '1' });
    const first = await request(app.getHttpServer())
      .get('/healthz')
      .set('x-request-id', 'from-client');
    const second = await request(app.getHttpServer()).get('/healthz');
    expect(first.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.headers['x-request-id']).not.toBe(first.headers['x-request-id']);
    expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(1); // a number, as Express wants a hop count
    await app.close();
  });
});
