import type { Client } from '@modelcontextprotocol/client';
import type { CreatedToken, Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { eventRows, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

describe.each(ERAS)('the write tools (%s)', (era) => {
  let f: Fleet;
  let token: CreatedToken;
  let mcp: Client;
  beforeAll(async () => {
    f = await startFleet();
    token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
    mcp = await mcpClient(f.app, token.secret, era, 'Claude Code');
  });
  afterAll(async () => {
    await mcp?.close();
    await f?.app.close();
  });
  // An issue's row id by its key: the structured answers carry none.
  const idOf = async (key: string) =>
    (
      await rows(
        sql<{
          id: string;
        }>`select i.id from issue i join project p on p.id = i.project_id where p.key || '-' || i.number = ${key}`,
      )
    )[0]?.id ?? '';
  const issueOf = (result: { structured?: Record<string, unknown> | undefined }) =>
    (result.structured as { issue: Issue }).issue;

  it("writes each change as the owner over MCP, with the token and the client's name", async () => {
    const created = await callTool(mcp, 'create_issue', {
      project: 'flt',
      title: 'Map loads slowly',
      type: ' bug ',
      assignee: 'me',
      labels: ['map'],
    });
    const issue = issueOf(created);
    expect(created.text).toMatch(
      /^Created FLT-1: Map loads slowly \(version 1\)\.\n\nFLT-1: Map loads slowly\nType: Bug\n/,
    );
    expect(issue).toMatchObject({
      key: 'FLT-1',
      type: { name: 'Bug' },
      assignee: { id: f.piotr.userId },
    });
    // Lean: no row id, and no channel the history already holds.
    expect(issue).not.toHaveProperty('id');
    expect(issue).not.toHaveProperty('createdVia');
    const updated = await callTool(mcp, 'update_issue', {
      key: 'FLT-1',
      version: 1,
      priority: 'high',
      title: 'Map loads slowly on tablets',
    });
    expect(updated.text).toBe('Updated FLT-1 to version 2: title, priority.');
    expect(issueOf(updated)).toMatchObject({ version: 2, priority: 'high' });
    const moved = await callTool(mcp, 'transition_issue', {
      key: 'flt-1',
      version: 2,
      to: 'in progress',
      note: 'Looking at it.',
    });
    expect(moved.text).toBe('Moved FLT-1 from To do to In progress (version 3).');
    expect(issueOf(moved)).toMatchObject({ version: 3, status: { name: 'In progress' } });
    const events = await eventRows(await idOf(issue.key));
    expect(events.map((row) => [row.kind, row.field_key])).toEqual([
      ['created', null],
      ['field_changed', 'title'],
      ['field_changed', 'priority'],
      ['transitioned', 'status'],
    ]);
    expect(
      new Set(
        events.map((row) =>
          JSON.stringify([
            row.actor_id,
            row.via,
            row.credential_kind,
            row.credential_id,
            row.client_name,
          ]),
        ),
      ),
    ).toEqual(
      new Set([
        JSON.stringify([
          f.piotr.userId,
          'mcp',
          'token',
          token.token.id,
          era === 'modern' ? 'Claude Code' : 'wilco-e2e-agent/1',
        ]),
      ]),
    );
    expect(new Set(events.map((row) => row.request_id)).size).toBe(3); // one request per call
    expect(events.at(-1)?.meta).toEqual({ note: 'Looking at it.' });
    // The history tells it back with the channel and the client's name.
    expect((await callTool(mcp, 'get_issue_history', { key: 'FLT-1' })).text).toContain(
      `Piotr, over MCP (${era === 'modern' ? 'Claude Code' : 'wilco-e2e-agent/1'}): moved this from To do to In progress, note "Looking at it."`,
    );
  });
  it('answers a repeat of a create with the same id with the first issue', async () => {
    const id = await uuidv7();
    const first = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Once', id });
    const before = (await eventRows()).length;
    const again = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Once', id });
    expect(issueOf(again).key).toBe(issueOf(first).key);
    // The text's "already exists" is in the structured part too (live test 2).
    expect([first.structured?.['created'], again.structured?.['created']]).toEqual([true, false]);
    expect(again.text).toMatch(
      new RegExp(
        `^${issueOf(first).key} already exists: your earlier call with this id created it\\.`,
      ),
    );
    expect((await eventRows()).length).toBe(before);
  });
  it('shows the custom values of the issue a repeated create answers', async () => {
    const anna = client(f.app, f.anna);
    const due = (await anna.post('/fields', { name: 'Due', type: 'date' }).expect(201)).body as {
      id: string;
    };
    await anna
      .put(`/projects/FLT/fields/${due.id}`, {
        version: await f.version(),
        enabled: true,
        required: false,
        typeIds: null,
      })
      .expect(200);
    const id = await uuidv7();
    const first = issueOf(
      await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Dated', id }),
    );
    expect(first.customValues).toEqual({});
    await anna
      .patch(`/issues/${first.key}`, { version: 1, customValues: { [due.id]: '2026-12-12' } })
      .expect(200);
    const again = await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Dated', id });
    expect(again.text.split('\n')).toContain('Due: 2026-12-12');
  });
  it('gives a readable conflict for a stale version, and saves nothing', async () => {
    const issue = issueOf(
      await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Contested' }),
    );
    await client(f.app, f.anna)
      .patch(`/issues/${issue.key}`, { version: 1, title: 'Changed in the browser' })
      .expect(200);
    const before = (await eventRows(await idOf(issue.key))).length;
    const result = await callTool(mcp, 'update_issue', {
      key: issue.key,
      version: 1,
      title: 'From the assistant',
    });
    expect(result).toEqual({
      isError: true,
      text: 'This issue has changed since you loaded it. Call get_issue, then apply your change to version 2.',
      structured: {
        error: {
          code: 'version_conflict',
          message: 'This issue has changed since you loaded it.',
          version: 2,
        },
      },
    });
    expect(
      await callTool(mcp, 'transition_issue', { key: issue.key, version: 1, to: 'Done' }),
    ).toEqual(result);
    expect((await eventRows(await idOf(issue.key))).length).toBe(before);
  });
  it('lists the names it takes when one does not match', async () => {
    const issue = issueOf(await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Names' }));
    expect(
      (await callTool(mcp, 'create_issue', { project: 'FLT', title: 'x', type: 'Story' })).text,
    ).toBe('Fleet has no type "Story". Its types are: Task, Bug, Epic.');
    expect(
      (await callTool(mcp, 'update_issue', { key: issue.key, version: 1, type: 'Story' }))
        .structured,
    ).toEqual({
      error: {
        code: 'unknown_type',
        message: 'Fleet has no type "Story". Its types are: Task, Bug, Epic.',
      },
    });
    expect(
      (await callTool(mcp, 'transition_issue', { key: issue.key, version: 1, to: 'Doing' })).text,
    ).toMatch(
      /^FLT-\d+ cannot move to "Doing"\. It can move to: Reopened, In progress, .*Closed\.$/,
    );
    expect(
      (await callTool(mcp, 'transition_issue', { key: issue.key, version: 1, to: 'closed' })).text,
    ).toBe("Closed needs a resolution: Duplicate, Won't do, No repro.");
    expect(
      (
        await callTool(mcp, 'transition_issue', {
          key: issue.key,
          version: 1,
          to: 'Closed',
          resolution: 'Fixed',
        })
      ).text,
    ).toBe("Closed takes these resolutions: Duplicate, Won't do, No repro.");
    expect(
      (
        await callTool(mcp, 'transition_issue', {
          key: issue.key,
          version: 1,
          to: 'In progress',
          resolution: 'Fixed',
        })
      ).structured,
    ).toEqual({
      error: { code: 'resolution_invalid', message: 'In progress takes no resolution.' },
    });
    const closed = await callTool(mcp, 'transition_issue', {
      key: issue.key,
      version: 1,
      to: 'Closed',
      resolution: "won't DO",
    });
    expect(issueOf(closed)).toMatchObject({ status: { name: 'Closed' }, resolution: "Won't do" });
    expect(
      (
        await callTool(mcp, 'transition_issue', {
          key: issue.key,
          version: 2,
          to: 'Closed',
          resolution: 'Duplicate',
        })
      ).structured,
    ).toEqual({ error: expect.objectContaining({ code: 'same_status' }) });
    // A type in another case, on update.
    const typed = await callTool(mcp, 'update_issue', { key: issue.key, version: 2, type: 'EPIC' });
    expect([typed.text, issueOf(typed).type.name]).toEqual([
      `Updated ${issue.key} to version 3: type.`,
      'Epic',
    ]);
  });
  it('assigns to nobody, and refuses a person who cannot be assigned', async () => {
    const issue = issueOf(
      await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Owners', assignee: 'me' }),
    );
    expect(
      issueOf(await callTool(mcp, 'update_issue', { key: issue.key, version: 1, assignee: null }))
        .assignee,
    ).toBeNull();
    const result = await callTool(mcp, 'update_issue', {
      key: issue.key,
      version: 2,
      assignee: await uuidv7(),
    });
    expect(result.structured).toEqual({
      error: {
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { assignee: 'unknown' },
      },
    });
    expect(result.text).toBe('Some fields are not valid. Check these fields: assignee.');
  });
  it('answers an update that changes nothing with the issue as it is', async () => {
    const issue = issueOf(await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Still' }));
    const result = await callTool(mcp, 'update_issue', { key: issue.key, version: 1 });
    expect([result.isError, issueOf(result).version, result.text]).toEqual([
      false,
      1,
      `Nothing to change on ${issue.key} (version 1).`,
    ]);
  });
  it('answers a hidden project or issue exactly like a missing one, with or without names to resolve, and writes nothing', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'SEC', name: 'Secret', template: 'simple' })
      .expect(201);
    await client(f.app, f.anna).post('/projects/SEC/issues', { title: 'Hidden' }).expect(201);
    await rows(sql`update project set visibility = 'private' where key = 'SEC'`);
    try {
      const before = (await eventRows()).length;
      for (const [hidden, missing] of [
        [
          { project: 'SEC', title: 'x' },
          { project: 'NOPE', title: 'x' },
        ],
        [
          { project: 'SEC', title: 'x', type: 'Task' },
          { project: 'NOPE', title: 'x', type: 'Task' },
        ],
      ])
        expect(await callTool(mcp, 'create_issue', hidden)).toEqual(
          await callTool(mcp, 'create_issue', missing),
        );
      for (const args of [
        { version: 1, title: 'x' },
        { version: 1, type: 'Task' },
        { version: 1, assignee: 'me' },
      ])
        expect(await callTool(mcp, 'update_issue', { key: 'SEC-1', ...args })).toEqual(
          await callTool(mcp, 'update_issue', { key: 'FLT-999', ...args }),
        );
      for (const args of [
        { version: 1, to: 'Done' },
        { version: 1, to: 'Nowhere' },
      ])
        expect(await callTool(mcp, 'transition_issue', { key: 'SEC-1', ...args })).toEqual(
          await callTool(mcp, 'transition_issue', { key: 'FLT-999', ...args }),
        );
      expect(
        (await callTool(mcp, 'update_issue', { key: 'SEC-1', version: 1, type: 'Task' }))
          .structured,
      ).toEqual({ error: { code: 'issue_not_found', message: 'Issue not found' } });
      expect((await eventRows()).length).toBe(before);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'SEC'`);
    }
  });
  it('answers project_archived for a write in an archived project', async () => {
    const issue = issueOf(await callTool(mcp, 'create_issue', { project: 'FLT', title: 'Frozen' }));
    const anna = client(f.app, f.anna);
    await anna.post('/projects/FLT/archive', { version: await f.version() }).expect(200);
    try {
      const before = (await eventRows()).length;
      const archived = {
        isError: true,
        text: expect.stringContaining('This project is archived.'),
        structured: { error: { code: 'project_archived', message: 'This project is archived.' } },
      };
      expect(await callTool(mcp, 'create_issue', { project: 'FLT', title: 'x' })).toEqual(archived);
      expect(
        await callTool(mcp, 'update_issue', { key: issue.key, version: 1, title: 'x' }),
      ).toEqual(archived);
      expect(
        await callTool(mcp, 'transition_issue', { key: issue.key, version: 1, to: 'Done' }),
      ).toEqual(archived);
      expect((await eventRows()).length).toBe(before);
      expect((await callTool(mcp, 'get_issue', { key: issue.key })).isError).toBe(false);
    } finally {
      await anna.post('/projects/FLT/unarchive', { version: await f.version() }).expect(200);
    }
  });
});
