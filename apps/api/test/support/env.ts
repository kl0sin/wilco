import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/config.js';
import { TEST_APP_URL } from './db.js';

export const TEST_ORIGIN = 'http://localhost:3000';

// The files of the test applications' attachments: a directory of this run's own, never the checkout's .data.
export const TEST_ATTACHMENTS_DIR = mkdtempSync(join(tmpdir(), 'wilco-attachments-'));

// The environment every test application starts from. An override of `undefined` removes a setting.
export function testEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: TEST_APP_URL,
    WILCO_BASE_URL: TEST_ORIGIN,
    BETTER_AUTH_SECRET: 'test-only-secret-test-only-secret-0001',
    ALLOWED_EMAIL_DOMAINS: 'example.com,example.org',
    OWNER_EMAIL: 'anna@example.com',
    DEV_SIGN_IN: 'true',
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    ATTACHMENTS_DIR: TEST_ATTACHMENTS_DIR,
    // Mail goes nowhere (each test that sends sets its own transport), so Customer Service can be switched on.
    SMTP_URL: 'log:',
    MAIL_FROM: 'Harbor Systems support <support@example.com>',
    ...overrides,
  };
  // `log:` goes only with the development sign-in (config.ts): an app started without it has no mail unless the test gives one.
  if (env.DEV_SIGN_IN !== 'true' && !('SMTP_URL' in overrides)) {
    env.SMTP_URL = undefined;
    env.MAIL_FROM = undefined;
  }
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined));
}

// Listens on a spare port of the loopback address only, so that requests sent at the same moment share one server instead of each starting its own.
export async function startApp(overrides?: NodeJS.ProcessEnv): Promise<INestApplication> {
  const app = await createApp(loadConfig(testEnv(overrides)));
  await app.listen(0, '127.0.0.1');
  return app;
}
