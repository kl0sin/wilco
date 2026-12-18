import { meSchema, projectListSchema, userListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, mcpPost, tokenFor, LIST_TOOLS } from './support/mcp.js';

// Decision 49: every consumer, with a private project SEC that Tom (an organisation Member with no binding) cannot read, against a key that does not exist. Same status, same body, nothing recorded, nothing written.
describe('a private project leaks nowhere', () => {
  let f: Fleet;
  let tom: Person;
  let sec: string;
  let secView: string;
  const as = (who: Person) => client(f.app, who);
  const written = async () => [(await eventRows()).length, (await auditRows()).length];

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    sec = (
      await as(f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'software',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
    // Piotr reads SEC as a Viewer and has written history there before; Anna works in it.
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    await as(f.piotr)
      .post('/projects/SEC/issues', { title: 'Secret plan', labels: ['hush'] })
      .expect(201);
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    // A saved view of SEC, which Tom must never reach (views design).
    secView = (
      await as(f.anna)
        .post('/projects/SEC/views', { page: 'board', name: 'Hush work', query: 'label=hush' })
        .expect(201)
    ).body.id;
  });
  afterAll(() => f?.app.close());

  it.each([
    ['GET', '/projects/SEC', '/projects/NOPE', undefined],
    ['GET', '/projects/SEC/issues', '/projects/NOPE/issues', undefined],
    [
      'GET',
      '/projects/SEC/issues?status=To%20do&assignee=me',
      '/projects/NOPE/issues?status=To%20do&assignee=me',
      undefined,
    ],
    ['GET', '/projects/SEC/labels', '/projects/NOPE/labels', undefined],
    ['GET', '/projects/SEC/people', '/projects/NOPE/people', undefined],
    ['GET', '/projects/SEC/members', '/projects/NOPE/members', undefined],
    ['PUT', '/projects/SEC/members/TOM', '/projects/NOPE/members/TOM', { role: 'Admin' }],
    ['DELETE', '/projects/SEC/members/ANNA', '/projects/NOPE/members/ANNA', undefined],
    ['POST', '/projects/SEC/issues', '/projects/NOPE/issues', { title: 'Sneak in' }],
    ['GET', '/issues/SEC-1', '/issues/NOPE-1', undefined],
    ['GET', '/issues/SEC-1/history', '/issues/NOPE-1/history', undefined],
    ['GET', '/issues/SEC-1/deleted', '/issues/NOPE-1/deleted', undefined],
    ['GET', '/projects/SEC/deleted-issues', '/projects/NOPE/deleted-issues', undefined],
    ['PATCH', '/issues/SEC-1', '/issues/NOPE-1', { version: 1, title: 'Sneak' }],
    [
      'POST',
      '/issues/SEC-1/transition',
      '/issues/NOPE-1/transition',
      { version: 1, toStatusId: '019aa0c0-0000-7000-8000-000000000001' },
    ],
    ['DELETE', '/issues/SEC-1', '/issues/NOPE-1', undefined],
    ['POST', '/issues/SEC-1/restore', '/issues/NOPE-1/restore', {}],
    ['POST', '/issues/SEC-1/seen', '/issues/NOPE-1/seen', undefined],
    ['GET', '/me/for-you?project=SEC', '/me/for-you?project=NOPE', undefined],
    ['GET', '/projects/SEC/views', '/projects/NOPE/views', undefined],
    [
      'POST',
      '/projects/SEC/views',
      '/projects/NOPE/views',
      { page: 'board', name: 'Sneak', query: 'type=Bug' },
    ],
    [
      'PATCH',
      '/projects/SEC/views/VIEW',
      '/projects/NOPE/views/VIEW',
      { version: 1, name: 'Sneak' },
    ],
    ['PUT', '/projects/SEC/views/order', '/projects/NOPE/views/order', { ids: ['VIEW'] }],
    [
      'DELETE',
      '/projects/SEC/views/VIEW?version=1',
      '/projects/NOPE/views/VIEW?version=1',
      undefined,
    ],
    [
      'POST',
      '/projects/SEC/views/VIEW/restore',
      '/projects/NOPE/views/VIEW/restore',
      { version: 1 },
    ],
    ['GET', '/issues/SEC-1/follow', '/issues/NOPE-1/follow', undefined],
    ['PUT', '/issues/SEC-1/follow', '/issues/NOPE-1/follow', { state: 'follow' }],
    ['POST', '/issues/SEC-1/release', '/issues/NOPE-1/release', undefined],
    ['POST', '/issues/SEC-1/release/undo', '/issues/NOPE-1/release/undo', { previous: null }],
    ['GET', '/issues/SEC-1/code', '/issues/NOPE-1/code', undefined],
    ['GET', '/issues/SEC-1/epic-branch', '/issues/NOPE-1/epic-branch', undefined],
    ['GET', '/issues/SEC-1/epic-branch/choices', '/issues/NOPE-1/epic-branch/choices', undefined],
    [
      'PUT',
      '/issues/SEC-1/epic-branch',
      '/issues/NOPE-1/epic-branch',
      { repository: 'dispatch-team/dispatch-web', branch: 'release/x' },
    ],
    ['GET', '/projects/SEC/code', '/projects/NOPE/code', undefined],
    ['PATCH', '/projects/SEC/code', '/projects/NOPE/code', { version: 1, branchPrefix: 'x/' }],
    [
      'PUT',
      '/projects/SEC/code/repositories',
      '/projects/NOPE/code/repositories',
      { version: 1, repositoryIds: [] },
    ],
    ['GET', '/issues/SEC-1/environments', '/issues/NOPE-1/environments', undefined],
    ['GET', '/projects/SEC/releases', '/projects/NOPE/releases', undefined],
    ['POST', '/projects/SEC/releases', '/projects/NOPE/releases', {}],
    ['GET', '/projects/SEC/releases/1.0', '/projects/NOPE/releases/1.0', undefined],
    ['GET', '/projects/SEC/releases/1.0/draft', '/projects/NOPE/releases/1.0/draft', undefined],
    [
      'PATCH',
      '/projects/SEC/releases/1.0',
      '/projects/NOPE/releases/1.0',
      { version: 1, description: 'Sneak' },
    ],
    [
      'POST',
      '/projects/SEC/environments',
      '/projects/NOPE/environments',
      {
        version: 1,
        name: 'Sneak',
        repositoryId: '019aa0c0-0000-7000-8000-000000000001',
        branch: 'main',
      },
    ],
  ] as const)('%s %s answers exactly like a missing key', async (method, hidden, missing, body) => {
    const fill = (path: string) =>
      path.replace('TOM', tom.userId).replace('ANNA', f.anna.userId).replace('VIEW', secView);
    const filled = (sent: typeof body) => (sent && 'ids' in sent ? { ids: [secView] } : sent);
    const send = (path: string) => {
      const who = as(tom);
      return method === 'GET'
        ? who.get(fill(path))
        : method === 'DELETE'
          ? who.delete(fill(path))
          : who[method === 'PUT' ? 'put' : method === 'PATCH' ? 'patch' : 'post'](
              fill(path),
              filled(body),
            );
    };
    const before = await written();
    const [shown, absent] = [await send(hidden), await send(missing)];
    expect([shown.status, shown.body]).toEqual([absent.status, absent.body]);
    expect(shown.status).toBe(404);
    expect(await written()).toEqual(before);
  });
  it('keeps the project list free of the hidden row, its people and any count of it', async () => {
    const list = projectListSchema.parse((await as(tom).get('/projects').expect(200)).body);
    expect(list.map((p) => p.key)).toEqual(['FLT']);
    expect(JSON.stringify(list)).not.toMatch(/SEC|Secret/);
    // Piotr wrote history only in SEC: he must not be a recent actor anywhere Tom looks.
    expect(list.flatMap((p) => p.recentActors.map((a) => a.id))).not.toContain(f.piotr.userId);
  });
  it('sends /me rules that name no project', async () => {
    const me = meSchema.parse((await as(f.piotr).get('/me').expect(200)).body);
    expect(JSON.stringify(me.rules)).not.toContain(sec);
    expect(
      me.rules.some((rule) =>
        Object.keys(rule.conditions ?? {}).some((k) => k === 'id' || k === 'projectId'),
      ),
    ).toBe(false);
  });
  it('answers GET /users without email keys to a Member, with them to an Owner', async () => {
    const forTom = (await as(tom).get('/users').expect(200)).body as object[];
    expect(forTom.every((p) => !('email' in p))).toBe(true);
    expect(userListSchema.parse(forTom)).toHaveLength(3);
    const forAnna = (await as(f.anna).get('/users').expect(200)).body as object[];
    expect(forAnna.every((p) => 'email' in p)).toBe(true);
  });
  it('tells a person’s projects to an Owner, and nothing of them to a Member', async () => {
    const path = `/users/${f.piotr.userId}/projects`;
    const refused = await as(tom).get(path).expect(403);
    expect(JSON.stringify(refused.body)).not.toMatch(/SEC|Secret/);
    const forTom = (await as(tom).get('/users').expect(200)).body as object[];
    expect(JSON.stringify(forTom)).not.toMatch(/SEC|moreProjects/);
    expect((await as(f.anna).get(path).expect(200)).body).toContainEqual({
      key: 'SEC',
      name: 'Secret',
      role: 'Viewer',
    });
  });
  it('refuses a Viewer 403 on every issue command and records each refusal once', async () => {
    const before = await auditRows();
    const { version } = await one(
      sql<{
        version: number;
      }>`select version from issue where project_id = ${sec}::uuid and number = 1`,
    );
    await as(f.piotr).post('/projects/SEC/issues', { title: 'Viewer adds' }).expect(403);
    await as(f.piotr).patch('/issues/SEC-1', { version, title: 'Viewer edits' }).expect(403);
    await as(f.piotr)
      .post('/issues/SEC-1/transition', { version, toStatusId: f.status('Done').id })
      .expect(403);
    const issue = await one(
      sql<{ id: string }>`select id from issue where project_id = ${sec}::uuid and number = 1`,
    );
    expect(
      (await auditRows())
        .slice(before.length)
        .map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['issue_created', 'denied', 'project', sec, { key: 'SEC' }],
      ['issue_updated', 'denied', 'issue', issue.id, { key: 'SEC-1' }],
      ['issue_transitioned', 'denied', 'issue', issue.id, { key: 'SEC-1' }],
    ]);
  });
  it('refuses an assignee who cannot read the project like an unknown person', async () => {
    const issue = await createIssue(f, { title: 'Open work' });
    const unknown = await as(f.anna)
      .patch(`/issues/${issue.key}`, {
        version: issue.version,
        assigneeId: '019aa0c0-0000-7000-8000-00000000dead',
      })
      .expect(422);
    const { version } = await one(
      sql<{
        version: number;
      }>`select version from issue where project_id = ${sec}::uuid and number = 1`,
    );
    const stranger = await as(f.anna)
      .patch('/issues/SEC-1', { version, assigneeId: tom.userId })
      .expect(422);
    expect(stranger.body).toEqual(unknown.body);
    await as(f.anna).patch('/issues/SEC-1', { version, assigneeId: f.piotr.userId }).expect(200); // a Viewer reads it: assignable
  });
  describe('over MCP', () => {
    it('hides SEC from list_projects, search_issues, get_issue and its history', async () => {
      const token = await tokenFor(f.app, tom, { scope: 'issues:write' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const projects = await callTool(mcp, 'list_projects');
        expect(JSON.stringify(projects)).not.toMatch(/SEC|Secret/);
        for (const args of [{}, { project: 'SEC' }, { text: 'Secret' }, { label: 'hush' }]) {
          const found = await callTool(mcp, 'search_issues', args);
          expect(JSON.stringify(found)).not.toMatch(/SEC-1|Secret plan/);
        }
        const [hidden, missing] = [
          await callTool(mcp, 'get_issue', { key: 'SEC-1' }),
          await callTool(mcp, 'get_issue', { key: 'NOPE-1' }),
        ];
        expect(hidden.structured).toEqual(missing.structured);
        const [history, none] = [
          await callTool(mcp, 'get_issue_history', { key: 'SEC-1' }),
          await callTool(mcp, 'get_issue_history', { key: 'NOPE-1' }),
        ];
        expect(history.structured).toEqual(none.structured);
        const [schema, noSchema] = [
          await callTool(mcp, 'get_project_schema', { project: 'SEC' }),
          await callTool(mcp, 'get_project_schema', { project: 'NOPE' }),
        ];
        expect(schema.structured).toEqual(noSchema.structured);
        const [write, noWrite] = [
          await callTool(mcp, 'update_issue', { key: 'SEC-1', version: 1, title: 'Sneak' }),
          await callTool(mcp, 'update_issue', { key: 'NOPE-1', version: 1, title: 'Sneak' }),
        ];
        expect(write.structured).toEqual(noWrite.structured);
      } finally {
        await mcp.close();
      }
    });
    it('finds through find_users only people who read a project the token reads', async () => {
      // Piotr reads FLT (organisation) and SEC; a token of Anna limited to SEC finds Anna and Piotr, not Tom.
      const limited = await tokenFor(f.app, f.anna, { projectIds: [sec] });
      const mcp = await mcpClient(f.app, limited.secret, 'legacy');
      try {
        const names = async (query: string) =>
          (
            ((await callTool(mcp, 'find_users', { query })).structured?.users ?? []) as {
              name: string;
            }[]
          ).map((u) => u.name);
        expect([await names('Tom'), await names('Piotr')]).toEqual([[], ['Piotr']]);
      } finally {
        await mcp.close();
      }
    });
    it('answers a token limited to a project its owner lost, and one limited to no existing project, like no project at all', async () => {
      const piotrs = await tokenFor(f.app, f.piotr, { projectIds: [sec] });
      await as(f.anna).delete(`/projects/SEC/members/${f.piotr.userId}`).expect(204);
      // The removal revoked it (decision 32): the same 401 as every dead token.
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${piotrs.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
      // A limit naming no project (an empty one is refused by the table and the contract; the matrix pins `[]` in memory) is no project, never every project (decision 27).
      const annas = await tokenFor(f.app, f.anna, { projectIds: [sec] });
      await rows(
        sql`update api_token set project_ids = array[gen_random_uuid()] where id = ${annas.token.id}`,
      );
      const mcp = await mcpClient(f.app, annas.secret, 'modern');
      try {
        expect((await callTool(mcp, 'list_projects')).structured).toEqual({ projects: [] });
        expect((await callTool(mcp, 'search_issues', {})).structured).toEqual({
          issues: [],
          nextCursor: null,
        });
        expect((await callTool(mcp, 'find_users', { query: 'a' })).structured).toEqual({
          users: [],
        });
      } finally {
        await mcp.close();
      }
    });
    it('answers a token whose owner has no organisation role with the same 401 as a dead token', async () => {
      const token = await tokenFor(f.app, tom);
      await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
      const dead = await mcpPost(f.app)
        .set('Authorization', `Bearer ${token.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
      const unknown = await mcpPost(f.app)
        .set('Authorization', `Bearer wilco_${'0'.repeat(64)}`)
        .send(LIST_TOOLS)
        .expect(401);
      expect([dead.body, dead.headers['www-authenticate']]).toEqual([
        unknown.body,
        unknown.headers['www-authenticate'],
      ]);
    });
  });
});
