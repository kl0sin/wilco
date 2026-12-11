import type { BoardCard } from '@wilco/contracts';
import { sql } from 'kysely';
import { one, rows } from './support/db.js';
import {
  board,
  createIssue,
  day,
  type Fleet,
  pastSprint,
  place,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';

let serial = 0;
// Noon UTC of the day `offset` days from today, as an instant: always in the past for a negative offset, so issue_event's `check (occurred_at <= recorded_at)` holds whenever the test runs.
const noon = (offset: number) =>
  sql`((date_trunc('day', now() at time zone 'UTC') + make_interval(days => ${offset}::int) + interval '12 hours') at time zone 'UTC')`;
// A history row as an import brings it: the trigger keeps the occurred_at of a row with a source (M3 decision 30), so a test can place history in the past. An import never changes the issue row itself.
const imported = (
  f: Fleet,
  issueId: string,
  at: ReturnType<typeof noon>,
  from: string,
  to: string,
  meta: object = {},
) =>
  rows(sql`insert into issue_event (issue_id, project_id, occurred_at, actor_kind, via, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta, source, external_id)
    values (${issueId}::uuid, ${f.fleet.id}::uuid, ${at}, 'system', 'import', gen_random_uuid(), 'transitioned', 'status',
      to_jsonb(${f.status(from).id}::text), to_jsonb(${f.status(to).id}::text), ${from}, ${to}, ${JSON.stringify(meta)}::jsonb, 'test', ${`signals-${++serial}`})`);
const importedRank = (f: Fleet, issueId: string, at: ReturnType<typeof noon>) =>
  rows(sql`insert into issue_event (issue_id, project_id, occurred_at, actor_kind, via, request_id, kind, field_key, new_display, source, external_id)
    values (${issueId}::uuid, ${f.fleet.id}::uuid, ${at}, 'system', 'import', gen_random_uuid(), 'field_changed', 'rank', 'after FLT-1', 'test', ${`signals-${++serial}`})`);
const cardOf = (cards: BoardCard[], key: string) => {
  const card = cards.find((c) => c.key === key);
  if (!card) throw new Error(`No card ${key}.`);
  return card;
};
// `count` issues that each stayed one day in `status` (entered `ago` days ago), a day in To do before it, and moved on to Ready for QA.
const stays = async (f: Fleet, count: number, status: string, ago: number, meta: object = {}) => {
  const ids: string[] = [];
  for (let n = 0; n < count; n++) {
    const issue = await createIssue(f, { title: `Earlier work ${status} ${n}` });
    await imported(f, issue.id, noon(-ago - 1), 'Reopened', 'To do');
    await imported(f, issue.id, noon(-ago), 'To do', status);
    await imported(f, issue.id, noon(-ago + 1), status, 'Ready for QA', meta);
    ids.push(issue.id);
  }
  return ids;
};
// An issue now in `status` that entered it `ago` days ago (its newest transition).
const waiting = async (f: Fleet, title: string, status: string, ago: number) => {
  const issue = await createIssue(f, { title });
  await rows(
    sql`update issue set status_id = ${f.status(status).id}::uuid where id = ${issue.id}::uuid`,
  );
  await imported(f, issue.id, noon(-ago), 'To do', status);
  return issue;
};

describe('card signals', () => {
  let f: Fleet;
  let since: string | null;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('names who did what last, leaving reorders out', async () => {
    const first = await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    await createIssue(f, { title: 'Crew switcher in the header' });
    await client(f.app, f.piotr)
      .post('/issues/FLT-1/transition', {
        version: first.version,
        toStatusId: f.status('Code review').id,
      })
      .expect(200);
    await place(f, { keys: ['FLT-1'], after: 'FLT-2' });
    const answer = await board(f);
    expect(cardOf(answer.cards, 'FLT-1').lastChange).toMatchObject({
      kind: 'transitioned',
      field: 'status',
      newDisplay: 'Code review',
      actor: { id: f.piotr.userId, name: 'Piotr' },
      // The channel, so the card can say who and how (live updates design, decision 10).
      via: 'web',
      clientName: null,
    });
    expect(cardOf(answer.cards, 'FLT-2').lastChange).toMatchObject({
      kind: 'created',
      actor: { id: f.anna.userId, name: 'Anna K.' },
    });
  });

  it('marks cards changed by others since the last visit, not by the viewer, not by a reorder', async () => {
    await client(f.app, f.anna)
      .post('/projects/FLT/board/visit', { readAt: (await board(f)).readAt })
      .expect(204);
    since = (await board(f)).lastVisit;
    await client(f.app, f.piotr)
      .patch('/issues/FLT-2', { version: 1, title: 'Crew switcher in the top bar' })
      .expect(200);
    await client(f.app, f.anna)
      .patch('/issues/FLT-1', { version: 2, priority: 'high' })
      .expect(200);
    await place(f, { keys: ['FLT-1'], before: 'FLT-2' }, f.piotr);
    const cards = (await board(f, `?since=${encodeURIComponent(since ?? '')}`)).cards;
    expect(cards.map((c) => [c.key, c.changed])).toEqual([
      ['FLT-1', false],
      ['FLT-2', true],
    ]);
  });

  it('marks the same cards on a second read of the same visit', async () => {
    await client(f.app, f.anna)
      .post('/projects/FLT/board/visit', { readAt: (await board(f)).readAt })
      .expect(204);
    expect((await board(f)).cards.map((c) => c.changed)).toEqual([false, false]);
    const again = await board(f, `?since=${encodeURIComponent(since ?? '')}`);
    expect(again.cards.map((c) => [c.key, c.changed])).toEqual([
      ['FLT-1', false],
      ['FLT-2', true],
    ]);
  });

  it('marks nothing on the first visit', async () => {
    const answer = await board(f, '', f.piotr);
    expect(answer.lastVisit).toBeNull();
    expect(answer.cards.every((c) => !c.changed)).toBe(true);
  });

  it("counts the system's rows as changes", async () => {
    const third = await createIssue(f, { title: 'Read-only tokens for assistants' });
    await client(f.app, f.anna)
      .post('/projects/FLT/board/visit', { readAt: (await board(f)).readAt })
      .expect(204);
    const due = await pastSprint(f, { number: 1, start: await day(-14), end: await day(-1) });
    await rows(sql`update issue set sprint_id = ${due.id}::uuid where id = ${third.id}::uuid`);
    const card = cardOf((await board(f)).cards, 'FLT-3');
    expect(card.changed).toBe(true);
    expect(card.lastChange).toMatchObject({ kind: 'field_changed', field: 'sprint', actor: null });
  });

  it("ticks the days with a change inside the window, in the organisation's zone", async () => {
    const fourth = await createIssue(f, { title: 'Photo upload from the job sheet' });
    // The window is today and the 13 days before it: 14 days ago is out, 13 days ago is in.
    await imported(f, fourth.id, noon(-14), 'To do', 'In progress');
    await imported(f, fourth.id, noon(-13), 'In progress', 'To do');
    await imported(f, fourth.id, noon(-10), 'To do', 'In progress');
    await importedRank(f, fourth.id, noon(-5));
    expect(cardOf((await board(f)).cards, 'FLT-4').ticks).toEqual([
      await day(-13),
      await day(-10),
      await day(0),
    ]);

    // 23:30 UTC three days ago is the next calendar day in Kiritimati (UTC+14).
    const fifth = await createIssue(f, { title: 'Dark map style' });
    const late = sql`((date_trunc('day', now() at time zone 'UTC') - interval '3 days' + interval '23 hours 30 minutes') at time zone 'UTC')`;
    await imported(f, fifth.id, late, 'To do', 'In progress');
    const expected = await one(
      sql<{ late: string; utc: string; created: string }>`select
        ((${late}) at time zone 'Pacific/Kiritimati')::date::text as late,
        ((${late}) at time zone 'UTC')::date::text as utc,
        (created_at at time zone 'Pacific/Kiritimati')::date::text as created
      from issue where id = ${fifth.id}::uuid`,
    );
    await rows(
      sql`update organisation set settings = settings || '{"timeZone": "Pacific/Kiritimati"}'::jsonb`,
    );
    try {
      const ticks = cardOf((await board(f)).cards, 'FLT-5').ticks;
      expect(ticks).toEqual([expected.late, expected.created]);
      expect(ticks).not.toContain(expected.utc);
    } finally {
      await rows(sql`update organisation set settings = settings - 'timeZone'`);
    }
  });

  it('shows the resolution of a closed card', async () => {
    const closed = await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', {
        version: 1,
        toStatusId: f.status('Closed').id,
        resolution: 'Duplicate',
      })
      .expect(200);
    expect(cardOf((await board(f)).done, 'FLT-5').resolution).toBe('Duplicate');
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', {
        version: (closed.body as { version: number }).version,
        toStatusId: f.status('To do').id,
      })
      .expect(200);
    const answer = await board(f);
    expect(answer.done).toEqual([]);
    expect(cardOf(answer.cards, 'FLT-5').resolution).toBeNull();
  });
});

