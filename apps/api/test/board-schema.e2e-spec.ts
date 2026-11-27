import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';

describe('migration 0010_board_visits', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  const stamp = (who: string) =>
    rows(
      sql`insert into board_visit (user_id, project_id) values (${who}::uuid, ${f.fleet.id}::uuid)
        on conflict (user_id, project_id) do update set seen_at = now()`,
      TEST_APP_URL,
    );

  it('lets the application role stamp a visit and stamp it again, with the database clock', async () => {
    await stamp(f.anna.userId);
    const first = await one(
      sql<{
        seen_at: Date;
      }>`select seen_at from board_visit where user_id = ${f.anna.userId}::uuid`,
    );
    await stamp(f.anna.userId);
    const second = await one(
      sql<{
        seen_at: Date;
        now: Date;
      }>`select seen_at, now() as now from board_visit where user_id = ${f.anna.userId}::uuid`,
    );
    expect(second.seen_at.getTime()).toBeGreaterThanOrEqual(first.seen_at.getTime());
    expect(second.seen_at.getTime()).toBeLessThanOrEqual(second.now.getTime());
    expect(
      await rows(sql`select 1 from board_visit where user_id = ${f.anna.userId}::uuid`),
    ).toHaveLength(1);
  });

  it('lets the application role change nothing but the time, and delete nothing', async () => {
    await stamp(f.piotr.userId);
    await expect(
      rows(
        sql`update board_visit set user_id = ${f.anna.userId}::uuid where user_id = ${f.piotr.userId}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      rows(
        sql`update board_visit set project_id = gen_random_uuid() where user_id = ${f.piotr.userId}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(rows(sql`delete from board_visit`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    await expect(rows(sql`truncate board_visit`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('refuses a visit of a person or project that does not exist', async () => {
    await expect(
      rows(
        sql`insert into board_visit (user_id, project_id) values (gen_random_uuid(), ${f.fleet.id}::uuid)`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      rows(
        sql`insert into board_visit (user_id, project_id) values (${f.anna.userId}::uuid, gen_random_uuid())`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/foreign key/);
  });
});
