import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { AUTH, type Auth } from '../src/auth/auth.js';
import { MembershipService } from '../src/people/membership.service.js';
import { cookieOf, googleSignIn } from './support/auth.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };
const ORIGIN = { via: 'web', ip: null, userAgent: null, requestId: crypto.randomUUID() } as const;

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
  afterAll(() => app.close());
  it('makes the named person Owner at first sign-in, whatever the letter case', async () => {
    const response = await signIn('Anna@Example.com', 'Anna K.').expect(200);
    expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
    const session = await request(app.getHttpServer())
      .get('/api/auth/get-session')
      .set('Cookie', cookieOf(response))
      .expect(200);
    expect(session.body.user).toMatchObject({
      id: response.body.userId,
      email: 'anna@example.com',
      name: 'Anna K.',
      kind: 'internal',
    });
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
  it('raises the named person back to Owner', async () => {
    await rows(
      sql`update role_binding set role = 'Member' where principal_id = (select id from "user" where email = 'anna@example.com')`,
    );
    await signIn('anna@example.com', 'Anna K.').expect(200);
    expect(await roleOf('anna@example.com')).toEqual([{ role: 'Owner' }]);
    expect((await auditRows('user_role_changed')).at(-1)?.details).toEqual({
      from: 'Member',
      to: 'Owner',
    });
  });
  it.each(['tom@example.net', 'tom@example.com.example.net', 'tom@notexample.com'])(
    'turns away %s and logs the domain only',
    async (email) => {
      const response = await signIn(email, 'Tom R.').expect(403);
      expect(response.body.code).toBe('domain_not_allowed');
      expect(String(response.headers['set-cookie'] ?? '')).not.toContain('session_token');
      expect(await rows(sql`select 1 from "user" where email = ${email}`)).toEqual([]);
      const entry = (await auditRows('sign_in_rejected')).at(-1);
      expect(entry).toMatchObject({
        outcome: 'denied',
        actor_id: null,
        details: { reason: 'domain_not_allowed', method: 'dev', hostedDomain: email.split('@')[1] },
      });
      expect(JSON.stringify(entry)).not.toContain('tom@');
    },
  );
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
  it('gives each person one binding and the owner one Owner, however the first sign-ins overlap', async () => {
    await freshDatabase();
    const app = await startApp();
    const people = await rows(
      sql<{
        id: string;
        email: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com'), ('Piotr', 'piotr@example.org') returning id, email`,
    );
    const membership = app.get(MembershipService);
    const roles = await Promise.all(
      [...people, ...people, ...people].map((person) => membership.ensure(person, ORIGIN)),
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
    await Promise.all([anna, anna, anna].map((person) => membership.ensure(person, ORIGIN)));
    expect((await auditRows('user_role_changed')).slice(2)).toMatchObject([
      { target_id: anna.id, details: { from: 'Member', to: 'Owner' } },
    ]);
    await app.close();
  });
});

describe('sign-in methods that are switched off', () => {
  it('have no routes', async () => {
    await freshDatabase();
    const noDev = await startApp({ DEV_SIGN_IN: 'false' });
    const response = await request(noDev.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: 'anna@example.com', name: 'Anna K.' })
      .expect(404);
    expect(response.body).toEqual(NOT_FOUND);
    const endpoints = Object.values(noDev.get<Auth>(AUTH).api as Record<string, { path?: string }>);
    expect(endpoints.some((endpoint) => endpoint.path === '/dev/sign-in')).toBe(false);
    expect(await rows(sql`select 1 from "user"`)).toEqual([]);
    await noDev.close();
    const noGoogle = await startApp({
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    await request(noGoogle.getHttpServer())
      .post('/api/auth/sign-in/social')
      .set('Origin', TEST_ORIGIN)
      .send({ provider: 'google', callbackURL: '/' })
      .expect(404);
    await noGoogle.close();
  });
});
