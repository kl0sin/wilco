import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql, type Kysely } from 'kysely';
import request from 'supertest';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { AuditLogService } from '../src/audit/audit-log.service.js';
import { AUTH, createAuth, type Auth } from '../src/auth/auth.js';
import { loadConfig } from '../src/config/config.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { cookieOf, googleSignIn } from './support/auth.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { TEST_ORIGIN, startApp, testEnv } from './support/env.js';

const JAN = { sub: 'g-jan', email: 'jan@example.com', name: 'Jan S.', hd: 'example.com' };
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const janAccount = sql<{
  updated_at: Date;
}>`select a.updated_at from account a join "user" u on u.id = a.user_id where u.email = 'jan@example.com'`;

describe('Google sign-in', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app.close());
  it('lets in an account from an allowed hosted domain', async () => {
    const response = await googleSignIn(app, JAN, {
      'X-Forwarded-For': '198.51.100.7',
      'x-wilco-client-ip': '198.51.100.8',
    });
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/');
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/better-auth\.session_token=[^;]+;.*HttpOnly/);
    expect(cookie).toContain('SameSite=Lax');

    const user = await one(
      sql<{ id: string }>`select id from "user" where email = 'jan@example.com'`,
    );
    expect(user.id[14]).toBe('7');
    const session = await one(sql<{ id: string }>`select id from session`);

    const [entry] = await auditRows('sign_in');
    expect(entry).toMatchObject({
      outcome: 'success',
      actor_kind: 'user',
      actor_id: user.id,
      credential_kind: 'session',
      credential_id: session.id,
      via: 'web',
      details: { method: 'google' },
    });
    expect(LOOPBACK).toContain(entry?.ip); // neither forged header reached the log
  });
  it('stores no Google token, on the first sign-in or a later one', async () => {
    const tokens = sql<
      Record<'access_token' | 'refresh_token' | 'id_token', string | null>
    >`select access_token, refresh_token, id_token from account`;
    expect(await one(tokens)).toEqual({ access_token: null, refresh_token: null, id_token: null });
    await googleSignIn(app, JAN); // a returning sign-in updates the account row
    expect(await one(tokens)).toEqual({ access_token: null, refresh_token: null, id_token: null });
  });
  it.each([
    [
      'a hosted domain that is not allowed',
      { sub: 'g-tom', email: 'tom@example.net', name: 'Tom R.', hd: 'example.net' },
      'example.net',
    ],
    [
      'an address that only ends with an allowed domain',
      { sub: 'g-piotr', email: 'piotr@example.com', name: 'Piotr' },
      null,
    ],
  ] as const)(
    'turns away %s, and logs it without the address',
    async (_label, claims, hostedDomain) => {
      const response = await googleSignIn(app, claims);
      expect(response.headers.location).toMatch(/^\/sign-in\?error=domain_not_allowed/);
      expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
      expect(await rows(sql`select 1 from "user" where email = ${claims.email}`)).toEqual([]);
      const entry = (await auditRows('sign_in_rejected')).at(-1);
      expect(entry).toMatchObject({
        outcome: 'denied',
        actor_kind: 'user',
        actor_id: null,
        details: { reason: 'domain_not_allowed', method: 'google', hostedDomain },
      });
      expect(JSON.stringify(entry)).not.toContain(claims.email);
    },
  );
  it('turns away a disabled person and writes nothing to their account', async () => {
    const before = await one(janAccount);
    const sessions = await rows(sql`select 1 from session`);
    const jan = await one(
      sql<{
        id: string;
      }>`update "user" set disabled_at = now() where email = 'jan@example.com' returning id`,
    );
    const response = await googleSignIn(app, JAN);
    expect(response.headers.location).toMatch(/^\/sign-in\?error=user_disabled/);
    expect((await one(janAccount)).updated_at).toEqual(before.updated_at);
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions.length);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      outcome: 'denied',
      target_type: 'user',
      target_id: jan.id,
      details: { reason: 'user_disabled', method: 'google' },
    });
  });
  it('refuses an id token sent straight to the API', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', idToken: { token: 'a.b.c' } })
      .expect(404);
  });
});

