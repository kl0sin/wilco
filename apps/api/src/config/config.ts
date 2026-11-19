import { z } from 'zod';

export const CONFIG: unique symbol = Symbol('CONFIG');

export type Config = {
  databaseUrl: string;
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  webDist: string | undefined;
};

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const portError = 'must be an integer from 1 to 65535';

// Every message is written here so that no zod default can echo a received value.
const schema = z.object({
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^postgres(ql)?:\/\//, 'must start with postgres:// or postgresql://'),
  PORT: z.coerce
    .number({ error: portError })
    .int(portError)
    .min(1, portError)
    .max(65535, portError)
    .default(3000),
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      error: 'must be development, test or production',
    })
    .default('development'),
  WEB_DIST: z.string({ error: 'must be a path' }).optional(),
});

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const lines = new Map<PropertyKey, string>();
    for (const issue of result.error.issues) {
      const name = issue.path[0] ?? 'environment';
      if (!lines.has(name)) lines.set(name, `${String(name)}: ${issue.message}`);
    }
    throw new ConfigError([...lines.values()].join('\n'));
  }
  const { DATABASE_URL, PORT, NODE_ENV, WEB_DIST } = result.data;
  // An empty WEB_DIST counts as unset, so a blank compose variable does not serve the working directory.
  return {
    databaseUrl: DATABASE_URL,
    port: PORT,
    nodeEnv: NODE_ENV,
    webDist: WEB_DIST || undefined,
  };
}
