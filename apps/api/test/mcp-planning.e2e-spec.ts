import type { Client } from '@modelcontextprotocol/client';
import { getProjectSchemaOutput, issueListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { eventRows, one, rows } from './support/db.js';
import { createIssue, day, type Fleet, planSprint, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

describe.each(ERAS)('planning over MCP (%s)', (era) => {
  let f: Fleet;
  let mcp: Client;
  const backlog = async () =>
    issueListSchema
      .parse(
        (await client(f.app, f.anna).get('/projects/FLT/issues?sprint=backlog').expect(200)).body,
      )
      .items.map((item) => item.key);
  const eventCount = async () =>
    (await one(sql<{ n: number }>`select count(*)::int as n from issue_event`)).n;
  const sprintKeys = (structured: Record<string, unknown> | undefined) =>
    ((structured?.issues ?? []) as { key: string }[]).map((issue) => issue.key).sort();

  beforeAll(async () => {
    f = await startFleet();
    for (const title of [
      'Sync stalls',
      'Crew switcher',
      'Read-only tokens',
      'Photo upload',
      'Dark map style',
    ])
      await createIssue(f, { title });
    await planSprint(f, { startDate: await day(0) });
    await planSprint(f);
    // Harbour: Anna's, with one issue and no sprint (sprints on: Software team).
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' })
      .expect(201);
    await client(f.app, f.anna).post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    // Depot floor: Simple, so sprints off (sprints switch design).
    await client(f.app, f.anna)
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'simple' })
      .expect(201);
    await client(f.app, f.anna)
      .post('/projects/DPF/issues', { title: 'Pallet labels fade' })
      .expect(201);
    await client(f.app, f.anna)
      .post('/projects/DPF/issues', { title: 'Dock door 4 sticks' })
      .expect(201);
    mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      era,
    );
  });
  afterAll(async () => {
    await mcp?.close();
    await f?.app.close();
  });

  it('moves issues into the current sprint by its word in any case, and answers one line per issue', async () => {
    const result = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['flt-1', 'FLT-2'],
      sprint: ' Current ',
    });
    expect(result.isError).toBe(false);
    const sprint = { number: 1, name: 'Sprint 1' };
    expect(result.structured).toEqual({
      issues: [
        { key: 'FLT-1', sprint, parent: null },
        { key: 'FLT-2', sprint, parent: null },
      ],
    });
    expect(result.text.split('\n')).toEqual(['FLT-1: Sprint 1', 'FLT-2: Sprint 1']);
    const issue = await callTool(mcp, 'get_issue', { key: 'FLT-1' });
    const [row] = (
      await eventRows((issue.structured as { issue: { id: string } }).issue.id)
    ).filter((event) => event.field_key === 'sprint');
    expect(row).toMatchObject({
      via: 'mcp',
      credential_kind: 'token',
      actor_id: f.anna.userId,
      client_name: expect.stringContaining('wilco-e2e'),
      new_display: 'Sprint 1',
    });
  });

  it('reorders the backlog with before and after', async () => {
    expect(await backlog()).toEqual(['FLT-3', 'FLT-4', 'FLT-5']);
    const before = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-5'],
      sprint: 'backlog',
      before: 'FLT-3',
    });
    expect(before.text.split('\n')).toEqual(['Placed FLT-5 before FLT-3.', 'FLT-5: backlog']);
    expect(await backlog()).toEqual(['FLT-5', 'FLT-3', 'FLT-4']);
    await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-4'],
      sprint: 'backlog',
      position: 'top',
    });
    expect(await backlog()).toEqual(['FLT-4', 'FLT-5', 'FLT-3']);
    await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-3'],
      sprint: 'backlog',
      after: 'FLT-4',
    });
    expect(await backlog()).toEqual(['FLT-4', 'FLT-3', 'FLT-5']);
  });

  it('answers the same call twice with the same placement and writes once', async () => {
    const call = { keys: ['FLT-5'], sprint: 'backlog', position: 'bottom' };
    const first = await callTool(mcp, 'move_issues_to_sprint', call);
    const events = await eventCount();
    const second = await callTool(mcp, 'move_issues_to_sprint', call);
    expect(second.structured).toEqual(first.structured);
    expect(await eventCount()).toBe(events);
  });

  it("lists the project's sprints when a word matches none, and says when there is no current or next sprint", async () => {
    const unknown = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-3'],
      sprint: 'Sprint 99',
    });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toBe('FLT has no sprint "Sprint 99". Its sprints: Sprint 1, Sprint 2.');
    const events = await eventCount();
    for (const word of ['next', 'current']) {
      const none = await callTool(mcp, 'move_issues_to_sprint', { keys: ['HRB-1'], sprint: word });
      expect([none.isError, none.text]).toEqual([
        true,
        `HRB has no ${word === 'next' ? 'planned' : 'running'} sprint.`,
      ]);
    }
    expect(await eventCount()).toBe(events);
  });

  it('refuses a key of another project as unknown, and the call writes nothing', async () => {
    const events = await eventCount();
    const result = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-3', 'HRB-1'],
      sprint: 'current',
    });
    expect(result.isError).toBe(true);
    expect(result.structured).toMatchObject({
      error: { code: 'validation_failed', fields: { keys: 'unknown' } },
    });
    expect(await eventCount()).toBe(events);
  });

  // The one parser of a key decides its project: a number past the column's range is no issue of any project.
  it('refuses a first key whose number no issue can have as unknown', async () => {
    const result = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-2147483648', 'FLT-1'],
      sprint: 'current',
    });
    expect(result.isError).toBe(true);
    expect(result.structured).toMatchObject({
      error: { code: 'validation_failed', fields: { keys: 'unknown' } },
    });
  });

  it('refuses the same issue twice in any case', async () => {
    const events = await eventCount();
    const result = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['flt-1', 'FLT-1'],
      sprint: 'next',
    });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^Input validation error: .*Each key once/s);
    expect(await eventCount()).toBe(events);
  });

  it('says Sprint: none for a done issue', async () => {
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', { version: 1, toStatusId: f.status('Done').id })
      .expect(200);
    const done = await callTool(mcp, 'get_issue', { key: 'FLT-5' });
    expect(done.text.split('\n')).toContain('Sprint: none');
    const open = await callTool(mcp, 'get_issue', { key: 'FLT-3' });
    expect(open.text.split('\n')).toContain('Sprint: backlog');
  });

  it('searches the current sprint and the backlog', async () => {
    const current = await callTool(mcp, 'search_issues', { project: 'FLT', sprint: 'current' });
    expect(sprintKeys(current.structured)).toEqual(['FLT-1', 'FLT-2']);
    const next = await callTool(mcp, 'search_issues', { project: 'flt', sprint: 'NEXT' });
    expect(sprintKeys(next.structured)).toEqual([]);
    const waiting = await callTool(mcp, 'search_issues', { project: 'FLT', sprint: 'backlog' });
    expect(sprintKeys(waiting.structured)).toEqual(['FLT-3', 'FLT-4']);
    const named = await callTool(mcp, 'search_issues', { project: 'FLT', sprint: 'sprint 1' });
    expect(sprintKeys(named.structured)).toEqual(['FLT-1', 'FLT-2']);
    const alone = await callTool(mcp, 'search_issues', { sprint: 'current' });
    expect([alone.isError, alone.text]).toEqual([true, 'Name the project to search a sprint.']);
  });

  it('describes the open sprints in get_project_schema, in text and structured', async () => {
    const result = await callTool(mcp, 'get_project_schema', { project: 'FLT' });
    const { sprints } = getProjectSchemaOutput.parse(result.structured);
    expect(sprints).toEqual([
      {
        number: 1,
        name: 'Sprint 1',
        goal: '',
        startDate: await day(0),
        endDate: await day(13),
        state: 'active',
      },
      {
        number: 2,
        name: 'Sprint 2',
        goal: '',
        startDate: await day(14),
        endDate: await day(27),
        state: 'planned',
      },
    ]);
    // As sent, before any parse: no version and no tally.
    expect(result.structured?.['sprints']).toEqual(sprints);
    expect(result.text.split('\n')).toContain(
      `Sprints: Sprint 1 (active, ${await day(0)} to ${await day(13)}), Sprint 2 (planned, ${await day(14)} to ${await day(27)})`,
    );
  });

  it("shows the issue's sprint in get_issue", async () => {
    const result = await callTool(mcp, 'get_issue', { key: 'FLT-1' });
    expect(result.text.split('\n')).toContain('Sprint: Sprint 1');
    expect((result.structured as { issue: { sprint: unknown } }).issue.sprint).toEqual({
      number: 1,
      name: 'Sprint 1',
    });
  });

  it('refuses a name two open sprints share', async () => {
    await rows(
      sql`update sprint set name = 'Hardening' where project_id = ${f.fleet.id}::uuid and number in (1, 2)`,
    );
    try {
      const events = await eventCount();
      const result = await callTool(mcp, 'move_issues_to_sprint', {
        keys: ['FLT-3'],
        sprint: 'hardening',
      });
      expect([result.isError, result.text]).toEqual([
        true,
        'FLT has 2 sprints named "Hardening": Sprint numbers 1 and 2. Use current or next, or rename one of them.',
      ]);
      const search = await callTool(mcp, 'search_issues', { project: 'FLT', sprint: 'Hardening' });
      expect(search.isError).toBe(true);
      expect(await eventCount()).toBe(events);
    } finally {
      await rows(
        sql`update sprint set name = 'Sprint ' || number where project_id = ${f.fleet.id}::uuid`,
      );
    }
  });

  it('does not offer move_issues_to_sprint to a read token, and refuses it if called', async () => {
    const reader = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:read' })).secret,
      era,
    );
    try {
      const { tools } = await reader.listTools();
      expect(tools.map((tool) => tool.name)).not.toContain('move_issues_to_sprint');
      await expect(
        reader.callTool({
          name: 'move_issues_to_sprint',
          arguments: { keys: ['FLT-3'], sprint: 'current' },
        }),
      ).rejects.toThrow(/Tool move_issues_to_sprint not found/);
    } finally {
      await reader.close();
    }
  });

  describe('in a project with sprints off', () => {
    const OFF = 'Depot floor does not use sprints. A project Admin turns them on in Settings.';
    const dpfCount = async () =>
      (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from issue i join project p on p.id = i.project_id where p.key = 'DPF'`,
        )
      ).n;

    const dpfList = async () =>
      issueListSchema
        .parse(
          (await client(f.app, f.anna).get('/projects/DPF/issues?sprint=backlog').expect(200)).body,
        )
        .items.map((item) => item.key);

    it('refuses move_issues_to_sprint into a sprint, and reorders the one list with "backlog"', async () => {
      const events = await eventCount();
      for (const sprint of ['current', 'next', 'Sprint 1']) {
        const result = await callTool(mcp, 'move_issues_to_sprint', { keys: ['DPF-1'], sprint });
        expect([result.isError, result.text]).toEqual([true, OFF]);
      }
      expect(await eventCount()).toBe(events);
      expect(await dpfList()).toEqual(['DPF-1', 'DPF-2']);
      const top = await callTool(mcp, 'move_issues_to_sprint', {
        keys: ['DPF-2'],
        sprint: 'backlog',
        position: 'top',
      });
      expect(top.isError).toBe(false);
      expect(await dpfList()).toEqual(['DPF-2', 'DPF-1']);
      const after = await callTool(mcp, 'move_issues_to_sprint', {
        keys: ['DPF-2'],
        sprint: 'Backlog',
        after: 'DPF-1',
      });
      expect(after.text.split('\n')).toEqual(['Placed DPF-2 after DPF-1.', 'DPF-2: backlog']);
      expect(await dpfList()).toEqual(['DPF-1', 'DPF-2']);
    });

    it('refuses create_issue with a sprint before it creates anything, and takes "backlog"', async () => {
      const before = await dpfCount();
      const result = await callTool(mcp, 'create_issue', {
        project: 'DPF',
        title: 'Forklift 2 battery',
        sprint: 'next',
      });
      expect([result.isError, result.text]).toEqual([true, OFF]);
      expect(await dpfCount()).toBe(before);
      const made = await callTool(mcp, 'create_issue', {
        project: 'DPF',
        title: 'Forklift 3 battery',
        sprint: 'backlog',
      });
      expect(made.isError).toBe(false);
      expect(await dpfCount()).toBe(before + 1);
    });

    it('refuses a sprint in search_issues, and lists the open issues for "backlog"', async () => {
      const refused = await callTool(mcp, 'search_issues', { project: 'DPF', sprint: 'current' });
      expect([refused.isError, refused.text]).toEqual([true, OFF]);
      const open = await callTool(mcp, 'search_issues', { project: 'DPF', sprint: 'backlog' });
      expect(open.isError).toBe(false);
      expect(open.text).toContain('DPF-1');
    });

    it('leaves the sprint out of an issue, and says Sprints: off in the project', async () => {
      const issue = await callTool(mcp, 'get_issue', { key: 'DPF-1' });
      expect(issue.text).not.toMatch(/^Sprint:/m);
      expect((issue.structured as { issue: object }).issue).not.toHaveProperty('sprint');
      const schema = await callTool(mcp, 'get_project_schema', { project: 'DPF' });
      expect(schema.text.split('\n')).toContain('Sprints: off');
      expect(getProjectSchemaOutput.parse(schema.structured)).toMatchObject({
        usesSprints: false,
        sprints: [],
      });
      const fleet = await callTool(mcp, 'get_project_schema', { project: 'FLT' });
      expect(getProjectSchemaOutput.parse(fleet.structured).usesSprints).toBe(true);
    });
  });

  // Last: it ends sprint 1.
  it('settles before it reads sprints', async () => {
    await rows(
      sql`update sprint set start_date = ${await day(-14)}::date, end_date = ${await day(-1)}::date where project_id = ${f.fleet.id}::uuid and number = 1`,
    );
    const result = await callTool(mcp, 'move_issues_to_sprint', {
      keys: ['FLT-3'],
      sprint: 'current',
    });
    expect([result.isError, result.text]).toEqual([
      true,
      'FLT has no running sprint. Its sprints: Sprint 2.',
    ]);
    expect(
      (
        await one(
          sql<{
            ended: boolean;
          }>`select ended_at is not null as ended from sprint where project_id = ${f.fleet.id}::uuid and number = 1`,
        )
      ).ended,
    ).toBe(true);
  });
});
