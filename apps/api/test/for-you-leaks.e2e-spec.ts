import { codeProjectSchema, type ForYou, type Issue, mentionForm } from '@wilco/contracts';
import { sql } from 'kysely';
import { defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { ForYouService } from '../src/for-you/for-you.service.js';
import { signInAs } from './support/auth.js';
import { seedCustomer, seedRequest } from './support/customers.js';
import { one, rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import {
  change,
  comment,
  forYou,
  lookAt,
  moveTo,
  opened,
  probe,
  rowOf,
  workGroupOf,
  workRowOf,
} from './support/for-you.js';
import { DISPATCH_WEB, pullRequestEvent, seedConnection, sendWebhook } from './support/github.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { sessionAccess } from './support/links.js';
import { leaksIn } from './support/leaks.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

// For you past the visibility rules (design "Constraints", the visibility invariant; plan task 1.4; the 2026-12-21 For you home design's desk, plan delivery 1 Task 1.5): nothing of a project the reader cannot read now, an archived project or a deleted issue reaches the read, the probe or `?project=`, by row, key, name, time or the probe's answer, my work and what is coming included. Dispatch (DSP) is private to Anna K. and, for a while, Tom R.; Depot floor (DPF) and Fleet (FLT) are read by everyone.
describe('For you leaks nowhere', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const configVersion = async (key: string) =>
    (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body.project
      .configVersion as number;
  // Everything Tom's answer may not hold: Dispatch's key and name, its issues' keys and titles.
  const hidden: string[] = ['DSP', 'Dispatch'];
  const expectNoLeak = (answer: unknown) => {
    const text = JSON.stringify(answer);
    expect(hidden.filter((word) => text.includes(word))).toEqual([]);
  };
  const dispatchIssue = async (title: string): Promise<Issue> => {
    const issue = await deliveryIssue(f, 'DSP', title);
    hidden.push(issue.key, title);
    return issue;
  };

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startDelivery(f, 'DSP', 'Dispatch', 'private');
    await startDelivery(f, 'DPF', 'Depot floor');
    await startBoard(f);
    await as(f.anna).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' }).expect(200);
  });
  afterAll(() => f?.app.close());

  it('drops a row the moment the reader loses the project, with its probe', async () => {
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const route = await dispatchIssue('Route cards for the night shift');
    await as(f.anna)
      .patch(`/issues/${route.key}`, { version: route.version, assigneeId: tom.userId })
      .expect(200);
    await comment(f.app, f.anna, route.key, 'Night shift starts at 22:00.');
    expect(rowOf(await forYou(f.app, tom), route.key)?.part).toBe('needs');
    expect(await probe(f.app, tom)).toBe(true);
    // Opened during a page's visit, the row stays for the visit while Tom reads the project, and not a moment after.
    await opened(f.app, tom, route.key);
    const { readAt } = await forYou(f.app, tom);
    const visit = `?since=${encodeURIComponent(readAt)}&visit=${encodeURIComponent('2000-01-01T00:00:00.000Z')}`;
    expect(rowOf(await forYou(f.app, tom, visit), route.key)?.item.opened).toBe(true);
    await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
    const after = await forYou(f.app, tom);
    expectNoLeak(after);
    expectNoLeak(await forYou(f.app, tom, visit));
    expect(await probe(f.app, tom)).toBe(false);
    const [shown, absent] = [
      await as(tom).get('/me/for-you?project=DSP'),
      await as(tom).get('/me/for-you?project=NOPE'),
    ];
    expect([shown.status, shown.body]).toEqual([absent.status, absent.body]);
    expect(shown.status).toBe(404);
  });

  it('reaches a reader of a private project with an idea of its own Ideas, and drops it with the project (Ideas per project)', async () => {
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna)
      .post('/projects/DSP/ideas')
      .expect((answer) => expect([200, 201]).toContain(answer.status));
    const title = 'Drivers swap night rounds in the app';
    const idea = (await as(f.anna).post('/projects/DSPI/issues', { title }).expect(201))
      .body as Issue;
    hidden.push(idea.key, title);
    await as(f.anna)
      .patch(`/issues/${idea.key}`, { version: idea.version, assigneeId: tom.userId })
      .expect(200);
    await comment(f.app, f.anna, idea.key, 'Can the night shift try it first?');
    expect(rowOf(await forYou(f.app, tom), idea.key)?.part).toBe('needs');
    expectNoLeak(await forYou(f.app, jan));
    await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
    expectNoLeak(await forYou(f.app, tom));
  });

  it('never announces a blocker in a project the reader cannot read', async () => {
    const work = await createIssue(f, { title: 'Load plan for dock 4', assigneeId: tom.userId });
    await opened(f.app, tom, work.key);
    const blocker = await dispatchIssue('Driver rota rebuild');
    await as(f.anna)
      .post(`/issues/${blocker.key}/links`, { as: 'blocks', other: work.key })
      .expect(201);
    const before = await probe(f.app, tom);
    await moveTo(f.app, f.anna, blocker.key, 'Done');
    const after = await forYou(f.app, tom);
    expectNoLeak(after);
    expect(rowOf(after, work.key)?.item.acts.map((a) => a.kind)).toEqual(['created_assigned_you']);
    expect(await probe(f.app, tom)).toBe(before);
  });

  it('never tells of work in a project the reader cannot read that delivers their idea', async () => {
    const idea = await putIdea(f, 'Drivers work a whole shift without signal', tom);
    await opened(f.app, tom, idea.key);
    const hiddenWork = await dispatchIssue('Tunnel sync for handhelds');
    const visibleWork = await deliveryIssue(f, 'DPF', 'Dock doors report their state');
    for (const work of [hiddenWork, visibleWork])
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
        .expect(201);
    const before = await probe(f.app, tom);
    await moveTo(f.app, f.anna, hiddenWork.key, 'Done');
    const hiddenDone = await forYou(f.app, tom);
    expectNoLeak(hiddenDone);
    expect(rowOf(hiddenDone, idea.key)).toBeNull();
    expect(await probe(f.app, tom)).toBe(before);
    // The visible delivery reaches him, by its key alone.
    await moveTo(f.app, f.anna, visibleWork.key, 'Done');
    const visibleDone = await forYou(f.app, tom);
    expectNoLeak(visibleDone);
    expect(rowOf(visibleDone, idea.key)?.item.acts).toEqual([
      expect.objectContaining({ kind: 'delivered', delivery: { key: visibleWork.key } }),
    ]);
  });

  it('leaves out a deleted issue and an archived project, in the read and the probe', async () => {
    const gone = await createIssue(f, { title: 'Duplicate of the dock sensor' }, tom);
    await opened(f.app, tom, gone.key);
    await comment(f.app, f.piotr, gone.key, 'Duplicate, closing.');
    expect(await probe(f.app, tom)).toBe(true);
    await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
    expect(rowOf(await forYou(f.app, tom), gone.key)).toBeNull();

    const depot = await deliveryIssue(f, 'DPF', 'Forklift charging bay');
    await as(f.anna)
      .patch(`/issues/${depot.key}`, { version: depot.version, assigneeId: tom.userId })
      .expect(200);
    expect(rowOf(await forYou(f.app, tom), depot.key)?.part).toBe('needs');
    await as(f.anna)
      .post('/projects/DPF/archive', { version: await configVersion('DPF') })
      .expect(200);
    const archived = await forYou(f.app, tom);
    expect(JSON.stringify(archived)).not.toContain('DPF');
    expect((await forYou(f.app, tom, '?project=DPF')).needs).toEqual([]);
    expect(await probe(f.app, tom)).toBe(false);
    await as(f.anna)
      .post('/projects/DPF/unarchive', { version: await configVersion('DPF') })
      .expect(200);
  });

  it('leaves out a deleted issue the reader only wrote on, in both parts and the probe', async () => {
    const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    const asked = await createIssue(f, { title: 'Tyre store inventory' });
    const watched = await createIssue(f, { title: 'Tyre store lighting' });
    await comment(f.app, olek, asked.key, 'Who counts the winter tyres?');
    await comment(f.app, f.piotr, asked.key, 'The night shift.');
    await comment(f.app, olek, watched.key, 'The east lamp flickers.');
    await moveTo(f.app, f.piotr, watched.key, 'In progress');
    const before = await forYou(f.app, olek);
    expect([rowOf(before, asked.key)?.part, rowOf(before, watched.key)?.part]).toEqual([
      'needs',
      'follow',
    ]);
    for (const issue of [asked, watched])
      await as(f.anna).delete(`/issues/${issue.key}`).expect(204);
    const after = await forYou(f.app, olek);
    expect([after.needs, after.follow]).toEqual([[], []]);
    expect(await probe(f.app, olek)).toBe(false);
  });

  it('reads, with a token limited to projects, only those projects', async () => {
    const fleetWork = await createIssue(f, { title: 'Yard gate camera', assigneeId: jan.userId });
    const depotWork = await deliveryIssue(f, 'DPF', 'Dock 5 door sensor');
    await as(f.anna)
      .patch(`/issues/${depotWork.key}`, { version: depotWork.version, assigneeId: jan.userId })
      .expect(200);
    const session = await sessionAccess(jan.userId);
    const flt = f.fleet.id;
    const caller: Caller = {
      ...session.caller,
      via: 'mcp',
      credential: {
        kind: 'token',
        id: '019aa0c0-0000-7000-8000-0000000000c0',
        scope: 'issues:read',
        projectIds: [flt],
      },
    };
    const token: Access = {
      caller,
      bindings: session.bindings,
      ability: defineAbilityFor(caller, session.bindings),
    };
    const service = f.app.get(ForYouService);
    const limited = await service.read(token, {});
    expect(limited.needs.map((item) => item.issue.key)).toEqual([fleetWork.key]);
    expect(JSON.stringify(limited)).not.toContain('DPF');
    expect((await service.read(session, {})).needs.map((item) => item.issue.key).sort()).toEqual(
      [depotWork.key, fleetWork.key].sort(),
    );
  });

  it('answers get_for_you, with a token limited to projects, from those projects only, and stamps nothing', async () => {
    const fleetWork = await createIssue(f, {
      title: 'Yard scale calibration',
      assigneeId: jan.userId,
    });
    const depotWork = await deliveryIssue(f, 'DPF', 'Dock 7 ramp lights');
    await as(f.anna)
      .patch(`/issues/${depotWork.key}`, { version: depotWork.version, assigneeId: jan.userId })
      .expect(200);
    const token = await tokenFor(f.app, jan, { projectIds: [f.fleet.id] });
    const stamps = async () =>
      (
        await one(sql<{ n: string }>`
          select (select count(*) from issue_seen where user_id = ${jan.userId}::uuid)
            || '/' || coalesce((select seen_at::text from for_you_look where user_id = ${jan.userId}::uuid), '-') as n`)
      ).n;
    const before = await stamps();
    for (const era of ERAS) {
      const mcp = await mcpClient(f.app, token.secret, era);
      try {
        const read = await callTool(mcp, 'get_for_you');
        expect(read.isError).toBe(false);
        expect(read.text).toContain(fleetWork.key);
        expect(read.text).not.toContain('DPF');
        expect(JSON.stringify(read.structured)).not.toContain('DPF');
        expect(JSON.stringify(read)).not.toMatch(/DSP|Dispatch/);
      } finally {
        await mcp.close();
      }
    }
    expect(await stamps()).toBe(before);
  });

  it('answers nothing to a person who has been disabled', async () => {
    const ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await createIssue(f, { title: 'Pallet labels', assigneeId: ewa.userId });
    await rows(sql`update "user" set disabled_at = now() where id = ${ewa.userId}::uuid`);
    for (const path of ['/me/for-you', '/me/for-you/new']) {
      const answer = await as(ewa).get(path);
      expect(answer.status).toBe(401);
      expect(JSON.stringify(answer.body)).not.toContain('Pallet');
    }
  });

  it('stamps an open only for a reader of the issue, a deleted one for its Admin with nothing written', async () => {
    const secret = await dispatchIssue('Night depot keys');
    const seen = async () =>
      (await one(sql<{ n: number }>`select count(*)::int as n from issue_seen`)).n;
    const before = await seen();
    const [shown, absent] = [
      await as(tom).post(`/issues/${secret.key}/seen`),
      await as(tom).post('/issues/DSP-999/seen'),
    ];
    expect([shown.status, shown.body]).toEqual([absent.status, absent.body]);
    expect(shown.status).toBe(404);
    const deleted = await createIssue(f, { title: 'Spare dock key' });
    await as(f.anna).delete(`/issues/${deleted.key}`).expect(204);
    const [gone, never] = [
      await as(tom).post(`/issues/${deleted.key}/seen`),
      await as(tom).post('/issues/FLT-9999/seen'),
    ];
    expect([gone.status, gone.body]).toEqual([never.status, never.body]);
    expect(gone.status).toBe(404);
    await as(f.anna).post(`/issues/${deleted.key}/seen`).expect(204);
    expect(await seen()).toBe(before);
  });

  // Mentions (plan task 4c.1): a mention reaches only a reader of the issue now, and a mention of a non-reader writes nothing to reach anyone with (taken over from mentions.e2e-spec.ts).
  it('never tells a mention to a person who has since lost the project, nor writes one for a non-reader', async () => {
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const asked = await dispatchIssue('Night depot alarm codes');
    await comment(f.app, f.anna, asked.key, `${mentionForm(tom.userId, 'Tom R.')} can you check?`);
    expect(rowOf(await forYou(f.app, tom), asked.key)?.item.waits).not.toBeNull();
    await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
    // The read checks its probe agrees with it, so the probe says nothing of the mention either.
    expectNoLeak(await forYou(f.app, tom));
    const [follow, missing] = [
      await as(tom).get(`/issues/${asked.key}/follow`),
      await as(tom).get('/issues/DSP-999/follow'),
    ];
    expect([follow.status, follow.body]).toEqual([missing.status, missing.body]);

    // Jan never read Dispatch: a mention of him there is no row, and nothing of it reaches him.
    const named = await dispatchIssue('Night depot fuel cards');
    await comment(f.app, f.anna, named.key, `${mentionForm(jan.userId, 'Jan S.')} see this`);
    expect(
      (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from issue_mention where user_id = ${jan.userId}::uuid`,
        )
      ).n,
    ).toBe(0);
    expectNoLeak(await forYou(f.app, jan));
  });
  describe('the desk', () => {
    /** The strip's parts of project `key` alone. */
    const comingOf = (read: ForYou, key: string) => ({
      sprints: read.coming?.sprints.filter((s) => s.project.key === key),
      releases: read.coming?.releases.filter((r) => r.project.key === key),
    });
    /** Plans the next release of `key` with `target`, puts `issues` in it, and answers its name. */
    const planRelease = async (key: string, target: string, issues: Issue[]) => {
      const made = (await as(f.anna).post(`/projects/${key}/releases`, {}).expect(201)).body as {
        name: string;
        version: number;
      };
      await as(f.anna)
        .patch(`/projects/${key}/releases/${made.name}`, { version: made.version, target })
        .expect(200);
      if (issues.length > 0)
        await as(f.anna)
          .put(`/projects/${key}/release-issues`, {
            release: made.name,
            keys: issues.map((i) => i.key),
          })
          .expect(200);
      return made.name;
    };
    const inSprint = (issue: Issue, sprintId: string) =>
      rows(sql`update issue set sprint_id = ${sprintId}::uuid where id = ${issue.id}::uuid`);
    /** Anna gives the issue to `who`, who opens it, and their look is stamped after it: it needs them no more and stands in their work (since delivery 2 an issue in Needs you is in no group of my work). */
    const assign = async (issue: Issue, who: Person) => {
      await change(f.app, f.anna, issue.key, { assigneeId: who.userId });
      await opened(f.app, who, issue.key);
      await lookAt(f.app, who);
    };
    /** Issues given to `who`: opened, and the look stamped after them, they stand in their work. */
    const settle = async (who: Person, ...issues: Issue[]) => {
      for (const issue of issues) await opened(f.app, who, issue.key);
      await lookAt(f.app, who);
    };
    const projectId = async (key: string) =>
      (await one(sql<{ id: string }>`select id from project where key = ${key}`)).id;
    let dispatchSprint: string;
    let northwind: { userId: string; companyId: string };
    let requests = 0;
    /** Makes the issue Northwind's request, its first reply due in an hour. */
    const dueRequest = async (issue: Issue) => {
      await seedRequest({
        issueId: issue.id,
        userId: northwind.userId,
        companyId: northwind.companyId,
        number: ++requests,
        title: issue.title,
        message: 'When does the driver arrive?',
      });
      await rows(sql`update service_request set first_reply_due_at = now() + interval '1 hour'
        where issue_id = ${issue.id}::uuid`);
    };

    beforeAll(async () => {
      dispatchSprint = (
        await pastSprint(f, {
          number: 1,
          start: await day(-2),
          end: await day(9),
          project: await projectId('DSP'),
        })
      ).id;
      const { version } = (await as(f.anna).get('/projects/DSP/service').expect(200)).body as {
        version: number;
      };
      await as(f.anna).post('/projects/DSP/service/on', { version, defaults: true }).expect(200);
      // Northwind reaches Dispatch only: its name is Dispatch's too.
      northwind = await seedCustomer({
        company: 'Northwind Logistics',
        shortName: 'Northwind',
        email: 'lena@northwind.example',
        name: 'Lena P.',
        projectKeys: ['DSP'],
      });
      hidden.push('Northwind');
    });

    it('drops the work, sprint, release and request of a project made private to the reader', async () => {
      await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
      const work = await dispatchIssue('Driver arrival times');
      await assign(work, tom);
      await inSprint(work, dispatchSprint);
      const release = await planRelease('DSP', await day(5), [work]);
      await dueRequest(work);
      const before = await forYou(f.app, tom);
      expect(workGroupOf(before, work.key)).toBe('next');
      expect(workRowOf(before, work.key)?.plan).toEqual({ sprint: 'Sprint 1', release });
      expect(comingOf(before, 'DSP')).toEqual({
        sprints: [expect.objectContaining({ name: 'Sprint 1' })],
        releases: [expect.objectContaining({ name: release, mine: [{ key: work.key }] })],
      });
      expect(before.coming?.requests).toEqual([
        expect.objectContaining({ key: work.key, company: 'Northwind' }),
      ]);
      await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
      const after = await forYou(f.app, tom);
      expect(leaksIn(after, hidden, [])).toEqual([]);
      expect(after.coming?.requests).toEqual([]);
    });

    it('gives a Viewer of a private project the same desk, and drops it with the project', async () => {
      const olek = await signInAs(f.app, 'olek.viewer@example.com', 'Olek B.');
      await as(f.anna).put(`/projects/DSP/members/${olek.userId}`, { role: 'Member' }).expect(200);
      const work = await dispatchIssue('Driver arrival board');
      await assign(work, olek);
      await inSprint(work, dispatchSprint);
      await as(f.anna).put(`/projects/DSP/members/${olek.userId}`, { role: 'Viewer' }).expect(200);
      const viewer = await forYou(f.app, olek);
      expect(workGroupOf(viewer, work.key)).toBe('next');
      expect(comingOf(viewer, 'DSP').sprints).toEqual([
        expect.objectContaining({ name: 'Sprint 1' }),
      ]);
      await as(f.anna).delete(`/projects/DSP/members/${olek.userId}`).expect(204);
      const gone = await forYou(f.app, olek);
      expect(leaksIn(gone, hidden, [])).toEqual([]);
      expect([gone.work, gone.coming]).toEqual([
        { progress: [], next: [], waiting: [], blocked: [], done: [] },
        { today: await day(), sprints: [], releases: [], requests: [] },
      ]);
    });

    it('leaves out an archived project’s work and strip whole', async () => {
      const work = await deliveryIssue(f, 'DPF', 'Dock 9 shutter motor');
      await assign(work, tom);
      const sprint = await pastSprint(f, {
        number: 1,
        start: await day(-1),
        end: await day(8),
        project: await projectId('DPF'),
      });
      await inSprint(work, sprint.id);
      await planRelease('DPF', await day(4), [work]);
      const before = await forYou(f.app, tom);
      expect(workGroupOf(before, work.key)).toBe('next');
      expect(comingOf(before, 'DPF')).toEqual({
        sprints: [expect.objectContaining({ name: 'Sprint 1' })],
        releases: [expect.objectContaining({ mine: [{ key: work.key }] })],
      });
      await as(f.anna)
        .post('/projects/DPF/archive', { version: await configVersion('DPF') })
        .expect(200);
      const archived = await forYou(f.app, tom);
      expect(leaksIn(archived, ['DPF', 'Depot floor', 'Dock 9 shutter motor'], [])).toEqual([]);
      await as(f.anna)
        .post('/projects/DPF/unarchive', { version: await configVersion('DPF') })
        .expect(200);
    });

    it('leaves out a deleted issue: no row, no block, never in my work', async () => {
      const gone = await createIssue(f, { title: 'Spare key cabinet', assigneeId: tom.userId });
      const finished = await createIssue(f, {
        title: 'Spare key labels',
        assigneeId: tom.userId,
      });
      await moveTo(f.app, f.anna, finished.key, 'Done');
      const held = await createIssue(f, { title: 'Spare key log', assigneeId: tom.userId });
      const blocker = await createIssue(f, { title: 'Spare key policy', assigneeId: jan.userId });
      await as(f.anna)
        .post(`/issues/${held.key}/links`, { as: 'blocked_by', other: blocker.key })
        .expect(201);
      await settle(tom, gone, finished, held);
      const before = await forYou(f.app, tom);
      expect([gone, finished, held].map((i) => workGroupOf(before, i.key))).toEqual([
        'next',
        'done',
        'blocked',
      ]);
      expect(workRowOf(before, held.key)?.stands).toMatchObject({
        kind: 'blocked',
        blocker: { key: blocker.key },
      });
      for (const issue of [gone, finished, blocker])
        await as(f.anna).delete(`/issues/${issue.key}`).expect(204);
      const after = await forYou(f.app, tom);
      expect(
        leaksIn(after, ['Spare key cabinet', 'Spare key labels', 'Spare key policy'], []),
      ).toEqual([]);
      expect([gone, finished].map((i) => workGroupOf(after, i.key))).toEqual([null, null]);
      expect(workGroupOf(after, held.key)).toBe('next');
      expect(workRowOf(after, held.key)?.stands).toBeNull();
    });

    it('never counts or names a blocker in a project the reader cannot read: the issue falls to its own group', async () => {
      const held = await createIssue(f, { title: 'Night gate rota', assigneeId: tom.userId });
      await settle(tom, held);
      const hiddenBlocker = await dispatchIssue('Night driver contracts');
      const blockedBy = (blocker: Issue) =>
        as(f.anna)
          .post(`/issues/${held.key}/links`, { as: 'blocked_by', other: blocker.key })
          .expect(201);
      await blockedBy(hiddenBlocker);
      const alone = await forYou(f.app, tom);
      expect(workGroupOf(alone, held.key)).toBe('next');
      expect(workRowOf(alone, held.key)?.stands).toBeNull();
      expect(leaksIn(alone, hidden, [])).toEqual([]);
      // A readable blocker blocks it, by itself: the hidden one is neither named nor counted.
      const blocker = await createIssue(f, { title: 'Night gate lights', assigneeId: jan.userId });
      await blockedBy(blocker);
      const both = await forYou(f.app, tom);
      expect(workRowOf(both, held.key)?.stands).toMatchObject({
        kind: 'blocked',
        blocker: { key: blocker.key },
        more: false,
      });
      expect(leaksIn(both, hidden, [])).toEqual([]);
    });

    it('never makes an idea wait on, or names, delivering work in a project the reader cannot read', async () => {
      const idea = await putIdea(f, 'Drivers see the dock queue', tom);
      await change(f.app, f.anna, idea.key, { assigneeId: tom.userId });
      await settle(tom, idea);
      const hiddenWork = await dispatchIssue('Dock queue feed');
      const deliveredBy = (work: Issue) =>
        as(f.anna)
          .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
          .expect(201);
      await deliveredBy(hiddenWork);
      const alone = await forYou(f.app, tom);
      expect(workGroupOf(alone, idea.key)).toBe('next');
      expect(workRowOf(alone, idea.key)?.stands).toBeNull();
      expect(leaksIn(alone, hidden, [])).toEqual([]);
      const visibleWork = await deliveryIssue(f, 'DPF', 'Dock queue screen');
      await deliveredBy(visibleWork);
      const both = await forYou(f.app, tom);
      expect(workGroupOf(both, idea.key)).toBe('waiting');
      expect(workRowOf(both, idea.key)?.stands).toEqual({
        kind: 'built',
        project: 'Depot floor',
        key: visibleWork.key,
        assignee: null,
        more: false,
      });
      expect(leaksIn(both, hidden, [])).toEqual([]);
    });

    it('gives no fact from a pull request of a repository the project no longer uses', async () => {
      const ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
      const repositories = async (repositoryIds: string[]) => {
        const { version } = codeProjectSchema.parse(
          (await as(f.anna).get('/projects/DPF/code').expect(200)).body,
        );
        await as(f.anna)
          .put('/projects/DPF/code/repositories', { version, repositoryIds })
          .expect(200);
      };
      await repositories([ids.get(DISPATCH_WEB.id)!]);
      const work = await deliveryIssue(f, 'DPF', 'Dock sensor calibration');
      await assign(work, tom);
      await moveTo(f.app, f.anna, work.key, 'In progress');
      await sendWebhook(
        f.app,
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 4711,
          title: `${work.key} Calibrate the dock sensors`,
          head: 'feature/dock-sensor-calibration',
          reviewers: ['jan-s'],
        }),
      ).expect(200);
      const used = await forYou(f.app, tom);
      expect(workGroupOf(used, work.key)).toBe('waiting');
      expect(workRowOf(used, work.key)?.stands).toMatchObject({ kind: 'review', number: 4711 });
      await repositories([]);
      const unused = await forYou(f.app, tom);
      expect(workGroupOf(unused, work.key)).toBe('progress');
      // No review, and no "no pull request yet" either: the project uses no repository now.
      expect(workRowOf(unused, work.key)?.stands).toBeNull();
      expect(leaksIn(unused, ['jan-s', 'dispatch-web'], [4711])).toEqual([]);
    });

    it('answers get_for_you, with a token limited to projects, the work and strip of those projects only', async () => {
      const fleetWork = await createIssue(
        f,
        { title: 'Yard scale display', assigneeId: jan.userId },
        jan,
      );
      const depotWork = await deliveryIssue(f, 'DPF', 'Dock 2 scale display');
      await assign(depotWork, jan);
      const release = await planRelease('DPF', await day(6), [depotWork]);
      const session = await sessionAccess(jan.userId);
      const all = await f.app.get(ForYouService).read(session, {});
      expect(workGroupOf(all, depotWork.key)).toBe('next');
      expect(comingOf(all, 'DPF').releases).toEqual([expect.objectContaining({ name: release })]);
      const token = await tokenFor(f.app, jan, { projectIds: [f.fleet.id] });
      for (const era of ERAS) {
        const mcp = await mcpClient(f.app, token.secret, era);
        try {
          const read = await callTool(mcp, 'get_for_you');
          expect(read.isError).toBe(false);
          // Jan's own Fleet work is said, in the text and the structured work.
          expect(read.text).toContain(`${fleetWork.key} Yard scale display: To do since`);
          expect(JSON.stringify(read.structured?.['work'])).toContain(fleetWork.key);
          expect(leaksIn(read, ['DPF', 'Depot floor', 'Dock 2 scale display'], [])).toEqual([]);
        } finally {
          await mcp.close();
        }
      }
      const caller: Caller = {
        ...session.caller,
        via: 'mcp',
        credential: {
          kind: 'token',
          id: '019aa0c0-0000-7000-8000-0000000000c1',
          scope: 'issues:read',
          projectIds: [f.fleet.id],
        },
      };
      const limited = await f.app.get(ForYouService).read(
        {
          caller,
          bindings: session.bindings,
          ability: defineAbilityFor(caller, session.bindings),
        },
        {},
      );
      expect(workGroupOf(limited, fleetWork.key)).toBe('next');
      expect(leaksIn(limited, ['DPF', 'Depot floor', 'Dock 2 scale display'], [])).toEqual([]);
    });

    it('never lights the probe with my work or the strip alone', async () => {
      const maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
      expect(await probe(f.app, maja)).toBe(false);
      const own = await createIssue(
        f,
        { title: 'Tyre pressure log', assigneeId: maja.userId },
        maja,
      );
      const sprint = await pastSprint(f, { number: 1, start: await day(-1), end: await day(6) });
      await inSprint(own, sprint.id);
      // Her own plan, stored as Maja: no one else's act on her issue.
      const release = await planRelease('FLT', await day(3), []);
      await rows(sql`insert into code_release_issue (release_id, issue_id, added, added_by)
        select r.id, ${own.id}::uuid, 'planned', ${maja.userId}::uuid from code_release r
        where r.project_id = ${f.fleet.id}::uuid and r.name = ${release}`);
      const read = await forYou(f.app, maja);
      expect(workGroupOf(read, own.key)).toBe('next');
      expect(comingOf(read, 'FLT')).toEqual({
        sprints: [expect.objectContaining({ name: 'Sprint 1' })],
        releases: [expect.objectContaining({ mine: [{ key: own.key }] })],
      });
      expect([read.needs, read.follow]).toEqual([[], []]);
      expect(await probe(f.app, maja)).toBe(false);
    });
  });
});
