import {
  activityPageSchema,
  type DeletedIssue,
  deletedIssueListSchema,
  deletedIssueSchema,
  historyPageSchema,
  type Issue,
  issueLinksSchema,
  issueListSchema,
  issueSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows, one, rows } from './support/db.js';
import {
  createIssue,
  day,
  type Fleet,
  pastSprint,
  place,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { TEST_ORIGIN } from './support/env.js';
import { tokenFor } from './support/mcp.js';

// Deleted issues design, "Data", "API" and "What a restore brings back, honestly"; plan tasks 1.2 to 1.5. Deletes and restores go through the routes; the owner role writes only what no command can (two deletions a few microseconds apart, a time long past).

type Answer = { status: number; text: string; headers: Record<string, string> };
const NOT_FOUND_ISSUE = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
const NOT_FOUND_PROJECT = {
  statusCode: 404,
  code: 'project_not_found',
  message: 'Project not found',
};
const cursorOf = (value: unknown[]) => Buffer.from(JSON.stringify(value)).toString('base64url');
// Every header but the two that differ per request for everyone: the request's id and the time it was answered.
const steady = (headers: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(headers).filter(([name]) => name !== 'x-request-id' && name !== 'date'),
  );

describe('migration 0015_deleted_issues', () => {
  beforeAll(async () => {
    await (await startFleet()).app.close();
  });

  it('holds the deleted rows of each project in their own partial index, newest first', async () => {
    const index = await one(
      sql<{ definition: string }>`
        select indexdef as definition from pg_indexes
        where tablename = 'issue' and indexname = 'issue_deleted_by_project'`,
    );
    expect(index.definition).toBe(
      'CREATE INDEX issue_deleted_by_project ON public.issue USING btree (project_id, deleted_at DESC, id DESC) WHERE (deleted_at IS NOT NULL)',
    );
    // The project list's activity anti-join keeps its own.
    expect(
      await rows(
        sql`select 1 from pg_indexes where tablename = 'issue' and indexname = 'issue_deleted'`,
      ),
    ).toHaveLength(1);
  });
});

describe('GET /projects/:key/deleted-issues', () => {
  let f: Fleet;
  let jan: Person; // Admin of FLT by a project binding only
  let tom: Person; // Viewer of FLT
  let token: string; // Anna's own: a token never administers
  const as = (who: Person) => client(f.app, who);
  const remove = (key: string, who = f.anna) => as(who).delete(`/issues/${key}`).expect(204);
  const restore = (key: string, who = f.anna) =>
    as(who).post(`/issues/${key}/restore`, {}).expect(200);
  const list = async (query = '', who = f.anna, project = 'FLT') =>
    deletedIssueListSchema.parse(
      (await as(who).get(`/projects/${project}/deleted-issues${query}`).expect(200)).body,
    );
  const keys = async (query = '') => (await list(query)).items.map((item) => item.key);
  // Every page of `limit`, cursor after cursor.
  const walk = async (limit: number) => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`?limit=${limit}${cursor === null ? '' : `&cursor=${cursor}`}`);
      expect(page.items.length).toBeLessThanOrEqual(limit);
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
    } while (cursor !== null);
    return seen;
  };
  // The keys the database holds as deleted in FLT, in the list's order.
  const stored = async () =>
    (
      await rows(
        sql<{ key: string }>`
          select 'FLT-' || number as key from issue
          where project_id = ${f.fleet.id}::uuid and deleted_at is not null
          order by deleted_at desc, id desc`,
      )
    ).map((row) => row.key);
  const written = async () => [(await eventRows()).length, (await auditRows()).length];
  const raw = async (path: string, who: Person | 'token'): Promise<Answer> => {
    const call = request(f.app.getHttpServer()).get(`/api/v1${path}`).set('Origin', TEST_ORIGIN);
    const answer = await (who === 'token'
      ? call.set('Authorization', `Bearer ${token}`)
      : call.set('Cookie', who.cookie));
    return {
      status: answer.status,
      text: answer.text,
      headers: answer.headers as Record<string, string>,
    };
  };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await as(f.anna).put(`/projects/FLT/members/${jan.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna)
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'software' })
      .expect(201);
    await as(f.anna)
      .post('/projects', {
        key: 'SEC',
        name: 'Secret',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    token = (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret;
  });
  afterAll(() => f?.app.close());

  it("lists only the project's deleted issues, newest first, with who deleted each and when", async () => {
    const live = await createIssue(f, { title: 'Route screen keeps the last stop' });
    const first = await createIssue(f, { title: 'Route screen forgets the route after a call' });
    const second = await createIssue(f, {
      title: 'Depot floor scanner times out',
      typeId: f.type('Bug').id,
    });
    const elsewhere = (
      await as(f.anna).post('/projects/DPF/issues', { title: 'Cold room door alarm' }).expect(201)
    ).body as Issue;
    await remove(first.key);
    await remove(second.key, jan);
    await remove(elsewhere.key);

    const page = await list();
    expect(page.items.map((item) => item.key)).toEqual([second.key, first.key]);
    expect(page.nextCursor).toBeNull();
    expect(JSON.stringify(page)).not.toContain(live.key);
    const [bug, task] = page.items;
    expect(bug).toEqual({
      id: second.id,
      key: second.key,
      title: 'Depot floor scanner times out',
      type: second.type,
      epicColor: null,
      deleted: { at: expect.any(String), by: { id: jan.userId, name: 'Jan S.', image: null } },
      restorable: true,
    });
    expect(task?.deleted.by.name).toBe('Anna K.');
    for (const [item, issue] of [
      [bug, second],
      [task, first],
    ] as const) {
      const row = await one(
        sql<{ deleted_at: Date; deleted_by: string }>`
          select deleted_at, deleted_by from issue where id = ${issue.id}::uuid`,
      );
      const event = (await eventRows(issue.id)).at(-1);
      expect(item?.deleted.at).toBe(row.deleted_at.toISOString());
      expect(item?.deleted.by.id).toBe(row.deleted_by);
      expect(event).toMatchObject({ kind: 'deleted', actor_id: row.deleted_by });
    }
    expect((await list('', f.anna, 'DPF')).items.map((item) => item.key)).toEqual([elsewhere.key]);
  });

  it('takes a restored issue out, and puts it first when it is deleted again', async () => {
    const issue = await createIssue(f, { title: 'Stop sheet keeps the last signal' });
    await remove(issue.key);
    const other = await createIssue(f, { title: 'Crew switcher in the header' });
    await remove(other.key);
    expect((await keys()).slice(0, 2)).toEqual([other.key, issue.key]);
    await restore(issue.key);
    expect(await keys()).not.toContain(issue.key);
    await remove(issue.key, jan);
    const [top] = (await list()).items;
    expect(top).toMatchObject({ key: issue.key, deleted: { by: { id: jan.userId } } });
  });

  it('pages each row exactly once, ties by id, two deletions in the same millisecond included', async () => {
    const made: Issue[] = [];
    for (const title of ['Gate log A', 'Gate log B', 'Gate log C', 'Gate log D', 'Gate log E'])
      made.push(await createIssue(f, { title }));
    for (const issue of made) await remove(issue.key);
    const [a, b, c, d] = made.map((issue) => issue.id);
    // Written by the owner role, long ago so they sit at the end: A and B a microsecond apart, C and D at the very same time.
    await rows(sql`
      update issue set deleted_at = case id
        when ${a}::uuid then '2020-03-04 05:06:07.123457+00'::timestamptz
        when ${b}::uuid then '2020-03-04 05:06:07.123456+00'::timestamptz
        else '2020-03-04 05:06:07.000001+00'::timestamptz end
      where id = any(${[a, b, c, d]}::uuid[])`);
    const order = await stored();
    expect(order.slice(-4, -2)).toEqual([made[0]?.key, made[1]?.key]);
    expect(await walk(100)).toEqual(order);
    expect(await walk(1)).toEqual(order);
    expect(await walk(3)).toEqual(order);
    expect(new Set(await walk(1)).size).toBe(order.length);
  });

  it('marks an issue whose type or status was retired after the delete as not restorable', async () => {
    const bug = await createIssue(f, { title: 'Yard map off by a bay', typeId: f.type('Bug').id });
    const review = await createIssue(f, { title: 'Scanner drops the first read' });
    await as(f.anna)
      .post(`/issues/${review.key}/transition`, {
        version: review.version,
        toStatusId: f.status('Code review').id,
      })
      .expect(200);
    const plain = await createIssue(f, { title: 'Label printer jams' });
    for (const issue of [bug, review, plain]) await remove(issue.key);
    const restorable = async () =>
      Object.fromEntries((await list('?limit=100')).items.map((i) => [i.key, i.restorable]));
    expect(await restorable()).toMatchObject({
      [bug.key]: true,
      [review.key]: true,
      [plain.key]: true,
    });
    await as(f.anna)
      .post(`/projects/FLT/types/${f.type('Bug').id}/retire`, {
        version: await f.version(),
        moveTo: f.type('Task').id,
      })
      .expect(200);
    await as(f.anna)
      .post(`/projects/FLT/statuses/${f.status('Code review').id}/retire`, {
        version: await f.version(),
        moveTo: f.status('In progress').id,
      })
      .expect(200);
    expect(await restorable()).toMatchObject({
      [bug.key]: false,
      [review.key]: false,
      [plain.key]: true,
    });
    // The list says what the restore answers.
    expect((await as(f.anna).post(`/issues/${bug.key}/restore`, {}).expect(409)).body.code).toBe(
      'restore_retired',
    );
  });

  it("reads an archived project's list", async () => {
    const before = await keys();
    const archived = await as(f.anna)
      .post('/projects/FLT/archive', { version: await f.version() })
      .expect(200);
    try {
      expect(await keys()).toEqual(before);
    } finally {
      await as(f.anna)
        .post('/projects/FLT/unarchive', {
          version: (archived.body as { project: { configVersion: number } }).project.configVersion,
        })
        .expect(200);
    }
  });

  it('answers the Admins of the project: by binding, an organisation Owner and an organisation Admin', async () => {
    const maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${maja.userId}`);
    const expected = await keys('?limit=100');
    for (const who of [f.anna, jan, maja])
      expect((await list('?limit=100', who)).items.map((item) => item.key)).toEqual(expected);
  });

  it('answers a Member, a Viewer and a hidden project as a missing project, with nothing written', async () => {
    const before = await written();
    const callers: [string, Person, string][] = [
      ['a Member', f.piotr, 'FLT'],
      ['a Viewer', tom, 'FLT'],
      ['someone who cannot see the project', f.piotr, 'SEC'],
    ];
    for (const [name, who, project] of callers) {
      const [shown, absent] = [
        await raw(`/projects/${project}/deleted-issues`, who),
        await raw('/projects/NOPE/deleted-issues', who),
      ];
      expect([name, shown.status, JSON.parse(shown.text)]).toEqual([name, 404, NOT_FOUND_PROJECT]);
      expect([name, shown.text, steady(shown.headers)]).toEqual([
        name,
        absent.text,
        steady(absent.headers),
      ]);
      expect(shown.headers['cache-control']).toBe('no-store');
    }
    // /api/v1 takes no bearer: even the Owner's token is turned away at the door, the same way for every project.
    const [shown, absent] = [
      await raw('/projects/FLT/deleted-issues', 'token'),
      await raw('/projects/NOPE/deleted-issues', 'token'),
    ];
    expect([shown.status, JSON.parse(shown.text).code]).toEqual([401, 'unauthenticated']);
    expect([shown.text, steady(shown.headers)]).toEqual([absent.text, steady(absent.headers)]);
    expect(await written()).toEqual(before);
  });

  it('answers no-store on every answer, and the same 400 for a cursor that is not its own, whoever asks', async () => {
    expect((await raw('/projects/FLT/deleted-issues', f.anna)).headers['cache-control']).toBe(
      'no-store',
    );
    const uuid = '019aa0c0-0000-7000-8000-0000000000a1';
    const cursors = [
      'not-a-cursor',
      cursorOf(['2026-11-27T08:00:00.000Z', uuid]), // a time to the millisecond
      cursorOf(['2026-11-27T08:00:00.000000Z', 'FLT-1']),
      cursorOf([false, 'a0']), // the issue list's [done, rank]
    ];
    const askers: [Person, string][] = [
      [f.anna, 'FLT'],
      [f.piotr, 'FLT'],
      [f.piotr, 'SEC'],
      [f.anna, 'NOPE'],
    ];
    const answers = new Set<string>();
    for (const cursor of cursors)
      for (const [who, project] of askers) {
        const answer = await raw(`/projects/${project}/deleted-issues?cursor=${cursor}`, who);
        expect(answer.status).toBe(400);
        expect(answer.headers['cache-control']).toBe('no-store');
        answers.add(answer.text);
      }
    expect([...answers].map((text) => JSON.parse(text) as unknown)).toEqual([
      { statusCode: 400, code: 'invalid_cursor', message: 'The cursor is not valid.' },
    ]);
    for (const limit of ['0', '101'])
      await as(f.anna).get(`/projects/FLT/deleted-issues?limit=${limit}`).expect(400);
  });
});

