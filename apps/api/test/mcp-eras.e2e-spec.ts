import { projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { eventRows, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, mcpPost, tokenFor } from './support/mcp.js';

const READ_TOOLS = [
  'find_users',
  'get_attachment',
  'get_board',
  'get_comment',
  'get_for_you',
  'get_help_page',
  'get_issue',
  'get_issue_history',
  'get_project_schema',
  'get_release',
  'list_comments',
  'list_ideas',
  'list_projects',
  'list_releases',
  'search_help',
  'search_issues',
];
const WRITE_TOOLS = [
  'add_attachment',
  'add_comment',
  'answer_release_suggestion',
  'create_issue',
  'create_release',
  'delete_attachment',
  'delete_comment',
  'delete_issue',
  'edit_comment',
  'link_issues',
  'move_issues_to_sprint',
  'post_status_update',
  'request_upload',
  'restore_attachment',
  'set_parent',
  'set_release',
  'set_release_notes',
  'ship_release',
  'start_issue',
  'transition_issue',
  'unlink_issues',
  'update_issue',
  'update_release',
];

describe('MCP end to end', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sign-in loop' });
  });
  afterAll(() => f?.app.close());

  it.each(ERAS)(
    'lists sixteen tools to a read token and thirty-nine to a write token (%s)',
    async (era) => {
      for (const [scope, expected] of [
        ['issues:read', READ_TOOLS],
        ['issues:write', [...READ_TOOLS, ...WRITE_TOOLS].sort()],
      ] as const) {
        const mcp = await mcpClient(f.app, (await tokenFor(f.app, f.anna, { scope })).secret, era);
        try {
          const { tools } = await mcp.listTools();
          expect(tools.map((tool) => tool.name).sort()).toEqual(expected);
          for (const tool of tools) {
            const write = WRITE_TOOLS.includes(tool.name);
            expect([tool.name, tool.annotations]).toEqual([
              tool.name,
              {
                readOnlyHint: !write,
                // delete_comment removes a text for good, a deleted file is gone after its Undo time, and a deleted issue leaves every list until an Admin restores it, so a client asks its person first.
                destructiveHint: ['delete_comment', 'delete_attachment', 'delete_issue'].includes(
                  tool.name,
                ),
                // A new release and a Ship are not repeated by a retry: a second Ship of the same name is refused. Each file call stores, links or removes one file anew.
                idempotentHint: ![
                  'create_issue',
                  'add_comment',
                  'create_release',
                  'ship_release',
                  'add_attachment',
                  'request_upload',
                  'delete_attachment',
                  'restore_attachment',
                ].includes(tool.name),
                openWorldHint: false,
              },
            ]);
            expect(tool.description?.length).toBeGreaterThan(40);
            expect(tool.outputSchema).toBeDefined();
          }
          const getIssue = tools.find((tool) => tool.name === 'get_issue');
          expect(getIssue?.inputSchema).toMatchObject({
            properties: { key: { pattern: '^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$' } },
            required: ['key'],
            additionalProperties: false,
          });
        } finally {
          await mcp.close();
        }
      }
    },
  );
  it('writes the request id of the HTTP answer into the history of the call', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    const response = await mcpPost(f.app)
      .set('Authorization', `Bearer ${token.secret}`)
      .set('User-Agent', 'raw-probe/1')
      .send({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'update_issue', arguments: { key: 'FLT-1', version: 1, priority: 'high' } },
      })
      .expect(200);
    const [row] = (await eventRows()).filter((event) => event.field_key === 'priority');
    expect(row).toMatchObject({
      request_id: response.headers['x-request-id'],
      client_name: 'raw-probe/1',
      via: 'mcp',
      credential_id: token.token.id,
    });
  });
  it.each(ERAS)(
    'answers a limited-out project or issue exactly like a missing one (%s)',
    async (era) => {
      const key = `OP${era === 'modern' ? 'M' : 'L'}`;
      await client(f.app, f.anna)
        .post('/projects', { key, name: 'Operations', template: 'simple' })
        .expect(201);
      const ops = projectDetailSchema.parse(
        (await client(f.app, f.anna).get(`/projects/${key}`).expect(200)).body,
      );
      const mcp = await mcpClient(
        f.app,
        (await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [ops.id] })).secret,
        era,
      );
      try {
        expect((await callTool(mcp, 'list_projects')).structured).toEqual({
          projects: [{ key: ops.key, name: 'Operations', description: null }],
        });
        // A limited token says the key may be outside its projects, in the same words for a key that does not exist.
        const outside = await callTool(mcp, 'get_issue', { key: 'FLT-1' });
        expect(outside).toEqual(await callTool(mcp, 'get_issue', { key: 'FLT-999' }));
        expect(outside.text).toBe(
          "Issue not found, or outside this token's projects. Check the key, or call search_issues.",
        );
        expect(await callTool(mcp, 'get_issue_history', { key: 'FLT-1' })).toEqual(
          await callTool(mcp, 'get_issue_history', { key: 'FLT-999' }),
        );
        expect(await callTool(mcp, 'get_project_schema', { project: 'FLT' })).toEqual(
          await callTool(mcp, 'get_project_schema', { project: 'NOPE' }),
        );
        expect(await callTool(mcp, 'search_issues', { project: 'FLT' })).toEqual(
          await callTool(mcp, 'search_issues', { project: 'NOPE' }),
        );
        expect((await callTool(mcp, 'search_issues', { text: 'Sign-in' })).structured).toEqual({
          issues: [],
          nextCursor: null,
        });
        const before = (await eventRows()).length;
        expect(
          (await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Outside' })).structured,
        ).toEqual({
          error: {
            code: 'project_not_found',
            message: "Project not found, or outside this token's projects.",
          },
        });
        expect(
          (await callTool(mcp, 'update_issue', { key: 'FLT-1', version: 2, title: 'Outside' }))
            .structured,
        ).toEqual({
          error: {
            code: 'issue_not_found',
            message: "Issue not found, or outside this token's projects.",
          },
        });
        expect(
          await callTool(mcp, 'transition_issue', { key: 'FLT-1', version: 2, to: 'Done' }),
        ).toEqual(
          await callTool(mcp, 'transition_issue', { key: 'FLT-999', version: 2, to: 'Done' }),
        );
        expect((await eventRows()).length).toBe(before);
        expect(
          (
            (await callTool(mcp, 'create_issue', { project: ops.key, title: 'Inside' }))
              .structured?.['issue'] as { key: string } | undefined
          )?.key,
        ).toBe(`${ops.key}-1`);
      } finally {
        await mcp.close();
      }
    },
  );
  it('takes rights away on the next call once the owner is demoted', async () => {
    // A second Owner demotes Anna; Anna's token then sees what a Member sees, at once.
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await client(f.app, f.anna).patch(`/users/${jan.userId}/role`, { role: 'Owner' }).expect(200);
    // Jan creates SEC, so its creator's binding (milestone 6) is his: Anna reads it only as an Owner.
    await client(f.app, jan)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple' })
      .expect(201);
    await client(f.app, jan).post('/projects/SEC/issues', { title: 'Hidden soon' }).expect(201);
    await rows(sql`update project set visibility = 'private' where key = 'SEC'`);
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      expect((await callTool(mcp, 'get_issue', { key: 'SEC-1' })).isError).toBe(false);
      await client(f.app, jan)
        .patch(`/users/${f.anna.userId}/role`, { role: 'Member' })
        .expect(200);
      expect((await callTool(mcp, 'get_issue', { key: 'SEC-1' })).structured).toEqual({
        error: { code: 'issue_not_found', message: 'Issue not found' },
      });
    } finally {
      await mcp.close();
      await client(f.app, jan).patch(`/users/${f.anna.userId}/role`, { role: 'Owner' }).expect(200);
    }
  });
});
