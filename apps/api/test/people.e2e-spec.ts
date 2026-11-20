import type { INestApplication } from '@nestjs/common';
import { userListItemSchema, userListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { TEST_MIGRATION_URL, auditRows, connect, freshDatabase, one, rows } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

type Person = { cookie: string; userId: string };

describe('people', () => {
  let app: INestApplication;
  let anna: Person;
  let piotr: Person;
  let jan: Person;
  let tom: Person;

  const call = (
    who: Person,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    origin: string | null = TEST_ORIGIN,
  ) => {
    const pending = request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', who.cookie);
    return (origin === null ? pending : pending.set('Origin', origin)).send(body);
  };
  const changeRole = (who: Person, target: Person, role: string) =>
    call(who, 'patch', `/users/${target.userId}/role`, { role });
  const setRole = (who: Person, role: string) =>
    rows(sql`update role_binding set role = ${role} where principal_id = ${who.userId}`);
  const roleOf = async (who: Person) =>
    (
      await one(
        sql<{ role: string }>`select role from role_binding where principal_id = ${who.userId}`,
      )
    ).role;
  const disabled = () => rows(sql`select 1 from "user" where disabled_at is not null`);

  beforeEach(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(app, 'tom@example.com', 'Tom R.');
  });
  afterEach(() => app.close());
  it('lists everyone for any member', async () => {
    const response = await call(tom, 'get', '/users').expect(200);
    const list = userListSchema.parse(response.body);
    expect(list.map((person) => [person.name, person.organisationRole, person.disabledAt])).toEqual(
      [
        ['Anna K.', 'Owner', null],
        ['Jan S.', 'Member', null],
        ['Piotr', 'Member', null],
        ['Tom R.', 'Member', null],
      ],
    );
    // The schema strips unknown keys, so check the raw body: nothing beyond the contract leaves the server.
    for (const person of response.body as object[])
      expect(Object.keys(person).sort()).toEqual([
        'avatar',
        'disabledAt',
        'email',
        'id',
        'image',
        'name',
        'organisationRole',
      ]);
  });
  it('lets the Owner change a role and logs it with the request', async () => {
    const response = await changeRole(anna, piotr, 'Admin').expect(200);
    expect(userListItemSchema.parse(response.body)).toMatchObject({
      id: piotr.userId,
      organisationRole: 'Admin',
    });
    expect(await roleOf(piotr)).toBe('Admin');
    const session = await one(
      sql<{ id: string }>`select id from session where user_id = ${anna.userId}`,
    );
    expect((await auditRows('user_role_changed')).at(-1)).toMatchObject({
      outcome: 'success',
      actor_kind: 'user',
      actor_id: anna.userId,
      credential_kind: 'session',
      credential_id: session.id,
      target_type: 'user',
      target_id: piotr.userId,
      request_id: response.headers['x-request-id'],
      details: { from: 'Member', to: 'Admin' },
    });
    await changeRole(anna, piotr, 'Owner').expect(200); // an Owner names another Owner
    expect(await roleOf(piotr)).toBe('Owner');
  });
  it('lets an Admin manage Members and Admins but never an Owner, and logs what it refused', async () => {
    await setRole(piotr, 'Admin');
    await changeRole(piotr, jan, 'Admin').expect(200);
    await changeRole(piotr, anna, 'Member').expect(403);
    await changeRole(piotr, jan, 'Owner').expect(403);
    await call(piotr, 'post', `/users/${anna.userId}/disable`).expect(403);
    expect([await roleOf(anna), await roleOf(jan)]).toEqual(['Owner', 'Admin']);
    const denied = (await auditRows()).filter((entry) => entry.outcome === 'denied');
    expect(
      denied.map((entry) => [entry.action, entry.target_id, entry.actor_id, entry.details]),
    ).toEqual([
      ['user_role_changed', anna.userId, piotr.userId, { from: 'Owner', to: 'Member' }],
      ['user_role_changed', jan.userId, piotr.userId, { from: 'Admin', to: 'Owner' }],
      ['user_disabled', anna.userId, piotr.userId, {}],
    ]);
  });
  it('gives a Member no way to change anyone', async () => {
    const response = await changeRole(tom, jan, 'Admin').expect(403);
    expect(response.body.code).toBe('forbidden');
    await call(tom, 'post', `/users/${jan.userId}/disable`).expect(403);
    await call(tom, 'post', `/users/${jan.userId}/enable`).expect(403);
    expect(await roleOf(jan)).toBe('Member');
    expect(await disabled()).toEqual([]);
  });
  it('never leaves the organisation without an active Owner', async () => {
    const alone = await changeRole(anna, anna, 'Member').expect(409);
    expect(alone.body.code).toBe('last_owner');
    await setRole(piotr, 'Owner');
    await rows(sql`update "user" set disabled_at = now() where id = ${piotr.userId}`);
    await changeRole(anna, anna, 'Admin').expect(409); // a disabled Owner does not count
    expect(await roleOf(anna)).toBe('Owner');
    const self = await call(anna, 'post', `/users/${anna.userId}/disable`).expect(409);
    expect(self.body.code).toBe('cannot_disable_self');
  });
  it('holds when two Owners demote each other at the same moment', async () => {
    await setRole(piotr, 'Owner');
    const answers = await Promise.all([
      changeRole(anna, piotr, 'Member'),
      changeRole(piotr, anna, 'Member'),
    ]);
    const statuses = answers.map((answer) => answer.status).sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect([403, 409]).toContain(statuses[1]); // 403 when the loser's guard already saw the demotion, 409 when it had not
    expect(await rows(sql`select 1 from role_binding where role = 'Owner'`)).toHaveLength(1);
  });
  it('makes simultaneous changes wait for each other on the organisation lock', async () => {
    // The test above rarely overlaps the two transactions. Here the test holds the lock itself until both requests are queued on it, so they are known to have overlapped: without the lock they would not queue, and both could pass the last-Owner check.
    await setRole(piotr, 'Owner');
    const db = connect(TEST_MIGRATION_URL);
    let answers: request.Response[] = [];
    try {
      // Wrapped in an object: a promise returned as it is would be awaited before the commit, while the requests wait for that commit.
      const { both } = await db.transaction().execute(async (trx) => {
        await sql`select id from organisation for no key update`.execute(trx);
        const both = Promise.all([
          changeRole(anna, piotr, 'Member'),
          call(piotr, 'post', `/users/${anna.userId}/disable`),
        ]);
        await vi.waitFor(
          async () => {
            const waiting = await one(
              sql<{
                n: number;
              }>`select count(distinct pid)::int as n from pg_locks where not granted and pid in (select pid from pg_stat_activity where datname = current_database())`,
            );
            expect(waiting.n).toBe(2);
          },
          { timeout: 5000, interval: 20 },
        );
        return { both };
      });
      answers = await both;
    } finally {
      await db.destroy();
    }
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(
      await rows(
        sql`select 1 from role_binding join "user" on "user".id = principal_id where role = 'Owner' and disabled_at is null`,
      ),
    ).toHaveLength(1);
  });
  it('disables a person at once, and enabling brings them back', async () => {
    await call(anna, 'post', `/users/${jan.userId}/disable`).expect(200);
    expect(await rows(sql`select 1 from session where user_id = ${jan.userId}`)).toEqual([]);
    await call(jan, 'get', '/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: 'jan@example.com', name: 'Jan S.' })
      .expect(403);
    const list = userListSchema.parse((await call(anna, 'get', '/users').expect(200)).body);
    expect(list.find((person) => person.id === jan.userId)?.disabledAt).not.toBeNull();

    await call(anna, 'post', `/users/${jan.userId}/enable`).expect(200);
    await signInAs(app, 'jan@example.com', 'Jan S.');
    const byAnna = (await auditRows()).filter(
      (entry) => entry.actor_id === anna.userId && entry.target_id === jan.userId,
    );
    expect(byAnna.map((entry) => [entry.action, entry.outcome])).toEqual([
      ['user_disabled', 'success'],
      ['user_enabled', 'success'],
    ]);
  });
  it('refuses a change that comes from another origin or from none', async () => {
    // Anna's cookie is valid, so each request passes the session check and is stopped by the origin check alone.
    for (const origin of [null, 'https://example.net', 'null']) {
      const response = await call(
        anna,
        'post',
        `/users/${jan.userId}/disable`,
        undefined,
        origin,
      ).expect(403);
      expect(response.body.code).toBe('origin_not_allowed');
    }
    expect(await disabled()).toEqual([]);
  });
  it('refuses bad input, unknown people and callers without a session', async () => {
    await changeRole(anna, jan, 'Boss').expect(400);
    await call(anna, 'patch', '/users/not-a-uuid/role', { role: 'Admin' }).expect(400);
    await call(anna, 'patch', '/users/019aa0c0-0000-7000-8000-000000000000/role', {
      role: 'Admin',
    }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
  });
});
