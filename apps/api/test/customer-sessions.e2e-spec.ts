import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { cookieOf, googleSignIn, signInAs } from './support/auth.js';
import { seedCustomer } from './support/customers.js';
import { auditRows, freshDatabase, rows } from './support/db.js';
import { startApp } from './support/env.js';

// A customer person signs in without joining the team (Customer Service design, "Sign-in for customers"): no organisation binding, a 30-day session, refused when disabled, removed or of an archived company, and never a team session through Google.
describe('customer sessions', () => {
  let app: INestApplication;
  const devSignIn = (email: string, name: string) =>
    request(app.getHttpServer()).post('/api/auth/dev/sign-in').send({ email, name });
  const sessionsOf = (userId: string) =>
    rows(
      sql<{
        created_at: Date;
        expires_at: Date;
      }>`select created_at, expires_at from session where user_id = ${userId}`,
    );

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    await signInAs(app, 'anna@example.com', 'Anna K.');
  });
  afterAll(() => app?.close());

  it('signs a customer in for 30 days, with no binding, and records it', async () => {
    const lena = await seedCustomer({
      company: 'Northwind Logistics',
      shortName: 'Northwind',
      email: 'lena@northwind.example',
      name: 'Lena P.',
    });
    const response = await devSignIn('lena@northwind.example', 'Lena P.').expect(200);
    expect(response.body).toEqual({ userId: lena.userId });
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((entry) => entry.includes('session_token='));
    expect(cookie).toMatch(/;\s*Max-Age=2592000(;|$)/);
    const [session, ...more] = await sessionsOf(lena.userId);
    expect(more).toEqual([]);
    expect(session!.expires_at.getTime() - session!.created_at.getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
    expect(await rows(sql`select 1 from role_binding where principal_id = ${lena.userId}`)).toEqual(
      [],
    );
    expect((await auditRows('sign_in')).at(-1)).toMatchObject({
      actor_id: lena.userId,
      outcome: 'success',
      details: { method: 'dev' },
    });
  });

  it.each([
    [
      'disabled',
      'disabled',
      (id: string) => sql`update "user" set disabled_at = now() where id = ${id}`,
    ],
    ['removed', 'removed', (id: string) => sql`delete from customer_person where user_id = ${id}`],
    [
      'of an archived company',
      'archived',
      (id: string) =>
        sql`update customer_company set archived_at = now() where id = (select company_id from customer_person where user_id = ${id})`,
    ],
  ])('refuses a customer who is %s, with no session', async (_label, who, change) => {
    const email = `${who}@oakline.example`;
    const person = await seedCustomer({
      company: `Oakline Freight ${who}`,
      email,
      name: 'Marek D.',
    });
    await rows(change(person.userId));
    const response = await devSignIn(email, 'Marek D.').expect(403);
    expect(response.body).toMatchObject({ code: 'user_disabled' });
    expect(await sessionsOf(person.userId)).toEqual([]);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      target_id: person.userId,
      details: { reason: 'user_disabled', method: 'dev' },
    });
  });

  it('gives a customer no session through Google', async () => {
    const kasia = await seedCustomer({
      company: 'Northwind Logistics',
      email: 'kasia@northwind.example',
      name: 'Kasia',
    });
    const claims = { sub: 'g-kasia', email: 'kasia@northwind.example', name: 'Kasia' };
    // Not linked: Better Auth refuses before any hook of ours.
    const unlinked = await googleSignIn(app, claims);
    expect(unlinked.headers.location).toMatch(/[?&]error=/);
    expect(await sessionsOf(kasia.userId)).toEqual([]);
    // Linked (one address is one kind of account, so only a hand-made row does this): the address is a customer's, refused as such.
    await rows(sql`insert into account (user_id, account_id, provider_id)
      values (${kasia.userId}, 'g-kasia', 'google')`);
    const linked = await googleSignIn(app, claims);
    expect(linked.headers.location).toMatch(/[?&]error=customer_account/);
    expect(await sessionsOf(kasia.userId)).toEqual([]);
    expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
      target_id: kasia.userId,
      details: { reason: 'customer_account', method: 'google' },
    });
  });

  it('refuses a customer cookie on a team route', async () => {
    const response = await devSignIn('lena@northwind.example', 'Lena P.').expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', cookieOf(response))
      .expect(403);
  });
});
