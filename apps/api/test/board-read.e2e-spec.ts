import { boardSchema, type Issue, issueSchema } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { IssueService } from '../src/issues/issue.service.js';
import { auditRows, one, rows } from './support/db.js';
import {
  board,
  createIssue,
  day,
  type Fleet,
  ownerAccess,
  pastSprint,
  place,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';

const keys = (cards: { key: string }[]) => cards.map((card) => card.key);

describe('reading the board', () => {
  let f: Fleet;
  let issues: Issue[];
  const close = (key: string, version: number, resolution?: string) =>
    client(f.app, f.anna)
      .post(`/issues/${key}/transition`, {
        version,
        toStatusId: f.status(resolution ? 'Closed' : 'Done').id,
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
  const seenAt = async (who: string, project = f.fleet.id) =>
    (
      await rows(
        sql<{
          seen_at: Date;
        }>`select seen_at from board_visit where user_id = ${who}::uuid and project_id = ${project}::uuid`,
      )
    )[0]?.seen_at;
  const visit = (readAt: string, who = f.anna, key = 'FLT') =>
    client(f.app, who).post(`/projects/${key}/board/visit`, { readAt });

  beforeAll(async () => {
    f = await startFleet();
    issues = [];
    for (const title of [
      'Sync stalls when the device clock changes',
      'Crew switcher in the header',
      'Read-only tokens for assistants',
      'Photo upload from the job sheet',
      'Dark map style',
    ])
      issues.push(await createIssue(f, { title }));
  });
  afterAll(() => f?.app.close());

  it('shows every open issue on the Kanban view when no sprint runs, and says so', async () => {
    const answer = await board(f);
    expect(answer).toMatchObject({
      scope: 'open',
      sprint: null,
      nextSprint: null,
      // A project with no sprint at all, running, planned or ended: the web draws no scope switch (flow scan 2026-12-18).
      runsSprints: false,
      lastVisit: null,
      nextCursor: null,
      done: [],
      doneMore: false,
    });
    expect(Date.parse(answer.readAt)).not.toBeNaN();
    expect(keys(answer.cards)).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5']);
    expect(answer.today).toBe(await day(0));
    // A read writes nothing: no visit is stamped by a GET.
    expect(await seenAt(f.anna.userId)).toBeUndefined();
    // An old address asking for the sprint still answers, with no sprint.
    expect(await board(f, '?scope=sprint')).toMatchObject({ sprint: null, runsSprints: false });
  });

  it('chooses the sprint when one runs, and shows its open issues in the one order and its done ones in the panel', async () => {
    await planSprint(f, { startDate: await day(0), weeks: 2 });
    await place(f, { keys: ['FLT-4', 'FLT-2', 'FLT-5'], sprint: 1 });
    await close('FLT-5', 1, "Won't do");
    const answer = await board(f);
    expect(answer.scope).toBe('sprint');
    expect(answer.sprint).toMatchObject({ number: 1, name: 'Sprint 1', startDate: await day(0) });
    expect(answer.nextSprint).toBeNull();
    expect(keys(answer.cards)).toEqual(['FLT-2', 'FLT-4']);
    expect(answer.done).toMatchObject([
      { key: 'FLT-5', resolution: "Won't do", status: { name: 'Closed' } },
    ]);
    const open = await board(f, '?scope=open');
    expect(keys(open.cards)).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4']);
    // The active sprint is answered on both scopes: the scope switch names it (decision 3).
    expect(open.sprint).toMatchObject({ number: 1, name: 'Sprint 1' });
    expect([answer.runsSprints, open.runsSprints]).toEqual([true, true]);
  });

  it("filters the cards and the panel by the issue list's keys, and refuses status", async () => {
    await client(f.app, f.anna)
      .patch('/issues/FLT-2', { version: 1, assigneeId: f.anna.userId })
      .expect(200);
    const assigned = await board(f, '?scope=open&assignee=me');
    expect([keys(assigned.cards), keys(assigned.done)]).toEqual([['FLT-2'], []]);
    const bugs = await board(f, '?scope=open&type=Bug');
    expect([keys(bugs.cards), keys(bugs.done)]).toEqual([[], []]);
    const tokens = await board(f, '?scope=open&text=tokens');
    expect([keys(tokens.cards), keys(tokens.done)]).toEqual([['FLT-3'], []]);
    // The panel follows the same filters.
    const dark = await board(f, '?scope=open&text=dark');
    expect([keys(dark.cards), keys(dark.done)]).toEqual([[], ['FLT-5']]);
    // The Scrum view filters within the sprint.
    const sprint = await board(f, '?assignee=me');
    expect([sprint.scope, keys(sprint.cards)]).toEqual(['sprint', ['FLT-2']]);
    for (const query of ['?status=Done', '?scope=kanban', '?since=yesterday', '?scope=open&nope=1'])
      expect(
        (await client(f.app, f.anna).get(`/projects/FLT/board${query}`).expect(400)).body,
      ).toMatchObject({ code: 'invalid_request' });
  });

  it('shows the last 14 days of done issues on the Kanban view', async () => {
    await close('FLT-3', 1);
    await close('FLT-1', 1);
    const resolved = (number: number, at: ReturnType<typeof sql>) =>
      rows(
        sql`update issue set resolved_at = ${at} where project_id = ${f.fleet.id}::uuid and number = ${number}`,
      );
    // Noon UTC of the day `offset` days from today: the organisation's zone is UTC here.
    const noon = (offset: number) =>
      sql`((date_trunc('day', now() at time zone 'UTC') + make_interval(days => ${offset}::int) + interval '12 hours') at time zone 'UTC')`;
    // The window is today and the 13 days before it: 14 days ago is out, 13 days ago is in.
    await resolved(1, noon(-14));
    expect(keys((await board(f, '?scope=open')).done).sort()).toEqual(['FLT-3', 'FLT-5']);
    await resolved(1, noon(-13));
    expect(keys((await board(f, '?scope=open')).done).sort()).toEqual(['FLT-1', 'FLT-3', 'FLT-5']);
    // The Scrum view's panel is the sprint's done issues, whatever their age.
    await resolved(5, noon(-20));
    expect(keys((await board(f)).done)).toEqual(['FLT-5']);
    expect(keys((await board(f, '?scope=open')).done).sort()).toEqual(['FLT-1', 'FLT-3']);

    // The window's first day in the organisation's zone: 00:30 there is the day before in UTC.
    const zone = 'Pacific/Kiritimati';
    const first = sql`(((now() at time zone ${zone})::date - 13)::timestamp + interval '30 minutes') at time zone ${zone}`;
    const sides = await one(
      sql<{
        utc: string;
        window: string;
      }>`select ((${first}) at time zone 'UTC')::date::text as utc,
        ((now() at time zone ${zone})::date - 13)::text as window`,
    );
    expect(sides.utc < sides.window).toBe(true);
    await resolved(1, first);
    await rows(
      sql`update organisation set settings = settings || ${JSON.stringify({ timeZone: zone })}::jsonb`,
    );
    try {
      expect(keys((await board(f, '?scope=open')).done).sort()).toEqual(['FLT-1', 'FLT-3']);
    } finally {
      await rows(sql`update organisation set settings = settings - 'timeZone'`);
    }
    await resolved(1, noon(-13));
  });

  it('stamps the visit with the database clock, and answers it as the last visit on the next read', async () => {
    const { readAt } = await board(f);
    await visit(readAt).expect(204);
    expect((await seenAt(f.anna.userId))?.toISOString()).toBe(readAt);
    expect((await board(f)).lastVisit).toBe(readAt);
    // From the future: the database's now() instead.
    const before = (await one(sql<{ now: Date }>`select now() as now`)).now;
    await visit(new Date(Date.now() + 3_600_000).toISOString()).expect(204);
    const after = (await one(sql<{ now: Date }>`select now() as now`)).now;
    const future = await seenAt(f.anna.userId);
    expect(future?.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(future?.getTime()).toBeLessThanOrEqual(after.getTime());
    // Older than the stored stamp: never backwards.
    await visit(readAt).expect(204);
    expect((await seenAt(f.anna.userId))?.getTime()).toBe(future?.getTime());
    // A body without its read time, or with something else, is refused.
    for (const body of [{}, { readAt: 'now' }, { readAt, extra: 1 }])
      expect(
        (await client(f.app, f.anna).post('/projects/FLT/board/visit', body).expect(422)).body,
      ).toMatchObject({ code: 'validation_failed' });
    // Piotr's visit is his own row.
    expect(await seenAt(f.piotr.userId)).toBeUndefined();
    await visit((await board(f, '', f.piotr)).readAt, f.piotr).expect(204);
    expect(await seenAt(f.piotr.userId)).toBeInstanceOf(Date);
    expect((await seenAt(f.anna.userId))?.getTime()).toBe(future?.getTime());
    // Not history and not audited.
    expect(
      await rows(sql`select 1 from audit_log where action like '%visit%' or action like '%board%'`),
    ).toEqual([]);
  });

  it('stamps the time the board was read, not the time the stamp arrived', async () => {
    const { readAt } = await board(f);
    await client(f.app, f.piotr)
      .patch('/issues/FLT-2', { version: 2, title: 'Crew switcher in the top bar' })
      .expect(200);
    await visit(readAt).expect(204);
    const next = await board(f);
    expect(next.lastVisit).toBe(readAt);
    // Piotr's change came after the read and before the stamp: it is marked on the next visit.
    expect(next.cards.map((card) => [card.key, card.changed])).toEqual([
      ['FLT-2', true],
      ['FLT-4', false],
    ]);
  });

  it('says whether a change by someone else lies outside the filters, as a yes or no', async () => {
    // Piotr changed FLT-2 since Anna's visit.
    expect((await board(f)).changedOutside).toBe(false);
    expect((await board(f, '?text=Crew')).changedOutside).toBe(false);
    expect((await board(f, '?label=nothing-here')).changedOutside).toBe(true);
    expect((await board(f, '?text=Photo')).changedOutside).toBe(true);
    // Her own change outside the filters is not one.
    const four = issueSchema.parse(
      (await client(f.app, f.anna).get('/issues/FLT-4').expect(200)).body,
    );
    await client(f.app, f.anna)
      .patch('/issues/FLT-4', { version: four.version, title: 'Photo upload from the stop sheet' })
      .expect(200);
    expect((await board(f, '?text=Crew')).changedOutside).toBe(false);
    // To Piotr, Anna's change is someone else's.
    expect((await board(f, '?label=nothing-here', f.piotr)).changedOutside).toBe(true);
  });

  it('answers a hidden or missing project the same, and writes nothing', async () => {
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    const audits = (await auditRows()).length;
    const { readAt } = await board(f, '', f.piotr);
    for (const key of ['HRB', 'NOPE']) {
      const read = await client(f.app, f.piotr).get(`/projects/${key}/board`).expect(404);
      const stamp = await visit(readAt, f.piotr, key).expect(404);
      expect([read.body, stamp.body]).toEqual([
        { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
        { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
      ]);
    }
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    expect(await seenAt(f.piotr.userId, harbour)).toBeUndefined();
    expect((await auditRows()).length).toBe(audits);
  });

  it('lets a Viewer read the board and stamp a visit', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const answer = boardSchema.parse(
      (await client(f.app, f.piotr).get('/projects/HRB/board').expect(200)).body,
    );
    expect(answer).toMatchObject({ scope: 'open', cards: [] });
    await visit(answer.readAt, f.piotr, 'HRB').expect(204);
  });

  it('settles a sprint whose last day passed before it reads', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    await client(f.app, f.anna).post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    const due = await pastSprint(f, {
      number: 9,
      start: await day(-14),
      end: await day(-1),
      project: harbour,
    });
    await rows(
      sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${harbour}::uuid`,
    );
    const ended = (await auditRows('sprint_ended')).length;
    const answer = boardSchema.parse(
      (await client(f.app, f.piotr).get('/projects/HRB/board').expect(200)).body,
    );
    expect([answer.scope, answer.sprint, keys(answer.cards)]).toEqual(['open', null, ['HRB-1']]);
    // Its sprints have all ended: it still runs sprints, so the switch stays.
    expect(answer.runsSprints).toBe(true);
    expect(
      (
        await one(
          sql<{
            ended: boolean;
          }>`select ended_at is not null as ended from sprint where id = ${due.id}::uuid`,
        )
      ).ended,
    ).toBe(true);
    const entries = await auditRows('sprint_ended');
    expect(entries).toHaveLength(ended + 1);
    expect(entries.at(-1)).toMatchObject({ actor_kind: 'system', via: 'automation' });
  });

  it('refuses a cursor it did not make', async () => {
    expect(
      (await client(f.app, f.anna).get('/projects/FLT/board?cursor=abc').expect(400)).body,
    ).toMatchObject({ code: 'invalid_cursor' });
  });
});

describe('reading the board before a sprint begins', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Crew switcher in the header' });
  });
  afterAll(() => f?.app.close());

  it('says which sprint begins next when none runs', async () => {
    // Two planned: the next one is the one that starts first.
    await planSprint(f, { startDate: await day(10), weeks: 1 });
    await planSprint(f, { weeks: 1 }); // starts the day after Sprint 1 ends
    const answer = await board(f, '?scope=sprint');
    expect(answer).toMatchObject({
      scope: 'sprint',
      sprint: null,
      nextSprint: { number: 1, name: 'Sprint 1', startDate: await day(10) },
      cards: [],
      done: [],
      nextCursor: null,
      doneMore: false,
    });
    expect(answer.runsSprints).toBe(true);
    // Without a scope the API chooses the open issues, and names no next sprint there.
    expect(await board(f)).toMatchObject({
      scope: 'open',
      sprint: null,
      nextSprint: null,
      runsSprints: true,
    });
  });

  it('refuses a cursor it did not make on an empty Scrum view too', async () => {
    expect(
      (await client(f.app, f.anna).get('/projects/FLT/board?scope=sprint&cursor=abc').expect(400))
        .body,
    ).toMatchObject({ code: 'invalid_cursor' });
  });
});

describe('reading a board of more than one page', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
      select ${f.fleet.id}::uuid, n, ${f.type('Task').id}::uuid, ${f.status('To do').id}::uuid,
        'Issue ' || n, ${f.anna.userId}::uuid, 'b' || lpad(n::text, 4, '0')
      from generate_series(1, 205) as n`);
    // 31 done issues: one more than the panel shows.
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, resolved_at)
      select ${f.fleet.id}::uuid, n, ${f.type('Task').id}::uuid, ${f.status('Done').id}::uuid,
        'Issue ' || n, ${f.anna.userId}::uuid, 'b' || lpad(n::text, 4, '0'), now()
      from generate_series(206, 236) as n`);
    await rows(sql`update project set next_issue_number = 237 where id = ${f.fleet.id}::uuid`);
  });
  afterAll(() => f?.app.close());

  it('pages the cards in the one order with one cursor', async () => {
    const first = await board(f);
    expect(first.cards).toHaveLength(200);
    expect(first.nextCursor).not.toBeNull();
    // The panel: at most 30, in the one order, and the first page says more are done.
    expect(first.done).toHaveLength(30);
    expect(first.done[0]?.key).toBe('FLT-206');
    expect(first.doneMore).toBe(true);
    const second = await board(
      f,
      `?scope=open&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
    );
    expect(keys(second.cards)).toEqual(['FLT-201', 'FLT-202', 'FLT-203', 'FLT-204', 'FLT-205']);
    expect(second).toMatchObject({ nextCursor: null, done: [], doneMore: false });
    const all = [...keys(first.cards), ...keys(second.cards)];
    expect(new Set(all).size).toBe(205);
    expect(all.slice(0, 3)).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });
});

describe('reading the board while an issue is closed', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    await createIssue(f, { title: 'Crew switcher in the header' });
  });
  afterAll(() => f?.app.close());

  it('reads the cards and the panel from one snapshot, so a card is in exactly one of them', async () => {
    const service = f.app.get(IssueService);
    const search = service.search.bind(service);
    const spy = vi.spyOn(service, 'search').mockImplementationOnce(async (...args) => {
      const cards = await search(...args);
      // FLT-1 is closed by someone else between the open cards and the Done column.
      await client(f.app, f.piotr)
        .post('/issues/FLT-1/transition', { version: 1, toStatusId: f.status('Done').id })
        .expect(200);
      return cards;
    });
    try {
      const answer = await board(f);
      expect([keys(answer.cards), keys(answer.done)]).toEqual([['FLT-1', 'FLT-2'], []]);
    } finally {
      spy.mockRestore();
    }
    const after = await board(f);
    expect([keys(after.cards), keys(after.done)]).toEqual([['FLT-2'], ['FLT-1']]);
  });

  it("searches a sprint inside a caller's read transaction without settling it there", async () => {
    // Due, but the caller (the board) settles before its transaction: search must not open a nested one or write.
    const due = await pastSprint(f, { number: 9, start: await day(-14), end: await day(-1) });
    const access = await ownerAccess(f.anna.userId);
    const list = await f.app
      .get<Kysely<DB>>(KYSELY)
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute((trx) =>
        f.app
          .get(IssueService)
          .search(access, { projectKey: 'FLT', sprint: 9 }, 'rank', undefined, 10, trx),
      );
    expect(list).toEqual({ items: [], nextCursor: null });
    expect(
      (
        await one(
          sql<{
            ended: boolean;
          }>`select ended_at is not null as ended from sprint where id = ${due.id}::uuid`,
        )
      ).ended,
    ).toBe(false);
  });
});

