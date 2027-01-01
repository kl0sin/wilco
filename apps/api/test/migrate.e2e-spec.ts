import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { migrations } from '../src/db/migrations/index.js';
import { migrateToLatest, migrationNames } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, resetTestDatabase } from './support/db.js';

describe('migrations', () => {
  beforeEach(resetTestDatabase);

  it('applies every shipped migration to an empty database', async () => {
    const { applied } = await migrateToLatest(TEST_MIGRATION_URL);
    expect(applied).toEqual(migrationNames());
    expect(applied[0]).toBe('0001_baseline');
  });

  it('ends with the mailed invitations (0048)', () => {
    expect(migrationNames().at(-1)).toBe('0048_invitation_mail');
  });

  it('applies nothing the second time', async () => {
    await migrateToLatest(TEST_MIGRATION_URL);
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([]);
  });

  it('survives two runs at once', async () => {
    const [a, b] = await Promise.all([
      migrateToLatest(TEST_MIGRATION_URL),
      migrateToLatest(TEST_MIGRATION_URL),
    ]);
    expect([...a.applied, ...b.applied].sort()).toEqual(migrationNames());
  });
});

describe('application role', () => {
  beforeEach(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('reads and writes working tables', async () => {
    const db = connect(TEST_APP_URL);
    await sql`insert into organisation (name) values ('Fleet')`.execute(db);
    const { rows } = await sql<{
      name: string;
    }>`select name from organisation where name = 'Fleet'`.execute(db);
    expect(rows).toEqual([{ name: 'Fleet' }]);
    await db.destroy();
  });

  it('reads which migrations are applied', async () => {
    const db = connect(TEST_APP_URL);
    const { rows } = await sql<{
      name: string;
    }>`select name from kysely_migration order by name`.execute(db);
    expect(rows.map((row) => row.name)).toEqual(migrationNames());
    await db.destroy();
  });

  it.each([
    ['create a table', sql`create table sneaky (id int)`],
    ['drop a table', sql`drop table organisation`],
    ['alter a table', sql`alter table organisation add column extra text`],
    ['truncate a table', sql`truncate organisation`],
    ['create a temporary table', sql`create temp table sneaky (id int)`],
    ['rewrite migration history', sql`delete from kysely_migration`],
  ])('cannot %s', async (_label, statement) => {
    const db = connect(TEST_APP_URL);
    await expect(statement.execute(db)).rejects.toMatchObject({ code: '42501' });
    await db.destroy();
  });
});

// Release planning's migration (0029, release planning design, "The migration"): on a database that held projects before it, every delivery project gets one planned next release named by the rule from its newest release, and an Ideas project none.
describe('the next release of projects made before 0029', () => {
  beforeEach(resetTestDatabase);

  it('names the next row from the newest release, 1.0 without one, and none for Ideas', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      // 0029 and every later one, which Kysely applies only in order.
      for (const name of migrationNames()) if (name >= '0029') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const one = async <T>(statement: ReturnType<typeof sql<T>>) =>
        (await statement.execute(db)).rows[0]!;
      const org = await one(
        sql<{ id: string }>`insert into organisation (name) values ('Dispatch') returning id`,
      );
      const anna = await one(
        sql<{
          id: string;
        }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const project = (key: string, kind: string) =>
        one(
          sql<{
            id: string;
          }>`insert into project (org_id, key, name, kind, created_by) values (${org.id}, ${key}, ${key}, ${kind}, ${anna.id}) returning id`,
        );
      const dsp = await project('DSP', 'delivery');
      await project('DPF', 'delivery');
      await project('IDEA', 'ideas');
      // Dispatch shipped 2.3 by Done and has 2.4 open by environments.
      const repo = await one(sql<{ id: string }>`
        with c as (insert into code_connection (org_id, github_url, api_url, app_id, slug, client_id, account, private_key, webhook_secret, client_secret)
          values (${org.id}, 'https://github.com', 'https://api.github.com', 1, 'wilco', 'c', 'dispatch-team', 'k', 's', 's') returning id),
        i as (insert into code_installation (connection_id, github_id, account) select id, 7, 'dispatch-team' from c returning id)
        insert into code_repository (installation_id, github_id, full_name) select id, 5, 'dispatch-team/dispatch-web' from i returning id`);
      const env = (name: string, position: number) =>
        one(
          sql<{
            id: string;
          }>`insert into code_environment (project_id, name, position, repository_id, branch) values (${dsp.id}, ${name}, ${position}, ${repo.id}, ${name}) returning id`,
        );
      const staging = await env('staging', 0);
      const production = await env('production', 1);
      await sql`insert into code_release (project_id, name, cut_at, shipped_at) values (${dsp.id}, '2.3', '2026-11-20T10:00:00Z', '2026-11-20T10:00:00Z')`.execute(
        db,
      );
      await sql`insert into code_release (project_id, name, cut_at, cut_from_id, ships_to_id, to_sha, to_branch) values (${dsp.id}, '2.4', '2026-12-01T10:00:00Z', ${staging.id}, ${production.id}, ${'a'.repeat(40)}, 'staging')`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0029_release_planning',
      '0030_mcp_oauth',
      '0031_text_search',
      '0032_code_account_type',
      '0033_user_last_seen',
      '0034_issue_event_actor',
      '0035_live',
      '0036_code_rules',
      '0037_code_rule_runs',
      '0038_branch_deleted',
      '0039_invitations',
      '0040_customer_service',
      '0041_request_text',
      '0042_request_kind',
      '0043_epic_branch',
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ key: string; name: string; created_by: string | null }>`
        select p.key, r.name, r.created_by from code_release r join project p on p.id = r.project_id
        where r.cut_at is null order by p.key`.execute(check);
      expect(rows).toEqual([
        { key: 'DPF', name: '1.0', created_by: null },
        { key: 'DSP', name: '2.5', created_by: null },
      ]);
      // The open 2.4 stays open beside its planned 2.5.
      const { rows: open } = await sql<{ name: string }>`
        select name from code_release where cut_at is not null and shipped_at is null`.execute(
        check,
      );
      expect(open).toEqual([{ name: '2.4' }]);
    } finally {
      await check.destroy();
    }
  });
});

