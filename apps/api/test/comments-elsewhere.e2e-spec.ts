import type { Client } from '@modelcontextprotocol/client';
import {
  type BoardCard,
  boardSchema,
  getIssueHistoryOutput,
  historyPageSchema,
  type ProjectListItem,
  projectListSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedChangeAt, seedComment } from './support/comments.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Comments live in the issue page's stream only: board cards, the project list and the existing history answer exactly what they answered before any comment (comments design, "Other readers of issue_event do not count comments"; open question 11).
describe('comment events outside the issue page', () => {
  let f: Fleet;
  let jan: Person;
  let mcp: Client;
  let dsp14: string;
  let threeDaysAgo: string;

  // Noon UTC `days` days before today, as an instant: always in the past, so issue_event's `occurred_at <= recorded_at` holds.
  const noon = async (days: number) =>
    (
      await one(
        sql<{
          at: Date;
        }>`select ((date_trunc('day', now() at time zone 'UTC') - make_interval(days => ${days}::int) + interval '12 hours') at time zone 'UTC') as at`,
      )
    ).at.toISOString();
  // One issue numbered `number` in the project, written with the owner role so it brings no `created` event of today.
  const seedIssue = async (key: string, number: number, title: string) =>
    (
      await one(sql<{ id: string }>`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
        select p.id, ${number}, t.id, s.id, ${title}, ${f.anna.userId}::uuid, ${`n${number}`}
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        where p.key = ${key}
        returning id`)
    ).id;

  const card = async (): Promise<BoardCard> => {
    const board = boardSchema.parse(
      (await client(f.app, f.anna).get('/projects/DSP/board').expect(200)).body,
    );
    const found = board.cards.find((c) => c.key === 'DSP-14');
    if (!found) throw new Error('DSP-14 is not on the board.');
    return found;
  };
  const projects = async (): Promise<ProjectListItem[]> =>
    projectListSchema.parse((await client(f.app, f.anna).get('/projects').expect(200)).body);
  const project = async (key: string): Promise<ProjectListItem> => {
    const found = (await projects()).find((p) => p.key === key);
    if (!found) throw new Error(`${key} is not in the list.`);
    return found;
  };
  const history = async () =>
    historyPageSchema.parse(
      (await client(f.app, f.anna).get('/issues/DSP-14/history').expect(200)).body,
    );
  const mcpHistory = async () => {
    const answer = await callTool(mcp, 'get_issue_history', { key: 'DSP-14' });
    expect(answer.isError).toBe(false);
    return { text: answer.text, structured: getIssueHistoryOutput.parse(answer.structured) };
  };

  let before: {
    card: BoardCard;
    dsp: ProjectListItem;
    order: string[];
    history: Awaited<ReturnType<typeof history>>;
    mcpHistory: Awaited<ReturnType<typeof mcpHistory>>;
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await client(f.app, f.anna).post('/projects', { key, name, template: 'simple' }).expect(201);
    dsp14 = await seedIssue('DSP', 14, 'Route sheet prints twice');
    const dpf1 = await seedIssue('DPF', 1, 'Scanner drops reads');
    // DSP-14's history is on earlier days only; DPF's newest change is between those days and today, so a comment today would move DSP above it.
    threeDaysAgo = await noon(3);
    await seedChangeAt(dsp14, f.anna.userId, threeDaysAgo);
    await seedChangeAt(dsp14, f.piotr.userId, await noon(2));
    await seedChangeAt(dpf1, f.anna.userId, await noon(1));
    // A change an hour earlier, whose request a comment will share below.
    const request = await uuidv7();
    const shared = (
      await one(sql<{ at: Date }>`select ${threeDaysAgo}::timestamptz - interval '1 hour' as at`)
    ).at.toISOString();
    await seedChangeAt(dsp14, f.anna.userId, shared, request);
    // Anna's visit, stamped after every change so far.
    const { readAt } = boardSchema.parse(
      (await client(f.app, f.anna).get('/projects/DSP/board').expect(200)).body,
    );
    await client(f.app, f.anna).post('/projects/DSP/board/visit', { readAt }).expect(204);
    mcp = await mcpClient(f.app, (await tokenFor(f.app, f.anna)).secret, 'modern');

    before = {
      card: await card(),
      dsp: await project('DSP'),
      order: (await projects()).map((p) => p.key),
      history: await history(),
      mcpHistory: await mcpHistory(),
    };
    expect(before.card.changed).toBe(false);
    expect(before.order.slice(0, 2)).toEqual(['DPF', 'DSP']);

    // Today, Jan S., who has never acted in the project, comments; one comment is edited, one deleted by him and one by Piotr.
    await seedComment(dsp14, jan.userId, 'The second copy comes from the depot printer.');
    await seedComment(dsp14, jan.userId, 'Only on Mondays.', { edited: true });
    await seedComment(dsp14, jan.userId, 'Wrong issue.', { deletedBy: jan.userId });
    await seedComment(dsp14, jan.userId, 'Ask Anna K.', { deletedBy: f.piotr.userId });
    // And one comment written in the very request, and at the very time, of an earlier change: history must not take it for a row of that change.
    await seedComment(dsp14, jan.userId, 'Same save as the priority change.', {
      requestId: request,
      at: shared,
    });
    expect(
      await rows(
        sql`select 1 from issue_event where issue_id = ${dsp14}::uuid and comment_id is not null`,
      ),
    ).toHaveLength(8);
  });
  afterAll(async () => {
    await mcp?.close();
    await f?.app.close();
  });

  it("keeps the card's last change", async () => {
    expect((await card()).lastChange).toEqual(before.card.lastChange);
  });

  it("keeps the card's day ticks", async () => {
    expect((await card()).ticks).toEqual(before.card.ticks);
  });

  it('keeps the card unchanged for Anna since her visit', async () => {
    expect((await card()).changed).toBe(false);
  });

  it("keeps the project list's activity line", async () => {
    expect((await project('DSP')).activity).toEqual(before.dsp.activity);
  });

  it("keeps the project list's last change", async () => {
    expect((await project('DSP')).lastChangeAt).toEqual(before.dsp.lastChangeAt);
  });

  it('keeps the order of the project list', async () => {
    expect((await projects()).map((p) => p.key)).toEqual(before.order);
  });

  it("keeps Jan S. out of the project's recent people", async () => {
    const actors = (await project('DSP')).recentActors;
    expect(actors).toEqual(before.dsp.recentActors);
    expect(actors.map((person) => person.id)).not.toContain(jan.userId);
  });

  it('keeps GET /issues/:key/history to changes, as before', async () => {
    expect(await history()).toEqual(before.history);
  });

  it('keeps get_issue_history to changes, as before', async () => {
    expect(await mcpHistory()).toEqual(before.mcpHistory);
  });
});
