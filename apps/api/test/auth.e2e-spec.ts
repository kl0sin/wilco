import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql, type Kysely } from 'kysely';
import request from 'supertest';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { AuditLogService } from '../src/audit/audit-log.service.js';
import { AUTH, createAuth, type Auth } from '../src/auth/auth.js';
import { loadConfig } from '../src/config/config.js';
import { createDb } from '../src/db/create-db.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { InvitationsService } from '../src/people/invitations.service.js';
import { MembershipService } from '../src/people/membership.service.js';
import { cookieOf, googleSignIn, signInAs } from './support/auth.js';
import {
  TEST_MIGRATION_URL,
  auditRows,
  freshDatabase,
  one,
  rows,
  untilWaiting,
} from './support/db.js';
import { TEST_ORIGIN, startApp, testEnv } from './support/env.js';
import { rawPost } from './support/http.js';

const JAN = { sub: 'g-jan', email: 'jan@example.com', name: 'Jan S.', hd: 'example.com' };
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };

// The session cookie's own Set-Cookie entry, split into its name=value and its attributes.
function sessionCookie(response: request.Response): { name: string; attributes: string[] } {
  const entries = ([] as string[]).concat(response.headers['set-cookie'] ?? []);
  const entry = entries.find((cookie) =>
    /^(__Secure-)?better-auth\.session_token=[^;]+;/.test(cookie),
  );
  if (entry === undefined) throw new Error('no session cookie');
  const [pair = '', ...attributes] = entry.split('; ');
  return { name: pair.slice(0, pair.indexOf('=')), attributes };
}

const janAccount = sql<{
  updated_at: Date;
}>`select a.updated_at from account a join "user" u on u.id = a.user_id where u.email = 'jan@example.com'`;

