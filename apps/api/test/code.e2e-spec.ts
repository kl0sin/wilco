import { randomUUID } from 'node:crypto';
import { type ClientRequest, createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  codeGithubSchema,
  codeIssueSchema,
  codeProjectSchema,
  type CodeIssue,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import type { Access } from '../src/access/access.js';
import { CodeService } from '../src/code/code.service.js';
import { issuesNamed } from '../src/code/link-keys.js';
import type { DB } from '../src/db/db.types.js';
import { createDb } from '../src/db/create-db.js';
import { TEST_APP_URL, auditRows, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  ACCOUNT,
  DISPATCH_API,
  DISPATCH_WEB,
  installationEvent,
  installationRepositoriesEvent,
  pullRequestEvent,
  pullRequestReviewEvent,
  pushEvent,
  type Repo,
  seedConnection,
  APP_ID,
  INSTALLATION_ID,
  sendWebhook,
  sha,
  signedByStubApp,
  STUB_APP,
  stubConversion,
} from './support/github.js';
import { signInAs } from './support/auth.js';
import { client, type Person } from './support/http.js';
import { seedIssue, setDeleted } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Code linked to issues, delivery 1 (code and releases plan): the webhook's order and refusals, keys matched by the issue's key anywhere, the issue's code read with its counts equal to its rows, the project's code settings, the connect flow against a stub of GitHub, and get_issue's code lines. Dispatch (DSP) uses dispatch-web and dispatch-api; Depot floor (DPF) uses neither.

// GitHub's three calls, stubbed on the loopback address: the manifest conversion, the installation token (its JWT checked against the App's public key) and the installation's repositories.
const stubCalls: string[] = [];
const stub: Server = createServer((req, res) => {
  stubCalls.push(`${req.method} ${req.url}`);
  const json = (status: number, body: object) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  if (req.method === 'POST' && req.url === '/api/app-manifests/good-code/conversions')
    return json(201, stubConversion);
  if (req.method === 'POST' && req.url === `/api/app/installations/8800101/access_tokens`)
    return signedByStubApp(req.headers.authorization)
      ? json(201, { token: 'ghs_stub' })
      : json(401, { message: 'Bad credentials' });
  if (req.method === 'GET' && req.url?.startsWith('/api/installation/repositories'))
    return req.headers.authorization === 'Bearer ghs_stub'
      ? json(200, {
          total_count: 1,
          repositories: [
            {
              id: 5500201,
              full_name: 'dispatch-team/dispatch-ops',
              default_branch: 'main',
              owner: { login: ACCOUNT },
            },
          ],
        })
      : json(401, { message: 'Bad credentials' });
  json(404, { message: 'Not Found' });
});

describe('code linked to issues', () => {
  let f: Fleet;
  let ids: Map<number, string>;
  let tom: Person;
  let dsp: { id: string; key: string };
  let stubUrl: string;
  const as = (who: Person) => client(f.app, who);
  const code = async (key: string, who: Person = f.anna): Promise<CodeIssue> =>
    codeIssueSchema.parse((await as(who).get(`/issues/${key}/code`).expect(200)).body);
  const project = async (key = 'DSP', who: Person = f.anna) =>
    codeProjectSchema.parse((await as(who).get(`/projects/${key}/code`).expect(200)).body);
  const issue = (title: string, projectKey = 'DSP') => seedIssue(projectKey, title, f.anna.userId);
  const send = (
    event: string,
    payload: object | string,
    more?: Parameters<typeof sendWebhook>[3],
  ) => sendWebhook(f.app, event, payload, more);
  const deliveries = async () =>
    (await one(sql<{ n: number }>`select count(*)::int as n from code_delivery`)).n;
  const tick = async (repos: readonly Repo[], key = 'DSP') => {
    const { version } = await project(key);
    await as(f.anna)
      .put(`/projects/${key}/code/repositories`, {
        version,
        repositoryIds: repos.map((r) => ids.get(r.id)),
      })
      .expect(200);
  };

  beforeAll(async () => {
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));
    stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
    f = await startFleet({ GITHUB_URL: stubUrl, GITHUB_API_URL: `${stubUrl}/api` });
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'organisation' })
        .expect(201);
    dsp = await one(
      sql<{ id: string; key: string }>`select id, key from project where key = 'DSP'`,
    );
    ids = await seedConnection(f.app, f.anna);
    await tick([DISPATCH_WEB, DISPATCH_API]);
  });
  afterAll(async () => {
    await f?.app.close();
    await new Promise((resolve) => stub.close(resolve));
  });

  describe('the webhook', () => {
    it('answers one 401 to a missing or unknown App id and a missing or wrong signature, before anything is written', async () => {
      const payload = pushEvent(DISPATCH_WEB, 'main', [{ message: 'Nothing here' }]);
      const [before, audit] = [await deliveries(), (await auditRows()).length];
      const answers = [
        await send('push', payload, { appId: null }),
        await send('push', payload, { appId: 31337 }),
        await send('push', payload, { appId: 'x1' }),
        await send('push', payload, { signature: null }),
        await send('push', payload, { secret: 'another-secret-another-secret' }),
        await send('push', payload, { signature: 'sha256=' }),
        await send('push', '{not json', { signature: 'sha256=00' }),
      ];
      for (const answer of answers)
        expect([answer.status, answer.body]).toEqual([
          401,
          { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' },
        ]);
      expect([await deliveries(), (await auditRows()).length]).toEqual([before, audit]);
      const heard = await one(
        sql<{ at: Date | null }>`select last_heard_at as at from code_connection`,
      );
      expect(heard.at).toBeNull();
    });

    it('answers only POST on its exact path, and drops an event it does not read', async () => {
      await as(f.anna).get('/code/github/webhook').expect(404);
      const ping = await send('ping', { zen: 'Keep it logically awesome.', hook_id: 1 });
      expect(ping.status).toBe(200);
      const heard = await one(
        sql<{ at: Date | null }>`select last_heard_at as at from code_connection`,
      );
      expect(heard.at).not.toBeNull();
    });

    describe('a review given', () => {
      const waiting = async (key: string) =>
        (await code(key)).pullRequests.map((p) => p.waitingFor.map((w) => w.login));
      const opened = async (title: string, number: number, reviewers: string[]) => {
        const item = await issue(title);
        const pr = {
          number,
          title: `${title}. Fixes ${item.key.toLowerCase()}.`,
          head: `review-${number}`,
          reviewers,
          openedAt: '2026-12-02T08:00:00Z',
          updatedAt: '2026-12-02T08:00:00Z',
        };
        await send('pull_request', pullRequestEvent(DISPATCH_WEB, pr)).expect(200);
        return { item, pr };
      };

      it("ends the submitter's wait and keeps the others waiting, whatever list the event carries", async () => {
        const { item, pr } = await opened('Review ends the wait', 801, ['tom-r', 'maja-w']);
        expect(await waiting(item.key)).toEqual([['tom-r', 'maja-w']]);
        // GitHub's own shape: the review's pull request already lists the others only.
        await send(
          'pull_request_review',
          pullRequestReviewEvent(
            DISPATCH_WEB,
            {
              ...pr,
              title: 'Another title',
              reviewers: ['maja-w'],
              updatedAt: '2026-12-02T09:00:00Z',
            },
            'tom-r',
          ),
        ).expect(200);
        expect(await waiting(item.key)).toEqual([['maja-w']]);
        // Only the list moved: not the title, the state or the links.
        const read = (await code(item.key)).pullRequests[0]!;
        expect([read.title, read.state]).toEqual([pr.title, 'open']);

        // A list that still names the submitter, or none at all: the submitter is removed from what is stored.
        const again = await opened('Review that still lists its reviewer', 802, [
          'tom-r',
          'maja-w',
        ]);
        await send(
          'pull_request_review',
          pullRequestReviewEvent(
            DISPATCH_WEB,
            { ...again.pr, reviewers: ['Tom-R', 'maja-w'], updatedAt: '2026-12-02T09:00:00Z' },
            'tom-r',
          ),
        ).expect(200);
        expect(await waiting(again.item.key)).toEqual([['maja-w']]);
        const bare = await opened('Review whose event lists nobody', 803, ['tom-r', 'maja-w']);
        const noList = pullRequestReviewEvent(
          DISPATCH_WEB,
          { ...bare.pr, updatedAt: '2026-12-02T09:00:00Z' },
          'maja-w',
        ) as { pull_request: Record<string, unknown> };
        delete noList.pull_request.requested_reviewers;
        await send('pull_request_review', noList).expect(200);
        expect(await waiting(bare.item.key)).toEqual([['tom-r']]);
      });

      it('moves nothing for an edited or dismissed review, a late one, a closed pull request or one wilco never heard', async () => {
        const { item, pr } = await opened('Review that changes nothing', 804, ['tom-r']);
        for (const action of ['edited', 'dismissed'])
          await send(
            'pull_request_review',
            pullRequestReviewEvent(
              DISPATCH_WEB,
              { ...pr, reviewers: [], updatedAt: '2026-12-02T09:00:00Z' },
              'tom-r',
              action,
            ),
          ).expect(200);
        expect(await waiting(item.key)).toEqual([['tom-r']]);

        // Asked again at 10:00; a review of 09:00 reaching wilco after that does not end the new request.
        await send(
          'pull_request',
          pullRequestEvent(
            DISPATCH_WEB,
            { ...pr, reviewers: ['tom-r'], updatedAt: '2026-12-02T10:00:00Z' },
            'review_requested',
          ),
        ).expect(200);
        await send(
          'pull_request_review',
          pullRequestReviewEvent(
            DISPATCH_WEB,
            { ...pr, reviewers: [], updatedAt: '2026-12-02T09:00:00Z' },
            'tom-r',
          ),
        ).expect(200);
        expect(await waiting(item.key)).toEqual([['tom-r']]);

        // Closed: the row is left as it is.
        const closed = await opened('Review of a closed pull request', 805, ['tom-r']);
        await send(
          'pull_request',
          pullRequestEvent(
            DISPATCH_WEB,
            { ...closed.pr, closedAt: '2026-12-02T09:00:00Z', reviewers: ['tom-r'] },
            'closed',
          ),
        ).expect(200);
        await send(
          'pull_request_review',
          pullRequestReviewEvent(
            DISPATCH_WEB,
            {
              ...closed.pr,
              closedAt: '2026-12-02T09:00:00Z',
              reviewers: [],
              updatedAt: '2026-12-02T09:30:00Z',
            },
            'tom-r',
          ),
        ).expect(200);
        const stored = await one(
          sql<{
            r: string[];
          }>`select requested_reviewers as r from code_pull_request where number = 805`,
        );
        expect(stored.r).toEqual(['tom-r']);

        // A pull request wilco never heard: answered, and nothing is written.
        const count = async () =>
          (await one(sql<{ n: number }>`select count(*)::int as n from code_pull_request`)).n;
        const before = await count();
        await send(
          'pull_request_review',
          pullRequestReviewEvent(
            DISPATCH_WEB,
            { number: 899, title: 'Never heard', head: 'never-heard', reviewers: [] },
            'tom-r',
          ),
        ).expect(200);
        expect(await count()).toBe(before);
      });

      it('checks the signature as for every other event', async () => {
        const { pr } = await opened('Review with a wrong signature', 806, ['tom-r']);
        const [before, audit] = [await deliveries(), (await auditRows()).length];
        const answer = await send(
          'pull_request_review',
          pullRequestReviewEvent(DISPATCH_WEB, { ...pr, reviewers: [] }, 'tom-r'),
          { secret: 'another-secret-another-secret' },
        );
        expect(answer.status).toBe(401);
        expect([await deliveries(), (await auditRows()).length]).toEqual([before, audit]);
      });
    });

    // Sends the headers and `sent` bytes of a body of `length`, and keeps the request open: its answer, if one comes before `client.destroy()`.
    const opened = (event: string, appId: number, length: number | null, sent = 0) => {
      let client!: ClientRequest;
      const answer = new Promise<{ status: number; body: string }>((resolve, reject) => {
        const { port } = f.app.getHttpServer().address() as AddressInfo;
        client = httpRequest(
          {
            host: '127.0.0.1',
            port,
            path: '/api/v1/code/github/webhook',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-GitHub-Event': event,
              'X-GitHub-Hook-Installation-Target-ID': String(appId),
              ...(length === null
                ? { 'Transfer-Encoding': 'chunked' }
                : { 'Content-Length': String(length) }),
            },
          },
          (response) => {
            let body = '';
            response.setEncoding('utf8').on('data', (chunk: string) => (body += chunk));
            response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
          },
        );
        client.on('error', reject);
        client.write('x'.repeat(sent));
      });
      answer.catch(() => {});
      return { client, answer };
    };

    it('answers by the Content-Length alone, the same for any App id, before reading the body', async () => {
      for (const appId of [APP_ID, 31337]) {
        const pushTooLarge = opened('push', appId, 26 * 1024 * 1024 + 1);
        // wilco reads none of the other events, so it takes far less of them.
        const pingTooLarge = opened('ping', appId, 64 * 1024 + 1);
        const unsized = opened('push', appId, null, 10);
        const answers = [
          await pushTooLarge.answer,
          await pingTooLarge.answer,
          await unsized.answer,
        ];
        for (const { client } of [pushTooLarge, pingTooLarge, unsized]) client.destroy();
        expect(answers.map(({ status, body }) => [status, JSON.parse(body).code])).toEqual([
          [413, 'payload_too_large'],
          [413, 'payload_too_large'],
          [411, 'length_required'],
        ]);
      }
    });

    it('reads at most four bodies before their signature at once, answers 503 past that, and frees a place when a sender goes away', async () => {
      const payload = pushEvent(DISPATCH_WEB, 'main', [{ message: 'Nothing here' }]);
      const stalled = [APP_ID, 31337, APP_ID, 31337].map((appId) => opened('push', appId, 100, 10));
      try {
        // Each stalled sender holds a place once the server has its headers.
        await expect.poll(async () => (await send('push', payload)).status).toBe(503);
        stalled[0]!.client.destroy();
        await expect.poll(async () => (await send('push', payload)).status).toBe(200);
      } finally {
        for (const { client } of stalled) client.destroy();
      }
    });

    it('links a push and a pull request by key, anywhere and in any case, and reads them back with counts equal to the rows', async () => {
      const pad = await issue('Signature pad draws off centre');
      const other = await issue('Driver app forgets the route');
      const branch = `feature/${pad.key.toLowerCase()}-pad-rotation`;
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [
          { message: 'Centre the pad on rotation', at: '2026-12-01T09:00:00Z' },
          {
            message: `Keep the canvas square\n\nAlso touches ${other.key}.`,
            at: '2026-12-01T09:30:00Z',
            author: { name: 'Tom R.', username: 'tom-r' },
          },
        ]),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 133,
          title: 'Keep the pad centred after rotation',
          body: `Fixes ${pad.key.toLowerCase()}.`,
          head: branch,
          reviewers: ['tom-r'],
          openedAt: '2026-12-01T10:00:00Z',
        }),
      ).expect(200);

      const read = await code(pad.key);
      expect(read).toMatchObject({
        connected: true,
        counts: { pullRequests: 1, commits: 2 },
        direct: [],
      });
      expect(read.branchName).toBe(
        `feature/${pad.key.toLowerCase()}-signature-pad-draws-off-centre`,
      );
      expect(read.pullRequests).toEqual([
        {
          repository: 'dispatch-team/dispatch-web',
          number: 133,
          title: 'Keep the pad centred after rotation',
          state: 'open',
          headBranch: branch,
          baseBranch: 'main',
          url: 'https://github.com/dispatch-team/dispatch-web/pull/133',
          author: { login: 'jan-s', name: 'Jan S.' },
          openedAt: '2026-12-01T10:00:00.000Z',
          mergedAt: null,
          mergedBy: null,
          closedAt: null,
          // A login-only reviewer is named by the newest commit author name with that login.
          waitingFor: [{ login: 'tom-r', name: 'Tom R.' }],
        },
      ]);
      expect(read.branches).toHaveLength(1);
      expect(read.branches[0]).toMatchObject({
        repository: 'dispatch-team/dispatch-web',
        name: branch,
        deleted: false,
        pullRequest: { number: 133, state: 'open', base: 'main' },
        pushedSinceMerge: false,
        lastCommitAt: '2026-12-01T09:30:00.000Z',
      });
      expect(read.branches[0]!.commits.map((c) => c.firstLine)).toEqual([
        'Keep the canvas square',
        'Centre the pad on rotation',
      ]);
      // The other issue is named in a commit message only: its commit is under the pad's branch, which lists only that commit for it.
      const second = await code(other.key);
      expect(second.counts).toEqual({ pullRequests: 0, commits: 1 });
      expect(second.direct).toEqual([]);
      expect(second.branches).toEqual([
        {
          repository: 'dispatch-team/dispatch-web',
          name: branch,
          deleted: false,
          pullRequest: { number: 133, state: 'open', base: 'main' },
          pushedSinceMerge: false,
          lastCommitAt: '2026-12-01T09:30:00.000Z',
          commits: [
            expect.objectContaining({
              firstLine: 'Keep the canvas square',
              author: { login: 'tom-r', name: 'Tom R.' },
            }),
          ],
        },
      ]);
    });

    it('lists a commit on a branch that does not name the issue under that branch, and only a push to a main branch as a direct commit', async () => {
      const item = await issue('Stop list jumps after a delivery');
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'stop-list-scroll', [
          { message: 'Tidy the stop list', at: '2026-12-01T08:00:00Z' },
          {
            message: `Keep the stop list in place. Fixes ${item.key.toLowerCase()}.`,
            at: '2026-12-01T09:00:00Z',
          },
        ]),
      ).expect(200);
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'main', [
          { message: `Log the stop list's scroll, ${item.key}`, at: '2026-12-01T10:00:00Z' },
        ]),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 170,
            title: 'Stop list',
            head: 'stop-list-scroll',
            closedAt: '2026-12-01T11:00:00Z',
          },
          'closed',
        ),
      ).expect(200);
      await send('push', pushEvent(DISPATCH_WEB, 'stop-list-scroll', [], { deleted: true })).expect(
        200,
      );

      const read = await code(item.key);
      expect(read.counts).toEqual({ pullRequests: 0, commits: 2 });
      expect(read.branches).toEqual([
        {
          repository: 'dispatch-team/dispatch-web',
          name: 'stop-list-scroll',
          deleted: true,
          pullRequest: { number: 170, state: 'closed', base: 'main' },
          pushedSinceMerge: false,
          lastCommitAt: '2026-12-01T09:00:00.000Z',
          commits: [
            expect.objectContaining({
              firstLine: `Keep the stop list in place. Fixes ${item.key.toLowerCase()}.`,
            }),
          ],
        },
      ]);
      expect(read.direct).toEqual([
        {
          repository: 'dispatch-team/dispatch-web',
          branch: 'main',
          commits: [
            expect.objectContaining({ firstLine: `Log the stop list's scroll, ${item.key}` }),
          ],
        },
      ]);
      // An assistant reads the branch too, by its pull request, which names no issue.
      const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        expect((await callTool(mcp, 'get_issue', { key: item.key })).text).toContain(
          'Code: branch stop-list-scroll, closed in #170, branch deleted; commits pushed to main in dispatch-team/dispatch-web',
        );
      } finally {
        await mcp.close();
      }
    });

    it('says when an issue’s commits came to a branch after its last merge, and where each pull request went', async () => {
      const early = await issue('Count the invoice runs');
      const late = await issue('Send the invoice run summary');
      const child = await issue('Export the invoice runs');
      const shared = 'billing-export';
      // Before the shared branch goes into main.
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          shared,
          [{ message: `Count the runs, ${early.key}`, at: '2026-12-18T09:00:00Z' }],
          { pushedAt: '2026-12-18T09:05:00Z' },
        ),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 260,
            title: `${child.key} Export the runs`,
            head: `feature/${child.key.toLowerCase()}-export`,
            base: shared,
            merged: { at: '2026-12-18T10:00:00Z', by: 'piotr', sha: sha('merge:260') },
          },
          'closed',
        ),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 258,
            title: 'Billing export',
            head: shared,
            merged: { at: '2026-12-19T12:37:00Z', by: 'piotr', sha: sha('merge:258') },
          },
          'closed',
        ),
      ).expect(200);
      // After it: pushed straight to the shared branch, in main only with its next merge.
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          shared,
          [
            {
              message: `Send the summary, ${late.key}`,
              at: '2026-12-20T02:37:00Z',
              author: { name: 'Maja W.', username: 'maja-w' },
            },
          ],
          { pushedAt: '2026-12-20T02:37:30Z' },
        ),
      ).expect(200);

      const merged = { number: 258, state: 'merged', base: 'main' };
      expect((await code(early.key)).branches).toEqual([
        expect.objectContaining({ name: shared, pullRequest: merged, pushedSinceMerge: false }),
      ]);
      expect((await code(late.key)).branches).toEqual([
        expect.objectContaining({ name: shared, pullRequest: merged, pushedSinceMerge: true }),
      ]);
      const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const line = async (key: string) =>
          (await callTool(mcp, 'get_issue', { key })).text
            .split('\n')
            .find((one) => one.startsWith('Code: '));
        expect(await line(early.key)).toBe(`Code: branch ${shared}, merged into main in #258`);
        expect(await line(late.key)).toBe(
          `Code: branch ${shared}, commits since #258 not in main yet`,
        );
        expect(await line(child.key)).toBe(`Code: #260 merged into ${shared} 2026-12-18`);
      } finally {
        await mcp.close();
      }
    });

    it("does not take a fork's pull request from a branch of the same name for the branch's", async () => {
      const item = await issue('Dock door log drops the night shift');
      const branch = `fix/${item.key.toLowerCase()}-night-shift`;
      const fork = { id: 5500999, fullName: 'tom-r/dispatch-web' };
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          branch,
          [{ message: `Keep the night shift, ${item.key}`, at: '2026-12-21T09:00:00Z' }],
          { pushedAt: '2026-12-21T09:05:00Z' },
        ),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 280,
            title: 'Night shift log',
            head: branch,
            headRepo: DISPATCH_WEB,
            openedAt: '2026-12-21T09:10:00Z',
            merged: { at: '2026-12-21T10:00:00Z', by: 'piotr', sha: sha('merge:280') },
          },
          'closed',
        ),
      ).expect(200);
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          branch,
          [{ message: `Count the late scans, ${item.key}`, at: '2026-12-21T11:00:00Z' }],
          { pushedAt: '2026-12-21T11:05:00Z' },
        ),
      ).expect(200);
      // A fork's branch of the same name, opened and merged later: neither the branch's pull request nor its merge.
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 281,
            title: 'Night shift log, my take',
            head: branch,
            headRepo: fork,
            openedAt: '2026-12-21T12:00:00Z',
            merged: { at: '2026-12-21T13:00:00Z', by: 'piotr', sha: sha('merge:281') },
          },
          'closed',
        ),
      ).expect(200);
      expect((await code(item.key)).branches).toEqual([
        expect.objectContaining({
          name: branch,
          pullRequest: { number: 280, state: 'merged', base: 'main' },
          pushedSinceMerge: true,
        }),
      ]);
    });

    it("takes a deleted fork's pull request as a fork's, and keeps one whose head repository it cannot read", async () => {
      const item = await issue('Gate log drops the early shift');
      const branch = `fix/${item.key.toLowerCase()}-early-shift`;
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ message: `Keep the early shift, ${item.key}` }], {
          pushedAt: '2026-12-22T09:05:00Z',
        }),
      ).expect(200);
      const opened = (number: number, head: string, headRepo: Repo | null, openedAt: string) =>
        pullRequestEvent(DISPATCH_WEB, {
          number,
          title: 'Early shift log',
          head,
          headRepo,
          openedAt,
        }) as { pull_request: { head: Record<string, unknown> } };
      await send('pull_request', opened(290, branch, DISPATCH_WEB, '2026-12-22T09:10:00Z')).expect(
        200,
      );
      // GitHub sends `head.repo: null` once the fork is deleted: still not this repository.
      await send('pull_request', opened(291, branch, null, '2026-12-22T10:00:00Z')).expect(200);
      // A head repository without an id says nothing; the pull request is kept all the same.
      const partial = opened(292, 'tom-r-notes', DISPATCH_WEB, '2026-12-22T11:00:00Z');
      partial.pull_request.head.repo = { full_name: 'tom-r/dispatch-web' };
      await send('pull_request', partial).expect(200);
      expect(
        await rows(
          sql`select number, from_fork from code_pull_request where number in (290, 291, 292) order by number`,
        ),
      ).toEqual([
        { number: 290, from_fork: false },
        { number: 291, from_fork: true },
        { number: 292, from_fork: null },
      ]);
      expect((await code(item.key)).branches).toEqual([
        expect.objectContaining({
          name: branch,
          pullRequest: { number: 290, state: 'open', base: 'main' },
        }),
      ]);
    });

    it('does not call a branch that took main after its merge "not in main yet", and reads the merges into its own base', async () => {
      // Merged, then main brought in: main's commit (pushed before elsewhere) and the merge of main.
      const synced = await issue('Sort the depot list by name');
      const branch = `feature/${synced.key.toLowerCase()}-sort`;
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          branch,
          [{ message: 'Sort the depot list', at: '2026-12-18T09:00:00Z' }],
          { created: true, pushedAt: '2026-12-18T09:05:00Z' },
        ),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 262,
            title: 'Sort the depot list',
            head: branch,
            merged: { at: '2026-12-18T12:00:00Z', by: 'piotr', sha: sha('merge:262') },
          },
          'closed',
        ),
      ).expect(200);
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          branch,
          [
            { message: 'Tidy the stop list', at: '2026-12-18T15:00:00Z', distinct: false },
            { message: `Merge branch 'main' into ${branch}`, at: '2026-12-19T09:00:00Z' },
          ],
          { pushedAt: '2026-12-19T09:00:30Z' },
        ),
      ).expect(200);
      expect((await code(synced.key)).branches).toEqual([
        expect.objectContaining({
          name: branch,
          pullRequest: { number: 262, state: 'merged', base: 'main' },
          pushedSinceMerge: false,
        }),
      ]);

      // Merged into a release branch, pushed, and only then its older pull request into main merged: the release branch has not taken that push.
      const release = await issue('Print the depot labels');
      const labels = `feature/${release.key.toLowerCase()}-labels`;
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          labels,
          [{ message: 'Print the labels', at: '2026-12-18T09:00:00Z' }],
          { created: true, pushedAt: '2026-12-18T09:05:00Z' },
        ),
      ).expect(200);
      const into = (number: number, base: string, openedAt: string, at: string) =>
        send(
          'pull_request',
          pullRequestEvent(
            DISPATCH_WEB,
            {
              number,
              title: 'Print the labels',
              head: labels,
              base,
              openedAt,
              merged: { at, by: 'piotr', sha: sha(`merge:${number}`) },
            },
            'closed',
          ),
        ).expect(200);
      await into(265, 'release/1.2', '2026-12-18T10:00:00Z', '2026-12-18T11:00:00Z');
      await send(
        'push',
        pushEvent(
          DISPATCH_WEB,
          labels,
          [{ message: 'Print the labels in landscape', at: '2026-12-18T13:00:00Z' }],
          { pushedAt: '2026-12-18T13:05:00Z' },
        ),
      ).expect(200);
      await into(264, 'main', '2026-12-18T09:30:00Z', '2026-12-18T16:00:00Z');
      expect((await code(release.key)).branches).toEqual([
        expect.objectContaining({
          name: labels,
          pullRequest: { number: 265, state: 'merged', base: 'release/1.2' },
          pushedSinceMerge: true,
        }),
      ]);
    });

    it('lists a rebase-merged commit of a branch without the key once, under that branch', async () => {
      const item = await issue('Depot list sorts by name');
      const maja = { name: 'Maja W.', username: 'maja-w' };
      const at = '2026-12-01T12:00:00Z';
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'sort-depots', [
          { sha: sha('sort-depots-1'), message: `Sort the depots, ${item.key}`, at, author: maja },
        ]),
      ).expect(200);
      // A rebase merge copies it onto main: same author, first line and time, another SHA.
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'main', [
          {
            sha: sha('sort-depots-1-rebased'),
            message: `Sort the depots, ${item.key}`,
            at,
            author: maja,
          },
        ]),
      ).expect(200);
      const read = await code(item.key);
      expect(read.counts.commits).toBe(1);
      expect(read.direct).toEqual([]);
      expect(read.branches.map((b) => [b.name, b.commits.map((c) => c.sha)])).toEqual([
        ['sort-depots', [sha('sort-depots-1')]],
      ]);
    });

    it('matches a key after any prefix, in any case, never after a letter or inside a longer number, and only for live issues of a project that uses the repository', async () => {
      const live = await issue('Dock 4 door sensor');
      const gone = await issue('Old dock alarm');
      await setDeleted(gone.id, f.anna.userId);
      const depot = await issue('Forklift charging bay', 'DPF');
      const number = live.key.split('-')[1];
      const db = createDb<DB>(TEST_APP_URL);
      try {
        const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
        const found = await issuesNamed(db, org, ids.get(DISPATCH_WEB.id)!, [
          `hotfix/dsp-${number}-door`,
          `UTF-8 and xdsp-${number} and DSP-${number}0 and ${gone.key}`,
          `${depot.key} is Depot floor's`,
        ]);
        expect([...found]).toEqual([[live.key, live.id]]);
      } finally {
        await db.destroy();
      }
      // Through the webhook: a hotfix branch in capitals links; nothing else does.
      await send(
        'push',
        pushEvent(DISPATCH_WEB, `hotfix/TKT-1234-${live.key}`, [{ message: 'Fix the sensor' }]),
      ).expect(200);
      expect((await code(live.key)).branches.map((b) => b.name)).toEqual([
        `hotfix/TKT-1234-${live.key}`,
      ]);
    });

    it('ignores a redelivery, and works a delivery whose work failed when GitHub delivers it again', async () => {
      const item = await issue('Route sheet prints twice');
      const delivery = '11111111-2222-4333-8444-555555555555';
      const first = pushEvent(DISPATCH_API, 'main', [{ message: `${item.key} print once` }]);
      // The work fails: nothing of it stays, the delivery id included.
      await rows(
        sql`create function code_test_refuse() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`,
      );
      await rows(
        sql`create trigger code_test_refuse before insert on code_commit for each row execute function code_test_refuse()`,
      );
      try {
        await send('push', first, { delivery }).expect(500);
      } finally {
        await rows(sql`drop trigger code_test_refuse on code_commit`);
        await rows(sql`drop function code_test_refuse()`);
      }
      expect((await code(item.key)).counts.commits).toBe(0);
      expect(await rows(sql`select 1 from code_delivery where id = ${delivery}`)).toEqual([]);
      await send('push', first, { delivery }).expect(200);
      expect((await code(item.key)).counts.commits).toBe(1);
      // The same signed body again under a new delivery id (the id is not signed) is answered and not worked.
      const recorded = await deliveries();
      await send('push', first).expect(200);
      expect(await deliveries()).toBe(recorded);
    });

    it('takes pushed_at as a Unix time or an ISO string, and marks a forced push without deleting a commit', async () => {
      const item = await issue('Tachograph export');
      const branch = `feature/${item.key}-export`;
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ message: 'Export the day' }], { pushedAt: 1764590000 }),
      ).expect(200);
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ message: 'Export the week' }], {
          forced: true,
          pushedAt: '2026-12-01T12:00:00Z',
        }),
      ).expect(200);
      const marked = await one(
        sql<{
          forced: boolean;
        }>`select forced_at is not null as forced from code_branch where name = ${branch}`,
      );
      expect(marked.forced).toBe(true);
      expect((await code(item.key)).branches[0]!.commits.map((c) => c.firstLine).sort()).toEqual([
        'Export the day',
        'Export the week',
      ]);
      await send('push', pushEvent(DISPATCH_WEB, branch, [], { deleted: true })).expect(200);
      expect((await code(item.key)).branches[0]).toMatchObject({ deleted: true });
    });

    it('adds no direct commit for a squash-merged or a rebase-merged pull request, so the commits stay as many', async () => {
      const squash = await issue('Pad clears on resume');
      const rebase = await issue('Pad keeps its ink colour');
      const sBranch = `feature/${squash.key.toLowerCase()}-resume`;
      const rBranch = `feature/${rebase.key.toLowerCase()}-ink`;
      const author = { name: 'Maja W.', username: 'maja-w' };
      await send(
        'push',
        pushEvent(DISPATCH_WEB, sBranch, [
          { message: 'Clear on resume', at: '2026-12-01T09:00:00Z', author },
          { message: 'Test the resume', at: '2026-12-01T09:10:00Z', author },
        ]),
      ).expect(200);
      await send(
        'push',
        pushEvent(DISPATCH_WEB, rBranch, [
          { message: 'Keep the ink colour', at: '2026-12-01T09:20:00Z', author },
        ]),
      ).expect(200);
      const before = [(await code(squash.key)).counts, (await code(rebase.key)).counts];
      // The squash commit lands on main before GitHub says the pull request merged.
      const squashSha = sha('squash-of-pad-resume');
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'main', [
          {
            sha: squashSha,
            message: `Clear the pad on resume (#140)\n\n${squash.key}`,
            at: '2026-12-01T11:00:00Z',
            author,
          },
          // A rebase merge copies the branch's commit: same author, first line and time, another SHA.
          {
            sha: sha('rebased-ink'),
            message: `Keep the ink colour\n\n${rebase.key}`,
            at: '2026-12-01T09:20:00Z',
            author,
          },
        ]),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 140,
            title: 'Clear the pad on resume',
            head: sBranch,
            merged: { at: '2026-12-01T11:00:00Z', by: 'maja-w', sha: squashSha },
          },
          'closed',
        ),
      ).expect(200);
      const after = [await code(squash.key), await code(rebase.key)];
      // The merged pull request is linked by its head branch; the squash commit and the rebased copy are no direct commits.
      expect(after.map((c) => c.counts)).toEqual([
        { pullRequests: 1, commits: before[0]!.commits },
        before[1],
      ]);
      expect(after.map((c) => c.direct)).toEqual([[], []]);
      // The squash's pull request names no key: the branch's head branch links it.
      expect(after[0]!.branches[0]).toMatchObject({
        pullRequest: { number: 140, state: 'merged', base: 'main' },
        pushedSinceMerge: false,
      });
    });

    it('names a login-only merger by a commit author name with that login', async () => {
      const item = await issue('Night shift roster');
      const branch = `feature/${item.key}-roster`;
      await send(
        'push',
        pushEvent(DISPATCH_API, 'main', [
          { message: 'Unrelated', author: { name: 'Olek B.', username: 'olek-b' } },
        ]),
      ).expect(200);
      await send(
        'push',
        pushEvent(DISPATCH_API, branch, [
          { message: 'Roster', author: { name: 'Olek B.', username: 'olek-b' } },
        ]),
      ).expect(200);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_API,
          {
            number: 12,
            title: `${item.key} Roster`,
            head: branch,
            merged: { at: '2026-12-01T15:00:00Z', by: 'olek-b', sha: sha('roster-merge') },
          },
          'closed',
        ),
      ).expect(200);
      const read = await code(item.key);
      expect(read.pullRequests[0]).toMatchObject({
        state: 'merged',
        mergedAt: '2026-12-01T15:00:00.000Z',
        mergedBy: { login: 'olek-b', name: 'Olek B.' },
        waitingFor: [],
      });
      // An older event arriving late never undoes the merge.
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_API,
          {
            number: 12,
            title: `${item.key} Roster`,
            head: branch,
            updatedAt: '2026-12-01T14:00:00Z',
          },
          'synchronize',
        ),
      ).expect(200);
      expect((await code(item.key)).pullRequests[0]!.state).toBe('merged');
    });

    it('records and removes an installation by its events, audited by the system, and drops a delivery for an installation it has not recorded', async () => {
      const other = { id: 5500301, fullName: 'dispatch-team/dispatch-docs' };
      const before = (await auditRows()).length;
      await send('push', pushEvent(other, 'main', [], { installationId: 7700999 })).expect(202);
      await send('installation', installationEvent('created', [other], 7700999)).expect(200);
      await send(
        'installation_repositories',
        installationRepositoriesEvent(
          [{ id: 5500302, fullName: 'dispatch-team/dispatch-maps' }],
          [],
          7700999,
        ),
      ).expect(200);
      expect((await project()).repositories.map((r) => r.fullName)).toEqual([
        'dispatch-team/dispatch-api',
        'dispatch-team/dispatch-docs',
        'dispatch-team/dispatch-maps',
        'dispatch-team/dispatch-web',
      ]);
      // Depot floor uses only dispatch-docs: its issue's code goes with the installation.
      const docs = (await project('DPF')).repositories.find((r) => r.fullName === other.fullName);
      const { version } = await project('DPF');
      await as(f.anna)
        .put('/projects/DPF/code/repositories', { version, repositoryIds: [docs!.id] })
        .expect(200);
      const depot = await issue('Dock door sensors', 'DPF');
      await send(
        'push',
        pushEvent(
          other,
          `feature/${depot.key}-sensors`,
          [{ message: `${depot.key} Door sensors`, author: { name: 'Ewa N.', username: 'ewa-n' } }],
          { installationId: 7700999 },
        ),
      ).expect(200);
      expect(await code(depot.key)).toMatchObject({
        connected: true,
        counts: { pullRequests: 0, commits: 1 },
      });
      // A GitHub person is named only from the repositories the issue's project uses: Ewa N. committed to dispatch-docs only, so Dispatch says her login.
      const asked = await issue('Driver handover checklist');
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 160,
          title: `${asked.key} Handover checklist`,
          head: 'feature/handover',
          reviewers: ['ewa-n'],
        }),
      ).expect(200);
      expect((await code(asked.key)).pullRequests[0]!.waitingFor).toEqual([
        { login: 'ewa-n', name: 'ewa-n' },
      ]);
      expect((await project('DPF')).hiddenTicks).toBe(false);
      await send('installation', installationEvent('deleted', [], 7700999)).expect(200);
      expect((await project()).repositories.map((r) => r.fullName)).toEqual([
        'dispatch-team/dispatch-api',
        'dispatch-team/dispatch-web',
      ]);
      // Depot floor's tick stays, hidden: its read says so (to a Member too), never which repository.
      const depotFloor = await project('DPF');
      expect([depotFloor.hiddenTicks, depotFloor.repositories.some((r) => r.used)]).toEqual([
        true,
        false,
      ]);
      expect(await project('DPF', tom)).toMatchObject({ repositories: [], hiddenTicks: true });
      expect((await project()).hiddenTicks).toBe(false);
      expect(await code(depot.key)).toMatchObject({
        connected: false,
        counts: { pullRequests: 0, commits: 0 },
        branches: [],
      });
      // A removed installation's deliveries are dropped as an unrecorded one's.
      await send(
        'push',
        pushEvent(other, 'main', [{ message: `${depot.key} Late` }], { installationId: 7700999 }),
      ).expect(202);
      expect(
        (await auditRows())
          .slice(before)
          .filter((e) => e.action !== 'code_repositories_changed')
          .map((e) => [e.action, e.actor_kind, e.via, e.target_type, e.details]),
      ).toEqual([
        [
          'code_installation_added',
          'system',
          'automation',
          'organisation',
          { installationId: '7700999' },
        ],
        [
          'code_installation_removed',
          'system',
          'automation',
          'organisation',
          { installationId: '7700999' },
        ],
      ]);
    });

    it('keeps a project’s tick of a repository GitHub takes away, hidden and unheard, so it links again when given back', async () => {
      const item = await issue('Route sheet margins');
      const branch = `feature/${item.key}-margins`;
      await send(
        'push',
        pushEvent(DISPATCH_API, branch, [{ message: `${item.key} Print` }]),
      ).expect(200);
      expect((await code(item.key)).counts.commits).toBe(1);
      await send(
        'installation_repositories',
        installationRepositoriesEvent([], [DISPATCH_API]),
      ).expect(200);
      // Its code goes with it, and what it would send meanwhile is not worked.
      expect(await code(item.key)).toMatchObject({
        connected: true,
        counts: { pullRequests: 0, commits: 0 },
        branches: [],
      });
      await send(
        'push',
        pushEvent(DISPATCH_API, branch, [{ message: `${item.key} Margins` }]),
      ).expect(200);
      // An Admin saving exactly what they see keeps the hidden tick: nothing changed, nothing audited.
      const shown = await project();
      expect(shown.repositories.map((r) => [r.fullName, r.used])).toEqual([
        ['dispatch-team/dispatch-web', true],
      ]);
      expect(shown.hiddenTicks).toBe(true);
      const before = (await auditRows()).length;
      const saved = codeProjectSchema.parse(
        (
          await as(f.anna)
            .put('/projects/DSP/code/repositories', {
              version: shown.version,
              repositoryIds: [ids.get(DISPATCH_WEB.id)],
            })
            .expect(200)
        ).body,
      );
      expect(saved.version).toBe(shown.version);
      expect((await auditRows()).slice(before)).toEqual([]);
      await send('installation_repositories', installationRepositoriesEvent([DISPATCH_API])).expect(
        200,
      );
      expect((await project()).repositories.map((r) => [r.fullName, r.used])).toEqual([
        ['dispatch-team/dispatch-api', true],
        ['dispatch-team/dispatch-web', true],
      ]);
      expect((await project()).hiddenTicks).toBe(false);
      expect((await code(item.key)).branches.map((b) => b.commits.map((c) => c.firstLine))).toEqual(
        [[`${item.key} Print`]],
      );
    });

    it('works a push of 2048 commits within GitHub’s ten seconds', async () => {
      const item = await issue('Bulk import of depots');
      const commits = Array.from({ length: 2048 }, (_, at) => ({
        message: `${item.key} step ${at}\n\n${'Long body. '.repeat(40)}`,
        at: new Date(Date.UTC(2026, 10, 1) + at * 1000).toISOString(),
      }));
      const started = performance.now();
      await send('push', pushEvent(DISPATCH_API, 'bulk', commits)).expect(200);
      const took = performance.now() - started;
      process.stderr.write(`A push of 2048 commits took ${Math.round(took)} ms.\n`);
      expect(took).toBeLessThan(10_000);
      expect((await code(item.key)).counts.commits).toBe(500);
    });
  });

  describe('reads and settings', () => {
    it('answers a project that uses no repository as not connected, with the branch name its prefix gives', async () => {
      const depot = await issue('Pallet scanner pairing', 'DPF');
      expect(await code(depot.key)).toEqual({
        connected: false,
        branchName: `feature/${depot.key.toLowerCase()}-pallet-scanner-pairing`,
        counts: { pullRequests: 0, commits: 0 },
        pullRequests: [],
        branches: [],
        direct: [],
      });
    });

    it('shows an Admin every repository of the installation and others only the used ones, with the connection and no secret', async () => {
      await tick([DISPATCH_WEB, DISPATCH_API], 'DPF');
      await tick([DISPATCH_WEB], 'DPF');
      const admin = await project('DPF');
      expect(admin.connection).toMatchObject({
        state: 'installed',
        app: {
          slug: `wilco-${ACCOUNT}`,
          installUrl: 'http://localhost:3000/api/v1/code/github/install',
        },
        account: ACCOUNT,
        accountType: 'Organization',
        // The installation's settings on the organisation (the seed's default kind of account).
        manageUrl: `${stubUrl}/organizations/${ACCOUNT}/settings/installations/${INSTALLATION_ID}`,
      });
      // Dispatch ticks both: an Admin who reads Dispatch sees its name on each.
      expect(admin.repositories.map((r) => [r.fullName, r.used, r.usedBy])).toEqual([
        ['dispatch-team/dispatch-api', false, ['Dispatch']],
        ['dispatch-team/dispatch-web', true, ['Dispatch']],
      ]);
      expect(admin.environments).toEqual([]);
      // A reader who is not the project's Admin (Tom, an organisation Member) learns no other project's use: usedBy is empty, Dispatch public or private.
      expect((await project('DPF', tom)).repositories.map((r) => [r.fullName, r.usedBy])).toEqual([
        ['dispatch-team/dispatch-web', []],
      ]);
      // An archived project uses nothing any more.
      await rows(sql`update project set archived_at = now() where key = 'DSP'`);
      try {
        expect((await project('DPF')).repositories.map((r) => r.usedBy)).toEqual([[], []]);
      } finally {
        await rows(sql`update project set archived_at = null where key = 'DSP'`);
      }
      // A project Admin who cannot read Dispatch (Tom, an organisation Member, Dispatch private) sees "another project": null, never its name.
      await as(f.anna).put(`/projects/DPF/members/${tom.userId}`, { role: 'Admin' }).expect(200);
      await rows(sql`update project set visibility = 'private' where key = 'DSP'`);
      try {
        await as(f.anna).delete(`/projects/DPF/members/${tom.userId}`).expect(204);
        expect((await project('DPF', tom)).repositories.map((r) => r.usedBy)).toEqual([[]]);
        await as(f.anna).put(`/projects/DPF/members/${tom.userId}`, { role: 'Admin' }).expect(200);
        const hidden = await project('DPF', tom);
        expect(hidden.repositories.map((r) => [r.fullName, r.usedBy])).toEqual([
          ['dispatch-team/dispatch-api', [null]],
          ['dispatch-team/dispatch-web', [null]],
        ]);
        expect(JSON.stringify(hidden)).not.toContain('Dispatch"');
      } finally {
        await rows(sql`update project set visibility = 'organisation' where key = 'DSP'`);
        await as(f.anna).delete(`/projects/DPF/members/${tom.userId}`).expect(204);
      }
      await tick([], 'DPF');
    });

    it('answers Organisation › GitHub to an organisation Owner or Admin only: the connection and every repository wilco hears, with the projects that use it', async () => {
      await as(tom).get('/code/github').expect(403);
      await tick([DISPATCH_WEB], 'DPF');
      try {
        const github = codeGithubSchema.parse(
          (await as(f.anna).get('/code/github').expect(200)).body,
        );
        expect(github.connection).toMatchObject({
          state: 'installed',
          app: {
            slug: `wilco-${ACCOUNT}`,
            installUrl: 'http://localhost:3000/api/v1/code/github/install',
          },
          account: ACCOUNT,
        });
        expect(github.repositories.map((r) => [r.fullName, r.usedBy])).toEqual([
          ['dispatch-team/dispatch-api', ['Dispatch']],
          ['dispatch-team/dispatch-web', ['Dispatch', 'Depot floor']],
        ]);
        expect(JSON.stringify(github)).not.toMatch(/secret|PRIVATE|pem/i);
        // Dispatch private, Tom an organisation Admin bound to neither project: an organisation Owner or Admin reads every project (visibleProjectIds), so the name.
        await rows(sql`update project set visibility = 'private' where key = 'DSP'`);
        await rows(
          sql`update role_binding set role = 'Admin' where principal_id = ${tom.userId} and scope_type = 'organisation'`,
        );
        try {
          const admin = codeGithubSchema.parse(
            (await as(tom).get('/code/github').expect(200)).body,
          );
          expect(admin.repositories.map((r) => r.usedBy)).toEqual([
            ['Dispatch'],
            ['Dispatch', 'Depot floor'],
          ]);
          // A reader who may not read Dispatch gets null in its place, never its name. No such reader reaches the route today (a session of an Owner or Admin reads every project; tokens stay on /mcp), so the service is asked directly, by a token limited to Depot floor.
          const { id: orgId } = await one(sql<{ id: string }>`select id from organisation`);
          const { id: depot } = await one(
            sql<{ id: string }>`select id from project where key = 'DPF'`,
          );
          const limited = await f.app.get(CodeService).github({
            caller: {
              via: 'mcp',
              ip: null,
              userAgent: null,
              requestId: randomUUID(),
              clientName: null,
              userId: tom.userId,
              credential: {
                kind: 'token',
                id: randomUUID(),
                scope: 'issues:read',
                projectIds: [depot],
              },
            },
            bindings: [{ scopeType: 'organisation', scopeId: orgId, role: 'Admin' }],
          } as unknown as Access);
          expect(limited.repositories.map((r) => r.usedBy)).toEqual([
            [null],
            [null, 'Depot floor'],
          ]);
          expect(JSON.stringify(limited)).not.toContain('Dispatch"');
        } finally {
          await rows(
            sql`update role_binding set role = 'Member' where principal_id = ${tom.userId} and scope_type = 'organisation'`,
          );
          await rows(sql`update project set visibility = 'organisation' where key = 'DSP'`);
        }
      } finally {
        await tick([], 'DPF');
      }
    });

    it("answers the number the project's next issue takes, to every reader, so the example never names a real issue", async () => {
      const made = await issue('Gate scanner beeps twice');
      const number = Number(made.key.split('-')[1]);
      expect((await project()).nextIssueNumber).toBe(number + 1);
      expect((await project('DSP', tom)).nextIssueNumber).toBe(number + 1);
    });

    it('changes the branch prefix for a project Admin only, versioned, audited, refusing a prefix git would not take', async () => {
      const { version } = await project();
      const before = (await auditRows()).length;
      await as(tom).patch('/projects/DSP/code', { version, branchPrefix: 'team/' }).expect(403);
      for (const branchPrefix of ['feature', 'a//', '../', 'x'.repeat(40) + '/'])
        expect(
          (await as(f.anna).patch('/projects/DSP/code', { version, branchPrefix }).expect(422)).body
            .fields,
          branchPrefix,
        ).toHaveProperty('branchPrefix');
      const changed = codeProjectSchema.parse(
        (
          await as(f.anna)
            .patch('/projects/DSP/code', { version, branchPrefix: 'team/feature/' })
            .expect(200)
        ).body,
      );
      expect([changed.branchPrefix, changed.version]).toEqual(['team/feature/', version + 1]);
      await as(f.anna).patch('/projects/DSP/code', { version, branchPrefix: '' }).expect(409);
      const item = await issue('Keep the map tiles');
      expect((await code(item.key)).branchName).toBe(
        `team/feature/${item.key.toLowerCase()}-keep-the-map-tiles`,
      );
      expect(
        (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.target_id, e.details]),
      ).toEqual([
        ['code_settings_changed', 'denied', dsp.id, {}],
        ['code_settings_changed', 'success', dsp.id, { fields: ['branchPrefix'] }],
      ]);
      await as(f.anna)
        .patch('/projects/DSP/code', { version: version + 1, branchPrefix: 'feature/' })
        .expect(200);
    });

    it('ticks repositories as the whole set, audited by ids, an unknown id the same 404 as any id outside the installation', async () => {
      const { version } = await project('DPF');
      const unknown = await as(f.anna)
        .put('/projects/DPF/code/repositories', {
          version,
          repositoryIds: ['019aa0c0-0000-7000-8000-00000000dead'],
        })
        .expect(404);
      expect(unknown.body).toEqual({
        statusCode: 404,
        code: 'repository_not_found',
        message: 'Repository not found',
      });
      const before = (await auditRows()).length;
      await as(f.anna)
        .put('/projects/DPF/code/repositories', {
          version,
          repositoryIds: [ids.get(DISPATCH_API.id)],
        })
        .expect(200);
      expect((await auditRows()).slice(before).map((e) => [e.action, e.details])).toEqual([
        ['code_repositories_changed', { added: [ids.get(DISPATCH_API.id)], removed: [] }],
      ]);
      await tick([], 'DPF');
    });

    it('answers an Ideas project as a missing one', async () => {
      await as(f.anna).post('/projects/DPF/ideas').expect(201);
      const missing = (await as(f.anna).get('/projects/NOPE/code').expect(404)).body;
      expect((await as(f.anna).get('/projects/DPFI/code').expect(404)).body).toEqual(missing);
      await as(f.anna).patch('/projects/DPFI/code', { version: 1, branchPrefix: 'x/' }).expect(404);
      const idea = await issue('Charge forklifts overnight', 'DPFI');
      const absent = (await as(f.anna).get('/issues/DPFI-999/code').expect(404)).body;
      expect((await as(f.anna).get(`/issues/${idea.key}/code`).expect(404)).body).toEqual(absent);
    });

    it('answers get_issue with the code lines and the same code as the page', async () => {
      const item = await issue('Signature pad on the tablet');
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 150,
          title: `${item.key} Pad on the tablet`,
          head: 'feature/tablet-pad',
          reviewers: ['tom-r'],
        }),
      ).expect(200);
      const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const answer = await callTool(mcp, 'get_issue', { key: item.key });
        expect(answer.text).toContain(
          'Code: #150 open feature/tablet-pad → main, waiting for Tom R.',
        );
        expect(answer.text).toContain(
          `Branch name: feature/${item.key.toLowerCase()}-signature-pad-on-the-tablet`,
        );
        expect(answer.structured?.code).toEqual(await code(item.key));
      } finally {
        await mcp.close();
      }
    });
  });

  describe('connecting GitHub', () => {
    it('serves the manifest page with its own CSP to an organisation Owner or Admin only', async () => {
      await as(tom).get('/code/github/connect').expect(403);
      await as(tom).get('/code/github/connect?project=DSP').expect(403);
      // GitHub lives in the organisation now: an address from before, with a project, is taken and its project ignored.
      await as(f.anna).get('/code/github/connect?project=NOPE').expect(200);
      const page = await as(f.anna).get('/code/github/connect?account=dispatch-team').expect(200);
      expect(page.headers['content-security-policy']).toMatch(
        new RegExp(
          `^default-src 'none'; script-src 'nonce-[^']+'; style-src 'unsafe-inline'; font-src 'self'; form-action ${stubUrl}; base-uri 'none'; frame-ancestors 'none'$`,
        ),
      );
      // The stage's words: the organisation named, the fonts from the app's own /fonts/, the button for a slow GitHub (shown without script too).
      expect(page.text).toContain('Confirm wilco’s app for <b>dispatch-team</b> there.');
      expect(page.text).toContain('url(/fonts/big-shoulders-latin-wght-normal.woff2)');
      expect(page.text).toContain('url(/fonts/instrument-sans-latin-wdth-normal.woff2)');
      expect(page.text).toContain('<button type="submit">Continue to GitHub</button>');
      const action = /action="([^"]+)"/.exec(page.text)?.[1]?.replaceAll('&#38;', '&') ?? '';
      expect(action).toMatch(
        new RegExp(
          `^${stubUrl}/organizations/dispatch-team/settings/apps/new\\?state=[A-Za-z0-9_-]{32}$`,
        ),
      );
      const manifest = JSON.parse(
        (/name="manifest" value="([^"]+)"/.exec(page.text)?.[1] ?? '').replace(
          /&#(\d+);/g,
          (_, c: string) => String.fromCharCode(Number(c)),
        ),
      ) as Record<string, unknown>;
      expect(manifest).toMatchObject({
        hook_attributes: { url: 'http://localhost:3000/api/v1/code/github/webhook', active: true },
        redirect_url: 'http://localhost:3000/api/v1/code/github/manifest-return',
        setup_url: 'http://localhost:3000/api/v1/code/github/setup',
        public: false,
        default_events: ['push', 'pull_request', 'pull_request_review'],
      });
      const own = await as(f.anna).get('/code/github/connect?account=').expect(200);
      expect(own.text).toContain(`action="${stubUrl}/settings/apps/new?state=`);
      expect(own.text).toContain('Confirm wilco’s app there. You come back here after.');
    });

    it('takes the manifest return once, from the person who started it, and keeps the App sealed', async () => {
      // An old address with a project starts the same flow; it comes back to Organisation › GitHub.
      const page = await as(f.anna).get('/code/github/connect?project=DSP').expect(200);
      const state = /state=([A-Za-z0-9_-]{32})/.exec(page.text)?.[1] ?? '';
      // Only the person who started it takes it; Piotr's try leaves it to Anna.
      await as(f.piotr)
        .get(`/code/github/manifest-return?code=good-code&state=${state}`)
        .expect(404);
      const again = state;
      const before = (await auditRows()).length;
      const back = await as(f.anna)
        .get(`/code/github/manifest-return?code=good-code&state=${again}`)
        .expect(302);
      expect(back.headers.location).toBe('http://localhost:3000/settings/github');
      await as(f.anna)
        .get(`/code/github/manifest-return?code=good-code&state=${again}`)
        .expect(404);
      const stored = await one(
        sql<{
          text: string;
          app_id: string;
        }>`select app_id, concat(private_key::text, webhook_secret::text, client_secret::text, encode(private_key, 'escape'), encode(webhook_secret, 'escape'), encode(client_secret, 'escape')) as text from code_connection`,
      );
      expect(stored.app_id).toBe(String(STUB_APP));
      for (const secret of [
        'BEGIN RSA PRIVATE KEY',
        'webhook-secret-from-github',
        'client-secret-from-github',
      ])
        expect(stored.text).not.toContain(secret);
      expect((await auditRows()).slice(before).map((e) => [e.action, e.details])).toEqual([
        ['code_connected', { appId: String(STUB_APP) }],
      ]);
      const read = await project();
      expect(JSON.stringify(read)).not.toMatch(/secret|PRIVATE|pem/i);
      // The new App is not installed yet: the old App's installation ended with it.
      // The kind of account GitHub named for the App's owner.
      // Who created it, by name, for the step that says the App is not installed yet (minors line 284).
      expect(read.connection).toMatchObject({
        state: 'created',
        app: { slug: 'wilco-dispatch' },
        accountType: 'Organization',
        startedBy: { id: f.anna.userId, name: 'Anna K.', image: null },
      });
      expect(read.repositories).toEqual([]);
    });

    it('installs through a one-use state and records the installation GitHub lists', async () => {
      await as(tom).get('/code/github/install').expect(403);
      const install = await as(f.anna).get('/code/github/install').expect(302);
      const location = new URL(install.headers.location ?? '');
      expect(`${location.origin}${location.pathname}`).toBe(
        `${stubUrl}/apps/wilco-dispatch/installations/new`,
      );
      const state = location.searchParams.get('state') ?? '';
      await as(f.anna)
        .get('/code/github/setup?installation_id=8800101&setup_action=install')
        .expect(404);
      // A state serves its own purpose only (the install state is no manifest return's, and stays good) and only for ten minutes.
      await as(f.anna)
        .get(`/code/github/manifest-return?code=good-code&state=${state}`)
        .expect(404);
      const stale =
        new URL(
          (await as(f.anna).get('/code/github/install?project=DSP').expect(302)).headers.location ??
            '',
        ).searchParams.get('state') ?? '';
      expect(
        await rows(
          sql`update verification set expires_at = now() - interval '1 second' where identifier = ${`code-github:${stale}`} returning identifier`,
        ),
      ).toHaveLength(1);
      await as(f.anna)
        .get(`/code/github/setup?installation_id=8800101&setup_action=install&state=${stale}`)
        .expect(404);
      const before = (await auditRows()).length;
      const back = await as(f.anna)
        .get(`/code/github/setup?installation_id=8800101&setup_action=install&state=${state}`)
        .expect(302);
      expect(back.headers.location).toBe('http://localhost:3000/settings/github');
      await as(f.anna)
        .get(`/code/github/setup?installation_id=8800101&setup_action=install&state=${state}`)
        .expect(404);
      const installed = await project();
      expect(installed.connection.state).toBe('installed');
      // "Manage on GitHub" opens the installation's settings: an organisation's, a person's, or the App's page while wilco does not know which.
      const manage = async (type: string | null) => {
        await rows(sql`update code_connection set account_type = ${type} returning id`);
        return (await project()).connection.manageUrl;
      };
      expect(installed.connection.manageUrl).toBe(
        `${stubUrl}/organizations/${ACCOUNT}/settings/installations/8800101`,
      );
      expect(await manage('User')).toBe(`${stubUrl}/settings/installations/8800101`);
      expect((await project()).connection.accountType).toBe('User');
      expect(await manage(null)).toBe(`${stubUrl}/apps/wilco-dispatch`);
      expect((await project()).connection.accountType).toBeNull();
      await manage('Organization');
      expect(installed.repositories.map((r) => r.fullName)).toEqual(['dispatch-team/dispatch-ops']);
      expect(
        (await auditRows()).slice(before).map((e) => [e.action, e.actor_kind, e.details]),
      ).toEqual([['code_installation_added', 'user', { installationId: '8800101' }]]);
      expect(stubCalls).toContain('POST /api/app/installations/8800101/access_tokens');
    });
  });
});

describe('the development seed route', () => {
  it('is not there without development sign-in', async () => {
    const app = await startApp({ DEV_SIGN_IN: 'false' });
    try {
      await request(app.getHttpServer()).post('/api/v1/dev/code/connection').send({}).expect(404);
    } finally {
      await app.close();
    }
  });
});
