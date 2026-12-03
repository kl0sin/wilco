import { createHash } from 'node:crypto';
import type { HttpException } from '@nestjs/common';
import {
  type CreateToken,
  createdTokenSchema,
  tokenListSchema,
  tokenSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { TokenService } from '../src/tokens/token.service.js';
import { signInAs } from './support/auth.js';
import { TEST_MIGRATION_URL, auditRows, connect, one, rows } from './support/db.js';
import { TEST_ORIGIN } from './support/env.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';

const SECRET = /^wilco_[0-9a-f]{64}$/;
const body = (fields: Partial<CreateToken> = {}): CreateToken => ({
  name: 'Claude Code on laptop',
  scope: 'issues:read',
  expiresInDays: 90,
  ...fields,
});

describe('personal tokens', () => {
  let f: Fleet;
  const create = (fields: Partial<CreateToken> = {}, who = f.anna) =>
    client(f.app, who).post('/tokens', body(fields));
  const list = async (who = f.anna) =>
    tokenListSchema.parse((await client(f.app, who).get('/tokens').expect(200)).body);
  const revoke = (id: string, who = f.anna) => client(f.app, who).post(`/tokens/${id}/revoke`);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('shows the secret once, never stores or lists it', async () => {
    const response = await create().expect(201);
    expect(response.headers['cache-control']).toBe('no-store');
    const created = createdTokenSchema.parse(response.body);
    expect(created.secret).toMatch(SECRET);
    expect(created.token).toMatchObject({
      name: 'Claude Code on laptop',
      scope: 'issues:read',
      prefix: created.secret.slice(0, 14),
      projects: null,
      hiddenProjects: 0,
      lastUsedAt: null,
      lastClient: null,
      revokedAt: null,
      kind: 'token',
      clientName: null,
    });
    expect(Date.parse(created.token.expiresAt) - Date.parse(created.token.createdAt)).toBe(
      90 * 86_400_000,
    );
    const stored = await one(
      sql<{
        hash: Buffer;
        row: string;
      }>`select secret_hash as hash, row_to_json(t)::text as row from api_token t where id = ${created.token.id}`,
    );
    expect(stored.hash.equals(createHash('sha256').update(created.secret).digest())).toBe(true);
    expect(stored.row).not.toContain(created.secret.slice(6));
    const listed = await client(f.app, f.anna).get('/tokens').expect(200);
    expect(listed.text).not.toContain(created.secret.slice(6));
    expect(tokenListSchema.parse(listed.body)).toMatchObject({
      mcpUrl: 'http://localhost:3000/mcp',
      oauthUrl: 'http://localhost:3000/mcp/oauth',
      public: false,
      mcpbUrl: 'http://localhost:3000/connect/wilco.mcpb',
      items: [created.token],
    });
  });
  it('records the creation without the name or the secret', async () => {
    const created = createdTokenSchema.parse(
      (
        await create({
          name: 'Codex, Fleet only',
          scope: 'issues:write',
          projectIds: [f.fleet.id],
        }).expect(201)
      ).body,
    );
    const entry = (await auditRows('token_created')).at(-1);
    expect(entry).toMatchObject({
      actor_id: f.anna.userId,
      via: 'web',
      credential_kind: 'session',
      target_type: 'token',
      target_id: created.token.id,
      outcome: 'success',
      details: {
        scope: 'issues:write',
        projectIds: [f.fleet.id],
        expiresAt: created.token.expiresAt,
      },
    });
    expect(JSON.stringify(entry)).not.toMatch(/Codex|wilco_/);
  });
  it.each([
    ['a blank name', { name: '   ' }, { name: 'too_small' }],
    ['a name of 101 characters', { name: 'x'.repeat(101) }, { name: 'too_big' }],
    ['a NUL in the name', { name: 'a\u0000b' }, { name: 'invalid_format' }],
    ['a lone surrogate in the name', { name: 'a\uD800' }, { name: 'invalid_format' }],
    ['an unknown scope', { scope: 'issues:admin' as never }, { scope: 'invalid_value' }],
    ['no expiry', { expiresInDays: undefined as never }, { expiresInDays: 'invalid_type' }],
    ['an expiry of 0 days', { expiresInDays: 0 }, { expiresInDays: 'too_small' }],
    ['an expiry of 367 days', { expiresInDays: 367 }, { expiresInDays: 'too_big' }],
    ['an expiry of 1.5 days', { expiresInDays: 1.5 }, { expiresInDays: 'invalid_type' }],
    ['an empty project list', { projectIds: [] }, { projectIds: 'too_small' }],
    ['a project id that is no UUID', { projectIds: ['FLT'] }, { 'projectIds.0': 'invalid_format' }],
    [
      'a key the contract does not know',
      { colour: 'red' } as never,
      { colour: 'unrecognized_keys' },
    ],
  ])('refuses %s', async (_name, fields, expected) => {
    const before = (await auditRows('token_created')).length;
    const response = await create(fields).expect(422);
    expect(response.body).toMatchObject({ code: 'validation_failed', fields: expected });
    expect((await auditRows('token_created')).length).toBe(before);
  });
  it('refuses a project the person cannot see, and one that does not exist, without saying which', async () => {
    await rows(
      sql`insert into project (org_id, key, name, visibility, created_by) select o.id, 'SEC', 'Secret', 'private', ${f.anna.userId}::uuid from organisation o`,
    );
    const secret = (await one(sql<{ id: string }>`select id from project where key = 'SEC'`)).id;
    for (const projectIds of [[f.fleet.id, secret], [await uuidv7()]]) {
      const response = await create({ projectIds }, f.piotr).expect(422);
      expect(response.body).toEqual({
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { projectIds: 'not_found' },
      });
    }
    const created = createdTokenSchema.parse(
      (await create({ projectIds: [f.fleet.id, f.fleet.id] }, f.piotr).expect(201)).body,
    );
    expect(created.token.projects).toEqual([{ id: f.fleet.id, key: 'FLT', name: 'Fleet' }]);
  });
  it('counts a limited project the owner can no longer see, and never names it', async () => {
    await rows(
      sql`insert into project (org_id, key, name, created_by) select o.id, 'OPS', 'Operations', ${f.anna.userId}::uuid from organisation o`,
    );
    const ops = (await one(sql<{ id: string }>`select id from project where key = 'OPS'`)).id;
    const created = createdTokenSchema.parse(
      (await create({ name: 'Ops only', projectIds: [ops, f.fleet.id] }, f.piotr).expect(201)).body,
    );
    await rows(sql`update project set visibility = 'private' where id = ${ops}`);
    const row = (await list(f.piotr)).items.find((item) => item.id === created.token.id);
    expect(row).toMatchObject({ projects: [{ key: 'FLT' }], hiddenProjects: 1 });
    expect(JSON.stringify(row)).not.toMatch(/OPS|Operations/);
  });
  it('stops at 20 active tokens, and takes one again after a revoke', async () => {
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const made = await Promise.all(
      Array.from({ length: 21 }, (_, i) => create({ name: `Assistant ${i}` }, jan)),
    );
    expect(made.map((response) => response.status).sort((a, b) => a - b)).toEqual([
      ...Array(20).fill(201),
      409,
    ]);
    expect(made.find((response) => response.status === 409)?.body).toEqual({
      statusCode: 409,
      code: 'token_limit_reached',
      message: 'You have 20 active tokens. Revoke one to create another.',
    });
    const first = createdTokenSchema.parse(made.find((response) => response.status === 201)!.body);
    await revoke(first.token.id, jan).expect(200);
    await create({ name: 'Assistant 21' }, jan).expect(201);
  });
  it("lists the person's own tokens, newest first, and ended ones for 30 days", async () => {
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    const a = createdTokenSchema.parse((await create({ name: 'A' }, tom).expect(201)).body);
    const b = createdTokenSchema.parse((await create({ name: 'B' }, tom).expect(201)).body);
    const c = createdTokenSchema.parse((await create({ name: 'C' }, tom).expect(201)).body);
    const d = createdTokenSchema.parse((await create({ name: 'D' }, tom).expect(201)).body);
    // D expired 31 days ago and was never revoked: the window counts from whichever end came first.
    await rows(
      sql`update api_token set created_at = now() - interval '60 days', expires_at = now() - interval '31 days' where id = ${d.token.id}`,
    );
    await rows(
      sql`update api_token set revoked_at = now() - interval '31 days', created_at = now() - interval '40 days', expires_at = now() + interval '10 days' where id = ${a.token.id}`,
    );
    await rows(
      sql`update api_token set created_at = now() - interval '35 days', expires_at = now() - interval '29 days' where id = ${b.token.id}`,
    );
    expect((await list(tom)).items.map((item) => item.name)).toEqual(['C', 'B']);
    expect((await list(f.anna)).items.map((item) => item.id)).not.toContain(c.token.id);
  });
  it('revokes once, records it once, and answers the same afterwards', async () => {
    const created = createdTokenSchema.parse(
      (await create({ name: 'Revoke me' }).expect(201)).body,
    );
    const before = (await auditRows('token_revoked')).length;
    const [first, second] = await Promise.all([revoke(created.token.id), revoke(created.token.id)]);
    expect([first?.status, second?.status]).toEqual([200, 200]);
    expect(tokenSchema.parse(first?.body).revokedAt).not.toBeNull();
    expect(second?.body).toEqual(first?.body);
    const entries = (await auditRows('token_revoked')).slice(before);
    expect(entries.map((entry) => [entry.target_id, entry.details])).toEqual([
      [created.token.id, { reason: 'by_owner' }],
    ]);
  });
  it('answers an expired token as it is, without revoking or recording it', async () => {
    const created = createdTokenSchema.parse((await create({ name: 'Expired' }).expect(201)).body);
    await rows(
      sql`update api_token set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = ${created.token.id}`,
    );
    const before = (await auditRows('token_revoked')).length;
    expect(
      tokenSchema.parse((await revoke(created.token.id).expect(200)).body).revokedAt,
    ).toBeNull();
    expect((await auditRows('token_revoked')).length).toBe(before);
  });
  it("answers another person's token and a missing one alike", async () => {
    const created = createdTokenSchema.parse((await create({ name: 'Mine' }).expect(201)).body);
    const notFound = { statusCode: 404, code: 'token_not_found', message: 'Token not found' };
    await revoke(created.token.id, f.piotr).expect(404, notFound);
    await revoke(await uuidv7(), f.piotr).expect(404, notFound);
    expect((await revoke('not-a-uuid').expect(400)).body.code).toBe('invalid_request');
    expect((await list()).items.find((item) => item.id === created.token.id)?.revokedAt).toBeNull();
  });
  it("takes no bearer on /api/v1 and wants wilco's Origin for a change", async () => {
    const created = createdTokenSchema.parse((await create({ name: 'Bearer' }).expect(201)).body);
    for (const call of [
      request(f.app.getHttpServer()).get('/api/v1/tokens'),
      request(f.app.getHttpServer()).post('/api/v1/tokens').set('Origin', TEST_ORIGIN).send(body()),
      request(f.app.getHttpServer()).get('/api/v1/projects'),
    ])
      expect(
        (await call.set('Authorization', `Bearer ${created.secret}`).expect(401)).body.code,
      ).toBe('unauthenticated');
    await request(f.app.getHttpServer())
      .post('/api/v1/tokens')
      .set('Cookie', f.anna.cookie)
      .send(body())
      .expect(403);
  });
  // A session caller with a Member's ability, as the guard built it before a disable. Each case signs in a person of its own, so no other test meets a disabled one.
  const guardedAccess = async (email: string, name: string): Promise<Access> => {
    const person = await signInAs(f.app, email, name);
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const bindings: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Member' }];
    const caller: Caller = {
      userId: person.userId,
      credential: { kind: 'session', id: await uuidv7() },
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: await uuidv7(),
      clientName: null,
    };
    return { caller, ability: defineAbilityFor(caller, bindings), bindings };
  };
  const written = async (userId: string) =>
    [
      (await rows(sql`select 1 from api_token where user_id = ${userId}`)).length,
      (await auditRows('token_created')).length,
    ] as const;
  const attempt = (access: Access) =>
    f.app
      .get(TokenService)
      .create(access, body({ name: 'Too late' }))
      .then(
        () => 'answered',
        (error: HttpException) => error.getResponse(),
      );
  const FORBIDDEN = {
    statusCode: 403,
    code: 'forbidden',
    message: 'You are not allowed to do this.',
  };

  it('refuses a person disabled after the guard let the request in, with nothing written', async () => {
    const access = await guardedAccess('ola@example.com', 'Ola K.');
    await rows(sql`update "user" set disabled_at = now() where id = ${access.caller.userId}`);
    const before = await written(access.caller.userId);
    expect(await attempt(access)).toEqual(FORBIDDEN);
    expect(await written(access.caller.userId)).toEqual(before);
  });
  it('waits for a disable that is being written, then refuses, with nothing written', async () => {
    const access = await guardedAccess('ewa@example.com', 'Ewa W.');
    const userId = access.caller.userId;
    const before = await written(userId);
    const db = connect(TEST_MIGRATION_URL);
    try {
      // Wrapped in an object: a promise returned as it is would be awaited before the commit, while the create waits for that commit.
      const { pending } = await db.transaction().execute(async (trx) => {
        await sql`update "user" set disabled_at = now() where id = ${userId}`.execute(trx);
        const pending = attempt(access);
        await vi.waitFor(
          async () => {
            const waiting = await one(
              sql<{
                n: number;
              }>`select count(distinct pid)::int as n from pg_locks where not granted and pid in (select pid from pg_stat_activity where datname = current_database())`,
            );
            expect(waiting.n).toBe(1);
          },
          { timeout: 5000, interval: 20 },
        );
        return { pending };
      });
      expect(await pending).toEqual(FORBIDDEN);
    } finally {
      await db.destroy();
    }
    expect(await written(userId)).toEqual(before);
  });
  it('refuses a project limit whose binding was removed after the guard let the request in, with nothing written', async () => {
    const person = await guardedAccess('kasia@example.com', 'Kasia N.');
    const userId = person.caller.userId;
    const { id: hidden, org_id: org } = await one(
      sql<{
        id: string;
        org_id: string;
      }>`insert into project (org_id, key, name, visibility, created_by)
        select o.id, 'HID', 'Hidden', 'private', ${f.anna.userId}::uuid from organisation o returning id, org_id`,
    );
    const bindings: CallerBinding[] = [
      ...person.bindings,
      { scopeType: 'project', scopeId: hidden, role: 'Viewer' },
    ];
    const access = { ...person, ability: defineAbilityFor(person.caller, bindings), bindings };
    await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
      values (${org}, 'user', ${userId}, 'project', ${hidden}, 'Viewer')`);
    const limited = body({ name: 'Hidden only', projectIds: [hidden] });
    // The control: while the binding is there, the same snapshot creates the token.
    await f.app.get(TokenService).create(access, limited);
    // The removal commits while the request is in flight: the create must not trust the snapshot's binding.
    await rows(
      sql`delete from role_binding where principal_id = ${userId} and scope_type = 'project'`,
    );
    const before = await written(userId);
    expect(
      await f.app
        .get(TokenService)
        .create(access, limited)
        .then(
          () => 'answered',
          (error: HttpException) => error.getResponse(),
        ),
    ).toEqual(FORBIDDEN);
    expect(await written(userId)).toEqual(before);
  });
});
