import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { migrateToLatest, migrationNames } from '../src/db/migrate.js';
import { migrations } from '../src/db/migrations/index.js';
import { TEST_MIGRATION_URL, connect, one, resetTestDatabase, rows } from './support/db.js';

// What 0045 guarantees (solved-when-shipped design, "The data"): every request already Done counts as told at its Done, whatever its project, company or issue is now, so nothing is mailed again; open ones are not told; every project tells "When its fix ships"; and the setting takes only its two values.
describe('migration 0045_request_told', () => {
  const ids: Record<string, string> = {};

  // A database as 0044 leaves it, filled by the owner role, then migrated to the latest.
  beforeAll(async () => {
    await resetTestDatabase();
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0045') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
    } finally {
      await db.destroy();
    }
    const id = async (statement: ReturnType<typeof sql<{ id: string }>>) =>
      (await one(statement)).id;
    const org = await id(
      sql`insert into organisation (name) values ('Saltmarsh Haulage') returning id`,
    );
    const anna = await id(
      sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    const lena = await id(
      sql`insert into "user" (name, email, kind) values ('Lena P.', 'lena@northwind.example', 'customer') returning id`,
    );
    const northwind = await id(
      sql`insert into customer_company (org_id, name) values (${org}, 'Northwind Logistics') returning id`,
    );
    for (const [key, name, archived] of [
      ['DSP', 'Dispatch', false],
      ['DPF', 'Depot floor', true],
    ] as const) {
      const project = await id(
        sql`insert into project (org_id, key, name, created_by, archived_at) values (${org}, ${key}, ${name}, ${anna}, ${archived ? sql`now()` : null}) returning id`,
      );
      ids[key] = project;
      await rows(sql`insert into project_service (project_id, enabled) values (${project}, true)`);
      const type = await id(
        sql`insert into issue_type (project_id, name, icon, level, position) values (${project}, 'Task', 'task', 'standard', 0) returning id`,
      );
      const todo = await id(
        sql`insert into status (project_id, name, category, color, position) values (${project}, 'To do', 'todo', 'st-todo', 0) returning id`,
      );
      const done = await id(
        sql`insert into status (project_id, name, category, color, position) values (${project}, 'Done', 'done', 'st-done', 1) returning id`,
      );
      // [title, done, deleted]
      const issues: [string, boolean, boolean][] =
        key === 'DSP'
          ? [
              ['Route export leaves out the last stop', true, false],
              ['Wrong depot on van WX 4420', false, false],
              ['Gate 3 scanner offline', true, true],
            ]
          : [['Forklift checklist prints blank', true, false]];
      for (const [n, [title, isDone, deleted]] of issues.entries()) {
        const issue = await id(
          sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, requester_id, customer_company_id, resolved_at, deleted_at)
            values (${project}, ${n + 1}, ${type}, ${isDone ? done : todo}, ${title}, ${anna}, ${`a${n}`}, ${lena}, ${northwind},
              ${isDone ? sql`'2026-12-14T14:40:00Z'::timestamptz` : null}, ${deleted ? sql`now()` : null}) returning id`,
        );
        ids[title] = issue;
        await rows(
          sql`insert into service_request (issue_id, company_id, number) values (${issue}, ${northwind}, ${Object.keys(ids).length})`,
        );
      }
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual(['0045_request_told']);
  });

  const told = (title: string) =>
    one(
      sql<{
        told_at: Date | null;
        told_release_id: string | null;
        hold_ended_at: Date | null;
        resolved_at: Date | null;
      }>`select r.told_at, r.told_release_id, r.hold_ended_at, i.resolved_at from service_request r join issue i on i.id = r.issue_id where r.issue_id = ${ids[title]}::uuid`,
    );

  it('stamps every done request told at its Done, deleted or archived ones too, and leaves open ones untold', async () => {
    for (const title of [
      'Route export leaves out the last stop',
      'Gate 3 scanner offline',
      'Forklift checklist prints blank',
    ]) {
      const row = await told(title);
      expect(row.told_at).toEqual(row.resolved_at);
      expect(row.told_release_id).toBeNull();
      expect(row.hold_ended_at).toBeNull();
    }
    expect((await told('Wrong depot on van WX 4420')).told_at).toBeNull();
  });

  it('gives every project When its fix ships, and refuses another value', async () => {
    expect(
      await rows(
        sql<{ solved_when: string }>`select solved_when from project_service order by solved_when`,
      ),
    ).toEqual([{ solved_when: 'ships' }, { solved_when: 'ships' }]);
    await expect(
      rows(
        sql`update project_service set solved_when = 'later' where project_id = ${ids.DSP}::uuid`,
      ),
    ).rejects.toThrow(/check/);
  });

  it('takes the two new history kinds', async () => {
    const issue = ids['Route export leaves out the last stop']!;
    for (const kind of ['request_told', 'request_settled'])
      await rows(
        sql`insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind) values (${issue}, ${ids.DSP}, 'system', 'automation', gen_random_uuid(), ${kind})`,
      );
  });
});
