import { type HttpException, Logger } from '@nestjs/common';
import { historyPageSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { IssueService } from '../src/issues/issue.service.js';
import { ProjectService } from '../src/projects/project.service.js';
import { newTokenSecret } from '../src/tokens/token-secret.js';
import { TokenService } from '../src/tokens/token.service.js';
import { signInAs } from './support/auth.js';
import { eventRows, one, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';

// Inserted as the migration role, so the test chooses the times, which the application role's grants never allow.
async function plant(
  userId: string,
  fields: {
    revoked?: boolean;
    expired?: boolean;
    scope?: 'issues:read' | 'issues:write';
    projects?: string[] | null;
  } = {},
): Promise<{ id: string; secret: string }> {
  const { secret, prefix, hash } = newTokenSecret();
  // Times from the database clock only, the one `authenticate` compares with.
  const { id } = await one(sql<{ id: string }>`
    insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, project_ids, created_at, expires_at, revoked_at)
    select o.id, ${userId}::uuid, 'Planted', ${hash}, ${prefix}, ${fields.scope ?? 'issues:write'}, ${fields.projects ?? null}::uuid[],
      now() - interval '1 day',
      case when ${fields.expired ?? false} then now() - interval '1 second' else now() + interval '30 days' end,
      case when ${fields.revoked ?? false} then now() end
    from organisation o returning id`);
  return { id, secret };
}

describe('finding a live token', () => {
  let f: Fleet;
  let tokens: TokenService;
  beforeAll(async () => {
    f = await startFleet();
    tokens = f.app.get(TokenService);
  });
  afterAll(() => f.app.close());

  it('finds only a live token of an active person', async () => {
    const live = await plant(f.anna.userId, { projects: ['019aa0c0-0000-7000-8000-0000000000f1'] });
    expect(await tokens.authenticate(live.secret)).toEqual({
      tokenId: live.id,
      userId: f.anna.userId,
      scope: 'issues:write',
      projectIds: ['019aa0c0-0000-7000-8000-0000000000f1'],
      // startFleet() creates FLT through the API, so Anna also holds FLT's creator binding.
      bindings: expect.arrayContaining([
        expect.objectContaining({ scopeType: 'organisation', role: 'Owner' }),
      ]),
    });
    const revoked = await plant(f.anna.userId, { revoked: true });
    const expired = await plant(f.anna.userId, { expired: true });
    for (const secret of [revoked.secret, expired.secret, `wilco_${'0'.repeat(64)}`, 'not a token'])
      expect(await tokens.authenticate(secret)).toBeNull();
  });
  it('finds nothing for a person who is disabled, and their token again once enabled', async () => {
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const token = await plant(jan.userId);
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    expect(await tokens.authenticate(token.secret)).toBeNull();
    await rows(sql`update "user" set disabled_at = null where id = ${jan.userId}`);
    // Enabling restores nothing a disable revoked (Task 5); a token that was never revoked works again.
    expect(await tokens.authenticate(token.secret)).not.toBeNull();
  });
  it('answers a token whose owner lost every role with no bindings', async () => {
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    const token = await plant(tom.userId);
    await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
    expect(await tokens.authenticate(token.secret)).toMatchObject({
      userId: tom.userId,
      bindings: [],
    });
  });
  it('stamps the last use at most once a minute', async () => {
    const token = await plant(f.anna.userId);
    const lastUsed = async () =>
      (
        await one(
          sql<{ at: Date | null }>`select last_used_at as at from api_token where id = ${token.id}`,
        )
      ).at;
    expect(await lastUsed()).toBeNull();
    await tokens.touch(token.id);
    const first = await lastUsed();
    expect(first).not.toBeNull();
    await tokens.touch(token.id);
    expect(await lastUsed()).toEqual(first);
    await rows(
      sql`update api_token set last_used_at = now() - interval '2 minutes' where id = ${token.id}`,
    );
    await tokens.touch(token.id);
    expect((await lastUsed())!.getTime()).toBeGreaterThan(first!.getTime() - 1);
  });
  it('never throws from touch, and logs the token id and the error code only', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      await expect(tokens.touch('not-a-uuid')).resolves.toBeUndefined();
      // 22P02: invalid_text_representation, the uuid column refusing the id.
      expect(warn.mock.calls).toEqual([
        [{ msg: 'token touch failed', tokenId: 'not-a-uuid', code: '22P02' }],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  const forbidden = {
    statusCode: 403,
    code: 'forbidden',
    message: 'You are not allowed to do this.',
  };
  const answer = (run: () => Promise<unknown>) =>
    run().then(
      () => 'answered',
      (error: HttpException) => error.getResponse(),
    );
  // An Owner's ability over a token caller, so that the only reason left to refuse is what the command reads from the database.
  const tokenAccess = async (
    userId: string,
    tokenId: string,
    clientName: string | null = null,
  ): Promise<Access> => {
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const bindings: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }];
    const caller: Caller = {
      userId,
      credential: { kind: 'token', id: tokenId, scope: 'issues:write', projectIds: null },
      via: 'mcp',
      ip: null,
      userAgent: 'probe-agent/1',
      requestId: await uuidv7(),
      clientName,
    };
    return { caller, ability: defineAbilityFor(caller, bindings), bindings };
  };

  it('writes the token, the channel and the client name into history', async () => {
    const token = await plant(f.anna.userId);
    const access = await tokenAccess(f.anna.userId, token.id, 'Claude Code');
    const { issue } = await f.app
      .get(IssueService)
      .create(access, 'FLT', { title: 'From an assistant' });
    expect(await eventRows(issue.id)).toEqual([
      expect.objectContaining({
        actor_id: f.anna.userId,
        via: 'mcp',
        credential_kind: 'token',
        credential_id: token.id,
        client_name: 'Claude Code',
        request_id: access.caller.requestId,
      }),
    ]);
    const page = historyPageSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${issue.key}/history`).expect(200)).body,
    );
    expect(page.items[0]).toMatchObject({
      via: 'mcp',
      clientName: 'Claude Code',
      actor: { id: f.anna.userId },
    });
  });
  it('writes the client name on every row of a command, an edit of two fields and a move with a resolution', async () => {
    const token = await plant(f.anna.userId);
    const access = await tokenAccess(f.anna.userId, token.id, 'Claude Code');
    const service = f.app.get(IssueService);
    const { issue } = await service.create(access, 'FLT', { title: 'Two fields' });
    await service.update(access, issue.key, {
      version: 1,
      title: 'Two fields, edited',
      priority: 'high',
    });
    await service.transition(access, issue.key, {
      version: 2,
      toStatusId: f.status('Closed').id,
      resolution: 'Duplicate',
    });
    const written = await eventRows(issue.id);
    expect(written.map((row) => [row.kind, row.field_key])).toEqual([
      ['created', null],
      ['field_changed', 'title'],
      ['field_changed', 'priority'],
      ['transitioned', 'status'],
      ['field_changed', 'resolution'],
    ]);
    for (const row of written)
      expect(row).toMatchObject({
        via: 'mcp',
        credential_kind: 'token',
        credential_id: token.id,
        client_name: 'Claude Code',
      });
  });
  it.each([
    ['revoked', sql`revoked_at = now()`],
    ['expired', sql`expires_at = created_at + interval '1 second'`],
  ])('refuses every command once its token is %s, with nothing written', async (_state, ended) => {
    const token = await plant(f.anna.userId);
    const access = await tokenAccess(f.anna.userId, token.id);
    const service = f.app.get(IssueService);
    const { issue } = await service.create(access, 'FLT', { title: 'Before the end' });
    await rows(sql`update api_token set ${ended} where id = ${token.id}`);
    const before = (await eventRows()).length;
    expect(await answer(() => service.create(access, 'FLT', { title: 'Too late' }))).toEqual(
      forbidden,
    );
    expect(
      await answer(() => service.update(access, issue.key, { version: 1, title: 'Too late' })),
    ).toEqual(forbidden);
    expect(
      await answer(() =>
        service.transition(access, issue.key, {
          version: 1,
          toStatusId: f.status('In progress').id,
        }),
      ),
    ).toEqual(forbidden);
    expect(
      await answer(() =>
        f.app.get(ProjectService).create(access, { key: 'LATE', name: 'Late', template: 'simple' }),
      ),
    ).toEqual(forbidden);
    expect((await eventRows()).length).toBe(before);
  });
  it("refuses a command whose caller carries another person's live token", async () => {
    const jan = await signInAs(f.app, 'jan.other@example.com', 'Jan O.');
    const jansToken = await plant(jan.userId);
    const access = await tokenAccess(f.anna.userId, jansToken.id);
    const before = (await eventRows()).length;
    expect(
      await answer(() => f.app.get(IssueService).create(access, 'FLT', { title: 'Borrowed' })),
    ).toEqual(forbidden);
    expect((await eventRows()).length).toBe(before);
  });
});
