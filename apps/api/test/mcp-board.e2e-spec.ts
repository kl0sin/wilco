import { boardSchema, getBoardOutput } from '@wilco/contracts';
import { sql } from 'kysely';
import * as z from 'zod/mini';
import { boardLines } from '../src/mcp/text.js';
import { auditRows, one, rows } from './support/db.js';
import {
  createIssue,
  day,
  type Fleet,
  pastSprint,
  place,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

const OPEN = ['To do', 'Reopened', 'In progress', 'Code review', 'Ready for QA', 'In QA'];
const cardKeys = (columns: { status: string; cards: { key: string }[] }[]) =>
  Object.fromEntries(
    columns.map(({ status, cards }) => [status, cards.map((card) => card.key)] as const),
  );

describe('get_board', () => {
  let f: Fleet;
  let read: string;
  beforeAll(async () => {
    f = await startFleet();
    for (const title of [
      'Sync stalls when the device clock changes',
      'Crew switcher in the header',
      'Read-only tokens for assistants',
      'Photo upload from the job sheet',
    ])
      await createIssue(f, { title });
    await planSprint(f, { startDate: await day(0) });
    await place(f, { keys: ['FLT-1', 'FLT-2', 'FLT-3'], sprint: 1 });
    await client(f.app, f.anna)
      .post('/issues/FLT-2/transition', { version: 1, toStatusId: f.status('Code review').id })
      .expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-3/transition', {
        version: 1,
        toStatusId: f.status('Closed').id,
        resolution: "Won't do",
      })
      .expect(200);
    read = (await tokenFor(f.app, f.piotr)).secret;
  });
  afterAll(() => f?.app.close());

  it.each(ERAS)(
    'answers the board by columns, in the one order, in both eras (%s)',
    async (era) => {
      const mcp = await mcpClient(f.app, read, era);
      try {
        const result = await callTool(mcp, 'get_board', { project: 'flt' });
        expect(result.isError).toBe(false);
        const output = z.parse(getBoardOutput, result.structured);
        expect(output).toMatchObject({
          scope: 'sprint',
          sprint: { number: 1, name: 'Sprint 1' },
          nextCursor: null,
          doneMore: false,
          archived: false,
        });
        expect(output.columns.map((column) => column.status)).toEqual(OPEN);
        expect(cardKeys(output.columns)).toEqual({
          'To do': ['FLT-1'],
          Reopened: [],
          'In progress': [],
          'Code review': ['FLT-2'],
          'Ready for QA': [],
          'In QA': [],
        });
        expect(output.done).toEqual([
          { status: 'Done', cards: [] },
          {
            status: 'Closed',
            cards: [
              {
                key: 'FLT-3',
                title: 'Read-only tokens for assistants',
                assignee: null,
                size: null,
                resolution: "Won't do",
                stuckDays: null,
                blockedBy: [],
                epic: null,
              },
            ],
          },
        ]);
        expect(result.text).toBe(boardLines(output));
        // A token has no visit (decision 24): nothing of the person's own marks reaches an assistant.
        expect(JSON.stringify(result.structured)).not.toMatch(/changed|lastVisit|readAt/);
      } finally {
        await mcp.close();
      }
    },
  );

  it('answers all open issues with scope open', async () => {
    const mcp = await mcpClient(f.app, read, 'modern');
    try {
      const output = z.parse(
        getBoardOutput,
        (await callTool(mcp, 'get_board', { project: 'FLT', scope: 'open' })).structured,
      );
      expect(output.scope).toBe('open');
      expect(cardKeys(output.columns)['To do']).toEqual(['FLT-1', 'FLT-4']);
      expect(cardKeys(output.columns)['Code review']).toEqual(['FLT-2']);
    } finally {
      await mcp.close();
    }
  });

  // A token has no visit (decision 24): get_board leaves board_visit unread. Taking the role's right to read it shows that: the REST read fails, the tool does not.
  it('never reads board_visit', async () => {
    await client(f.app, f.piotr).get('/projects/FLT/board?scope=open').expect(200);
    const mcp = await mcpClient(f.app, read, 'modern');
    await rows(sql`revoke select on board_visit from wilco_app`);
    try {
      // The test app prints the cause of a 500 by its code only (http/loggable.ts keeps the database's message out of the log): 42501 is insufficient_privilege, and board_visit is the only table this test takes away.
      const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      let printed: string;
      try {
        await client(f.app, f.piotr).get('/projects/FLT/board?scope=open').expect(500);
      } finally {
        printed = stderr.mock.calls.join('');
        stderr.mockRestore();
      }
      expect(printed).toContain('DatabaseError 42501');
      const result = await callTool(mcp, 'get_board', { project: 'FLT', scope: 'open' });
      expect(result.isError).toBe(false);
      expect(cardKeys(z.parse(getBoardOutput, result.structured).columns)['To do']).toEqual([
        'FLT-1',
        'FLT-4',
      ]);
    } finally {
      await rows(sql`grant select on board_visit to wilco_app`);
      await mcp.close();
    }
  });

  it('answers a hidden or missing project like a missing one', async () => {
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'SEC',
        name: 'Secure',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    const mcp = await mcpClient(f.app, read, 'modern');
    try {
      const hidden = await callTool(mcp, 'get_board', { project: 'SEC' });
      const missing = await callTool(mcp, 'get_board', { project: 'NOPE' });
      expect(hidden).toEqual(missing);
      expect(hidden.structured).toMatchObject({ error: { code: 'project_not_found' } });
    } finally {
      await mcp.close();
    }
  });

  it('keeps a limited token inside its limit', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' })
      .expect(201);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    const limited = (await tokenFor(f.app, f.anna, { projectIds: [harbour] })).secret;
    const mcp = await mcpClient(f.app, limited, 'modern');
    try {
      const outside = await callTool(mcp, 'get_board', { project: 'FLT' });
      expect(outside).toEqual(await callTool(mcp, 'get_board', { project: 'NOPE' }));
      expect((await callTool(mcp, 'get_board', { project: 'HRB' })).isError).toBe(false);
    } finally {
      await mcp.close();
    }
  });
});

