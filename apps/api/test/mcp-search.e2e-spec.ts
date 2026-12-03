import type { Client } from '@modelcontextprotocol/client';
import { getIssueOutput, historyPageSchema, type Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { rows } from './support/db.js';
import { createIssue, type Fleet, place, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

const cursorOf = (value: unknown[]) => Buffer.from(JSON.stringify(value)).toString('base64url');
const INVALID_CURSOR = {
  isError: true,
  text: 'The cursor is not valid. Start again without a cursor.',
  structured: { error: { code: 'invalid_cursor', message: 'The cursor is not valid.' } },
};

describe.each(ERAS)('searching and reading issues (%s)', (era) => {
  let f: Fleet;
  let mcp: Client;
  const keys = (result: { structured?: Record<string, unknown> | undefined }) =>
    (result.structured as { issues: { key: string }[] }).issues.map((issue) => issue.key);

  beforeAll(async () => {
    f = await startFleet();
    // FLT-1 … FLT-41: enough for two pages and for the key-prefix rule.
    for (let n = 1; n <= 41; n++)
      await createIssue(f, {
        title: n === 4 ? 'Sign-in loop on tablets' : `Issue ${n}`,
        labels: n % 2 ? ['odd'] : [],
        ...(n === 7 ? { assigneeId: f.piotr.userId, priority: 'high' } : {}),
      });
    await client(f.app, f.anna)
      .post('/issues/FLT-7/transition', { version: 1, toStatusId: f.status('In progress').id })
      .expect(200);
    mcp = await mcpClient(f.app, (await tokenFor(f.app, f.piotr)).secret, era);
  });
  afterAll(async () => {
    await mcp?.close();
    await f?.app.close();
  });

  it('pages through every issue once, newest change first', async () => {
    const first = await callTool(mcp, 'search_issues', { project: 'flt' });
    expect(keys(first)).toHaveLength(25);
    expect(keys(first)[0]).toBe('FLT-7');
    const cursor = (first.structured as { nextCursor: string }).nextCursor;
    expect(first.text).toContain(`More: call again with cursor ${cursor}`);
    expect(first.text.split('\n')[0]).toBe('FLT-7  In progress  -  Piotr  Issue 7');
    const second = await callTool(mcp, 'search_issues', { project: 'FLT', cursor });
    expect(keys(second)).toHaveLength(16);
    expect(new Set([...keys(first), ...keys(second)]).size).toBe(41);
    expect((second.structured as { nextCursor: string | null }).nextCursor).toBeNull();
    expect(second.text).not.toContain('More:');
  });
  it.each([
    [{ text: 'FLT-4' }, ['FLT-41', 'FLT-40', 'FLT-4']],
    [{ text: 'flt-4' }, ['FLT-41', 'FLT-40', 'FLT-4']],
    [{ text: 'sign-in LOOP' }, ['FLT-4']],
    [{ assignee: 'none', status: 'in progress' }, []],
    [{ status: ' IN PROGRESS ' }, ['FLT-7']],
    [{ category: 'in_progress', priority: 'high' }, ['FLT-7']],
    [{ type: 'bug' }, []],
    [
      { type: ' TASK ', text: 'Issue 3' },
      [
        'FLT-39',
        'FLT-38',
        'FLT-37',
        'FLT-36',
        'FLT-35',
        'FLT-34',
        'FLT-33',
        'FLT-32',
        'FLT-31',
        'FLT-30',
        'FLT-3',
      ],
    ],
    [
      { label: 'odd', text: 'Issue 1' },
      ['FLT-19', 'FLT-17', 'FLT-15', 'FLT-13', 'FLT-11', 'FLT-1'],
    ],
    // A label in any case, as every other name filter.
    [
      { label: ' ODD ', text: 'Issue 1' },
      ['FLT-19', 'FLT-17', 'FLT-15', 'FLT-13', 'FLT-11', 'FLT-1'],
    ],
    [{ text: '100%' }, []],
    [{ text: 'Issue _' }, []],
    [{ updatedSince: '2999-01-01T00:00:00Z' }, []],
  ])('filters by %j', async (filter, expected) => {
    expect(keys(await callTool(mcp, 'search_issues', filter))).toEqual(expected);
  });
  it('says so when nothing matches', async () => {
    expect(await callTool(mcp, 'search_issues', { label: 'nothing' })).toEqual({
      isError: false,
      text: 'No issues match.',
      structured: { issues: [], nextCursor: null },
    });
  });
  it('finds the caller\'s own issues with "me"', async () => {
    expect(keys(await callTool(mcp, 'search_issues', { assignee: 'me' }))).toEqual(['FLT-7']);
    expect(keys(await callTool(mcp, 'search_issues', { assignee: f.piotr.userId }))).toEqual([
      'FLT-7',
    ]);
  });
  it('finds every issue changed since a time', async () => {
    const { updatedAt } = getIssueOutput.shape.issue.parse(
      (await callTool(mcp, 'get_issue', { key: 'FLT-7' })).structured?.['issue'],
    );
    expect(keys(await callTool(mcp, 'search_issues', { updatedSince: updatedAt }))).toEqual([
      'FLT-7',
    ]);
  });
  it('refuses a cursor it did not make, and says to start again', async () => {
    for (const cursor of [
      cursorOf(['2026-13-40T00:00:00.000000Z', 'x']),
      // A real time with an id that is not one: never reaches `::uuid`.
      cursorOf(['2026-11-20T10:00:00.000000Z', 'x']),
      // The shape of a history cursor.
      cursorOf(['2026-11-20T10:00:00.000000Z', '12']),
      cursorOf([true, 'a0']),
      'not base64',
    ])
      expect(await callTool(mcp, 'search_issues', { cursor })).toEqual(INVALID_CURSOR);
    // And the other way round: a search cursor is no history cursor.
    const { nextCursor } = (await callTool(mcp, 'search_issues', {})).structured as {
      nextCursor: string;
    };
    expect(await callTool(mcp, 'get_issue_history', { key: 'FLT-1', cursor: nextCursor })).toEqual(
      INVALID_CURSOR,
    );
  });
  it('reads an issue by its key in any case, and its long description in parts', async () => {
    const description = Array.from(
      { length: 30 },
      (_, i) => `Paragraph ${i}: ${'x'.repeat(600)}`,
    ).join('\n\n');
    await client(f.app, f.anna).patch('/issues/FLT-4', { version: 1, description }).expect(200);
    const first = await callTool(mcp, 'get_issue', { key: ' flt-4 ' });
    const issue = (first.structured as { issue: Issue; descriptionNextCursor: string }).issue;
    expect(issue).toMatchObject({ key: 'FLT-4', version: 2 });
    expect(first.text.split('\n').slice(0, 2)).toEqual([
      'FLT-4: Sign-in loop on tablets',
      'Type: Task',
    ]);
    expect(first.text).toContain('Version: 2');
    expect(first.text).toContain('Assignee: -');
    expect(first.text).toContain(`Reporter: Anna K. (${f.anna.userId})`);
    expect(first.text).toMatch(/Can move to: .*In progress/);
    expect(first.text).toContain('Description continues: call get_issue with descriptionCursor ');
    expect(issue.description.length).toBeLessThanOrEqual(10_000);
    let text = issue.description;
    let cursor: string | null = (first.structured as { descriptionNextCursor: string | null })
      .descriptionNextCursor;
    while (cursor) {
      const next = await callTool(mcp, 'get_issue', { key: 'FLT-4', descriptionCursor: cursor });
      text += (next.structured as { issue: Issue }).issue.description;
      cursor = (next.structured as { descriptionNextCursor: string | null }).descriptionNextCursor;
    }
    expect(text).toBe(description);
    expect(
      await callTool(mcp, 'get_issue', { key: 'FLT-4', descriptionCursor: cursorOf([1]) }),
    ).toEqual(INVALID_CURSOR);
  });
  it('answers a missing issue and a hidden one alike', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple' })
      .expect(201);
    await client(f.app, f.anna).post('/projects/SEC/issues', { title: 'Hidden' }).expect(201);
    await rows(sql`update project set visibility = 'private' where key = 'SEC'`);
    const missing = await callTool(mcp, 'get_issue', { key: 'FLT-999' });
    expect(missing).toEqual({
      isError: true,
      text: 'Issue not found. Check the key, or call search_issues.',
      structured: { error: { code: 'issue_not_found', message: 'Issue not found' } },
    });
    expect(await callTool(mcp, 'get_issue', { key: 'SEC-1' })).toEqual(missing);
    expect(await callTool(mcp, 'get_issue_history', { key: 'SEC-1' })).toEqual(missing);
    const noProject = await callTool(mcp, 'search_issues', { project: 'NOPE' });
    expect(noProject.structured).toEqual({
      error: { code: 'project_not_found', message: 'Project not found' },
    });
    expect(await callTool(mcp, 'search_issues', { project: 'SEC' })).toEqual(noProject);
    // Without a project filter the hidden project's issues are not found either, nor by their parent.
    expect(keys(await callTool(mcp, 'search_issues', { text: 'Hidden' }))).toEqual([]);
    // Left out in SQL, not only by the ability after the query: the newest issue is hidden, and the first page is still full.
    expect(keys(await callTool(mcp, 'search_issues', {}))).toHaveLength(25);
    expect(keys(await callTool(mcp, 'search_issues', { text: 'SEC-1' }))).toEqual([]);
    for (const parent of ['SEC-1', 'FLT-1', 'FLT-999', 'FLT-99999999999'])
      expect(keys(await callTool(mcp, 'search_issues', { parent }))).toEqual([]);
  });
  it('refuses the year 0000, which PostgreSQL has not, as input that does not fit', async () => {
    const result = await callTool(mcp, 'search_issues', { updatedSince: '0000-01-01T00:00:00Z' });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^Input validation error: .*updatedSince/s);
    // The rule is in the schema the model reads, not only in the server's check.
    const { tools } = await mcp.listTools();
    const search = tools.find(({ name }) => name === 'search_issues');
    expect(JSON.stringify(search?.inputSchema)).toContain('(?!0000)');
  });
  it('offers a sprint filter, and asks for the project with it', async () => {
    const { tools } = await mcp.listTools();
    const search = tools.find(({ name }) => name === 'search_issues');
    expect(Object.keys(search?.inputSchema.properties ?? {})).toContain('sprint');
    const result = await callTool(mcp, 'search_issues', { sprint: 'current' });
    expect([result.isError, result.text]).toEqual([true, 'Name the project to search a sprint.']);
  });
  it('tells the history in words, the description change without its text', async () => {
    const result = await callTool(mcp, 'get_issue_history', { key: 'FLT-4' });
    expect(result.text).toMatch(
      /^\d{4}-\d\d-\d\d \d\d:\d\d UTC {2}Anna K\., web: changed the description$/m,
    );
    expect(result.text).toMatch(/Anna K\., web: created this issue$/m);
    expect(result.text).not.toContain('Paragraph 0');
    expect(historyPageSchema.parse(result.structured).items[0]?.clientName).toBeNull();
    const moved = await callTool(mcp, 'get_issue_history', { key: 'flt-7' });
    expect(moved.text).toMatch(/Anna K\., web: moved this from To do to In progress$/m);
  });
  // Last: it soft-deletes an issue.
  it('finds the children of a visible parent only, never of a hidden or deleted one', async () => {
    // Only a live epic is a parent (epics design, "Reads"); the create gives each its colour.
    const parent = await createIssue(f, { title: 'Parent', typeId: f.type('Epic').id });
    const gone = await createIssue(f, { title: 'Deleted parent', typeId: f.type('Epic').id });
    const link = (child: number, parentKey: string) =>
      rows(
        sql`update issue set parent_id = (select issue.id from issue join project on project.id = issue.project_id where project.key || '-' || issue.number = ${parentKey}) where number = ${child} and project_id = (select id from project where key = 'FLT')`,
      );
    await place(f, { keys: ['FLT-1'], parent: parent.key });
    // A child in a visible project under a parent in a hidden one: no command writes it, and the database refuses it since 0014 (a parent is of the same project).
    await expect(link(2, 'SEC-1')).rejects.toThrow(/issue_parent_same_project/);
    await place(f, { keys: ['FLT-3'], parent: gone.key });
    await client(f.app, f.anna).delete(`/issues/${gone.key}`).expect(204);
    expect(
      keys(await callTool(mcp, 'search_issues', { parent: parent.key.toLowerCase() })),
    ).toEqual(['FLT-1']);
    expect(keys(await callTool(mcp, 'search_issues', { parent: 'SEC-1' }))).toEqual([]);
    expect(keys(await callTool(mcp, 'search_issues', { parent: gone.key }))).toEqual([]);
  });
  it('leaves archived projects out of list_projects and of search_issues across projects, and reads one by name', async () => {
    const anna = client(f.app, f.anna);
    await anna.post('/projects', { key: 'OLD', name: 'Old fleet', template: 'simple' }).expect(201);
    await anna.post('/projects/OLD/issues', { title: 'Archived sign-in loop' }).expect(201);
    const old = await anna.get('/projects/OLD').expect(200);
    await anna.post('/projects/OLD/archive', { version: old.body.configVersion }).expect(200);
    const listed = await callTool(mcp, 'list_projects');
    expect(
      (listed.structured as { projects: { key: string }[] }).projects.map((p) => p.key),
    ).toEqual(['FLT']);
    expect(listed.text).not.toContain('OLD');
    expect(keys(await callTool(mcp, 'search_issues', { text: 'sign-in loop' }))).toEqual(['FLT-4']);
    expect(
      keys(await callTool(mcp, 'search_issues', { project: 'OLD', text: 'sign-in loop' })),
    ).toEqual(['OLD-1']);
    const schema = await callTool(mcp, 'get_project_schema', { project: 'OLD' });
    expect(schema.text.split('\n').slice(0, 2)).toEqual(['Old fleet (OLD)', 'Archived.']);
    // The REST list keeps every project: the web splits them (decision 17).
    expect(
      ((await anna.get('/projects').expect(200)).body as { key: string }[]).map((p) => p.key),
    ).toContain('OLD');
  });
});
