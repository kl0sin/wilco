import { spawn } from 'node:child_process';
import { type AddressInfo, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { assertBuildIsCurrent } from './support/build.js';
import { TEST_MIGRATION_URL, freshDatabase, resetTestDatabase, rows } from './support/db.js';
import { testEnv } from './support/env.js';

// Runs the built entry point, so `pnpm build` must have run first.
const MAIN = fileURLToPath(new URL('../dist/main.js', import.meta.url));
const MIGRATE = fileURLToPath(new URL('../dist/migrate-cli.js', import.meta.url));

// A port nothing listens on, so a process that does start never meets one running on 3000.
async function sparePort(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return String(port);
}

// The process refuses NODE_ENV=test, which only the suites' own applications use.
const processEnv = (overrides: NodeJS.ProcessEnv = {}) =>
  testEnv({ NODE_ENV: 'development', ...overrides });

async function start(
  env: NodeJS.ProcessEnv,
  file = MAIN,
): Promise<{ code: number | null; stderr: string }> {
  const port = env.PORT ?? (await sparePort());
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file], {
      env: { PATH: process.env.PATH ?? '', ...env, PORT: port },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    // A process that starts listening would never exit on its own. The test waits for the exit; this is only its ceiling, sized for a busy machine (quiet, the process exits in under a second; under load it took over 15 s). Shorter than the 60 s test timeout, so the test fails on its assertions instead of timing out.
    const timer = setTimeout(() => child.kill(), 45_000);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

describe('the API process', () => {
  beforeAll(() => assertBuildIsCurrent(MAIN));
  // The spawned API connects to the shared test database: start it from a known state, whatever file ran before this one (vitest orders files by earlier run times, so another file's leftovers, such as a privilege that role-guard.e2e-spec grants on purpose, made the start-up guard refuse intermittently).
  beforeAll(freshDatabase);

  it('exits with 1 under NODE_ENV=test, which turns off the sign-in rate limits', async () => {
    const { code, stderr } = await start(testEnv());
    expect([code, stderr]).toEqual([1, 'NODE_ENV: must not be test for the API process\n']);
  });

  it('exits with 1 when it is given the migration role', async () => {
    const { code, stderr } = await start(processEnv({ DATABASE_URL: TEST_MIGRATION_URL }));
    expect(code).toBe(1);
    expect(stderr).toBe(
      'DATABASE_URL must use the application role, not a role that can create tables.\n',
    );
    // The migration role's password is its name, so this covers both.
    expect(stderr).not.toContain('wilco_migrator');
  });

  it('exits with 1 without naming the URL when the database cannot be reached', async () => {
    const { code, stderr } = await start(
      processEnv({ DATABASE_URL: 'postgres://wilco_migrator:hunter2@127.0.0.1:1/wilco_test' }),
    );
    expect(code).toBe(1);
    expect(stderr).toMatch(/^Cannot start: .+\n$/);
    expect(stderr).not.toContain('wilco_migrator:');
    expect(stderr).not.toContain('hunter2');
  });

  it('exits with 1 when its port is taken', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, resolve));
    const address = blocker.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const { code, stderr } = await start(processEnv({ PORT: String(port) }));
      expect(code).toBe(1);
      // Nest logs the failure too, so the line is looked for, not matched whole.
      expect(stderr).toMatch(/^Cannot start: .*EADDRINUSE/m);
    } finally {
      blocker.close();
    }
  });
});

describe('the migrate command', () => {
  beforeAll(() => assertBuildIsCurrent(MIGRATE));
  afterAll(freshDatabase);
  const tables = sql`select table_name from information_schema.tables where table_schema = 'public'`;

  it('exits with 1 and changes nothing when NODE_ENV=production meets an example password', async () => {
    await resetTestDatabase();
    const { code, stderr } = await start(
      { NODE_ENV: 'production', MIGRATION_DATABASE_URL: TEST_MIGRATION_URL },
      MIGRATE,
    );
    expect([code, stderr]).toEqual([
      1,
      'MIGRATION_DATABASE_URL: must not use an example password from this repository when NODE_ENV=production\n',
    ]);
    expect(await rows(tables)).toEqual([]);
  });
});
