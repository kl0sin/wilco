import {
  type Comment,
  commentSchema,
  type StatusUpdate,
  statusUpdateSchema,
  statusUpdatesSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import { newestUpdates } from '../src/issues/comment-rows.js';
import { signInAs } from './support/auth.js';
import { auditRows, one, rows } from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';

// Status updates (Ideas design, "Status updates"; plan task 1.6): a comment with a health, on ideas only, plain text, its retry, its edit by the update's rule, its delete as a comment's, the newest live one as the idea's health, and the reads that carry or leave them out. Anna K. is the Owner; Piotr and Jan S. are organisation Members put on the board; Maja W. is an organisation Member off the board.
describe('status updates', () => {
  let f: Fleet;
  let jan: Person;
  let maja: Person;
  const as = (who: Person) => client(f.app, who);
  const post = (who: Person, key: string, body: object) =>
    as(who).post(`/issues/${key}/updates`, body);
  const posted = async (who: Person, key: string, body: object): Promise<StatusUpdate> =>
    statusUpdateSchema.parse((await post(who, key, body).expect(201)).body);
  const updates = async (key: string, query = '', who: Person = maja) =>
    statusUpdatesSchema.parse(
      (await as(who).get(`/issues/${key}/updates${query}`).expect(200)).body,
    );
  const stored = (id: string) =>
    one(
      sql<{
        health: string | null;
        body: string;
        deleted_at: Date | null;
      }>`select health, body, deleted_at from issue_comment where id = ${id}::uuid`,
    );
  const newest = async (ideaId: string) =>
    (await newestUpdates(f.app.get(KYSELY), [ideaId])).get(ideaId);
  const versionOf = async (key: string) =>
    (await as(f.anna).get(`/issues/${key}`).expect(200)).body as {
      version: number;
      updatedAt: string;
    };

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    maja = await signInAs(f.app, 'maja@example.com', 'Maja W.');
    await startBoard(f);
    for (const who of [f.piotr, jan])
      await as(f.anna).put(`/projects/IDEA/members/${who.userId}`, { role: 'Member' }).expect(200);
    await startDelivery(f, 'DSP', 'Dispatch');
  });
  afterAll(() => f?.app.close());

  // The design's order: this case first.
  it('answers a retry of a health-only update deleted since with 409 id_conflict, never as a repeat', async () => {
    const idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    const id = await uuidv7();
    const first = await posted(jan, idea.key, { id, health: 'off_track' });
    expect(first).toMatchObject({ id, health: 'off_track', body: '' });
    await as(jan).delete(`/comments/${id}`).expect(204);
    await post(jan, idea.key, { id, health: 'off_track' })
      .expect(409)
      .expect({ statusCode: 409, code: 'id_conflict', message: 'This id is already used.' });
    await post(jan, idea.key, { id, health: 'off_track', body: '' }).expect(409);
    expect(await stored(id)).toMatchObject({ health: 'off_track', body: '' });
    expect((await stored(id)).deleted_at).not.toBeNull();
  });

  it('posts a health with a sentence or alone, as plain text trimmed, with one commented event and no change to the idea', async () => {
    const idea = await putIdea(f, 'Customers see a live arrival window');
    const before = await versionOf(idea.key);
    const answer = await post(jan, idea.key, {
      health: 'at_risk',
      body: '  Photos pile up **offline**;\r\nsigning works.  ',
    }).expect(201);
    const said = statusUpdateSchema.parse(answer.body);
    expect(said).toMatchObject({
      issueKey: idea.key,
      author: { id: jan.userId, name: 'Jan S.' },
      health: 'at_risk',
      body: 'Photos pile up **offline**;\r\nsigning works.',
      version: 1,
      editedAt: null,
      deleted: null,
      via: 'web',
    });
    const alone = await posted(f.piotr, idea.key, { health: 'on_track' });
    expect(alone.body).toBe('');
    expect(
      await rows(
        sql`select kind, actor_id from issue_event where comment_id in (${said.id}::uuid, ${alone.id}::uuid) order by id`,
      ),
    ).toEqual([
      { kind: 'commented', actor_id: jan.userId },
      { kind: 'commented', actor_id: f.piotr.userId },
    ]);
    expect(await versionOf(idea.key)).toEqual(before);
    // 2,000 characters after the trim, no more.
    await posted(jan, idea.key, { health: 'on_track', body: ` ${'x'.repeat(2000)} ` });
    const long = await post(jan, idea.key, { health: 'on_track', body: 'x'.repeat(2001) }).expect(
      422,
    );
    expect(long.body).toMatchObject({ code: 'validation_failed', fields: { body: 'too_big' } });
    for (const body of [{}, { health: 'green' }, { health: 'at_risk', body: 'x', version: 1 }])
      expect((await post(jan, idea.key, body).expect(422)).body.code).toBe('validation_failed');
  });

  it('answers a retry of a live update with the same health and body 200, anything else with that id 409', async () => {
    const idea = await putIdea(f, 'Weekly delivery summary for each customer');
    const other = await putIdea(f, 'Return labels print at the door');
    const id = await uuidv7();
    const first = await posted(jan, idea.key, { id, health: 'at_risk', body: 'Two depots wait.' });
    const again = await post(jan, idea.key, {
      id: id.toUpperCase(),
      health: 'at_risk',
      body: ' Two depots wait. ',
    }).expect(200);
    expect(statusUpdateSchema.parse(again.body)).toEqual(first);
    for (const [who, key, body] of [
      [jan, idea.key, { id, health: 'on_track', body: 'Two depots wait.' }],
      [jan, idea.key, { id, health: 'at_risk', body: 'Three depots wait.' }],
      [jan, other.key, { id, health: 'at_risk', body: 'Two depots wait.' }],
      [f.piotr, idea.key, { id, health: 'at_risk', body: 'Two depots wait.' }],
    ] as const)
      await post(who, key, body).expect(409).expect({
        statusCode: 409,
        code: 'id_conflict',
        message: 'This id is already used.',
      });
    // An update's id is not a comment's, and a comment's not an update's.
    await as(jan)
      .post(`/issues/${idea.key}/comments`, { id, body: 'Two depots wait.' })
      .expect(409);
    const commentId = await uuidv7();
    await as(jan)
      .post(`/issues/${idea.key}/comments`, { id: commentId, body: 'Asked the depots.' })
      .expect(201);
    await post(jan, idea.key, {
      id: commentId,
      health: 'on_track',
      body: 'Asked the depots.',
    }).expect(409);
    expect(await rows(sql`select 1 from issue_event where comment_id = ${id}::uuid`)).toHaveLength(
      1,
    );
  });

  it('takes updates on ideas only: 422 not_idea elsewhere, after the hidden 404 and the 403', async () => {
    const work = await deliveryIssue(f, 'DSP', 'Driver app works offline');
    await post(f.anna, work.key, { health: 'on_track' })
      .expect(422)
      .expect({
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { key: 'not_idea' },
      });
    await post(f.anna, 'DSP-9999', { health: 'on_track' }).expect(404);
    await post(f.anna, 'NOPE-1', { health: 'on_track' }).expect(404);
    expect(
      await rows(
        sql`select 1 from issue_comment where health is not null and issue_id = ${work.id}::uuid`,
      ),
    ).toEqual([]);
    expect((await updates(work.key)).items).toEqual([]);
  });

  it('lets everyone on the board post and refuses a reader off the board with 403, recorded, writing nothing', async () => {
    const idea = await putIdea(f, 'Shift handover in the app');
    const before = (await auditRows('comment_added')).length;
    await post(maja, idea.key, { health: 'at_risk', body: 'I think it slips.' })
      .expect(403)
      .expect({ statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' });
    expect(
      (await auditRows('comment_added')).slice(before).map((e) => [e.actor_id, e.outcome]),
    ).toEqual([[maja.userId, 'denied']]);
    expect((await updates(idea.key)).items).toEqual([]);
  });

  it('takes the newest live update by its commented event, not its id, and falls back when it is deleted', async () => {
    const idea = await putIdea(f, 'Booked vans skip the yard queue');
    expect(await newest(idea.id)).toBeUndefined();
    // The later id first: the order is the events', so the second post is the newest whatever its id.
    const [early, late] = [await uuidv7(), await uuidv7()];
    const a = await posted(jan, idea.key, { id: late, health: 'on_track', body: 'Camera fitted.' });
    const b = await posted(f.piotr, idea.key, { id: early, health: 'off_track' });
    expect(await newest(idea.id)).toEqual(b.id);
    await as(f.piotr).delete(`/comments/${b.id}`).expect(204);
    expect(await newest(idea.id)).toEqual(a.id);
    // A comment is never the health.
    await as(jan).post(`/issues/${idea.key}/comments`, { body: 'Gate opens at six.' }).expect(201);
    expect(await newest(idea.id)).toEqual(a.id);
    await as(f.anna).delete(`/comments/${a.id}`).expect(204);
    expect(await newest(idea.id)).toBeUndefined();
  });

  it('edits the sentence only, by the update’s rule after the update is read, and keeps the health', async () => {
    const idea = await putIdea(f, 'Fuel cards linked to the van');
    const said = await posted(jan, idea.key, { health: 'at_risk', body: 'Reader on order.' });
    const edit = (who: Person, body: string, version: number) =>
      as(who).patch(`/comments/${said.id}`, { body, version });
    const edited = commentSchema.parse(
      (await edit(jan, '  Reader fitted in two vans. ', 1).expect(200)).body,
    );
    expect(edited).toMatchObject({
      body: 'Reader fitted in two vans.',
      health: 'at_risk',
      version: 2,
    });
    expect(edited.editedAt).not.toBeNull();
    // '' is a health alone, as on the post.
    expect((await edit(jan, '', 2).expect(200)).body).toMatchObject({ body: '', version: 3 });
    const long = await edit(jan, 'x'.repeat(2001), 3).expect(422);
    expect(long.body).toMatchObject({ code: 'validation_failed', fields: { body: 'too_big' } });
    // Another person's update is not theirs to edit, Owner or not.
    await edit(f.anna, 'Anna rewrote it.', 3).expect(403);
    expect(await stored(said.id)).toMatchObject({ health: 'at_risk', body: '' });
    // A comment's edit keeps its own rule.
    const comment = commentSchema.parse(
      (
        await as(jan)
          .post(`/issues/${idea.key}/comments`, { body: 'Card list attached.' })
          .expect(201)
      ).body,
    );
    for (const body of ['', '   '])
      expect(
        (await as(jan).patch(`/comments/${comment.id}`, { body, version: 1 }).expect(422)).body,
      ).toMatchObject({ code: 'validation_failed', fields: { body: 'custom' } });
    await as(jan)
      .patch(`/comments/${comment.id}`, { body: 'x'.repeat(2001), version: 1 })
      .expect(200);
  });

  it('deletes as a comment: its writer or an Admin of the board, not another Member; the line keeps the health', async () => {
    const idea = await putIdea(f, 'Depot floor knows every pallet’s place');
    const [mine, theirs] = [
      await posted(jan, idea.key, { health: 'on_track', body: 'Bay labels printed.' }),
      await posted(f.piotr, idea.key, { health: 'at_risk', body: 'Scanner pairing drops.' }),
    ];
    await as(f.piotr).delete(`/comments/${mine.id}`).expect(403);
    await as(jan).delete(`/comments/${mine.id}`).expect(204);
    await as(f.anna).delete(`/comments/${theirs.id}`).expect(204);
    const gone = (await updates(idea.key)).items;
    expect(gone.map((u) => [u.id, u.health, u.body, u.deleted?.by.id])).toEqual([
      [theirs.id, 'at_risk', '', f.anna.userId],
      [mine.id, 'on_track', '', jan.userId],
    ]);
  });

  it('reads an idea’s updates newest first by event, deleted ones as their line, in pages, with no-store, and a hidden idea as 404', async () => {
    const idea = await putIdea(f, 'Drivers get the next stop by voice');
    const said: StatusUpdate[] = [];
    for (const [n, health] of (
      ['on_track', 'at_risk', 'on_track', 'off_track', 'on_track'] as const
    ).entries())
      said.push(await posted(n % 2 ? jan : f.piotr, idea.key, { health, body: `Week ${n + 1}.` }));
    await as(jan).post(`/issues/${idea.key}/comments`, { body: 'Not an update.' }).expect(201);
    await as(jan).delete(`/comments/${said[1]?.id}`).expect(204);
    const response = await as(maja).get(`/issues/${idea.key}/updates?limit=2`).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const first = statusUpdatesSchema.parse(response.body);
    expect(first.items.map((u) => u.body)).toEqual(['Week 5.', 'Week 4.']);
    const second = await updates(
      idea.key,
      `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
    );
    expect(second.items.map((u) => [u.body, u.deleted === null])).toEqual([
      ['Week 3.', true],
      ['', false],
    ]);
    const third = await updates(idea.key, `?cursor=${encodeURIComponent(second.nextCursor ?? '')}`);
    expect([third.items.map((u) => u.body), third.nextCursor]).toEqual([['Week 1.'], null]);
    expect((await updates(idea.key)).items.map((u) => u.id)).toEqual(
      [...said].reverse().map((u) => u.id),
    );
    for (const query of ['?limit=0', '?limit=51', '?show=comments', '?cursor=forged'])
      expect((await as(maja).get(`/issues/${idea.key}/updates${query}`)).status).toBe(400);
    await as(maja).get('/issues/IDEA-9999/updates').expect(404);
  });

  it('carries the health in Activity’s comment items, and leaves updates out of the comments view and live ones out of changes', async () => {
    const idea = await putIdea(f, 'Returns booked by the customer');
    const update = await posted(jan, idea.key, { health: 'at_risk', body: 'Courier API is late.' });
    const gone = await posted(jan, idea.key, { health: 'off_track' });
    await as(jan).delete(`/comments/${gone.id}`).expect(204);
    const comment = commentSchema.parse(
      (
        await as(jan)
          .post(`/issues/${idea.key}/comments`, { body: 'Courier called back.' })
          .expect(201)
      ).body,
    );
    const view = async (show: string) =>
      (
        (await as(maja).get(`/issues/${idea.key}/activity?show=${show}`).expect(200)).body as {
          items: (Comment & { type: string })[];
        }
      ).items
        .filter((item) => item.type === 'comment')
        .map((item) => [item.id, item.health]);
    expect(await view('everything')).toEqual([
      [comment.id, null],
      [gone.id, 'off_track'],
      [update.id, 'at_risk'],
    ]);
    expect(await view('comments')).toEqual([[comment.id, null]]);
    expect(await view('changes')).toEqual([[gone.id, 'off_track']]);
    expect(
      commentSchema.parse((await as(maja).get(`/comments/${update.id}`).expect(200)).body).health,
    ).toBe('at_risk');
  });
});
