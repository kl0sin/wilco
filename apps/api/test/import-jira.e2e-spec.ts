import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { historyPageSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { mapIssue } from '../src/import/jira-mapper.js';
import { runImport } from '../src/import/run-import.js';
import { IssueImport } from '../src/issues/issue-import.js';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows, one, rows, TEST_APP_URL } from './support/db.js';
import {
  FAKE_EMAIL,
  FAKE_TOKEN,
  type FakeJira,
  FLEET,
  loopbackOnly,
  startFakeJira,
} from './support/fake-jira.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

// The real mapper, which a test below makes throw once.
vi.mock('../src/import/jira-mapper.js', async (original) => {
  const real = await original<typeof import('../src/import/jira-mapper.js')>();
  return { ...real, mapIssue: vi.fn(real.mapIssue) };
});

describe('import:jira against the fake Jira', () => {
  let f: Fleet;
  let jira: FakeJira;
  let out: string;
  beforeAll(async () => {
    f = await startFleet();
    await signInAs(f.app, 'tom@example.com', 'Tom R.');
    loopbackOnly();
    jira = await startFakeJira();
    out = await mkdtemp(join(tmpdir(), 'wilco-import-'));
  });
  afterAll(async () => {
    await jira?.close();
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
  const fetchArgs = () => [
    '--site',
    jira.url,
    '--project',
    'FLT',
    '--as',
    'anna@example.com',
    '--size-field',
    'customfield_10016',
    '--out',
    out,
  ];
  const runFolders = async () =>
    (await readdir(out)).filter((name) => name.startsWith('FLT-')).sort();

  it('imports every issue with its key, its times and its people, and moves the counter past them', async () => {
    const result = await run(fetchArgs());
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain(
      'Issues written: 5. History rows written: 23. Issues skipped: 0. Placeholder people created: 3.',
    );
    const issues = await rows(sql<{
      number: number;
      title: string;
      created_via: string;
      created_at: Date;
      source: string;
      external_id: string;
      reporter: string;
      assignee: string | null;
    }>`
      select i.number, i.title, i.created_via, i.created_at, i.source, i.external_id, r.name as reporter, a.name as assignee
      from issue i join "user" r on r.id = i.reporter_id left join "user" a on a.id = i.assignee_id order by i.number`);
    expect(issues.map((i) => [i.number, i.reporter, i.assignee])).toEqual([
      [1, 'Anna K.', null],
      [2, 'Piotr', 'Tom R.'],
      [3, 'Anna K.', 'Jan S.'],
      [5, 'Anna K.', null],
      [7, 'Anna K.', 'Tom R.'],
    ]);
    expect(issues.every((i) => i.created_via === 'import' && i.source === 'jira:127.0.0.1')).toBe(
      true,
    );
    expect(issues[4]).toMatchObject({
      title: 'Sync berth schedule from Harbour every 15 minutes',
      external_id: '10042',
      created_at: new Date('2026-03-02T09:14:05.123Z'),
    });
    expect(
      await one(
        sql<{
          n: number;
          locked: boolean;
        }>`select next_issue_number as n, importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ n: 8, locked: false });
  });

  it('shows the imported history through the history route, newest first, with the people and names Jira had', async () => {
    const page = historyPageSchema.parse(
      (await client(f.app, f.anna).get('/issues/FLT-7/history').expect(200)).body,
    );
    expect(page.items.map((e) => e.occurredAt)).toEqual([
      '2026-03-09T16:40:12.004Z',
      '2026-03-06T08:02:47.310Z',
      '2026-03-05T13:21:09.871Z',
      '2026-03-04T10:55:30.000Z',
      '2026-03-03T11:47:18.442Z',
      '2026-03-02T09:30:00.500Z',
      '2026-03-02T09:14:05.123Z',
    ]);
    expect(page.items.every((e) => e.via === 'import' && e.clientName === null)).toBe(true);
    expect(page.items.at(-1)).toMatchObject({
      actor: { name: 'Anna K.' },
      changes: [{ kind: 'created' }],
    });
    expect(page.items[0]).toMatchObject({
      actor: { name: 'Tom R.' },
      changes: [
        {
          kind: 'transitioned',
          field: 'status',
          oldId: f.status('In progress').id,
          newId: f.status('Done').id,
          oldDisplay: 'In progress',
          newDisplay: 'Done',
        },
        {
          kind: 'field_changed',
          field: 'resolution',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: 'Done',
        },
      ],
    });
    expect(page.items[1]?.changes).toEqual([
      {
        kind: 'field_changed',
        field: 'assignee',
        oldId: expect.any(String),
        newId: expect.any(String),
        oldDisplay: 'Piotr',
        newDisplay: 'Tom R.',
      },
    ]);
    const blocked = historyPageSchema.parse(
      (await client(f.app, f.anna).get('/issues/FLT-3/history').expect(200)).body,
    );
    expect(blocked.items[0]).toMatchObject({
      actor: { name: 'Jan S.' },
      changes: [
        { field: 'status', oldId: f.status('To do').id, newId: null, newDisplay: 'Blocked' },
        // A type item: the mapped side is a wilco type id, the unmapped side display text only (Review Focus 4).
        {
          kind: 'field_changed',
          field: 'type',
          oldId: f.type('Task').id,
          newId: null,
          oldDisplay: 'Task',
          newDisplay: 'Story',
        },
      ],
    });
  });

  it('writes the description as Markdown, and opens the project for new issues after the highest number', async () => {
    const issue = (await client(f.app, f.anna).get('/issues/FLT-7').expect(200)).body as {
      description: string;
      status: { name: string };
      resolution: string | null;
    };
    expect(issue.description.startsWith('## Why\n\nBerth times in Fleet are **often stale**')).toBe(
      true,
    );
    expect(issue).toMatchObject({ status: { name: 'Done' }, resolution: null });
    expect((await createIssue(f, { title: 'After the import' })).key).toBe('FLT-8');
  });

  it('keeps every raw response and the report in the run folder, and nothing else', async () => {
    const [folder] = await runFolders();
    const files = (await readdir(join(out, folder ?? ''))).sort();
    expect(files).toEqual([
      'changelog-10001-0.json',
      'changelog-10002-0.json',
      'changelog-10003-0.json',
      'changelog-10005-0.json',
      'changelog-10042-0.json',
      'changelog-10042-4.json',
      'fetched.json',
      expect.stringMatching(/^report-\d{8}T\d{6}Z-[0-9a-f]{8}\.md$/),
      'run.json',
      'search-0001.json',
      'search-0002.json',
      'search-0003.json',
    ]);
    const report = await readFile(
      join(out, folder ?? '', files.find((name) => name.startsWith('report-')) ?? ''),
      'utf8',
    );
    expect(report).toContain('| Sprint | 1 |');
    expect(report).toContain('| Rank | 1 |');
    expect(report).toContain('| status | Blocked | 2 |');
    expect(report).toContain('| type | Story | 2 |');
  });

  it('records the run in the audit log with counts only', async () => {
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({
      actor_id: f.anna.userId,
      via: 'import',
      outcome: 'success',
      target_id: f.fleet.id,
      // unmapped: issue fields (FLT-2 size 2, FLT-3 status and type, FLT-5 priority, FLT-7 resolution and size) and history values (FLT-3 Blocked and Story, FLT-5 Critical, FLT-7 resolution Done and size 3)
      details: {
        runId: expect.any(String),
        replay: false,
        issues: 5,
        events: 23,
        placeholders: 3,
        unmapped: 11,
      },
    });
  });

  it('writes nothing twice when it runs again', async () => {
    const before = {
      issues: await rows(sql`select id from issue order by id`),
      events: await eventRows(),
    };
    await rows(
      sql`update issue set source = 'jira:127.0.0.1', external_id = 'wilco-8' where number = 8`,
    ); // FLT-8 above would block the re-run (decision 5)
    const result = await run(fetchArgs());
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain(
      'Issues written: 0. History rows written: 0. Issues skipped: 0. Placeholder people created: 0.',
    );
    expect(await rows(sql`select id from issue order by id`)).toEqual(before.issues);
    expect(await eventRows()).toEqual(before.events);
    expect(
      await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`),
    ).toEqual({ n: 9 });
  });

  it('replays a run from its folder without asking Jira', async () => {
    const [folder] = await runFolders();
    const asked = jira.requests.length;
    // A leading `--`, as pnpm might pass it, is dropped (decision 1).
    const result = await run(
      ['--', '--replay', join(out, folder ?? ''), '--project', 'FLT', '--as', 'anna@example.com'],
      { NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL },
    );
    expect(result).toMatchObject({ code: 0, stderr: '' });
    expect(result.stdout).toContain('Replayed from the run folder. Issues written: 0.');
    expect(jira.requests.length).toBe(asked);
  });

  it('skips an issue the database refuses, carries on, and opens the project again', async () => {
    // A history entry in the future breaks issue_event's occurred_at <= recorded_at (decision 26).
    const future = {
      id: '10009',
      key: 'FLT-9',
      fields: { ...FLEET.issues[0]?.fields, summary: 'From the future' },
    };
    const changelogs = {
      ...FLEET.changelogs,
      '10009': [
        {
          id: '10901',
          author: null,
          created: '2099-01-01T00:00:00.000+0000',
          items: [
            {
              field: 'summary',
              fieldtype: 'jira',
              fieldId: 'summary',
              from: null,
              fromString: 'a',
              to: null,
              toString: 'b',
            },
          ],
        },
      ],
    };
    const other = await startFakeJira({
      fixture: { issues: [...FLEET.issues, future], changelogs },
    });
    try {
      const result = await run([
        '--site',
        other.url,
        '--project',
        'FLT',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain(
        'Issues written: 0. History rows written: 0. Issues skipped: 1.',
      );
      expect(result.stdout).toContain('FLT-9 (database refused: 23514)');
      expect(await rows(sql`select 1 from issue where number = 9`)).toEqual([]);
      expect(
        await one(
          sql<{
            locked: boolean;
          }>`select importing_since is not null as locked from project where key = 'FLT'`,
        ),
      ).toEqual({ locked: false });
    } finally {
      await other.close();
    }
  });

  it('refuses a token on the command line', async () => {
    const result = await run([...fetchArgs(), '--token', FAKE_TOKEN]);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/Unknown option '--token'/);
    expect(result.stderr).not.toContain(FAKE_TOKEN);
  });

  it('never repeats a stray argument, which may be the token', async () => {
    const result = await run([...fetchArgs(), FAKE_TOKEN]);
    expect(result).toMatchObject({
      code: 1,
      stderr: 'This command takes no positional arguments; give every value with its option.\n',
    });
  });
  it('skips an issue the mapper cannot map, names only the error, and opens the project again', async () => {
    const [folder] = await runFolders();
    vi.mocked(mapIssue).mockImplementationOnce(() => {
      throw new TypeError('Jira text Anna K. wrote');
    });
    const result = await run([
      '--replay',
      join(out, folder ?? ''),
      '--project',
      'FLT',
      '--as',
      'anna@example.com',
    ]);
    expect(result).toMatchObject({ code: 0, stderr: '' });
    // The folder may also hold FLT-9 (two fetches in one second sort by their random part), so only FLT-1's line is asserted.
    expect(result.stdout).toContain(
      '## Issues skipped\n\n- FLT-1 (could not be mapped: TypeError)\n',
    );
    expect(result.stdout).not.toContain('Anna K. wrote');
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  });

  it('stops on any other failure, records it, keeps the project locked, and a replay finishes it', async () => {
    const [folder] = await runFolders();
    const replay = [
      '--replay',
      join(out, folder ?? ''),
      '--project',
      'FLT',
      '--as',
      'anna@example.com',
    ];
    const write = vi
      .spyOn(IssueImport.prototype, 'write')
      .mockRejectedValueOnce(new Error(`connection to ${TEST_APP_URL} lost`));
    try {
      const result = await run(replay);
      expect(result).toMatchObject({ code: 1, stdout: '' });
      expect(result.stderr).toBe(
        `The import stopped: Error. The project stays locked; run again with --replay ${join(out, folder ?? '')} to finish.\n`,
      );
      expect((await auditRows('jira_imported')).at(-1)).toMatchObject({
        outcome: 'failed',
        details: expect.objectContaining({ replay: true, issues: 0, events: 0 }),
      });
      expect(
        await one(
          sql<{
            locked: boolean;
          }>`select importing_since is not null as locked from project where key = 'FLT'`,
        ),
      ).toEqual({ locked: true });
    } finally {
      write.mockRestore();
    }
    expect(await run(replay)).toMatchObject({ code: 0, stderr: '' });
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({ outcome: 'success' });
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  });

  it('refuses a replay of another project, and a size field given to a replay', async () => {
    const [folder] = await runFolders();
    const replay = ['--replay', join(out, folder ?? ''), '--as', 'anna@example.com'];
    expect(await run([...replay, '--project', 'HRB'])).toMatchObject({
      code: 1,
      stderr: 'The run folder holds FLT, not HRB.\n',
    });
    expect(
      await run([...replay, '--project', 'FLT', '--size-field', 'customfield_10016']),
    ).toMatchObject({
      code: 1,
      stderr: expect.stringContaining('a replay uses the one its run folder was fetched with'),
    });
  });
  it('appends what Jira added to an issue already imported, and says so', async () => {
    const later = {
      id: '10999',
      author: null,
      created: '2026-03-20T08:00:00.000+0000',
      items: [
        {
          field: 'summary',
          fieldtype: 'jira',
          fieldId: 'summary',
          from: null,
          fromString: 'Old',
          to: null,
          toString: 'New',
        },
      ],
    };
    const moved = await startFakeJira({
      fixture: { ...FLEET, changelogs: { ...FLEET.changelogs, '10001': [later] } },
    });
    try {
      const result = await run([
        '--site',
        moved.url,
        '--project',
        'FLT',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain('Issues written: 0. History rows written: 1.');
      expect(result.stdout).toContain('| issue_changed_since_first_import | 1 |');
      expect(await rows(sql`select 1 from issue_event where external_id = '10999:0'`)).toHaveLength(
        1,
      );
    } finally {
      await moved.close();
    }
  });

  it('records a failure to finish as a failure, and keeps the project locked', async () => {
    const [folder] = await runFolders();
    const replay = [
      '--replay',
      join(out, folder ?? ''),
      '--project',
      'FLT',
      '--as',
      'anna@example.com',
    ];
    const before = (await auditRows('jira_imported')).length;
    const finish = vi
      .spyOn(IssueImport.prototype, 'finish')
      .mockRejectedValueOnce(new Error('lost'));
    try {
      const result = await run(replay);
      expect(result).toMatchObject({ code: 1, stdout: '' });
      expect(result.stderr).toContain('The import stopped: Error. The project stays locked');
    } finally {
      finish.mockRestore();
    }
    expect((await auditRows('jira_imported')).slice(before).map((e) => e.outcome)).toEqual([
      'failed',
    ]);
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: true });
    expect(await run(replay)).toMatchObject({ code: 0, stderr: '' });
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  });

  it('writes issues in the order of their numbers, whatever order Jira lists them in', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' })
      .expect(201);
    const fields = FLEET.issues[0]?.fields ?? {};
    const harbour = await startFakeJira({
      fixture: {
        issues: [
          { id: '20010', key: 'HRB-10', fields },
          { id: '20002', key: 'HRB-2', fields },
        ],
        changelogs: { '20010': [], '20002': [] },
      },
    });
    try {
      const result = await run([
        '--site',
        harbour.url,
        '--project',
        'HRB',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      const ranked = await rows(
        sql<{
          number: number;
        }>`select i.number from issue i join project p on p.id = i.project_id where p.key = 'HRB' order by i.rank`,
      );
      expect(ranked.map((r) => r.number)).toEqual([2, 10]);
    } finally {
      await harbour.close();
    }
  });

  // Decision 5 and 18: an issue the mapper skips is counted and named (review finding: no command-level test reached this branch).
  it('counts and names an issue the mapper skips', async () => {
    const base = FLEET.issues[0];
    if (!base) throw new Error('fixture');
    const stray = await startFakeJira({
      fixture: {
        issues: [{ id: '30030', key: 'FLT-30', fields: { ...base.fields, created: 'not a time' } }],
        changelogs: { '30030': [] },
      },
    });
    try {
      const result = await run([
        '--site',
        stray.url,
        '--project',
        'FLT',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain(
        'Issues written: 0. History rows written: 0. Issues skipped: 1.',
      );
      expect(result.stdout).toContain('## Issues skipped\n\n- FLT-30\n');
    } finally {
      await stray.close();
    }
  });

  // Decision 16's two passes hold over the whole run (review finding): FLT-1 names Tom only by an old assignee item, FLT-2 has his user object.
  it('names a person from any user object of the run before an old assignee item', async () => {
    const old = {
      id: '19001',
      author: null,
      created: '2026-02-24T10:00:00.000+0000',
      items: [
        {
          field: 'assignee',
          fieldtype: 'jira',
          fieldId: 'assignee',
          from: null,
          fromString: null,
          to: '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004',
          toString: 'Tom Rogers',
        },
      ],
    };
    const renamed = await startFakeJira({
      fixture: { ...FLEET, changelogs: { ...FLEET.changelogs, '10001': [old] } },
    });
    try {
      const result = await run([
        '--site',
        renamed.url,
        '--project',
        'FLT',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain('| Tom R. | wilco person |');
      expect(result.stdout).not.toContain('Tom Rogers');
      expect(await rows(sql`select 1 from "user" where name = 'Tom Rogers'`)).toEqual([]);
    } finally {
      await renamed.close();
    }
  });

  // Jira keeps an issue's id when it moves it; FLT-1 (10001) now listed in Harbour as HRB-3 (review finding).
  it('skips an issue Jira moved from a project already imported, and names it', async () => {
    const flt1 = FLEET.issues.find((i) => i.key === 'FLT-1');
    if (!flt1) throw new Error('fixture');
    const harbour = await startFakeJira({
      fixture: {
        issues: [{ ...flt1, key: 'HRB-3' }],
        changelogs: { '10001': FLEET.changelogs['10001'] ?? [] },
      },
    });
    try {
      const result = await run([
        '--site',
        harbour.url,
        '--project',
        'HRB',
        '--as',
        'anna@example.com',
        '--out',
        out,
      ]);
      expect(result).toMatchObject({ code: 0, stderr: '' });
      expect(result.stdout).toContain(
        'Issues written: 0. History rows written: 0. Issues skipped: 1.',
      );
      expect(result.stdout).toContain('- HRB-3 (imported into another project)\n');
      expect(
        await rows(
          sql`select 1 from issue i join project p on p.id = i.project_id where p.key = 'HRB' and i.number = 3`,
        ),
      ).toEqual([]);
    } finally {
      await harbour.close();
    }
  });

  it('says the import is recorded when its report cannot be printed', async () => {
    const [folder] = await runFolders();
    let stderr = '';
    const code = await runImport(
      ['--replay', join(out, folder ?? ''), '--project', 'FLT', '--as', 'anna@example.com'],
      { NODE_ENV: 'test', DATABASE_URL: TEST_APP_URL },
      {
        out: () => {
          throw new Error('stdout closed');
        },
        err: (t) => (stderr += t),
      },
    );
    expect({ code, stderr }).toEqual({
      code: 0,
      stderr:
        'The import finished and is recorded, but its report could not be printed or saved (Error).\n',
    });
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({ outcome: 'success' });
  });
});
