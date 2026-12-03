import type { Client } from '@modelcontextprotocol/client';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Comment, commentSchema, issueSchema, mentionForm } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { AppModule } from '../src/app.module.js';
import { configureApp, finishApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import type { DB } from '../src/db/db.types.js';
import { COMES_WITH, writeMentionRows } from '../src/issues/mention-rows.js';
import { signInAs } from './support/auth.js';
import { TEST_MIGRATION_URL, connect, one, rows } from './support/db.js';
import { testEnv } from './support/env.js';
import { type Fleet, createIssue, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// The rows of whom a text mentions (For you design, "Mentions", "On save, the server"; plan Task 4a.2): written in the text's own transaction, only for a person who reads the project now and is not the author, a description's only for the people a save adds; `source` decided by looking back at the author's assignment and move on the issue, in the same request or COMES_WITH before. The For you leak table takes "a mention of a non-reader writes no row" over in delivery 4c, when mentions are read.
describe('mention rows', () => {
  let f: Fleet;
  let jan: Person;
  let ewa: Person;
  let mcp: Client;

  type Row = { user_id: string; author_id: string; comment_id: string | null; source: string };
  const mentionRows = (issueId: string) =>
    rows(
      sql<Row>`select user_id, author_id, comment_id, source from issue_mention where issue_id = ${issueId}::uuid order by occurred_at, id`,
    );
  const named = (who: Person, label = 'someone') => mentionForm(who.userId, label);
  const comment = async (key: string, body: string, who: Person = f.anna): Promise<Comment> =>
    commentSchema.parse(
      (await client(f.app, who).post(`/issues/${key}/comments`, { body }).expect(201)).body,
    );

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    await one(
      sql`update "user" set disabled_at = now() where id = ${ewa.userId}::uuid returning id`,
    );
    await client(f.app, f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'simple',
        visibility: 'private',
      })
      .expect(201);
    mcp = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret,
      'modern',
    );
  });
  afterAll(async () => {
    await mcp.close();
    await f.app.close();
  });

  it('writes a row for each reader a comment names, and none for the author, a disabled person, an unknown id or a non-reader', async () => {
    const flt = await createIssue(f, { title: 'Route sheet prints twice' });
    const stranger = await uuidv7();
    const posted = await comment(
      flt.key,
      `${named(f.piotr, 'Piotr')} and ${named(jan)} ${named(jan)}, ${named(f.anna)}, ${named(ewa)}, [@Nobody](mention:user/${stranger}) and \`${named(f.piotr)}\``,
    );
    expect(await mentionRows(flt.id)).toEqual([
      {
        user_id: f.piotr.userId,
        author_id: f.anna.userId,
        comment_id: posted.id,
        source: 'comment',
      },
      { user_id: jan.userId, author_id: f.anna.userId, comment_id: posted.id, source: 'comment' },
    ]);
    // Depot floor is private: Piotr and Jan cannot read it, so a mention of them there is no row, and refuses nothing.
    const dpf = issueSchema.parse(
      (
        await client(f.app, f.anna)
          .post('/projects/DPF/issues', { title: 'Scanner drops reads' })
          .expect(201)
      ).body,
    );
    const hidden = await comment(dpf.key, `${named(f.piotr)} can you look?`);
    expect([hidden.body.includes(f.piotr.userId), await mentionRows(dpf.id)]).toEqual([true, []]);
  });

  it('writes nothing again for the same comment sent twice, and only the people an edit adds', async () => {
    const flt = await createIssue(f, { title: 'Tablet loses the route' });
    const id = await uuidv7();
    const body = `Ask ${named(f.piotr)}`;
    await client(f.app, f.anna).post(`/issues/${flt.key}/comments`, { id, body }).expect(201);
    await client(f.app, f.anna).post(`/issues/${flt.key}/comments`, { id, body }).expect(200);
    const edited = commentSchema.parse(
      (
        await client(f.app, f.anna)
          .patch(`/comments/${id}`, { version: 1, body: `${body} and ${named(jan)}` })
          .expect(200)
      ).body,
    );
    await client(f.app, f.anna)
      .patch(`/comments/${id}`, { version: edited.version, body: `${body} and ${named(jan)}` })
      .expect(200);
    expect((await mentionRows(flt.id)).map((row) => [row.user_id, row.comment_id])).toEqual([
      [f.piotr.userId, id],
      [jan.userId, id],
    ]);
  });

  it('writes a description’s rows only for the people a save adds: none again on a re-save, a new one when an undo puts a mention back', async () => {
    const flt = await createIssue(f, {
      title: 'Depot printer jams',
      description: `For ${named(f.piotr)}`,
    });
    const patch = async (description: string) => {
      const now = issueSchema.parse(
        (await client(f.app, f.anna).get(`/issues/${flt.key}`).expect(200)).body,
      );
      await client(f.app, f.anna)
        .patch(`/issues/${flt.key}`, { version: now.version, description })
        .expect(200);
    };
    await patch(`For ${named(f.piotr)}.`); // saved again with the same mention
    await patch(`For ${named(f.piotr)} and ${named(jan)}.`);
    await patch('For nobody.');
    await patch(`For ${named(f.piotr)} and ${named(jan)}.`); // the undo of the last save
    expect(
      (await mentionRows(flt.id)).map((row) => [row.user_id, row.source, row.comment_id]),
    ).toEqual([
      [f.piotr.userId, 'description', null],
      [jan.userId, 'description', null],
      [f.piotr.userId, 'description', null],
      [jan.userId, 'description', null],
    ]);
  });

  it('says with what a comment came: an assignment to that person, a move, or neither when the assignment came after', async () => {
    const flt = await createIssue(f, { title: 'Wrong depot on the label' });
    const assign = async (who: Person) => {
      const now = issueSchema.parse(
        (await client(f.app, f.anna).get(`/issues/${flt.key}`).expect(200)).body,
      );
      await client(f.app, f.anna)
        .patch(`/issues/${flt.key}`, { version: now.version, assigneeId: who.userId })
        .expect(200);
    };
    await assign(f.piotr);
    await comment(flt.key, `${named(f.piotr)} yours now, and ${named(jan)} for a look`);
    const now = issueSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${flt.key}`).expect(200)).body,
    );
    await client(f.app, f.anna)
      .post(`/issues/${flt.key}/transition`, {
        version: now.version,
        toStatusId: f.status('In progress').id,
      })
      .expect(200);
    await comment(flt.key, `${named(jan)} moved it, please check`);
    // An assignment to Piotr and a move both came with this one: the assignment says more.
    await comment(flt.key, `${named(f.piotr)} over to you`);
    // Another author's move does not come with Anna's comment; Piotr's own comment names Jan after Piotr moved nothing.
    await comment(flt.key, `${named(jan)} one more`, f.piotr);
    const later = await createIssue(f, { title: 'Assigned after the ask' });
    await comment(later.key, `${named(jan)} can you take this?`);
    const before = issueSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${later.key}`).expect(200)).body,
    );
    await client(f.app, f.anna)
      .patch(`/issues/${later.key}`, { version: before.version, assigneeId: jan.userId })
      .expect(200);
    expect([
      ...(await mentionRows(flt.id)).map((row) => [row.user_id, row.source]),
      ...(await mentionRows(later.id)).map((row) => [row.user_id, row.source]),
    ]).toEqual([
      [f.piotr.userId, 'comment_with_assignment'],
      [jan.userId, 'comment'], // the assignment was to Piotr
      [jan.userId, 'comment_with_move'],
      [f.piotr.userId, 'comment_with_assignment'],
      [jan.userId, 'comment'],
      [jan.userId, 'comment'],
    ]);
  });

  it('writes the same rows for text written over MCP: add_comment, edit_comment, create_issue, update_issue and post_status_update', async () => {
    const created = await callTool(mcp, 'create_issue', {
      project: 'FLT',
      title: 'Written by an assistant',
      description: `For ${named(f.piotr, 'Piotr')}`,
    });
    expect(created.isError).toBe(false);
    const { key } = (created.structured as { issue: { key: string } }).issue;
    const issue = issueSchema.parse(
      (await client(f.app, f.anna).get(`/issues/${key}`).expect(200)).body,
    );
    const updated = await callTool(mcp, 'update_issue', {
      key: issue.key,
      version: issue.version,
      description: `For ${named(f.piotr, 'Piotr')} and ${named(jan)}`,
    });
    expect(updated.isError).toBe(false);
    const added = await callTool(mcp, 'add_comment', {
      key: issue.key,
      body: `Hi ${named(f.piotr)}`,
    });
    // Read back over MCP, a mention says the person's current name, never the label it was written with nor the id.
    const read = await callTool(mcp, 'get_issue', { key: issue.key });
    expect([
      read.text.includes('@Jan S.'),
      read.text.includes('@someone'),
      read.text.includes(jan.userId),
    ]).toEqual([true, false, false]);
    const posted = commentSchema.parse((added.structured as { comment: unknown }).comment);
    const edited = await callTool(mcp, 'edit_comment', {
      id: posted.id,
      version: posted.version,
      body: `Hi ${named(f.piotr)} and ${named(jan)}`,
    });
    expect(edited.isError).toBe(false);
    expect(
      (await mentionRows(issue.id)).map((row) => [row.user_id, row.author_id, row.source]),
    ).toEqual([
      [f.piotr.userId, f.anna.userId, 'description'],
      [jan.userId, f.anna.userId, 'description'],
      [f.piotr.userId, f.anna.userId, 'comment'],
      [jan.userId, f.anna.userId, 'comment'],
    ]);
    await startBoard(f);
    const idea = await putIdea(f, 'Paperless depot handover');
    const update = await callTool(mcp, 'post_status_update', {
      key: idea.key,
      health: 'at_risk',
      text: `Waiting on ${named(f.piotr)}`,
    });
    expect(update.isError).toBe(false);
    expect((await mentionRows(idea.id)).map((row) => [row.user_id, row.source])).toEqual([
      [f.piotr.userId, 'comment'],
    ]);
  });

  it('looks back at the same request whatever the window, and never at an imported event', async () => {
    const flt = await createIssue(f, { title: 'Label printer offline' });
    const plain = await comment(flt.key, 'No one named yet');
    const requestId = await uuidv7();
    // A move in the comment's own request, written before the window (none here) began; and an imported assignment to Jan in it, which never counts.
    await one(
      sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind)
        values (${flt.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'user', 'web', ${requestId}::uuid, 'transitioned') returning id`,
    );
    await one(
      sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind, field_key, new_value, source, external_id)
        values (${flt.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'user', 'import', ${requestId}::uuid, 'field_changed', 'assignee', ${JSON.stringify(jan.userId)}::jsonb, 'test', ${requestId}) returning id`,
    );
    const db = connect(TEST_MIGRATION_URL) as Kysely<DB>;
    try {
      await writeMentionRows(db, {
        issueId: flt.id,
        projectId: f.fleet.id,
        author: {
          via: 'web',
          ip: null,
          userAgent: null,
          requestId,
          clientName: null,
          userId: f.anna.userId,
          credential: { kind: 'session', id: await uuidv7() },
        },
        ids: [jan.userId],
        commentId: plain.id,
        comesWith: 0,
      });
    } finally {
      await db.destroy();
    }
    expect((await mentionRows(flt.id)).map((row) => [row.user_id, row.source])).toEqual([
      [jan.userId, 'comment_with_move'],
    ]);
  });

  it('takes nothing as coming with a comment once COMES_WITH has passed, but the same request still', async () => {
    // The window set to nothing, as the end-to-end module sets it in seconds: only the comment's own request is "with" it.
    const config = loadConfig(testEnv());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
      .overrideProvider(COMES_WITH)
      .useValue(0)
      .compile();
    const app: INestApplication = moduleRef.createNestApplication({ logger: ['error'] });
    configureApp(app, config);
    await finishApp(app);
    await app.listen(0, '127.0.0.1');
    try {
      const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
      const flt = await createIssue(f, { title: 'Moved, then asked' });
      await client(app, anna)
        .post(`/issues/${flt.key}/transition`, {
          version: flt.version,
          toStatusId: f.status('In progress').id,
        })
        .expect(200);
      await client(app, anna)
        .post(`/issues/${flt.key}/comments`, { body: `${named(jan)} look` })
        .expect(201);
      expect((await mentionRows(flt.id)).map((row) => row.source)).toEqual(['comment']);
    } finally {
      await app.close();
    }
  });
});
