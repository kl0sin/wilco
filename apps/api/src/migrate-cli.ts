import { migrateToLatest } from './db/migrate.js';

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl) {
  process.stderr.write('MIGRATION_DATABASE_URL: is required\n');
  process.exit(1);
}

try {
  // An empty APP_DB_ROLE falls back to the default role, like an unset one.
  const { applied } = await migrateToLatest(databaseUrl, process.env.APP_DB_ROLE || undefined);
  process.stdout.write(
    applied.length === 0
      ? 'nothing to apply\n'
      : applied.map((name) => `applied ${name}\n`).join(''),
  );
} catch (error) {
  // An unreachable localhost gives an AggregateError (one attempt per address) with an empty message, so fall back to its code.
  const message =
    error instanceof Error
      ? error.message || ('code' in error ? String(error.code) : '') || error.name
      : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
