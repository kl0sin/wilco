import type { INestApplication } from '@nestjs/common';
import { invitationListSchema, invitationSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, freshDatabase, rows } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

type Person = { cookie: string; userId: string };

// Invitations by address (sign-in invitations design, "API"): Owners and Admins only, logged by id and role, never by address.
describe('invitations', () => {
  let app: INestApplication;
  let anna: Person; // Owner (OWNER_EMAIL)
  let jan: Person; // Admin
  let piotr: Person; // Member
  let tom: Person; // disabled

  const call = (
    who: Person,
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: object,
    origin = TEST_ORIGIN,
  ) =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', who.cookie)
      .set('Origin', origin)
      .send(body);
  const invite = (who: Person, email: string, role: string) =>
    call(who, 'post', '/invitations', { email, role });
  const openInvitations = () =>
    rows(sql<{ email: string }>`select email from invitation where accepted_at is null`);

  beforeEach(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId}`);
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
  });
  afterEach(() => app?.close());

  it('lets an Owner invite an address and lists it with the inviter and the domains', async () => {
    const created = invitationSchema.parse(
      (await invite(anna, 'Maja.W@Gmail.com', 'Admin').expect(201)).body,
    );
    expect(created).toMatchObject({
      email: 'Maja.W@Gmail.com',
      role: 'Admin',
      invitedBy: 'Anna K.',
    });
    const list = invitationListSchema.parse(
      (await call(anna, 'get', '/invitations').expect(200)).body,
    );
    expect(list).toEqual({
      invitations: [created],
      domains: ['example.com', 'example.org'],
      mail: false,
    });
    expect(await rows(sql`select email_key from invitation where id = ${created.id}`)).toEqual([
      { email_key: 'majaw@gmail.com' },
    ]);
    // An Admin sees it too.
    expect((await call(jan, 'get', '/invitations').expect(200)).body.invitations).toHaveLength(1);
  });

  it('answers 409 already_invited for an address an open invitation holds, in any spelling', async () => {
    await invite(anna, 'Maja.W@Gmail.com', 'Admin').expect(201);
    for (const email of ['majaw@gmail.com', 'maja.w@googlemail.com'])
      expect((await invite(jan, email, 'Member').expect(409)).body.code).toBe('already_invited');
    expect(await openInvitations()).toHaveLength(1);
  });

  it('keeps one open invitation when two people invite the same address at once', async () => {
    const [first, second] = await Promise.all([
      invite(anna, 'ewa@example.net', 'Member'),
      invite(jan, 'Ewa@example.net', 'Member'),
    ]);
    expect([first?.status ?? 0, second?.status ?? 0].sort((a, b) => a - b)).toEqual([201, 409]);
    expect([first, second].find((r) => r?.status === 409)?.body.code).toBe('already_invited');
    expect(await openInvitations()).toHaveLength(1);
  });

  it('answers 409 for a person already in wilco, and says when they are disabled', async () => {
    expect((await invite(anna, 'Piotr@Example.com', 'Admin').expect(409)).body.code).toBe(
      'already_member',
    );
    expect((await invite(anna, 'tom@example.com', 'Member').expect(409)).body.code).toBe(
      'disabled_member',
    );
    // A stored Gmail address with dots matches the address typed without them.
    const olek = await signInAs(app, 'olek.b@example.com', 'Olek B.');
    await rows(sql`update "user" set email = 'olek.b@gmail.com' where id = ${olek.userId}`);
    expect((await invite(anna, 'OlekB@gmail.com', 'Member').expect(409)).body.code).toBe(
      'already_member',
    );
    // A person stored but never bound is not in wilco: they may be invited.
    await rows(sql`delete from role_binding where principal_id = ${olek.userId}`);
    await invite(anna, 'olekb@gmail.com', 'Member').expect(201);
  });

  it('lets an Admin neither invite nor cancel an Owner invitation, and logs both refusals', async () => {
    await invite(jan, 'ewa@example.net', 'Owner').expect(403);
    const owners = invitationSchema.parse(
      (await invite(anna, 'ewa@example.net', 'Owner').expect(201)).body,
    );
    await call(jan, 'delete', `/invitations/${owners.id}`).expect(403);
    const admins = invitationSchema.parse(
      (await invite(anna, 'maja@example.net', 'Admin').expect(201)).body,
    );
    await call(jan, 'delete', `/invitations/${admins.id}`).expect(204);
    expect((await openInvitations()).map((row) => row.email)).toEqual(['ewa@example.net']);
    const denied = (await auditRows()).filter((entry) => entry.outcome === 'denied');
    expect(
      denied.map((entry) => [entry.action, entry.actor_id, entry.target_id, entry.details]),
    ).toEqual([
      ['invitation_created', jan.userId, null, { role: 'Owner' }],
      ['invitation_cancelled', jan.userId, owners.id, { role: 'Owner' }],
    ]);
  });

  it('refuses a Member every route before anything is read', async () => {
    const owners = invitationSchema.parse(
      (await invite(anna, 'ewa@example.net', 'Member').expect(201)).body,
    );
    expect((await call(piotr, 'get', '/invitations').expect(403)).body.code).toBe('forbidden');
    await invite(piotr, 'maja@example.net', 'Member').expect(403);
    // An id that exists and one that does not answer alike.
    await call(piotr, 'delete', `/invitations/${owners.id}`).expect(403);
    await call(piotr, 'delete', '/invitations/00000000-0000-4000-8000-000000000001').expect(403);
    expect(await openInvitations()).toHaveLength(1);
  });

  it('cancels an open invitation, answers 404 for an unknown or accepted one, and refuses another origin', async () => {
    const created = invitationSchema.parse(
      (await invite(anna, 'ewa@example.net', 'Member').expect(201)).body,
    );
    expect(
      (await call(anna, 'delete', `/invitations/${created.id}`, undefined, 'https://evil.example'))
        .body.code,
    ).toBe('origin_not_allowed');
    expect(
      (await invite(anna, 'maja@example.net', 'Member').set('Origin', 'https://evil.example')).body
        .code,
    ).toBe('origin_not_allowed');
    await call(anna, 'delete', `/invitations/${created.id}`).expect(204);
    await call(anna, 'delete', `/invitations/${created.id}`).expect(404);
    await call(anna, 'delete', '/invitations/00000000-0000-4000-8000-000000000001').expect(404);
    const accepted = invitationSchema.parse(
      (await invite(anna, 'maja@example.net', 'Member').expect(201)).body,
    );
    await rows(
      sql`update invitation set accepted_at = now(), accepted_by = ${piotr.userId} where id = ${accepted.id}`,
    );
    await call(anna, 'delete', `/invitations/${accepted.id}`).expect(404);
    expect((await call(anna, 'get', '/invitations').expect(200)).body.invitations).toEqual([]);
  });

  it('refuses an address that is not one', async () => {
    for (const email of ['maja', 'majа@example.net', `${'m'.repeat(250)}@example.net`])
      expect((await invite(anna, email, 'Member').expect(422)).body.code).toBe('validation_failed');
    expect((await invite(anna, 'maja@example.net', 'Boss').expect(422)).body.code).toBe(
      'validation_failed',
    );
  });

  it('logs create and cancel by invitation id and role, never the address', async () => {
    const created = invitationSchema.parse(
      (await invite(anna, 'Maja.W@Gmail.com', 'Admin').expect(201)).body,
    );
    await call(anna, 'delete', `/invitations/${created.id}`).expect(204);
    const entries = (await auditRows()).filter((entry) => entry.action.startsWith('invitation_'));
    expect(
      entries.map((entry) => [
        entry.action,
        entry.outcome,
        entry.actor_id,
        entry.target_type,
        entry.target_id,
        entry.details,
      ]),
    ).toEqual([
      ['invitation_created', 'success', anna.userId, 'invitation', created.id, { role: 'Admin' }],
      ['invitation_cancelled', 'success', anna.userId, 'invitation', created.id, { role: 'Admin' }],
    ]);
    for (const entry of await auditRows()) expect(JSON.stringify(entry.details)).not.toContain('@');
  });
});