describe('Google sign-in', () => {
  let app: INestApplication;
  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app?.close());
  it('lets in an account from an allowed hosted domain', async () => {
    const response = await googleSignIn(app, JAN, {
      'X-Forwarded-For': '198.51.100.7',
      'x-wilco-client-ip': '198.51.100.8',
    });
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/');
    const cookie = sessionCookie(response);
    expect(cookie.name).toBe('better-auth.session_token');
    expect(cookie.attributes).toEqual(expect.arrayContaining(['HttpOnly', 'SameSite=Lax']));
    expect(cookie.attributes).not.toContain('Secure');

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
    // A returning sign-in updates the account row.
    expect((await googleSignIn(app, JAN)).headers.location).toBe('/');
    expect(await one(tokens)).toEqual({ access_token: null, refresh_token: null, id_token: null });
  });
  it('never gives a person to another Google account with the same address, and logs it without the address', async () => {
    // A recycled address: Google names a new account (another `sub`) with Jan's address.
    const accounts = sql`select id, user_id, account_id, updated_at from account order by id`;
    const before = await rows(accounts);
    const sessions = (await rows(sql`select 1 from session`)).length;
    const response = await googleSignIn(app, { ...JAN, sub: 'g-jan-recycled' });
    expect(response.headers.location).toMatch(/^\/sign-in\?error=account_not_linked/);
    expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
    expect(await rows(accounts)).toEqual(before);
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions);
    const entry = (await auditRows('sign_in_rejected')).at(-1);
    expect(entry).toMatchObject({
      outcome: 'denied',
      actor_kind: 'user',
      actor_id: null,
      details: { reason: 'account_not_linked', method: 'google' },
    });
    expect(JSON.stringify(entry)).not.toContain(JAN.email);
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
      expect(response.headers.location).toMatch(/^\/sign-in\?error=not_invited/);
      expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
      expect(await rows(sql`select 1 from "user" where email = ${claims.email}`)).toEqual([]);
      const entry = (await auditRows('sign_in_rejected')).at(-1);
      expect(entry).toMatchObject({
        outcome: 'denied',
        actor_kind: 'user',
        actor_id: null,
        details: { reason: 'not_invited', method: 'google', hostedDomain },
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
  it('sends a failed callback and the error page to the sign-in page', async () => {
    const server = app.getHttpServer();
    const callback = await request(server)
      .get('/api/auth/callback/google?code=abc&state=forged')
      .expect(302);
    expect(callback.headers.location).toMatch(/^\/sign-in\?error=[a-z_]+$/);
    for (const [query, location] of [
      ['?error=state_mismatch', '/sign-in?error=state_mismatch'],
      ['', '/sign-in?error=UNKNOWN'],
    ]) {
      const error = await request(server).get(`/api/auth/error${query}`).expect(302);
      expect(error.headers.location).toBe(location);
    }
  });
  it('refuses an id token sent straight to the API', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', idToken: { token: 'a.b.c' } })
      .expect(404);
  });
});

// Sign in by invitation (sign-in invitations design, "Who gets in"): any Google account whose verified address is invited, beside the domain rule.
describe('Google sign-in by invitation', () => {
  let app: INestApplication;
  let anna: { cookie: string; userId: string };
  const MAJA = { sub: 'g-maja', email: 'majaw@gmail.com', name: 'Maja W.' };
  const invite = (email: string, role: string) =>
    request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set({ Cookie: anna.cookie, Origin: TEST_ORIGIN })
      .send({ email, role })
      .expect(201);
  const userOf = (email: string) =>
    rows(sql<{ id: string }>`select id from "user" where email = ${email}`);
  const roleOf = (email: string) =>
    rows(
      sql<{
        role: string;
      }>`select b.role from role_binding b join "user" u on u.id = b.principal_id where u.email = ${email} and b.scope_type = 'organisation'`,
    );
  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
  });
  afterAll(() => app?.close());

  it('turns away a Gmail account that is not invited, and leaves no row behind', async () => {
    const response = await googleSignIn(app, MAJA);
    expect(response.headers.location).toMatch(/^\/sign-in\?error=not_invited/);
    expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
    expect(await userOf(MAJA.email)).toEqual([]);
    const entry = (await auditRows('sign_in_rejected')).at(-1);
    expect(entry).toMatchObject({
      outcome: 'denied',
      actor_id: null,
      target_id: null,
      details: { reason: 'not_invited', method: 'google', hostedDomain: null },
    });
    expect(JSON.stringify(entry)).not.toContain('@');
  });
  it('lets the same account in once invited, in another spelling, with the invited role', async () => {
    await invite('Maja.W@Gmail.com', 'Admin');
    const response = await googleSignIn(app, MAJA);
    expect(response.headers.location).toBe('/');
    expect(await roleOf(MAJA.email)).toEqual([{ role: 'Admin' }]);
    const [maja] = await userOf(MAJA.email);
    expect(
      await rows(sql`select accepted_by from invitation where email = 'Maja.W@Gmail.com'`),
    ).toEqual([{ accepted_by: maja?.id }]);
    const list = await request(app.getHttpServer())
      .get('/api/v1/invitations')
      .set('Cookie', anna.cookie)
      .expect(200);
    expect(list.body.invitations).toEqual([]);
  });
  it('turns away an invited address that Google has not verified', async () => {
    await invite('ewa.n@gmail.com', 'Member');
    const response = await googleSignIn(app, {
      sub: 'g-ewa',
      email: 'ewan@gmail.com',
      name: 'Ewa N.',
      email_verified: false,
    });
    expect(response.headers.location).toMatch(/^\/sign-in\?error=not_invited/);
    expect(await userOf('ewan@gmail.com')).toEqual([]);
    expect(
      await rows(
        sql`select 1 from invitation where email = 'ewa.n@gmail.com' and accepted_at is null`,
      ),
    ).toHaveLength(1);
  });
  it('gives the invited person to no other Google account with the address', async () => {
    const response = await googleSignIn(app, { ...MAJA, sub: 'g-maja-other' });
    expect(response.headers.location).toMatch(/^\/sign-in\?error=account_not_linked/);
  });
  it('keeps letting a person who joined by invitation in with no domains set, until disabled', async () => {
    const without = await startApp({ ALLOWED_EMAIL_DOMAINS: '' });
    try {
      expect((await googleSignIn(without, MAJA)).headers.location).toBe('/');
      // A domain person with no invitation is out once the domains are gone.
      await googleSignIn(app, JAN);
      expect((await googleSignIn(without, JAN)).headers.location).toMatch(
        /^\/sign-in\?error=not_invited/,
      );
      const [maja] = await userOf(MAJA.email);
      await rows(sql`update "user" set disabled_at = now() where id = ${maja?.id}`);
      expect((await googleSignIn(without, MAJA)).headers.location).toMatch(
        /^\/sign-in\?error=user_disabled/,
      );
      expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
        target_id: maja?.id,
        details: { reason: 'user_disabled', method: 'google' },
      });
    } finally {
      await without.close();
    }
  });
  it('makes a domain person a Member as today, and an invited one the invited role', async () => {
    const piotr = { sub: 'g-piotr', email: 'piotr@example.org', name: 'Piotr', hd: 'example.org' };
    expect((await googleSignIn(app, piotr)).headers.location).toBe('/');
    expect(await roleOf(piotr.email)).toEqual([{ role: 'Member' }]);
    await invite('Tom@example.com', 'Admin');
    const tom = { sub: 'g-tom', email: 'tom@example.com', name: 'Tom R.', hd: 'example.com' };
    expect((await googleSignIn(app, tom)).headers.location).toBe('/');
    expect(await roleOf(tom.email)).toEqual([{ role: 'Admin' }]);
    expect(
      await rows(
        sql`select 1 from invitation where email = 'Tom@example.com' and accepted_at is not null`,
      ),
    ).toHaveLength(1);
  });
  it('binds a stored domain person whose first session never came, at their next sign-in', async () => {
    const olek = { sub: 'g-olek', email: 'olek@example.com', name: 'Olek B.', hd: 'example.com' };
    expect((await googleSignIn(app, olek)).headers.location).toBe('/');
    await rows(
      sql`delete from role_binding where principal_id = (select id from "user" where email = ${olek.email})`,
    );
    expect((await googleSignIn(app, olek)).headers.location).toBe('/');
    expect(await roleOf(olek.email)).toEqual([{ role: 'Member' }]);
  });
  it('gives a stored person with no binding a first one only when admitted now', async () => {
    const [jan] = await rows(
      sql<{
        id: string;
        email: string;
      }>`insert into "user" (name, email, email_verified) values ('Jan S.', 'jan.s@gmail.com', true) returning id, email`,
    );
    if (jan === undefined) throw new Error('no Jan');
    const membership = app.get(MembershipService);
    const origin = {
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: crypto.randomUUID(),
      clientName: null,
    } as const;
    await expect(membership.ensure(jan, origin, false)).rejects.toMatchObject({
      body: { code: 'not_invited' },
    });
    expect(await roleOf(jan.email)).toEqual([]);
    await invite('JanS@gmail.com', 'Admin');
    expect(await membership.ensure(jan, origin, false)).toBe('Admin');
    expect(await roleOf(jan.email)).toEqual([{ role: 'Admin' }]);
    expect(
      await rows(sql`select accepted_by from invitation where email = 'JanS@gmail.com'`),
    ).toEqual([{ accepted_by: jan.id }]);
    // `ensure` checks the stored address is verified too, behind the gate in `admit`.
    const [tom] = await rows(
      sql<{
        id: string;
        email: string;
      }>`insert into "user" (name, email, email_verified) values ('Tom R.', 'tom.r@gmail.com', false) returning id, email`,
    );
    if (tom === undefined) throw new Error('no Tom');
    await invite('tomr@gmail.com', 'Member');
    await expect(membership.ensure(tom, origin, false)).rejects.toMatchObject({
      body: { code: 'not_invited' },
    });
    expect(await roleOf(tom.email)).toEqual([]);
    expect(
      await rows(
        sql`select 1 from invitation where email = 'tomr@gmail.com' and accepted_at is null`,
      ),
    ).toHaveLength(1);
  });
  it('gives no session when the invitation is cancelled between the check and the session, and lets a new one in', async () => {
    const EWA = { sub: 'g-ewa2', email: 'ewan@gmail.com', name: 'Ewa N.' };
    // The unverified case above left Ewa's Member invitation open.
    await rows(sql`delete from invitation where email = 'ewa.n@gmail.com'`);
    await invite('ewa.n@gmail.com', 'Admin');
    const sessions = (await rows(sql`select 1 from session`)).length;
    const db = createDb<DB>(TEST_MIGRATION_URL);
    let response: request.Response | undefined;
    try {
      // The organisation lock is held, so the sign-in passes validateUserInfo and then waits in `ensure`; the invitation goes meanwhile.
      await db
        .transaction()
        .execute(async (trx) => {
          await trx.selectFrom('organisation').select('id').forNoKeyUpdate().execute();
          const pending = googleSignIn(app, EWA).then((answer) => {
            response = answer;
          });
          await untilWaiting(1);
          await trx.deleteFrom('invitation').where('email', '=', 'ewa.n@gmail.com').execute();
          return { pending };
        })
        .then(({ pending }) => pending);
    } finally {
      await db.destroy();
    }
    expect(response?.headers.location).toMatch(/^\/sign-in\?error=not_invited/);
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions);
    const [ewa] = await userOf(EWA.email);
    expect(ewa).toBeDefined();
    expect(await roleOf(EWA.email)).toEqual([]);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      target_id: ewa?.id,
      details: { reason: 'not_invited', method: 'google' },
    });
    // Stored but never bound: a new invitation lets the same Google account in.
    await invite('ewa.n@gmail.com', 'Admin');
    expect((await googleSignIn(app, EWA)).headers.location).toBe('/');
    expect(await roleOf(EWA.email)).toEqual([{ role: 'Admin' }]);
    expect(
      await rows(
        sql`select accepted_by from invitation where email = 'ewa.n@gmail.com' and accepted_at is not null`,
      ),
    ).toEqual([{ accepted_by: ewa?.id }]);
  });
});

