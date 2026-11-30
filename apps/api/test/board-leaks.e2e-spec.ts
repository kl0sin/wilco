import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { DB } from '../src/db/db.types.js';
import { usualStays } from '../src/issues/board-cards.js';
import { auditRows, connect, eventRows, one, rows, TEST_MIGRATION_URL } from './support/db.js';
import {
  board,
  createIssue,
  day,
  type Fleet,
  moveCard,
  pastSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// What a rejected prompt or resource read carries, its message with the key it echoes replaced.
const failure = async (work: Promise<unknown>, key: string) => {
  try {
    await work;
  } catch (error) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    return { code, message: String(message).replaceAll(key, '<key>') };
  }
  throw new Error('Expected the read to fail.');
};

describe('a hidden project on the board', () => {
  let f: Fleet;
  let sec: string;
  let due: string;
  let piotrWrite: string;
  let annaLimited: string;
  const id = (name: string) => f.status(name).id;

  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    await createIssue(f, { title: 'Crew switcher in the header' });
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'SEC',
        name: 'Secure',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    sec = (await one(sql<{ id: string }>`select id from project where key = 'SEC'`)).id;
    for (const title of ['Key rotation', 'Audit export'])
      await client(f.app, f.anna).post('/projects/SEC/issues', { title }).expect(201);
    due = (
      await pastSprint(f, { number: 1, start: await day(-20), end: await day(-8), project: sec })
    ).id;
    await pastSprint(f, { number: 2, start: await day(-7), end: await day(6), project: sec });
    await rows(sql`update issue set sprint_id = ${due}::uuid where project_id = ${sec}::uuid`);
    piotrWrite = (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret;
    annaLimited = (
      await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [f.fleet.id] })
    ).secret;
  });
  afterAll(() => f?.app.close());

  it('answers every board route for a hidden project exactly like a missing one, and settles and stamps nothing', async () => {
    const { readAt } = await board(f, '', f.piotr);
    const audits = (await auditRows()).length;
    const routes = (key: string) => [
      client(f.app, f.piotr).get(`/projects/${key}/board`),
      client(f.app, f.piotr).get(`/projects/${key}/board?scope=open`),
      client(f.app, f.piotr).post(`/projects/${key}/board/visit`, { readAt }),
      client(f.app, f.piotr).post(`/projects/${key}/board/move`, {
        key: `${key}-1`,
        fromStatusId: id('To do'),
        toStatusId: id('In progress'),
      }),
    ];
    const answers = async (key: string) =>
      (await Promise.all(routes(key))).map((r) => [r.status, r.body] as const);
    const hidden = await answers('SEC');
    expect(hidden).toEqual(await answers('NOPE'));
    expect(hidden.map(([status]) => status)).toEqual([404, 404, 404, 404]);
    expect(
      (
        await one(
          sql<{ ended_at: Date | null }>`select ended_at from sprint where id = ${due}::uuid`,
        )
      ).ended_at,
    ).toBeNull();
    expect(
      await rows(
        sql`select 1 from board_visit where user_id = ${f.piotr.userId}::uuid and project_id = ${sec}::uuid`,
      ),
    ).toEqual([]);
    expect((await auditRows()).length).toBe(audits);
  });

  const dueEnded = async () =>
    (await one(sql<{ ended_at: Date | null }>`select ended_at from sprint where id = ${due}::uuid`))
      .ended_at;

  it('keeps a hidden project out of get_board', async () => {
    const mcp = await mcpClient(f.app, piotrWrite, 'modern');
    try {
      const hidden = await callTool(mcp, 'get_board', { project: 'SEC' });
      expect(hidden).toEqual(await callTool(mcp, 'get_board', { project: 'NOPE' }));
      expect(hidden.isError).toBe(true);
      expect(await callTool(mcp, 'start_issue', { key: 'SEC-1' })).toEqual(
        await callTool(mcp, 'start_issue', { key: 'NOPE-1' }),
      );
      // Nothing is settled for a project the caller cannot read.
      expect(await dueEnded()).toBeNull();
    } finally {
      await mcp.close();
    }
  });

  it('keeps a hidden issue out of the start prompt and the brief resource', async () => {
    const mcp = await mcpClient(f.app, piotrWrite, 'modern');
    try {
      const prompt = (key: string) =>
        failure(mcp.getPrompt({ name: 'start', arguments: { key } }), key);
      const brief = (key: string) =>
        failure(mcp.readResource({ uri: `wilco://issues/${key}/brief` }), key);
      expect(await prompt('SEC-1')).toEqual(await prompt('NOPE-1'));
      expect(await brief('SEC-1')).toEqual(await brief('NOPE-1'));
    } finally {
      await mcp.close();
    }
  });

  it('keeps a limited token inside its limit', async () => {
    const seen = (await eventRows()).length;
    const mcp = await mcpClient(f.app, annaLimited, 'modern');
    try {
      expect(await callTool(mcp, 'start_issue', { key: 'SEC-1' })).toEqual(
        await callTool(mcp, 'start_issue', { key: 'NOPE-1' }),
      );
      expect(await callTool(mcp, 'get_board', { project: 'SEC' })).toEqual(
        await callTool(mcp, 'get_board', { project: 'NOPE' }),
      );
      expect(
        await failure(mcp.readResource({ uri: 'wilco://issues/SEC-1/brief' }), 'SEC-1'),
      ).toEqual(await failure(mcp.readResource({ uri: 'wilco://issues/NOPE-1/brief' }), 'NOPE-1'));
      expect((await eventRows()).length).toBe(seen);
      expect(await dueEnded()).toBeNull();
      expect(
        (
          await one(
            sql<{
              assignee_id: string | null;
            }>`select assignee_id from issue where project_id = ${sec}::uuid and number = 1`,
          )
        ).assignee_id,
      ).toBeNull();
    } finally {
      await mcp.close();
    }
  });

  it('answers an anchor of a hidden project as unknown', async () => {
    const move = (before: string) =>
      moveCard(f, {
        key: 'FLT-1',
        fromStatusId: id('To do'),
        toStatusId: id('In progress'),
        before,
      });
    const hidden = await move('SEC-1');
    expect([hidden.status, hidden.body]).toEqual([
      422,
      {
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { before: 'unknown' },
      },
    ]);
    expect(hidden.body).toEqual((await move('NOPE-1')).body);
  });

  it("keeps a hidden project's signals out", async () => {
    const since = (await one(sql<{ now: Date }>`select now() as now`)).now.toISOString();
    // Anna changes SEC's issues after `since`: a title, and moves that make stays.
    await client(f.app, f.anna)
      .patch('/issues/SEC-1', { version: 1, title: 'Key rotation every 90 days' })
      .expect(200);
    const secInProgress = (
      await one(
        sql<{
          id: string;
        }>`select id from status where project_id = ${sec}::uuid and name = 'In progress'`,
      )
    ).id;
    const secToDo = (
      await one(
        sql<{
          id: string;
        }>`select id from status where project_id = ${sec}::uuid and name = 'To do'`,
      )
    ).id;
    for (const [version, to] of [
      [2, secInProgress],
      [3, secToDo],
    ] as const)
      await client(f.app, f.anna)
        .post('/issues/SEC-1/transition', { version, toStatusId: to })
        .expect(200);
    // And FLT has one stay of its own.
    await client(f.app, f.anna)
      .post('/issues/FLT-1/transition', { version: 1, toStatusId: id('In progress') })
      .expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-1/transition', { version: 2, toStatusId: id('Code review') })
      .expect(200);
    const answer = await board(f, `?scope=open&since=${encodeURIComponent(since)}`, f.piotr);
    const flt1 = answer.cards.find((card) => card.key === 'FLT-1');
    // FLT-1's own last move is the newest thing on it; nothing of SEC's reaches a card of FLT.
    expect(flt1?.lastChange).toMatchObject({ kind: 'transitioned', newDisplay: 'Code review' });
    const flt2 = answer.cards.find((card) => card.key === 'FLT-2');
    expect(flt2?.changed).toBe(false);
    expect(flt2?.lastChange?.kind).toBe('created');
    expect(Date.parse(flt2?.lastChange?.at ?? '')).toBeLessThan(Date.parse(since));
    for (const card of [...answer.cards, ...answer.done]) {
      expect(card.key.startsWith('FLT-')).toBe(true);
      expect(JSON.stringify(card)).not.toContain('Key rotation');
    }
    const db = connect(TEST_MIGRATION_URL) as unknown as Kysely<DB>;
    try {
      const usual = await usualStays(db, f.fleet.id);
      const fltStatuses = new Set(f.fleet.statuses.map((status) => status.id));
      expect(usual.size).toBeGreaterThan(0);
      expect([...usual.keys()].every((status) => fltStatuses.has(status))).toBe(true);
      expect(usual.get(id('In progress'))?.stays).toBe(1);
    } finally {
      await db.destroy();
    }
  });

  it("never counts a hidden project's change as one outside a view", async () => {
    // Piotr has visited FLT; Anna then changes an issue of SEC, which he cannot read.
    await client(f.app, f.piotr)
      .post('/projects/FLT/board/visit', { readAt: (await board(f, '', f.piotr)).readAt })
      .expect(204);
    await client(f.app, f.anna).patch('/issues/SEC-1', {
      version: 1,
      title: 'Key rotation, monthly',
    });
    expect((await board(f, '?scope=open&label=nothing-here', f.piotr)).changedOutside).toBe(false);
  });
});