// When people were last seen (0033, connect and people design): everyone who signed in before it is seen at the latest of their sign-up and their sessions' last renewal; a placeholder from an import never signed in.
describe('last seen of people made before 0033', () => {
  beforeEach(resetTestDatabase);

  it('takes the latest session renewal, else the sign-up, and leaves placeholders unseen', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0033') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const person = async (name: string, email: string, createdAt: string) =>
        (
          await sql<{
            id: string;
          }>`insert into "user" (name, email, created_at) values (${name}, ${email}, ${createdAt}) returning id`.execute(
            db,
          )
        ).rows[0]!.id;
      const anna = await person('Anna K.', 'anna@example.com', '2026-10-01T09:00:00Z');
      await person('Piotr', 'piotr@example.com', '2026-11-02T09:00:00Z');
      await person(
        'Ewa N.',
        'jira-0123456789abcdef01234567@placeholder.invalid',
        '2026-11-03T09:00:00Z',
      );
      for (const [token, updated] of [
        ['a', '2026-12-01T10:00:00Z'],
        ['b', '2026-12-08T16:30:00Z'],
      ] as const)
        await sql`insert into session (user_id, token, expires_at, updated_at) values (${anna}, ${token}, now() + interval '1 day', ${updated})`.execute(
          db,
        );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0033_user_last_seen',
      '0034_issue_event_actor',
      '0035_live',
      '0036_code_rules',
      '0037_code_rule_runs',
      '0038_branch_deleted',
      '0039_invitations',
      '0040_customer_service',
      '0041_request_text',
      '0042_request_kind',
      '0043_epic_branch',
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ name: string; last_seen_at: Date | null }>`
        select name, last_seen_at from "user" order by name`.execute(check);
      expect(rows.map((row) => [row.name, row.last_seen_at?.toISOString() ?? null])).toEqual([
        ['Anna K.', '2026-12-08T16:30:00.000Z'],
        ['Ewa N.', null],
        ['Piotr', '2026-11-02T09:00:00.000Z'],
      ]);
    } finally {
      await check.destroy();
    }
  });
});

