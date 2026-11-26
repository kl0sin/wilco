import { sql } from 'kysely';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { RoleGuardError, assertApplicationRole } from '../src/db/role-guard.js';
import { migrateToLatest } from '../src/db/migrate.js';
import {
  TEST_APP_URL,
  TEST_MIGRATION_URL,
  connect,
  freshDatabase,
  resetTestDatabase,
  rows,
} from './support/db.js';
import { testEnv } from './support/env.js';

describe('assertApplicationRole', () => {
  beforeAll(async () => {
    await resetTestDatabase();
    await migrateToLatest(TEST_MIGRATION_URL);
  });

  it('accepts the application role', async () => {
    const db = connect(TEST_APP_URL);
    await expect(assertApplicationRole(db)).resolves.toBeUndefined();
    await db.destroy();
  });

  it('rejects the migration role', async () => {
    const db = connect(TEST_MIGRATION_URL);
    await expect(assertApplicationRole(db)).rejects.toThrow(
      'DATABASE_URL must use the application role',
    );
    await db.destroy();
  });

  it('stops the application from starting as the migration role', async () => {
    await expect(
      createApp(loadConfig(testEnv({ DATABASE_URL: TEST_MIGRATION_URL }))).then((app) =>
        app.init(),
      ),
    ).rejects.toThrow(RoleGuardError);
  });
});

describe('assertApplicationRole and the audit log', () => {
  // These tests leave privileges granted to the application role: put the database back for the next file.
  afterAll(freshDatabase);
  const check = async () => {
    const db = connect(TEST_APP_URL);
    try {
      await assertApplicationRole(db);
    } finally {
      await db.destroy();
    }
  };
  it('passes before the table exists and after a correct migration', async () => {
    await resetTestDatabase();
    await expect(check()).resolves.toBeUndefined();
    await migrateToLatest(TEST_MIGRATION_URL);
    await expect(check()).resolves.toBeUndefined();
  });
  it.each(['update', 'delete', 'truncate'])(
    'refuses a role that may %s audit_log',
    async (privilege) => {
      await freshDatabase();
      await rows(sql`grant ${sql.raw(privilege)} on audit_log to wilco_app`);
      await expect(check()).rejects.toThrow(RoleGuardError);
      await expect(check()).rejects.toThrow('audit_log');
    },
  );
  it.each(['update', 'delete', 'truncate'])(
    'refuses a role that may %s issue_event',
    async (privilege) => {
      await freshDatabase();
      await rows(sql`grant ${sql.raw(privilege)} on issue_event to wilco_app`);
      await expect(check()).rejects.toThrow(RoleGuardError);
      await expect(check()).rejects.toThrow('issue_event');
    },
  );
  it.each(['audit_log', 'issue_event'])(
    'refuses a role that may insert every column of %s',
    async (table) => {
      await freshDatabase();
      await rows(sql`grant insert on ${sql.table(table)} to wilco_app`);
      await expect(check()).rejects.toThrow(RoleGuardError);
      // A database still at 0002 grants a table-wide INSERT on audit_log, so the message also points an operator who has just upgraded at the migrations.
      await expect(check()).rejects.toThrow(
        `DATABASE_URL must use the application role, not a role that can change ${table}. If wilco was just upgraded, run the migrations first (the \`migrate\` service) and start again.`,
      );
    },
  );
  it.each([
    ['audit_log', 'action'],
    ['issue_event', 'kind'],
  ])('refuses a role that may update a column of %s', async (table, column) => {
    await freshDatabase();
    await rows(sql`grant update (${sql.ref(column)}) on ${sql.table(table)} to wilco_app`);
    await expect(check()).rejects.toThrow(RoleGuardError);
    await expect(check()).rejects.toThrow(table);
  });
  it.each([
    'user',
    'project',
    'issue',
    'issue_type',
    'status',
    'sprint',
    'api_token',
    'custom_field',
    'custom_field_project',
    'issue_comment',
    'issue_link',
  ])('refuses a role that may delete %s rows, which history points to', async (table) => {
    await freshDatabase();
    await rows(sql`grant delete on ${sql.table(table)} to wilco_app`);
    await expect(check()).rejects.toThrow(`not a role that can delete ${table} rows`);
  });
  it.each([
    ['update (user_id)', 'the person of a visit'],
    ['update (project_id)', 'the project of a visit'],
    ['delete', 'a visit'],
    ['truncate', 'every visit'],
  ])('refuses a role that may %s on board_visit', async (privilege, _what) => {
    await freshDatabase();
    await rows(sql`grant ${sql.raw(privilege)} on board_visit to wilco_app`);
    await expect(check()).rejects.toThrow(
      'not a role that can change whose visit board_visit holds',
    );
  });
  it.each([
    ['update (kind)', 'the kind of a link'],
    ['update (from_issue_id)', 'the blocking end of a link'],
    ['update (to_issue_id)', 'the blocked end of a link'],
    ['update (created_by)', 'who made a link'],
    ['update (created_at)', 'when a link was made'],
  ])('refuses a role that may %s on issue_link', async (privilege, _what) => {
    await freshDatabase();
    await rows(sql`grant ${sql.raw(privilege)} on issue_link to wilco_app`);
    await expect(check()).rejects.toThrow(
      'not a role that can change what a link in issue_link is',
    );
  });
  it('accepts the role that may remove a link, and refuses one that may also truncate them', async () => {
    await freshDatabase();
    await expect(check()).resolves.toBeUndefined();
    await rows(sql`grant truncate on issue_link to wilco_app`);
    await expect(check()).rejects.toThrow('not a role that can delete issue_link rows');
  });
});
