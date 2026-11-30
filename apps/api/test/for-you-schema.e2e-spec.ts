import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';

describe('migration 0017_for_you', () => {
  let f: Fleet;
  let issueId: string;
  beforeAll(async () => {
    f = await startFleet();
    issueId = (await createIssue(f, { title: 'Route sheet prints the old depot' })).id;
  });
  afterAll(() => f?.app.close());

  it('lets the application role stamp a look and an open, and stamp them again', async () => {
    await rows(
      sql`insert into for_you_look (user_id, seen_at) values (${f.anna.userId}::uuid, now())
        on conflict (user_id) do update set seen_at = excluded.seen_at`,
      TEST_APP_URL,
    );
    await rows(
      sql`insert into for_you_look (user_id, seen_at) values (${f.anna.userId}::uuid, now())
        on conflict (user_id) do update set seen_at = excluded.seen_at`,
      TEST_APP_URL,
    );
    for (let n = 0; n < 2; n++)
      await rows(
        sql`insert into issue_seen (user_id, issue_id, seen_at) values (${f.anna.userId}::uuid, ${issueId}::uuid, now())
          on conflict (user_id, issue_id) do update set seen_at = excluded.seen_at`,
        TEST_APP_URL,
      );
    expect(
      await rows(sql`select 1 from for_you_look where user_id = ${f.anna.userId}::uuid`),
    ).toHaveLength(1);
    expect(
      await rows(sql`select 1 from issue_seen where user_id = ${f.anna.userId}::uuid`),
    ).toHaveLength(1);
  });

  it('lets the application role change nothing but the time, and delete nothing', async () => {
    for (const statement of [
      sql`update for_you_look set user_id = ${f.piotr.userId}::uuid`,
      sql`update issue_seen set user_id = ${f.piotr.userId}::uuid`,
      sql`update issue_seen set issue_id = gen_random_uuid()`,
      sql`delete from for_you_look`,
      sql`delete from issue_seen`,
      sql`truncate for_you_look`,
      sql`truncate issue_seen`,
    ])
      await expect(rows(statement, TEST_APP_URL)).rejects.toThrow(/permission denied/);
  });

  it.each([
    [
      'issue_assignee',
      'CREATE INDEX issue_assignee ON public.issue USING btree (assignee_id, resolved_at) INCLUDE (project_id) WHERE (deleted_at IS NULL)',
    ],
    [
      'issue_reporter',
      'CREATE INDEX issue_reporter ON public.issue USING btree (reporter_id, resolved_at) INCLUDE (project_id) WHERE (deleted_at IS NULL)',
    ],
    [
      'issue_comment_author',
      'CREATE INDEX issue_comment_author ON public.issue_comment USING btree (author_id, issue_id)',
    ],
    [
      'issue_event_assignee_new',
      "CREATE INDEX issue_event_assignee_new ON public.issue_event USING btree (((new_value #>> '{}'::text[])), occurred_at) WHERE (field_key = 'assignee'::text)",
    ],
    [
      'issue_event_assignee_old',
      "CREATE INDEX issue_event_assignee_old ON public.issue_event USING btree (((old_value #>> '{}'::text[])), occurred_at) WHERE (field_key = 'assignee'::text)",
    ],
    [
      'issue_seen_pkey',
      'CREATE UNIQUE INDEX issue_seen_pkey ON public.issue_seen USING btree (user_id, issue_id)',
    ],
    [
      'for_you_look_pkey',
      'CREATE UNIQUE INDEX for_you_look_pkey ON public.for_you_look USING btree (user_id)',
    ],
  ])('has the index %s as the design writes it', async (name, definition) => {
    const found = await one(
      sql<{
        definition: string;
      }>`select indexdef as definition from pg_indexes where indexname = ${name}`,
    );
    expect(found.definition).toBe(definition);
  });
});
