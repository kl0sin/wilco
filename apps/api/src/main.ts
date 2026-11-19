import { createApp } from './app.js';
import { type Config, ConfigError, loadConfig } from './config/config.js';

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

const app = await createApp(config);
await app.listen(config.port);
