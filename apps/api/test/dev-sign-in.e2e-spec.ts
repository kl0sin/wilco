import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { AuditLogService } from '../src/audit/audit-log.service.js';
import { AUTH, type Auth } from '../src/auth/auth.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { MembershipService } from '../src/people/membership.service.js';
import { cookieOf, googleSignIn } from './support/auth.js';
import {
  TEST_MIGRATION_URL,
  auditRows,
  freshDatabase,
  one,
  rows,
  untilWaiting,
} from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };
const ORIGIN = {
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: crypto.randomUUID(),
  clientName: null,
} as const;

// The session cookie's Set-Cookie entry without its value.
const sessionCookieShape = (response: request.Response) =>
  ([] as string[])
    .concat(response.headers['set-cookie'] ?? [])
    .find((cookie) => cookie.includes('session_token='))
    ?.replace(/=[^;]+;/, '=<value>;');

describe('development sign-in', () => {
  let app: INestApplication;
  const signIn = (email: string, name: string) =>
    request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email, name });
  const roleOf = (email: string) =>
    rows(
      sql<{
        role: string;
      }>`select b.role from role_binding b join "user" u on u.id = b.principal_id where u.email = ${email} and b.scope_type = 'organisation'`,
    );

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app?.close());
  it('makes the named person Owner at first sign-in, whatever the letter case', async () => {
    const response = await signIn('Anna@Example.com', 'Anna K.').expect(200);
    expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
    const me = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', cookieOf(response))
      .expect(200);
    expect(me.body).toMatchObject({
      user: { id: response.body.userId, email: 'anna@example.com', name: 'Anna K.' },
      organisationRole: 'Owner',
    });
    expect(await rows(sql`select kind from "user" where email = 'anna@example.com'`)).toEqual([
      { kind: 'internal' },
    ]);
    expect(await auditRows('user_role_changed')).toMatchObject([
      {
        actor_kind: 'system',
        actor_id: null,
        target_type: 'user',
        target_id: response.body.userId,
        outcome: 'success',
        details: { from: null, to: 'Owner' },
      },
    ]);
    expect(await auditRows('sign_in')).toMatchObject([
      { actor_id: response.body.userId, details: { method: 'dev' } },
    ]);
  });
  it('makes anyone else from an allowed domain a Member, once', async () => {
    await signIn('piotr@example.org', 'Piotr').expect(200);
    await signIn('piotr@example.org', 'Somebody Else').expect(200);
    expect(await roleOf('piotr@example.org')).toEqual([{ role: 'Member' }]);
    expect(await auditRows('user_role_changed')).toHaveLength(2);
    expect(await rows(sql`select name from "user" order by name`)).toEqual([
      { name: 'Anna K.' },
      { name: 'Piotr' },
    ]);
  });
  describe('the named person after a demotion', () => {
    const setRole = (email: string, role: string) =>
      rows(
        sql`update role_binding set role = ${role} where principal_id = (select id from "user" where email = ${email})`,
      );
    afterEach(async () => {
      await setRole('anna@example.com', 'Owner');
      await setRole('piotr@example.org', 'Member');
      await rows(sql`update "user" set disabled_at = null where email = 'piotr@example.org'`);
    });
    it('stays demoted while another active Owner exists', async () => {
      await setRole('piotr@example.org', 'Owner');
      await setRole('anna@example.com', 'Member');
      const entries = await auditRows('user_role_changed');
      await signIn('anna@example.com', 'Anna K.').expect(200);
      expect(await roleOf('anna@example.com')).toEqual([{ role: 'Member' }]);
      expect(await auditRows('user_role_changed')).toEqual(entries);
    });
    it('is raised back to Owner when the organisation has no active Owner', async () => {
      await setRole('piotr@example.org', 'Owner');
      await rows(sql`update "user" set disabled_at = now() where email = 'piotr@example.org'`);
      await setRole('anna@example.com', 'Member');
      const entries = await auditRows('user_role_changed');
      await signIn('anna@example.com', 'Anna K.').expect(200);
      expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
      const added = (await auditRows('user_role_changed')).slice(entries.length);
      expect(added).toMatchObject([
        { actor_kind: 'system', actor_id: null, details: { from: 'Member', to: 'Owner' } },
      ]);
    });
  });
  it.each(['tom@example.net', 'tom@example.com.example.net', 'tom@notexample.com'])(
    'turns away %s and logs the domain only',
    async (email) => {
      const response = await signIn(email, 'Tom R.').expect(403);
      expect(response.body.code).toBe('not_invited');
      expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
      expect(await rows(sql`select 1 from "user" where email = ${email}`)).toEqual([]);
      const entry = (await auditRows('sign_in_rejected')).at(-1);
      expect(entry).toMatchObject({
        outcome: 'denied',
        actor_id: null,
        details: { reason: 'not_invited', method: 'dev', hostedDomain: email.split('@')[1] },
      });
      expect(JSON.stringify(entry)).not.toContain('tom@');
    },
  );
  it('turns away a person whose domain is no longer allowed', async () => {
    const narrower = await startApp({ ALLOWED_EMAIL_DOMAINS: 'example.com' });
    const snapshot = () =>
      rows(
        sql`select (select json_agg(u) from "user" u) as users, (select json_agg(a) from account a) as accounts, (select count(*) from session) as sessions`,
      );
    try {
      const before = await snapshot();
      const response = await request(narrower.getHttpServer())
        .post('/api/auth/dev/sign-in')
        .send({ email: 'piotr@example.org', name: 'Piotr' })
        .expect(403);
      expect(response.body.code).toBe('not_invited');
      expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
      expect(await snapshot()).toEqual(before);
    } finally {
      await narrower.close();
    }
  });
  it('refuses an address outside the domains without an invitation, and admits it with one', async () => {
    const owner = await signIn('anna@example.com', 'Anna K.').expect(200);
    expect((await signIn('ewa@example.net', 'Ewa N.').expect(403)).body.code).toBe('not_invited');
    await request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set({ Cookie: cookieOf(owner), Origin: TEST_ORIGIN })
      .send({ email: 'Ewa@Example.net', role: 'Admin' })
      .expect(201);
    await signIn('ewa@example.net', 'Ewa N.').expect(200);
    expect(await roleOf('ewa@example.net')).toEqual([{ role: 'Admin' }]);
    expect(await rows(sql`select 1 from invitation where accepted_at is null`)).toEqual([]);
  });
  it('gives no session when the invitation is cancelled between the check and the session, and lets a new one in', async () => {
    const owner = await signIn('anna@example.com', 'Anna K.').expect(200);
    const invite = () =>
      request(app.getHttpServer())
        .post('/api/v1/invitations')
        .set({ Cookie: cookieOf(owner), Origin: TEST_ORIGIN })
        .send({ email: 'olek@example.net', role: 'Admin' })
        .expect(201);
    await invite();
    const sessions = (await rows(sql`select 1 from session`)).length;
    const db = createDb<DB>(TEST_MIGRATION_URL);
    let response: request.Response | undefined;
    try {
      // The organisation lock is held, so the sign-in passes the rules and then waits in `ensure`; the invitation goes meanwhile.
      await db
        .transaction()
        .execute(async (trx) => {
          await trx.selectFrom('organisation').select('id').forNoKeyUpdate().execute();
          const pending = signIn('olek@example.net', 'Olek B.').then((answer) => {
            response = answer;
          });
          await untilWaiting(1);
          await trx.deleteFrom('invitation').execute();
          return { pending };
        })
        .then(({ pending }) => pending);
    } finally {
      await db.destroy();
    }
    expect(response?.status).toBe(403);
    expect(response?.body.code).toBe('not_invited');
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions);
    expect(await roleOf('olek@example.net')).toEqual([]);
    const [olek] = await rows(
      sql<{ id: string }>`select id from "user" where email = 'olek@example.net'`,
    );
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      target_id: olek?.id,
      details: { reason: 'not_invited', method: 'dev' },
    });
    // Stored but never bound: a new invitation lets them in.
    await invite();
    await signIn('olek@example.net', 'Olek B.').expect(200);
    expect(await roleOf('olek@example.net')).toEqual([{ role: 'Admin' }]);
  });
  it('turns away a disabled person', async () => {
    await rows(sql`update "user" set disabled_at = now() where email = 'piotr@example.org'`);
    const { id } = await one(
      sql<{ id: string }>`select id from "user" where email = 'piotr@example.org'`,
    );
    const sessions = await rows(sql`select 1 from session`);
    const signIns = await auditRows('sign_in');
    const response = await signIn('piotr@example.org', 'Piotr').expect(403);
    expect(response.body.code).toBe('user_disabled');
    expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
    expect(await rows(sql`select 1 from session`)).toHaveLength(sessions.length);
    expect(await auditRows('sign_in')).toHaveLength(signIns.length);
    const entry = (await auditRows('sign_in_rejected')).at(-1);
    expect(entry).toMatchObject({
      outcome: 'denied',
      actor_id: null,
      target_type: 'user',
      target_id: id,
      details: { reason: 'user_disabled', method: 'dev' },
    });
    expect(JSON.stringify(entry)).not.toMatch(/piotr|example\.org/i);
  });
  it('asks for an address and a name', async () => {
    await signIn('anna@example.com', '  ').expect(400);
    await request(app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ name: 'Anna K.' })
      .expect(400);
  });
  it('sets the same session cookie as the Google sign-in', async () => {
    const dev = await signIn('anna@example.com', 'Anna K.').expect(200);
    const google = await googleSignIn(app, {
      sub: 'g-jan',
      email: 'jan@example.com',
      name: 'Jan S.',
      hd: 'example.com',
    });
    expect(sessionCookieShape(dev)).toBeDefined();
    expect(sessionCookieShape(dev)).toBe(sessionCookieShape(google));
  });
  it('writes no address or name into the audit log', async () => {
    const log = JSON.stringify(await auditRows());
    expect(log).not.toContain('@');
    expect(log).not.toMatch(/anna|piotr|jan s|tom r|somebody/i);
  });
});

