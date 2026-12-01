import { type Issue, mentionForm } from '@wilco/contracts';
import { sql } from 'kysely';
import { defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import type { Caller } from '../src/access/caller.js';
import { ForYouService } from '../src/for-you/for-you.service.js';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { comment, forYou, moveTo, opened, probe, rowOf } from './support/for-you.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';
import { sessionAccess } from './support/links.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

// For you past the visibility rules (design "Constraints", the visibility invariant; plan task 1.4): nothing of a project the reader cannot read now, an archived project or a deleted issue reaches the read, the probe or `?project=`, by row, key, name, time or the probe's answer. Dispatch (DSP) is private to Anna K. and, for a while, Tom R.; Depot floor (DPF) and Fleet (FLT) are read by everyone.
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
});