describe('GET /issues/:key/deleted', () => {
  let f: Fleet;
  let jan: Person; // Admin of FLT by a project binding only
  let maja: Person; // organisation Admin
  let tom: Person; // Viewer of FLT
  let token: string; // Anna's own
  const as = (who: Person) => client(f.app, who);
  const remove = (key: string, who = f.anna) => as(who).delete(`/issues/${key}`).expect(204);
  const read = async (key: string, who = f.anna): Promise<DeletedIssue> =>
    deletedIssueSchema.parse((await as(who).get(`/issues/${key}/deleted`).expect(200)).body);
  const live = async (key: string) =>
    issueSchema.parse((await as(f.anna).get(`/issues/${key}`).expect(200)).body);
  const written = async () => [(await eventRows()).length, (await auditRows()).length];
  const raw = async (path: string, who: Person | 'token'): Promise<Answer> => {
    const call = request(f.app.getHttpServer()).get(`/api/v1${path}`).set('Origin', TEST_ORIGIN);
    const answer = await (who === 'token'
      ? call.set('Authorization', `Bearer ${token}`)
      : call.set('Cookie', who.cookie));
    return {
      status: answer.status,
      text: answer.text,
      headers: answer.headers as Record<string, string>,
    };
  };
  let deleted: Issue; // a deleted bug, read live just before its delete
  let kept: Issue; // a live issue

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${maja.userId}`);
    await as(f.anna).put(`/projects/FLT/members/${jan.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna)
      .post('/projects', {
        key: 'SEC',
        name: 'Secret',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    token = (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret;
    const made = await createIssue(f, {
      title: 'Route screen forgets the route after a phone call',
      typeId: f.type('Bug').id,
      labels: ['driver-app'],
      priority: 'high',
    });
    deleted = await live(made.key);
    await remove(deleted.key, jan);
    kept = await createIssue(f, { title: 'Depot floor scanner times out' });
  });
  afterAll(() => f?.app.close());

  it('answers the Admins the issue as it was, with who deleted it, when, and that it can be restored', async () => {
    const row = await one(
      sql<{ deleted_at: Date; version: number; updated_at: Date }>`
        select deleted_at, version, updated_at from issue where id = ${deleted.id}::uuid`,
    );
    for (const who of [f.anna, jan, maja]) {
      const answer = await read(deleted.key, who);
      expect(answer).toEqual({
        ...deleted,
        version: row.version,
        updatedAt: row.updated_at.toISOString(),
        deleted: {
          at: row.deleted_at.toISOString(),
          by: { id: jan.userId, name: 'Jan S.', image: null },
        },
        restorable: true,
      });
    }
  });

  it('answers a deleted epic with no children, and a deleted child with its epic by the read rule', async () => {
    const epic = await createIssue(f, {
      title: 'Driver app works offline',
      typeId: f.type('Epic').id,
    });
    const child = await createIssue(f, { title: 'Tunnel mode keeps the map', parentId: epic.id });
    const sibling = await createIssue(f, { title: 'Car park mode', parentId: epic.id });
    expect((await live(epic.key)).children).not.toBeNull();
    await remove(child.key);
    expect((await read(child.key)).parent).toEqual({
      key: epic.key,
      title: 'Driver app works offline',
      color: epic.epicColor,
    });
    await remove(epic.key);
    const gone = await read(epic.key);
    expect(gone).toMatchObject({ children: null, epicColor: epic.epicColor, parent: null });
    // Its row in the list carries its colour, so its glyph draws in it.
    const rows = deletedIssueListSchema.parse(
      (await as(f.anna).get('/projects/FLT/deleted-issues?limit=100').expect(200)).body,
    );
    expect(rows.items.find((item) => item.key === epic.key)?.epicColor).toBe(epic.epicColor);
    // Its epic deleted too: the child reads as no epic, as every read says.
    expect((await read(child.key)).parent).toBeNull();
    expect((await read(child.key)).parentId).toBeNull();
    await as(f.anna).post(`/issues/${epic.key}/restore`, {}).expect(200);
    expect((await live(sibling.key)).parent?.key).toBe(epic.key);
  });

  it('answers a Member, a Viewer and a token the same as a key never used, whatever the key', async () => {
    const before = await written();
    const never = await raw('/issues/FLT-9999', f.piotr);
    expect([never.status, JSON.parse(never.text)]).toEqual([404, NOT_FOUND_ISSUE]);
    // /api/v1 takes no bearer, so the Owner's token gets the door's 401 for every key alike.
    const refused = await raw('/issues/FLT-9999', 'token');
    expect([refused.status, JSON.parse(refused.text).code]).toEqual([401, 'unauthenticated']);
    const callers: [string, Person | 'token', Answer][] = [
      ['a Member', f.piotr, never],
      ['a Viewer', tom, never],
      ["the Owner's token", 'token', refused],
    ];
    for (const [name, who, expected] of callers) {
      const answers = [
        await raw(`/issues/${deleted.key}/deleted`, who),
        await raw(`/issues/${kept.key}/deleted`, who),
        await raw('/issues/FLT-9999/deleted', who),
        await raw('/issues/SEC-1/deleted', who),
        await raw('/issues/NOPE-1/deleted', who),
      ];
      for (const answer of answers) {
        expect([name, answer.status, answer.text]).toEqual([name, expected.status, expected.text]);
        expect([name, steady(answer.headers)]).toEqual([name, steady(answers[0]?.headers ?? {})]);
        if (who !== 'token') expect(answer.headers['cache-control']).toBe('no-store');
      }
    }
    expect(await written()).toEqual(before);
  });

  it('answers an Admin the same 404 for a live key, a key never used and a malformed one', async () => {
    const never = await raw('/issues/FLT-9999', f.anna);
    for (const path of [
      `/issues/${kept.key}/deleted`,
      '/issues/FLT-9999/deleted',
      '/issues/FLT-01/deleted',
      `/issues/${deleted.key.toLowerCase()}/deleted`,
      '/issues/FLT/deleted',
      '/issues/NOPE-1/deleted',
    ]) {
      const answer = await raw(path, f.anna);
      expect([path, answer.status, answer.text]).toEqual([path, 404, never.text]);
      expect(answer.headers['cache-control']).toBe('no-store');
    }
  });

  it('writes nothing: no history row, no audit entry', async () => {
    const before = await written();
    await read(deleted.key);
    await as(f.piotr).get(`/issues/${deleted.key}/deleted`).expect(404);
    expect(await written()).toEqual(before);
  });

  it('leaves GET /issues/:key answering a deleted issue as missing, to its Admins too', async () => {
    for (const who of [f.anna, jan, maja])
      await as(who).get(`/issues/${deleted.key}`).expect(404, NOT_FOUND_ISSUE);
  });
});

// The API end of the design's table "What a restore brings back, honestly", through the routes that exist: no code of this delivery is expected to change any of it.
describe('what a restore brings back', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const remove = (key: string) => as(f.anna).delete(`/issues/${key}`).expect(204);
  const restore = async (key: string) =>
    issueSchema.parse((await as(f.anna).post(`/issues/${key}/restore`, {}).expect(200)).body);
  const live = async (key: string) =>
    issueSchema.parse((await as(f.anna).get(`/issues/${key}`).expect(200)).body);
  const order = async (query = '') =>
    issueListSchema
      .parse((await as(f.anna).get(`/projects/FLT/issues?limit=100${query}`).expect(200)).body)
      .items.map((item) => item.key);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('its place in the one order, between the same neighbours', async () => {
    const [a, b, c] = [
      await createIssue(f, { title: 'Forklift battery alert' }),
      await createIssue(f, { title: 'Shift handover note lost' }),
      await createIssue(f, { title: 'Label printer jams' }),
    ];
    await remove(b.key);
    await place(f, { keys: [c.key], before: a.key });
    await restore(b.key);
    const keys = (await order()).filter((key) => [a.key, b.key, c.key].includes(key));
    expect(keys).toEqual([c.key, a.key, b.key]);
  });

  it('its sprint while that sprint is open, and the backlog once it ended and carried the rest over', async () => {
    const ending = await pastSprint(f, { number: 1, start: await day(-20), end: await day(-7) });
    const [inOpen, carried, gone] = [
      await createIssue(f, { title: 'Sync stalls when the clock changes' }),
      await createIssue(f, { title: 'Crew switcher in the header' }),
      await createIssue(f, { title: 'Stop sheet keeps the last signal' }),
    ];
    await rows(sql`update issue set sprint_id = ${ending.id}::uuid
      where id = any(${[carried.id, gone.id]}::uuid[])`);
    await remove(gone.key);
    // The next sprint, open; the read settles sprint 1 and carries its open, live issues over.
    const next = await pastSprint(f, { number: 2, start: await day(-6), end: await day(7) });
    await as(f.anna).get('/projects/FLT/sprints').expect(200);
    expect((await live(carried.key)).sprint).toEqual({ number: 2, name: 'Sprint 2' });
    await rows(sql`update issue set sprint_id = ${next.id}::uuid where id = ${inOpen.id}::uuid`);
    await remove(inOpen.key);
    expect((await restore(inOpen.key)).sprint).toEqual({ number: 2, name: 'Sprint 2' });
    expect((await restore(gone.key)).sprint).toBeNull();
    expect(await order('&sprint=backlog')).toContain(gone.key);
    expect(await order('&sprint=2')).not.toContain(gone.key);
  });

  it('its links, on both ends, with their history lines', async () => {
    const [card, blocker, other] = [
      await createIssue(f, { title: 'Route screen forgets the route' }),
      await createIssue(f, { title: 'Map tiles fail offline' }),
      await createIssue(f, { title: 'Depot floor scanner times out' }),
    ];
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'blocked_by', other: blocker.key })
      .expect(201);
    await as(f.anna)
      .post(`/issues/${card.key}/links`, { as: 'relates', other: other.key })
      .expect(201);
    const read = async (key: string) => ({
      links: issueLinksSchema.parse(
        (await as(f.anna).get(`/issues/${key}/links`).expect(200)).body,
      ),
      history: historyPageSchema.parse(
        (await as(f.anna).get(`/issues/${key}/history`).expect(200)).body,
      ),
    });
    const before = { card: await read(card.key), blocker: await read(blocker.key) };
    await remove(card.key);
    expect((await read(blocker.key)).links.items).toEqual([]);
    await restore(card.key);
    expect((await read(card.key)).links).toEqual(before.card.links);
    expect((await read(blocker.key)).links).toEqual(before.blocker.links);
    const linkLines = (page: { items: { changes: { kind: string }[] }[] }) =>
      page.items.flatMap((entry) =>
        entry.changes.filter((change) => change.kind.startsWith('link')),
      );
    expect(linkLines((await read(card.key)).history)).toEqual(linkLines(before.card.history));
    expect(linkLines((await read(blocker.key)).history)).toEqual(linkLines(before.blocker.history));
  });

  it('its comments, as they were', async () => {
    const issue = await createIssue(f, { title: 'Gate log misses the night shift' });
    await as(f.anna)
      .post(`/issues/${issue.key}/comments`, { body: 'Seen on Tuesday too.' })
      .expect(201);
    await as(f.piotr).post(`/issues/${issue.key}/comments`, { body: 'Gate 4 only.' }).expect(201);
    const comments = async () =>
      activityPageSchema.parse(
        (await as(f.anna).get(`/issues/${issue.key}/activity?show=comments`).expect(200)).body,
      ).items;
    const before = await comments();
    expect(before).toHaveLength(2);
    await remove(issue.key);
    await restore(issue.key);
    expect(await comments()).toEqual(before);
  });

  it("an epic's tag on its children and its backlog group; a child moved meanwhile stays put", async () => {
    const epic = await createIssue(f, {
      title: 'Driver app works offline',
      typeId: f.type('Epic').id,
    });
    const elsewhere = await createIssue(f, { title: 'Depot handover', typeId: f.type('Epic').id });
    const stays = await createIssue(f, { title: 'Tunnel mode keeps the map', parentId: epic.id });
    const moves = await createIssue(f, { title: 'Car park mode', parentId: epic.id });
    const group = (key: string) => order(`&sprint=backlog&epic=${key}`);
    expect(await group(epic.key)).toEqual([stays.key, moves.key]);
    await remove(epic.key);
    expect((await live(stays.key)).parent).toBeNull();
    expect(await group(epic.key)).toEqual([]);
    await place(f, { keys: [moves.key], parent: elsewhere.key });
    await restore(epic.key);
    expect((await live(stays.key)).parent?.key).toBe(epic.key);
    expect((await live(moves.key)).parent?.key).toBe(elsewhere.key);
    expect(await group(epic.key)).toEqual([stays.key]);
    expect((await live(epic.key)).children).toEqual({ todo: 1, inProgress: 0, done: 0 });
  });

  it('a version raised by the restore, so an Undo of a move made before the delete answers changed_meanwhile', async () => {
    const a = await createIssue(f, { title: 'Bay 4 sensor A' });
    const b = await createIssue(f, { title: 'Bay 4 sensor B' });
    const { move } = (
      await as(f.anna)
        .post('/projects/FLT/order', { keys: [b.key], before: a.key })
        .expect(200)
    ).body as { move: string };
    await remove(b.key);
    expect((await restore(b.key)).version).toBe(b.version + 2);
    expect(
      (await as(f.anna).post('/projects/FLT/undo', { key: b.key, move }).expect(409)).body.code,
    ).toBe('changed_meanwhile');
  });

  it('nothing it did not have: a sprint planned while it was deleted is not its sprint', async () => {
    const issue = await createIssue(f, { title: 'Pallet count off by one' });
    await remove(issue.key);
    await planSprint(f);
    expect((await restore(issue.key)).sprint).toBeNull();
  });
});