describe('the history strip on the Scrum view', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it("ticks the days from the sprint's first day, not the Kanban window", async () => {
    const issue = await createIssue(f, { title: 'Photo upload from the job sheet' });
    const running = await pastSprint(f, { number: 1, start: await day(-3), end: await day(10) });
    await rows(sql`update issue set sprint_id = ${running.id}::uuid where id = ${issue.id}::uuid`);
    await imported(f, issue.id, noon(-4), 'To do', 'In progress');
    await imported(f, issue.id, noon(-3), 'In progress', 'To do');
    const answer = await board(f);
    expect(answer.scope).toBe('sprint');
    expect(cardOf(answer.cards, 'FLT-1').ticks).toEqual([await day(-3), await day(0)]);
  });
});

describe('stuck longer than usual', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await stays(f, 10, 'Code review', 30);
    // Stays that ended more than 56 days ago count for nothing.
    await stays(f, 10, 'In QA', 70);
    await waiting(f, 'Sync stalls when the device clock changes', 'Code review', 5);
    await waiting(f, 'Crew switcher in the header', 'In QA', 5);
    await waiting(f, 'Read-only tokens for assistants', 'To do', 30);
  });
  afterAll(() => f?.app.close());

  it('says a card is stuck only past twice the usual stay with ten stays of history', async () => {
    const { cards } = await board(f);
    const stuck = (title: string) => cards.find((card) => card.title === title)?.stuck;
    expect(stuck('Sync stalls when the device clock changes')).toEqual({ days: 5, usualDays: 1 });
    expect(stuck('Crew switcher in the header')).toBeNull();
    // Waiting in To do is not being stuck, though ten one-day stays there make 30 days far past usual.
    expect(stuck('Read-only tokens for assistants')).toBeNull();
  });
});

