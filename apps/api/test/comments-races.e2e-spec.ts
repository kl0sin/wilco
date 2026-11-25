import { commentSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import {
  connect,
  holdingProject,
  one,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client } from './support/http.js';

// Comments against the commands they meet (comments plan, task 1.7, "Races").
describe('comment races', () => {
  let f: Fleet;
  const anna = () => client(f.app, f.anna);
  const piotr = () => client(f.app, f.piotr);
  const issueRow = () =>
    one(
      sql<{
        version: number;
        updated_at: Date;
      }>`select version, updated_at from issue i join project p on p.id = i.project_id where p.key = 'DSP' and i.number = 1`,
    );

  beforeAll(async () => {
    f = await startFleet();
    await anna()
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
    await anna().post('/projects/DSP/issues', { title: 'Route sheet prints twice' }).expect(201);
  });

  it('answers 404 to an add, an edit and a delete whose project was made private while they waited', async () => {
    const own = commentSchema.parse(
      (await piotr().post('/issues/DSP-1/comments', { body: 'Before the change' }).expect(201))
        .body,
    );
    const notFound = (code: string, message: string) => ({ statusCode: 404, code, message });
    const makePrivate = (trx: Parameters<Parameters<typeof holdingProject>[0]>[0]) =>
      sql`update project set visibility = 'private' where key = 'DSP'`.execute(trx);
    const makeOpen = () =>
      rows(sql`update project set visibility = 'organisation' where key = 'DSP'`);
    for (const [name, send, body] of [
      [
        'add',
        () => piotr().post('/issues/DSP-1/comments', { body: 'While it changed' }),
        notFound('issue_not_found', 'Issue not found'),
      ],
      [
        'edit',
        () => piotr().patch(`/comments/${own.id}`, { body: 'While it changed', version: 1 }),
        notFound('comment_not_found', 'Comment not found'),
      ],
      [
        'delete',
        () => piotr().delete(`/comments/${own.id}`),
        notFound('comment_not_found', 'Comment not found'),
      ],
    ] as const) {
      try {
        const response = await holdingProject(makePrivate, send, 'DSP');
        expect([response.status, response.body], name).toEqual([404, body]);
      } finally {
        await makeOpen();
      }
    }
    expect(
      await one(
        sql<{
          body: string;
          version: number;
        }>`select body, version from issue_comment where id = ${own.id}::uuid`,
      ),
    ).toEqual({ body: 'Before the change', version: 1 });
    expect(
      await rows(sql`select 1 from issue_event where comment_id = ${own.id}::uuid`),
    ).toHaveLength(1);
    expect(await rows(sql`select 1 from audit_log where action like 'comment%'`)).toEqual([]);
  });

  it('makes one comment of two adds with the same id and body sent together, and answers it to both', async () => {
    const id = await uuidv7();
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    let answers;
    try {
      await sql`select id from project where key = 'DSP' for update`.execute(trx);
      const sent = [1, 2].map(() =>
        Promise.resolve(piotr().post('/issues/DSP-1/comments', { id, body: 'Pressed twice' })),
      );
      await untilWaiting(2);
      await trx.commit().execute();
      answers = await Promise.all(sent);
    } finally {
      await db.destroy();
    }
    expect(answers.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 201]);
    expect(answers[0]!.body).toEqual(answers[1]!.body);
    expect(commentSchema.parse(answers[0]!.body)).toMatchObject({ id, body: 'Pressed twice' });
    expect(await rows(sql`select 1 from issue_comment where id = ${id}::uuid`)).toHaveLength(1);
    expect(await rows(sql`select 1 from issue_event where comment_id = ${id}::uuid`)).toHaveLength(
      1,
    );
  });

  it('never touches the issue: its version and updated_at stay, and a description save with the version read before a comment succeeds', async () => {
    const before = await issueRow();
    const comment = commentSchema.parse(
      (await piotr().post('/issues/DSP-1/comments', { body: 'Seen on route 4' }).expect(201)).body,
    );
    await piotr()
      .patch(`/comments/${comment.id}`, { body: 'Seen on route 5', version: 1 })
      .expect(200);
    await piotr().delete(`/comments/${comment.id}`).expect(204);
    expect(await issueRow()).toEqual(before);
    await anna()
      .patch('/issues/DSP-1', { description: 'Prints twice on route 5.', version: before.version })
      .expect(200);
  });

  it('adds, edits and deletes a comment while an issue save holds the issue row: a comment never waits for one', async () => {
    const comment = commentSchema.parse(
      (await piotr().post('/issues/DSP-1/comments', { body: 'Held' }).expect(201)).body,
    );
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      // What an issue save holds on its row: FOR NO KEY UPDATE.
      await sql`select i.id from issue i join project p on p.id = i.project_id where p.key = 'DSP' and i.number = 1 for no key update of i`.execute(
        trx,
      );
      await piotr().post('/issues/DSP-1/comments', { body: 'While it saves' }).expect(201);
      await piotr()
        .patch(`/comments/${comment.id}`, { body: 'Held, edited', version: 1 })
        .expect(200);
      await piotr().delete(`/comments/${comment.id}`).expect(204);
    } finally {
      await trx.rollback().execute();
      await db.destroy();
    }
  });
});