describe('the named owner with no domains set', () => {
  beforeEach(freshDatabase);
  it('becomes Owner on a Gmail address', async () => {
    const app = await startApp({ ALLOWED_EMAIL_DOMAINS: '', OWNER_EMAIL: 'Anna.K@gmail.com' });
    try {
      const anna = { sub: 'g-anna', email: 'annak@gmail.com', name: 'Anna K.' };
      expect((await googleSignIn(app, anna)).headers.location).toBe('/');
      expect(
        await rows(
          sql`select b.role from role_binding b join "user" u on u.id = b.principal_id where u.email = 'annak@gmail.com'`,
        ),
      ).toEqual([{ role: 'Owner' }]);
      // Not unverified, and nobody else.
      const other = { sub: 'g-maja', email: 'majaw@gmail.com', name: 'Maja W.' };
      expect((await googleSignIn(app, other)).headers.location).toMatch(/error=not_invited/);
    } finally {
      await app.close();
    }
  });
  it('is refused unverified', async () => {
    const app = await startApp({ ALLOWED_EMAIL_DOMAINS: '', OWNER_EMAIL: 'annak@gmail.com' });
    try {
      const anna = {
        sub: 'g-anna',
        email: 'annak@gmail.com',
        name: 'Anna K.',
        email_verified: false,
      };
      expect((await googleSignIn(app, anna)).headers.location).toMatch(/error=not_invited/);
      // `ensure` refuses a stored, unverified named owner too, behind the gate in `admit`.
      const [stored] = await rows(
        sql<{
          id: string;
          email: string;
        }>`insert into "user" (name, email, email_verified) values ('Anna K.', 'annak@gmail.com', false) returning id, email`,
      );
      if (stored === undefined) throw new Error('no Anna');
      const origin = {
        via: 'web',
        ip: null,
        userAgent: null,
        requestId: crypto.randomUUID(),
        clientName: null,
      } as const;
      await expect(app.get(MembershipService).ensure(stored, origin, false)).rejects.toMatchObject({
        body: { code: 'not_invited' },
      });
      expect(await rows(sql`select 1 from role_binding where principal_id = ${stored.id}`)).toEqual(
        [],
      );
    } finally {
      await app.close();
    }
  });
  it('gets in by the domain only when domains are set', async () => {
    const app = await startApp();
    try {
      const anna = { sub: 'g-anna', email: 'anna@example.com', name: 'Anna K.' };
      expect((await googleSignIn(app, anna)).headers.location).toMatch(/error=not_invited/);
      expect((await googleSignIn(app, { ...anna, hd: 'example.com' })).headers.location).toBe('/');
    } finally {
      await app.close();
    }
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
  afterAll(() => app?.close());
  it('answers only the allowed routes, whatever an upgrade adds', async () => {
    const open = new Set([
      'POST /sign-in/social',
      'GET /callback/:id',
      'POST /callback/:id',
      'POST /sign-out',
      'GET /error',
      'POST /dev/sign-in',
      'POST /sign-in/magic-link',
    ]);
    const api = app.get<Auth>(AUTH).api as Record<
      string,
      { path?: string; options?: { method?: string | string[] } }
    >;
    const endpoints = Object.values(api).filter((endpoint) => endpoint.path);
    expect(endpoints.length).toBeGreaterThan(20);
    for (const { path, options } of endpoints) {
      const declared = [options?.method ?? 'GET'].flat();
      // A route declared for every method is probed with the two a browser can send without a preflight.
      for (const method of declared.includes('*') ? ['GET', 'POST'] : declared) {
        if (open.has(`${method} ${path}`)) continue;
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
    for (const urls of [
      { callbackURL: 'https://example.net/' },
      { callbackURL: '//example.net' },
      { callbackURL: '/', errorCallbackURL: 'https://example.net/' },
    ]) {
      await post('/sign-in/social', { provider: 'google', ...urls }).expect(403);
    }
    const me = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.user.email).toBe('jan@example.com');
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

describe('the size of a body sent to the Better Auth routes', () => {
  let app: INestApplication;
  let cookie: string;
  const PAYLOAD_TOO_LARGE = {
    statusCode: 413,
    code: 'payload_too_large',
    message: 'Payload too large',
  };

  const padding = (kb: number): string => JSON.stringify({ pad: 'x'.repeat(kb * 1024) });
  const post = (path: string, body: string, options: { chunked?: boolean; end?: boolean } = {}) =>
    rawPost(app, path, body, {
      ...options,
      headers: { 'Content-Type': 'application/json', Origin: TEST_ORIGIN, Cookie: cookie },
    });

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    cookie = cookieOf(await googleSignIn(app, JAN));
  });
  afterAll(() => app?.close());
  it('refuses a body larger than 16 kB before Better Auth reads it', async () => {
    const sessions = await rows(sql`select * from session`);
    const response = await post('/api/auth/sign-out', padding(1024));
    expect([response.status, JSON.parse(response.body)]).toEqual([413, PAYLOAD_TOO_LARGE]);
    expect(response.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'same-origin',
    });
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(await rows(sql`select * from session`)).toEqual(sessions);
    expect(await auditRows('sign_out')).toEqual([]);
  });
  it('refuses a chunked body once it passes 16 kB', async () => {
    const sessions = await rows(sql`select * from session`);
    const response = await post('/api/auth/sign-out', padding(20), { chunked: true, end: false });
    expect([response.status, JSON.parse(response.body)]).toEqual([413, PAYLOAD_TOO_LARGE]);
    expect(await rows(sql`select * from session`)).toEqual(sessions);
    expect(await auditRows('sign_out')).toEqual([]);
  });
  it('hands a small chunked body on to Better Auth whole', async () => {
    const response = await post(
      '/api/auth/dev/sign-in',
      JSON.stringify({ email: 'tom@example.com', name: 'Tom R.', note: 'é'.repeat(3000) }),
      { chunked: true },
    );
    expect(response.status).toBe(200);
    expect(String(response.headers['set-cookie'])).toContain('session_token=');
    expect(await rows(sql`select name from "user" where email = 'tom@example.com'`)).toEqual([
      { name: 'Tom R.' },
    ]);
  });
  it('lets an ordinary sign-in through', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: 'piotr@example.com', name: 'Piotr' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' })
      .expect(200);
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
  // The application stays under NODE_ENV=test. Only its Better Auth instance is built as outside tests.
  const startLimitedApp = async (env: NodeJS.ProcessEnv = {}): Promise<INestApplication> => {
    const config = loadConfig(testEnv(env));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
      .overrideProvider(AUTH)
      .useFactory({
        factory: (db: Kysely<DB>, audit: AuditLogService, invitations: InvitationsService) =>
          createAuth({
            db,
            config: { ...config, nodeEnv: 'development' },
            audit,
            invitations,
            mailQueued: () => {},
            beforeSession: async () => {},
          }),
        inject: [KYSELY, AuditLogService, InvitationsService],
      })
      .compile();
    const app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, config);
    // Loopback only, as startApp: on all addresses the spare port can be one another process holds on 127.0.0.1, and the requests would land there.
    await app.listen(0, '127.0.0.1');
    return app;
  };
  it('limits sign-in starts per address outside tests', async () => {
    const app = await startLimitedApp();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 21; attempt++) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/sign-in/social')
        .set('Origin', TEST_ORIGIN)
        .send({ provider: 'google', callbackURL: '/' });
      statuses.push(response.status);
    }
    // Better Auth's own rule allows 3 per 10 s, too few for an office behind one address: the start allows 20.
    expect(statuses).toEqual([...Array.from({ length: 20 }, () => 200), 429]);
    await app.close();
  });
  it.each([
    // Better Auth keeps one count for the process, so each case asks from an address of its own.
    ['five a minute for customers alone', {}, 5, '198.51.100.5'],
    [
      'as many as the Google start with EMAIL_SIGN_IN',
      { EMAIL_SIGN_IN: 'true' },
      20,
      '198.51.100.6',
    ],
  ])('limits requests for a link per client address: %s', async (_, env, max, ip) => {
    const app = await startLimitedApp({ ...env, TRUSTED_PROXIES: 'loopback' });
    const statuses: number[] = [];
    for (let attempt = 0; attempt <= max; attempt++) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/sign-in/magic-link')
        .set({ Origin: TEST_ORIGIN, 'X-Forwarded-For': ip })
        .send({ email: `p${attempt}@elsewhere.example` });
      statuses.push(response.status);
    }
    expect(statuses).toEqual([...Array.from({ length: max }, () => 200), 429]);
    await app.close();
  });
  it('lets a flows run sign in through the development sign-in far past the general 100 in a row', async () => {
    const app = await startLimitedApp();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 150; attempt++) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/dev/sign-in')
        .send({ email: `p${attempt % 7}@example.com`, name: 'Person' });
      statuses.push(response.status);
    }
    // Under the general limit the 101st in a row was refused for 10 s, which stopped the demo seed and page sign-ins in the flows.
    expect(statuses).toEqual(Array.from({ length: 150 }, () => 200));
    await app.close();
  });
  it('marks the cookie Secure when the base URL is https', async () => {
    // A real host: Google only, as loadConfig requires.
    const app = await startApp({
      WILCO_BASE_URL: 'https://wilco.example.com',
      DEV_SIGN_IN: 'false',
    });
    const response = await googleSignIn(app, JAN);
    const cookie = sessionCookie(response);
    expect(cookie.name).toBe('__Secure-better-auth.session_token');
    expect(cookie.attributes).toEqual(
      expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=Lax']),
    );
    await app.close();
  });
  it('turns away a returning person whose domain is no longer allowed, and leaves their account alone', async () => {
    const piotr = { sub: 'g-piotr', email: 'piotr@example.org', name: 'Piotr', hd: 'example.org' };
    const account = sql`select * from account`;
    const first = await startApp();
    expect((await googleSignIn(first, piotr)).headers.location).toBe('/');
    await first.close();
    const before = await rows(account);

    const app = await startApp({ ALLOWED_EMAIL_DOMAINS: 'example.com' });
    const response = await googleSignIn(app, piotr);
    expect(response.headers.location).toMatch(/^\/sign-in\?error=not_invited/);
    expect(await rows(account)).toEqual(before);
    expect(await rows(sql`select 1 from session`)).toHaveLength(1);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      details: { reason: 'not_invited', method: 'google', hostedDomain: 'example.org' },
    });
    await app.close();
  });
  it('closes the Google routes when Google is not configured', async () => {
    const app = await startApp({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
    const server = app.getHttpServer();
    await request(server)
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', callbackURL: '/' })
      .expect(404, NOT_FOUND);
    await request(server).get('/api/auth/callback/google?code=abc&state=x').expect(404, NOT_FOUND);
    await request(server)
      .post('/api/auth/callback/google')
      .set('Origin', TEST_ORIGIN)
      .send({})
      .expect(404, NOT_FOUND);
    await app.close();
  });
  it('passes Better Auth messages to Nest with the level and the text only', async () => {
    const app = await startApp();
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    try {
      // Better Auth calls it with extra arguments, which the inferred type of our two-argument function hides.
      const log = app.get<Auth>(AUTH).options.logger?.log as (...args: unknown[]) => void;
      log('error', 'insert failed', { detail: 'Key (email)=(jan@example.com) already exists.' });
      expect(error.mock.calls).toEqual([['insert failed']]);
    } finally {
      error.mockRestore();
      await app.close();
    }
  });
});