describe('stuck with too little history', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await stays(f, 9, 'Code review', 30);
    await waiting(f, 'Sync stalls when the device clock changes', 'Code review', 5);
  });
  afterAll(() => f?.app.close());

  it('says nothing with nine stays', async () => {
    const card = (await board(f)).cards.find(
      (c) => c.title === 'Sync stalls when the device clock changes',
    );
    expect(card?.stuck).toBeNull();
  });
});

describe('stays that count for nothing', () => {
  let f: Fleet;
  const title = 'Sync stalls when the device clock changes';
  const stuck = async () => (await board(f)).cards.find((c) => c.title === title)?.stuck;
  beforeAll(async () => {
    f = await startFleet();
    await waiting(f, title, 'Code review', 5);
  });
  afterAll(() => f?.app.close());

  it('counts no stay ended by a retired status, and none of a deleted issue', async () => {
    // M7's bulk retire writes transitioned rows with meta.reason status_retired (IssueService.moveAllToStatus): the same shape, written here by hand.
    await stays(f, 10, 'Code review', 30, { reason: 'status_retired' });
    expect(await stuck()).toBeNull();
    const ordinary = await stays(f, 10, 'Code review', 30);
    expect(await stuck()).toEqual({ days: 5, usualDays: 1 });
    await rows(sql`update issue set deleted_at = now() where id = any(${ordinary}::uuid[])`);
    expect(await stuck()).toBeNull();
  });
});

// Epics plan task 1.7: a parent change and a colour change are changes of a card, as a sprint change is: its last change, a tick of its day and the changed mark for others. The rows are written by the writers, /order and PATCH.
describe('a parent change and a colour change on a card', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('words them as the last change, ticks their day and marks them for others', async () => {
    const epic = await createIssue(f, { title: 'Depot handover', typeId: f.type('Epic').id });
    const stop = await createIssue(f, { title: 'Handover sheet' });
    const since = (await board(f, '', f.piotr)).readAt;
    await place(f, { keys: [stop.key], parent: epic.key });
    await client(f.app, f.anna)
      .patch(`/issues/${epic.key}`, { version: epic.version, epicColor: 'olive' })
      .expect(200);
    const today = await day(0);
    const cards = (await board(f, `?since=${encodeURIComponent(since)}`, f.piotr)).cards;
    expect(cardOf(cards, stop.key)).toMatchObject({
      lastChange: {
        kind: 'field_changed',
        field: 'parent',
        newDisplay: epic.key,
        actor: { id: f.anna.userId, name: 'Anna K.' },
      },
      ticks: [today],
      changed: true,
      parent: { key: epic.key, title: 'Depot handover', color: 'olive' },
    });
    expect(cardOf(cards, epic.key)).toMatchObject({
      lastChange: { kind: 'field_changed', field: 'color', newDisplay: 'olive' },
      ticks: [today],
      changed: true,
      epicColor: 'olive',
    });
    // Not changed for the one who made them.
    const own = (await board(f, `?since=${encodeURIComponent(since)}`)).cards;
    expect(cardOf(own, stop.key).changed).toBe(false);
  });
});
