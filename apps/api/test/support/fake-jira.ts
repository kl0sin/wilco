import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

// Not the email of any wilco person in the tests, so a scan for it finds only a leak.
export const FAKE_EMAIL = 'jira.admin@example.org';
// Made up, and shaped like no real Atlassian token.
export const FAKE_TOKEN = 'fake-jira-token-0000000000000000';
export type JiraFixture = {
  issues: { id: string; key: string; fields: Record<string, unknown> }[];
  changelogs: Record<string, Record<string, unknown>[]>;
};
export const FLEET: JiraFixture = JSON.parse(
  readFileSync(new URL('../fixtures/jira/fleet.json', import.meta.url), 'utf8'),
) as JiraFixture;

export type FakeJira = {
  url: string; // http://127.0.0.1:<port>, no trailing slash
  requests: { method: string; path: string; authorized: boolean }[];
  close(): Promise<void>;
};
export type FakeJiraOptions = {
  fixture?: JiraFixture;
  searchPage?: number; // issues per search page, default 2
  changelogPage?: number; // histories per changelog page, default 4
  fail?: { path: RegExp; status: number; headers?: Record<string, string>; body?: unknown }; // answered instead, once authorised
  answer?: { path: RegExp; send(res: ServerResponse): void }; // a hand-made answer instead, once authorised: a body that stops halfway or never ends
  redirectMyselfTo?: string; // answers GET /myself with a 302 to this address
  stall?: 'search' | 'changelog'; // search repeats its first page token forever; or every changelog page is empty and never the last
  omitIsLast?: boolean; // the last search page carries neither nextPageToken nor isLast
};

// Every test file that can reach fetchProject calls this in beforeAll (vitest isolates each file, so nothing restores it): a request to anything but the loopback address fails instead of leaving the machine. No vitest import here: Task 10 loads this file with plain node.
export function loopbackOnly(): void {
  const real = globalThis.fetch;
  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    const host = new URL(input instanceof Request ? input.url : input).hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host))
      return Promise.reject(new Error(`A test tried to reach ${host}.`));
    return real(input, init);
  };
}

// A tiny Jira Cloud on the loopback address: /myself, /search/jql with page tokens, /issue/{id}/changelog with startAt, Basic auth checked on every request (facts §1, §2, §4). Search returns only `id` unless `fields` names more, as Jira does.
export async function startFakeJira(options: FakeJiraOptions = {}): Promise<FakeJira> {
  const fixture = options.fixture ?? FLEET;
  const searchPage = options.searchPage ?? 2;
  const changelogPage = options.changelogPage ?? 4;
  const expected = `Basic ${Buffer.from(`${FAKE_EMAIL}:${FAKE_TOKEN}`).toString('base64')}`;
  const requests: FakeJira['requests'] = [];
  const send = (
    res: ServerResponse,
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fake.invalid');
    const path = url.pathname + url.search;
    const authorized = req.headers.authorization === expected;
    requests.push({ method: req.method ?? '', path, authorized });
    if (options.redirectMyselfTo !== undefined && url.pathname === '/rest/api/3/myself') {
      res.writeHead(302, { location: options.redirectMyselfTo });
      res.end();
      return;
    }
    if (!authorized)
      return send(res, 401, { errorMessages: ['You are not authenticated.'], errors: {} });
    if (options.fail?.path.test(path))
      return send(res, options.fail.status, options.fail.body ?? {}, options.fail.headers);
    if (options.answer?.path.test(path)) return options.answer.send(res);
    if (req.method !== 'GET')
      return send(res, 405, { errorMessages: ['Method not allowed'], errors: {} });
    if (url.pathname === '/rest/api/3/myself')
      return send(res, 200, {
        accountId: '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001',
        displayName: 'Anna K.',
        emailAddress: FAKE_EMAIL,
        active: true,
        accountType: 'atlassian',
      });
    if (url.pathname === '/rest/api/3/search/jql') {
      const key = /^project = ([A-Z][A-Z0-9]{1,9}) ORDER BY key ASC$/.exec(
        url.searchParams.get('jql') ?? '',
      )?.[1];
      if (key === undefined)
        return send(res, 400, {
          errorMessages: ['Unbounded JQL queries are not allowed here.'],
          errors: {},
        });
      const fields = (url.searchParams.get('fields') ?? '').split(',').filter((f) => f !== '');
      const all = fixture.issues.filter((issue) => issue.key.startsWith(`${key}-`));
      const start = Number(
        (url.searchParams.get('nextPageToken') ?? 'page-0').replace('page-', ''),
      );
      const issues = all.slice(start, start + searchPage).map((issue) =>
        fields.length === 0
          ? { id: issue.id }
          : {
              id: issue.id,
              key: issue.key,
              fields: Object.fromEntries(
                fields.filter((f) => f in issue.fields).map((f) => [f, issue.fields[f]]),
              ),
            },
      );
      const next = options.stall === 'search' ? searchPage : start + searchPage;
      if (next < all.length || options.stall === 'search')
        return send(res, 200, { issues, nextPageToken: `page-${next}`, isLast: false });
      return send(res, 200, options.omitIsLast ? { issues } : { issues, isLast: true });
    }
    const changelog = /^\/rest\/api\/3\/issue\/(\d+)\/changelog$/.exec(url.pathname);
    if (changelog) {
      const values = fixture.changelogs[changelog[1] ?? ''];
      if (values === undefined)
        return send(res, 404, {
          errorMessages: ['Issue does not exist or you do not have permission to see it.'],
          errors: {},
        });
      const startAt = Number(url.searchParams.get('startAt') ?? '0');
      if (options.stall === 'changelog')
        return send(res, 200, {
          startAt,
          maxResults: changelogPage,
          total: values.length,
          isLast: false,
          values: [],
        });
      const page = values.slice(startAt, startAt + changelogPage);
      return send(res, 200, {
        startAt,
        maxResults: changelogPage,
        total: values.length,
        isLast: startAt + page.length >= values.length,
        values: page,
      });
    }
    send(res, 404, { errorMessages: ['Not found'], errors: {} });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
