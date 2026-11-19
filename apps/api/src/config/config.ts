import { statSync } from 'node:fs';
import { join } from 'node:path';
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
  WEB_DIST: z
    .string({ error: 'must be a path' })
    .refine(
      (path) => statSync(join(path, 'index.html'), { throwIfNoEntry: false })?.isFile() === true,
      'must be a directory that contains index.html',
    )
    .optional(),
  // The migration role's credentials stay with the migrate command.
  MIGRATION_DATABASE_URL: z.undefined({ error: 'must not be set for the API process' }).optional(),
});

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // An empty value counts as unset, so a blank compose or shell variable gets the default.
  const result = schema.safeParse(
    Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')),
  );
  if (!result.success) {
    const lines = new Map<PropertyKey, string>();
    for (const issue of result.error.issues) {
      const name = issue.path[0] ?? 'environment';
      if (!lines.has(name)) lines.set(name, `${String(name)}: ${issue.message}`);
    }
    throw new ConfigError([...lines.values()].join('\n'));
  }
  const { DATABASE_URL, PORT, NODE_ENV, WEB_DIST } = result.data;
  return { databaseUrl: DATABASE_URL, port: PORT, nodeEnv: NODE_ENV, webDist: WEB_DIST };
}
