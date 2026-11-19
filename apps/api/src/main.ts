import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/config.js';
import { RoleGuardError } from './db/role-guard.js';

try {
  const config = loadConfig(process.env);
  const app = await createApp(config);
  await app.listen(config.port);
} catch (error) {
  // Errors from pg name the host and the user at most, never the URL or its password. An unreachable localhost gives an AggregateError with an empty message, so fall back to its code, then its name.
  const message =
    error instanceof ConfigError || error instanceof RoleGuardError
      ? error.message
      : `Cannot start: ${
          error instanceof Error
            ? error.message || ('code' in error ? String(error.code) : '') || error.name
            : String(error)
        }`;
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
