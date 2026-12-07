import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/config.js';
import { RoleGuardError } from './db/role-guard.js';

try {
  const config = loadConfig(process.env);
  // NODE_ENV=test turns off the sign-in rate limits, the logger and the example-secret check off loopback: it is for the test suites, which never start this file's process with it.
  if (config.nodeEnv === 'test')
    throw new ConfigError('NODE_ENV: must not be test for the API process');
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
