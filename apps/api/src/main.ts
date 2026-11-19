import { createApp } from './app.js';
import { type Config, ConfigError, loadConfig } from './config/config.js';
import { KYSELY } from './db/db.module.js';
import { assertApplicationRole } from './db/role-guard.js';

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

const app = await createApp(config);

try {
  await assertApplicationRole(app.get(KYSELY));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  // Errors from pg name the host and the user at most, never the URL or its password. An unreachable localhost gives an AggregateError with an empty message, so fall back to its code.
  process.stderr.write(
    message.startsWith('DATABASE_URL')
      ? `${message}\n`
      : `Cannot connect to the database:${message || (error instanceof Error && 'code' in error ? String(error.code) : 'unknown error')}\n`,
  );
  process.exit(1);
}

await app.listen(config.port);
