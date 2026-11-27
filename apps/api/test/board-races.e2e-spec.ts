import { boardMovedSchema } from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import {
  auditRows,
  connect,
  eventRows,
  one,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import { createIssue, day, type Fleet, moveCard, pastSprint, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Holds a row lock in a transaction of the test's own until `release` is called, then runs `then` in it before the commit (part A's helper).
function hold(statement: RawBuilder<unknown>, then?: RawBuilder<unknown>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const ready = new Promise<void>((resolve) => (locked = resolve));
  const db = connect(TEST_MIGRATION_URL);
  const done = db
    .transaction()
    .execute(async (trx) => {
      await statement.execute(trx);
      locked();
      await gate;
      if (then) await then.execute(trx);
    })
    .finally(() => db.destroy());
  return { ready, release, done };
}

const projectRow = (key: string) => sql`select 1 from project where key = ${key} for no key update`;

describe('board moves under concurrent writes', () => {
  let f: Fleet;
  const id = (name: string) => f.status(name).id;
  const issueRow = (number: number) =>
    one(
      sql<{
        id: string;
        version: number;
        status_id: string;
        assignee_id: string | null;
        sprint_id: string | null;
      }>`select id, version, status_id, assignee_id, sprint_id from issue where project_id = ${f.fleet.id}::uuid and number = ${number}`,
    );
  const order = async () =>
    (
      await rows(
        sql<{
          number: number;
        }>`select number from issue where project_id = ${f.fleet.id}::uuid order by rank`,
      )
    ).map((row) => row.number);

  beforeAll(async () => {
    f = await startFleet();
    for (const title of [
      'Sync stalls',
      'Crew switcher',
      'Read-only tokens',
      'Photo upload',
      'Offline map tiles',
      'Dark map style',
    ])
      await createIssue(f, { title });
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', { version: 1, toStatusId: id('Code review') })
      .expect(200);
  });
  afterAll(() => f?.app.close());

  it('lets one of two moves of one card from one status through', async () => {
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const todo = id('To do');
    const first = moveCard(f, {
      key: 'FLT-1',
      fromStatusId: todo,
      toStatusId: id('In progress'),
    }).then((r) => r);
    const second = moveCard(
      f,
      { key: 'FLT-1', fromStatusId: todo, toStatusId: id('Code review') },
      f.piotr,
    ).then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const answers = await Promise.all([first, second]);
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const won = answers.find((r) => r.status === 200);
    const stored = await issueRow(1);
    expect(stored.version).toBe(2);
    expect(stored.status_id).toBe(boardMovedSchema.parse(won?.body).status.id);
    expect((await eventRows(stored.id)).filter((row) => row.kind === 'transitioned')).toHaveLength(
      1,
    );
  });

  it('runs a board move and an edit of the same issue without a deadlock', async () => {
    const issue = await issueRow(2);
    const lock = hold(sql`select 1 from issue where id = ${issue.id}::uuid for no key update`);
    await lock.ready;
    const edit = client(f.app, f.anna)
      .patch('/issues/FLT-2', { version: issue.version, title: 'Crew switcher in the top bar' })
      .then((r) => r);
    await untilWaiting(1);
    const move = moveCard(
      f,
      { key: 'FLT-2', fromStatusId: id('To do'), toStatusId: id('Code review'), after: 'FLT-5' },
      f.piotr,
    ).then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const answers = await Promise.all([edit, move]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    expect(JSON.stringify(answers.map((r) => r.body))).not.toContain('deadlock');
    const stored = await issueRow(2);
    expect([stored.version, stored.status_id]).toEqual([issue.version + 2, id('Code review')]);
    expect((await eventRows(issue.id)).at(-1)).toMatchObject({
      field_key: 'rank',
      new_display: 'after FLT-5',
      actor_id: f.piotr.userId,
    });
  });

  it('serialises a board move, a backlog move and a create into one order', async () => {
    const seen = (await eventRows()).length;
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const requests = [
      // FLT-3 sits right before FLT-4, so the board move takes FLT-6, which does not sit before FLT-3.
      moveCard(f, {
        key: 'FLT-6',
        fromStatusId: id('To do'),
        toStatusId: id('To do'),
        before: 'FLT-3',
      }),
      client(f.app, f.piotr).post('/projects/FLT/order', { keys: ['FLT-4'], after: 'FLT-1' }),
      client(f.app, f.anna).post('/projects/FLT/issues', { title: 'Tide table' }),
    ].map((request) => request.then((r) => r));
    await untilWaiting(3);
    lock.release();
    await lock.done;
    expect((await Promise.all(requests)).map((r) => r.status)).toEqual([200, 200, 201]);
    const written = (await eventRows()).slice(seen);
    const rankOf = (words: string) => written.find((row) => row.new_display === words);
    const boardMove = rankOf('before FLT-3');
    const backlogMove = rankOf('after FLT-1');
    const created = written.find((row) => row.kind === 'created');
    expect([boardMove, backlogMove, created].every((row) => row !== undefined)).toBe(true);
    const final = await order();
    expect(new Set(final).size).toBe(final.length);
    // The later of the two moves holds in the final order; the create, which goes to the end, is last whatever ran first.
    if (Number(boardMove?.id) > Number(backlogMove?.id))
      expect(final[final.indexOf(3) - 1]).toBe(6);
    else expect(final[final.indexOf(1) + 1]).toBe(4);
    expect(final.at(-1)).toBe(7);
  });

  it('serialises a board move with a sprint settle', async () => {
    const sprint = await pastSprint(f, { number: 1, start: await day(-10), end: await day(-1) });
    const issue = await issueRow(4);
    await rows(sql`update issue set sprint_id = ${sprint.id}::uuid where id = ${issue.id}::uuid`);
    const ended = (await auditRows('sprint_ended')).length;
    const lock = hold(projectRow('FLT'));
    await lock.ready;
    const move = moveCard(f, {
      key: 'FLT-4',
      fromStatusId: id('To do'),
      toStatusId: id('In progress'),
    }).then((r) => r);
    const sprints = client(f.app, f.piotr)
      .get('/projects/FLT/sprints')
      .then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    expect((await Promise.all([move, sprints])).map((r) => r.status)).toEqual([200, 200]);
    expect((await auditRows('sprint_ended')).length).toBe(ended + 1);
    expect(await issueRow(4)).toMatchObject({ sprint_id: null, status_id: id('In progress') });
  });

  it('refuses a role lowered while a move waits', async () => {
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await client(f.app, f.anna).post('/projects/HRB/issues', { title: 'Berth plan' }).expect(201);
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    const harbour = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
    const status = async (name: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`select id from status where project_id = ${harbour}::uuid and name = ${name}`,
        )
      ).id;
    const body = {
      key: 'HRB-1',
      fromStatusId: await status('To do'),
      toStatusId: await status('In progress'),
    };
    const seen = (await eventRows()).length;
    const audits = (await auditRows()).length;
    const lock = hold(projectRow('HRB'));
    await lock.ready;
    const move = client(f.app, f.piotr)
      .post('/projects/HRB/board/move', body)
      .then((r) => r);
    await untilWaiting(1);
    await rows(
      sql`update role_binding set role = 'Viewer' where principal_id = ${f.piotr.userId}::uuid and scope_id = ${harbour}::uuid`,
    );
    lock.release();
    await lock.done;
    const answer = await move;
    expect([answer.status, answer.body]).toEqual([
      403,
      { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
    ]);
    expect((await eventRows()).length).toBe(seen);
    expect((await auditRows()).length).toBe(audits);
  });

  it('refuses a move into a project made private while it waited', async () => {
    const seen = (await eventRows()).length;
    const audits = (await auditRows()).length;
    const lock = hold(
      projectRow('FLT'),
      sql`update project set visibility = 'private' where key = 'FLT'`,
    );
    await lock.ready;
    const move = moveCard(
      f,
      { key: 'FLT-6', fromStatusId: id('To do'), toStatusId: id('In progress') },
      f.piotr,
    ).then((r) => r);
    await untilWaiting(1);
    lock.release();
    await lock.done;
    try {
      const answer = await move;
      expect([answer.status, answer.body]).toEqual([
        404,
        { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
      ]);
      expect((await eventRows()).length).toBe(seen);
      expect((await auditRows()).length).toBe(audits);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });

  it('start_issue answers a project made private while it waited like a missing issue', async () => {
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      const missing = await callTool(mcp, 'start_issue', { key: 'NOPE-1' });
      const seen = (await eventRows()).length;
      const audits = (await auditRows()).length;
      const lock = hold(
        projectRow('FLT'),
        sql`update project set visibility = 'private' where key = 'FLT'`,
      );
      await lock.ready;
      const start = callTool(mcp, 'start_issue', { key: 'FLT-6' });
      await untilWaiting(1);
      lock.release();
      await lock.done;
      try {
        expect(await start).toEqual(missing);
        expect(missing.structured).toMatchObject({ error: { code: 'issue_not_found' } });
        expect((await eventRows()).length).toBe(seen);
        expect((await auditRows()).length).toBe(audits);
      } finally {
        await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
      }
    } finally {
      await mcp.close();
    }
  });

  // A settings command holds the project row FOR UPDATE (M7 decision 4); the move waits on its lock and reads the workflow as the command left it: the target's transitions gone (the plan's case), or the target retired (M7), which reachableFrom leaves out.
  it.each([
    [
      'drops its transitions',
      'Ready for QA',
      (target: string) => sql`delete from workflow_transition where to_status_id = ${target}::uuid`,
      (target: string, project: string) =>
        sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${project}::uuid, null, ${target}::uuid, 'Ready for QA')`,
    ],
    [
      'retires it',
      'In QA',
      (target: string) => sql`update status set retired_at = now() where id = ${target}::uuid`,
      (target: string) => sql`update status set retired_at = null where id = ${target}::uuid`,
    ],
  ])(
    'waits for a settings change and sees the workflow after it (the change %s)',
    async (_change, status, change, undo) => {
      const target = id(status);
      const issue = await createIssue(f, { title: `Berth plan (${status})` });
      const seen = (await eventRows()).length;
      const audits = (await auditRows()).length;
      const lock = hold(sql`select 1 from project where key = 'FLT' for update`, change(target));
      await lock.ready;
      const move = moveCard(f, {
        key: issue.key,
        fromStatusId: id('To do'),
        toStatusId: target,
      }).then((r) => r);
      await untilWaiting(1);
      lock.release();
      await lock.done;
      try {
        const answer = await move;
        expect([answer.status, answer.body]).toEqual([
          422,
          {
            statusCode: 422,
            code: 'transition_not_allowed',
            message: 'This move is not allowed by the workflow.',
          },
        ]);
        expect(await issueRow(Number(issue.key.slice(4)))).toMatchObject({
          version: 1,
          status_id: id('To do'),
        });
        expect((await eventRows()).length).toBe(seen);
        expect((await auditRows()).length).toBe(audits);
      } finally {
        await rows(undo(target, f.fleet.id));
      }
    },
  );

  it('start_issue waits for a board move of the same issue and adds one version', async () => {
    const issue = await createIssue(f, { title: 'Harbour crane schedule' });
    const number = Number(issue.key.slice(4));
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      const lock = hold(projectRow('FLT'));
      await lock.ready;
      const move = moveCard(
        f,
        { key: issue.key, fromStatusId: id('To do'), toStatusId: id('In progress') },
        f.piotr,
      ).then((r) => r);
      const start = callTool(mcp, 'start_issue', { key: issue.key });
      await untilWaiting(2);
      lock.release();
      await lock.done;
      const [moved, started] = await Promise.all([move, start]);
      expect([moved.status, started.isError]).toEqual([200, false]);
      const stored = await issueRow(number);
      expect([stored.assignee_id, stored.status_id]).toEqual([f.piotr.userId, id('In progress')]);
      const written = (await eventRows(issue.id)).filter((row) => row.kind !== 'created');
      expect(written.filter((row) => row.kind === 'transitioned')).toHaveLength(1);
      // One version per command that changed the issue.
      expect(stored.version).toBe(1 + new Set(written.map((row) => row.request_id)).size);
    } finally {
      await mcp.close();
    }
  });

  it('lets one of two starts of one issue through', async () => {
    const issue = await createIssue(f, { title: 'Quay lights' });
    const number = Number(issue.key.slice(4));
    const people = [
      { who: f.anna, name: 'Anna K.' },
      { who: f.piotr, name: 'Piotr' },
    ];
    const clients = [];
    for (const { who } of people)
      clients.push(
        await mcpClient(
          f.app,
          (await tokenFor(f.app, who, { scope: 'issues:write' })).secret,
          'modern',
        ),
      );
    try {
      const lock = hold(projectRow('FLT'));
      await lock.ready;
      const starts = clients.map((mcp) => callTool(mcp, 'start_issue', { key: issue.key }));
      await untilWaiting(2);
      lock.release();
      await lock.done;
      const results = await Promise.all(starts);
      expect(results.filter((result) => result.isError)).toHaveLength(1);
      const winner = people[results.findIndex((result) => !result.isError)];
      const loser = results.find((result) => result.isError);
      expect(loser?.text).toBe(
        `${issue.key} is assigned to ${winner?.name}${winner?.name.endsWith('.') ? '' : '.'} Ask them, or reassign it first.`,
      );
      expect((await issueRow(number)).assignee_id).toBe(winner?.who.userId);
      const written = (await eventRows(issue.id)).filter((row) => row.kind !== 'created');
      expect(written.map((row) => row.field_key)).toEqual(['assignee', 'status']);
    } finally {
      for (const mcp of clients) await mcp.close();
    }
  });

  it('start_issue waits for a transition that holds the issue and takes the issue as it is after it', async () => {
    const issue = await createIssue(f, { title: 'Pilot boarding times' });
    const number = Number(issue.key.slice(4));
    const mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      // A transition locks the issue row and no project row: the start waits on the issue and must see its new status, not lose it.
      const lock = hold(
        sql`select 1 from issue where id = ${issue.id}::uuid for no key update`,
        sql`update issue set status_id = ${id('In progress')}::uuid where id = ${issue.id}::uuid`,
      );
      await lock.ready;
      const start = callTool(mcp, 'start_issue', { key: issue.key });
      await untilWaiting(1);
      lock.release();
      await lock.done;
      const result = await start;
      expect(result.isError).toBe(false);
      const stored = await issueRow(number);
      expect([stored.assignee_id, stored.status_id, stored.version]).toEqual([
        f.piotr.userId,
        id('In progress'),
        2,
      ]);
      expect(
        (await eventRows(issue.id))
          .filter((row) => row.kind !== 'created')
          .map((row) => row.field_key),
      ).toEqual(['assignee']);
    } finally {
      await mcp.close();
    }
  });
});
