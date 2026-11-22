import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FAKE_EMAIL,
  FAKE_TOKEN,
  FLEET,
  type FakeJira,
  type FakeJiraOptions,
  type JiraFixture,
  loopbackOnly,
  startFakeJira,
} from '../../test/support/fake-jira.js';
import { credentialsFrom, fetchProject, ImportRefused, readRun, siteOf } from './jira-site.js';
import { jiraHistorySchema } from './jira-types.js';

const CREDENTIALS = { email: FAKE_EMAIL, token: FAKE_TOKEN };

describe('the Jira schemas', () => {
  it('reads an item without toString as null, never as the inherited function, and keeps unknown keys', () => {
    const history = jiraHistorySchema.parse({
      id: '1',
      created: '2026-03-02T09:14:05.123+0000',
      items: [{ field: 'Flagged', extra: 1 }],
    });
    expect(history.items[0]).toEqual({
      field: 'Flagged',
      fieldtype: null,
      fieldId: null,
      from: null,
      fromString: null,
      to: null,
      toString: null,
      extra: 1,
    });
    expect(history.author).toBeNull();
  });
});

describe('siteOf', () => {
  it('takes only a bare https site, or http on localhost', () => {
    expect(siteOf('https://jira.example.net').origin).toBe('https://jira.example.net');
    expect(siteOf('https://jira.example.net/').origin).toBe('https://jira.example.net');
    for (const local of ['http://localhost:8080', 'http://127.0.0.1:9', 'http://[::1]:9'])
      expect(siteOf(local).protocol).toBe('http:');
    const refusals: [string | undefined, RegExp][] = [
      [undefined, /--site is required/],
      ['', /--site is required/],
      ['jira.example.net', /bare address/],
      ['http://jira.example.net', /must use https/],
      ['http://localhost.example.net', /must use https/],
      ['ftp://jira.example.net', /must use https/],
      ['https://anna:secret@jira.example.net', /bare address/],
      ['https://jira.example.net/jira', /bare address/],
      ['https://jira.example.net/?x=1', /bare address/],
      ['https://jira.example.net/#x', /bare address/],
    ];
    for (const [text, message] of refusals)
      expect(() => siteOf(text), String(text)).toThrow(message);
  });
  it('never repeats what it was given', () => {
    expect(() => siteOf('https://anna:hunter2@jira.example.net')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('hunter2') }),
    );
  });
});

describe('credentialsFrom', () => {
  it('reads both variables and names the one that is missing, never a value', () => {
    expect(credentialsFrom({ JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: FAKE_TOKEN })).toEqual(
      CREDENTIALS,
    );
    expect(() => credentialsFrom({ JIRA_API_TOKEN: FAKE_TOKEN })).toThrow('JIRA_EMAIL is required');
    expect(() => credentialsFrom({ JIRA_EMAIL: FAKE_EMAIL, JIRA_API_TOKEN: '' })).toThrow(
      'JIRA_API_TOKEN is required',
    );
  });
});

