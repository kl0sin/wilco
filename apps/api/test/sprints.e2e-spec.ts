import { type Sprint, type SprintList, sprintListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { addDays, daysBetween } from '../src/issues/sprint-settle.js';
import { auditRows, one, rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

const sprintCount = async () =>
  (await one(sql<{ n: number }>`select count(*)::int as n from sprint`)).n;

describe('sprints', () => {
  let f: Fleet;
  let harbourId: string;
  const plan = (body: object, key = 'FLT', who: Person = f.anna) =>
    client(f.app, who).post(`/projects/${key}/sprints`, body);
  const change = (number: number | string, body: object, key = 'FLT', who: Person = f.anna) =>
    client(f.app, who).patch(`/projects/${key}/sprints/${number}`, body);
  const list = async (key = 'FLT', who: Person = f.anna): Promise<SprintList> =>
    sprintListSchema.parse(
      (await client(f.app, who).get(`/projects/${key}/sprints`).expect(200)).body,
    );
  const sprint = async (number: number, key = 'FLT'): Promise<Sprint> => {
    const found = (await list(key)).sprints.find((s) => s.number === number);
    if (!found) throw new Error(`${key} has no open sprint ${number}.`);
    return found;
  };

  beforeAll(async () => {
    f = await startFleet();
    // No route changes a project's visibility on main: HRB is created private, so the Viewer cases can bind Piotr in it.
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'simple', visibility: 'private' })
      .expect(201);
    harbourId = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
  });
  afterAll(() => f.app.close());

  it('plans the first sprint from a day and a length, named after its number', async () => {
    const today = await day(0);
    const { body } = await plan({
      startDate: today,
      weeks: 2,
      goal: 'Desk replies by email',
    }).expect(201);
    const answer = sprintListSchema.parse(body);
    expect(answer.today).toBe(today);
    expect(answer.sprints).toEqual([
      {
        number: 1,
        name: 'Sprint 1',
        goal: 'Desk replies by email',
        startDate: today,
        endDate: addDays(today, 13),
        state: 'active',
        version: 1,
        tally: { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
      },
    ]);
    expect(answer.lastEnded).toBeNull();
    const [entry] = await auditRows('sprint_created');
    expect(entry).toMatchObject({
      outcome: 'success',
      actor_id: f.anna.userId,
      target_type: 'sprint',
    });
    expect(entry?.details).toEqual({ projectId: f.fleet.id, number: 1 });
  });

  it('chains the next sprint to the day after the last one ends, with its length', async () => {
    const second = sprintListSchema.parse((await plan({}).expect(201)).body).sprints[1];
    expect(second).toMatchObject({
      number: 2,
      name: 'Sprint 2',
      startDate: await day(14),
      endDate: await day(27),
      state: 'planned',
    });
    const third = sprintListSchema.parse(
      (await plan({ weeks: 1, name: 'Hardening' }).expect(201)).body,
    ).sprints[2];
    expect(third).toMatchObject({
      number: 3,
      name: 'Hardening',
      startDate: await day(28),
      endDate: await day(34),
    });
  });

  it('keeps the chain without gap or overlap', async () => {
    const { sprints } = await list();
    expect(sprints.length).toBeGreaterThan(1);
    for (const [i, current] of sprints.entries()) {
      const previous = sprints[i - 1];
      if (previous) expect(current.startDate).toBe(addDays(previous.endDate, 1));
    }
  });

  it('refuses a start day for a chained sprint, none for the first, and a day in the past', async () => {
    const before = await sprintCount();
    const refusals: [string, object, string][] = [
      ['HRB', {}, 'required'],
      ['HRB', { startDate: await day(-1) }, 'too_small'],
      ['FLT', { startDate: await day(40) }, 'chained'],
      ['HRB', { startDate: await day(366) }, 'too_big'],
    ];
    for (const [key, body, code] of refusals) {
      const { body: answer } = await plan(body, key).expect(422);
      expect(answer).toMatchObject({ code: 'validation_failed', fields: { startDate: code } });
    }
    expect(await sprintCount()).toBe(before);
  });

  it('refuses current, next and backlog as a sprint name', async () => {
    const before = await sprintCount();
    const audited = (await auditRows()).length;
    const { body: created } = await plan({ name: ' Next ' }).expect(422);
    expect(created).toMatchObject({ fields: { name: 'reserved' } });
    // Not around the check either: a zero-width space, a soft hyphen or fullwidth letters.
    for (const name of [
      'current\u200b',
      'back\u00adlog',
      '\uff23\uff55\uff52\uff52\uff45\uff4e\uff54',
    ]) {
      const { body: hidden } = await plan({ name }).expect(422);
      expect(hidden).toMatchObject({ fields: { name: 'reserved' } });
    }
    const { version } = await sprint(2);
    const { body: changed } = await change(2, { version, name: 'BACKLOG' }).expect(422);
    expect(changed).toMatchObject({ fields: { name: 'reserved' } });
    expect(await sprintCount()).toBe(before);
    expect((await auditRows()).length).toBe(audited);
    expect((await sprint(2)).name).toBe('Sprint 2');
  });

  it('numbers sprints after the highest ever used, ended ones included', async () => {
    await pastSprint(f, {
      number: 20,
      start: await day(-30),
      end: await day(-17),
      ended: true,
      project: harbourId,
    });
    const answer = sprintListSchema.parse(
      (await plan({ startDate: await day(3), weeks: 1 }, 'HRB').expect(201)).body,
    );
    expect(answer.sprints.map((s) => [s.number, s.state])).toEqual([[21, 'planned']]);
    expect(answer.lastEnded).toEqual({ number: 20, name: 'Sprint 20', endDate: await day(-17) });
  });

  it('changes name and goal, and records which fields changed, never their values', async () => {
    const { body } = await change(2, {
      version: 1,
      name: 'Sprint two',
      goal: 'Faster sync',
    }).expect(200);
    const changed = sprintListSchema.parse(body).sprints.find((s) => s.number === 2);
    expect(changed).toMatchObject({ name: 'Sprint two', goal: 'Faster sync', version: 2 });
    const [entry] = await auditRows('sprint_changed');
    expect(entry).toMatchObject({
      outcome: 'success',
      actor_id: f.anna.userId,
      target_type: 'sprint',
    });
    expect(entry?.details).toEqual({
      projectId: f.fleet.id,
      number: 2,
      fields: ['name', 'goal'],
      shifted: 0,
    });
    expect(JSON.stringify(entry?.details)).not.toMatch(/Sprint two|Faster sync/);
  });

  it('moves later sprints when an end day changes', async () => {
    const before = await list();
    const { body } = await change(1, { version: 1, endDate: await day(10) }).expect(200);
    const { sprints } = sprintListSchema.parse(body);
    expect(sprints.map((s) => [s.number, s.startDate, s.endDate])).toEqual([
      [1, await day(0), await day(10)],
      [2, await day(11), await day(24)],
      [3, await day(25), await day(31)],
    ]);
    // The later sprints keep their lengths and carry a new version.
    expect(sprints.slice(1).map((s) => s.version)).toEqual(
      before.sprints.slice(1).map((s) => s.version + 1),
    );
    const entry = (await auditRows('sprint_changed')).at(-1);
    expect(entry?.details).toEqual({
      projectId: f.fleet.id,
      number: 1,
      fields: ['endDate'],
      shifted: 2,
    });
  });

  it('moves a planned first sprint whole, and refuses to move a started or a chained one', async () => {
    // Harbour's one open sprint, 21, planned from day(3) for a week: not into the past, at most 365 days ahead.
    for (const [startDate, code] of [
      [await day(-1), 'too_small'],
      [await day(366), 'too_big'],
    ] as const) {
      const { body: refused } = await change(21, { version: 1, startDate }, 'HRB').expect(422);
      expect(refused).toMatchObject({ fields: { startDate: code } });
    }
    await change(21, { version: 1, startDate: await day(365) }, 'HRB').expect(200);
    const { body } = await change(21, { version: 2, startDate: await day(5) }, 'HRB').expect(200);
    const moved = sprintListSchema.parse(body).sprints.find((s) => s.number === 21);
    expect(moved).toMatchObject({ startDate: await day(5), endDate: await day(11), version: 3 });
    const one = await sprint(1);
    const { body: started } = await change(1, {
      version: one.version,
      startDate: await day(1),
    }).expect(422);
    expect(started).toMatchObject({ fields: { startDate: 'started' } });
    const two = await sprint(2);
    const { body: chained } = await change(2, {
      version: two.version,
      startDate: await day(30),
    }).expect(422);
    expect(chained).toMatchObject({ fields: { startDate: 'chained' } });
  });

  it('refuses an end before the start, in the past, or more than 28 days after the start', async () => {
    const two = await sprint(2);
    const { body: early } = await change(2, { version: two.version, endDate: await day(5) }).expect(
      422,
    );
    expect(early).toMatchObject({ fields: { endDate: 'too_small' } });
    const { body: long } = await change(2, {
      version: two.version,
      endDate: addDays(two.startDate, 28),
    }).expect(422);
    expect(long).toMatchObject({ fields: { endDate: 'too_big' } });
    // A sprint that began three days ago, in Harbour, whose end may not move into the past. It comes after Harbour's move of its first sprint, which it would chain.
    await pastSprint(f, {
      number: 19,
      start: await day(-3),
      end: await day(2),
      project: harbourId,
    });
    const { body: past } = await change(19, { version: 1, endDate: await day(-1) }, 'HRB').expect(
      422,
    );
    expect(past).toMatchObject({ fields: { endDate: 'too_small' } });
    expect((await sprint(2)).endDate).toBe(two.endDate);
  });

  it('answers a version conflict with the current version', async () => {
    const three = await sprint(3);
    const audited = (await auditRows()).length;
    const { body } = await change(3, { version: three.version - 1, name: 'Late' }).expect(409);
    expect(body).toMatchObject({ code: 'version_conflict', version: three.version });
    expect(await sprint(3)).toEqual(three);
    expect((await auditRows()).length).toBe(audited);
  });

  it('changes nothing and writes nothing for the values it already has', async () => {
    const three = await sprint(3);
    const audited = (await auditRows()).length;
    await change(3, { version: three.version, name: three.name, goal: three.goal }).expect(200);
    expect(await sprint(3)).toEqual(three);
    expect((await auditRows()).length).toBe(audited);
  });

  it('answers a sprint that does not exist, or a number that cannot be one, as not found', async () => {
    for (const number of ['99', '0', 'abc', '1e3', '01', '1234567890']) {
      const { body } = await change(number, { version: 1 }).expect(404);
      expect(body).toMatchObject({ code: 'sprint_not_found' });
    }
  });

  it('answers an ended sprint 409', async () => {
    const { body } = await change(20, { version: 1, name: 'Old' }, 'HRB').expect(409);
    expect(body).toMatchObject({ code: 'sprint_ended' });
  });

  it("tallies the sizes of a sprint's live issues, never a sum", async () => {
    const sizes = ['S', 'S', 'M', null, 'XL'] as const;
    const issues = [];
    for (const [i, size] of sizes.entries())
      issues.push(await createIssue(f, { title: `Tally issue ${i + 1}`, size }));
    const { id: sprintId } = await one(
      sql<{
        id: string;
      }>`select id from sprint where project_id = ${f.fleet.id}::uuid and number = 2`,
    );
    // The move is Task 5's: the migration role puts the issues in, and deletes the unsized one.
    await rows(
      sql`update issue set sprint_id = ${sprintId}::uuid where id = any(${issues.map((i) => i.id)}::uuid[])`,
    );
    expect((await sprint(2)).tally).toEqual({ XS: 0, S: 2, M: 1, L: 0, XL: 1, none: 1 });
    await rows(sql`update issue set deleted_at = now() where id = ${issues[3]?.id}::uuid`);
    expect((await sprint(2)).tally).toEqual({ XS: 0, S: 2, M: 1, L: 0, XL: 1, none: 0 });
    expect((await sprint(3)).tally).toEqual({ XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 });
  });

  it("uses the organisation's time zone for today", async () => {
    try {
      // 26 hours apart, so at every hour at least one of them differs from UTC's date.
      for (const zone of ['Etc/GMT-14', 'Etc/GMT+12']) {
        await rows(
          sql`update organisation set settings = ${JSON.stringify({ timeZone: zone })}::jsonb`,
        );
        const expected = await one(
          sql<{ day: string }>`select (now() at time zone ${zone})::date::text as day`,
        );
        expect((await list()).today).toBe(expected.day);
      }
      // A zone PostgreSQL does not know falls back to UTC instead of failing every read (decision 12).
      await rows(sql`update organisation set settings = '{"timeZone":"Mars/Olympus"}'::jsonb`);
      expect((await list()).today).toBe(await day(0));
    } finally {
      await rows(sql`update organisation set settings = '{}'::jsonb`);
    }
  });

  it("takes the last open sprint's length when no weeks are given", async () => {
    const { sprints } = await list();
    const last = sprints.at(-1);
    if (!last) throw new Error('FLT has no open sprint.');
    expect(daysBetween(last.startDate, last.endDate)).toBe(6);
    const next = sprintListSchema.parse((await plan({}).expect(201)).body).sprints.at(-1);
    expect(next).toMatchObject({
      startDate: addDays(last.endDate, 1),
      endDate: addDays(last.endDate, 7),
    });
  });

  it('refuses a sprint filter on the issue list until it filters', async () => {
    for (const sprint of ['3', 'backlog']) {
      const { body } = await client(f.app, f.anna)
        .get(`/projects/FLT/issues?sprint=${sprint}`)
        .expect(400);
      expect(body).toMatchObject({ code: 'invalid_request' });
    }
  });

  it('refuses the eleventh open sprint', async () => {
    while ((await list()).sprints.length < 10) await plan({ weeks: 1 }).expect(201);
    const before = await sprintCount();
    const { body } = await plan({ weeks: 1 }).expect(422);
    expect(body).toMatchObject({ code: 'too_many_sprints' });
    expect(await sprintCount()).toBe(before);
  });

  it('refuses a Viewer 403 on each sprint command and records it, without a number for a create', async () => {
    await client(f.app, f.anna)
      .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    const audited = (await auditRows()).length;
    await plan({ startDate: await day(1) }, 'HRB', f.piotr).expect(403);
    await change(21, { version: 2, name: 'Mine' }, 'HRB', f.piotr).expect(403);
    // The right is asked before the number is read, so a number that cannot be one is refused and recorded too, without it.
    await change('abc', { version: 2, name: 'Mine' }, 'HRB', f.piotr).expect(403);
    const entries = (await auditRows()).slice(audited);
    expect(
      entries.map((e) => [e.action, e.outcome, e.actor_id, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['sprint_created', 'denied', f.piotr.userId, 'project', harbourId, { projectId: harbourId }],
      [
        'sprint_changed',
        'denied',
        f.piotr.userId,
        'project',
        harbourId,
        { projectId: harbourId, number: 21 },
      ],
      ['sprint_changed', 'denied', f.piotr.userId, 'project', harbourId, { projectId: harbourId }],
    ]);
    expect((await list('HRB', f.piotr)).sprints.map((s) => s.number)).toEqual([19, 21]);
  });
});
