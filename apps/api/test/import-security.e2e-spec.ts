import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { runImport } from '../src/import/run-import.js';
import { assertBuildIsCurrent } from './support/build.js';
import { auditRows, one, rows, TEST_APP_URL, TEST_MIGRATION_URL } from './support/db.js';
import {
  FAKE_EMAIL,
  FAKE_TOKEN,
  type FakeJiraOptions,
  loopbackOnly,
  startFakeJira,
} from './support/fake-jira.js';
import { type Fleet, startFleet } from './support/fleet.js';

const CLI = fileURLToPath(new URL('../dist/import/import-cli.js', import.meta.url));
const BASIC = Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64');
const SECRETS = [FAKE_TOKEN, BASIC, FAKE_EMAIL];

describe('the import command refuses and keeps secrets', () => {
  let f: Fleet;
  // Made when the file loads: the it.each tables below are built before beforeAll runs.
  const out = mkdtempSync(join(tmpdir(), 'wilco-import-sec-'));
  beforeAll(async () => {
    loopbackOnly();
    f = await startFleet();
  });
  afterAll(async () => {
    await f?.app.close();
    await rm(out, { recursive: true, force: true });
  });
  const ENV = {
    NODE_ENV: 'test',
    DATABASE_URL: TEST_APP_URL,
    JIRA_EMAIL: FAKE_EMAIL,
    JIRA_API_TOKEN: FAKE_TOKEN,
  };
  const run = async (args: string[], env: NodeJS.ProcessEnv = ENV) => {
    let stdout = '';
    let stderr = '';
    const code = await runImport(args, env, {
      out: (t) => (stdout += t),
      err: (t) => (stderr += t),
    });
    return { code, stdout, stderr };
  };
  const base = (site: string) => [
    '--site',
    site,
    '--project',
    'FLT',
    '--as',
    'anna@example.com',
    '--out',
    out,
  ];
  // Every file under the run folders, as text.
  const stored = async () => {
    const texts: string[] = [];
    for (const name of await readdir(out, { recursive: true })) {
      const path = join(out, name);
      if ((await stat(path)).isFile()) texts.push(await readFile(path, 'utf8'));
    }
    return texts.join('\n');
  };
  const nothingWritten = async () => {
    expect(await rows(sql`select 1 from issue`)).toEqual([]);
    expect(await auditRows('jira_imported')).toEqual([]);
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  };

  it.each<[string, string[], NodeJS.ProcessEnv, string]>([
    // A site that must never be reached is .invalid, so a regressed refusal fails on DNS (and on loopbackOnly) instead of reaching a host.
    [
      'no site and no replay',
      ['--project', 'FLT', '--as', 'anna@example.com'],
      ENV,
      '--site is required',
    ],
    [
      'plain http to a real host',
      base('http://jira.example.invalid'),
      ENV,
      '--site must use https',
    ],
    [
      'a site with credentials',
      base('https://anna:hunter2@jira.example.invalid'),
      ENV,
      '--site must be the bare address',
    ],
    [
      'a site with a path',
      base('https://jira.example.invalid/jira'),
      ENV,
      '--site must be the bare address',
    ],
    [
      'no token in the environment',
      base('https://jira.example.invalid'),
      { ...ENV, JIRA_API_TOKEN: undefined },
      'JIRA_API_TOKEN is required',
    ],
    [
      'no email in the environment',
      base('https://jira.example.invalid'),
      { ...ENV, JIRA_EMAIL: undefined },
      'JIRA_EMAIL is required',
    ],
    [
      'production',
      base('https://jira.example.invalid'),
      { ...ENV, NODE_ENV: 'production' },
      'development instance only',
    ],
    [
      'NODE_ENV unset',
      base('https://jira.example.invalid'),
      { ...ENV, NODE_ENV: undefined },
      'development instance only',
    ],
    [
      'the migration role set beside it',
      base('https://jira.example.invalid'),
      { ...ENV, MIGRATION_DATABASE_URL: TEST_MIGRATION_URL },
      'MIGRATION_DATABASE_URL must not be set',
    ],
    [
      'no database',
      base('https://jira.example.invalid'),
      { ...ENV, DATABASE_URL: undefined },
      'DATABASE_URL is required',
    ],
    [
      // Nothing listens on port 1; the URL's password must not come back in the message.
      'a database that cannot be reached',
      base('https://jira.example.invalid'),
      { ...ENV, DATABASE_URL: 'postgres://wilco_app:hunter2@127.0.0.1:1/wilco_test_m5' },
      'The import could not start (Error, ECONNREFUSED). Nothing was written to wilco.',
    ],
    [
      'a project key that is not one',
      [
        '--site',
        'https://jira.example.invalid',
        '--project',
        'FLT" OR 1=1',
        '--as',
        'anna@example.com',
      ],
      ENV,
      '--project must be a project key',
    ],
    [
      'a size field that is not a field id',
      [...base('https://jira.example.invalid'), '--size-field', 'summary,reporter'],
      ENV,
      '--size-field must be a field id',
    ],
    [
      'a stray argument, which may be the token',
      [...base('https://jira.example.invalid'), FAKE_TOKEN],
      ENV,
      'takes no positional arguments',
    ],
    [
      'an option without its value',
      ['--project', 'FLT', '--as', 'anna@example.com', '--site'],
      ENV,
      'An option is missing its value.',
    ],
    // parseArgs' own message for this one spans three lines.
    [
      'an option whose value looks like an option',
      ['--site', '--project', 'FLT', '--as', 'anna@example.com'],
      ENV,
      'An option is missing its value.',
    ],
    [
      'an unknown option not worth naming, carrying the token',
      [...base('https://jira.example.invalid'), `--Tok=${FAKE_TOKEN}`],
      ENV,
      'An unknown option was given.',
    ],
    [
      'no --as',
      ['--site', 'https://jira.example.invalid', '--project', 'FLT'],
      ENV,
      '--as is required',
    ],
    // A relative or empty path would resolve inside apps/api, in the checkout (review finding).
    [
      'an empty --out',
      [...base('https://jira.example.invalid').slice(0, -1), ''],
      ENV,
      '--out must be an absolute path.',
    ],
    [
      'a relative --out',
      [...base('https://jira.example.invalid').slice(0, -1), 'runs'],
      ENV,
      '--out must be an absolute path.',
    ],
    [
      'an empty --replay',
      ['--replay', '', '--project', 'FLT', '--as', 'anna@example.com'],
      ENV,
      '--replay must be an absolute path.',
    ],
    [
      '--out given to a replay',
      ['--replay', out, '--out', out, '--project', 'FLT', '--as', 'anna@example.com'],
      ENV,
      '--out is given when fetching; a replay writes its report into the run folder.',
    ],
    [
      'site and replay together',
      [...base('https://jira.example.invalid'), '--replay', out],
      ENV,
      'either --site or --replay',
    ],
  ])('refuses to run with %s, and contacts nothing', async (_name, args, env, message) => {
    const result = await run(args, env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr.trim().split('\n')).toHaveLength(1);
    for (const secret of [...SECRETS, 'hunter2'])
      expect(result.stderr + result.stdout).not.toContain(secret);
    await nothingWritten();
  });

  it('refuses the migration role as DATABASE_URL, before writing anything', async () => {
    const jira = await startFakeJira();
    try {
      const result = await run(base(jira.url), { ...ENV, DATABASE_URL: TEST_MIGRATION_URL });
      expect(result).toMatchObject({ code: 1 });
      expect(result.stderr).toContain('DATABASE_URL must use the application role');
      await nothingWritten();
    } finally {
      await jira.close();
    }
  });

  it('refuses to follow a redirect', async () => {
    const elsewhere = await startFakeJira();
    const jira = await startFakeJira({ redirectMyselfTo: `${elsewhere.url}/rest/api/3/myself` });
    try {
      const result = await run(base(jira.url));
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('Could not read GET /rest/api/3/myself from Jira');
      expect(elsewhere.requests).toEqual([]);
      await nothingWritten();
    } finally {
      await jira.close();
      await elsewhere.close();
    }
  });

  it.each<[string, FakeJiraOptions, NodeJS.ProcessEnv, string]>([
    [
      'a 401',
      {},
      { ...ENV, JIRA_API_TOKEN: 'fake-jira-token-wrong-0000000000' },
      'Jira refused the credentials (401) on GET /rest/api/3/myself',
    ],
    [
      'a 429',
      {
        fail: {
          path: /changelog/,
          status: 429,
          headers: { 'retry-after': '30', 'ratelimit-reason': 'jira-quota-tenant-based' },
        },
      },
      ENV,
      '(Retry-After 30, jira-quota-tenant-based)',
    ],
    [
      'a 503',
      { fail: { path: /search\/jql/, status: 503 } },
      ENV,
      'Jira answered 503 on GET /rest/api/3/search/jql?',
    ],
  ])(
    'stops on %s, writes nothing to wilco, and never shows a secret',
    async (_name, options, env, message) => {
      const jira = await startFakeJira(options);
      try {
        const result = await run(base(jira.url), env);
        expect(result.code).toBe(1);
        expect(result.stderr).toContain(message);
        const everything = result.stdout + result.stderr + (await stored());
        // What this run actually sent, not only the fixture's pair: the 401 row sends another token.
        const sent = [
          env.JIRA_API_TOKEN ?? '',
          env.JIRA_EMAIL ?? '',
          Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64'),
        ];
        for (const secret of [...SECRETS, ...sent]) expect(everything).not.toContain(secret);
        await nothingWritten();
      } finally {
        await jira.close();
      }
    },
  );

  it('runs as the built script and refuses without a site, in one line', async () => {
    assertBuildIsCurrent(CLI);
    const child = spawnSync(
      process.execPath,
      [CLI, '--project', 'FLT', '--as', 'anna@example.com'],
      {
        env: {
          PATH: process.env.PATH ?? '',
          NODE_ENV: 'test',
          DATABASE_URL: TEST_APP_URL,
          JIRA_EMAIL: FAKE_EMAIL,
          JIRA_API_TOKEN: FAKE_TOKEN,
        },
        encoding: 'utf8',
      },
    );
    expect(child.status).toBe(1);
    expect(child.stderr.trim().split('\n')).toEqual([
      expect.stringContaining('--site is required'),
    ]);
    expect(child.stdout + child.stderr).not.toContain(FAKE_TOKEN);
  });

  it('never prints, stores or records the token, the header or the email on a run that succeeds', async () => {
    const jira = await startFakeJira();
    try {
      const result = await run(base(jira.url));
      expect(result.code).toBe(0);
      const database =
        (
          await rows(sql<{ text: string }>`
        select coalesce(string_agg(t::text, ' '), '') as text from (
          select row_to_json(a)::text as t from audit_log a union all select row_to_json(e)::text from issue_event e
          union all select row_to_json(i)::text from issue i union all select row_to_json(u)::text from "user" u where email like '%@placeholder.invalid'
        ) rows`)
        )[0]?.text ?? '';
      const everything = result.stdout + result.stderr + (await stored()) + database;
      for (const secret of SECRETS) expect(everything).not.toContain(secret);
      // Jira sends Jan's address; the raw files blank it (decision 4), and the output, the reports and the database never had it.
      expect(everything).not.toContain('jan@example.org');
    } finally {
      await jira.close();
    }
  });
});
