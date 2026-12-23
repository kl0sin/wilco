import {
  boardSchema,
  type EpicColor,
  epicListSchema,
  type Issue,
  issueListSchema,
  issueSchema,
} from '@wilco/contracts';
import { CompiledQuery, type Kysely, sql } from 'kysely';
import pg from 'pg';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { epicList } from '../src/issues/epic-rows.js';
import { IssueService } from '../src/issues/issue.service.js';
import { rows } from './support/db.js';
import { writeEpicColorBySql, writeParentBySql } from './support/epics.js';
import { createIssue, day, type Fleet, ownerAccess, place, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { bulkRank } from './support/links.js';

// Epics design, "Reads" and "GET /projects/:key/epics"; plan tasks 1.4 and 1.5. Epics, their colours and their children are made through the writers (create with an Epic type, create with `parentId`); SQL (support/epics.ts) only puts in place what no command can, a row drifted out of the rule.

const DRIVER = 'Driver app works offline in tunnels and car parks';

// FLT's issues as `who` reads them.
const reader = (f: Fleet) => ({
  issue: async (key: string, who: Person = f.anna): Promise<Issue> =>
    issueSchema.parse((await client(f.app, who).get(`/issues/${key}`).expect(200)).body),
  list: async (query: string, who: Person = f.anna) =>
    issueListSchema.parse(
      (await client(f.app, who).get(`/projects/FLT/issues?${query}`).expect(200)).body,
    ),
  keys: async (query: string, who: Person = f.anna) =>
    issueListSchema
      .parse((await client(f.app, who).get(`/projects/FLT/issues?${query}`).expect(200)).body)
      .items.map((item) => item.key),
  board: async (query: string) =>
    boardSchema.parse(
      (await client(f.app, f.anna).get(`/projects/FLT/board?${query}`).expect(200)).body,
    ),
  epics: async (query = '', who: Person = f.anna, key = 'FLT') =>
    epicListSchema.parse(
      (await client(f.app, who).get(`/projects/${key}/epics?${query}`).expect(200)).body,
    ),
});

// An epic of FLT, made by the create, which gives it the next colour by the rule: the one the read must then answer.
async function epic(f: Fleet, title: string, color: EpicColor): Promise<Issue> {
  const made = await createIssue(f, { title, typeId: f.type('Epic').id });
  expect(made.epicColor).toBe(color);
  return made;
}
const child = (f: Fleet, title: string, parent?: Issue): Promise<Issue> =>
  createIssue(f, parent ? { title, parentId: parent.id } : { title });
// The issue in the project's first status of the category; done ones resolved now.
async function setCategory(issueId: string, category: 'todo' | 'in_progress' | 'done') {
  await rows(sql`
    update issue set
      status_id = (select s.id from status s where s.project_id = issue.project_id and s.category = ${category} order by s.position limit 1),
      resolved_at = ${category === 'done' ? sql`now()` : null}
    where id = ${issueId}::uuid`);
}
const setType = (f: Fleet, issueId: string, type: string) =>
  rows(sql`update issue set type_id = ${f.type(type).id}::uuid where id = ${issueId}::uuid`);

describe("an issue's epic on every read", () => {
  let f: Fleet;
  let read: ReturnType<typeof reader>;
  // FLT-1 to FLT-3 are epics; FLT-4 and FLT-5 in FLT-1, FLT-6 in FLT-2, FLT-7 in none, FLT-8 in FLT-3.
  let driver: Issue, depot: Issue, billing: Issue;
  beforeAll(async () => {
    f = await startFleet();
    read = reader(f);
    driver = await epic(f, DRIVER, 'indigo');
    depot = await epic(f, 'Depot handover', 'violet');
    billing = await epic(f, 'Billing export', 'plum');
    await child(f, 'Offline queue for stops', driver);
    const retries = await child(f, 'Tunnel sync retries', driver);
    await setCategory(retries.id, 'in_progress');
    await child(f, 'Handover sheet', depot);
    await child(f, 'Loose task');
    await child(f, 'Invoice lines as CSV', billing);
    await client(f.app, f.anna)
      .post('/projects/FLT/sprints', { startDate: await day(0) })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('answers a child its epic, an epic its colour and counts, and a standard issue nothing new', async () => {
    const ref = { key: 'FLT-1', title: DRIVER, color: 'indigo' };
    expect(await read.issue('FLT-4')).toMatchObject({
      parentId: driver.id,
      parent: ref,
      epicColor: null,
      children: null,
    });
    expect(await read.issue('FLT-1')).toMatchObject({
      parentId: null,
      parent: null,
      epicColor: 'indigo',
      children: { todo: 1, inProgress: 1, done: 0 },
    });
    expect(await read.issue('FLT-7')).toMatchObject({
      parentId: null,
      parent: null,
      epicColor: null,
      children: null,
    });
    // A colour stored on a standard issue is read by nobody.
    await writeEpicColorBySql((await read.issue('FLT-7')).id, 'olive');
    expect((await read.issue('FLT-7')).epicColor).toBeNull();
  });

  it('carries the epic, the colour and the open sprint on list rows and board cards', async () => {
    await place(f, { keys: ['FLT-4'], sprint: 1 });
    const items = (await read.list('limit=100')).items;
    const row = (key: string) => items.find((item) => item.key === key);
    expect(row('FLT-4')).toMatchObject({
      parent: { key: 'FLT-1', title: DRIVER, color: 'indigo' },
      epicColor: null,
      sprint: { number: 1 },
    });
    expect(row('FLT-1')).toMatchObject({ parent: null, epicColor: 'indigo', sprint: null });
    expect(row('FLT-7')).toMatchObject({ parent: null, epicColor: null, sprint: null });
    const cards = (await read.board('scope=open')).cards;
    expect(cards.find((card) => card.key === 'FLT-6')).toMatchObject({
      parent: { key: 'FLT-2', title: 'Depot handover', color: 'violet' },
      sprint: null,
    });
    expect(cards.find((card) => card.key === 'FLT-4')?.sprint).toMatchObject({ number: 1 });
    expect((await read.issue('FLT-4')).sprint).toMatchObject({ number: 1 });
    await place(f, { keys: ['FLT-4'], sprint: null, at: 'top' });
  });

  it('counts the live children of standard level only, by category', async () => {
    const done = await child(f, 'Offline tiles cached', driver);
    await setCategory(done.id, 'done');
    const gone = await child(f, 'Withdrawn idea', driver);
    await client(f.app, f.anna).delete(`/issues/${gone.key}`).expect(204);
    // An epic pointing at an epic has drifted from the rule: it is no child.
    await writeParentBySql(billing.id, driver.id);
    expect((await read.issue('FLT-1')).children).toEqual({ todo: 1, inProgress: 1, done: 1 });
    expect((await read.issue('FLT-3')).parent).toBeNull();
    // The issue list's row of an epic says the same counts, so the issue's loading picture draws the share its header will (minors round 5); a standard issue's row says none.
    const listed = (await read.list('limit=100')).items;
    expect(listed.find((item) => item.key === 'FLT-1')?.children).toEqual({
      todo: 1,
      inProgress: 1,
      done: 1,
    });
    expect(listed.find((item) => item.key === 'FLT-4')).not.toHaveProperty('children');
    await writeParentBySql(billing.id, null);
  });

  it('reads the children of a deleted epic as having none everywhere, and gives the epic back on restore', async () => {
    const service = f.app.get(IssueService);
    const owner = await ownerAccess(f.anna.userId);
    const searched = async (parentKey: string) =>
      (await service.search(owner, { parentKey }, 'updated', undefined, 25)).items.map(
        (item) => item.key,
      );
    await client(f.app, f.anna).delete('/issues/FLT-2').expect(204);
    expect(await read.issue('FLT-6')).toMatchObject({ parentId: null, parent: null });
    const rowOf = async (query: string) =>
      (await read.list(query)).items.find((item) => item.key === 'FLT-6');
    expect((await rowOf('limit=100'))?.parent).toBeNull();
    expect(
      (await read.board('scope=open')).cards.find((card) => card.key === 'FLT-6')?.parent,
    ).toBeNull();
    expect(await read.keys('epic=none')).toContain('FLT-6');
    expect(await read.keys('epic=FLT-2')).toEqual([]);
    expect(await searched('FLT-2')).toEqual([]);
    expect(await searched('none')).toContain('FLT-6');

    await client(f.app, f.anna).post('/issues/FLT-2/restore').expect(200);
    expect(await read.issue('FLT-6')).toMatchObject({
      parentId: depot.id,
      parent: { key: 'FLT-2', title: 'Depot handover', color: 'violet' },
    });
    expect(await read.keys('epic=none')).not.toContain('FLT-6');
    expect(await read.keys('epic=FLT-2')).toEqual(['FLT-6']);
    expect(await searched('FLT-2')).toEqual(['FLT-6']);
    expect(await searched('none')).not.toContain('FLT-6');
  });

  it('reads a parent whose type is no longer of epic level as no epic', async () => {
    await setType(f, billing.id, 'Task');
    expect(await read.issue('FLT-8')).toMatchObject({ parentId: null, parent: null });
    expect(await read.keys('epic=FLT-3')).toEqual([]);
    expect(await read.keys('epic=none')).toContain('FLT-8');
    // The former epic itself: a standard issue, no colour read.
    expect(await read.issue('FLT-3')).toMatchObject({ epicColor: null, children: null });
    await setType(f, billing.id, 'Epic');
    expect((await read.issue('FLT-8')).parent?.key).toBe('FLT-3');
  });

  it('never answers an epic a parent, nor lists an epic in a group or under no epic', async () => {
    await writeParentBySql(depot.id, driver.id);
    expect(await read.issue('FLT-2')).toMatchObject({ parentId: null, parent: null });
    expect(await read.keys('epic=FLT-1')).toEqual(['FLT-4', 'FLT-5', 'FLT-9']);
    expect(await read.keys('epic=none')).toEqual(['FLT-7']);
    await writeParentBySql(depot.id, null);
    expect(await read.keys('epic=none')).toEqual(['FLT-7']);
  });

  it('filters by several epics or none (OR), with the other filters, in the one order', async () => {
    // Open first, then done (FLT-9), as every list.
    expect(await read.keys('epic=FLT-2&epic=FLT-1')).toEqual(['FLT-4', 'FLT-5', 'FLT-6', 'FLT-9']);
    expect(await read.keys('epic=FLT-1&epic=none')).toEqual(['FLT-4', 'FLT-5', 'FLT-7', 'FLT-9']);
    expect(await read.keys('epic=fLt-1&status=In%20progress')).toEqual(['FLT-5']);
    expect(await read.keys('epic=FLT-1&sprint=backlog')).toEqual(['FLT-4', 'FLT-5']);
  });

  it('matches nothing for a key that is not a live epic of the project, never refusing it', async () => {
    const anna = client(f.app, f.anna);
    await anna
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'software' })
      .expect(201);
    const dpf = (await anna.get('/projects/DPF').expect(200)).body as {
      types: { id: string; level: string }[];
    };
    // An epic of another project.
    const forklift = (
      await anna
        .post('/projects/DPF/issues', {
          title: 'Forklift checks',
          typeId: dpf.types.find((type) => type.level === 'epic')?.id,
        })
        .expect(201)
    ).body as { key: string };
    for (const key of ['FLT-7', 'FLT-999', forklift.key])
      expect(await read.keys(`epic=${key}`)).toEqual([]);
    expect(await read.keys(`epic=${forklift.key}&epic=none`)).toEqual(['FLT-7']);
    await client(f.app, f.anna).get('/projects/FLT/issues?epic=nope').expect(400);
  });

  it('filters the board, its cards and its done panel, by epic', async () => {
    const answer = await read.board('scope=open&epic=FLT-1');
    expect(answer.cards.map((card) => card.key)).toEqual(['FLT-4', 'FLT-5']);
    expect(answer.done.map((card) => card.key)).toEqual(['FLT-9']);
    expect((await read.board('scope=open&epic=none')).cards.map((card) => card.key)).toEqual([
      'FLT-7',
    ]);
  });
});

describe("an epic's group of the backlog, paged", () => {
  let f: Fleet;
  let read: ReturnType<typeof reader>;
  beforeAll(async () => {
    f = await startFleet();
    read = reader(f);
    await client(f.app, f.anna)
      .post('/projects/FLT/sprints', { startDate: await day(0) })
      .expect(201);
    const driver = await epic(f, DRIVER, 'indigo');
    const depot = await epic(f, 'Depot handover', 'violet');
    // Interleaved: children of each epic, loose issues, one child in the sprint and one done.
    for (let n = 1; n <= 9; n++) {
      await child(f, `Driver work ${n}`, driver);
      await child(f, `Depot work ${n}`, n % 3 === 0 ? undefined : depot);
    }
    await place(f, { keys: ['FLT-5'], sprint: 1 });
    await setCategory((await read.issue('FLT-7')).id, 'done');
  });
  afterAll(() => f?.app.close());

  it("walks to the end giving exactly the epic's backlog children in the one order, once each, with moves between reads", async () => {
    const expected = (
      await rows(sql<{ key: string }>`
        select 'FLT-' || i.number as key from issue i
        where i.parent_id = (select id from issue where number = 1 and project_id = i.project_id)
          and i.deleted_at is null and i.resolved_at is null and i.sprint_id is null
        order by i.rank`)
    ).map((row) => row.key);
    expect(expected).toHaveLength(7);
    const seen: string[] = [];
    let cursor: string | null = null;
    let reads = 0;
    do {
      const query: string = `sprint=backlog&epic=FLT-1&limit=2${cursor === null ? '' : `&cursor=${cursor}`}`;
      const page = await read.list(query);
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
      // Others move meanwhile: a loose issue to the top, a row of another epic to the bottom.
      if (reads++ === 0) {
        await place(f, { keys: ['FLT-8'], sprint: null, at: 'top' });
        await place(f, { keys: ['FLT-4'], sprint: null, at: 'bottom' });
      }
    } while (cursor !== null);
    expect(seen).toEqual(expected);
  });
});

describe("the group's query on a large project", () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    // 40 epics and 5,000 standard issues: four of five in an epic, the fifth in none.
    const project = f.fleet.id;
    const status = f.status('To do').id;
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, epic_color)
      select ${project}::uuid, n + 1, ${f.type('Epic').id}::uuid, ${status}::uuid, 'Epic ' || n, ${f.anna.userId}::uuid, ${bulkRank(sql.ref('n'))}, 'indigo'
      from generate_series(0, 39) n`);
    await rows(sql`
      insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, parent_id)
      select ${project}::uuid, n + 1, ${f.type('Task').id}::uuid, ${status}::uuid, 'Work ' || n, ${f.anna.userId}::uuid, ${bulkRank(sql.ref('n'))},
        case when n % 5 = 4 then null else (select e.id from issue e where e.project_id = ${project}::uuid and e.number = n % 40 + 1) end
      from generate_series(40, 5039) n`);
    await rows(sql`update project set next_issue_number = 5041 where id = ${project}::uuid`);
    await rows(sql`analyze issue`);
  });
  afterAll(() => f?.app.close());

  it("walks issue_parent_list for a group's first page, with no sequential scan of issue", async () => {
    const service = f.app.get(IssueService);
    const db = f.app.get<Kysely<DB>>(KYSELY);
    const owner = await ownerAccess(f.anna.userId);
    const group = () =>
      service.search(
        owner,
        { projectKey: 'FLT', sprint: 'backlog', epics: ['FLT-7'] },
        'rank',
        undefined,
        20,
      );
    // The statement the service sends, with its values, caught on its way to the driver.
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    let page: Awaited<ReturnType<typeof group>>;
    let calls: unknown[][];
    try {
      page = await group();
    } finally {
      // Restoring the spy clears what it caught.
      calls = [...spy.mock.calls];
      spy.mockRestore();
    }
    expect(page.items).toHaveLength(20);
    expect(page.items.every((item) => item.parent?.key === 'FLT-7')).toBe(true);
    const sent = calls
      .map(([text, values]) => ({
        text: typeof text === 'string' ? text : (text as { text: string }).text,
        values: (values ?? []) as unknown[],
      }))
      .find((call) => /order by .*"issue"\."rank"/i.test(call.text));
    if (!sent) throw new Error('The list statement was not sent.');
    const explain = async (options: string) =>
      (
        await db.executeQuery<{ 'QUERY PLAN': unknown }>(
          CompiledQuery.raw(`explain (${options}) ${sent.text}`, sent.values),
        )
      ).rows.map((row) => row['QUERY PLAN']);
    const [plan] = await explain('format json');
    const text = JSON.stringify(plan);
    expect(text).toContain('issue_parent_list');
    expect(text).not.toMatch(/"Seq Scan"[^}]*"Relation Name":"issue"/);
    const analysed = await explain('analyze, buffers');
    // The measured plan and the time of ten reads through the service, for the report.
    if (process.env.EPICS_COST === '1') {
      const started = performance.now();
      for (let n = 0; n < 10; n++) await group();
      const each = (performance.now() - started) / 10;
      process.stdout.write(
        `\ngroup's first page, 5,000 issues, 40 epics:\n${sent.text}\n${analysed.join('\n')}\nservice read: ${each.toFixed(1)} ms each over 10\n`,
      );
    }
  });

  it('walks issue_project_list for the "No epic" group\'s first page and stops after it: no sequential scan of issue, no hashed subplan, no JIT', async () => {
    const service = f.app.get(IssueService);
    const db = f.app.get<Kysely<DB>>(KYSELY);
    const owner = await ownerAccess(f.anna.userId);
    const group = () =>
      service.search(
        owner,
        { projectKey: 'FLT', sprint: 'backlog', epics: ['none'] },
        'rank',
        undefined,
        50,
      );
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    let page: Awaited<ReturnType<typeof group>>;
    let calls: unknown[][];
    try {
      page = await group();
    } finally {
      calls = [...spy.mock.calls];
      spy.mockRestore();
    }
    // The fifth of the standard issues with no epic, in the one order; never an epic.
    expect(page.items).toHaveLength(50);
    expect(page.items.every((item) => item.parent === null && item.type.level === 'standard')).toBe(
      true,
    );
    expect(page.items.map((item) => item.key).slice(0, 2)).toEqual(['FLT-45', 'FLT-50']);
    const sent = calls
      .map(([text, values]) => ({
        text: typeof text === 'string' ? text : (text as { text: string }).text,
        values: (values ?? []) as unknown[],
      }))
      .find((call) => /order by .*"issue"\."rank"/i.test(call.text));
    if (!sent) throw new Error('The list statement was not sent.');
    type Node = {
      'Node Type': string;
      'Relation Name'?: string;
      'Index Name'?: string;
      'Parent Relationship'?: string;
      'Total Cost': number;
      Plans?: Node[];
    };
    const [plan] = (
      await db.executeQuery<{ 'QUERY PLAN': [{ Plan: Node }] }>(
        CompiledQuery.raw(`explain (format json) ${sent.text}`, sent.values),
      )
    ).rows.map((row) => row['QUERY PLAN']);
    const root = plan?.[0].Plan;
    if (!root) throw new Error('No plan.');
    const all = (node: Node): Node[] => [node, ...(node.Plans ?? []).flatMap(all)];
    const below = (node: Node): Node[] => (node.Plans ?? []).flatMap(all);
    expect(all(root).some((node) => node['Index Name'] === 'issue_project_list')).toBe(true);
    expect(
      all(root).some(
        (node) => node['Node Type'] === 'Seq Scan' && node['Relation Name'] === 'issue',
      ),
    ).toBe(false);
    // No subplan reads the issues (the backlog's own one over ended sprints is fine).
    expect(
      all(root)
        .filter((node) => node['Parent Relationship'] === 'SubPlan')
        .flatMap(all)
        .some((node) => node['Relation Name'] === 'issue'),
    ).toBe(false);
    expect(below(root).some((node) => node['Node Type'] === 'Sort')).toBe(false);
    // The planner expects to stop after the page: as built it priced walking the whole project (41,921 here, past JIT's 100,000 at 20,000 issues).
    expect(root['Total Cost']).toBeLessThan(10_000);
    if (process.env.EPICS_COST === '1') {
      const analysed = (
        await db.executeQuery<{ 'QUERY PLAN': string }>(
          CompiledQuery.raw(`explain (analyze, buffers) ${sent.text}`, sent.values),
        )
      ).rows.map((row) => row['QUERY PLAN']);
      const started = performance.now();
      for (let n = 0; n < 10; n++) await group();
      const each = (performance.now() - started) / 10;
      process.stdout.write(
        `\n"No epic" group's first page, 5,000 issues, 40 epics:\n${sent.text}\n${analysed.join('\n')}\nservice read: ${each.toFixed(1)} ms each over 10\n`,
      );
    }
  });

  it("keeps the epics list's first page under the cost that starts JIT", async () => {
    const db = f.app.get<Kysely<DB>>(KYSELY);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    let calls: unknown[][];
    try {
      expect(
        (await epicList(db, { id: f.fleet.id, key: 'FLT' }, { limit: 20 })).items,
      ).toHaveLength(20);
    } finally {
      calls = [...spy.mock.calls];
      spy.mockRestore();
    }
    const sent = calls
      .map(([text, values]) => ({
        text: typeof text === 'string' ? text : (text as { text: string }).text,
        values: (values ?? []) as unknown[],
      }))
      .find((call) => /order by .*"issue"\."rank"/i.test(call.text));
    if (!sent) throw new Error('The epics statement was not sent.');
    const [plan] = (
      await db.executeQuery<{ 'QUERY PLAN': [{ Plan: { 'Total Cost': number } }] }>(
        CompiledQuery.raw(`explain (format json) ${sent.text}`, sent.values),
      )
    ).rows.map((row) => row['QUERY PLAN']);
    // jit_above_cost's default; above it every call pays about 150 ms of compiling.
    expect(plan?.[0].Plan['Total Cost']).toBeLessThan(100_000);
    if (process.env.EPICS_COST === '1')
      process.stdout.write(`\nepics list, 5,000 issues: cost ${plan?.[0].Plan['Total Cost']}\n`);
  });
});

