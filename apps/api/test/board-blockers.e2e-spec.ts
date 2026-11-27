import { type Board, type BoardCard, boardSchema } from '@wilco/contracts';
import { CompiledQuery, type Kysely, sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { BoardService } from '../src/issues/board.service.js';
import { IssueService } from '../src/issues/issue.service.js';
import { blockersQuery } from '../src/issues/link-rows.js';
import { countQueries, one, rows } from './support/db.js';
import { type Fleet, ownerAccess, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { bulkRank, seedIssue, seedLink, setDeleted, setDone } from './support/links.js';

// A board card's open blockers, read with the cards in the same snapshot, one query a page (links plan, task 1.6; design "The board's blockers", "Blocked"). Piotr reads Dispatch (DSP), Depot floor (DPF) and Yard (YRD, archived), and not Harbour (HRB).
describe("a board card's blockers", () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const board = async (key = 'DSP', who: Person = f.piotr): Promise<Board> =>
    boardSchema.parse((await as(who).get(`/projects/${key}/board`).expect(200)).body);
  const cardOf = async (key: string, who: Person = f.piotr): Promise<BoardCard> => {
    const read = await board(key.split('-')[0], who);
    const found = [...read.cards, ...read.done].find((card) => card.key === key);
    if (!found) throw new Error(`${key} is not on the board.`);
    return found;
  };
  const blockers = async (key: string, who: Person = f.piotr) =>
    (await cardOf(key, who)).blockedBy.map((blocker) => blocker.key);

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
      ['YRD', 'Yard', 'organisation'],
      ['QRY', 'Quarry', 'organisation'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('lists the open blockers the reader can see, oldest link first, drawn as list rows', async () => {
    const card = await issue('DSP', 'Route sheet prints twice');
    const first = await issue('DPF', 'Depot printer drops the second page');
    const second = await issue('DSP', 'Printer driver update');
    const hidden = await issue('HRB', 'Berth plan for the night shift');
    await seedLink(first.id, card.id, 'blocks', f.anna.userId);
    await seedLink(hidden.id, card.id, 'blocks', f.anna.userId);
    await seedLink(second.id, card.id, 'blocks', f.anna.userId);
    // Neither a relates nor a duplicate blocks, nor does the card block anything back onto itself.
    await seedLink(card.id, (await issue('DSP', 'Route sheet email')).id, 'blocks', f.anna.userId);
    await seedLink(
      card.id,
      (await issue('DSP', 'Same route sheet bug')).id,
      'duplicates',
      f.anna.userId,
    );
    await seedLink(
      card.id,
      (await issue('DSP', 'Route sheet layout')).id,
      'relates',
      f.anna.userId,
    );
    expect(await blockers(card.key)).toEqual([first.key, second.key]);
    // An Owner sees the private one too, in its place.
    expect(await blockers(card.key, f.anna)).toEqual([first.key, hidden.key, second.key]);
    const listed = (await as(f.piotr).get('/projects/DPF/issues').expect(200)).body.items.find(
      (item: { key: string }) => item.key === first.key,
    );
    expect((await cardOf(card.key)).blockedBy[0]).toEqual({
      key: listed.key,
      title: listed.title,
      status: listed.status,
      assignee: listed.assignee,
    });
  });

  it('stops counting a done blocker and counts it again once reopened', async () => {
    const card = await issue('DSP', 'Cold store door alarm');
    const blocker = await issue('DSP', 'Door sensor battery');
    await seedLink(blocker.id, card.id, 'blocks', f.anna.userId);
    expect(await blockers(card.key)).toEqual([blocker.key]);
    await setDone(blocker.id);
    expect(await blockers(card.key)).toEqual([]);
    await setDone(blocker.id, false);
    expect(await blockers(card.key)).toEqual([blocker.key]);
  });

  it('gives a done card no blockers', async () => {
    const card = await issue('DSP', 'Pallet labels print blank');
    const blocker = await issue('DSP', 'Label printer out of ribbon');
    await seedLink(blocker.id, card.id, 'blocks', f.anna.userId);
    await setDone(card.id);
    const done = (await board()).done.find((c) => c.key === card.key);
    expect(done?.blockedBy).toEqual([]);
  });

  it('keeps an open blocker of an archived project blocking', async () => {
    const card = await issue('DSP', 'Yard gate log');
    const blocker = await issue('YRD', 'Gate barrier sensor');
    await seedLink(blocker.id, card.id, 'blocks', f.anna.userId);
    const version = (await as(f.anna).get('/projects/YRD/settings').expect(200)).body.project
      .configVersion as number;
    await as(f.anna).post('/projects/YRD/archive', { version }).expect(200);
    expect(await blockers(card.key)).toEqual([blocker.key]);
  });

  it('hides a deleted blocker, a removed link and brings a restored blocker back', async () => {
    const card = await issue('DSP', 'Van check sheet');
    const deleted = await issue('DSP', 'Old van check form');
    const removed = await issue('DSP', 'Van tyre order');
    await seedLink(deleted.id, card.id, 'blocks', f.anna.userId);
    await seedLink(removed.id, card.id, 'blocks', f.anna.userId, { removedBy: f.anna.userId });
    await setDeleted(deleted.id, f.anna.userId);
    expect(await blockers(card.key)).toEqual([]);
    await setDeleted(deleted.id, f.anna.userId, false);
    expect(await blockers(card.key)).toEqual([deleted.key]);
  });

  it('stands a loop of blockers in the table', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Loading bay rota'),
      await issue('DSP', 'Bay door repair'),
      await issue('DSP', 'Door contractor visit'),
    ];
    await seedLink(a.id, b.id, 'blocks', f.anna.userId);
    await seedLink(b.id, c.id, 'blocks', f.anna.userId);
    await seedLink(c.id, a.id, 'blocks', f.anna.userId);
    expect(await blockers(a.key)).toEqual([c.key]);
    expect(await blockers(b.key)).toEqual([a.key]);
    expect(await blockers(c.key)).toEqual([b.key]);
  });

  it('reads the blockers of a page in one query, with no blocked card, one and twenty', async () => {
    const owner = await ownerAccess(f.anna.userId);
    const service = f.app.get(BoardService);
    const cards = [];
    for (let n = 0; n < 21; n++) cards.push(await issue('QRY', `Quarry truck ${n + 1}`));
    const linkQueries = async () => {
      const { result, queries } = await countQueries(() => service.read(owner, 'QRY', {}));
      return {
        blocked: result.cards.filter((card) => card.blockedBy.length > 0).length,
        queries: queries.filter((text) => text.includes('issue_link')),
      };
    };
    const none = await linkQueries();
    expect(none.blocked).toBe(0);
    expect(none.queries).toHaveLength(1);
    await seedLink(cards[20]!.id, cards[0]!.id, 'blocks', f.anna.userId);
    const once = await linkQueries();
    expect(once.blocked).toBe(1);
    expect(once.queries).toHaveLength(1);
    for (let n = 1; n < 20; n++)
      await seedLink(cards[20]!.id, cards[n]!.id, 'blocks', f.anna.userId);
    const twenty = await linkQueries();
    expect(twenty.blocked).toBe(20);
    expect(twenty.queries).toHaveLength(1);
  });

  it('leaves the issue list, the backlog and the search unchanged, byte for byte', async () => {
    const a = await issue('DPF', 'Forklift charger trips');
    const b = await issue('DPF', 'Bay lights on the night shift');
    const owner = await ownerAccess(f.anna.userId);
    const answers = async () => ({
      list: (await as(f.piotr).get('/projects/DPF/issues').expect(200)).text,
      backlog: (await as(f.piotr).get('/projects/DPF/issues?sprint=backlog').expect(200)).text,
      find: (await as(f.piotr).get('/issues?text=night&limit=20').expect(200)).text,
      search: JSON.stringify(
        await f.app
          .get(IssueService)
          .search(owner, { projectKey: 'DPF' }, 'updated', undefined, 25),
      ),
    });
    const before = await answers();
    await seedLink(a.id, b.id, 'blocks', f.anna.userId);
    await seedLink(b.id, (await issue('HRB', 'Crane schedule')).id, 'relates', f.anna.userId);
    expect(await answers()).toEqual(before);
  });

  it('reads the blockers through issue_link_to', { timeout: 60_000 }, async () => {
    // 2,000 issues of one project and 5,000 blocks links among them, analysed, so the planner sees a table worth an index.
    const project = (await one(sql<{ id: string }>`select id from project where key = 'DPF'`)).id;
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
      select p.id, 1000 + g, t.id, s.id, 'Pallet ' || g, ${f.anna.userId}::uuid, ${bulkRank(sql.ref('g'))}
      from project p
      join issue_type t on t.project_id = p.id and t.position = 0
      join status s on s.project_id = p.id and s.position = 0
      cross join generate_series(1, 2000) g
      where p.id = ${project}::uuid`);
    await rows(sql`
      insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
      select 'blocks', a.id, b.id, ${f.anna.userId}::uuid
      from generate_series(1, 2000) n cross join generate_series(1, 3) k
      join issue a on a.project_id = ${project}::uuid and a.number = 1000 + n
      join issue b on b.project_id = ${project}::uuid and b.number = 1000 + n + k
      where n + k <= 2000
      order by n, k
      limit 5000`);
    await rows(sql`analyze issue_link, issue`);
    const cards = (
      await rows(
        sql<{
          id: string;
        }>`select id from issue where project_id = ${project}::uuid and number between 1100 and 1299`,
      )
    ).map((row) => row.id);
    const db = f.app.get<Kysely<DB>>(KYSELY);
    const owner = await ownerAccess(f.anna.userId);
    // A select builder inside sql`` would be wrapped in parentheses, which EXPLAIN refuses: explain the compiled text with its parameters.
    const explain = async (options: string) => {
      const { sql: text, parameters } = blockersQuery(db, owner, cards).compile();
      return (
        await db.executeQuery<{ 'QUERY PLAN': unknown }>(
          CompiledQuery.raw(`explain (${options}) ${text}`, [...parameters]),
        )
      ).rows.map((row) => row['QUERY PLAN']);
    };
    const [plan] = await explain('format json');
    const text = JSON.stringify(plan);
    expect(text).toContain('issue_link_to');
    expect(text).not.toMatch(/"Seq Scan"[^}]*"Relation Name":"issue_link"/);
    const analysed = await explain('analyze, buffers');
    // The measured plan, for the report (as comments-activity's COMMENTS_COST).
    if (process.env.LINKS_COST === '1')
      process.stdout.write(`\nblockers of 200 cards:\n${analysed.join('\n')}\n`);
  });
});
