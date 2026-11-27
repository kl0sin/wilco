import { boardMovedSchema, type Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one, rows } from './support/db.js';
import {
  board,
  createIssue,
  day,
  type Fleet,
  moveCard,
  pastSprint,
  startFleet,
} from './support/fleet.js';
import { client } from './support/http.js';

const NOT_FOUND = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };

describe('moving cards on the board', () => {
  let f: Fleet;
  let issues: Issue[];
  const id = (name: string) => f.status(name).id;
  const order = async (status: string) =>
    (
      await rows(
        sql<{
          key: string;
        }>`select 'FLT-' || number as key from issue where project_id = ${f.fleet.id}::uuid and status_id = ${id(status)}::uuid and deleted_at is null order by rank`,
      )
    ).map((row) => row.key);
  const stored = (number: number) =>
    one(
      sql<{
        version: number;
        status_id: string;
        resolution: string | null;
        resolved_at: Date | null;
        rank: string;
        updated_at: Date;
      }>`select version, status_id, resolution, resolved_at, rank, updated_at from issue where project_id = ${f.fleet.id}::uuid and number = ${number}`,
    );
  const allRanks = () =>
    rows(sql<{ id: string; rank: string }>`select id, rank from issue order by id`);
  const unknownField = (field: string) => ({
    statusCode: 422,
    code: 'validation_failed',
    message: 'Some fields are not valid.',
    fields: { [field]: 'unknown' },
  });

  beforeAll(async () => {
    f = await startFleet();
    issues = [];
    for (const title of [
      'Sync stalls when the device clock changes',
      'Crew switcher in the header',
      'Read-only tokens for assistants',
      'Photo upload from the job sheet',
    ])
      issues.push(await createIssue(f, { title }));
    // FLT-3 and FLT-4 wait in Code review.
    for (const key of ['FLT-3', 'FLT-4'])
      await client(f.app, f.anna)
        .post(`/issues/${key}/transition`, { version: 1, toStatusId: id('Code review') })
        .expect(200);
  });
  afterAll(() => f?.app.close());

  it('moves a card along the workflow and writes the transition and its place in one request', async () => {
    const { body } = await moveCard(f, {
      key: 'FLT-1',
      fromStatusId: id('To do'),
      toStatusId: id('Code review'),
      after: 'FLT-3',
      note: 'Ready to look at',
    }).expect(200);
    expect(boardMovedSchema.parse(body)).toMatchObject({
      key: 'FLT-1',
      status: { name: 'Code review' },
      resolution: null,
      lastChange: { kind: 'transitioned', newDisplay: 'Code review', actor: { id: f.anna.userId } },
    });
    expect(await order('Code review')).toEqual(['FLT-3', 'FLT-1', 'FLT-4']);
    expect((await stored(1)).version).toBe(2);
    const written = (await eventRows(issues[0]!.id)).slice(-2);
    expect(written.map((row) => [row.kind, row.field_key, row.new_display])).toEqual([
      ['transitioned', 'status', 'Code review'],
      ['field_changed', 'rank', 'after FLT-3'],
    ]);
    expect(written[0]?.meta).toEqual({ note: 'Ready to look at' });
    expect(new Set(written.map((row) => row.request_id)).size).toBe(1);
  });

  it('reorders within a column without a new version', async () => {
    const before = await stored(4);
    await moveCard(f, {
      key: 'FLT-4',
      fromStatusId: id('Code review'),
      toStatusId: id('Code review'),
      before: 'FLT-3',
    }).expect(200);
    expect(await order('Code review')).toEqual(['FLT-4', 'FLT-3', 'FLT-1']);
    const after = await stored(4);
    expect([after.version, after.updated_at]).toEqual([before.version, before.updated_at]);
    expect((await eventRows(issues[3]!.id)).at(-1)).toMatchObject({
      kind: 'field_changed',
      field_key: 'rank',
      new_display: 'before FLT-3',
    });
  });

  it('refuses a move from a status the card no longer has, and writes nothing', async () => {
    const seen = (await eventRows()).length;
    const { body } = await moveCard(f, {
      key: 'FLT-4',
      fromStatusId: id('To do'),
      toStatusId: id('In progress'),
    }).expect(409);
    expect(body).toEqual({
      statusCode: 409,
      code: 'status_changed',
      message: 'Somebody moved this issue meanwhile.',
    });
    expect((await eventRows()).length).toBe(seen);
  });

  it('writes nothing for a drop where the card already is', async () => {
    const seen = (await eventRows()).length;
    const ranks = await allRanks();
    await moveCard(f, {
      key: 'FLT-4',
      fromStatusId: id('Code review'),
      toStatusId: id('Code review'),
      before: 'FLT-3',
    }).expect(200);
    expect((await eventRows()).length).toBe(seen);
    expect(await allRanks()).toEqual(ranks);
  });

  it('moves a card whose title changed meanwhile', async () => {
    await client(f.app, f.piotr)
      .patch('/issues/FLT-2', { version: 1, title: 'Crew switcher in the top bar' })
      .expect(200);
    expect((await stored(2)).version).toBe(2);
    await moveCard(f, {
      key: 'FLT-2',
      fromStatusId: id('To do'),
      toStatusId: id('In progress'),
    }).expect(200);
    expect((await stored(2)).version).toBe(3);
  });

  it('answers a repeated move with the card and writes nothing', async () => {
    const move = { key: 'FLT-2', fromStatusId: id('In progress'), toStatusId: id('Code review') };
    const first = boardMovedSchema.parse((await moveCard(f, move).expect(200)).body);
    const seen = (await eventRows()).length;
    const { version } = await stored(2);
    const again = boardMovedSchema.parse((await moveCard(f, move).expect(200)).body);
    expect(again.status).toEqual(first.status);
    expect((await eventRows()).length).toBe(seen);
    expect((await stored(2)).version).toBe(version);
    // FLT-2 sorts first in Code review; the repeat with a place still places it.
    expect(await order('Code review')).toEqual(['FLT-2', 'FLT-4', 'FLT-3', 'FLT-1']);
    await moveCard(f, { ...move, after: 'FLT-1' }).expect(200);
    const written = (await eventRows()).slice(seen);
    expect(written.map((row) => [row.kind, row.field_key, row.new_display])).toEqual([
      ['field_changed', 'rank', 'after FLT-1'],
    ]);
    expect(await order('Code review')).toEqual(['FLT-4', 'FLT-3', 'FLT-1', 'FLT-2']);
    expect((await stored(2)).version).toBe(version);
  });

  it('refuses a second close with another resolution', async () => {
    const close = (resolution: string) => ({
      key: 'FLT-3',
      fromStatusId: id('Code review'),
      toStatusId: id('Closed'),
      resolution,
    });
    await moveCard(f, close("Won't do")).expect(200);
    const seen = (await eventRows()).length;
    const changed = {
      statusCode: 409,
      code: 'status_changed',
      message: 'Somebody moved this issue meanwhile.',
    };
    expect((await moveCard(f, close('Duplicate'), f.piotr).expect(409)).body).toEqual(changed);
    expect((await stored(3)).resolution).toBe("Won't do");
    // The newest transition is Anna's, not his.
    expect((await moveCard(f, close("Won't do"), f.piotr).expect(409)).body).toEqual(changed);
    // Anna's own repeat with another resolution is not a repeat either.
    await moveCard(f, close('Duplicate')).expect(409);
    await moveCard(f, close("Won't do")).expect(200);
    expect((await eventRows()).length).toBe(seen);
    expect((await stored(3)).resolution).toBe("Won't do");
  });

  it('refuses a move the workflow does not allow, and one into a status of another project', async () => {
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'HRB',
        name: 'Harbour',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    for (const title of ['Berth plan', 'Tide table']) {
      await client(f.app, f.anna).post('/projects/HRB/issues', { title }).expect(201);
    }
    const narrow = sql`update workflow_transition set from_status_id = ${id('Ready for QA')}::uuid where project_id = ${f.fleet.id}::uuid and to_status_id = ${id('In QA')}::uuid and from_status_id is null`;
    const widen = sql`update workflow_transition set from_status_id = null where project_id = ${f.fleet.id}::uuid and to_status_id = ${id('In QA')}::uuid`;
    const seen = (await eventRows()).length;
    await rows(narrow);
    try {
      const { body } = await moveCard(f, {
        key: 'FLT-1',
        fromStatusId: id('Code review'),
        toStatusId: id('In QA'),
      }).expect(422);
      expect(body).toMatchObject({ code: 'transition_not_allowed' });
    } finally {
      await rows(widen);
    }
    const harbourInQa = (
      await one(
        sql<{
          id: string;
        }>`select s.id from status s join project p on p.id = s.project_id where p.key = 'HRB' and s.name = 'In QA'`,
      )
    ).id;
    const { body } = await moveCard(f, {
      key: 'FLT-1',
      fromStatusId: id('Code review'),
      toStatusId: harbourInQa,
    }).expect(422);
    expect(body).toMatchObject({ code: 'transition_not_allowed' });
    expect((await eventRows()).length).toBe(seen);
    expect((await stored(1)).status_id).toBe(id('Code review'));
  });

  it('asks for a resolution where the target has a list, and clears it on leaving done', async () => {
    const toClosed = { key: 'FLT-1', fromStatusId: id('Code review'), toStatusId: id('Closed') };
    expect((await moveCard(f, toClosed).expect(422)).body).toMatchObject({
      code: 'resolution_required',
    });
    expect(
      (await moveCard(f, { ...toClosed, resolution: 'Fixed' }).expect(422)).body,
    ).toMatchObject({ code: 'resolution_invalid' });
    await moveCard(f, { ...toClosed, resolution: 'No repro' }).expect(200);
    const panel = (await board(f, '?scope=open')).done.find((card) => card.key === 'FLT-1');
    expect(panel).toMatchObject({ status: { name: 'Closed' }, resolution: 'No repro' });
    const seen = (await eventRows()).length;
    const { body } = await moveCard(f, {
      key: 'FLT-1',
      fromStatusId: id('Closed'),
      toStatusId: id('Reopened'),
    }).expect(200);
    expect(boardMovedSchema.parse(body)).toMatchObject({
      status: { name: 'Reopened' },
      resolution: null,
    });
    expect(await stored(1)).toMatchObject({ resolution: null, resolved_at: null });
    const written = (await eventRows()).slice(seen);
    expect(written.map((row) => [row.kind, row.field_key, row.old_value, row.new_value])).toEqual([
      ['transitioned', 'status', id('Closed'), id('Reopened')],
      ['field_changed', 'resolution', 'No repro', null],
    ]);
  });

  it('refuses an anchor that is not in the target column, deleted, of another project, or unknown', async () => {
    // FLT-5 in Code review, then deleted as the migration role.
    await createIssue(f, { title: 'Offline map tiles' });
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', { version: 1, toStatusId: id('Code review') })
      .expect(200);
    await rows(
      sql`update issue set deleted_at = now() where project_id = ${f.fleet.id}::uuid and number = 5`,
    );
    const seen = (await eventRows()).length;
    const ranks = await allRanks();
    const reopened = { key: 'FLT-1', fromStatusId: id('Reopened'), toStatusId: id('In progress') };
    // FLT-2 is in Code review, not In progress.
    expect((await moveCard(f, { ...reopened, after: 'FLT-2' }).expect(422)).body).toEqual(
      unknownField('after'),
    );
    const reorder = {
      key: 'FLT-4',
      fromStatusId: id('Code review'),
      toStatusId: id('Code review'),
    };
    expect((await moveCard(f, { ...reorder, after: 'FLT-5' }).expect(422)).body).toEqual(
      unknownField('after'),
    );
    for (const before of ['HRB-1', 'FLT-99'])
      expect((await moveCard(f, { ...reorder, before }).expect(422)).body).toEqual(
        unknownField('before'),
      );
    expect((await eventRows()).length).toBe(seen);
    expect(await allRanks()).toEqual(ranks);
    expect((await stored(1)).status_id).toBe(id('Reopened'));
  });

  it('moves into an empty column without a place and keeps the rank', async () => {
    expect(await order('Ready for QA')).toEqual([]);
    const { rank } = await stored(1);
    const seen = (await eventRows()).length;
    await moveCard(f, {
      key: 'FLT-1',
      fromStatusId: id('Reopened'),
      toStatusId: id('Ready for QA'),
    }).expect(200);
    expect(await stored(1)).toMatchObject({ rank, status_id: id('Ready for QA') });
    expect((await eventRows()).slice(seen).map((row) => row.field_key)).toEqual(['status']);
  });

  it('refuses a Viewer 403 and records it once', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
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
    const todo = await status('To do');
    const seen = (await eventRows()).length;
    const audits = (await auditRows()).length;
    const move = (body: object) => client(f.app, f.piotr).post('/projects/HRB/board/move', body);
    expect(
      (await move({ key: 'HRB-1', fromStatusId: todo, toStatusId: await status('In progress') }))
        .status,
    ).toBe(403);
    expect(
      (await move({ key: 'HRB-1', fromStatusId: todo, toStatusId: todo, before: 'HRB-2' })).body,
    ).toMatchObject({ statusCode: 403, code: 'forbidden' });
    const recorded = (await auditRows()).slice(audits);
    expect(recorded.map((row) => [row.action, row.outcome, row.details])).toEqual([
      ['issue_transitioned', 'denied', { key: 'HRB-1' }],
      ['issue_updated', 'denied', { key: 'HRB-1' }],
    ]);
    expect((await eventRows()).length).toBe(seen);
  });

  it('refuses a card of another project or a hidden one as not found', async () => {
    const { body } = await moveCard(f, {
      key: 'HRB-1',
      fromStatusId: id('To do'),
      toStatusId: id('In progress'),
    }).expect(404);
    expect(body).toEqual({ statusCode: 404, code: 'issue_not_found', message: 'Issue not found' });
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'SEC',
        name: 'Secure',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await client(f.app, f.anna).post('/projects/SEC/issues', { title: 'Key rotation' }).expect(201);
    const audits = (await auditRows()).length;
    const answers = [];
    for (const key of ['SEC', 'NOPE'])
      answers.push(
        (
          await client(f.app, f.piotr)
            .post(`/projects/${key}/board/move`, {
              key: `${key}-1`,
              fromStatusId: id('To do'),
              toStatusId: id('In progress'),
            })
            .expect(404)
        ).body,
      );
    expect(answers).toEqual([NOT_FOUND, NOT_FOUND]);
    expect((await auditRows()).length).toBe(audits);
  });

  it('refuses a stale drop that reaches the status the card has by another path', async () => {
    const issue = await createIssue(f, { title: 'Offline map tiles' });
    for (const [from, to] of [
      ['To do', 'In progress'],
      ['In progress', 'Code review'],
    ] as const)
      await moveCard(f, { key: issue.key, fromStatusId: id(from), toStatusId: id(to) }).expect(200);
    const seen = (await eventRows()).length;
    // A tab still showing To do drops the card on Code review: the newest transition came from In progress, so this is no repeat.
    const { body } = await moveCard(f, {
      key: issue.key,
      fromStatusId: id('To do'),
      toStatusId: id('Code review'),
    }).expect(409);
    expect(body).toEqual({
      statusCode: 409,
      code: 'status_changed',
      message: 'Somebody moved this issue meanwhile.',
    });
    expect((await eventRows()).length).toBe(seen);
  });

  it('refuses every move in an archived project, still shows its board, and settles nothing in it', async () => {
    const as = client(f.app, f.anna);
    const arc = (
      await as.post('/projects', { key: 'ARC', name: 'Archive', template: 'simple' }).expect(201)
    ).body.id as string;
    for (const title of ['Old berth', 'Old tide'])
      await as.post('/projects/ARC/issues', { title }).expect(201);
    const arcStatus = async (name: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`select id from status where project_id = ${arc}::uuid and name = ${name}`,
        )
      ).id;
    const [todo, doing] = [await arcStatus('To do'), await arcStatus('In progress')];
    const due = await pastSprint(f, {
      number: 1,
      start: await day(-14),
      end: await day(-1),
      project: arc,
    });
    await rows(sql`update issue set sprint_id = ${due.id}::uuid where project_id = ${arc}::uuid`);
    await rows(sql`update project set archived_at = now() where id = ${arc}::uuid`);
    const [events, audits] = [(await eventRows()).length, (await auditRows()).length];
    for (const body of [
      { key: 'ARC-1', fromStatusId: todo, toStatusId: doing },
      { key: 'ARC-1', fromStatusId: todo, toStatusId: todo, after: 'ARC-2' },
      { key: 'ARC-1', fromStatusId: todo, toStatusId: doing, before: 'ARC-2' },
    ]) {
      const { status, body: answer } = await as.post('/projects/ARC/board/move', body);
      expect([body, status, answer]).toEqual([
        body,
        409,
        { statusCode: 409, code: 'project_archived', message: 'This project is archived.' },
      ]);
    }
    // The board still reads, and settles nothing: the due sprint stays open.
    const { readAt } = (await as.get('/projects/ARC/board?scope=open').expect(200)).body as {
      readAt: string;
    };
    // The visit is the reader's own marker, not a change to the project (no history, no audit), so an archived board still takes it.
    await as.post('/projects/ARC/board/visit', { readAt }).expect(204);
    expect(
      await one(
        sql<{
          n: number;
        }>`select count(*)::int as n from board_visit where project_id = ${arc}::uuid and user_id = ${f.anna.userId}::uuid`,
      ),
    ).toEqual({ n: 1 });
    expect(
      await one(
        sql<{
          ended: boolean;
        }>`select ended_at is not null as ended from sprint where id = ${due.id}::uuid`,
      ),
    ).toEqual({ ended: false });
    expect([(await eventRows()).length, (await auditRows()).length]).toEqual([events, audits]);

    // A Viewer is refused on the ability first, and that refusal is recorded (M7 decision 17). Private, so the binding is all Piotr holds there.
    await rows(sql`update project set visibility = 'private' where id = ${arc}::uuid`);
    await rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${f.piotr.userId}::uuid, 'project', ${arc}::uuid, 'Viewer' from organisation o`,
    );
    const { status, body } = await client(f.app, f.piotr).post('/projects/ARC/board/move', {
      key: 'ARC-1',
      fromStatusId: todo,
      toStatusId: doing,
    });
    expect([status, body.code]).toEqual([403, 'forbidden']);
    expect((await auditRows('issue_transitioned')).at(-1)).toMatchObject({
      actor_id: f.piotr.userId,
      outcome: 'denied',
    });
  });

  it('moves and reorders cards while the project is being imported (M4 decision 7)', async () => {
    const issue = await createIssue(f, { title: 'Tide table import' });
    const other = await createIssue(f, { title: 'Berth list import' });
    await rows(sql`update project set importing_since = now() where id = ${f.fleet.id}::uuid`);
    try {
      await moveCard(f, {
        key: issue.key,
        fromStatusId: id('To do'),
        toStatusId: id('In progress'),
      }).expect(200);
      await moveCard(f, {
        key: other.key,
        fromStatusId: id('To do'),
        toStatusId: id('In progress'),
        before: issue.key,
      }).expect(200);
      const inProgress = await order('In progress');
      expect(inProgress.slice(inProgress.indexOf(other.key))).toEqual([other.key, issue.key]);
      // A create still waits for the import (M4): only existing issues move.
      await client(f.app, f.anna).post('/projects/FLT/issues', { title: 'Not now' }).expect(409, {
        statusCode: 409,
        code: 'project_importing',
        message: 'This project is being imported and takes no new issues until the import ends.',
      });
    } finally {
      await rows(sql`update project set importing_since = null where id = ${f.fleet.id}::uuid`);
    }
  });
});

describe('a board move after a sprint ended', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('settles a sprint that ended before it moves a card', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    const sprint = await pastSprint(f, { number: 1, start: await day(-10), end: await day(-1) });
    await rows(sql`update issue set sprint_id = ${sprint.id}::uuid where id = ${issue.id}::uuid`);
    const audits = (await auditRows('sprint_ended')).length;
    await moveCard(f, {
      key: 'FLT-1',
      fromStatusId: f.status('To do').id,
      toStatusId: f.status('Done').id,
    }).expect(200);
    const ended = await one(
      sql<{ ended_at: Date | null }>`select ended_at from sprint where id = ${sprint.id}::uuid`,
    );
    expect(ended.ended_at).not.toBeNull();
    const recorded = (await auditRows('sprint_ended')).slice(audits);
    expect(recorded.map((row) => [row.actor_kind, row.outcome])).toEqual([['system', 'success']]);
    const after = await one(
      sql<{
        sprint_id: string | null;
        status_id: string;
      }>`select sprint_id, status_id from issue where id = ${issue.id}::uuid`,
    );
    expect(after).toEqual({ sprint_id: null, status_id: f.status('Done').id });
    const history = (await eventRows(issue.id)).filter((row) => row.kind !== 'created');
    expect(history.map((row) => [row.kind, row.field_key, row.actor_id])).toEqual([
      ['field_changed', 'sprint', null],
      ['transitioned', 'status', f.anna.userId],
    ]);
  });
});

describe('a board move that rebalances', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens'])
      await createIssue(f, { title });
    for (const key of ['FLT-1', 'FLT-2'])
      await client(f.app, f.anna)
        .post(`/issues/${key}/transition`, { version: 1, toStatusId: f.status('Code review').id })
        .expect(200);
  });
  afterAll(() => f?.app.close());

  it('rebalances a long key on a board move', async () => {
    // Two valid keys that share 68 characters: any key between them is longer than 64.
    await rows(
      sql`update issue set rank = case number when 1 then ${`a0${'V'.repeat(67)}`} when 2 then ${`a0${'V'.repeat(66)}W`} end where project_id = ${f.fleet.id}::uuid and number in (1, 2)`,
    );
    const seen = (await eventRows()).length;
    await moveCard(f, {
      key: 'FLT-3',
      fromStatusId: f.status('To do').id,
      toStatusId: f.status('Code review').id,
      after: 'FLT-1',
    }).expect(200);
    const after = await rows(
      sql<{
        number: number;
        rank: string;
      }>`select number, rank from issue where project_id = ${f.fleet.id}::uuid order by rank`,
    );
    expect(after.every((row) => row.rank.length <= 4)).toBe(true);
    expect(after.map((row) => row.number)).toEqual([1, 3, 2]);
    const rankRows = (await eventRows()).slice(seen).filter((row) => row.field_key === 'rank');
    expect(rankRows).toHaveLength(1);
    expect(rankRows[0]).toMatchObject({
      new_value: after.find((row) => row.number === 3)?.rank,
      new_display: 'after FLT-1',
    });
  });
});

describe("a drop's Undo, guarded by the version the drop gave", () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    await createIssue(f, { title: 'Depot gate scanner' });
  });
  afterAll(() => f?.app.close());

  it('puts the card back while nothing changed since, and refuses it after a move away and back by somebody else', async () => {
    const id = (name: string) => f.status(name).id;
    const there = { key: 'FLT-1', fromStatusId: id('To do'), toStatusId: id('Reopened') };
    const back = { key: 'FLT-1', fromStatusId: id('Reopened'), toStatusId: id('To do') };
    const drop = boardMovedSchema.parse((await moveCard(f, there).expect(200)).body);
    expect(drop.version).toBe(2);
    const undone = boardMovedSchema.parse(
      (await moveCard(f, { ...back, version: drop.version }).expect(200)).body,
    );
    expect(undone).toMatchObject({ status: { id: id('To do') }, version: 3 });

    const again = boardMovedSchema.parse((await moveCard(f, there).expect(200)).body);
    await moveCard(f, { ...back, toStatusId: id('In progress') }, f.piotr).expect(200);
    await moveCard(
      f,
      { key: 'FLT-1', fromStatusId: id('In progress'), toStatusId: id('Reopened') },
      f.piotr,
    ).expect(200);
    const seen = (await eventRows()).length;
    const { body } = await moveCard(f, { ...back, version: again.version }).expect(409);
    expect(body).toMatchObject({ code: 'status_changed' });
    expect((await eventRows()).length).toBe(seen);
  });
});
