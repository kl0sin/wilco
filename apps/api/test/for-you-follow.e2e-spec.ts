import { type Follow, followSchema, mentionForm } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import {
  change,
  comment,
  forYou,
  lookAt,
  moveTo,
  opened,
  reached,
  rowOf,
} from './support/for-you.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard, startIdeasOf } from './support/ideas.js';

// Following (design "Following", "Involvement"; plan task 3.1): GET and PUT /issues/:key/follow answer whether and why by the read's own rule, a hand stop holds through the person's own later acts and never silences Needs you, a hand follow brings an issue's moves under On what you follow. Live rows throughout; the horizon is the design's.
describe('Following', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  const as = (who: Person) => client(f.app, who);
  const create = (body: object, who: Person = f.anna) => createIssue(f, body, who);
  const followOf = async (who: Person, key: string): Promise<Follow> =>
    followSchema.parse((await as(who).get(`/issues/${key}/follow`).expect(200)).body);
  const put = async (who: Person, key: string, state: string): Promise<Follow> =>
    followSchema.parse((await as(who).put(`/issues/${key}/follow`, { state }).expect(200)).body);
  const hand = async (who: Person, key: string) =>
    (
      await rows(sql<{ state: string }>`
        select h.state from issue_follow h join issue i on i.id = h.issue_id
        join project p on p.id = i.project_id
        where h.user_id = ${who.userId}::uuid and p.key || '-' || i.number = ${key}`)
    ).map((row) => row.state);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await startBoard(f);
  });
  afterAll(() => f?.app.close());

  it('answers each reason a person follows by default, and none', async () => {
    const given = await create({ title: 'Dock 2 scanner pairing', assigneeId: tom.userId });
    const reported = await create({ title: 'Yard map is upside down' }, tom);
    const written = await create({ title: 'Pallet weights in pounds' });
    await comment(f.app, tom, written.key, 'Kilograms, please.');
    const deleted = await create({ title: 'Gate log rotates too early' });
    const said = await comment(f.app, tom, deleted.key, 'Logged at 05:00.');
    await as(tom).delete(`/comments/${said}`).expect(204);
    const none = await create({ title: 'Forklift charging rota' });

    expect(await followOf(tom, given.key)).toEqual({
      following: true,
      why: 'assigned',
      hand: null,
      waiting: null,
    });
    expect((await followOf(tom, reported.key)).why).toBe('reported');
    expect((await followOf(tom, written.key)).why).toBe('wrote');
    // A writer of a comment since deleted still wrote on it.
    expect((await followOf(tom, deleted.key)).why).toBe('wrote');
    expect(await followOf(tom, none.key)).toEqual({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    // The first reason of the table wins: the assignee who also reported it is assigned.
    const both = await create({ title: 'Label printer jams', assigneeId: tom.userId }, tom);
    expect((await followOf(tom, both.key)).why).toBe('assigned');
  });

  it('says own and raised on an idea of any Ideas project, the organisation’s or a project’s own', async () => {
    const idea = await putIdea(f, 'Night shift handover in the app');
    expect((await followOf(f.anna, idea.key)).why).toBe('raised');
    await change(f.app, f.anna, idea.key, { assigneeId: tom.userId });
    expect((await followOf(tom, idea.key)).why).toBe('owner');

    const own = await startIdeasOf(f, 'FLT');
    const local = (
      await as(f.anna).post(`/projects/${own}/issues`, { title: 'Fleet fuel cards' }).expect(201)
    ).body as { key: string };
    expect((await followOf(f.anna, local.key)).why).toBe('raised');
    await change(f.app, f.anna, local.key, { assigneeId: tom.userId });
    expect((await followOf(tom, local.key)).why).toBe('owner');
    expect((await followOf(jan, local.key)).why).toBeNull();
  });

  it('follows by hand, stops, and takes the choice back with default', async () => {
    const issue = await create({ title: 'Cold store door alarm' });
    expect(await put(jan, issue.key, 'follow')).toEqual({
      following: true,
      why: 'chosen',
      hand: 'follow',
      waiting: null,
    });
    expect(await hand(jan, issue.key)).toEqual(['follow']);
    expect(await followOf(jan, issue.key)).toEqual({
      following: true,
      why: 'chosen',
      hand: 'follow',
      waiting: null,
    });
    expect(await put(jan, issue.key, 'stop')).toEqual({
      following: false,
      why: null,
      hand: 'stop',
      waiting: null,
    });
    expect(await hand(jan, issue.key)).toEqual(['stop']);
    expect(await put(jan, issue.key, 'default')).toEqual({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    expect(await hand(jan, issue.key)).toEqual([]);
    // Twice is the same answer; an unknown state is refused.
    expect((await put(jan, issue.key, 'default')).following).toBe(false);
    await as(jan).put(`/issues/${issue.key}/follow`, { state: 'mute' }).expect(422);
  });

  it('brings a hand-followed issue’s moves under On what you follow, and a stop takes them away', async () => {
    const issue = await create({ title: 'Loading bay lights' });
    await lookAt(f.app, jan);
    await moveTo(f.app, f.piotr, issue.key, 'In progress');
    expect(await reached(f.app, jan, issue.key)).toBeNull();
    await put(jan, issue.key, 'follow');
    expect(await reached(f.app, jan, issue.key)).toEqual(['follow', ['moved']]);
    await put(jan, issue.key, 'stop');
    expect(await reached(f.app, jan, issue.key)).toBeNull();
  });

  it('holds a stop through the person’s own later comment, and never silences Needs you', async () => {
    const mine = await create({ title: 'Route sheet prints the old depot' }, tom);
    await put(tom, mine.key, 'stop');
    expect((await followOf(tom, mine.key)).following).toBe(false);
    await comment(f.app, tom, mine.key, 'Still seeing it on Mondays.');
    await moveTo(f.app, f.piotr, mine.key, 'In progress');
    expect((await followOf(tom, mine.key)).following).toBe(false);
    expect(await reached(f.app, tom, mine.key)).toBeNull();

    // Given to him and answered: that needs him, stop or not.
    await change(f.app, f.piotr, mine.key, { assigneeId: tom.userId });
    await comment(f.app, f.piotr, mine.key, 'Can you check the Monday batch?');
    expect(await reached(f.app, tom, mine.key)).toEqual(['needs', ['assigned_you', 'answered']]);
    expect((await followOf(tom, mine.key)).following).toBe(false);
  });

  it('hears an issue taken off the person once, then does not follow it', async () => {
    const taken = await create({ title: 'Tyre pressure log', assigneeId: jan.userId });
    await opened(f.app, jan, taken.key);
    await lookAt(f.app, jan);
    expect((await followOf(jan, taken.key)).why).toBe('assigned');
    await change(f.app, f.piotr, taken.key, { assigneeId: tom.userId });
    expect(await followOf(jan, taken.key)).toEqual({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    expect(await reached(f.app, jan, taken.key)).toEqual(['follow', ['took_off_you']]);
    await lookAt(f.app, jan);
    await moveTo(f.app, f.piotr, taken.key, 'In progress');
    expect(rowOf(await forYou(f.app, jan), taken.key)).toBeNull();
  });

  it('does not follow an issue resolved before the horizon by default, but a hand follow holds', async () => {
    const old = await create({ title: 'Winter grit order' }, jan);
    await rows(
      sql`update issue set resolved_at = now() - interval '43 days' where id = ${old.id}::uuid`,
    );
    expect(await followOf(jan, old.key)).toEqual({
      following: false,
      why: null,
      hand: null,
      waiting: null,
    });
    const given = await create({ title: 'Salt spreader repair', assigneeId: jan.userId }, tom);
    await rows(
      sql`update issue set resolved_at = now() - interval '43 days' where id = ${given.id}::uuid`,
    );
    expect((await followOf(jan, given.key)).following).toBe(false);
    await lookAt(f.app, jan);
    await change(f.app, f.piotr, old.key, { priority: 'high' });
    expect(await reached(f.app, jan, old.key)).toBeNull();
    expect((await put(jan, old.key, 'follow')).why).toBe('chosen');
    expect(await reached(f.app, jan, old.key)).toEqual(['follow', ['changed']]);
  });

  it('answers the stored hand choice, so a stop with no default reason left survives F and its Undo', async () => {
    const issue = await create({ title: 'Reefer unit 4 temperature log', assigneeId: jan.userId });
    await opened(f.app, jan, issue.key);
    await lookAt(f.app, jan);
    await put(jan, issue.key, 'stop');
    // A stop silences the issue being taken off him too.
    await change(f.app, f.piotr, issue.key, { assigneeId: tom.userId });
    expect(await reached(f.app, jan, issue.key)).toBeNull();
    const before = await followOf(jan, issue.key);
    expect(before).toEqual({ following: false, why: null, hand: 'stop', waiting: null });
    expect((await put(jan, issue.key, 'follow')).why).toBe('chosen');
    // Undo puts back exactly the stored choice: the stop, not the default.
    await put(jan, issue.key, before.hand ?? 'default');
    await comment(f.app, jan, issue.key, 'Logged at 06:00.');
    expect((await followOf(jan, issue.key)).following).toBe(false);
  });

  it('puts a default reason before a hand follow, and keeps the hand follow through a stop and its Undo', async () => {
    const issue = await create({ title: 'Dock 5 shutter sensor', assigneeId: jan.userId });
    const before = await put(jan, issue.key, 'follow');
    expect(before).toEqual({ following: true, why: 'assigned', hand: 'follow', waiting: null });
    expect(await put(jan, issue.key, 'stop')).toEqual({
      following: false,
      why: null,
      hand: 'stop',
      waiting: null,
    });
    await put(jan, issue.key, before.hand ?? 'default');
    await change(f.app, f.piotr, issue.key, { assigneeId: tom.userId });
    expect(await followOf(jan, issue.key)).toEqual({
      following: true,
      why: 'chosen',
      hand: 'follow',
      waiting: null,
    });
  });

  it('answers a hidden, missing or deleted issue as missing, and writes nothing for it', async () => {
    await as(f.anna)
      .post('/projects', {
        key: 'DSP',
        name: 'Dispatch',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as(f.anna).put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' }).expect(200);
    const secret = (
      await as(f.anna).post('/projects/DSP/issues', { title: 'Night depot keys' }).expect(201)
    ).body as { key: string };
    await put(jan, secret.key, 'follow');
    await as(f.anna).delete(`/projects/DSP/members/${jan.userId}`).expect(204);
    const count = async () =>
      (await one(sql<{ n: number }>`select count(*)::int as n from issue_follow`)).n;
    const before = await count();
    for (const [method, body] of [
      ['get', undefined],
      ['put', { state: 'stop' }],
    ] as const) {
      const send = (key: string) =>
        method === 'get'
          ? as(jan).get(`/issues/${key}/follow`)
          : as(jan).put(`/issues/${key}/follow`, body);
      const [hidden, missing] = [await send(secret.key), await send('DSP-999')];
      expect([hidden.status, hidden.body]).toEqual([missing.status, missing.body]);
      expect(hidden.status).toBe(404);
    }
    expect(await count()).toBe(before);
    // His hand follow is still stored, and reaches nothing he cannot read.
    expect(JSON.stringify(await forYou(f.app, jan))).not.toContain('DSP');

    const gone = await create({ title: 'Spare dock key' });
    await as(f.anna).delete(`/issues/${gone.key}`).expect(204);
    await as(f.anna).get(`/issues/${gone.key}/follow`).expect(404);
    await as(f.anna).put(`/issues/${gone.key}/follow`, { state: 'follow' }).expect(404);
  });
});

// The follow read's mention (plan task 4c.1): "you were mentioned" from issue_mention, and `waiting` from the read's own pending rule (rule (c)).
describe('Following a mention', () => {
  let f: Fleet;
  let maja: Person;
  const as = (who: Person) => client(f.app, who);
  const followOf = async (who: Person, key: string): Promise<Follow> =>
    followSchema.parse((await as(who).get(`/issues/${key}/follow`).expect(200)).body);
  const ask = (key: string) =>
    comment(f.app, f.piotr, key, `${mentionForm(maja.userId, 'Maja W.')} can you check?`);

  beforeAll(async () => {
    f = await startFleet();
    maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
  });
  afterAll(() => f?.app.close());

  it('rule (c): follows a mentioned issue and names the waiting comment until it is answered', async () => {
    const asked = await createIssue(f, { title: 'Dock 7 shutter sticks' });
    const id = await ask(asked.key);
    const read = rowOf(await forYou(f.app, maja), asked.key)?.item;
    expect(await followOf(maja, asked.key)).toEqual({
      following: true,
      why: 'mentioned',
      hand: null,
      waiting: { commentId: id, since: read?.waits?.since },
    });
    await comment(f.app, maja, asked.key, 'Oiled it.');
    // Now she wrote on it, which the table names first; nothing waits.
    expect(await followOf(maja, asked.key)).toMatchObject({ why: 'wrote', waiting: null });
  });

  it('rule (c): names no waiting comment once released, nor for a deleted comment or a description', async () => {
    const released = await createIssue(f, { title: 'Dock 8 shutter sticks' });
    await ask(released.key);
    await as(maja).post(`/issues/${released.key}/release`).expect(200);
    const deleted = await createIssue(f, { title: 'Dock 9 shutter sticks' });
    await as(f.piotr)
      .delete(`/comments/${await ask(deleted.key)}`)
      .expect(204);
    const described = await createIssue(
      f,
      { title: 'Dock 10 shutter', description: `${mentionForm(maja.userId, 'Maja W.')} ok?` },
      f.piotr,
    );
    for (const issue of [released, deleted, described])
      expect(await followOf(maja, issue.key)).toMatchObject({ why: 'mentioned', waiting: null });
  });
});
