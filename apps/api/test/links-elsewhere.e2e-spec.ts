import {
  type BoardCard,
  boardSchema,
  type ProjectListItem,
  projectListSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedChangeAt } from './support/comments.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedLink } from './support/links.js';

// Links live on the issue page only: board cards and the project list answer exactly what they answered before any link (links design, "Other readers of issue_event leave link events out"; open question 8). The reader is Piotr, a Member, who cannot see the private project at the other end of one link, so a hidden link must not show through these side channels either.
describe('link events outside the issue page', () => {
  let f: Fleet;
  let jan: Person;
  let dsp14: string;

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

  const card = async (key = 'DSP-14'): Promise<BoardCard> => {
    const board = boardSchema.parse(
      (await client(f.app, f.piotr).get('/projects/DSP/board').expect(200)).body,
    );
    const found = board.cards.find((c) => c.key === key);
    if (!found) throw new Error(`${key} is not on the board.`);
    return found;
  };
  const projects = async (): Promise<ProjectListItem[]> =>
    projectListSchema.parse((await client(f.app, f.piotr).get('/projects').expect(200)).body);
  const project = async (key: string): Promise<ProjectListItem> => {
    const found = (await projects()).find((p) => p.key === key);
    if (!found) throw new Error(`${key} is not in the list.`);
    return found;
  };

  let before: { card: BoardCard; alone: BoardCard; dsp: ProjectListItem; order: string[] };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await client(f.app, f.anna)
        .post('/projects', { key, name, template: 'simple', visibility })
        .expect(201);
    dsp14 = await seedIssue('DSP', 14, 'Route sheet prints twice');
    const dsp15 = await seedIssue('DSP', 15, 'Depot printer drops the second page');
    const dsp16 = await seedIssue('DSP', 16, 'Route sheet shows yesterday’s depot');
    const dsp17 = await seedIssue('DSP', 17, 'Dispatch board loses its filter');
    const dpf1 = await seedIssue('DPF', 1, 'Scanner drops reads');
    const hrb1 = await seedIssue('HRB', 1, 'Berth plan for the night shift');
    const hrb2 = await seedIssue('HRB', 2, 'Crane schedule for the morning');
    // Piotr reads Dispatch and Depot floor, and not Harbour: the hidden end below is hidden from him.
    await client(f.app, f.piotr).get('/issues/HRB-1').expect(404);
    await client(f.app, f.piotr).get('/issues/DSP-14').expect(200);
    // DSP's history is on earlier days only; DPF's newest change is between those days and today, so a link today would move DSP above it.
    await seedChangeAt(dsp14, f.anna.userId, await noon(3));
    await seedChangeAt(dsp14, f.piotr.userId, await noon(2));
    await seedChangeAt(dsp17, f.anna.userId, await noon(2));
    await seedChangeAt(dpf1, f.anna.userId, await noon(1));
    // Piotr's visit, stamped after every change so far.
    const { readAt } = boardSchema.parse(
      (await client(f.app, f.piotr).get('/projects/DSP/board').expect(200)).body,
    );
    await client(f.app, f.piotr).post('/projects/DSP/board/visit', { readAt }).expect(204);

    before = {
      card: await card(),
      alone: await card('DSP-17'),
      dsp: await project('DSP'),
      order: (await projects()).map((p) => p.key),
    };
    expect(before.card.changed).toBe(false);
    expect(before.order.slice(0, 2)).toEqual(['DPF', 'DSP']);
    expect(before.order).not.toContain('HRB');

    // Today, Jan S., who has never acted in the project, links DSP-14 three ways: blocking DSP-15, blocked by HRB-1 (which Piotr cannot see), and a relates link to DSP-16 he then removes.
    await seedLink(dsp14, dsp15, 'blocks', jan.userId);
    await seedLink(hrb1, dsp14, 'blocks', jan.userId);
    await seedLink(dsp14, dsp16, 'relates', jan.userId, { removedBy: jan.userId });
    // DSP-17's only link is to HRB-2, which Piotr cannot see.
    await seedLink(dsp17, hrb2, 'relates', jan.userId);
    expect(
      await rows(
        sql`select 1 from issue_event where issue_id = ${dsp14}::uuid and link_id is not null`,
      ),
    ).toHaveLength(4);
  });
  afterAll(() => f?.app.close());

  it("keeps the card's last change", async () => {
    expect((await card()).lastChange).toEqual(before.card.lastChange);
  });

  it("keeps the card's day ticks", async () => {
    expect((await card()).ticks).toEqual(before.card.ticks);
  });

  it('keeps the card unchanged for Piotr since his visit, the hidden link included', async () => {
    expect((await card()).changed).toBe(false);
  });

  it('says nothing on a card whose only link is to an issue Piotr cannot see', async () => {
    const alone = await card('DSP-17');
    expect(alone.changed).toBe(false);
    expect(alone.lastChange).toEqual(before.alone.lastChange);
    expect(alone.ticks).toEqual(before.alone.ticks);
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
});
