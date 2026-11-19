import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { RoleGuardError, assertApplicationRole } from '../src/db/role-guard.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { TEST_APP_URL, TEST_MIGRATION_URL, connect, resetTestDatabase } from './support/db.js';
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