describe('the Better Auth surface', () => {
  let app: INestApplication;
  let cookie: string;
  const post = (path: string, body: object = {}, origin: string | null = TEST_ORIGIN) => {
    const pending = request(app.getHttpServer())
      .post('/api/auth' + path)
      .set('Cookie', cookie);
    return (origin === null ? pending : pending.set('Origin', origin)).send(body);
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    cookie = cookieOf(await googleSignIn(app, JAN));
  });
  afterAll(() => app.close());
  it('answers only the allowed routes, whatever an upgrade adds', async () => {
    const open = new Set([
      'POST /sign-in/social',
      'GET /callback/:id',
      'POST /callback/:id',
      'GET /get-session',
      'POST /sign-out',
      'GET /error',
      'POST /dev/sign-in',
    ]);
    const api = app.get<Auth>(AUTH).api as Record<
      string,
      { path?: string; options?: { method?: string | string[] } }
    >;
    const endpoints = Object.values(api).filter((endpoint) => endpoint.path);
    expect(endpoints.length).toBeGreaterThan(20);
    for (const { path, options } of endpoints) {
      for (const method of [options?.method ?? 'GET'].flat()) {
        if (method === '*' || open.has(`${method} ${path}`)) continue;
        const url = '/api/auth' + String(path).replace(/:\w+/g, 'x');
        const response = await request(app.getHttpServer())
          [method.toLowerCase() as 'get' | 'post'](url)
          .set('Cookie', cookie)
          .set('Origin', TEST_ORIGIN)
          .send(method === 'GET' ? undefined : {});
        expect(response.status, `${method} ${path}`).toBe(404);
      }
    }
  });
  it('gives a signed-in person no way to change their own record', async () => {
    const attempts = [
      ['/update-user', { name: 'Root' }],
      ['/change-email', { newEmail: 'jan@example.net' }],
      ['/delete-user', {}],
      ['/link-social', { provider: 'google' }],
      ['/callback/github', {}],
    ] as const;
    for (const [path, body] of attempts) {
      const response = await post(path, body);
      expect(response.status, path).toBe(404);
      expect(response.headers['content-type']).toContain('application/json');
    }
    expect(await rows(sql`select name, email from "user"`)).toEqual([
      { name: 'Jan S.', email: 'jan@example.com' },
    ]);
  });
  it('checks the origin even under test', async () => {
    await post('/sign-out', {}, null).expect(403);
    await post('/sign-out', {}, 'https://example.net').expect(403);
    await post('/sign-in/social', {
      provider: 'google',
      callbackURL: 'https://example.net/',
    }).expect(403);
    const session = await request(app.getHttpServer())
      .get('/api/auth/get-session')
      .set('Cookie', cookie)
      .expect(200);
    expect(session.body.user.email).toBe('jan@example.com');
  });
  it('signs out and logs it', async () => {
    const session = await one(
      sql<{ id: string; user_id: string }>`select id, user_id from session`,
    );
    await post('/sign-out').expect(200);
    expect(await rows(sql`select 1 from session`)).toEqual([]);
    expect(await auditRows('sign_out')).toMatchObject([
      {
        outcome: 'success',
        actor_id: session.user_id,
        credential_kind: 'session',
        credential_id: session.id,
      },
    ]);
  });
});

describe('settings that change how Better Auth behaves', () => {
  beforeEach(freshDatabase);
  it('takes the client address from a trusted proxy only', async () => {
    const app = await startApp({ TRUSTED_PROXIES: 'loopback' });
    await googleSignIn(app, JAN, { 'X-Forwarded-For': '198.51.100.7' });
    expect((await auditRows('sign_in'))[0]?.ip).toBe('198.51.100.7');
    await app.close();
  });
  it('limits sign-in attempts per address outside tests', async () => {
    // The application stays under NODE_ENV=test. Only its Better Auth instance is built as outside tests.
    const config = loadConfig(testEnv());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
      .overrideProvider(AUTH)
      .useFactory({
        factory: (db: Kysely<DB>, audit: AuditLogService) =>
          createAuth({
            db,
            config: { ...config, nodeEnv: 'development' },
            audit,
            beforeSession: async () => {},
          }),
        inject: [KYSELY, AuditLogService],
      })
      .compile();
    const app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, config);
    await app.listen(0);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/sign-in/social')
        .set('Origin', TEST_ORIGIN)
        .send({ provider: 'google', callbackURL: '/' });
      statuses.push(response.status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    await app.close();
  });
  it('marks the cookie Secure when the base URL is https', async () => {
    const app = await startApp({ WILCO_BASE_URL: 'https://wilco.example.com' });
    const response = await googleSignIn(app, JAN);
    expect(String(response.headers['set-cookie'])).toMatch(
      /__Secure-better-auth\.session_token=[^;]+;.*Secure/,
    );
    await app.close();
  });
});