describe('membership under concurrency', () => {
  let app: INestApplication;
  const addPeople = () =>
    rows(
      sql<{
        id: string;
        email: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com'), ('Piotr', 'piotr@example.org') returning id, email`,
    );

  beforeEach(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterEach(() => app.close());
  it('gives each person one binding and the owner one Owner, however the first sign-ins overlap', async () => {
    const people = await addPeople();
    const membership = app.get(MembershipService);
    const roles = await Promise.all(
      [...people, ...people, ...people].map((person) => membership.ensure(person, ORIGIN, true)),
    );
    expect(roles.sort()).toEqual(['Member', 'Member', 'Member', 'Owner', 'Owner', 'Owner']);
    expect(
      await rows(
        sql`select u.email, b.role from role_binding b join "user" u on u.id = b.principal_id order by u.email`,
      ),
    ).toEqual([
      { email: 'anna@example.com', role: 'Owner' },
      { email: 'piotr@example.org', role: 'Member' },
    ]);
    expect(await auditRows('user_role_changed')).toHaveLength(2);
    // Raising the owner back races too: one change, logged once.
    await rows(sql`update role_binding set role = 'Member' where role = 'Owner'`);
    const anna = people.find((person) => person.email === 'anna@example.com');
    if (anna === undefined) throw new Error('no Anna');
    await Promise.all([anna, anna, anna].map((person) => membership.ensure(person, ORIGIN, true)));
    expect((await auditRows('user_role_changed')).slice(2)).toMatchObject([
      { target_id: anna.id, details: { from: 'Member', to: 'Owner' } },
    ]);
  });
  it.each(['Admin', 'Owner'])('never demotes a person who is %s', async (role) => {
    const piotr = (await addPeople()).find((person) => person.email === 'piotr@example.org');
    if (piotr === undefined) throw new Error('no Piotr');
    const membership = app.get(MembershipService);
    await membership.ensure(piotr, ORIGIN, true);
    await rows(sql`update role_binding set role = ${role} where principal_id = ${piotr.id}`);
    expect(await membership.ensure(piotr, ORIGIN, true)).toBe(role);
    expect(await rows(sql`select role from role_binding where principal_id = ${piotr.id}`)).toEqual(
      [{ role }],
    );
    expect(await auditRows('user_role_changed')).toHaveLength(1);
  });
  it('makes the named person a Member at first sign-in while another active Owner exists', async () => {
    const people = await addPeople();
    const anna = people.find((person) => person.email === 'anna@example.com');
    const piotr = people.find((person) => person.email === 'piotr@example.org');
    if (anna === undefined || piotr === undefined) throw new Error('no people');
    const membership = app.get(MembershipService);
    await membership.ensure(piotr, ORIGIN, true);
    await rows(sql`update role_binding set role = 'Owner' where principal_id = ${piotr.id}`);
    expect(await membership.ensure(anna, ORIGIN, true)).toBe('Member');
  });
  it('does not raise the named person while they are disabled', async () => {
    const anna = (await addPeople()).find((person) => person.email === 'anna@example.com');
    if (anna === undefined) throw new Error('no Anna');
    await rows(sql`update "user" set disabled_at = now() where id = ${anna.id}`);
    expect(await app.get(MembershipService).ensure(anna, ORIGIN, true)).toBe('Member');
    expect((await auditRows('user_role_changed')).map((entry) => entry.details)).toEqual([
      { from: null, to: 'Member' },
    ]);
  });
  it('lets two first sign-ins of the same new address both through', async () => {
    const signIn = (email: string) =>
      request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email, name: 'Jan S.' });
    // On a fresh app, the requests behind the first one wait for Better Auth to set itself up, then look the address up at the same moment.
    const [, ...responses] = await Promise.all([
      signIn('piotr@example.org'),
      signIn('jan@example.com'),
      signIn('jan@example.com'),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    for (const response of responses) expect(cookieOf(response)).toContain('session_token=');
    const users = await rows(
      sql<{ id: string }>`select id from "user" where email = 'jan@example.com'`,
    );
    expect(users).toHaveLength(1);
    const jan = users[0]?.id;
    expect(await rows(sql`select role from role_binding where principal_id = ${jan}`)).toEqual([
      { role: 'Member' },
    ]);
    expect(
      (await auditRows('user_role_changed')).filter((entry) => entry.target_id === jan),
    ).toHaveLength(1);
  });
  it('takes a lock that does not hold up an audit entry on another connection', async () => {
    const db = createDb<DB>(TEST_MIGRATION_URL);
    try {
      await db.transaction().execute(async (trx) => {
        // Taken exactly as ensure takes it.
        await trx.selectFrom('organisation').select('id').forNoKeyUpdate().execute();
        const entry = app.get(AuditLogService).record({
          action: 'sign_in_rejected',
          outcome: 'denied',
          actor: { kind: 'user', userId: null, credential: null },
          origin: ORIGIN,
          details: { reason: 'domain_not_allowed', method: 'dev', hostedDomain: 'example.net' },
        });
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('the audit entry waited for the lock')), 20_000),
        );
        await Promise.race([entry, timeout]);
      });
    } finally {
      await db.destroy();
    }
    expect(await auditRows('sign_in_rejected')).toHaveLength(1);
  });
});

describe('sign-in methods that are switched off', () => {
  it('have no routes', async () => {
    await freshDatabase();
    const noDev = await startApp({ DEV_SIGN_IN: 'false' });
    try {
      const response = await request(noDev.getHttpServer())
        .post('/api/auth/dev/sign-in')
        .send({ email: 'anna@example.com', name: 'Anna K.' })
        .expect(404);
      expect(response.body).toEqual(NOT_FOUND);
      const endpoints = Object.values(
        noDev.get<Auth>(AUTH).api as Record<string, { path?: string }>,
      );
      expect(endpoints.some((endpoint) => endpoint.path === '/dev/sign-in')).toBe(false);
      expect(await rows(sql`select 1 from "user"`)).toEqual([]);
    } finally {
      await noDev.close();
    }
    const noGoogle = await startApp({
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    try {
      await request(noGoogle.getHttpServer())
        .post('/api/auth/sign-in/social')
        .set('Origin', TEST_ORIGIN)
        .send({ provider: 'google', callbackURL: '/' })
        .expect(404);
    } finally {
      await noGoogle.close();
    }
  });
});
