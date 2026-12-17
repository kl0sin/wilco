import type { HttpException } from '@nestjs/common';
import { historyPageSchema, issueListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { IssueService } from '../src/issues/issue.service.js';
import { MembershipService } from '../src/people/membership.service.js';
import { ProjectService } from '../src/projects/project.service.js';
import { TEST_MIGRATION_URL, auditRows, connect, eventRows, one, rows } from './support/db.js';
import {
  createIssue,
  type Fleet,
  ownerAccess,
  place,
  startFleet,
  uuidv7,
} from './support/fleet.js';
import { client, type Person } from './support/http.js';

const projectMissing = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
const issueMissing = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
const forbidden = {
  statusCode: 403,
  code: 'forbidden',
  message: 'You are not allowed to do this.',
};

describe('reading issues and their history', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const list = async (query = '') =>
    issueListSchema.parse((await as(f.anna).get(`/projects/FLT/issues${query}`).expect(200)).body);
  const history = async (key: string, query = '') =>
    historyPageSchema.parse(
      (await as(f.anna).get(`/issues/${key}/history${query}`).expect(200)).body,
    );
  const written = async () => ({
    events: (await eventRows()).length,
    issues: await rows(sql`select number, version, title, status_id from issue order by number`),
  });
  const answer = (run: () => Promise<unknown>) =>
    run().then(
      () => 'answered',
      (error: HttpException) => error.getResponse(),
    );

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());
  it('lists open issues first, each group by rank, a page at a time', async () => {
    for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) await createIssue(f, { title });
    for (const key of ['FLT-2', 'FLT-4'])
      await as(f.anna)
        .post(`/issues/${key}/transition`, { version: 1, toStatusId: f.status('Done').id })
        .expect(200);
    await as(f.anna)
      .patch('/issues/FLT-3', { version: 1, assigneeId: f.piotr.userId, size: 'S' })
      .expect(200);
    const all = await list();
    expect([all.items.map((item) => item.key), all.nextCursor]).toEqual([
      ['FLT-1', 'FLT-3', 'FLT-5', 'FLT-2', 'FLT-4'],
      null,
    ]);
    expect(all.items[1]).toEqual({
      id: expect.any(String),
      key: 'FLT-3',
      title: 'Three',
      type: f.type('Task'),
      status: f.status('To do'),
      assignee: { id: f.piotr.userId, name: 'Piotr', image: null },
      priority: 'medium',
      labels: [],
      size: 'S',
      updatedAt: expect.any(String),
      parent: null,
      sprint: null,
      epicColor: null,
      customer: null, // a team issue: no request's mark
    });
    const pages: string[][] = [];
    for (let cursor: string | null = ''; cursor !== null;) {
      const page = await list(`?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      pages.push(page.items.map((item) => item.key));
      cursor = page.nextCursor;
    }
    expect(pages).toEqual([['FLT-1', 'FLT-3'], ['FLT-5', 'FLT-2'], ['FLT-4']]);
  });
  it('refuses a limit or a cursor it cannot use', async () => {
    const cursor = (value: unknown) =>
      `?cursor=${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
    const invalidCursor = {
      statusCode: 400,
      code: 'invalid_cursor',
      message: 'The cursor is not valid.',
    };
    for (const query of ['?limit=0', '?limit=101', '?limit=ten']) {
      expect(
        (await as(f.anna).get(`/projects/FLT/issues${query}`).expect(400)).body.code,
        query,
      ).toBe('invalid_request');
    }
    for (const query of [
      '?cursor=nonsense',
      cursor([1]),
      cursor(['a0', false]),
      cursor([false, '']),
      cursor([false, 'a\u0000']),
    ])
      await as(f.anna).get(`/projects/FLT/issues${query}`).expect(400, invalidCursor);
    const historyCursors = [
      '?cursor=nonsense',
      cursor(['x', '1']),
      cursor(['2026-11-20T10:00:00.000000Z', 'abc']),
      cursor(['2026-02-30T10:00:00.000000Z', '1']),
      cursor(['2026-11-20 10:00:00+00', '1']),
      cursor(['0000-01-01T00:00:00.000000Z', '1']),
      cursor(['2026-11-20T10:00:00.000000Z', '99999999999999999999']),
    ];
    for (const query of historyCursors)
      await as(f.anna).get(`/issues/FLT-1/history${query}`).expect(400, invalidCursor);
  });
  it('gives history newest first, one entry per save', async () => {
    const issue = await createIssue(f, { title: 'Sign-in loop' });
    const edit = await as(f.anna)
      .patch(`/issues/${issue.key}`, {
        version: 1,
        title: 'Sign-in loop on tablets',
        priority: 'high',
      })
      .expect(200);
    const move = await as(f.piotr)
      .post(`/issues/${issue.key}/transition`, {
        version: 2,
        toStatusId: f.status('Closed').id,
        resolution: 'Duplicate',
        note: 'Same as the token expiry issue.',
      })
      .expect(200);
    const [created] = await eventRows(issue.id);
    const anna = { id: f.anna.userId, name: 'Anna K.', image: null };
    const none = { oldId: null, newId: null };
    expect(await history(issue.key)).toEqual({
      nextCursor: null,
      items: [
        {
          requestId: move.headers['x-request-id'],
          occurredAt: expect.any(String),
          actor: { id: f.piotr.userId, name: 'Piotr', image: null },
          via: 'web',
          clientName: null,
          changes: [
            {
              kind: 'transitioned',
              field: 'status',
              oldId: f.status('To do').id,
              newId: f.status('Closed').id,
              oldDisplay: 'To do',
              newDisplay: 'Closed',
              note: 'Same as the token expiry issue.',
            },
            {
              kind: 'field_changed',
              field: 'resolution',
              ...none,
              oldDisplay: null,
              newDisplay: 'Duplicate',
            },
          ],
        },
        {
          requestId: edit.headers['x-request-id'],
          occurredAt: expect.any(String),
          actor: anna,
          via: 'web',
          clientName: null,
          changes: [
            {
              kind: 'field_changed',
              field: 'title',
              ...none,
              oldDisplay: 'Sign-in loop',
              newDisplay: 'Sign-in loop on tablets',
            },
            {
              kind: 'field_changed',
              field: 'priority',
              ...none,
              oldDisplay: 'medium',
              newDisplay: 'high',
            },
          ],
        },
        {
          requestId: created?.request_id,
          occurredAt: created?.occurred_at.toISOString(),
          actor: anna,
          via: 'web',
          clientName: null,
          changes: [{ kind: 'created', field: null, ...none, oldDisplay: null, newDisplay: null }],
        },
      ],
    });
  });
  it('pages history in whole entries, newest first, without losing one', async () => {
    const issue = await createIssue(f, { title: 'Edit 0' });
    for (let version = 1; version <= 60; version++)
      await as(f.anna)
        .patch(`/issues/${issue.key}`, { version, title: `Edit ${version}` })
        .expect(200);
    const first = await history(issue.key);
    const second = await history(issue.key, `?cursor=${first.nextCursor}`);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([50, 11, null]);
    const titles = [...first.items, ...second.items].map(
      (entry) => entry.changes[0]?.newDisplay ?? 'created',
    );
    expect(titles).toEqual([
      ...Array.from({ length: 60 }, (_, index) => `Edit ${60 - index}`),
      'created',
    ]);
  });
  it('looks people up when it is read and keeps status and type names as they were written', async () => {
    const issue = await createIssue(f, { title: 'Renamed later' });
    await as(f.anna)
      .patch(`/issues/${issue.key}`, {
        version: 1,
        assigneeId: f.piotr.userId,
        typeId: f.type('Bug').id,
      })
      .expect(200);
    await as(f.anna)
      .post(`/issues/${issue.key}/transition`, {
        version: 2,
        toStatusId: f.status('In progress').id,
      })
      .expect(200);
    // Renaming arrives with milestones 6 and 7, so the test renames as the migration role.
    await rows(sql`update "user" set name = 'Piotr N.' where id = ${f.piotr.userId}`);
    await rows(sql`update status set name = 'Doing' where id = ${f.status('In progress').id}`);
    await rows(sql`update issue_type set name = 'Defect' where id = ${f.type('Bug').id}`);
    const [moved, edited] = (await history(issue.key)).items;
    expect(moved?.changes[0]).toMatchObject({
      newId: f.status('In progress').id,
      newDisplay: 'In progress',
    });
    expect(edited?.changes).toEqual([
      {
        kind: 'field_changed',
        field: 'type',
        oldId: f.type('Task').id,
        newId: f.type('Bug').id,
        oldDisplay: 'Task',
        newDisplay: 'Bug',
      },
      {
        kind: 'field_changed',
        field: 'assignee',
        oldId: null,
        newId: f.piotr.userId,
        oldDisplay: null,
        newDisplay: 'Piotr N.',
      },
    ]);
    expect(JSON.stringify(await eventRows())).not.toMatch(/Anna|Piotr|example\.com/);
  });
  it('answers a Member exactly as it answers for a project that does not exist', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`); // nothing in the product does this before milestone 6
    const before = await written();
    const same = async (
      method: 'get' | 'post' | 'patch',
      hidden: string,
      missing: string,
      body?: object,
    ) => {
      const call = (path: string) =>
        method === 'get' ? as(f.piotr).get(path) : as(f.piotr)[method](path, body);
      const [shown, absent] = [await call(hidden), await call(missing)];
      expect([shown.status, shown.body], hidden).toEqual([absent.status, absent.body]);
      return shown.body;
    };
    expect(await same('get', '/projects/FLT/issues', '/projects/NOPE/issues')).toEqual(
      projectMissing,
    );
    expect(
      await same('post', '/projects/FLT/issues', '/projects/NOPE/issues', { title: 'Sneak in' }),
    ).toEqual(projectMissing);
    for (const [method, path, body] of [
      ['get', '', undefined],
      ['get', '/history', undefined],
      ['patch', '', { version: 1, title: 'Sneak' }],
      ['post', '/transition', { version: 1, toStatusId: f.status('In QA').id }],
    ] as const) {
      expect(await same(method, `/issues/FLT-1${path}`, `/issues/FLT-999999${path}`, body)).toEqual(
        issueMissing,
      );
    }
    expect(await written()).toEqual(before);
    await as(f.anna).get('/issues/FLT-1').expect(200); // an Owner still sees it
  });
  it('checks the ability on the row, not only what the caller can see', async () => {
    // FLT is still private. Visible through an Owner's binding, refused by a Member's ability: two halves that never meet in a real request, so the service is called directly.
    const service = f.app.get(IssueService);
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const caller: Caller = {
      userId: f.piotr.userId,
      credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: await uuidv7(),
      clientName: null,
    };
    const access: Access = {
      caller,
      ability: defineAbilityFor(caller, [
        { scopeType: 'organisation', scopeId: org, role: 'Member' },
      ]),
      bindings: [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }],
    };
    const { version } = await one(
      sql<{ version: number }>`select version from issue where number = 1`,
    );
    const before = await written();
    expect(await answer(() => service.get(access, 'FLT-1'))).toEqual(issueMissing);
    expect(await answer(() => service.history(access, 'FLT-1', undefined))).toEqual(issueMissing);
    expect(
      await answer(() => service.search(access, { projectKey: 'FLT' }, 'rank', undefined, 50)),
    ).toEqual(projectMissing);
    // Without a project nothing asks readableProject, so the row check is the one that notices: a 500, never a short page whose cursor names the refused row (decision 25).
    await expect(service.search(access, {}, 'updated', undefined, 25)).rejects.toThrow(
      /disagree on issue/,
    );
    await expect(service.search(access, {}, 'rank', undefined, 25)).rejects.toThrow(
      /rank order is per project/,
    );
    // find_users the same way: readersOf lets Anna through on the Owner binding, an ability with no rules refuses her. A 500, never a silently shorter answer.
    const roleless: Access = { ...access, ability: defineAbilityFor(caller, []) };
    await expect(f.app.get(MembershipService).find(roleless, 'Anna', 25)).rejects.toThrow(
      /disagree on user/,
    );
    // readableProject asks the ability too (decision 4 of milestone 6): readable through the bindings, refused by the ability, so not found.
    expect(await answer(() => service.create(access, 'FLT', { title: 'Sneak in' }))).toEqual(
      projectMissing,
    );
    expect(
      await answer(() => service.update(access, 'FLT-1', { version, title: 'Sneak' })),
    ).toEqual(forbidden);
    expect(
      await answer(() =>
        service.transition(access, 'FLT-1', { version, toStatusId: f.status('In QA').id }),
      ),
    ).toEqual(forbidden);
    expect(await written()).toEqual(before);
  });
  it('refuses every command of a caller disabled after the guard let the request in', async () => {
    // An Owner's ability and bindings, so that the only reason left to refuse is the disabled row the command reads again (decision 2).
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const owner: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }];
    const caller: Caller = {
      userId: f.piotr.userId,
      credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: await uuidv7(),
      clientName: null,
    };
    const access: Access = { caller, ability: defineAbilityFor(caller, owner), bindings: owner };
    const service = f.app.get(IssueService);
    const { version } = await one(
      sql<{ version: number }>`select version from issue where number = 1`,
    );
    await rows(sql`update "user" set disabled_at = now() where id = ${f.piotr.userId}`);
    try {
      const before = await written();
      const audits = (await auditRows()).length;
      expect(
        await answer(() =>
          f.app
            .get(ProjectService)
            .create(access, { key: 'LATE', name: 'Late', template: 'simple' }),
        ),
      ).toEqual(forbidden);
      expect(await answer(() => service.create(access, 'FLT', { title: 'Too late' }))).toEqual(
        forbidden,
      );
      expect(
        await answer(() => service.update(access, 'FLT-1', { version, title: 'Too late' })),
      ).toEqual(forbidden);
      expect(
        await answer(() =>
          service.transition(access, 'FLT-1', { version, toStatusId: f.status('In QA').id }),
        ),
      ).toEqual(forbidden);
      expect(await written()).toEqual(before);
      expect(await rows(sql`select 1 from project where key = 'LATE'`)).toEqual([]);
      expect(await auditRows()).toHaveLength(audits); // no audit entry either, as decision 2 says
    } finally {
      await rows(sql`update "user" set disabled_at = null where id = ${f.piotr.userId}`);
    }
  });
  it('answers a project key that cannot exist like a missing project, before the database sees it', async () => {
    const missing = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
    const access = await ownerAccess(f.anna.userId);
    const before = await written();
    // A lone surrogate cannot come through the router (see issues-create), so the services are asked directly.
    for (const key of ['A\u0000B', '\uD800', 'FL\uDFFF', '', 'flt'])
      for (const run of [
        () => f.app.get(ProjectService).getSchema(access, key),
        () => f.app.get(IssueService).search(access, { projectKey: key }, 'rank', undefined, 50),
        () => f.app.get(IssueService).create(access, key, { title: 'x' }),
      ])
        expect(await answer(run), JSON.stringify(key)).toEqual(missing);
    expect(await written()).toEqual(before);
  });
  it('waits for a disable that is being written, then refuses every command', async () => {
    const access = await ownerAccess(f.piotr.userId);
    const service = f.app.get(IssueService);
    const version = async () =>
      (await one(sql<{ version: number }>`select version from issue where number = 1`)).version;
    const commands: (() => Promise<unknown>)[] = [
      () =>
        f.app.get(ProjectService).create(access, { key: 'RACE', name: 'Race', template: 'simple' }),
      () => service.create(access, 'FLT', { title: 'Raced' }),
      async () => service.update(access, 'FLT-1', { version: await version(), title: 'Raced' }),
      async () =>
        service.transition(access, 'FLT-1', {
          version: await version(),
          toStatusId: f.status('In QA').id,
        }),
    ];
    const db = connect(TEST_MIGRATION_URL);
    try {
      for (const command of commands) {
        const before = await written();
        // An Admin's disable holds the person's row until it commits; the command must wait for it instead of reading the row as it was.
        const disable = await db.startTransaction().execute();
        let settled = false;
        let answered: Promise<unknown> = Promise.resolve();
        try {
          await sql`update "user" set disabled_at = now() where id = ${f.piotr.userId}`.execute(
            disable,
          );
          answered = answer(command).finally(() => (settled = true));
          for (let tries = 0; tries < 500 && !settled; tries++) {
            if ((await rows(sql`select 1 from pg_locks where not granted`)).length > 0) break;
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
        } finally {
          const waited = !settled;
          await disable.commit().execute();
          expect(waited).toBe(true); // the command was still waiting when the disable committed
        }
        expect(await answered).toEqual(forbidden);
        expect(await written()).toEqual(before);
        await rows(sql`update "user" set disabled_at = null where id = ${f.piotr.userId}`);
      }
      expect(await rows(sql`select 1 from project where key = 'RACE'`)).toEqual([]);
    } finally {
      await rows(sql`update "user" set disabled_at = null where id = ${f.piotr.userId}`);
      await db.destroy();
    }
  });
});

// Epics plan task 1.7: a parent change answers the epics' ids and, while each is still a live epic, its current key, title and colour; a colour change its names. The rows are written by the writers, /order and PATCH.
describe('the history of a parent and a colour', () => {
  let f: Fleet;
  const history = async (key: string) =>
    historyPageSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${key}/history`).expect(200)).body,
    );
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('answers the ids and the keys of a parent change, and each epic as it is now while it is a live one', async () => {
    const epic = (title: string) => createIssue(f, { title, typeId: f.type('Epic').id });
    const driver = await epic('Driver app works offline');
    const depot = await epic('Depot handover');
    const stop = await createIssue(f, { title: 'Offline queue for stops' });
    // Through /order, as every parent change is written.
    for (const parent of [driver.key, depot.key, null])
      await place(f, { keys: [stop.key], parent });
    // Renamed since: the history names it as it is now.
    await client(f.app, f.anna)
      .patch(`/issues/${driver.key}`, {
        version: 1,
        title: 'Driver app works offline in tunnels and car parks',
      })
      .expect(200);
    const driverNow = {
      key: driver.key,
      title: 'Driver app works offline in tunnels and car parks',
      color: 'indigo',
    };
    const depotNow = { key: depot.key, title: 'Depot handover', color: 'violet' };
    const changes = (await history(stop.key)).items.map((entry) => entry.changes[0]);
    expect(changes.slice(0, 3)).toEqual([
      {
        kind: 'field_changed',
        field: 'parent',
        oldId: depot.id,
        newId: null,
        oldDisplay: depot.key,
        newDisplay: null,
        oldEpic: depotNow,
        newEpic: null,
      },
      {
        kind: 'field_changed',
        field: 'parent',
        oldId: driver.id,
        newId: depot.id,
        oldDisplay: driver.key,
        newDisplay: depot.key,
        oldEpic: driverNow,
        newEpic: depotNow,
      },
      {
        kind: 'field_changed',
        field: 'parent',
        oldId: null,
        newId: driver.id,
        oldDisplay: null,
        newDisplay: driver.key,
        oldEpic: null,
        newEpic: driverNow,
      },
    ]);

    // A deleted epic, or one no longer of epic level, is named by its key alone.
    await client(f.app, f.anna).delete(`/issues/${depot.key}`).expect(204);
    await rows(
      sql`update issue set type_id = ${f.type('Task').id}::uuid where id = ${driver.id}::uuid`,
    );
    const after = (await history(stop.key)).items.map((entry) => entry.changes[0]);
    expect(after[0]).not.toHaveProperty('oldEpic');
    expect(after[0]).toMatchObject({ oldId: depot.id, oldDisplay: depot.key, newEpic: null });
    expect(after[1]).not.toHaveProperty('oldEpic');
    expect(after[1]).not.toHaveProperty('newEpic');
    expect(after[1]).toMatchObject({ oldDisplay: driver.key, newDisplay: depot.key });
  });

  it("answers a colour change with the colours' names and no ids", async () => {
    const made = await createIssue(f, { title: 'Billing export', typeId: f.type('Epic').id });
    expect(made.epicColor).toBe('indigo');
    await client(f.app, f.anna)
      .patch(`/issues/${made.key}`, { version: made.version, epicColor: 'plum' })
      .expect(200);
    const [change] = (await history(made.key)).items[0]?.changes ?? [];
    expect(change).toEqual({
      kind: 'field_changed',
      field: 'color',
      oldId: null,
      newId: null,
      oldDisplay: 'indigo',
      newDisplay: 'plum',
    });
  });
});