describe('labels on the cards', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Sync stalls', labels: ['tablet', 'Auth', 'sync'] });
    await createIssue(f, { title: 'Crew switcher' });
    await createIssue(f, { title: 'Dark map style', labels: ['maps'] });
    await client(f.app, f.anna)
      .post('/issues/FLT-3/transition', { version: 1, toStatusId: f.status('Done').id })
      .expect(200);
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await client(f.app, f.anna)
      .post('/projects/HRB/issues', { title: 'Key rotation', labels: ['harbour-only'] })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('carries the labels the issue reports, in its order, on the cards and in the panel, and none as an empty list', async () => {
    const answer = await board(f, '', f.piotr);
    expect(answer.cards.map(({ key, labels }) => [key, labels])).toEqual([
      ['FLT-1', ['tablet', 'Auth', 'sync']],
      ['FLT-2', []],
    ]);
    expect(answer.done.map(({ key, labels }) => [key, labels])).toEqual([['FLT-3', ['maps']]]);
    const issue = issueSchema.parse(
      (await client(f.app, f.piotr).get('/issues/FLT-1').expect(200)).body,
    );
    expect(answer.cards[0]?.labels).toEqual(issue.labels);
  });

  it("changes nothing about who sees what: a hidden project's labels stay out, and its board is not found", async () => {
    const answer = await board(f, '?scope=open', f.piotr);
    expect(JSON.stringify(answer)).not.toContain('harbour-only');
    // The label filter does not reach across projects either.
    const filtered = await board(f, '?scope=open&label=harbour-only', f.piotr);
    expect([filtered.cards, filtered.done]).toEqual([[], []]);
    expect((await client(f.app, f.piotr).get('/projects/HRB/board').expect(404)).body).toEqual({
      statusCode: 404,
      code: 'project_not_found',
      message: 'Project not found',
    });
    // Anna sees Harbour, and its card carries its label.
    const harbour = boardSchema.parse(
      (await client(f.app, f.anna).get('/projects/HRB/board').expect(200)).body,
    );
    expect(harbour.cards.map(({ key, labels }) => [key, labels])).toEqual([
      ['HRB-1', ['harbour-only']],
    ]);
  });
});