describe('GET /projects/:key/epics', () => {
  let f: Fleet;
  let read: ReturnType<typeof reader>;
  let driver: Issue, depot: Issue, billing: Issue;
  beforeAll(async () => {
    f = await startFleet();
    read = reader(f);
    driver = await epic(f, DRIVER, 'indigo'); // FLT-1, open
    depot = await epic(f, 'Depot handover', 'violet'); // FLT-2, done with an open child
    billing = await epic(f, 'Billing export', 'plum'); // FLT-3, done, its child done
    await epic(f, 'Stop sheet redesign', 'olive'); // FLT-4, open, empty
    const gone = await epic(f, 'Withdrawn plan', 'moss'); // FLT-5, deleted
    await child(f, 'A task with no epic'); // FLT-6
    for (const [title, category] of [
      ['Offline queue for stops', 'todo'],
      ['Tunnel sync retries', 'in_progress'],
      ['Retry banner', 'in_progress'],
      ['Offline tiles cached', 'done'],
    ] as const)
      await setCategory((await child(f, title, driver)).id, category);
    // Not counted: a deleted child, and an epic pointing at it.
    const deleted = await child(f, 'Withdrawn stop', driver);
    await client(f.app, f.anna).delete(`/issues/${deleted.key}`).expect(204);
    await writeParentBySql(gone.id, driver.id);
    await client(f.app, f.anna).delete(`/issues/${gone.key}`).expect(204);
    await child(f, 'Handover sheet', depot);
    await setCategory(depot.id, 'done');
    await setCategory((await child(f, 'Invoice lines as CSV', billing)).id, 'done');
    await setCategory(billing.id, 'done');
  });
  afterAll(() => f?.app.close());

  it('lists the open epics and the done ones with an open child, in the one order, each with its counts', async () => {
    const answer = await read.epics();
    expect(answer.nextCursor).toBeNull();
    expect(answer.items.map((item) => item.key)).toEqual(['FLT-1', 'FLT-2', 'FLT-4']);
    expect(answer.items[0]).toEqual({
      key: 'FLT-1',
      title: DRIVER,
      color: 'indigo',
      status: expect.objectContaining({ id: f.status('To do').id, category: 'todo' }),
      children: { todo: 1, inProgress: 2, done: 1 },
    });
    expect(answer.items[1]?.status.category).toBe('done');
    expect(answer.items[2]?.children).toEqual({ todo: 0, inProgress: 0, done: 0 });
    // The counts are a direct count of the live standard children.
    for (const item of answer.items) {
      const counted = await rows(sql<{ category: string; n: number }>`
        select s.category, count(*)::int as n from issue c
        join status s on s.id = c.status_id join issue_type t on t.id = c.type_id
        where c.parent_id = (select id from issue where project_id = ${f.fleet.id}::uuid and 'FLT-' || number = ${item.key})
          and c.deleted_at is null and t.level = 'standard'
        group by s.category`);
      const n = (category: string) => counted.find((row) => row.category === category)?.n ?? 0;
      expect(item.children).toEqual({
        todo: n('todo'),
        inProgress: n('in_progress'),
        done: n('done'),
      });
    }
  });

  it('follows the order as it changes', async () => {
    await place(f, { keys: ['FLT-4'], sprint: null, at: 'top' });
    expect((await read.epics()).items.map((item) => item.key)).toEqual(['FLT-4', 'FLT-1', 'FLT-2']);
    await place(f, { keys: ['FLT-4'], after: 'FLT-2' });
  });

  it('finds epics by part of the title or the start of the key', async () => {
    expect((await read.epics('text=handOVER')).items.map((item) => item.key)).toEqual(['FLT-2']);
    expect((await read.epics('text=flt-4')).items.map((item) => item.key)).toEqual(['FLT-4']);
    expect((await read.epics('text=Billing')).items).toEqual([]);
  });

  it('pages over the order with a cursor, every epic once across a move', async () => {
    const first = await read.epics('limit=1');
    expect(first.items.map((item) => item.key)).toEqual(['FLT-1']);
    expect(first.nextCursor).not.toBeNull();
    // An epic not yet read moves to the end meanwhile: it is still read once.
    await place(f, { keys: ['FLT-2'], sprint: null, at: 'bottom' });
    const seen = ['FLT-1'];
    let cursor = first.nextCursor;
    while (cursor !== null) {
      const page = await read.epics(`limit=1&cursor=${cursor}`);
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(['FLT-1', 'FLT-4', 'FLT-2']);
  });

  it('refuses a limit or a cursor it cannot use', async () => {
    for (const query of ['limit=0', 'limit=101', 'limit=x', 'cursor=bogus', 'parent=FLT-1'])
      await client(f.app, f.anna).get(`/projects/FLT/epics?${query}`).expect(400);
    const list = await read.list('limit=1');
    await client(f.app, f.anna)
      .get(`/projects/FLT/epics?cursor=${list.nextCursor ?? ''}`)
      .expect(400);
  });

  it('answers a reader of the project, a Viewer included, and a hidden project as not found', async () => {
    expect((await read.epics('', f.piotr)).items).toHaveLength(3);
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    for (const key of ['HRB', 'NOPE'])
      expect((await client(f.app, f.piotr).get(`/projects/${key}/epics`).expect(404)).body).toEqual(
        { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
      );
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    expect(await read.epics('', f.piotr, 'HRB')).toEqual({ items: [], nextCursor: null });
  });
});

// Backlog filters design, "One change to the epics list"; plan task 1.2. The grouped backlog asks for the epics its Epic filter names: only those, by the list's own rules, never a refusal for a key that is no live epic of the project.
describe('the epic key', () => {
  let f: Fleet;
  let read: ReturnType<typeof reader>;
  const keysOf = async (query: string) => (await read.epics(query)).items.map((item) => item.key);
  let deleted: Issue, standard: Issue, doneEmpty: Issue, doneOpen: Issue, otherEpic: string;
  beforeAll(async () => {
    f = await startFleet();
    read = reader(f);
    // FLT-1 to FLT-25: 25 open epics, FLT-2 "Driver app…", FLT-3 "Billing export".
    for (let n = 1; n <= 25; n += 1) {
      const title = n === 2 ? DRIVER : n === 3 ? 'Billing export' : `Epic ${n}`;
      await createIssue(f, { title, typeId: f.type('Epic').id });
    }
    const driver = await read.issue('FLT-2');
    // FLT-26 to FLT-28: FLT-2's children, one of each category.
    for (const category of ['todo', 'in_progress', 'done'] as const)
      await setCategory((await child(f, `Driver work ${category}`, driver)).id, category);
    standard = await child(f, 'A task with no epic'); // FLT-29
    deleted = await createIssue(f, { title: 'Withdrawn plan', typeId: f.type('Epic').id }); // FLT-30
    await client(f.app, f.anna).delete(`/issues/${deleted.key}`).expect(204);
    doneEmpty = await createIssue(f, { title: 'Closed plan', typeId: f.type('Epic').id }); // FLT-31
    await setCategory((await child(f, 'Closed work', doneEmpty)).id, 'done');
    await setCategory(doneEmpty.id, 'done');
    doneOpen = await createIssue(f, { title: 'Closed too soon', typeId: f.type('Epic').id }); // FLT-33
    await child(f, 'Still open', doneOpen);
    await setCategory(doneOpen.id, 'done');
    // The order is not the keys': FLT-12 heads it.
    await place(f, { keys: ['FLT-12'], sprint: null, at: 'top' });
    // Another project's live epic with the same number as one of FLT's.
    const anna = client(f.app, f.anna);
    await anna
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'software' })
      .expect(201);
    const dpf = (await anna.get('/projects/DPF').expect(200)).body as {
      types: { id: string; level: string }[];
    };
    otherEpic = (
      (
        await anna
          .post('/projects/DPF/issues', {
            title: 'Forklift checks',
            typeId: dpf.types.find((type) => type.level === 'epic')?.id,
          })
          .expect(201)
      ).body as { key: string }
    ).key;
    expect(otherEpic).toBe('DPF-1');
  });
  afterAll(() => f?.app.close());

  it('answers only the named epics, in the one order, each with the counts the unfiltered list gives', async () => {
    const all = await read.epics('limit=100');
    const answer = await read.epics('epic=FLT-2&epic=FLT-12');
    expect(answer.nextCursor).toBeNull();
    expect(answer.items.map((item) => item.key)).toEqual(['FLT-12', 'FLT-2']);
    expect(answer.items).toEqual(
      all.items.filter((item) => ['FLT-2', 'FLT-12'].includes(item.key)),
    );
    // The counts are a direct count of the live standard children.
    expect(answer.items[1]?.children).toEqual({ todo: 1, inProgress: 1, done: 1 });
    expect(answer.items[0]?.children).toEqual({ todo: 0, inProgress: 0, done: 0 });
    expect(await keysOf('epic=flt-2')).toEqual(['FLT-2']);
  });

  it('answers an epic beyond the first page of the unfiltered list at once', async () => {
    expect(await keysOf('limit=20')).not.toContain('FLT-23');
    expect(await read.epics('epic=FLT-23&limit=20')).toEqual({
      items: [expect.objectContaining({ key: 'FLT-23' })],
      nextCursor: null,
    });
  });

  it('matches nothing for a key that is no live epic of the project, never refusing it', async () => {
    for (const key of [
      'none',
      'FLT-99999',
      'FLT-99999999999', // beyond any issue number
      deleted.key,
      standard.key,
      otherEpic,
    ])
      expect(await read.epics(`epic=${key}`), key).toEqual({ items: [], nextCursor: null });
    // Beside a live epic, each is just no match.
    expect(
      await keysOf(
        `epic=none&epic=${deleted.key}&epic=${otherEpic}&epic=${standard.key}&epic=FLT-3`,
      ),
    ).toEqual(['FLT-3']);
  });

  it('answers a done epic only while it has an open child, as the unfiltered list', async () => {
    expect(await keysOf(`epic=${doneEmpty.key}`)).toEqual([]);
    expect(await keysOf(`epic=${doneOpen.key}`)).toEqual([doneOpen.key]);
    const all = await keysOf('limit=100');
    expect(all).not.toContain(doneEmpty.key);
    expect(all).toContain(doneOpen.key);
  });

  it('refuses more than twenty values, or a value that is no key, naming the field as the rows do', async () => {
    const many = Array.from({ length: 21 }, (_, i) => `epic=FLT-${i + 1}`).join('&');
    const refusal = async (path: string, query: string) =>
      (await client(f.app, f.anna).get(`/projects/FLT/${path}?${query}`).expect(400)).body;
    expect(await refusal('epics', many)).toEqual({
      statusCode: 400,
      code: 'invalid_request',
      message: 'Invalid epic.',
    });
    // A value that fails is named by its place, the rows' answer word for word.
    for (const query of [many, 'epic=flt-2x', 'epic=NONE', 'epic=FLT-2&epic=flt-2x'])
      expect(await refusal('epics', query)).toEqual(await refusal('issues', query));
    expect((await refusal('epics', 'epic=flt-2x')).message).toBe('Invalid epic.0.');
    const twenty = Array.from({ length: 20 }, (_, i) => `epic=FLT-${i + 1}`).join('&');
    expect(await keysOf(twenty)).toHaveLength(20);
  });

  it('applies text beside it', async () => {
    expect(await keysOf('epic=FLT-2&epic=FLT-3&text=billing')).toEqual(['FLT-3']);
    // The start of a key: FLT-1 and FLT-12 begin with it, FLT-2 does not.
    expect(await keysOf('epic=FLT-12&epic=FLT-2&epic=FLT-1&text=flt-1')).toEqual([
      'FLT-12',
      'FLT-1',
    ]);
  });

  it('pages through the named epics only, each once', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await read.epics(
        `epic=FLT-23&epic=FLT-2&epic=FLT-12&limit=1${cursor === null ? '' : `&cursor=${cursor}`}`,
      );
      expect(page.items).toHaveLength(1);
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(['FLT-12', 'FLT-2', 'FLT-23']);
  });
});
