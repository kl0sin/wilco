import { type Comment, activityPageSchema, commentSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { eventRows, one, rows } from './support/db.js';
import { TEST_ORIGIN } from './support/env.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';

// The comment routes through /api/v1 with sessions (comments plan, task 1.7, "The rest").
describe('comments over /api/v1', () => {
  let f: Fleet;
  let jan: Person;
  let issues: Record<string, string>;
  const as = (who: Person) => client(f.app, who);
  const added = async (who: Person, key: string, body: object): Promise<Comment> =>
    commentSchema.parse((await as(who).post(`/issues/${key}/comments`, body).expect(201)).body);
  const commentEvents = (commentId: string) =>
    rows(
      sql<{
        kind: string;
      }>`select * from issue_event where comment_id = ${commentId}::uuid order by id`,
    );
  const stored = (commentId: string) =>
    one(
      sql<{
        body: string;
        version: number;
        edited_at: Date | null;
        deleted_at: Date | null;
        deleted_by: string | null;
      }>`
        select body, version, edited_at, deleted_at, deleted_by from issue_comment where id = ${commentId}::uuid`,
    );
  const configVersion = async (key: string) =>
    (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body.project
      .configVersion as number;
  const archive = async (key: string) =>
    as(f.anna)
      .post(`/projects/${key}/archive`, { version: await configVersion(key) })
      .expect(200);
  const unarchive = async (key: string) =>
    as(f.anna)
      .post(`/projects/${key}/unarchive`, { version: await configVersion(key) })
      .expect(200);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'simple',
        visibility: 'private',
      })
      .expect(201);
    issues = {};
    for (const key of ['DSP', 'DSP', 'DPF']) {
      const issue = (
        await as(f.anna)
          .post(`/projects/${key}/issues`, { title: 'Route sheet prints twice' })
          .expect(201)
      ).body as { id: string; key: string };
      issues[issue.key] = issue.id;
    }
  });

  it('writes exactly one event per command, of its kind, with the comment, the caller and nothing else', async () => {
    const response = await as(f.piotr)
      .post('/issues/DSP-1/comments', { body: 'Printer queue holds two jobs.' })
      .expect(201);
    const comment = commentSchema.parse(response.body);
    expect(comment).toMatchObject({
      issueKey: 'DSP-1',
      author: { id: f.piotr.userId, name: 'Piotr' },
      via: 'web',
      clientName: null,
      body: 'Printer queue holds two jobs.',
      version: 1,
      editedAt: null,
      deleted: null,
    });
    const edit = await as(f.piotr)
      .patch(`/comments/${comment.id}`, { body: 'Printer queue holds three jobs.', version: 1 })
      .expect(200);
    const gone = await as(f.piotr).delete(`/comments/${comment.id}`).expect(204);
    const events = await commentEvents(comment.id);
    expect(events.map((e) => e.kind)).toEqual(['commented', 'comment_edited', 'comment_deleted']);
    const requests = [response, edit, gone].map((r) => r.headers['x-request-id']);
    events.forEach((event, n) =>
      expect(event).toMatchObject({
        issue_id: issues['DSP-1'],
        comment_id: comment.id,
        actor_kind: 'user',
        actor_id: f.piotr.userId,
        via: 'web',
        credential_kind: 'session',
        client_name: null,
        request_id: requests[n],
        field_key: null,
        old_value: null,
        new_value: null,
        old_display: null,
        new_display: null,
        meta: {},
        source: null,
      }),
    );
  });
  it('answers GET /comments/:id and the stream with no-store, and the writes without it', async () => {
    const comment = await added(f.piotr, 'DSP-1', { body: 'Cache check' });
    const read = await as(jan).get(`/comments/${comment.id}`).expect(200);
    expect(commentSchema.parse(read.body)).toEqual(comment);
    expect(read.headers['cache-control']).toBe('no-store');
    const stream = await as(jan).get('/issues/DSP-1/activity').expect(200);
    expect(stream.headers['cache-control']).toBe('no-store');
    expect(activityPageSchema.parse(stream.body).items[0]).toEqual({ type: 'comment', ...comment });
    const post = await as(f.piotr).post('/issues/DSP-1/comments', { body: 'x' }).expect(201);
    const patch = await as(f.piotr)
      .patch(`/comments/${comment.id}`, { body: 'y', version: 1 })
      .expect(200);
    const remove = await as(f.piotr).delete(`/comments/${comment.id}`).expect(204);
    for (const answer of [post, patch, remove])
      expect(answer.headers['cache-control']).toBe('no-store');
  });

  describe('a repeated add', () => {
    it('answers the stored comment with 200 for the same id and body, and writes nothing', async () => {
      const id = await uuidv7();
      const first = await added(f.piotr, 'DSP-1', { id, body: 'Twice sent' });
      const again = await as(f.piotr)
        .post('/issues/DSP-1/comments', { id: id.toUpperCase(), body: 'Twice sent' })
        .expect(200);
      expect(again.body).toEqual(first);
      expect(await commentEvents(id)).toHaveLength(1);
    });
    it('refuses another body, another issue, another author and an issue id with 409 id_conflict, and changes nothing', async () => {
      const id = await uuidv7();
      await added(f.piotr, 'DSP-1', { id, body: 'Kept as sent' });
      const conflict = {
        statusCode: 409,
        code: 'id_conflict',
        message: 'This id is already used.',
      };
      await as(f.piotr)
        .post('/issues/DSP-1/comments', { id, body: 'Other text' })
        .expect(409, conflict);
      await as(f.piotr)
        .post('/issues/DSP-2/comments', { id, body: 'Kept as sent' })
        .expect(409, conflict);
      await as(jan)
        .post('/issues/DSP-1/comments', { id, body: 'Kept as sent' })
        .expect(409, conflict);
      await as(f.piotr)
        .post('/issues/DSP-1/comments', { id: issues['DSP-2'], body: 'Kept as sent' })
        .expect(409, conflict);
      expect(await stored(id)).toMatchObject({ body: 'Kept as sent', version: 1 });
      expect(await commentEvents(id)).toHaveLength(1);
      expect(
        await rows(sql`select 1 from issue_comment where id = ${issues['DSP-2']}::uuid`),
      ).toEqual([]);
    });
    it('refuses the same id and body after a delete with 409 id_conflict', async () => {
      const id = await uuidv7();
      await added(f.piotr, 'DSP-1', { id, body: 'Then deleted' });
      await as(f.piotr).delete(`/comments/${id}`).expect(204);
      await as(f.piotr)
        .post('/issues/DSP-1/comments', { id, body: 'Then deleted' })
        .expect(409, { statusCode: 409, code: 'id_conflict', message: 'This id is already used.' });
    });
  });

  describe('an archived project', () => {
    it('gives an add retried after the archive its comment, answers a repeated delete 204, and refuses anything new with 409', async () => {
      const id = await uuidv7();
      const comment = await added(f.piotr, 'DSP-1', { id, body: 'Sent before the archive' });
      const doomed = await added(f.piotr, 'DSP-1', { body: 'Deleted before the archive' });
      await as(f.piotr).delete(`/comments/${doomed.id}`).expect(204);
      const live = await added(f.piotr, 'DSP-1', { body: 'Still here' });
      await archive('DSP');
      try {
        const before = (await eventRows(issues['DSP-1'])).length;
        const again = await as(f.piotr)
          .post('/issues/DSP-1/comments', { id, body: 'Sent before the archive' })
          .expect(200);
        expect(again.body).toEqual(comment);
        await as(f.piotr).delete(`/comments/${doomed.id}`).expect(204);
        const archived = {
          statusCode: 409,
          code: 'project_archived',
          message: 'This project is archived.',
        };
        await as(f.piotr).post('/issues/DSP-1/comments', { body: 'New' }).expect(409, archived);
        await as(f.piotr)
          .patch(`/comments/${live.id}`, { body: 'Changed', version: 1 })
          .expect(409, archived);
        await as(f.piotr).delete(`/comments/${live.id}`).expect(409, archived);
        await as(jan).get(`/comments/${live.id}`).expect(200);
        await as(jan).get('/issues/DSP-1/activity').expect(200);
        expect((await eventRows(issues['DSP-1'])).length).toBe(before);
      } finally {
        await unarchive('DSP');
      }
    });
  });

  it("refuses a non-author Member's delete of a deleted comment with 403, recorded", async () => {
    const comment = await added(f.piotr, 'DSP-1', { body: 'Gone soon' });
    await as(f.piotr).delete(`/comments/${comment.id}`).expect(204);
    await as(f.piotr).delete(`/comments/${comment.id}`).expect(204);
    await as(jan).delete(`/comments/${comment.id}`).expect(403);
    expect(
      (
        await rows(
          sql<{
            action: string;
          }>`select action from audit_log where details->>'commentId' = ${comment.id}`,
        )
      ).map((r) => r.action),
    ).toEqual(['comment_deleted']);
    expect((await commentEvents(comment.id)).map((e) => e.kind)).toEqual([
      'commented',
      'comment_deleted',
    ]);
  });

  describe('an edit', () => {
    it('answers 409 comment_deleted for a deleted comment', async () => {
      const comment = await added(f.piotr, 'DSP-1', { body: 'To be removed' });
      await as(f.piotr).delete(`/comments/${comment.id}`).expect(204);
      await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: 'Too late', version: 1 })
        .expect(409, {
          statusCode: 409,
          code: 'comment_deleted',
          message: 'This comment was deleted.',
        });
    });
    it('answers a stale version with 409 version_conflict and the current version, and changes nothing', async () => {
      const comment = await added(f.piotr, 'DSP-1', { body: 'First' });
      await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: 'Second', version: 1 })
        .expect(200);
      await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: 'Third', version: 1 })
        .expect(409, {
          statusCode: 409,
          code: 'version_conflict',
          message: 'This comment has changed since you loaded it.',
          version: 2,
        });
      expect(await stored(comment.id)).toMatchObject({ body: 'Second', version: 2 });
    });
    it('answers an identical body unchanged, with no event and the same version', async () => {
      const comment = await added(f.piotr, 'DSP-1', { body: 'Same' });
      const answer = await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: 'Same', version: 1 })
        .expect(200);
      expect(answer.body).toEqual(comment);
      expect(await commentEvents(comment.id)).toHaveLength(1);
    });
    it('bumps the version and edited_at once', async () => {
      const comment = await added(f.piotr, 'DSP-1', { body: 'One' });
      const edited = commentSchema.parse(
        (
          await as(f.piotr)
            .patch(`/comments/${comment.id}`, { body: 'Two', version: 1 })
            .expect(200)
        ).body,
      );
      expect(edited).toMatchObject({ body: 'Two', version: 2 });
      expect(edited.editedAt).not.toBeNull();
      const row = await stored(comment.id);
      expect(row.version).toBe(2);
      expect(row.edited_at?.toISOString()).toBe(edited.editedAt);
    });
  });

  describe('bodies', () => {
    it('keeps 50,000 characters and Windows line endings as sent', async () => {
      const long = 'x'.repeat(50_000);
      const comment = await added(f.piotr, 'DSP-1', { body: long });
      expect((await as(jan).get(`/comments/${comment.id}`).expect(200)).body.body).toBe(long);
      const crlf = '\r\n\r\nFirst line\r\nSecond line\r\n\r\n';
      const kept = await added(f.piotr, 'DSP-1', { body: crlf });
      expect(kept.body).toBe(crlf);
      expect((await stored(kept.id)).body).toBe(crlf);
    });
    it('refuses 50,001 characters and a blank body with 422 naming the field', async () => {
      const before = (await eventRows()).length;
      await as(f.piotr)
        .post('/issues/DSP-1/comments', { body: 'x'.repeat(50_001) })
        .expect(422, {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { body: 'too_big' },
        });
      await as(f.piotr)
        .post('/issues/DSP-1/comments', { body: ' \n\t ' })
        .expect(422, {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { body: 'custom' },
        });
      expect((await eventRows()).length).toBe(before);
    });
    // The edit's body is checked by the comment's own rule once the comment is read (Ideas design, "The body"): a blank edit of a comment is the same 422 as before, and of a made-up id the made-up id's 404.
    it('checks an edit’s body after the comment is read: a blank body 422 on a comment, the 404 on a made-up id, nothing written', async () => {
      const comment = await added(f.piotr, 'DSP-1', { body: 'Gate camera fitted.' });
      const before = (await eventRows()).length;
      await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: ' \n\t ', version: 1 })
        .expect(422, {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { body: 'custom' },
        });
      await as(f.piotr)
        .patch(`/comments/${comment.id}`, { body: 'x'.repeat(50_001), version: 1 })
        .expect(422);
      await as(f.piotr)
        .patch('/comments/019aa0c0-0000-7000-8000-00000000dead', { body: '', version: 1 })
        .expect(404);
      expect((await eventRows()).length).toBe(before);
      expect((await stored(comment.id)).body).toBe('Gate camera fitted.');
    });
    it('answers 50,000 three-byte characters with the JSON 413 and writes nothing (decision 23)', async () => {
      const before = await one(sql<{ n: number }>`select count(*)::int as n from issue_comment`);
      const response = await request(f.app.getHttpServer())
        .post('/api/v1/issues/DSP-1/comments')
        .set('Cookie', f.piotr.cookie)
        .set('Origin', TEST_ORIGIN)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ body: '語'.repeat(50_000) }))
        .expect(413);
      expect(response.body).toEqual({
        statusCode: 413,
        code: 'payload_too_large',
        message: 'Payload too large',
      });
      expect(await one(sql<{ n: number }>`select count(*)::int as n from issue_comment`)).toEqual(
        before,
      );
    });
  });

  describe('the stream query', () => {
    it('refuses an unknown show and cursor with through as 400 invalid_request, and a forged cursor as 400 invalid_cursor', async () => {
      await as(jan)
        .get('/issues/DSP-1/activity?show=everyone')
        .expect(400, { statusCode: 400, code: 'invalid_request', message: 'Invalid show.' });
      const id = await uuidv7();
      await as(jan)
        .get(`/issues/DSP-1/activity?cursor=abc&through=${id}`)
        .expect(400, { statusCode: 400, code: 'invalid_request', message: 'Invalid through.' });
      await as(jan).get('/issues/DSP-1/activity?cursor=abc').expect(400, {
        statusCode: 400,
        code: 'invalid_cursor',
        message: 'The cursor is not valid.',
      });
    });
    it("answers an outsider's through with 404 issue_not_found before the comment is looked at", async () => {
      const comment = await added(f.anna, 'DPF-1', { body: 'Inside Depot floor' });
      const notFound = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
      for (const through of [comment.id, 'not-a-comment'])
        await as(jan).get(`/issues/DPF-1/activity?through=${through}`).expect(404, notFound);
    });
    it('reads a show and through through the route', async () => {
      const comment = await added(jan, 'DSP-2', { body: 'Only one here' });
      const comments = activityPageSchema.parse(
        (await as(jan).get('/issues/DSP-2/activity?show=comments').expect(200)).body,
      );
      expect(comments.items).toEqual([{ type: 'comment', ...comment }]);
      const through = activityPageSchema.parse(
        (await as(jan).get(`/issues/DSP-2/activity?through=${comment.id}`).expect(200)).body,
      );
      expect(through.items[0]).toEqual({ type: 'comment', ...comment });
    });
  });

  it('keeps every comment with its author as the actor of its commented event, once', async () => {
    const odd = await rows(sql`
      select c.id from issue_comment c
      where (select count(*) from issue_event e where e.comment_id = c.id and e.kind = 'commented') <> 1
        or exists (select from issue_event e where e.comment_id = c.id and e.kind = 'commented' and e.actor_id <> c.author_id)`);
    expect(odd).toEqual([]);
    expect(
      (await one(sql<{ n: number }>`select count(*)::int as n from issue_comment`)).n,
    ).toBeGreaterThan(10);
  });
});