// Code rules' ledger per issue and event (0037, code rules design, decision 9): on a database whose ledger was per rule, the runs of one issue and event that two rules wrote (a reorder) become one, the run that moved kept; runs of other events stay.
describe('the code rules ledger of a database made before 0037', () => {
  beforeEach(resetTestDatabase);

  it('keeps one run per issue and event, the one that moved', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0037') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const one = async <T>(statement: ReturnType<typeof sql<T>>) =>
        (await statement.execute(db)).rows[0]!;
      const org = await one(
        sql<{ id: string }>`insert into organisation (name) values ('Dispatch') returning id`,
      );
      const anna = await one(
        sql<{
          id: string;
        }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const dsp = await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, kind, created_by) values (${org.id}, 'DSP', 'Dispatch', 'delivery', ${anna.id}) returning id`,
      );
      const type = await one(
        sql<{
          id: string;
        }>`insert into issue_type (project_id, name, icon, level, position) values (${dsp.id}, 'Task', 'task', 'standard', 0) returning id`,
      );
      const status = (name: string, position: number) =>
        one(
          sql<{
            id: string;
          }>`insert into status (project_id, name, category, color, position) values (${dsp.id}, ${name}, ${position === 0 ? 'todo' : 'in_progress'}, 'st-todo', ${position}) returning id`,
        );
      const todo = await status('To do', 0);
      const review = await status('Code review', 1);
      const working = await status('In progress', 2);
      const item = await one(
        sql<{
          id: string;
        }>`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${dsp.id}, 1, ${type.id}, ${todo.id}, 'Route sheet drops the last stop', ${anna.id}, 'a1') returning id`,
      );
      const rule = (position: number, to: string, base: string | null, trigger = 'pr_ready') =>
        one(
          sql<{
            id: string;
          }>`insert into code_rule (project_id, position, trigger, base_pattern, to_status_id) values (${dsp.id}, ${position}, ${trigger}, ${base}, ${to}) returning id`,
        );
      // Two rules hear the same event (into main, and into any branch): the first moved it; after a reorder the other skipped it.
      const first = await rule(1, review.id, 'main');
      const second = await rule(0, working.id, null);
      const run = (ruleId: string, subject: string, trigger: string, state: string) =>
        sql`insert into code_rule_run (rule_id, issue_id, subject, occurred_at, cause, state, reason, created_at) values (${ruleId}, ${item.id}, ${subject}, now(), ${JSON.stringify({ trigger })}, ${state}, ${state === 'skipped' ? 'already_there' : null}, ${state === 'moved' ? '2026-12-11T10:00:00Z' : '2026-12-11T09:00:00Z'})`.execute(
          db,
        );
      const pr = 'pr:00000000-0000-4000-8000-000000000133';
      await run(second.id, pr, 'pr_ready', 'skipped');
      await run(first.id, pr, 'pr_ready', 'moved');
      // The same pull request's merge is another event.
      const merged = await rule(2, working.id, 'main', 'pr_merged');
      await run(merged.id, pr, 'pr_merged', 'skipped');
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0037_code_rule_runs',
      '0038_branch_deleted',
      '0039_invitations',
      '0040_customer_service',
      '0041_request_text',
      '0042_request_kind',
      '0043_epic_branch',
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ trigger: string; state: string; failures: number }>`
        select cause->>'trigger' as trigger, state, failures from code_rule_run order by trigger`.execute(
        check,
      );
      expect(rows).toEqual([
        { trigger: 'pr_merged', state: 'skipped', failures: 0 },
        { trigger: 'pr_ready', state: 'moved', failures: 0 },
      ]);
    } finally {
      await check.destroy();
    }
  });
});

// One source for a request's words (0041, Customer Service design, "What the customer sent is the issue's"): a request raised before it kept its title and message on its own row and left the issue's description empty; after it, the issue holds the customer's words, replacing a title or description the team wrote meanwhile, and the row no longer has them.
describe('a request raised before 0041', () => {
  beforeEach(resetTestDatabase);

  it('moves its title and message onto the issue', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0041') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const one = async <T>(statement: ReturnType<typeof sql<T>>) =>
        (await statement.execute(db)).rows[0]!;
      const org = await one(
        sql<{ id: string }>`insert into organisation (name) values ('Dispatch') returning id`,
      );
      const anna = await one(
        sql<{
          id: string;
        }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const dsp = await one(
        sql<{
          id: string;
        }>`insert into project (org_id, key, name, kind, created_by) values (${org.id}, 'DSP', 'Dispatch', 'delivery', ${anna.id}) returning id`,
      );
      const type = await one(
        sql<{
          id: string;
        }>`insert into issue_type (project_id, name, icon, level, position) values (${dsp.id}, 'Task', 'task', 'standard', 0) returning id`,
      );
      const todo = await one(
        sql<{
          id: string;
        }>`insert into status (project_id, name, category, color, position) values (${dsp.id}, 'To do', 'todo', 'st-todo', 0) returning id`,
      );
      const company = await one(
        sql<{
          id: string;
        }>`insert into customer_company (org_id, name) values (${org.id}, 'Northwind Logistics') returning id`,
      );
      const issue = (number: number, title: string, description: string) =>
        one(
          sql<{
            id: string;
          }>`insert into issue (project_id, number, type_id, status_id, title, description, reporter_id, rank) values (${dsp.id}, ${number}, ${type.id}, ${todo.id}, ${title}, ${description}, ${anna.id}, ${`a${number}`}) returning id`,
        );
      const raised = await issue(1, 'Scanner fix for gate 3', 'Firmware 2.1 suspected.');
      await issue(2, 'Rotate the dock keys', 'Every quarter.');
      await sql`insert into service_request (issue_id, company_id, number, title, message) values (${raised.id}, ${company.id}, 1, 'Gate 3 scanner offline', 'It stopped at 9.')`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0041_request_text',
      '0042_request_kind',
      '0043_epic_branch',
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ title: string; description: string }>`
        select title, description from issue order by number`.execute(check);
      expect(rows).toEqual([
        { title: 'Gate 3 scanner offline', description: 'It stopped at 9.' },
        { title: 'Rotate the dock keys', description: 'Every quarter.' },
      ]);
      const { rows: columns } = await sql<{ column_name: string }>`
        select column_name from information_schema.columns
        where table_name = 'service_request' and column_name in ('title', 'message')`.execute(
        check,
      );
      expect(columns).toEqual([]);
    } finally {
      await check.destroy();
    }
  });
});

// After 0041 (reviews of 2026-12-17): a request keeps the kind its customer chose (read back where exactly one kind maps its type), the default kinds get their one-line help, and a team file the replaced description drew comes back to the strip.
describe('requests raised before 0042', () => {
  beforeEach(resetTestDatabase);

  it("reads back their kind, fills the default kinds' help and frees team files from the description", async () => {
    const db = connect(TEST_MIGRATION_URL);
    const ids: Record<string, string> = {};
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0042') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const one = async <T>(statement: ReturnType<typeof sql<T>>) =>
        (await statement.execute(db)).rows[0]!;
      const id = async (statement: ReturnType<typeof sql<{ id: string }>>) =>
        (await one(statement)).id;
      const org = await id(sql`insert into organisation (name) values ('Dispatch') returning id`);
      const anna = await id(
        sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const dsp = await id(
        sql`insert into project (org_id, key, name, kind, created_by) values (${org}, 'DSP', 'Dispatch', 'delivery', ${anna}) returning id`,
      );
      const type = (name: string, position: number) =>
        id(
          sql`insert into issue_type (project_id, name, icon, level, position) values (${dsp}, ${name}, 'task', 'standard', ${position}) returning id`,
        );
      const bug = await type('Bug', 0);
      const task = await type('Task', 1);
      const todo = await id(
        sql`insert into status (project_id, name, category, color, position) values (${dsp}, 'To do', 'todo', 'st-todo', 0) returning id`,
      );
      const company = await id(
        sql`insert into customer_company (org_id, name) values (${org}, 'Northwind Logistics') returning id`,
      );
      const kind = (label: string, description: string, typeId: string, position: number) =>
        id(
          sql`insert into service_request_kind (project_id, label, description, issue_type_id, position) values (${dsp}, ${label}, ${description}, ${typeId}, ${position}) returning id`,
        );
      ids.broken = await kind('Something is broken', '', bug, 0);
      await kind('I have a question', 'Ask us.', task, 1);
      await kind("I'd like something new", '', task, 2);
      const request = async (number: number, typeId: string) => {
        const issue = await id(
          sql`insert into issue (project_id, number, type_id, status_id, title, description, reporter_id, rank) values (${dsp}, ${number}, ${typeId}, ${todo}, ${`Request ${number}`}, 'It stopped at 9.', ${anna}, ${`a${number}`}) returning id`,
        );
        await sql`insert into service_request (issue_id, company_id, number) values (${issue}, ${company}, ${number})`.execute(
          db,
        );
        return issue;
      };
      ids.one = await request(1, bug);
      ids.two = await request(2, task);
      // A team picture the request's description drew before 0041 replaced it.
      await sql`insert into attachment (issue_id, project_id, name, kind, size, sha256, uploader_id, in_description) values (${ids.one}, ${dsp}, 'plan.png', 'png', 10, sha256('x'), ${anna}, true)`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0042_request_kind',
      '0043_epic_branch',
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows: requests } = await sql<{ number: number; kind_id: string | null }>`
        select number, kind_id from service_request order by number`.execute(check);
      // Request 2's type is mapped by two kinds: which one was chosen is not known.
      expect(requests).toEqual([
        { number: 1, kind_id: ids.broken },
        { number: 2, kind_id: null },
      ]);
      const { rows: kinds } = await sql<{ label: string; description: string }>`
        select label, description from service_request_kind order by position`.execute(check);
      expect(kinds).toEqual([
        {
          label: 'Something is broken',
          description: 'It worked before, or it should work and does not.',
        },
        { label: 'I have a question', description: 'Ask us.' },
        { label: "I'd like something new", description: 'An idea that would help your work.' },
      ]);
      const { rows: files } = await sql<{ in_description: boolean }>`
        select in_description from attachment`.execute(check);
      expect(files).toEqual([{ in_description: false }]);
    } finally {
      await check.destroy();
    }
  });
});

// 0044 (sprints switch design, "Calls the controller made" 1): every project made before keeps its sprints, an Ideas project has none.
describe('projects made before 0044', () => {
  beforeEach(resetTestDatabase);

  it('keep their sprints, and an Ideas project has none', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0044') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const id = async (statement: ReturnType<typeof sql<{ id: string }>>) =>
        (await statement.execute(db)).rows[0]!.id;
      const org = await id(sql`insert into organisation (name) values ('Dispatch') returning id`);
      const anna = await id(
        sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      for (const [key, kind] of [
        ['DSP', 'delivery'],
        ['DPF', 'delivery'],
        ['IDEA', 'ideas'],
      ] as const)
        await sql`insert into project (org_id, key, name, kind, created_by) values (${org}, ${key}, ${key}, ${kind}, ${anna})`.execute(
          db,
        );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0044_project_sprints',
      '0045_request_told',
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ key: string; sprints: boolean }>`
        select key, sprints from project order by key`.execute(check);
      expect(rows).toEqual([
        { key: 'DPF', sprints: true },
        { key: 'DSP', sprints: true },
        { key: 'IDEA', sprints: false },
      ]);
    } finally {
      await check.destroy();
    }
  });
});

// 0046 (minors list, "Ideas boards made on 0.1.0"): an Ideas board made on 0.1.0 got the template's demo options in Area and Customer segments. Those its fields still have that no issue holds or ever held, and that no person added, retired or restored, go; every other option stays. The fields are found by their role on an Ideas board, whatever they are called now.
describe('Ideas boards made on 0.1.0', () => {
  beforeEach(resetTestDatabase);

  it('lose the demo options no issue holds or ever held, and keep the rest', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const ids = new Map<string, string>();
    const option = (label: string) => {
      const id = crypto.randomUUID();
      ids.set(label, id);
      return { id, label, color: 'st-todo', retired: false };
    };
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0046') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const id = async (statement: ReturnType<typeof sql<{ id: string }>>) =>
        (await statement.execute(db)).rows[0]!.id;
      const org = await id(sql`insert into organisation (name) values ('Dispatch') returning id`);
      const anna = await id(
        sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const project = (key: string, kind: string) =>
        id(
          sql`insert into project (org_id, key, name, kind, created_by) values (${org}, ${key}, ${key}, ${kind}, ${anna}) returning id`,
        );
      const ideas = await project('IDEA', 'ideas');
      const dsp = await project('DSP', 'delivery');
      const field = (name: string, type: string, options: unknown[], position: number) =>
        id(
          sql`insert into custom_field (org_id, name, type, options, position, created_by) values (${org}, ${name}, ${type}, ${JSON.stringify(options)}, ${position}, ${anna}) returning id`,
        );
      // Area renamed since; a person added Yard.
      const area = await field(
        'Product area',
        'select',
        ['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot', 'Yard'].map(option),
        0,
      );
      const segments = await field(
        'Customer segments',
        'multi_select',
        ['Parcel carriers', 'Grocery', 'Retail', 'Pharma'].map(option),
        1,
      );
      // A field of the same name and a demo label, made by a person, with no role.
      const plain = await field(
        'Area',
        'select',
        [{ id: crypto.randomUUID(), label: 'Billing', color: 'st-todo', retired: false }],
        2,
      );
      const type = await id(
        sql`insert into issue_type (project_id, name, icon, level, position) values (${ideas}, 'Idea', 'idea', 'standard', 0) returning id`,
      );
      for (const [fieldId, role, projectId] of [
        [area, 'area', ideas],
        [segments, 'segments', ideas],
        [plain, null, dsp],
      ] as const)
        await sql`insert into custom_field_project (project_id, field_id, enabled, required, type_ids, role) values (${projectId}, ${fieldId}, true, false, ${role === null ? null : [type]}, ${role})`.execute(
          db,
        );
      const status = await id(
        sql`insert into status (project_id, name, category, color, position) values (${ideas}, 'New, waiting to be looked at', 'todo', 'st-todo', 0) returning id`,
      );
      const idea = (number: number, values: Record<string, unknown>, deleted = false) =>
        id(
          sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank, custom_values, deleted_at, deleted_by) values (${ideas}, ${number}, ${type}, ${status}, ${`Idea ${number}`}, ${anna}, ${`a${number}`}, ${JSON.stringify(values)}, ${deleted ? new Date() : null}, ${deleted ? anna : null}) returning id`,
        );
      // Holds Planning and Grocery now, held Driver app and Retail before.
      const first = await idea(1, {
        [area]: ids.get('Planning'),
        [segments]: [ids.get('Grocery')],
      });
      // A deleted idea holds Pharma.
      await idea(2, { [segments]: [ids.get('Pharma')] }, true);
      const changed = (fieldId: string, before: unknown, after: unknown) =>
        sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind, field_key, old_value, new_value) values (${first}, ${ideas}, ${anna}, 'user', 'web', gen_random_uuid(), 'field_changed', ${fieldId}, ${JSON.stringify(before)}, ${JSON.stringify(after)})`.execute(
          db,
        );
      await changed(area, ids.get('Driver app'), ids.get('Planning'));
      await changed(segments, [ids.get('Retail'), ids.get('Grocery')], [ids.get('Grocery')]);
      // A person retired Customer portal and brought it back.
      await sql`insert into audit_log (org_id, actor_id, actor_kind, via, action, target_type, target_id, outcome, details) values (${org}, ${anna}, 'user', 'web', 'custom_field_changed', 'custom_field', ${area}, 'success', ${JSON.stringify({ fields: ['options'], optionIds: [ids.get('Customer portal')] })})`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0046_ideas_demo_options',
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ name: string; labels: string[]; version: number }>`
        select name, array(select o->>'label' from jsonb_array_elements(options) o) as labels, version
        from custom_field order by position`.execute(check);
      expect(rows).toEqual([
        {
          name: 'Product area',
          labels: ['Driver app', 'Customer portal', 'Planning', 'Yard'],
          version: 2,
        },
        { name: 'Customer segments', labels: ['Grocery', 'Retail', 'Pharma'], version: 2 },
        { name: 'Area', labels: ['Billing'], version: 1 },
      ]);
    } finally {
      await check.destroy();
    }
  });
});

// 0046 after review (B1, I1): a demo option a saved view filters on, live or removed, or one a person recoloured (the audit names no option for a recolour, decision 26), or one with a role on a board stays, though no issue ever held it.
describe('Ideas boards made on 0.1.0, with saved views and a recoloured option', () => {
  beforeEach(resetTestDatabase);

  it('keep what a view names, a recoloured option and one with a role', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const ids = new Map<string, string>();
    const option = (label: string) => {
      const id = crypto.randomUUID();
      ids.set(label, id);
      return { id, label, color: label === 'Depot' ? 'st-review' : 'st-todo', retired: false };
    };
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0046') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const id = async (statement: ReturnType<typeof sql<{ id: string }>>) =>
        (await statement.execute(db)).rows[0]!.id;
      const org = await id(sql`insert into organisation (name) values ('Dispatch') returning id`);
      const anna = await id(
        sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      );
      const ideas = await id(
        sql`insert into project (org_id, key, name, kind, created_by) values (${org}, 'IDEA', 'Ideas', 'ideas', ${anna}) returning id`,
      );
      const area = await id(
        sql`insert into custom_field (org_id, name, type, options, position, created_by) values (${org}, 'Area', 'select', ${JSON.stringify(['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot'].map(option))}, 0, ${anna}) returning id`,
      );
      const type = await id(
        sql`insert into issue_type (project_id, name, icon, level, position) values (${ideas}, 'Idea', 'idea', 'standard', 0) returning id`,
      );
      await sql`insert into custom_field_project (project_id, field_id, enabled, required, type_ids, role, option_roles) values (${ideas}, ${area}, true, false, ${[type]}, 'area', ${JSON.stringify({ [ids.get('Driver app')!]: 'later' })})`.execute(
        db,
      );
      // Anna saved a view of the ideas about billing before any idea was put there, and removed one about planning.
      const view = (name: string, label: string, position: number, removed: boolean) =>
        sql`insert into project_view (project_id, page, name, query, position, created_by, updated_by, removed_at) values (${ideas}, 'ideas', ${name}, ${`f-${area}=${ids.get(label)}`}, ${position}, ${anna}, ${anna}, ${removed ? new Date() : null})`.execute(
          db,
        );
      await view('Billing ideas', 'Billing', 0, false);
      await view('Planning ideas', 'Planning', 1, true);
      // Anna recoloured Depot: the audit names the field's options, no option id.
      await sql`insert into audit_log (org_id, actor_id, actor_kind, via, action, target_type, target_id, outcome, details) values (${org}, ${anna}, 'user', 'web', 'custom_field_changed', 'custom_field', ${area}, 'success', ${JSON.stringify({ fields: ['options'], optionIds: [] })})`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    await migrateToLatest(TEST_MIGRATION_URL);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ labels: string[]; version: number }>`
        select array(select o->>'label' from jsonb_array_elements(options) o) as labels, version from custom_field`.execute(
        check,
      );
      expect(rows).toEqual([
        { labels: ['Driver app', 'Planning', 'Billing', 'Depot'], version: 2 },
      ]);
    } finally {
      await check.destroy();
    }
  });
});

// 0047 (minors list, "A fork's pull request with the same branch name counts"): a pull request heard before knows nothing of its head repository, so it keeps the match by its head branch's name.
describe('pull requests heard before 0047', () => {
  beforeEach(resetTestDatabase);

  it('know no fork and still match their branch by name', async () => {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0047') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      const { rows } = await sql<{ id: string }>`
        with o as (insert into organisation (name) values ('Dispatch') returning id),
        c as (insert into code_connection (org_id, github_url, api_url, app_id, slug, client_id, account, private_key, webhook_secret, client_secret)
          select id, 'https://github.com', 'https://api.github.com', 1, 'wilco', 'c', 'dispatch-team', 'k', 's', 's' from o returning id),
        i as (insert into code_installation (connection_id, github_id, account) select id, 7, 'dispatch-team' from c returning id)
        insert into code_repository (installation_id, github_id, full_name) select id, 5, 'dispatch-team/dispatch-web' from i returning id`.execute(
        db,
      );
      const repo = rows[0]!.id;
      await sql`insert into code_branch (repository_id, name) values (${repo}, 'fix/dsp-12-night-shift')`.execute(
        db,
      );
      await sql`insert into code_pull_request (repository_id, number, title, state, head_branch, base_branch, author_login, opened_at, updated_at, url)
        values (${repo}, 280, 'Night shift log', 'open', 'fix/dsp-12-night-shift', 'main', 'jan-s', now(), now(), 'https://github.com/dispatch-team/dispatch-web/pull/280')`.execute(
        db,
      );
    } finally {
      await db.destroy();
    }
    expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual([
      '0047_pull_request_fork',
      '0048_invitation_mail',
    ]);
    const check = connect(TEST_MIGRATION_URL);
    try {
      const { rows } = await sql<{ number: number; from_fork: boolean | null }>`
        select p.number, p.from_fork from code_branch b
        join code_pull_request p on p.repository_id = b.repository_id and p.head_branch = b.name and p.from_fork is not true`.execute(
        check,
      );
      expect(rows).toEqual([{ number: 280, from_fork: null }]);
    } finally {
      await check.destroy();
    }
  });
});

// Invitations by mail (0048, email sign-in design): the outbox takes the new kind, over the mail already in it.
describe('the mail queued before 0048', () => {
  beforeEach(resetTestDatabase);

  it('stays as it was, and an invitation goes beside it', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const queue = (kind: string) =>
      sql`insert into mail_outbox ("to", kind, subject, text, html) values ('lena@northwind.example', ${kind}, ${kind}, 'text', 'html')`.execute(
        db,
      );
    const mails = async () =>
      (await sql`select * from mail_outbox order by subject`.execute(db)).rows;
    try {
      const before = migrations('wilco_app');
      for (const name of migrationNames()) if (name >= '0048') delete before[name];
      const { error } = await new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(before) },
      }).migrateToLatest();
      if (error) throw error;
      for (const kind of ['sign_in', 'welcome', 'replied', 'solved']) await queue(kind);
      await sql`update mail_outbox set sent_at = now() where kind = 'solved'`.execute(db);
      await expect(queue('invitation')).rejects.toMatchObject({ code: '23514' });
      const filled = await mails();
      expect(filled).toHaveLength(4);
      expect((await migrateToLatest(TEST_MIGRATION_URL)).applied).toEqual(['0048_invitation_mail']);
      expect(await mails()).toEqual(filled);
      await queue('invitation');
      await expect(queue('postcard')).rejects.toMatchObject({ code: '23514' });
    } finally {
      await db.destroy();
    }
  });
});
