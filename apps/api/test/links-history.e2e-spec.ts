import {
  type ActivityPage,
  activityPageSchema,
  type HistoryChange,
  type HistoryPage,
  historyPageSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { seedChangeAt } from './support/comments.js';
import { one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { seedIssue, seedLink, setDeleted } from './support/links.js';

// History and Activity work out a link event's words when they are read, at the reader's visibility, on both issues (links plan, task 1.6; design "History and Activity read links at read time"). Piotr reads Dispatch (DSP) and Depot floor (DPF), and not Harbour (HRB).
describe('link events in history and Activity', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const history = async (key: string, who: Person = f.piotr, cursor?: string) =>
    historyPageSchema.parse(
      (
        await as(who)
          .get(`/issues/${key}/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
          .expect(200)
      ).body,
    );
  const activity = async (key: string, who: Person = f.piotr, query = '') =>
    activityPageSchema.parse(
      (await as(who).get(`/issues/${key}/activity${query}`).expect(200)).body,
    );
  // Each link change of a page, as "<kind> <as> <key>".
  const linkWords = (changes: HistoryChange[]) =>
    changes.flatMap((change) =>
      change.link ? [`${change.kind} ${change.link.as} ${change.link.issue.key}`] : [],
    );
  const fromHistory = (page: HistoryPage) =>
    page.items.flatMap((entry) => linkWords(entry.changes));
  const fromActivity = (page: ActivityPage) =>
    page.items.flatMap((item) => (item.type === 'change' ? linkWords(item.changes) : []));
  // Noon UTC `days` days ago.
  const noon = async (days: number) =>
    (
      await one(
        sql<{
          at: Date;
        }>`select ((date_trunc('day', now() at time zone 'UTC') - make_interval(days => ${days}::int) + interval '12 hours') at time zone 'UTC') as at`,
      )
    ).at.toISOString();

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('words every kind from both ends, linked and removed, newest first, in history and Activity', async () => {
    const [a, b, c, d, e, g] = [
      await issue('DSP', 'Route sheet prints twice'),
      await issue('DPF', 'Depot printer drops the second page'),
      await issue('DSP', 'Second page missing at the depot'),
      await issue('DSP', 'Duplicate of the depot page report'),
      await issue('DSP', 'Route sheet shows yesterday’s depot'),
      await issue('DPF', 'Scanner drops reads'),
    ];
    await seedLink(a.id, b.id, 'blocks', f.anna.userId, { removedBy: f.piotr.userId });
    await seedLink(c.id, d.id, 'duplicates', f.anna.userId);
    await seedLink(e.id, g.id, 'relates', f.anna.userId);
    const words = {
      [a.key]: [`link_removed blocks ${b.key}`, `link_added blocks ${b.key}`],
      [b.key]: [`link_removed blocked_by ${a.key}`, `link_added blocked_by ${a.key}`],
      [c.key]: [`link_added duplicates ${d.key}`],
      [d.key]: [`link_added duplicated_by ${c.key}`],
      [e.key]: [`link_added relates ${g.key}`],
      [g.key]: [`link_added relates ${e.key}`],
    };
    for (const [key, expected] of Object.entries(words)) {
      expect(fromHistory(await history(key)), key).toEqual(expected);
      expect(fromActivity(await activity(key)), key).toEqual(expected);
      expect(fromActivity(await activity(key, f.piotr, '?show=changes')), key).toEqual(expected);
      expect(fromActivity(await activity(key, f.piotr, '?show=comments')), key).toEqual([]);
    }
    // The other end's current title, and the entry as a change entry of its own: who, the channel, nothing else.
    const [added] = (await history(b.key)).items.slice(-1);
    expect(added).toMatchObject({
      actor: { id: f.anna.userId, name: 'Anna K.' },
      via: 'web',
      clientName: null,
      changes: [
        {
          kind: 'link_added',
          field: null,
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: null,
          link: { as: 'blocked_by', issue: { key: a.key, title: 'Route sheet prints twice' } },
        },
      ],
    });
    // One request on both ends.
    const [ofA] = (await history(a.key)).items.slice(-1);
    expect(ofA?.requestId).toBe(added?.requestId);
  });

  it('names the other end by its current key and title, read when the history is read', async () => {
    const a = await issue('DSP', 'Cold store door alarm');
    const b = await issue('DPF', 'Door sensor battery');
    await seedLink(a.id, b.id, 'relates', f.anna.userId);
    await rows(sql`update issue set title = 'Door sensor battery, bay 4' where id = ${b.id}::uuid`);
    await rows(sql`update project set key = 'DPX' where key = 'DPF'`);
    try {
      const [entry] = (await history(a.key)).items;
      expect(entry?.changes[0]?.link).toEqual({
        as: 'relates',
        issue: { key: `DPX-${b.key.split('-')[1]}`, title: 'Door sensor battery, bay 4' },
      });
    } finally {
      await rows(sql`update project set key = 'DPF' where key = 'DPX'`);
    }
  });

  it('leaves out every link to an issue the reader cannot see, and keeps pages of 50 full, under every filter', async () => {
    const a = await issue('DSP', 'Night shift handover sheet');
    // 60 changes on earlier days, then 20 links to Harbour today: the newest 20 entries for an Owner.
    for (let n = 0; n < 60; n++)
      await seedChangeAt(
        a.id,
        f.anna.userId,
        new Date(Date.parse(await noon(3)) + n * 1000).toISOString(),
      );
    for (let n = 0; n < 20; n++) {
      const hidden = await issue('HRB', `Berth plan ${n + 1}`);
      await seedLink(
        a.id,
        hidden.id,
        n % 2 === 0 ? 'blocks' : 'relates',
        f.anna.userId,
        n % 3 === 0 ? { removedBy: f.anna.userId } : {},
      );
    }
    // Piotr: two full pages of changes, no link entry, nothing on the second page beyond the 60.
    const first = await history(a.key);
    expect(first.items).toHaveLength(50);
    expect(fromHistory(first)).toEqual([]);
    const second = await history(a.key, f.piotr, first.nextCursor ?? undefined);
    expect(second.items).toHaveLength(10);
    expect(second.nextCursor).toBeNull();
    for (const query of ['', '?show=changes', '?show=everything']) {
      const page = await activity(a.key, f.piotr, query);
      expect(page.items, query).toHaveLength(50);
      expect(fromActivity(page), query).toEqual([]);
      const rest = await activity(
        a.key,
        f.piotr,
        `${query === '' ? '?' : `${query}&`}cursor=${encodeURIComponent(page.nextCursor ?? '')}`,
      );
      expect(rest.items, query).toHaveLength(10);
      expect(fromActivity(rest), query).toEqual([]);
    }
    expect((await activity(a.key, f.piotr, '?show=comments')).items).toEqual([]);
    // Anna sees them all: 20 links, 7 of them removed since, are 27 entries above the 60.
    const owner = await history(a.key, f.anna);
    expect(fromHistory(owner)).toHaveLength(27);
  });

  it('hides the links of a deleted issue from the other issue’s history and Activity, and a restore brings them back', async () => {
    const a = await issue('DSP', 'Pallet labels print blank');
    const b = await issue('DSP', 'Label printer out of ribbon');
    await seedLink(b.id, a.id, 'blocks', f.anna.userId);
    expect(fromHistory(await history(a.key))).toEqual([`link_added blocked_by ${b.key}`]);
    await setDeleted(b.id, f.anna.userId);
    for (const who of [f.piotr, f.anna]) {
      expect(fromHistory(await history(a.key, who))).toEqual([]);
      expect((await history(a.key, who)).items).toEqual([]);
      expect(fromActivity(await activity(a.key, who))).toEqual([]);
    }
    await setDeleted(b.id, f.anna.userId, false);
    expect(fromHistory(await history(a.key))).toEqual([`link_added blocked_by ${b.key}`]);
    expect(fromActivity(await activity(a.key))).toEqual([`link_added blocked_by ${b.key}`]);
  });

  it('keeps a hidden link event out of an entry it shares a request with', async () => {
    const a = await issue('DSP', 'Van check sheet');
    const hidden = await issue('HRB', 'Crane schedule for the morning');
    // The link first, so its event's trigger finds it; then a priority change of DSP and the link's event in one statement, so both rows carry one request and one time.
    const { id } = await one(sql<{ id: string }>`
      insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
      values ('relates', ${a.id}::uuid, ${hidden.id}::uuid, ${f.anna.userId}::uuid) returning id`);
    await rows(sql`
      with request as (select uuidv7() as id)
      insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, credential_kind, request_id, kind, field_key, old_value, new_value, old_display, new_display, link_id)
      select i.id, i.project_id, ${f.anna.userId}::uuid, 'user', 'web', 'session', request.id, k.kind, k.field, k.old, k.new, k.od, k.nd, k.link
      from issue i cross join request
      cross join (values
        ('field_changed', 'priority', to_jsonb('medium'::text), to_jsonb('high'::text), 'Medium', 'High', null::uuid),
        ('link_added', null, null, null, null, null, ${id}::uuid)
      ) as k(kind, field, old, new, od, nd, link)
      where i.id = ${a.id}::uuid`);
    const [entry] = (await history(a.key)).items;
    expect(entry?.changes.map((change) => change.kind)).toEqual(['field_changed']);
    const [item] = (await activity(a.key)).items;
    expect(item?.type === 'change' && item.changes.map((change) => change.kind)).toEqual([
      'field_changed',
    ]);
    // Anna sees both rows in the one entry.
    const [full] = (await history(a.key, f.anna)).items;
    expect(full?.changes.map((change) => change.kind)).toEqual(['field_changed', 'link_added']);
  });

  // The two wordings of the delivers link (Ideas design, "The delivers link"), attached and detached through the routes: each end's history says it from its side, Harbour's work stays hidden from Piotr.
  it('words a delivers link from both ends, attached and detached, and leaves a hidden end’s out', async () => {
    await startBoard(f);
    await startDelivery(f, 'SHP', 'Shipping');
    const idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    const epic = await deliveryIssue(f, 'SHP', 'Driver app works offline', { epic: true });
    const harbour = await issue('HRB', 'Crane app works offline');
    const made = (
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: epic.key })
        .expect(201)
    ).body as { id: string };
    await as(f.anna)
      .post(`/issues/${harbour.key}/links`, { as: 'delivers', other: idea.key })
      .expect(201);
    await as(f.anna).delete(`/issues/${epic.key}/links/${made.id}`).expect(204);
    const words = {
      [idea.key]: [`link_removed delivered_by ${epic.key}`, `link_added delivered_by ${epic.key}`],
      [epic.key]: [`link_removed delivers ${idea.key}`, `link_added delivers ${idea.key}`],
    };
    for (const [key, expected] of Object.entries(words)) {
      expect(fromHistory(await history(key)), key).toEqual(expected);
      expect(fromActivity(await activity(key)), key).toEqual(expected);
    }
    expect(fromHistory(await history(idea.key, f.anna))).toEqual([
      `link_removed delivered_by ${epic.key}`,
      `link_added delivered_by ${harbour.key}`,
      `link_added delivered_by ${epic.key}`,
    ]);
  });

  it('answers the issue’s other entries as before: a link adds entries and changes no other one', async () => {
    const a = await issue('DSP', 'Tyre check log');
    const b = await issue('DSP', 'Tyre supplier call');
    await seedChangeAt(a.id, f.anna.userId, await noon(2));
    const before = await history(a.key);
    await seedLink(a.id, b.id, 'relates', f.anna.userId);
    const after = await history(a.key);
    expect(after.items.slice(1)).toEqual(before.items);
    expect(fromHistory(after)).toEqual([`link_added relates ${b.key}`]);
  });
});
