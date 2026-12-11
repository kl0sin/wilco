import { Logger } from '@nestjs/common';
import { createdTokenSchema, projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import {
  auditRows,
  connect,
  eventRows,
  one,
  rows,
  TEST_MIGRATION_URL,
  WRITE_WAITING,
} from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, LIST_TOOLS, mcpClient, mcpPost, tokenFor } from './support/mcp.js';

describe('MCP security', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sign-in loop' });
  });
  afterAll(() => f?.app.close());

  it('never writes a secret into a log line or an error body', async () => {
    const logged: unknown[] = [];
    const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
      vi
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void logged.push(args)),
    );
    const written: string[] = [];
    const out = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk) => (written.push(String(chunk)), true));
    const err = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation((chunk) => (written.push(String(chunk)), true));
    try {
      const created = await client(f.app, f.anna)
        .post('/tokens', { name: 'Leak check', scope: 'issues:read', expiresInDays: 7 })
        .expect(201);
      const { secret, token } = createdTokenSchema.parse(created.body);
      const hex = secret.slice(6);
      const bodies: string[] = [];
      bodies.push((await client(f.app, f.anna).get('/tokens').expect(200)).text);
      const mcp = await mcpClient(f.app, secret, 'modern');
      bodies.push(JSON.stringify(await callTool(mcp, 'get_issue', { key: 'FLT-999' })));
      bodies.push(
        JSON.stringify(
          await callTool(mcp, 'search_issues', {
            cursor: Buffer.from(secret).toString('base64url'),
          }),
        ),
      );
      await expect(
        mcp.callTool({ name: 'create_issue', arguments: { project: 'FLT', title: 'x' } }),
      ).rejects.toThrow(/Tool create_issue not found/);
      await mcp.close();
      // The secret in a bad bearer, in the path, in the query string, and on the REST side.
      bodies.push(
        (
          await mcpPost(f.app)
            .set('Authorization', `Bearer ${secret}x`)
            .send(LIST_TOOLS)
            .expect(401)
        ).text,
      );
      bodies.push(
        (
          await mcpPost(f.app)
            .set('Authorization', `Bearer ${secret.toUpperCase()}`)
            .send(LIST_TOOLS)
            .expect(401)
        ).text,
      );
      bodies.push(
        (
          await mcpPost(f.app, `/mcp/${secret}`)
            .set('Authorization', `Bearer ${secret}`)
            .send(LIST_TOOLS)
            .expect(404)
        ).text,
      );
      bodies.push(
        (await mcpPost(f.app, `/mcp?access_token=${secret}`).send(LIST_TOOLS).expect(401)).text,
      );
      bodies.push(
        (await request(f.app.getHttpServer()).get(`/api/v1/${secret}`).set('Cookie', f.anna.cookie))
          .text,
      );
      bodies.push(
        (
          await request(f.app.getHttpServer())
            .get('/api/v1/projects')
            .set('Authorization', `Bearer ${secret}`)
            .expect(401)
        ).text,
      );
      bodies.push(
        (await client(f.app, f.anna).post(`/tokens/${token.id}/revoke`).expect(200)).text,
      );
      bodies.push(
        (await mcpPost(f.app).set('Authorization', `Bearer ${secret}`).send(LIST_TOOLS).expect(401))
          .text,
      );
      expect(bodies.filter((body) => body.includes(hex))).toEqual([]);
      // The capture works: the request log line names the token by its id.
      expect(JSON.stringify(logged)).toContain(token.id);
      expect(JSON.stringify(logged)).not.toContain(hex);
      expect(written.join('')).not.toContain(hex);
      expect(JSON.stringify(await auditRows())).not.toContain(hex);
      expect(JSON.stringify(await rows(sql`select * from api_token`))).not.toContain(hex);
    } finally {
      for (const spy of [...spies, out, err]) spy.mockRestore();
    }
  });
  it('refuses a write tool to a read token, and writes nothing', async () => {
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:read' })).secret,
      'legacy',
    );
    try {
      const before = (await eventRows()).length;
      for (const name of [
        'create_issue',
        'update_issue',
        'transition_issue',
        'move_issues_to_sprint',
        'start_issue',
        'add_comment',
        'edit_comment',
        'delete_comment',
        'delete_issue',
        'link_issues',
        'unlink_issues',
        'post_status_update',
      ])
        await expect(
          mcp.callTool({
            name,
            arguments: {
              project: 'FLT',
              key: 'FLT-1',
              version: 1,
              title: 'x',
              to: 'Done',
              keys: ['FLT-1'],
              sprint: 'backlog',
              id: 'not-a-comment',
              body: 'x',
            },
          }),
        ).rejects.toThrow(new RegExp(`Tool ${name} not found`));
      expect((await eventRows()).length).toBe(before);
    } finally {
      await mcp.close();
    }
  });
  it('stops every token of a person who is disabled', async () => {
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const tokens = [
      await tokenFor(f.app, jan),
      await tokenFor(f.app, jan, { scope: 'issues:write' }),
    ];
    for (const token of tokens)
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${token.secret}`)
        .send(LIST_TOOLS)
        .expect(200);
    await client(f.app, f.anna).post(`/users/${jan.userId}/disable`).expect(200);
    for (const token of tokens)
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${token.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
    await client(f.app, f.anna).post(`/users/${jan.userId}/enable`).expect(200);
    for (const token of tokens)
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${token.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
  });
  it('drops a project the owner lost from a limited token without a word', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' })
      .expect(201);
    await client(f.app, f.anna).post('/projects/OPS/issues', { title: 'Rotate keys' }).expect(201);
    const ops = projectDetailSchema.parse(
      (await client(f.app, f.anna).get('/projects/OPS').expect(200)).body,
    );
    const secret = (await tokenFor(f.app, f.piotr, { projectIds: [ops.id] })).secret;
    const mcp = await mcpClient(f.app, secret, 'modern');
    try {
      expect((await callTool(mcp, 'get_issue', { key: 'OPS-1' })).isError).toBe(false);
      expect(mcp.getInstructions()).toContain(
        'It reaches only these projects and their own ideas: OPS.',
      );
      await rows(sql`update project set visibility = 'private' where key = 'OPS'`);
      // The instructions of the next connection do not name the lost project either.
      const again = await mcpClient(f.app, secret, 'legacy');
      expect(again.getInstructions()).toContain('It reaches no project Piotr can see now.');
      expect(again.getInstructions()).not.toContain('OPS');
      await again.close();
      expect((await callTool(mcp, 'list_projects')).structured).toEqual({ projects: [] });
      expect((await callTool(mcp, 'get_issue', { key: 'OPS-1' })).structured).toEqual({
        error: {
          code: 'issue_not_found',
          message: "Issue not found, or outside this token's projects.",
        },
      });
      expect((await callTool(mcp, 'search_issues', {})).structured).toEqual({
        issues: [],
        nextCursor: null,
      });
    } finally {
      await mcp.close();
      await rows(sql`update project set visibility = 'organisation' where key = 'OPS'`);
    }
  });
  it('waits for a revoke that is being written, then refuses the write', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    const db = connect(TEST_MIGRATION_URL);
    try {
      const { version } = await one(
        sql<{
          version: number;
        }>`select version from issue where number = 1 and project_id = ${f.fleet.id}`,
      );
      const before = (await eventRows()).length;
      // The revoke holds the token row until it commits; the write's stillActive must wait for it, then see it.
      const revoke = await db.startTransaction().execute();
      let settled = false;
      let answered: ReturnType<typeof callTool> | undefined;
      try {
        await sql`update api_token set revoked_at = now() where id = ${token.token.id}`.execute(
          revoke,
        );
        answered = callTool(mcp, 'update_issue', { key: 'FLT-1', version, title: 'Raced' }).finally(
          () => (settled = true),
        );
        for (let tries = 0; tries < 500 && !settled; tries++) {
          if ((await rows(WRITE_WAITING)).length > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      } finally {
        const waited = !settled;
        await revoke.commit().execute();
        expect(waited).toBe(true);
      }
      expect((await answered)?.structured).toEqual({
        error: { code: 'forbidden', message: 'You are not allowed to do this.' },
      });
      expect((await eventRows()).length).toBe(before);
      expect(
        (
          await one(
            sql<{
              title: string;
            }>`select title from issue where number = 1 and project_id = ${f.fleet.id}`,
          )
        ).title,
      ).toBe('Sign-in loop');
    } finally {
      await mcp.close();
      await db.destroy();
    }
  });
});
