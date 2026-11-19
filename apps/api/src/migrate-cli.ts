import { migrateToLatest } from './db/migrate.js';

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl) {
  process.stderr.write('MIGRATION_DATABASE_URL: is required\n');
  process.exit(1);
}

try {
  const { applied } = await migrateToLatest(databaseUrl, process.env.APP_DB_ROLE);
  process.stdout.write(
    applied.length === 0
      ? 'nothing to apply\n'
      : applied.map((name) => `applied ${name}\n`).join(''),
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