describe('get_board on a long board', () => {
  let f: Fleet;
  let read: string;
  beforeAll(async () => {
    f = await startFleet();
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
      select ${f.fleet.id}::uuid, n, ${f.type('Task').id}::uuid, ${f.status('To do').id}::uuid,
        'Issue ' || n, ${f.anna.userId}::uuid, 'b' || lpad(n::text, 4, '0')
      from generate_series(1, 205) as n`);
    await rows(sql`update project set next_issue_number = 206 where id = ${f.fleet.id}::uuid`);
    read = (await tokenFor(f.app, f.piotr)).secret;
  });
  afterAll(() => f?.app.close());

  it('pages with the cursor and says how to read on', async () => {
    const mcp = await mcpClient(f.app, read, 'modern');
    try {
      const first = await callTool(mcp, 'get_board', { project: 'FLT', scope: 'open' });
      const page = z.parse(getBoardOutput, first.structured);
      expect(page.nextCursor).not.toBeNull();
      expect(cardKeys(page.columns)['To do']).toHaveLength(200);
      expect(first.text.split('\n').at(-1)).toBe(`More: call again with cursor ${page.nextCursor}`);
      const second = z.parse(
        getBoardOutput,
        (
          await callTool(mcp, 'get_board', {
            project: 'FLT',
            scope: 'open',
            cursor: page.nextCursor,
          })
        ).structured,
      );
      expect(cardKeys(second.columns)['To do']).toEqual([
        'FLT-201',
        'FLT-202',
        'FLT-203',
        'FLT-204',
        'FLT-205',
      ]);
      expect(second.nextCursor).toBeNull();
      // The Done column came with the first page; a later one names no done status.
      expect(page.done.map((column) => column.status)).toEqual(['Done', 'Closed']);
      expect(second.done).toEqual([]);
      expect([page.doneMore, second.doneMore]).toEqual([false, false]);
    } finally {
      await mcp.close();
    }
  });

  it('settles a sprint whose last day passed', async () => {
    const due = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    await rows(sql`update issue set sprint_id = ${due.id}::uuid where number = 1`);
    const ended = (await auditRows('sprint_ended')).length;
    const mcp = await mcpClient(f.app, read, 'modern');
    try {
      const result = await callTool(mcp, 'get_board', { project: 'FLT' });
      expect(result.isError).toBe(false);
      expect(result.structured).toMatchObject({ scope: 'open', sprint: null });
    } finally {
      await mcp.close();
    }
    expect(
      (await one(sql<{ ended_at: Date | null }>`select ended_at from sprint where id = ${due.id}`))
        .ended_at,
    ).not.toBeNull();
    expect((await auditRows('sprint_ended')).length).toBe(ended + 1);
  });

  // Shared by the links and epics plans: a card blocked and in an epic carries both, over REST and over MCP.
  it('gives a card that is blocked and in an epic both its blockers and its epic', async () => {
    const epic = await createIssue(f, { title: 'Depot handover', typeId: f.type('Epic').id });
    const card = await createIssue(f, { title: 'Handover sheet for the night shift' });
    const blocker = await createIssue(f, { title: 'Depot floor scanner drops reads' });
    await client(f.app, f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: blocker.key })
      .expect(201);
    // The open scope runs to many pages by now; a sprint of its own puts the card on the first.
    const sprint = (await planSprint(f, { startDate: await day(0) })).sprints.at(-1)?.number;
    await place(f, { keys: [card.key], sprint });
    await place(f, { keys: [card.key], parent: epic.key });
    const rest = boardSchema
      .parse((await client(f.app, f.piotr).get('/projects/FLT/board').expect(200)).body)
      .cards.find((c) => c.key === card.key);
    expect(rest?.parent).toEqual({ key: epic.key, title: 'Depot handover', color: epic.epicColor });
    expect(rest?.blockedBy.map((b) => b.key)).toEqual([blocker.key]);
    const mcp = await mcpClient(f.app, read, 'modern');
    try {
      const output = z.parse(
        getBoardOutput,
        (await callTool(mcp, 'get_board', { project: 'FLT' })).structured,
      );
      const tool = output.columns.flatMap((column) => column.cards).find((c) => c.key === card.key);
      expect(tool?.epic).toBe(epic.key);
      expect(tool?.blockedBy.map((b) => b.key)).toEqual([blocker.key]);
    } finally {
      await mcp.close();
    }
  });
});
