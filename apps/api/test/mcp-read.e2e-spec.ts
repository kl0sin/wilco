import type { Client } from '@modelcontextprotocol/client';
import { customFieldSchema, getIssueOutput, getProjectSchemaOutput } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

describe.each(ERAS)('the read tools (%s)', (era) => {
  let f: Fleet;
  let mcp: Client;
  beforeAll(async () => {
    f = await startFleet();
    await signInAs(f.app, 'jan@example.com', 'Jan S.');
    const disabled = await signInAs(f.app, 'janina@example.com', 'Janina W.');
    await client(f.app, f.anna).post(`/users/${disabled.userId}/disable`).expect(200);
    await signInAs(f.app, 'marta@example.com', 'Marta B.');
    // First by name of everyone with an "a", but without a role.
    const roleless = await signInAs(f.app, 'ada@example.com', 'Ada N.');
    await rows(sql`delete from role_binding where principal_id = ${roleless.userId}`);
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'OPS',
        name: 'Operations',
        template: 'simple',
        description: 'Servers and on-call.',
      })
      .expect(201);
    mcp = await mcpClient(f.app, (await tokenFor(f.app, f.piotr)).secret, era);
  });
  afterAll(async () => {
    await mcp?.close();
    await f?.app.close();
  });

  it('lists the projects the token can see, with their keys', async () => {
    const result = await callTool(mcp, 'list_projects');
    expect(result.isError).toBe(false);
    expect(result.structured).toEqual({
      projects: expect.arrayContaining([
        { key: 'FLT', name: 'Fleet', description: null },
        { key: 'OPS', name: 'Operations', description: 'Servers and on-call.' },
      ]),
    });
    expect(result.text).toContain('OPS  Operations: Servers and on-call.');
  });
  it('describes a project, its key in any case', async () => {
    const result = await callTool(mcp, 'get_project_schema', { project: ' flt ' });
    expect(Object.keys(result.structured ?? {})).not.toContain('role');
    expect(getProjectSchemaOutput.parse(result.structured)).toMatchObject({
      visibility: 'organisation',
      key: 'FLT',
      types: [{ name: 'Task' }, { name: 'Bug' }, { name: 'Epic' }],
      sprints: [],
    });
    expect(result.text.split('\n')).toEqual(
      expect.arrayContaining([
        'Fleet (FLT)',
        'Types: Task, Bug, Epic (epic)',
        "Statuses: To do (todo), Reopened (todo), In progress (in_progress), Code review (in_progress), Ready for QA (in_progress), In QA (in_progress), Done (done), Closed (done; resolutions: Duplicate, Won't do, No repro)",
        'Sprints: none planned.',
        'Moves: from any status to any other',
      ]),
    );
  });
  it('answers a project it cannot see, or that does not exist, alike, with the next step', async () => {
    await rows(
      sql`insert into project (org_id, key, name, visibility, created_by) select o.id, 'SEC', 'Secret', 'private', ${f.anna.userId}::uuid from organisation o`,
    );
    const hidden = await callTool(mcp, 'get_project_schema', { project: 'SEC' });
    const missing = await callTool(mcp, 'get_project_schema', { project: 'NOPE' });
    expect(hidden).toEqual({ ...missing });
    expect(hidden).toEqual({
      isError: true,
      text: 'Project not found. Call list_projects to see the keys you can use.',
      structured: { error: { code: 'project_not_found', message: 'Project not found' } },
    });
    expect((await callTool(mcp, 'list_projects')).text).not.toContain('SEC');
  });
  it('finds people by part of a name or a whole email, without their address, and never a disabled one', async () => {
    const byName = await callTool(mcp, 'find_users', { query: 'jan' });
    expect(byName.structured).toEqual({ users: [{ id: expect.any(String), name: 'Jan S.' }] });
    expect((await callTool(mcp, 'find_users', { query: 'ANNA@example.com' })).structured).toEqual({
      users: [{ id: f.anna.userId, name: 'Anna K.' }],
    });
    // Part of an address finds nobody, so a series of queries cannot rebuild one.
    for (const query of ['anna@', 'ANNA@EXAMPLE', '@example.com', 'example.com'])
      expect([query, (await callTool(mcp, 'find_users', { query, limit: 20 })).structured]).toEqual(
        [query, { users: [] }],
      );
    expect((await callTool(mcp, 'find_users', { query: '%' })).structured).toEqual({ users: [] });
    expect((await callTool(mcp, 'find_users', { query: '_' })).text).toBe('Nobody matches "_".');
  });
  it('answers at most the limit, by name, and nobody without a role', async () => {
    const names = async (args: Record<string, unknown>) =>
      (
        (await callTool(mcp, 'find_users', args)).structured as { users: { name: string }[] }
      ).users.map(({ name }) => name);
    expect(await names({ query: 'a' })).toEqual(['Anna K.', 'Jan S.', 'Marta B.']);
    expect(await names({ query: 'a', limit: 2 })).toEqual(['Anna K.', 'Jan S.']);
  });
  it('finds only the people who can read a project, when given one', async () => {
    await rows(
      sql`insert into project (org_id, key, name, visibility, created_by) select o.id, 'PRV', 'Private', 'private', ${f.anna.userId}::uuid from organisation o`,
    );
    await rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${f.piotr.userId}::uuid, 'project', p.id, 'Viewer' from organisation o, project p where p.key = 'PRV'`,
    );
    const names = async (args: Record<string, unknown>) =>
      (
        (await callTool(mcp, 'find_users', args)).structured as { users: { name: string }[] }
      ).users.map(({ name }) => name);
    // Jan S. reads Fleet, not the private project; its Owner and its Viewer do.
    expect(await names({ query: 'jan', project: 'flt' })).toEqual(['Jan S.']);
    expect(await names({ query: 'jan', project: 'PRV' })).toEqual([]);
    expect(await names({ query: 'a', project: 'PRV' })).toEqual(['Anna K.']);
    expect(await names({ query: 'piotr@example.com', project: 'PRV' })).toEqual(['Piotr']);
    // A project the token cannot read is not found, as everywhere.
    expect(await callTool(mcp, 'find_users', { query: 'a', project: 'SEC' })).toMatchObject({
      isError: true,
      structured: { error: { code: 'project_not_found' } },
    });
  });
  it('refuses input that does not fit, naming the field', async () => {
    const result = await callTool(mcp, 'find_users', { query: '', extra: 1 });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^Input validation error: /);
  });
  it('describes a project with its fields', async () => {
    const anna = client(f.app, f.anna);
    const customer = customFieldSchema.parse(
      (
        await anna
          .post('/fields', {
            name: 'Customer',
            type: 'select',
            options: [
              { label: 'Northwind', color: 'st-review' },
              { label: 'Contoso', color: 'st-inqa' },
            ],
          })
          .expect(201)
      ).body,
    );
    const reviewer = customFieldSchema.parse(
      (await anna.post('/fields', { name: 'Reviewer', type: 'user' }).expect(201)).body,
    );
    await anna
      .put(`/projects/FLT/fields/${customer.id}`, {
        version: await f.version(),
        enabled: true,
        required: true,
        typeIds: [f.type('Bug').id],
      })
      .expect(200);
    await anna
      .put(`/projects/FLT/fields/${reviewer.id}`, {
        version: await f.version(),
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(200);
    const result = await callTool(mcp, 'get_project_schema', { project: 'FLT' });
    expect(getProjectSchemaOutput.parse(result.structured).fields.map((x) => x.name)).toEqual([
      'Customer',
      'Reviewer',
    ]);
    expect(result.text.split('\n')).toEqual(
      expect.arrayContaining([
        'Fields:',
        'Customer (select: Northwind, Contoso; required for Bug)',
        'Reviewer (user)',
      ]),
    );
    expect(result.text.split('\n')).not.toContain('Archived.');
  });
  it("shows an issue's custom values", async () => {
    const schema = getProjectSchemaOutput.parse(
      (await callTool(mcp, 'get_project_schema', { project: 'FLT' })).structured,
    );
    const [customer, reviewer] = schema.fields;
    const issue = await createIssue(f, { title: 'Sync stalls', typeId: f.type('Bug').id });
    await client(f.app, f.anna)
      .patch(`/issues/${issue.key}`, {
        version: 1,
        customValues: {
          [customer?.id ?? '']: customer?.options[0]?.id,
          [reviewer?.id ?? '']: f.anna.userId,
        },
      })
      .expect(200);
    const result = await callTool(mcp, 'get_issue', { key: issue.key });
    // By the field's name and in words, as the text says them: no field or option id.
    expect(getIssueOutput.parse(result.structured).issue.customValues).toEqual({
      Customer: 'Northwind',
      Reviewer: 'Anna K.',
    });
    expect(result.text.split('\n')).toEqual(
      expect.arrayContaining(['Customer: Northwind', 'Reviewer: Anna K.']),
    );
  });
  it('leaves configVersion out of the schema', async () => {
    const result = await callTool(mcp, 'get_project_schema', { project: 'FLT' });
    expect(Object.keys(result.structured ?? {})).not.toContain('configVersion');
    expect(result.text).not.toMatch(/version/i);
  });
});
