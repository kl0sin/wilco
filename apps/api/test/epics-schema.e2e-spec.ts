import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { migrateToLatest } from '../src/db/migrate.js';
import { migrations } from '../src/db/migrations/index.js';
import { TEST_MIGRATION_URL, connect, one, resetTestDatabase, rows } from './support/db.js';

type Seeded = { id: string; project: string; title: string; epic: boolean; deleted: boolean };

// What the database itself guarantees about epics (migration 0014), whatever the code does: a parent is an issue of the same project and never the issue itself, an epic's colour is one of the five, the backlog's groups have their index, and every epic that existed before the migration got a colour by the order of its project.
describe('migration 0014_epics', () => {
  const seeded: Seeded[] = [];
  let before: { id: string; version: number; updated_at: Date }[] = [];
  const byTitle = (title: string) => {
    const found = seeded.find((issue) => issue.title === title);
    if (!found) throw new Error(`No issue ${title}`);
    return found;
  };

  // A database as 0013 leaves it, filled by the owner role with three projects' epics and issues, then migrated to the latest.
  beforeAll(async () => {
    await resetTestDatabase();
    const db = connect(TEST_MIGRATION_URL);
    try {
      const migrator = new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(migrations('wilco_app')) },
      });
      const { error } = await migrator.migrateTo('0013_issue_links');
      if (error) throw error;
    } finally {
      await db.destroy();
    }

    const org = await one(
      sql<{ id: string }>`insert into organisation (name) values ('Fleet') returning id`,
    );
    const anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    // Each project's issues in rank order: [title, is an epic, is deleted].
    const projects: [string, string, [string, boolean, boolean][]][] = [
      [
        'DSP',
        'Dispatch',
        [
          ['Driver app works offline in tunnels and car parks', true, false],
          ['Stop sheet keeps the last signal in a tunnel', false, false],
          ['Depot handover', true, false],
          ['Old routing rules', true, true],
          ['Billing export', true, false],
          ['Route sheet prints twice', false, true],
          ['Stop sheet redesign', true, false],
          ['Night shift roster', true, false],
          ['Winter readiness', true, false],
        ],
      ],
      [
        'DPF',
        'Depot floor',
        [
          ['Forklift checklist', false, false],
          ['Loading bay signage', true, false],
          ['Pallet labels', true, false],
        ],
      ],
      ['OPS', 'Operations', [['Retired yard plan', true, true]]],
    ];
    for (const [key, name, issues] of projects) {
      const project = await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, created_by) values (${org.id}::uuid, ${key}, ${name}, ${anna.id}::uuid) returning id`,
      );
      const task = await one(
        sql<{
          id: string;
        }>`insert into issue_type (project_id, name, icon, level, position) values (${project.id}::uuid, 'Task', 'task', 'standard', 0) returning id`,
      );
      const epic = await one(
        sql<{
          id: string;
        }>`insert into issue_type (project_id, name, icon, level, position) values (${project.id}::uuid, 'Epic', 'epic', 'epic', 1) returning id`,
      );
      const todo = await one(
        sql<{
          id: string;
        }>`insert into status (project_id, name, category, color, position) values (${project.id}::uuid, 'To do', 'todo', 'st-todo', 0) returning id`,
      );
      let number = 0;
      for (const [title, isEpic, deleted] of issues) {
        number += 1;
        // Ranks run against the insert order, so the backfill must follow rank, not insertion or id.
        const rank = `${String.fromCharCode(65 + issues.length - number)}0`;
        const issue = await one(
          sql<{
            id: string;
          }>`insert into issue (project_id, number, title, type_id, status_id, reporter_id, rank, deleted_at, deleted_by)
            values (${project.id}::uuid, ${number}, ${title}, ${isEpic ? epic.id : task.id}::uuid, ${todo.id}::uuid, ${anna.id}::uuid, ${rank},
              ${deleted ? sql`now()` : sql`null`}, ${deleted ? anna.id : null}::uuid)
            returning id`,
        );
        seeded.push({ id: issue.id, project: key, title, epic: isEpic, deleted });
      }
    }
    before = await rows(
      sql<{
        id: string;
        version: number;
        updated_at: Date;
      }>`select id, version, updated_at from issue order by id`,
    );
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('gives every epic a colour by the order of its project, deleted ones too, the sixth back to indigo', async () => {
    const found = await rows(
      sql<{ title: string; epic_color: string | null }>`
        select i.title, i.epic_color from issue i join project p on p.id = i.project_id order by p.key, i.rank`,
    );
    expect(found).toEqual([
      // DPF, by rank: the last inserted first.
      { title: 'Pallet labels', epic_color: 'indigo' },
      { title: 'Loading bay signage', epic_color: 'violet' },
      { title: 'Forklift checklist', epic_color: null },
      // DSP, by rank.
      { title: 'Winter readiness', epic_color: 'indigo' },
      { title: 'Night shift roster', epic_color: 'violet' },
      { title: 'Stop sheet redesign', epic_color: 'plum' },
      { title: 'Route sheet prints twice', epic_color: null },
      { title: 'Billing export', epic_color: 'olive' },
      { title: 'Old routing rules', epic_color: 'moss' },
      { title: 'Depot handover', epic_color: 'indigo' },
      { title: 'Stop sheet keeps the last signal in a tunnel', epic_color: null },
      { title: 'Driver app works offline in tunnels and car parks', epic_color: 'violet' },
      // OPS: its one epic, deleted.
      { title: 'Retired yard plan', epic_color: 'indigo' },
    ]);
  });

  it('changes no version and no update time while it gives the colours', async () => {
    expect(
      await rows(
        sql<{
          id: string;
          version: number;
          updated_at: Date;
        }>`select id, version, updated_at from issue order by id`,
      ),
    ).toEqual(before);
  });

  it('takes a parent of the same project', async () => {
    const child = byTitle('Stop sheet keeps the last signal in a tunnel');
    const epic = byTitle('Depot handover');
    await rows(sql`update issue set parent_id = ${epic.id}::uuid where id = ${child.id}::uuid`);
    await rows(sql`update issue set parent_id = null where id = ${child.id}::uuid`);
  });

  it('refuses a parent in another project', async () => {
    const child = byTitle('Stop sheet keeps the last signal in a tunnel');
    const elsewhere = byTitle('Loading bay signage');
    await expect(
      rows(sql`update issue set parent_id = ${elsewhere.id}::uuid where id = ${child.id}::uuid`),
    ).rejects.toThrow(/issue_parent_same_project/);
  });

  it('refuses a parent that does not exist', async () => {
    const child = byTitle('Forklift checklist');
    await expect(
      rows(
        sql`update issue set parent_id = '019aa0c0-0000-7000-8000-0000000000ff' where id = ${child.id}::uuid`,
      ),
    ).rejects.toThrow(/issue_parent_same_project/);
  });

  it('refuses an issue as its own parent', async () => {
    const epic = byTitle('Billing export');
    await expect(
      rows(sql`update issue set parent_id = id where id = ${epic.id}::uuid`),
    ).rejects.toThrow(/issue_parent_not_self/);
  });

  it.each(['orange', 'Indigo', ''])('refuses the colour %j', async (color) => {
    const epic = byTitle('Billing export');
    await expect(
      rows(sql`update issue set epic_color = ${color} where id = ${epic.id}::uuid`),
    ).rejects.toThrow(/epic_color/);
  });

  it('takes each of the five colours and none', async () => {
    const epic = byTitle('Billing export');
    for (const color of ['indigo', 'violet', 'plum', 'olive', 'moss', null])
      await rows(sql`update issue set epic_color = ${color} where id = ${epic.id}::uuid`);
    await rows(sql`update issue set epic_color = 'olive' where id = ${epic.id}::uuid`);
  });

  it('keeps one foreign key on the parent, the one that names the project', async () => {
    const keys = await rows(
      sql<{ name: string; definition: string }>`
        select conname as name, pg_get_constraintdef(oid) as definition from pg_constraint
        where conrelid = 'issue'::regclass and contype = 'f' and conname like 'issue_parent%' order by conname`,
    );
    expect(keys).toEqual([
      {
        name: 'issue_parent_same_project',
        definition: 'FOREIGN KEY (project_id, parent_id) REFERENCES issue(project_id, id)',
      },
    ]);
  });

  it('has the index of an epic’s live children in the one order', async () => {
    const index = await one(
      sql<{
        definition: string;
      }>`select indexdef as definition from pg_indexes where indexname = 'issue_parent_list'`,
    );
    expect(index.definition).toBe(
      'CREATE INDEX issue_parent_list ON public.issue USING btree (project_id, parent_id, ((resolved_at IS NOT NULL)), rank) WHERE ((deleted_at IS NULL) AND (parent_id IS NOT NULL))',
    );
  });
});
