import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('migration 0009_order_and_sprints', () => {
  let f: Fleet;
  let fleetId: string;
  let harbourId: string;
  const insertSprint = (
    project: string,
    number: number,
    start: string,
    end: string,
    url?: string,
  ) =>
    one(
      sql<{
        id: string;
      }>`insert into sprint (project_id, number, name, start_date, end_date, created_by)
        values (${project}::uuid, ${number}, ${`Sprint ${number}`}, ${start}::date, ${end}::date, ${f.anna.userId}::uuid)
        returning id`,
      url,
    );

  beforeAll(async () => {
    f = await startFleet();
    fleetId = f.fleet.id;
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'simple' })
      .expect(201);
    harbourId = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
  });
  afterAll(() => f?.app.close());

  it('lets the application role plan a sprint and change what a person chooses, and nothing more', async () => {
    const { id } = await insertSprint(fleetId, 1, '2026-11-16', '2026-11-29', TEST_APP_URL);
    await rows(
      sql`update sprint set name = 'Sprint one', goal = 'Ship', end_date = '2026-11-27', version = version + 1 where id = ${id}::uuid`,
      TEST_APP_URL,
    );
    await expect(
      rows(
        sql`update sprint set created_by = ${f.piotr.userId}::uuid where id = ${id}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    // Nor what identifies the sprint or dates its row.
    for (const set of [
      sql`number = 9`,
      sql`project_id = ${harbourId}::uuid`,
      sql`created_at = now()`,
    ])
      await expect(
        rows(sql`update sprint set ${set} where id = ${id}::uuid`, TEST_APP_URL),
      ).rejects.toThrow(/permission denied/);
    await expect(
      rows(sql`delete from sprint where id = ${id}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
    await expect(rows(sql`truncate sprint cascade`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      rows(
        sql`insert into sprint (id, project_id, number, name, start_date, end_date, created_by) values (uuidv7(), ${fleetId}::uuid, 2, 'Sprint 2', '2026-11-30', '2026-12-13', ${f.anna.userId}::uuid)`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
  });
  it.each([
    ['ends before it starts', '2026-12-10', '2026-12-09'],
    ['lasts 29 days', '2026-12-01', '2026-12-29'],
  ])('refuses a sprint that %s', async (_name, start, end) => {
    await expect(insertSprint(fleetId, 90, start, end)).rejects.toThrow(/sprint_days/);
  });
  it('keeps one number per project, and the same number in another project', async () => {
    await insertSprint(harbourId, 1, '2026-11-16', '2026-11-29');
    await expect(insertSprint(harbourId, 1, '2026-11-30', '2026-12-13')).rejects.toThrow(
      /duplicate key/,
    );
  });
  it("keeps an ended sprint's days, and lets its name change", async () => {
    const { id } = await insertSprint(fleetId, 3, '2026-10-01', '2026-10-14');
    await rows(sql`update sprint set ended_at = now() where id = ${id}::uuid`, TEST_APP_URL);
    await expect(
      rows(sql`update sprint set end_date = '2026-10-10' where id = ${id}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/an ended sprint keeps its days/);
    await expect(
      rows(sql`update sprint set ended_at = null where id = ${id}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/an ended sprint keeps its days/);
    await rows(sql`update sprint set name = 'Sprint three' where id = ${id}::uuid`, TEST_APP_URL);
  });
  it('lets an issue hold a sprint of its own project only', async () => {
    const issue = await createIssue(f, { title: 'Crew switcher in the header' });
    const { id: own } = await insertSprint(fleetId, 4, '2026-12-14', '2026-12-27');
    const { id: other } = await one(
      sql<{
        id: string;
      }>`select id from sprint where project_id = ${harbourId}::uuid and number = 1`,
    );
    await rows(
      sql`update issue set sprint_id = ${own}::uuid where id = ${issue.id}::uuid`,
      TEST_APP_URL,
    );
    await expect(
      rows(
        sql`update issue set sprint_id = ${other}::uuid where id = ${issue.id}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/issue_sprint/);
  });
  it('swaps two ranks in one statement as the application role, and still refuses a real duplicate', async () => {
    const a = await createIssue(f, { title: 'Read-only tokens for assistants' });
    const b = await createIssue(f, { title: 'Dark map style' });
    const before = await rows(
      sql<{
        id: string;
        rank: string;
      }>`select id, rank from issue where id = any(${[a.id, b.id]}::uuid[]) order by rank`,
    );
    await rows(
      sql`update issue set rank = v.rank from unnest(${[a.id, b.id]}::uuid[], ${[before[1]?.rank, before[0]?.rank]}::text[]) as v(id, rank) where issue.id = v.id`,
      TEST_APP_URL,
    );
    const after = await rows(
      sql<{
        id: string;
      }>`select id from issue where id = any(${[a.id, b.id]}::uuid[]) order by rank`,
    );
    expect(after.map((row) => row.id)).toEqual([b.id, a.id]);
    await expect(
      rows(sql`update issue set rank = ${before[0]?.rank} where id = ${a.id}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/issue_rank_unique/);
  });
  it('has the index a sprint list reads, and the deferrable rank constraint', async () => {
    const index = await one(
      sql<{
        indexdef: string;
      }>`select indexdef from pg_indexes where indexname = 'issue_sprint_list'`,
    );
    expect(index.indexdef).toBe(
      'CREATE INDEX issue_sprint_list ON public.issue USING btree (project_id, sprint_id, ((resolved_at IS NOT NULL)), rank) WHERE (deleted_at IS NULL)',
    );
    const constraint = await one(
      sql<{
        condeferrable: boolean;
        condeferred: boolean;
      }>`select condeferrable, condeferred from pg_constraint where conname = 'issue_rank_unique'`,
    );
    expect(constraint).toEqual({ condeferrable: true, condeferred: false });
    expect(
      await rows(sql`select 1 from pg_constraint where conname = 'issue_project_id_rank_key'`),
    ).toEqual([]);
  });
});
