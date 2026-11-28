import { projectMemberListSchema, projectMemberSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, connect, one, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { tokenFor } from './support/mcp.js';

describe('project members', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let tom: Person; // organisation Member
  let sec: string; // the private project's id
  const as = (who: Person) => client(f.app, who);
  const members = async (who: Person, key = 'SEC') =>
    projectMemberListSchema
      .parse((await as(who).get(`/projects/${key}/members`).expect(200)).body)
      .map((m) => [m.person.name, m.role]);
  const bindingOf = async (who: Person) =>
    (
      await rows(
        sql<{
          role: string;
        }>`select role from role_binding where principal_id = ${who.userId} and scope_id = ${sec}::uuid`,
      )
    )[0]?.role ?? null;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId}`);
    sec = (
      await as(f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'simple',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
  });
  afterAll(() => f?.app.close());

  it('starts with the creator as the explicit Admin', async () => {
    expect(await members(f.anna)).toEqual([['Anna K.', 'Admin']]);
  });
  it('lets an Admin add, change and keep a member, recording each change once', async () => {
    const before = (await auditRows()).length;
    const added = await as(f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    expect(projectMemberSchema.parse(added.body)).toMatchObject({
      person: { name: 'Piotr' },
      role: 'Viewer',
      disabledAt: null,
    });
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200); // the same role: nothing written
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    const entries = (await auditRows()).slice(before);
    expect(
      entries.map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      [
        'project_member_added',
        'success',
        'user',
        f.piotr.userId,
        { projectId: sec, role: 'Viewer' },
      ],
      [
        'project_member_role_changed',
        'success',
        'user',
        f.piotr.userId,
        { projectId: sec, from: 'Viewer', to: 'Member' },
      ],
    ]);
  });
  it('shows emails to organisation Owners and Admins only', async () => {
    const raw = async (who: Person) =>
      (await as(who).get('/projects/SEC/members').expect(200)).body as object[];
    expect((await raw(jan)).every((m) => 'email' in m)).toBe(true);
    expect((await raw(f.piotr)).some((m) => 'email' in m)).toBe(false);
  });
  it('refuses a reader without administer with 403 and records it; hides the project from a stranger with 404 and records nothing', async () => {
    const before = (await auditRows()).length;
    const refused = await as(f.piotr)
      .put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' })
      .expect(403);
    expect(refused.body.code).toBe('forbidden');
    await as(f.piotr).delete(`/projects/SEC/members/${f.anna.userId}`).expect(403);
    const hidden = await as(tom)
      .put(`/projects/SEC/members/${tom.userId}`, { role: 'Admin' })
      .expect(404);
    const missing = await as(tom)
      .put(`/projects/NOPE/members/${tom.userId}`, { role: 'Admin' })
      .expect(404);
    expect(hidden.body).toEqual(missing.body);
    await as(tom).get('/projects/SEC/members').expect(404);
    const entries = (await auditRows()).slice(before);
    expect(entries.map((e) => [e.action, e.outcome, e.actor_id, e.details])).toEqual([
      ['project_member_added', 'denied', f.piotr.userId, { projectId: sec, role: 'Viewer' }],
      ['project_member_removed', 'denied', f.piotr.userId, { projectId: sec, role: 'Admin' }],
    ]);
    expect(await bindingOf(tom)).toBeNull();
  });
  it('lets an organisation Admin administer a private project without a binding', async () => {
    await as(jan).put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(jan).delete(`/projects/SEC/members/${tom.userId}`).expect(204);
    const before = (await auditRows()).length;
    await as(jan).delete(`/projects/SEC/members/${tom.userId}`).expect(204); // nothing left: still 204
    expect((await auditRows()).length).toBe(before); // and nothing recorded
  });
  it.each([['an unknown id', '019aa0c0-0000-7000-8000-00000000dead']])(
    'answers 422 userId unknown for %s',
    async (_name, id) => {
      const response = await as(f.anna)
        .put(`/projects/SEC/members/${id}`, { role: 'Viewer' })
        .expect(422);
      expect(response.body.fields).toEqual({ userId: 'unknown' });
    },
  );
  it('answers 422 for a person without an organisation role, the same as an unknown one', async () => {
    const ada = await signInAs(f.app, 'ada@example.com', 'Ada');
    await rows(sql`delete from role_binding where principal_id = ${ada.userId}`);
    const response = await as(f.anna)
      .put(`/projects/SEC/members/${ada.userId}`, { role: 'Viewer' })
      .expect(422);
    expect(response.body.fields).toEqual({ userId: 'unknown' });
  });
  it('answers 422 for a disabled person, the same as an unknown one', async () => {
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    try {
      const response = await as(f.anna)
        .put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' })
        .expect(422);
      expect(response.body.fields).toEqual({ userId: 'unknown' });
    } finally {
      await rows(sql`update "user" set disabled_at = null where id = ${tom.userId}`);
    }
  });
  it('refuses a role that is not a project role, and an id that is not a uuid', async () => {
    expect(
      (await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Owner' }).expect(422))
        .body.fields,
    ).toEqual({ role: 'invalid_value' });
    await as(f.anna).put('/projects/SEC/members/not-a-uuid', { role: 'Viewer' }).expect(400);
  });
  it('allows removing the last explicit Admin: organisation Owners and Admins still administer it', async () => {
    await as(f.anna).delete(`/projects/SEC/members/${f.anna.userId}`).expect(204);
    await as(f.anna).put(`/projects/SEC/members/${f.anna.userId}`, { role: 'Admin' }).expect(200);
  });
  it('revokes the tokens limited to the project when a removal ends access, and only those', async () => {
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const limited = await tokenFor(f.app, tom, { scope: 'issues:write', projectIds: [sec] });
    const both = await tokenFor(f.app, tom, { projectIds: [sec, f.fleet.id] });
    const open = await tokenFor(f.app, tom);
    const before = (await auditRows('project_member_removed')).length;
    await as(f.anna).delete(`/projects/SEC/members/${tom.userId}`).expect(204);
    const revoked = await rows(
      sql<{
        id: string;
      }>`select id from api_token where user_id = ${tom.userId} and revoked_at is not null order by id`,
    );
    expect(revoked.map((t) => t.id).sort()).toEqual([limited.token.id, both.token.id].sort());
    expect(revoked.map((t) => t.id)).not.toContain(open.token.id);
    expect((await auditRows('project_member_removed')).slice(before).map((e) => e.details)).toEqual(
      [{ projectId: sec, role: 'Member', tokensRevoked: 2 }],
    );
  });
  it('revokes nothing when the person keeps access (an Admin, or an organisation project)', async () => {
    const janToken = await tokenFor(f.app, jan, { projectIds: [sec] });
    await as(f.anna).put(`/projects/SEC/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna).delete(`/projects/SEC/members/${jan.userId}`).expect(204);
    const piotrToken = await tokenFor(f.app, f.piotr, { projectIds: [f.fleet.id] });
    await as(f.anna).put(`/projects/FLT/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).delete(`/projects/FLT/members/${f.piotr.userId}`).expect(204);
    expect(
      await rows(
        sql`select 1 from api_token where id in (${janToken.token.id}, ${piotrToken.token.id}) and revoked_at is not null`,
      ),
    ).toEqual([]);
  });
  it('runs two Admins removing each other one after the other: the second is refused', async () => {
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
    const [a, b] = await Promise.all([
      as(tom).delete(`/projects/SEC/members/${f.piotr.userId}`),
      as(f.piotr).delete(`/projects/SEC/members/${tom.userId}`),
    ]);
    // The loser can no longer read the private project: 404, not recorded as a refusal.
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([204, 404]);
  });
  it('waits for a write of the person that holds their token and binding, then removes without a deadlock', async () => {
    // A write's stillActive holds the token row, then the binding row, for share. The removal must take the token rows before the binding (Global Constraints), or the two would deadlock.
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const token = await tokenFor(f.app, tom, { scope: 'issues:write', projectIds: [sec] });
    const db = connect(TEST_MIGRATION_URL);
    const write = await db.startTransaction().execute();
    try {
      await sql`select 1 from api_token where id = ${token.token.id} for share`.execute(write);
      const removal = as(f.anna)
        .delete(`/projects/SEC/members/${tom.userId}`)
        .then((r) => r.status);
      await untilWaiting(1); // the removal waits on the token row
      await sql`select 1 from role_binding where principal_id = ${tom.userId} and scope_id = ${sec}::uuid for share`.execute(
        write,
      );
      await write.commit().execute();
      expect(await removal).toBe(204);
    } finally {
      await db.destroy();
    }
    expect(await bindingOf(tom)).toBeNull();
    expect(
      (
        await one(
          sql<{
            revoked: boolean;
          }>`select revoked_at is not null as revoked from api_token where id = ${token.token.id}`,
        )
      ).revoked,
    ).toBe(true);
  });
  it('waits for a token create in flight, then revokes the token it created', async () => {
    // TokenService.create holds the person's user row for no key update for its whole transaction. The removal reads that row for share before it revokes (the lock order: user, token, binding), so a create in flight commits first and its token is revoked with the others; one that starts later finds the binding gone and is refused.
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const before = (await auditRows('project_member_removed')).length;
    const db = connect(TEST_MIGRATION_URL);
    const hold = await db.startTransaction().execute();
    let created: Promise<string> | undefined;
    let removal: Promise<number> | undefined;
    try {
      // Holds Tom's SEC binding, so the create stops in its live-binding check, after it has taken his user row.
      await sql`select 1 from role_binding where principal_id = ${tom.userId} and scope_id = ${sec}::uuid for update`.execute(
        hold,
      );
      created = tokenFor(f.app, tom, { projectIds: [sec] }).then((t) => t.token.id);
      await untilWaiting(1); // the create holds Tom's user row and waits on his binding
      removal = as(f.anna)
        .delete(`/projects/SEC/members/${tom.userId}`)
        .then((r) => r.status);
      await untilWaiting(2); // the removal waits on Tom's user row, behind the create
      await hold.commit().execute();
    } finally {
      await db.destroy();
    }
    const tokenId = await created;
    expect(await removal).toBe(204);
    expect(await bindingOf(tom)).toBeNull();
    expect(
      (
        await one(
          sql<{
            revoked: boolean;
          }>`select revoked_at is not null as revoked from api_token where id = ${tokenId}`,
        )
      ).revoked,
    ).toBe(true);
    expect((await auditRows('project_member_removed')).slice(before).map((e) => e.details)).toEqual(
      [{ projectId: sec, role: 'Member', tokensRevoked: 1 }],
    );
    // Now that the binding is gone, a new create limited to SEC is refused like an unknown project.
    const refused = await as(tom)
      .post('/tokens', {
        name: 'Assistant',
        scope: 'issues:read',
        expiresInDays: 30,
        projectIds: [sec],
      })
      .expect(422);
    expect(refused.body.fields).toEqual({ projectIds: 'not_found' });
  });
  it('waits for an organisation role change in flight, and revokes by the role it committed', async () => {
    // Jan, an organisation Admin with a binding in SEC, is demoted to Member while an Admin removes that binding. The removal waits on the organisation row, then reads Member: the removal ends his access, so his token limited to SEC is revoked.
    await as(f.anna).put(`/projects/SEC/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    const token = await tokenFor(f.app, jan, { projectIds: [sec] });
    const db = connect(TEST_MIGRATION_URL);
    const change = await db.startTransaction().execute();
    try {
      await sql`select id from organisation for no key update`.execute(change);
      await sql`update role_binding set role = 'Member' where principal_id = ${jan.userId} and scope_type = 'organisation'`.execute(
        change,
      );
      const removal = as(f.anna)
        .delete(`/projects/SEC/members/${jan.userId}`)
        .then((r) => r.status);
      await untilWaiting(1); // the removal waits on the organisation row
      await change.commit().execute();
      expect(await removal).toBe(204);
    } finally {
      await db.destroy();
      await rows(
        sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
      );
    }
    expect(
      (
        await one(
          sql<{
            revoked: boolean;
          }>`select revoked_at is not null as revoked from api_token where id = ${token.token.id}`,
        )
      ).revoked,
    ).toBe(true);
  });
  it("decides the email in a PUT answer by the caller's live role, not the one the request started with", async () => {
    // Jan, an organisation Admin with an explicit SEC Admin binding, is demoted to organisation Member while his PUT waits on the organisation row. The binding still lets him administer SEC, but the answer must not carry the email (decision 35).
    await as(f.anna).put(`/projects/SEC/members/${jan.userId}`, { role: 'Admin' }).expect(200);
    const db = connect(TEST_MIGRATION_URL);
    const change = await db.startTransaction().execute();
    try {
      await sql`select id from organisation for no key update`.execute(change);
      await sql`update role_binding set role = 'Member' where principal_id = ${jan.userId} and scope_type = 'organisation'`.execute(
        change,
      );
      const put = as(jan)
        .put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' })
        .then((r) => r);
      await untilWaiting(1); // the guard has read Jan as an organisation Admin; the PUT waits on the organisation row
      await change.commit().execute();
      const answer = await put;
      expect(answer.status).toBe(200);
      expect(answer.body).not.toHaveProperty('email');
      expect(projectMemberSchema.parse(answer.body)).toMatchObject({ role: 'Viewer' });
    } finally {
      await db.destroy();
      await rows(
        sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
      );
    }
  });
});