describe('fetchProject against the fake Jira', () => {
  let jira: FakeJira;
  let root: string;
  beforeAll(async () => {
    loopbackOnly();
    root = await mkdtemp(join(tmpdir(), 'wilco-site-'));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));
  afterEach(() => jira.close());
  const fetchInto = async (
    name: string,
    options: FakeJiraOptions = {},
    credentials = CREDENTIALS,
  ) => {
    jira = await startFakeJira(options);
    const dir = join(root, name);
    const result = await fetchProject({
      site: siteOf(jira.url),
      credentials,
      projectKey: 'FLT',
      sizeField: 'customfield_10016',
      dir,
      runId: '019aa0c0-0000-7000-8000-000000000001',
    }).then(
      (summary) => ({ summary, error: null }),
      (error: unknown) => ({ summary: null, error }),
    );
    return { dir, ...result };
  };

  it('pages through search and every changelog, and stores each body as it came', async () => {
    const { dir, summary, error } = await fetchInto('complete');
    expect(error).toBeNull();
    expect(summary).toEqual({ issues: 5, requests: 10 }); // myself, 3 search pages, FLT-1/2/3/5 one changelog page each, FLT-7 two
    expect((await readdir(dir)).sort()).toEqual([
      'changelog-10001-0.json',
      'changelog-10002-0.json',
      'changelog-10003-0.json',
      'changelog-10005-0.json',
      'changelog-10042-0.json',
      'changelog-10042-4.json',
      'fetched.json',
      'run.json',
      'search-0001.json',
      'search-0002.json',
      'search-0003.json',
    ]);
    expect(jira.requests.map((r) => r.path)).toEqual([
      '/rest/api/3/myself',
      expect.stringMatching(
        /^\/rest\/api\/3\/search\/jql\?jql=project\+%3D\+FLT\+ORDER\+BY\+key\+ASC&fields=summary%2Cdescription%2C.*%2Ccustomfield_10016&maxResults=50$/,
      ),
      expect.stringMatching(/&nextPageToken=page-2$/),
      expect.stringMatching(/&nextPageToken=page-4$/),
      '/rest/api/3/issue/10001/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10002/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10003/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10005/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10042/changelog?startAt=0&maxResults=100',
      '/rest/api/3/issue/10042/changelog?startAt=4&maxResults=100',
    ]);
    const page = JSON.parse(await readFile(join(dir, 'search-0003.json'), 'utf8'));
    expect(page).toMatchObject({ isLast: true, issues: [{ id: '10042', key: 'FLT-7' }] });
    for (const file of await readdir(dir))
      expect((await stat(join(dir, file))).mode & 0o777).toBe(0o600);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
  });

  it('reads a stored run back, every changelog oldest first, without the network', async () => {
    const { dir } = await fetchInto('read-back');
    await jira.close();
    const run = await readRun(dir);
    expect(run).toMatchObject({
      projectKey: 'FLT',
      sizeField: 'customfield_10016',
      site: jira.url,
    });
    expect(run.issues.map((i) => i.key)).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-5', 'FLT-7']);
    expect(run.changelogs.get('10042')?.map((h) => h.id)).toEqual([
      '10201',
      '10202',
      '10203',
      '10204',
      '10205',
      '10206',
    ]);
    expect(run.changelogs.get('10001')).toEqual([]);
    jira = await startFakeJira(); // for afterEach
  });

  it('sends Basic auth and keeps the token and every email out of every file', async () => {
    const { dir } = await fetchInto('secrets');
    expect(jira.requests.every((r) => r.authorized)).toBe(true);
    const basic = Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64');
    for (const file of await readdir(dir)) {
      const text = await readFile(join(dir, file), 'utf8');
      for (const secret of [FAKE_TOKEN, basic, FAKE_EMAIL, 'jan@example.org'])
        expect(text, file).not.toContain(secret);
    }
    expect(await readFile(join(dir, 'search-0002.json'), 'utf8')).toContain('"emailAddress":null'); // FLT-3's assignee is Jan
  });

  it('refuses an issue id that is not a number, before it reaches a path', async () => {
    const hostile = {
      issues: FLEET.issues.slice(0, 1).map((issue) => ({ ...issue, id: '../../../escaped' })),
      changelogs: {},
    };
    const { dir, error } = await fetchInto('hostile', { fixture: hostile });
    expect((error as Error).message).toMatch(
      /^Jira answered GET \/rest\/api\/3\/search\/jql\?.* with a body this command does not understand\.$/,
    );
    expect(jira.requests.some((r) => r.path.includes('escaped'))).toBe(false);
    expect(await readdir(root)).not.toContain('escaped');
    expect(await readdir(dir)).not.toContain('fetched.json');
  });

  it.each<[string, 'search' | 'changelog']>([
    ['a search page token that repeats', 'search'],
    ['an empty changelog page that is not the last', 'changelog'],
  ])('stops when Jira does not move on: %s', async (_name, stall) => {
    const { error } = await fetchInto(`stall-${stall}`, { stall });
    expect((error as Error).message).toMatch(
      /^Jira answered GET .* without moving on after .*\. Nothing was written to wilco\.$/,
    );
    expect(jira.requests.length).toBeLessThan(10);
  });

  it('holds only invented data in the fixture', async () => {
    const text = await readFile(
      new URL('../../test/fixtures/jira/fleet.json', import.meta.url),
      'utf8',
    );
    expect(text).not.toContain('atlassian.net');
    expect([...new Set(text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g))]).toEqual(['jan@example.org']);
    expect([...new Set(text.match(/\b(?:712020|557058):[\w-]+/g))].sort()).toEqual([
      '557058:f0000000-0000-4000-8000-automation01',
      '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001',
      '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002',
      '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004',
      '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003',
    ]);
  });

  it('stops on 401 at /myself, says so, and leaves no fetched.json', async () => {
    const { dir, error } = await fetchInto(
      'refused',
      {},
      { email: FAKE_EMAIL, token: 'wrong-token' },
    );
    expect(error).toEqual(
      new ImportRefused(
        'Jira refused the credentials (401) on GET /rest/api/3/myself. Check JIRA_EMAIL and JIRA_API_TOKEN.',
      ),
    );
    expect(await readdir(dir)).not.toContain('fetched.json');
    expect(jira.requests).toHaveLength(1);
  });

  it('refuses a stored run that misses the changelog of an issue', async () => {
    const { dir } = await fetchInto('missing-changelog');
    await rm(join(dir, 'changelog-10003-0.json'));
    await expect(readRun(dir)).rejects.toThrow(/misses the changelog of an issue: fetch again\.$/);
  });

  it('fetches and reads an issue Jira lists twice once', async () => {
    const first = FLEET.issues[0] as JiraFixture['issues'][number];
    const twice = { issues: [first, first], changelogs: { [first.id]: [] } };
    const { dir, summary } = await fetchInto('twice', { fixture: twice, searchPage: 1 });
    expect(summary).toEqual({ issues: 1, requests: 4 }); // myself, two search pages, one changelog
    expect((await readRun(dir)).issues.map((i) => i.key)).toEqual(['FLT-1']);
  });

  it('refuses a stored run whose run.json names a size field that is not one', async () => {
    const { dir } = await fetchInto('edited-run');
    const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
    await writeFile(join(dir, 'run.json'), JSON.stringify({ ...run, sizeField: 'constructor' }));
    await expect(readRun(dir)).rejects.toThrow(/run\.json is not what Jira sends/);
  });

  it('refuses a stored run whose run.json names a run id that is not a uuid, as the audit entry needs one', async () => {
    const { dir } = await fetchInto('edited-run-id');
    const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
    await writeFile(join(dir, 'run.json'), JSON.stringify({ ...run, runId: 'not-a-run' }));
    await expect(readRun(dir)).rejects.toThrow(/run\.json is not what Jira sends/);
  });

  it('stops on 429 with Retry-After, the reason and how far it got', async () => {
    const { dir, error } = await fetchInto('limited', {
      fail: {
        path: /\/issue\/10005\/changelog/,
        status: 429,
        headers: { 'retry-after': '30', 'ratelimit-reason': 'jira-burst-based' },
      },
    });
    expect((error as Error).message).toBe(
      'Jira answered 429 on GET /rest/api/3/issue/10005/changelog?startAt=0&maxResults=100 (Retry-After 30, jira-burst-based) after 3 search pages and 3 of 5 changelogs. Nothing was written to wilco; run again later.',
    );
    const files = await readdir(dir);
    expect(files).toContain('failed.json');
    expect(files).not.toContain('fetched.json');
    await expect(readRun(dir)).rejects.toThrow(/did not finish fetching/);
  });

  it('stops on any other answer, a 500 included', async () => {
    const { error } = await fetchInto('broken', { fail: { path: /search\/jql/, status: 500 } });
    expect((error as Error).message).toBe(
      'Jira answered 500 on GET ' +
        jira.requests[1]?.path +
        ' after 0 search pages and 0 of 0 changelogs. Nothing was written to wilco.',
    );
  });

  it('stops on isLast', async () => {
    const { summary } = await fetchInto('pages', { searchPage: 5 });
    expect(summary?.issues).toBe(5);
    expect(jira.requests.filter((r) => r.path.includes('search/jql'))).toHaveLength(1);
  });

  it('stops with a message and failed.json when the body breaks off halfway', async () => {
    const { dir, error } = await fetchInto('reset', {
      answer: {
        path: /search\/jql/,
        send: (res: ServerResponse) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.write('{"issues":[', () => res.destroy());
        },
      },
    });
    expect(error).toBeInstanceOf(ImportRefused);
    expect((error as Error).message).toMatch(
      /^Could not read GET \/rest\/api\/3\/search\/jql\?\S+ from Jira \(.+\)\.$/,
    );
    expect(JSON.parse(await readFile(join(dir, 'failed.json'), 'utf8'))).toMatchObject({
      request: expect.stringMatching(/^GET \/rest\/api\/3\/search\/jql\?/),
      status: null,
    });
  });

  it('stops reading a body past 50 MB, without waiting for its end', async () => {
    const chunk = Buffer.alloc(1_000_000, ' ');
    const { dir, error } = await fetchInto('endless', {
      answer: {
        path: /search\/jql/,
        send: (res: ServerResponse) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          const more = () => {
            while (!res.destroyed && res.write(chunk));
            if (!res.destroyed) res.once('drain', more);
          };
          more();
        },
      },
    });
    expect((error as Error).message).toMatch(
      /^Jira answered GET \/rest\/api\/3\/search\/jql\?\S+ with a body over 50 MB\.$/,
    );
    expect(await readdir(dir)).toContain('failed.json');
  });

  it('stops when /myself answers without an account', async () => {
    const { dir, error } = await fetchInto('anonymous', {
      fail: { path: /\/myself$/, status: 200, body: {} },
    });
    expect(error).toEqual(
      new ImportRefused(
        'Jira answered GET /rest/api/3/myself without an account: the credentials were not applied.',
      ),
    );
    expect(await readdir(dir)).toEqual(['failed.json', 'run.json']);
    expect(jira.requests).toHaveLength(1);
  });

  it('keeps emails and the credentials out of failed.json, even when Jira echoes them, and cuts the body', async () => {
    const basic = Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64');
    const { dir } = await fetchInto('echo', {
      fail: {
        path: /search\/jql/,
        status: 400,
        body: {
          errorMessages: ['Bad request'],
          reporter: { emailAddress: 'jan@example.org' },
          headers: { authorization: `Basic ${basic}` },
          echoed: `${FAKE_EMAIL} ${FAKE_TOKEN}`,
          padding: 'x'.repeat(20_000),
        },
      },
    });
    const text = await readFile(join(dir, 'failed.json'), 'utf8');
    for (const secret of [basic, FAKE_TOKEN, FAKE_EMAIL, 'jan@example.org'])
      expect(text).not.toContain(secret);
    const failed = JSON.parse(text);
    expect(failed.body).toContain('"emailAddress":null');
    expect(failed.body).toContain('Basic [redacted]');
    expect(failed.body).toHaveLength(10_000);
  });

  it.each([
    ['a search page in the middle', 'search-0002.json', /misses a search page: fetch again\.$/],
    ['the last search page', 'search-0003.json', /misses a search page: fetch again\.$/],
    [
      'the first changelog page',
      'changelog-10042-0.json',
      /misses the changelog of an issue: fetch again\.$/,
    ],
    [
      'a later changelog page',
      'changelog-10042-4.json',
      /misses the changelog of an issue: fetch again\.$/,
    ],
  ])('refuses a stored run that misses %s', async (_name, file, message) => {
    const { dir } = await fetchInto(`missing-${file}`);
    await rm(join(dir, file));
    await expect(readRun(dir)).rejects.toThrow(message);
  });

  it('refuses a stored run whose run.json names a site that is not one', async () => {
    const { dir } = await fetchInto('edited-site');
    const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
    for (const site of [
      'jira.example.net',
      'https://jira.example.net/x',
      'http://jira.example.net',
    ]) {
      await writeFile(join(dir, 'run.json'), JSON.stringify({ ...run, site }));
      await expect(readRun(dir), site).rejects.toThrow(/run\.json is not what Jira sends/);
    }
  });

  it('treats a page without a token and without isLast as the last page', async () => {
    const { summary } = await fetchInto('no-token', { omitIsLast: true });
    expect(summary?.issues).toBe(5);
    expect(jira.requests.filter((r) => r.path.includes('search/jql'))).toHaveLength(3);
  });
});
