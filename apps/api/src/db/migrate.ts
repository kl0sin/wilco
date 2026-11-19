import { Migrator } from 'kysely/migration';
import { createDb } from './create-db.js';
import { MIGRATION_NAMES, migrations } from './migrations/index.js';

export function migrationNames(): string[] {
  return [...MIGRATION_NAMES];
}

// Kysely's PostgreSQL adapter holds a session-level advisory lock for the whole run, so concurrent runs are safe.
export async function migrateToLatest(
  databaseUrl: string,
  appRole = 'wilco_app',
): Promise<{ applied: string[] }> {
  const db = createDb(databaseUrl);
  try {
    const migrator = new Migrator({
      db,
      provider: { getMigrations: () => Promise.resolve(migrations(appRole)) },
    });
    // migrateToLatest never throws: it reports the failure in `error`.
    const { error, results } = await migrator.migrateToLatest();
    if (error) throw error;
    return {
      applied: (results ?? [])
        .filter((result) => result.status === 'Success')
        .map((result) => result.migrationName),
    };
  } finally {
    await db.destroy();
  }
}