// The Ideas board's own rule (Ideas design, "Permissions and visibility"): anyone on the board (`plan` on it) adds and removes a Member binding; anything that makes, changes or removes another role stays `administer`, as everywhere. Only on a project of kind ideas.
describe('members of the Ideas board', () => {
  let f: Fleet;
  let tom: Person; // an organisation Member, not on the board
  let maja: Person; // an organisation Member, not on the board
  let board: string;
  const as = (who: Person) => client(f.app, who);
  const roleOf = async (who: Person) =>
    (
      await rows(
        sql<{
          role: string;
        }>`select role from role_binding where principal_id = ${who.userId} and scope_id = ${board}::uuid`,
      )
    )[0]?.role ?? null;

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    board = (
      await as(f.anna)
        .post('/projects', {
          key: 'IDEA',
          name: 'Ideas',
          template: 'simple',
          visibility: 'organisation_read',
        })
        .expect(201)
    ).body.id;
    // The kind is the template's to set (task 1.4); written here so this rule is tested on its own.
    await rows(sql`update project set kind = 'ideas' where id = ${board}::uuid`);
    // Piotr, an organisation Member, is on the board.
    await as(f.anna)
      .put(`/projects/IDEA/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
  });
  afterAll(() => f?.app.close());

  it('lets someone on the board add a person as a Member and remove them, each recorded as theirs', async () => {
    const before = (await auditRows()).length;
    const added = await as(f.piotr)
      .put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' })
      .expect(200);
    expect(projectMemberSchema.parse(added.body)).toMatchObject({
      person: { name: 'Tom R.' },
      role: 'Member',
    });
    expect(await roleOf(tom)).toBe('Member');
    await as(f.piotr).delete(`/projects/IDEA/members/${tom.userId}`).expect(204);
    expect(await roleOf(tom)).toBeNull();
    const entries = (await auditRows()).slice(before);
    expect(entries.map((e) => [e.action, e.outcome, e.actor_id, e.target_id])).toEqual([
      ['project_member_added', 'success', f.piotr.userId, tom.userId],
      ['project_member_removed', 'success', f.piotr.userId, tom.userId],
    ]);
  });
  it.each([
    ['make an Admin', 'Admin', null],
    ['make a Viewer', 'Viewer', null],
    ['raise a Member to Admin', 'Admin', 'Member'],
  ] as const)(
    'refuses someone on the board who tries to %s: 403, one entry, nothing changed',
    async (_name, role, from) => {
      if (from)
        await as(f.anna).put(`/projects/IDEA/members/${maja.userId}`, { role: from }).expect(200);
      const before = (await auditRows()).length;
      const refused = await as(f.piotr)
        .put(`/projects/IDEA/members/${maja.userId}`, { role })
        .expect(403);
      expect(refused.body.code).toBe('forbidden');
      const entries = (await auditRows()).slice(before);
      expect(entries.map((e) => [e.action, e.outcome, e.actor_id])).toEqual([
        [from ? 'project_member_role_changed' : 'project_member_added', 'denied', f.piotr.userId],
      ]);
      expect(await roleOf(maja)).toBe(from);
      if (from) await as(f.anna).delete(`/projects/IDEA/members/${maja.userId}`).expect(204);
    },
  );
  it("refuses someone on the board who removes an Admin's binding", async () => {
    const before = (await auditRows()).length;
    await as(f.piotr).delete(`/projects/IDEA/members/${f.anna.userId}`).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome])).toEqual([
      ['project_member_removed', 'denied'],
    ]);
    expect(await roleOf(f.anna)).toBe('Admin');
  });
  it('refuses a reader who is not on the board: 403, one entry; they still read the members', async () => {
    const before = (await auditRows()).length;
    await as(tom).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' }).expect(403);
    await as(tom).delete(`/projects/IDEA/members/${f.piotr.userId}`).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.actor_id])).toEqual(
      [
        ['project_member_added', 'denied', tom.userId],
        ['project_member_removed', 'denied', tom.userId],
      ],
    );
    expect(await roleOf(tom)).toBeNull();
    await as(tom).get('/projects/IDEA/members').expect(200);
  });
  it('keeps administer for every member change of a delivery project, whoever plans there', async () => {
    // Piotr plans in FLT (an organisation project), yet adds nobody there.
    await as(f.piotr).put(`/projects/FLT/members/${tom.userId}`, { role: 'Member' }).expect(403);
  });
  it('hides the board from someone who cannot read it: 404, nothing recorded', async () => {
    await rows(sql`update project set visibility = 'private' where id = ${board}::uuid`);
    try {
      const before = (await auditRows()).length;
      await as(tom).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' }).expect(404);
      expect((await auditRows()).length).toBe(before);
    } finally {
      await rows(
        sql`update project set visibility = 'organisation_read' where id = ${board}::uuid`,
      );
    }
  });
});
