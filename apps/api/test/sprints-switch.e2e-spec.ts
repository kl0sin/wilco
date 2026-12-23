import {
  boardSchema,
  configChangePageSchema,
  issueListSchema,
  type ProjectDetail,
  projectDetailSchema,
  projectSettingsSchema,
  sprintListSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, one as oneRow, rows } from './support/db.js';
import { createIssue, day, type Fleet, place, planSprint, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// A project without sprints (sprints switch design): Software team on, Simple off, Ideas none; switched by the project's Admins in Settings › General; off hides, never deletes.
describe('the sprints switch', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const read = async (key: string, who: Person = f.anna): Promise<ProjectDetail> =>
    projectDetailSchema.parse((await as(who).get(`/projects/${key}`).expect(200)).body);
  const sprintsOf = async (key = 'FLT') =>
    sprintListSchema.parse((await as(f.anna).get(`/projects/${key}/sprints`).expect(200)).body);
  const turn = (sprints: boolean, version: number, who: Person = f.anna, key = 'FLT') =>
    as(who).patch(`/projects/${key}`, { version, sprints });

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'simple' })
      .expect(201);
    await as(f.anna)
      .post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('a Software team project starts with sprints on, a Simple one off, Ideas off', async () => {
    expect((await read('FLT')).sprints).toBe(true);
    expect((await read('DPF')).sprints).toBe(false);
    expect((await read('IDEA')).sprints).toBe(false);
    // The project list says it too.
    const list = (await as(f.anna).get('/projects').expect(200)).body as ProjectDetail[];
    expect(list.map((p) => [p.key, p.sprints])).toEqual(
      expect.arrayContaining([
        ['FLT', true],
        ['DPF', false],
        ['IDEA', false],
      ]),
    );
  });

  it('an Admin switches sprints off and on; each writes one entry', async () => {
    const version = await f.version();
    const off = projectSettingsSchema.parse((await turn(false, version).expect(200)).body);
    expect(off.project).toMatchObject({ sprints: false, configVersion: version + 1 });
    expect((await read('FLT')).sprints).toBe(false);
    // The same value again changes nothing.
    const same = projectSettingsSchema.parse((await turn(false, version + 1).expect(200)).body);
    expect(same.project.configVersion).toBe(version + 1);
    await turn(true, version + 1).expect(200);
    expect((await read('FLT')).sprints).toBe(true);
    expect((await auditRows('project_sprints_changed')).map((e) => e.details)).toEqual([
      { from: true, to: false },
      { from: false, to: true },
    ]);
    const changes = configChangePageSchema.parse(
      (await as(f.anna).get('/projects/FLT/changes').expect(200)).body,
    );
    expect(
      changes.items
        .filter((c) => c.action === 'project_sprints_changed')
        .map((c) => [c.actor?.id, c.enabled]),
    ).toEqual([
      [f.anna.userId, true],
      [f.anna.userId, false],
    ]);
  });

  it('a Member cannot switch', async () => {
    const before = (await auditRows()).length;
    const refused = await turn(false, await f.version(), f.piotr).expect(403);
    expect(refused.body.code).toBe('forbidden');
    expect((await read('FLT')).sprints).toBe(true);
    // Recorded as every refused general change is (visibility too).
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome])).toEqual([
      ['project_updated', 'denied'],
    ]);
  });

  it('an Ideas project has no sprints to switch on', async () => {
    const version = (await read('IDEA')).configVersion;
    const refused = await turn(true, version, f.anna, 'IDEA').expect(422);
    expect(refused.body).toMatchObject({ code: 'validation_failed', fields: { sprints: 'ideas' } });
    expect((await read('IDEA')).sprints).toBe(false);
  });

  it('switching off is refused while a sprint runs', async () => {
    await planSprint(f, { startDate: await day(0) });
    const version = await f.version();
    const refused = await turn(false, version).expect(409);
    expect(refused.body).toMatchObject({ code: 'sprint_running', message: 'End Sprint 1 first.' });
    expect((await read('FLT')).sprints).toBe(true);
    expect(await f.version()).toBe(version);
    await as(f.anna).post('/projects/FLT/sprints/1/end').expect(200);
  });

  it('switching off is refused on the last day of a running sprint too', async () => {
    await as(f.anna)
      .post('/projects', { key: 'GTE', name: 'Gate checks', template: 'software' })
      .expect(201);
    await as(f.anna)
      .post('/projects/GTE/sprints', { startDate: await day(0) })
      .expect(201);
    await rows(
      sql`update sprint s set start_date = ${await day(-6)}::date, end_date = ${await day(0)}::date from project p where p.id = s.project_id and p.key = 'GTE'`,
    );
    const refused = await turn(false, (await read('GTE')).configVersion, f.anna, 'GTE').expect(409);
    expect(refused.body).toMatchObject({ code: 'sprint_running', message: 'End Sprint 1 first.' });
    expect((await read('GTE')).sprints).toBe(true);
  });

  it('planned sprints come back as they were', async () => {
    await planSprint(f, { startDate: await day(3), goal: 'Night shift' });
    const one = await createIssue(f, { title: 'Scanner at gate 3' });
    const two = await createIssue(f, { title: 'Dock door sensor' });
    await place(f, { keys: [one.key, two.key], sprint: 2 });
    const before = await sprintsOf();
    expect(before.sprints.map((s) => [s.number, s.state, s.goal])).toEqual([
      [2, 'planned', 'Night shift'],
    ]);
    const inSprint = async () =>
      (
        (await as(f.anna).get('/projects/FLT/issues?sprint=2').expect(200)).body as {
          items: { key: string }[];
        }
      ).items.map((i) => i.key);
    expect(await inSprint()).toEqual([one.key, two.key]);

    const version = await f.version();
    await turn(false, version).expect(200);
    await turn(true, version + 1).expect(200);

    expect(await sprintsOf()).toEqual(before);
    expect(await inSprint()).toEqual([one.key, two.key]);
  });

  const OFF = 'Depot floor does not use sprints. A project Admin turns them on in Settings.';
  const make = async (key: string, title: string): Promise<string> =>
    (
      (await as(f.anna).post(`/projects/${key}/issues`, { title }).expect(201)).body as {
        key: string;
      }
    ).key;

  it('an off project refuses sprint writes, and still reorders', async () => {
    await make('DPF', 'Pallet labels fade');
    const second = await make('DPF', 'Forklift 2 battery');
    const refusals = [
      as(f.anna).post('/projects/DPF/sprints', { startDate: await day(0) }),
      as(f.anna).patch('/projects/DPF/sprints/1', { version: 1, name: 'Night shift' }),
      as(f.anna).post('/projects/DPF/sprints/1/end'),
      as(f.anna).post('/projects/DPF/order', { keys: ['DPF-1'], sprint: 1 }),
    ];
    for (const refused of refusals)
      expect((await refused.expect(409)).body).toMatchObject({ code: 'sprints_off', message: OFF });
    expect(
      await oneRow(
        sql<{
          n: number;
        }>`select count(*)::int as n from sprint s join project p on p.id = s.project_id where p.key = 'DPF'`,
      ),
    ).toEqual({ n: 0 });
    // Reordering is no sprint write: the backlog (null) is the project's one list.
    const placed = await as(f.anna)
      .post('/projects/DPF/order', { keys: [second], sprint: null, at: 'top' })
      .expect(200);
    expect(placed.body.issues).toEqual([{ key: second, sprint: null, parent: null }]);
    // The sprints read hides them.
    expect((await sprintsOf('DPF')).sprints).toEqual([]);
  });

  it('switching off ends a sprint whose last day passed, as the first read would', async () => {
    await as(f.anna)
      .post('/projects', { key: 'DSN', name: 'Dispatch nights', template: 'software' })
      .expect(201);
    const nights = await read('DSN');
    const open = await make('DSN', 'Night route check');
    const finished = await make('DSN', 'Van 4 tyres');
    await as(f.anna)
      .post('/projects/DSN/sprints', { startDate: await day(0) })
      .expect(201);
    await as(f.anna)
      .post('/projects/DSN/order', { keys: [open, finished], sprint: 1 })
      .expect(200);
    const done = nights.statuses.find((status) => status.category === 'done');
    await as(f.anna)
      .post(`/issues/${finished}/transition`, { version: 1, toStatusId: done?.id })
      .expect(200);
    // The version first, then the dates: no sprint read may come between them, or it would end the sprint itself.
    const version = (await read('DSN')).configVersion;
    await rows(
      sql`update sprint set start_date = ${await day(-7)}::date, end_date = ${await day(-1)}::date where project_id = ${nights.id}::uuid`,
    );
    const auditsBefore = (await auditRows('sprint_ended')).length;
    await turn(false, version, f.anna, 'DSN').expect(200);
    expect(
      await oneRow(
        sql<{
          ended: boolean;
        }>`select ended_at is not null as ended from sprint where project_id = ${nights.id}::uuid and number = 1`,
      ),
    ).toEqual({ ended: true });
    // Its unfinished issue went to the backlog, written by the system; the done one stays in the sprint it was done in.
    expect(
      await rows(
        sql<{
          title: string;
          number: number | null;
        }>`select i.title, s.number from issue i left join sprint s on s.id = i.sprint_id where i.project_id = ${nights.id}::uuid order by i.number`,
      ),
    ).toEqual([
      { title: 'Night route check', number: null },
      { title: 'Van 4 tyres', number: 1 },
    ]);
    expect(
      await rows(
        sql<{
          title: string;
          actor: string;
          meta: unknown;
        }>`select i.title, e.actor_kind as actor, e.meta from issue_event e join issue i on i.id = e.issue_id where e.project_id = ${nights.id}::uuid and e.field_key = 'sprint' and e.meta ? 'sprintEnded'`,
      ),
    ).toEqual([{ title: 'Night route check', actor: 'system', meta: { sprintEnded: 1 } }]);
    const ended = (await auditRows('sprint_ended')).slice(auditsBefore);
    expect(ended.map((entry) => [entry.actor_kind, entry.details])).toEqual([
      ['system', { projectId: nights.id, number: 1, early: false, moved: 1, shifted: 0 }],
    ]);
    // On again, nothing more is ended or moved.
    await turn(true, version + 1, f.anna, 'DSN').expect(200);
    expect((await sprintsOf('DSN')).sprints).toEqual([]);
  });

  it("switching off carries an overdue sprint's open issues into the next planned sprint, as a read would", async () => {
    await as(f.anna)
      .post('/projects', { key: 'DSQ', name: 'Dispatch queue', template: 'software' })
      .expect(201);
    const queue = await read('DSQ');
    const open = await make('DSQ', 'Night route check');
    await as(f.anna)
      .post('/projects/DSQ/sprints', { startDate: await day(0) })
      .expect(201);
    await as(f.anna).post('/projects/DSQ/sprints', {}).expect(201);
    await as(f.anna)
      .post('/projects/DSQ/order', { keys: [open], sprint: 1 })
      .expect(200);
    // The version first, then the dates: Sprint 1 overdue, Sprint 2 planned to begin in two days.
    const version = (await read('DSQ')).configVersion;
    await rows(
      sql`update sprint set start_date = ${await day(-7)}::date, end_date = ${await day(-1)}::date where project_id = ${queue.id}::uuid and number = 1`,
    );
    await rows(
      sql`update sprint set start_date = ${await day(2)}::date, end_date = ${await day(15)}::date where project_id = ${queue.id}::uuid and number = 2`,
    );
    await turn(false, version, f.anna, 'DSQ').expect(200);
    expect(
      await rows(
        sql<{
          number: number;
          ended: boolean;
        }>`select number, ended_at is not null as ended from sprint where project_id = ${queue.id}::uuid order by number`,
      ),
    ).toEqual([
      { number: 1, ended: true },
      { number: 2, ended: false },
    ]);
    expect(
      await rows(
        sql<{
          actor: string;
          from: string | null;
          to: string | null;
        }>`select e.actor_kind as actor, e.old_display as from, e.new_display as to from issue_event e where e.project_id = ${queue.id}::uuid and e.field_key = 'sprint' and e.meta ? 'sprintEnded'`,
      ),
    ).toEqual([{ actor: 'system', from: 'Sprint 1', to: 'Sprint 2' }]);
    // On again, Sprint 2 holds it, as the first read would have left it.
    await turn(true, version + 1, f.anna, 'DSQ').expect(200);
    const inSprint = issueListSchema.parse(
      (await as(f.anna).get('/projects/DSQ/issues?sprint=2').expect(200)).body,
    );
    expect(inSprint.items.map((issue) => issue.key)).toEqual([open]);
  });

  it('an Undo of a move into Done is refused only when its sprint ended after the move', async () => {
    await as(f.anna)
      .post('/projects', { key: 'DSR', name: 'Dispatch returns', template: 'software' })
      .expect(201);
    const returns = await read('DSR');
    const id = (category: 'todo' | 'done') =>
      returns.statuses.find((status) => status.category === category)?.id;
    const drop = async (key: string, from: 'todo' | 'done', to: 'todo' | 'done') =>
      (
        await as(f.anna)
          .post('/projects/DSR/board/move', { key, fromStatusId: id(from), toStatusId: id(to) })
          .expect(200)
      ).body.move as string;
    const undo = (key: string, move: string) =>
      as(f.anna).post('/projects/DSR/undo', { key, move });
    const kept = await make('DSR', 'Return van keys');
    const again = await make('DSR', 'Pallet jack charger');
    const between = await make('DSR', 'Gate log printout');
    await as(f.anna)
      .post('/projects/DSR/sprints', { startDate: await day(0) })
      .expect(201);
    await as(f.anna)
      .post('/projects/DSR/order', { keys: [kept, again, between], sprint: 1 })
      .expect(200);
    const keptMove = await drop(kept, 'todo', 'done');
    await drop(again, 'todo', 'done');
    await drop(between, 'todo', 'done');
    await as(f.anna).post('/projects/DSR/sprints/1/end').expect(200);
    // Opened again after Sprint 1 ended: in the backlog when moved to Done.
    await drop(again, 'done', 'todo');
    await drop(between, 'done', 'todo');
    // Done in Sprint 1, which ended after the move: the list it left is gone.
    expect((await undo(kept, keptMove).expect(409)).body).toMatchObject({
      code: 'sprint_ended',
      message: 'Sprint 1 has ended.',
    });
    // Moved to Done from the backlog: it goes back there.
    await undo(again, await drop(again, 'todo', 'done')).expect(200);
    // Moved to Done while sprints were off, put back once they are on again (the review's P3b).
    await turn(false, (await read('DSR')).configVersion, f.anna, 'DSR').expect(200);
    const offMove = await drop(between, 'todo', 'done');
    await turn(true, (await read('DSR')).configVersion, f.anna, 'DSR').expect(200);
    await undo(between, offMove).expect(200);
    const backlog = issueListSchema.parse(
      (await as(f.anna).get('/projects/DSR/issues?sprint=backlog').expect(200)).body,
    );
    expect(
      Object.fromEntries(backlog.items.map((issue) => [issue.key, issue.status.category])),
    ).toEqual({ [again]: 'todo', [between]: 'todo' });
  });

  it('an Undo of a move into Done puts it back once its sprint ended, sprints off', async () => {
    await as(f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
      .expect(201);
    const dispatch = await read('DSP');
    const id = (category: 'todo' | 'done') =>
      dispatch.statuses.find((status) => status.category === category)?.id;
    const drop = async (key: string, from: 'todo' | 'done', to: 'todo' | 'done') =>
      (
        await as(f.anna)
          .post('/projects/DSP/board/move', { key, fromStatusId: id(from), toStatusId: id(to) })
          .expect(200)
      ).body.move as string;
    const early = await make('DSP', 'Route board printout');
    const late = await make('DSP', 'Driver rota');
    await as(f.anna)
      .post('/projects/DSP/sprints', { startDate: await day(0) })
      .expect(201);
    await as(f.anna)
      .post('/projects/DSP/order', { keys: [early, late], sprint: 1 })
      .expect(200);
    // Done in the running sprint, which then ends: `early` is put back after the switch; `late` is opened again (in the backlog, its sprint ended) and moved to Done on the board while sprints are off.
    const before = await drop(early, 'todo', 'done');
    await drop(late, 'todo', 'done');
    await as(f.anna).post('/projects/DSP/sprints/1/end').expect(200);
    await drop(late, 'done', 'todo');
    await turn(false, (await read('DSP')).configVersion, f.anna, 'DSP').expect(200);
    const after = await drop(late, 'todo', 'done');
    // With sprints off the project has one list, every open issue: the issue goes back to it, and nothing names the hidden sprint.
    for (const [key, move] of [
      [early, before],
      [late, after],
    ] as const)
      await as(f.anna).post('/projects/DSP/undo', { key, move }).expect(200);
    const backlog = issueListSchema.parse(
      (await as(f.anna).get('/projects/DSP/issues?sprint=backlog').expect(200)).body,
    );
    expect(
      Object.fromEntries(backlog.items.map((issue) => [issue.key, issue.status.category])),
    ).toEqual({ [early]: 'todo', [late]: 'todo' });
  });

  describe('a project that ran sprints, switched off', () => {
    let yard: ProjectDetail;
    const keys: Record<'planned' | 'loose' | 'done', string> = { planned: '', loose: '', done: '' };
    let move: string;

    beforeAll(async () => {
      await as(f.anna)
        .post('/projects', { key: 'YRD', name: 'Yard check', template: 'software' })
        .expect(201);
      yard = await read('YRD');
      keys.planned = await make('YRD', 'Gate 3 camera');
      keys.loose = await make('YRD', 'Fence by bay 7');
      keys.done = await make('YRD', 'Sweep lot B');
      // It ran a sprint, and planned the next with an issue in it.
      await as(f.anna)
        .post('/projects/YRD/sprints', { startDate: await day(0) })
        .expect(201);
      await as(f.anna).post('/projects/YRD/sprints/1/end').expect(200);
      await as(f.anna)
        .post('/projects/YRD/sprints', { startDate: await day(2) })
        .expect(201);
      move = (
        await as(f.anna)
          .post('/projects/YRD/order', { keys: [keys.planned], sprint: 2 })
          .expect(200)
      ).body.move as string;
      const done = yard.statuses.find((status) => status.category === 'done');
      await as(f.anna)
        .post(`/issues/${keys.done}/transition`, { version: 1, toStatusId: done?.id })
        .expect(200);
      await turn(false, (await read('YRD')).configVersion, f.anna, 'YRD').expect(200);
      // While hidden, the planned sprint's first day passes: by its dates it runs.
      await rows(
        sql`update sprint set start_date = ${await day(-1)}::date where project_id = ${yard.id}::uuid and number = 2`,
      );
    });

    it("the board has no sprint scope and shows every open issue, the planned sprint's too", async () => {
      for (const query of ['', '?scope=sprint']) {
        const board = boardSchema.parse(
          (await as(f.anna).get(`/projects/YRD/board${query}`).expect(200)).body,
        );
        expect(board).toMatchObject({
          scope: 'open',
          sprint: null,
          nextSprint: null,
          runsSprints: false,
        });
        expect(board.cards.map((card) => card.key).sort()).toEqual(
          [keys.planned, keys.loose].sort(),
        );
      }
    });

    it('a sprint filter is ignored, and the backlog is every open issue', async () => {
      const list = async (query: string) =>
        issueListSchema.parse(
          (await as(f.anna).get(`/projects/YRD/issues${query}`).expect(200)).body,
        ).items;
      const ignored = await list('?sprint=2');
      expect(ignored.map((issue) => issue.key).sort()).toEqual(
        [keys.planned, keys.loose, keys.done].sort(),
      );
      expect(ignored.map((issue) => issue.sprint)).toEqual([null, null, null]);
      expect((await list('?sprint=backlog')).map((issue) => issue.key).sort()).toEqual(
        [keys.planned, keys.loose].sort(),
      );
      // The issue itself leaves its sprint out.
      const issue = (await as(f.anna).get(`/issues/${keys.planned}`).expect(200)).body as object;
      expect(issue).not.toHaveProperty('sprint');
      expect(issue).not.toHaveProperty('endedSprint');
    });

    it('an Undo that would put an issue back in a sprint is refused', async () => {
      const { body } = await as(f.anna)
        .post('/projects/YRD/undo', { key: keys.planned, move })
        .expect(409);
      expect(body).toMatchObject({
        code: 'sprints_off',
        message: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      });
    });

    it('placing an issue in the hidden sprint is refused, and it stays in the one list', async () => {
      const { body } = await as(f.anna)
        .post('/projects/YRD/order', { keys: [keys.loose], sprint: 2 })
        .expect(409);
      expect(body).toMatchObject({
        code: 'sprints_off',
        message: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      });
      expect(
        await oneRow(
          sql<{
            sprint: string | null;
          }>`select sprint_id as sprint from issue where project_id = ${yard.id}::uuid and title = 'Fence by bay 7'`,
        ),
      ).toEqual({ sprint: null });
    });

    it('placing an issue of a hidden sprint in the one list keeps its sprint', async () => {
      const { body } = await as(f.anna)
        .post('/projects/YRD/order', { keys: [keys.planned], sprint: null, at: 'bottom' })
        .expect(200);
      expect(body.issues).toEqual([{ key: keys.planned, sprint: null, parent: null }]);
      expect(
        await oneRow(
          sql<{
            number: number | null;
          }>`select s.number from issue i left join sprint s on s.id = i.sprint_id where i.project_id = ${yard.id}::uuid and i.title = 'Gate 3 camera'`,
        ),
      ).toEqual({ number: 2 });
      const backlog = issueListSchema.parse(
        (await as(f.anna).get('/projects/YRD/issues?sprint=backlog').expect(200)).body,
      );
      expect(backlog.items.map((issue) => issue.key)).toEqual([keys.loose, keys.planned]);
    });

    it('a hidden sprint whose last day passed is not ended while off', async () => {
      await rows(
        sql`update sprint set start_date = ${await day(-3)}::date, end_date = ${await day(-1)}::date where project_id = ${yard.id}::uuid and number = 2`,
      );
      await as(f.anna).get('/projects/YRD/board').expect(200);
      await as(f.anna).get('/projects/YRD/issues?sprint=backlog').expect(200);
      expect(
        await oneRow(
          sql<{
            ended: boolean;
          }>`select ended_at is not null as ended from sprint where project_id = ${yard.id}::uuid and number = 2`,
        ),
      ).toEqual({ ended: false });
    });
  });
});
