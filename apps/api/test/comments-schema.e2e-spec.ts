import type { Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { type Fleet, createIssue, startFleet, uuidv7 } from './support/fleet.js';

// What the database itself guarantees about comments (migration 0012), whatever the code does: a deleted comment keeps no text and stays deleted, history points only at a comment of its own issue, and the application role can neither hard-delete a comment nor move it.
describe('migration 0012_issue_comments', () => {
  let f: Fleet;
  let first: Issue;
  let second: Issue;
  beforeAll(async () => {
    f = await startFleet();
    first = await createIssue(f, { title: 'Scanner drops reads on the depot floor' });
    second = await createIssue(f, { title: 'Dispatch board loses its filter' });
  });
  afterAll(() => f?.app.close());

  // A comment row written with the owner role, which may also insert it already deleted.
  const insertComment = async (
    values: { body?: string; deletedAt?: boolean; deletedBy?: string | null; issue?: Issue } = {},
  ): Promise<string> => {
    const issue = values.issue ?? first;
    const id = await uuidv7();
    const deleted = values.deletedAt ? sql`now()` : sql`null`;
    await rows(
      sql`insert into issue_comment (id, issue_id, project_id, author_id, body, deleted_at, deleted_by)
        values (${id}::uuid, ${issue.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, ${values.body ?? 'Seen on DPF.'}, ${deleted}, ${values.deletedBy ?? null}::uuid)`,
    );
    return id;
  };
  const insertEvent = (kind: string, commentId: string | null, issue: Issue = first) =>
    rows(
      sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind, comment_id)
        values (${issue.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'user', 'web', ${sql`uuidv7()`}, ${kind}, ${commentId}::uuid)`,
    );

  it('keeps a live comment with text and a deleted one without', async () => {
    const live = await insertComment();
    const deleted = await insertComment({ body: '', deletedAt: true, deletedBy: f.piotr.userId });
    const found = await rows(
      sql<{
        id: string;
        version: number;
      }>`select id, version from issue_comment where id in (${live}::uuid, ${deleted}::uuid)`,
    );
    expect(found.map((row) => row.version)).toEqual([1, 1]);
  });

  it('refuses a live comment without text and a deleted one with text', async () => {
    await expect(insertComment({ body: '' })).rejects.toThrow(/check constraint/);
    await expect(
      insertComment({ body: 'still here', deletedAt: true, deletedBy: f.piotr.userId }),
    ).rejects.toThrow(/check constraint/);
  });

  it('refuses a delete time without a deleter, and a deleter without a time', async () => {
    await expect(insertComment({ body: '', deletedAt: true })).rejects.toThrow(/check constraint/);
    await expect(insertComment({ deletedBy: f.piotr.userId })).rejects.toThrow(/check constraint/);
  });

  it('keeps 50,000 characters and refuses 50,001', async () => {
    await expect(insertComment({ body: 'x'.repeat(50_000) })).resolves.toBeTypeOf('string');
    await expect(insertComment({ body: 'x'.repeat(50_001) })).rejects.toThrow(/check constraint/);
  });

  it('refuses a version below 1', async () => {
    const id = await insertComment();
    await expect(
      rows(sql`update issue_comment set version = 0 where id = ${id}::uuid`),
    ).rejects.toThrow(/check constraint/);
  });

  it.each([
    ['body', () => sql`body = 'brought back'`],
    ['version', () => sql`version = version + 1`],
    ['edited_at', () => sql`edited_at = now()`],
    ['deleted_at', () => sql`deleted_at = now()`],
    ['deleted_by', () => sql`deleted_by = ${f.anna.userId}::uuid`],
  ])(
    'refuses any change of a deleted comment, its %s too, to the application and the owner role',
    async (_, set) => {
      const id = await insertComment({ body: '', deletedAt: true, deletedBy: f.piotr.userId });
      // The application role may update these columns of a live comment, so the trigger is what stops it here; the owner role has every right and is stopped all the same.
      for (const url of [TEST_APP_URL, undefined]) {
        await expect(
          rows(sql`update issue_comment set ${set()} where id = ${id}::uuid`, url),
        ).rejects.toThrow('A deleted comment cannot be changed.');
        // Undeleting is a change of the row too.
        await expect(
          rows(
            sql`update issue_comment set deleted_at = null, deleted_by = null, body = 'back' where id = ${id}::uuid`,
            url,
          ),
        ).rejects.toThrow('A deleted comment cannot be changed.');
      }
    },
  );

  it('ties a comment event to a comment of its own issue, and a change event to none', async () => {
    const comment = await insertComment();
    await expect(insertEvent('commented', comment)).resolves.toBeDefined();
    await expect(insertEvent('commented', null)).rejects.toThrow(/issue_event_comment_kind/);
    await expect(insertEvent('comment_edited', null)).rejects.toThrow(/issue_event_comment_kind/);
    await expect(insertEvent('comment_deleted', null)).rejects.toThrow(/issue_event_comment_kind/);
    await expect(insertEvent('field_changed', comment)).rejects.toThrow(/issue_event_comment_kind/);
    const elsewhere = await insertComment({ issue: second });
    await expect(insertEvent('commented', elsewhere)).rejects.toThrow(/issue_event_comment_fk/);
    await expect(insertEvent('commented', await uuidv7())).rejects.toThrow(
      /issue_event_comment_fk/,
    );
  });

  it('lets the application role write a comment and clear it through its named columns', async () => {
    const id = await uuidv7();
    await rows(
      sql`insert into issue_comment (id, issue_id, project_id, author_id, body)
        values (${id}::uuid, ${first.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'Seen on DPF.')`,
      TEST_APP_URL,
    );
    // The time of a delete is the database's to stamp at update, never the writer's at insert.
    await expect(
      rows(
        sql`insert into issue_comment (issue_id, project_id, author_id, body, deleted_at, deleted_by)
          values (${first.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, '', now(), ${f.anna.userId}::uuid)`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    await rows(
      sql`update issue_comment set body = 'Fixed on DPF.', version = version + 1, edited_at = now() where id = ${id}::uuid`,
      TEST_APP_URL,
    );
    await rows(
      sql`update issue_comment set body = '', deleted_at = now(), deleted_by = ${f.piotr.userId}::uuid where id = ${id}::uuid`,
      TEST_APP_URL,
    );
    expect(
      await one(
        sql<{
          body: string;
          version: number;
        }>`select body, version from issue_comment where id = ${id}::uuid`,
      ),
    ).toEqual({ body: '', version: 2 });
  });

  it('lets the application role delete no comment and move none', async () => {
    const id = await insertComment();
    await expect(rows(sql`delete from issue_comment`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    await expect(rows(sql`truncate issue_comment`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    for (const change of [
      sql`author_id = ${f.piotr.userId}::uuid`,
      sql`issue_id = ${second.id}::uuid`,
      sql`project_id = ${f.fleet.id}::uuid`,
    ])
      await expect(
        rows(sql`update issue_comment set ${change} where id = ${id}::uuid`, TEST_APP_URL),
      ).rejects.toThrow(/permission denied/);
  });

  it('still lets the application role neither change nor delete history', async () => {
    const comment = await insertComment();
    await insertEvent('commented', comment);
    await expect(
      rows(
        sql`update issue_event set comment_id = null where comment_id = ${comment}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      rows(sql`delete from issue_event where comment_id = ${comment}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
  });
});
