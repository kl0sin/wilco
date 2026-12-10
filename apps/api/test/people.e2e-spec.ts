import type { INestApplication } from '@nestjs/common';
import { createdTokenSchema, userListItemSchema, userListSchema } from '@wilco/contracts';
import { sql, type Transaction } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { TEST_MIGRATION_URL, auditRows, connect, freshDatabase, one, rows } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

type Person = { cookie: string; userId: string };

describe('people', () => {
  let app: INestApplication | undefined;
  let anna: Person;
  let piotr: Person;
  let jan: Person;
  let tom: Person;

  const running = () => {
    if (!app) throw new Error('The application is not running.');
    return app;
  };
  const call = (
    who: Person,
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    body?: object,
    origin: string | null = TEST_ORIGIN,
  ) => {
    const pending = request(running().getHttpServer())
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
  const auditCount = async () => (await auditRows()).length;

  // Holds the organisation lock on a connection of its own, starts the requests, waits until that many of them are queued on the lock, runs `beforeRelease` inside the holding transaction, then commits and answers the requests' responses. The requests are then known to have passed the guard before whatever `beforeRelease` wrote.
  const holdingLock = async (
    waiters: number,
    start: () => Promise<request.Response[]>,
    beforeRelease?: (trx: Transaction<unknown>) => Promise<unknown>,
  ): Promise<request.Response[]> => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      // Wrapped in an object: a promise returned as it is would be awaited before the commit, while the requests wait for that commit.
      const { pending } = await db.transaction().execute(async (trx) => {
        await sql`select id from organisation for no key update`.execute(trx);
        const pending = start();
        await vi.waitFor(
          async () => {
            const waiting = await one(
              sql<{
                n: number;
              }>`select count(distinct pid)::int as n from pg_locks where not granted and pid in (select pid from pg_stat_activity where datname = current_database())`,
            );
            expect(waiting.n).toBe(waiters);
          },
          { timeout: 5000, interval: 20 },
        );
        await beforeRelease?.(trx);
        return { pending };
      });
      return await pending;
    } finally {
      await db.destroy();
    }
  };

  beforeEach(async () => {
    await freshDatabase();
    const started = await startApp();
    app = started;
    anna = await signInAs(started, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(started, 'piotr@example.com', 'Piotr');
    jan = await signInAs(started, 'jan@example.com', 'Jan S.');
    tom = await signInAs(started, 'tom@example.com', 'Tom R.');
  });
  afterEach(async () => {
    const closing = app;
    app = undefined;
    await closing?.close();
  });
  it('lists everyone, with emails for an Owner', async () => {
    const response = await call(anna, 'get', '/users').expect(200);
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
        'assistant',
        'avatar',
        'disabledAt',
        'email',
        'id',
        'image',
        'joinedAt',
        'lastSeenAt',
        'moreProjects',
        'name',
        'organisationRole',
        'projects',
      ]);
  });
  it('answers a Member the list without email keys', async () => {
    const response = await call(piotr, 'get', '/users').expect(200);
    for (const person of response.body as object[])
      expect(Object.keys(person).sort()).toEqual([
        'avatar',
        'disabledAt',
        'id',
        'image',
        'name',
        'organisationRole',
      ]);
    expect(userListSchema.parse(response.body)).toHaveLength(4);
  });
  // Connect and people design: Owners and Admins see when each person was last here in a browser, the assistant they connected most recently, their projects and when they joined; a Member's answer has none of these keys (checked above).
  it('tells an Owner or Admin when each person was last seen, their latest assistant and projects', async () => {
    const token = async (who: Person, name: string) =>
      createdTokenSchema.parse(
        (
          await call(who, 'post', '/tokens', {
            name,
            scope: 'issues:read',
            expiresInDays: 7,
          }).expect(201)
        ).body,
      ).token.id;
    // Tom: a token used on 1 Dec by Claude Code, a newer one used before it, and one never used, which is no connection.
    const used = await token(tom, 'Claude Code on 1 Dec');
    const older = await token(tom, 'Old laptop');
    await token(tom, 'Never used');
    await rows(
      sql`update api_token set last_used_at = '2026-12-01T10:00:00Z', last_client = 'claude-code' where id = ${used}`,
    );
    await rows(sql`update api_token set last_used_at = '2026-11-20T10:00:00Z' where id = ${older}`);
    // Jan: a sign-in that was never called: it connected when it signed in.
    const signIn = await token(jan, 'Claude Desktop');
    await rows(
      sql`insert into oauth_client (id, name, redirect_uris) values ('client-1', 'Claude Desktop (wilco)', '{http://127.0.0.1/cb}')`,
    );
    await rows(
      sql`update api_token set oauth_client_id = 'client-1', created_at = now() - interval '8 days' where id = ${signIn}`,
    );
    // Anna: a token she named herself, used by a client that never said its name: shown as no name, never as hers.
    const plain = await token(anna, 'Anna private laptop');
    await rows(sql`update api_token set last_used_at = '2026-12-02T10:00:00Z' where id = ${plain}`);
    // Piotr: a token used once and revoked since: an ended connection is no assistant.
    const ended = await token(piotr, 'Piotr ended');
    await rows(
      sql`update api_token set last_used_at = '2026-12-03T10:00:00Z', revoked_at = now() where id = ${ended}`,
    );
    // Piotr never signed in in a browser since the column came.
    await rows(sql`update "user" set last_seen_at = null where id = ${piotr.userId}`);
    await rows(
      sql`update "user" set last_seen_at = '2026-12-09T15:00:00Z', created_at = '2026-09-08T09:00:00Z' where id = ${tom.userId}`,
    );
    // Tom is in Dispatch and Depot floor, and was in an archived project, which is not told; the Ideas board is no project of his work, so it is not told either.
    const project = (key: string, archived: boolean, kind = 'delivery') =>
      rows(
        sql`insert into project (org_id, created_by, key, name, archived_at, kind) select id, ${anna.userId}, ${key}, ${key}, ${archived ? sql`now()` : null}, ${kind} from organisation`,
      );
    await project('DSP', false);
    await project('DPF', false);
    await project('OLD', true);
    await project('IDEA', false, 'ideas');
    await rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select p.org_id, 'user', ${tom.userId}, 'project', p.id, 'Member' from project p`,
    );

    await setRole(jan, 'Admin');
    for (const viewer of [anna, jan]) {
      const body = (await call(viewer, 'get', '/users').expect(200)).body;
      // A token's name is free text its owner wrote, and is never sent to anyone else (as in the audit log).
      for (const name of [
        'Claude Code on 1 Dec',
        'Old laptop',
        'Never used',
        'Anna private laptop',
      ])
        expect(JSON.stringify(body)).not.toContain(name);
      const list = userListSchema.parse(body);
      const by = Object.fromEntries(list.map((person) => [person.name, person]));
      // Each viewer has just been seen by this very request.
      expect(
        Date.now() - Date.parse(by[viewer === anna ? 'Anna K.' : 'Jan S.']!.lastSeenAt!),
      ).toBeLessThan(60_000);
      expect(by['Piotr']).toMatchObject({ lastSeenAt: null, assistant: null, projects: [] });
      expect(by['Tom R.']).toMatchObject({
        lastSeenAt: '2026-12-09T15:00:00.000Z',
        joinedAt: '2026-09-08T09:00:00.000Z',
        projects: ['DPF', 'DSP'],
        moreProjects: false,
      });
      // The name the client gave itself as people know it, else the name it registered under without " (wilco)", else none.
      expect(by['Tom R.']?.assistant).toEqual({ name: 'Claude Code' });
      expect(by['Jan S.']?.assistant).toEqual({ name: 'Claude Desktop' });
      expect(by['Anna K.']?.assistant).toEqual({ name: null });
    }
    // A change answers the person with the same facts, so the row keeps them.
    const changed = userListItemSchema.parse(
      (await changeRole(anna, tom, 'Admin').expect(200)).body,
    );
    expect(changed).toMatchObject({
      lastSeenAt: '2026-12-09T15:00:00.000Z',
      assistant: { name: 'Claude Code' },
      projects: ['DPF', 'DSP'],
      joinedAt: '2026-09-08T09:00:00.000Z',
    });
    // A Member still gets neither, with every fact in place.
    const member = (await call(piotr, 'get', '/users').expect(200)).body as object[];
    for (const person of member) {
      expect(person).not.toHaveProperty('lastSeenAt');
      expect(person).not.toHaveProperty('assistant');
      expect(person).not.toHaveProperty('projects');
      expect(person).not.toHaveProperty('moreProjects');
      expect(person).not.toHaveProperty('joinedAt');
    }
  });
  // Projects on People (connect and people design, round 4, option A): up to three, where the person was active last first, and whether there are more; every one with the role there from GET /users/:id/projects, to an Owner or Admin alone.
  it('orders a person’s projects by where they were active last, and lists them all to an Owner or Admin alone', async () => {
    for (const [key, name] of [
      ['YRD', 'Yard'],
      ['NOD', 'North depot'],
      ['HAY', 'Harbour yard'],
      ['BRD', 'Bridge depot'],
      ['OLD', 'Old depot'],
    ])
      await call(anna, 'post', '/projects', {
        key,
        name,
        template: 'software',
        visibility: 'private',
      }).expect(201);
    for (const [key, role] of [
      ['YRD', 'Member'],
      ['NOD', 'Viewer'],
      ['HAY', 'Member'],
      ['BRD', 'Viewer'],
      ['OLD', 'Member'],
    ])
      await call(anna, 'put', `/projects/${key}/members/${tom.userId}`, { role }).expect(200);
    // Added on four days, the latest last; Tom then works in the oldest of them, Yard, which goes first. An archived project is never told.
    await rows(
      sql`update role_binding rb set created_at = now() - (interval '1 day' * case p.key when 'YRD' then 4 when 'NOD' then 3 when 'HAY' then 2 else 1 end) from project p where p.id = rb.scope_id and rb.principal_id = ${tom.userId}`,
    );
    // Tom works in Yard today and ten days ago, and in Harbour yard five days ago: his latest event counts, so Yard goes first and Harbour yard after the bindings of Bridge depot (1 day) and North depot (3 days).
    await call(tom, 'post', '/projects/YRD/issues', { title: 'Gate 3 sticks' }).expect(201);
    await call(anna, 'post', '/projects/HAY/issues', { title: 'Crane check' }).expect(201);
    // An imported change of Tom's, days back (issue_event is append-only, so it is written dated).
    const before = (title: string, days: number) =>
      rows(sql`
        insert into issue_event (issue_id, project_id, occurred_at, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, source, external_id)
        select i.id, i.project_id, now() - make_interval(days => ${days}), ${tom.userId}::uuid, 'user', 'import', uuidv7(), 'field_changed', 'priority',
          to_jsonb('medium'::text), to_jsonb('high'::text), 'Medium', 'High', 'people-spec', ${title}
        from issue i where i.title = ${title}`);
    await before('Gate 3 sticks', 10);
    await before('Crane check', 5);
    await rows(sql`update project set archived_at = now() where key = 'OLD'`);
    // Jan is in exactly three: all of them, and no more.
    for (const key of ['YRD', 'NOD', 'HAY'])
      await call(anna, 'put', `/projects/${key}/members/${jan.userId}`, { role: 'Viewer' }).expect(
        200,
      );

    const list = userListSchema.parse((await call(anna, 'get', '/users').expect(200)).body);
    const by = Object.fromEntries(list.map((person) => [person.name, person]));
    expect(by['Tom R.']).toMatchObject({ projects: ['YRD', 'BRD', 'NOD'], moreProjects: true });
    expect(by['Jan S.']).toMatchObject({ moreProjects: false });
    expect(by['Jan S.']?.projects).toHaveLength(3);
    expect(by['Piotr']).toMatchObject({ projects: [], moreProjects: false });

    const all = [
      { key: 'YRD', name: 'Yard', role: 'Member' },
      { key: 'BRD', name: 'Bridge depot', role: 'Viewer' },
      { key: 'NOD', name: 'North depot', role: 'Viewer' },
      { key: 'HAY', name: 'Harbour yard', role: 'Member' },
    ];
    expect((await call(anna, 'get', `/users/${tom.userId}/projects`).expect(200)).body).toEqual(
      all,
    );
    await setRole(jan, 'Admin');
    expect((await call(jan, 'get', `/users/${tom.userId}/projects`).expect(200)).body).toEqual(all);
    expect((await call(anna, 'get', `/users/${piotr.userId}/projects`).expect(200)).body).toEqual(
      [],
    );
    // A Member is refused the same way whether the person exists or not, and is told no project.
    for (const id of [tom.userId, '019aa0c0-0000-7000-8000-000000000999']) {
      const refused = await call(piotr, 'get', `/users/${id}/projects`).expect(403);
      expect(refused.body.code).toBe('forbidden');
      expect(JSON.stringify(refused.body)).not.toMatch(/YRD|Yard/);
    }
    await call(anna, 'get', '/users/019aa0c0-0000-7000-8000-000000000999/projects').expect(404);
    await call(anna, 'get', '/users/nope/projects').expect(400);
  });
  it('gives an organisation Admin the emails too (decision 35)', async () => {
    await setRole(jan, 'Admin');
    const list = userListSchema.parse((await call(jan, 'get', '/users').expect(200)).body);
    expect(list.map((person) => person.email)).toEqual([
      'anna@example.com',
      'jan@example.com',
      'piotr@example.com',
      'tom@example.com',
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
    await rows(sql`update "user" set disabled_at = now() where id = ${anna.userId}`);
    await call(piotr, 'post', `/users/${anna.userId}/enable`).expect(403);
    await rows(sql`update "user" set disabled_at = null where id = ${anna.userId}`);
    await call(piotr, 'post', `/users/${tom.userId}/disable`).expect(200);
    expect([await roleOf(anna), await roleOf(jan)]).toEqual(['Owner', 'Admin']);
    const denied = (await auditRows()).filter((entry) => entry.outcome === 'denied');
    expect(
      denied.map((entry) => [entry.action, entry.target_id, entry.actor_id, entry.details]),
    ).toEqual([
      ['user_role_changed', anna.userId, piotr.userId, { from: 'Owner', to: 'Member' }],
      ['user_role_changed', jan.userId, piotr.userId, { from: 'Admin', to: 'Owner' }],
      ['user_disabled', anna.userId, piotr.userId, {}],
      ['user_enabled', anna.userId, piotr.userId, {}],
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
  it('logs nothing for a refusal that protects an invariant, nor for a change that changes nothing', async () => {
    const before = await auditCount();
    await changeRole(anna, anna, 'Member').expect(409);
    await call(anna, 'post', `/users/${anna.userId}/disable`).expect(409);
    await changeRole(anna, jan, 'Member').expect(200);
    await call(anna, 'post', `/users/${jan.userId}/enable`).expect(200);
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    await call(anna, 'post', `/users/${tom.userId}/disable`).expect(200);
    expect(await auditCount()).toBe(before);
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
    // The loser is a Member by the time its change runs, whether its guard ran before the demotion or after: the change reads the caller's role again under the lock.
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 403]);
    expect(await rows(sql`select 1 from role_binding where role = 'Owner'`)).toHaveLength(1);
  });
  it('makes simultaneous changes wait for each other on the organisation lock', async () => {
    // The test above rarely overlaps the two transactions. Here both requests are known to be queued on the lock together, each caller still an Owner: without the lock both could pass the last-Owner check.
    await setRole(piotr, 'Owner');
    const answers = await holdingLock(2, () =>
      Promise.all([changeRole(anna, anna, 'Member'), changeRole(piotr, piotr, 'Member')]),
    );
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(
      await rows(
        sql`select 1 from role_binding join "user" on "user".id = principal_id where role = 'Owner' and disabled_at is null`,
      ),
    ).toHaveLength(1);
  });
  it.each([
    [
      'keeps his role after a demotion',
      () => changeRole(piotr, piotr, 'Owner'),
      (trx: Transaction<unknown>) =>
        sql`update role_binding set role = 'Member' where principal_id = ${piotr.userId}`.execute(
          trx,
        ),
      { role: 'Member', enabled: true },
    ],
    [
      'enables himself after being disabled',
      () => call(piotr, 'post', `/users/${piotr.userId}/enable`),
      (trx: Transaction<unknown>) =>
        sql`update "user" set disabled_at = now() where id = ${piotr.userId}`.execute(trx),
      { role: 'Owner', enabled: false },
    ],
  ] as const)(
    'refuses a request that passed the guard before its caller lost the right: nobody %s',
    async (_, stale, revoke, after) => {
      await setRole(piotr, 'Owner');
      const before = await auditCount();
      const [answer] = await holdingLock(1, () => stale().then((answer) => [answer]), revoke);
      expect(answer?.status).toBe(403);
      expect(answer?.body.code).toBe('forbidden');
      const [row] = await rows(
        sql<{
          role: string;
          enabled: boolean;
        }>`select role, disabled_at is null as enabled from role_binding join "user" on "user".id = principal_id where principal_id = ${piotr.userId}`,
      );
      expect(row).toEqual(after); // as the revoking write left him
      expect((await auditRows()).slice(before).map((entry) => entry.outcome)).toEqual(['denied']);
    },
  );
  it('disables a person at once, and enabling brings them back', async () => {
    await call(anna, 'post', `/users/${jan.userId}/disable`).expect(200);
    expect(await rows(sql`select 1 from session where user_id = ${jan.userId}`)).toEqual([]);
    await call(jan, 'get', '/me').expect(401);
    await request(running().getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: 'jan@example.com', name: 'Jan S.' })
      .expect(403);
    const list = userListSchema.parse((await call(anna, 'get', '/users').expect(200)).body);
    expect(list.find((person) => person.id === jan.userId)?.disabledAt).not.toBeNull();

    await call(anna, 'post', `/users/${jan.userId}/enable`).expect(200);
    await signInAs(running(), 'jan@example.com', 'Jan S.');
    const byAnna = (await auditRows()).filter(
      (entry) => entry.actor_id === anna.userId && entry.target_id === jan.userId,
    );
    expect(byAnna.map((entry) => [entry.action, entry.outcome])).toEqual([
      ['user_disabled', 'success'],
      ['user_enabled', 'success'],
    ]);
  });
  it('revokes every token of a person who is disabled, and enabling brings none back', async () => {
    const made = await Promise.all(
      ['A', 'B'].map((name) =>
        call(tom, 'post', '/tokens', { name, scope: 'issues:read', expiresInDays: 7 }).expect(201),
      ),
    );
    const ids = made.map((response) => createdTokenSchema.parse(response.body).token.id);
    // An expired token is no longer live: it is neither revoked nor counted, so its end stays the day it expired.
    const expired = createdTokenSchema.parse(
      (
        await call(tom, 'post', '/tokens', {
          name: 'Expired',
          scope: 'issues:read',
          expiresInDays: 7,
        }).expect(201)
      ).body,
    ).token.id;
    await rows(
      sql`update api_token set created_at = now() - interval '3 days', expires_at = now() - interval '1 day' where id = ${expired}`,
    );
    await call(anna, 'post', `/users/${tom.userId}/disable`).expect(200);
    expect(
      await rows(
        sql`select id from api_token where user_id = ${tom.userId} and revoked_at is null`,
      ),
    ).toEqual([{ id: expired }]);
    expect((await auditRows('user_disabled')).at(-1)).toMatchObject({
      target_id: tom.userId,
      outcome: 'success',
      details: { tokensRevoked: 2 },
    });
    await call(anna, 'post', `/users/${tom.userId}/enable`).expect(200);
    expect(
      await rows(
        sql`select id from api_token where id in (${sql.join(ids)}) and revoked_at is null`,
      ),
    ).toEqual([]);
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
    expect((await changeRole(anna, jan, 'Boss').expect(422)).body.code).toBe('validation_failed');
    const badId = await call(anna, 'patch', '/users/not-a-uuid/role', { role: 'Admin' }).expect(
      400,
    );
    expect(badId.body.code).toBe('invalid_request');
    const unknown = await call(anna, 'patch', '/users/019aa0c0-0000-7000-8000-000000000000/role', {
      role: 'Admin',
    }).expect(404);
    expect(unknown.body.code).toBe('not_found');
    await request(running().getHttpServer()).get('/api/v1/users').expect(401);
  });
});
