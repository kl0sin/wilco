import type { Client } from '@modelcontextprotocol/client';
import { sql } from 'kysely';
import { auditRows, one, rows } from './support/db.js';
import { day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

const counts = async () =>
  one(
    sql<{
      events: number;
      audits: number;
    }>`select (select count(*) from issue_event)::int as events, (select count(*) from audit_log)::int as audits`,
  );

// SEC is Anna's and private, with a sprint whose last day was yesterday and two issues in it; Piotr has no role in it.
describe('planning in a project the caller cannot see', () => {
  let f: Fleet;
  let due: { id: string };
  let piotrMcp: Client;
  const dueEnded = async () =>
    (
      await one(
        sql<{
          ended: boolean;
        }>`select ended_at is not null as ended from sprint where id = ${due.id}::uuid`,
      )
    ).ended;
  // Every planning route of a project, with a body the route's schema accepts, so each reaches the service.
  const routes = (key: string, who: Person) => [
    () => client(f.app, who).get(`/projects/${key}/sprints`),
    () => client(f.app, who).post(`/projects/${key}/sprints`, {}),
    () => client(f.app, who).patch(`/projects/${key}/sprints/1`, { version: 1, name: 'Renamed' }),
    () => client(f.app, who).post(`/projects/${key}/sprints/1/end`),
    () =>
      client(f.app, who).post(`/projects/${key}/order`, { keys: [`${key}-1`], after: `${key}-2` }),
    () => client(f.app, who).get(`/projects/${key}/issues?sprint=backlog`),
  ];

  beforeAll(async () => {
    f = await startFleet();
    const sec = (
      await client(f.app, f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'software',
          visibility: 'private',
        })
        .expect(201)
    ).body.id as string;
    for (const title of ['Vault keys', 'Audit trail'])
      await client(f.app, f.anna).post('/projects/SEC/issues', { title }).expect(201);
    due = await pastSprint(f, {
      number: 1,
      start: await day(-14),
      end: await day(-1),
      project: sec,
    });
    await rows(sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${sec}::uuid`);
    await client(f.app, f.anna).post('/projects/FLT/issues', { title: 'Sync stalls' }).expect(201);
    await client(f.app, f.anna)
      .post('/projects/FLT/issues', { title: 'Crew switcher' })
      .expect(201);
    piotrMcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
  });
  afterAll(async () => {
    await piotrMcp?.close();
    await f?.app.close();
  });

  it('answers every planning route for a hidden project exactly like a missing one, and settles nothing', async () => {
    const before = await counts();
    const hidden = routes('SEC', f.piotr);
    const absent = routes('NOPE', f.piotr);
    for (const [i, route] of hidden.entries()) {
      const [seen, missing] = [await route(), await absent[i]!()];
      expect([seen.status, seen.body]).toEqual([missing.status, missing.body]);
      expect(seen.status).toBe(404);
    }
    expect(await dueEnded()).toBe(false);
    expect(await counts()).toEqual(before);
  });

  it('keeps sprints of a hidden project out of get_project_schema and search_issues', async () => {
    for (const [tool, args] of [
      ['get_project_schema', (project: string) => ({ project })],
      ['search_issues', (project: string) => ({ project, sprint: 'current' })],
      [
        'move_issues_to_sprint',
        (project: string) => ({ keys: [`${project}-1`], sprint: 'current' }),
      ],
    ] as const) {
      const [seen, missing] = [
        await callTool(piotrMcp, tool, args('SEC')),
        await callTool(piotrMcp, tool, args('NOPE')),
      ];
      expect(seen.isError).toBe(true);
      expect(seen).toEqual(missing);
    }
    expect(await dueEnded()).toBe(false);
  });

  it('keeps a limited token inside its limit', async () => {
    const limited = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [f.fleet.id] })).secret,
      'modern',
    );
    try {
      const before = await counts();
      for (const sprint of ['backlog', 'current']) {
        const seen = await callTool(limited, 'move_issues_to_sprint', { keys: ['SEC-1'], sprint });
        const missing = await callTool(limited, 'move_issues_to_sprint', {
          keys: ['NOPE-1'],
          sprint,
        });
        expect(seen.isError).toBe(true);
        expect(seen).toEqual(missing);
      }
      expect(await counts()).toEqual(before);
      expect(await dueEnded()).toBe(false);
    } finally {
      await limited.close();
    }
  });

  it('answers an anchor or a key of a hidden project as unknown', async () => {
    for (const who of [f.piotr, f.anna]) {
      const answer = async (anchor: string) =>
        (
          await client(f.app, who)
            .post('/projects/FLT/order', { keys: ['FLT-1'], before: anchor })
            .expect(422)
        ).body;
      expect(await answer('SEC-1')).toEqual(await answer('NOPE-1'));
      expect(await answer('SEC-1')).toMatchObject({
        code: 'validation_failed',
        fields: { before: 'unknown' },
      });
      const key = async (other: string) =>
        (
          await client(f.app, who)
            .post('/projects/FLT/order', { keys: ['FLT-1', other], sprint: null })
            .expect(422)
        ).body;
      expect(await key('SEC-2')).toEqual(await key('NOPE-2'));
    }
  });

  // Last: it binds Piotr in SEC, and his GET settles SEC's sprint.
  it('refuses a Viewer 403 on every planning command and records each refusal once', async () => {
    await client(f.app, f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const before = (await auditRows()).length;
    const [, create, change, end, order] = routes('SEC', f.piotr);
    for (const command of [create, change, end, order]) {
      const { status, body } = await command!();
      expect([status, body]).toEqual([
        403,
        { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      ]);
    }
    const written = (await auditRows()).slice(before);
    expect(written.map((entry) => [entry.action, entry.outcome, entry.actor_id])).toEqual([
      ['sprint_created', 'denied', f.piotr.userId],
      ['sprint_changed', 'denied', f.piotr.userId],
      ['sprint_ended', 'denied', f.piotr.userId],
      ['issue_updated', 'denied', f.piotr.userId],
    ]);
    expect(await dueEnded()).toBe(false);
    // A read is his right: it settles, and the entry is the system's, not his.
    await client(f.app, f.piotr).get('/projects/SEC/sprints').expect(200);
    expect(await dueEnded()).toBe(true);
    const [settled] = (await auditRows()).slice(before + 4);
    expect(settled).toMatchObject({
      action: 'sprint_ended',
      actor_kind: 'system',
      actor_id: null,
      via: 'automation',
      ip: null,
    });
  });
});
