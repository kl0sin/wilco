import {
  type CodeIssueEnvironments,
  type CodeProject,
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, one } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  type CommitArg,
  DISPATCH_API,
  DISPATCH_WEB,
  pullRequestEvent,
  pushEvent,
  type Repo,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue } from './support/links.js';

// Environments and where an issue's code has landed (code and releases plan, delivery 3, tasks 2 to 4). Depot floor (DPF) holds the settings cases on dispatch-api; Dispatch (DSP) moves code from dev (main) through staging (release/*) to production on dispatch-web, and each case names its own issues and SHAs.
const DISPATCH_DOCS: Repo = { id: 5500103, fullName: 'dispatch-team/dispatch-docs' };
const T = (hour: number, minute = 0) =>
  `2026-12-02T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`;

describe('environments', () => {
  let f: Fleet;
  let ids: Map<number, string>;
  const as = (who: Person) => client(f.app, who);
  const project = async (key = 'DSP', who: Person = f.anna): Promise<CodeProject> =>
    codeProjectSchema.parse((await as(who).get(`/projects/${key}/code`).expect(200)).body);
  const where = async (key: string): Promise<CodeIssueEnvironments> =>
    codeIssueEnvironmentsSchema.parse(
      (await as(f.anna).get(`/issues/${key}/environments`).expect(200)).body,
    );
  const reached = async (key: string) =>
    Object.fromEntries((await where(key)).environments.map((e) => [e.name, e.reached]));
  const send = (event: string, payload: object) => sendWebhook(f.app, event, payload);
  const push = (branch: string, commits: CommitArg[], more: Parameters<typeof pushEvent>[3] = {}) =>
    send('push', pushEvent(DISPATCH_WEB, branch, commits, more)).expect(200);
  const addEnvironment = async (
    key: string,
    body: { name: string; repositoryId: string | undefined; branch: string; url?: string | null },
    status: number,
  ) => {
    const { version } = await project(key);
    return as(f.anna)
      .post(`/projects/${key}/environments`, { version, ...body })
      .expect(status);
  };
  const tick = async (key: string, repos: readonly Repo[]) => {
    const { version } = await project(key);
    await as(f.anna)
      .put(`/projects/${key}/code/repositories`, {
        version,
        repositoryIds: repos.map((r) => ids.get(r.id)),
      })
      .expect(200);
  };

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'organisation' })
        .expect(201);
    ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB, DISPATCH_API, DISPATCH_DOCS]);
    await tick('DSP', [DISPATCH_WEB]);
    await tick('DPF', [DISPATCH_API]);
    for (const [name, branch] of [
      ['dev', 'main'],
      ['staging', 'release/*'],
      ['production', 'production'],
    ] as const)
      await addEnvironment('DSP', { name, repositoryId: ids.get(DISPATCH_WEB.id), branch }, 201);
  });
  afterAll(() => f?.app.close());

  describe('in settings', () => {
    it('adds, changes, reorders and removes environments, refusing what the contract refuses, audited by id', async () => {
      const api = ids.get(DISPATCH_API.id);
      const before = (await auditRows()).length;
      const added = codeProjectSchema.parse(
        (
          await addEnvironment(
            'DPF',
            {
              name: 'Test',
              repositoryId: api,
              branch: 'develop',
              url: 'https://test.depot.dispatch.test',
            },
            201,
          )
        ).body,
      );
      expect(added.environments).toEqual([
        {
          id: expect.any(String),
          name: 'Test',
          repositoryId: api,
          repository: DISPATCH_API.fullName,
          branch: 'develop',
          url: 'https://test.depot.dispatch.test',
          headSha: null,
          lastArrivalAt: null,
        },
      ]);
      await addEnvironment('DPF', { name: 'Live', repositoryId: api, branch: 'live/*' }, 201);
      // A name the project has, in any case; a repository it does not use, of the installation or not.
      for (const [body, fields] of [
        [{ name: 'test', repositoryId: api, branch: 'x' }, { name: 'taken' }],
        [
          { name: 'Docs', repositoryId: ids.get(DISPATCH_DOCS.id), branch: 'main' },
          { repositoryId: 'not_used' },
        ],
        [
          { name: 'Web', repositoryId: ids.get(DISPATCH_WEB.id), branch: 'main' },
          { repositoryId: 'not_used' },
        ],
      ] as const)
        expect((await addEnvironment('DPF', body, 422)).body.fields).toEqual(fields);
      await addEnvironment('DPF', { name: 'Bad', repositoryId: api, branch: 'release/' }, 422);
      const [test, live] = (await project('DPF')).environments;
      // A change that changes nothing bumps nothing.
      const { version } = await project('DPF');
      const same = codeProjectSchema.parse(
        (
          await as(f.anna)
            .patch(`/projects/DPF/environments/${test!.id}`, { version, name: 'Test' })
            .expect(200)
        ).body,
      );
      expect(same.version).toBe(version);
      await as(f.anna)
        .patch(`/projects/DPF/environments/${test!.id}`, { version, name: 'live' })
        .expect(422);
      const changed = codeProjectSchema.parse(
        (
          await as(f.anna)
            .patch(`/projects/DPF/environments/${test!.id}`, {
              version,
              name: 'QA',
              url: null,
            })
            .expect(200)
        ).body,
      );
      expect(changed.environments.map((e) => [e.name, e.url])).toEqual([
        ['QA', null],
        ['Live', null],
      ]);
      await as(f.anna)
        .put('/projects/DPF/environments/order', { version: changed.version, ids: [live!.id] })
        .expect(422);
      const reordered = codeProjectSchema.parse(
        (
          await as(f.anna)
            .put('/projects/DPF/environments/order', {
              version: changed.version,
              ids: [live!.id, test!.id],
            })
            .expect(200)
        ).body,
      );
      expect(reordered.environments.map((e) => e.name)).toEqual(['Live', 'QA']);
      // An environment reads dispatch-api: it cannot be unticked.
      expect(
        (
          await as(f.anna)
            .put('/projects/DPF/code/repositories', {
              version: reordered.version,
              repositoryIds: [],
            })
            .expect(409)
        ).body.code,
      ).toBe('repository_in_use');
      // A project Member reads them and changes nothing.
      expect((await project('DPF', f.piotr)).environments).toHaveLength(2);
      await as(f.piotr)
        .post('/projects/DPF/environments', {
          version: reordered.version,
          name: 'Mine',
          repositoryId: api,
          branch: 'mine',
        })
        .expect(403);
      await as(f.anna)
        .delete(
          `/projects/DPF/environments/00000000-0000-4000-8000-000000000000?version=${reordered.version}`,
        )
        .expect(404);
      for (const e of [live!, test!]) {
        const { version: now } = await project('DPF');
        await as(f.anna).delete(`/projects/DPF/environments/${e.id}?version=${now}`).expect(200);
      }
      expect((await project('DPF')).environments).toEqual([]);
      expect(
        (await auditRows())
          .slice(before)
          .filter((e) => e.action.startsWith('environment'))
          .map((e) => [e.action, e.outcome, e.details]),
      ).toEqual([
        ['environment_added', 'success', { environmentId: test!.id }],
        ['environment_added', 'success', { environmentId: live!.id }],
        ['environment_changed', 'success', { environmentId: test!.id, fields: ['name', 'url'] }],
        ['environments_reordered', 'success', {}],
        ['environment_added', 'denied', {}],
        ['environment_removed', 'success', { environmentId: live!.id }],
        ['environment_removed', 'success', { environmentId: test!.id }],
      ]);
    });
  });

  describe('arrivals', () => {
    it('reaches dev by a merge commit, a squash, a rebase and a fast-forward, with the merger and the pull request', async () => {
      const merge = await seedIssue('DSP', 'Signature pad draws off-centre', f.anna.userId);
      const squash = await seedIssue('DSP', 'Keep the map tiles', f.anna.userId);
      const rebase = await seedIssue('DSP', 'Depot list sorts by name', f.anna.userId);
      const ff = await seedIssue('DSP', 'Shift report totals', f.anna.userId);
      const jan = { name: 'Jan S.', username: 'jan-s' };
      const maja = { name: 'Maja W.', username: 'maja-w' };
      // Merge commit: the feature branch's commits and GitHub's merge commit land on main.
      const a1 = sha('merge-a1');
      await push(`feature/${merge.key.toLowerCase()}-pad`, [
        { sha: a1, message: 'Centre the pad', author: jan },
      ]);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 128,
            title: 'Keep the pad centred after rotation',
            head: `feature/${merge.key.toLowerCase()}-pad`,
            headSha: a1,
            merged: { at: T(9, 30), by: 'maja-w', sha: sha('merge-m') },
          },
          'closed',
        ),
      ).expect(200);
      // Squash: one new commit "… (#129)" whose SHA is the pull request's merge commit.
      await push(`feature/${squash.key}`, [
        { sha: sha('squash-b1'), message: 'Tiles', author: jan },
      ]);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 129,
            title: 'Keep the map tiles',
            head: `feature/${squash.key}`,
            merged: { at: T(9, 31), by: 'jan-s', sha: sha('squash-s') },
          },
          'closed',
        ),
      ).expect(200);
      // Rebase: copies with new SHAs, the last one the merge commit SHA.
      await push(`feature/${rebase.key}`, [
        { sha: sha('rebase-c1'), message: 'Sort', author: maja },
      ]);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 130,
            title: 'Depot list sorts by name',
            head: `feature/${rebase.key}`,
            merged: { at: T(9, 32), by: 'maja-w', sha: sha('rebase-r1') },
          },
          'closed',
        ),
      ).expect(200);
      // Fast-forward: the feature branch's own SHA, no pull request.
      await push(`feature/${ff.key}-totals`, [
        { sha: sha('ff-d1'), message: 'Totals', author: jan },
      ]);
      await push(
        'main',
        [
          { sha: a1, message: 'Centre the pad', author: jan },
          {
            sha: sha('merge-m'),
            message: 'Merge pull request #128 from dispatch-team/pad',
            author: maja,
          },
          { sha: sha('squash-s'), message: 'Keep the map tiles (#129)', author: jan },
          { sha: sha('rebase-r1'), message: 'Sort', author: maja },
          { sha: sha('ff-d1'), message: 'Totals', author: jan },
        ],
        { pushedAt: T(9, 40) },
      );
      const dev = async (key: string) => (await reached(key)).dev;
      expect(await dev(merge.key)).toEqual({
        at: '2026-12-02T09:40:00.000Z',
        sha: sha('merge-m'),
        how: 'merge_commit',
        pullRequest: { number: 128, url: 'https://github.com/dispatch-team/dispatch-web/pull/128' },
        by: { login: 'maja-w', name: 'Maja W.' },
      });
      expect(await dev(squash.key)).toMatchObject({
        sha: sha('squash-s'),
        how: 'merge_commit',
        pullRequest: { number: 129 },
        by: { login: 'jan-s', name: 'Jan S.' },
      });
      expect(await dev(rebase.key)).toMatchObject({
        sha: sha('rebase-r1'),
        how: 'merge_commit',
        pullRequest: { number: 130 },
      });
      // The pusher on a branch with no pull request.
      expect(await dev(ff.key)).toMatchObject({
        sha: sha('ff-d1'),
        how: 'branch_commit',
        pullRequest: null,
        by: { login: 'jan-s', name: 'Jan S.' },
      });
      const all = await where(ff.key);
      expect(all.environments.map((e) => [e.name, e.branch, e.reached === null])).toEqual([
        ['dev', 'main', false],
        ['staging', 'release/*', true],
        ['production', 'production', true],
      ]);
      expect(all.release).toBeNull();
      const dsp = await project();
      expect(dsp.environments[0]).toMatchObject({
        headSha: sha('ff-d1'),
        lastArrivalAt: '2026-12-02T09:40:00.000Z',
      });
    });

    it('settles a push heard before its pull request was closed, and keeps the earliest time', async () => {
      const item = await seedIssue('DSP', 'Driver handover checklist', f.anna.userId);
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 131,
          title: `${item.key} Handover`,
          head: 'feature/handover',
        }),
      ).expect(200);
      const squashed = sha('late-q');
      await push('main', [{ sha: squashed, message: 'Handover checklist (#131)' }], {
        pushedAt: T(10, 0),
      });
      expect((await reached(item.key)).dev).toMatchObject({
        at: '2026-12-02T10:00:00.000Z',
        how: 'pull_request_in_message',
        pullRequest: { number: 131 },
      });
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 131,
            title: `${item.key} Handover`,
            head: 'feature/handover',
            merged: { at: T(10, 5), by: 'maja-w', sha: squashed },
            updatedAt: T(10, 5),
          },
          'closed',
        ),
      ).expect(200);
      // The same time, the better anchor: the merge commit, with its merger.
      expect((await reached(item.key)).dev).toEqual({
        at: '2026-12-02T10:00:00.000Z',
        sha: squashed,
        how: 'merge_commit',
        pullRequest: { number: 131, url: 'https://github.com/dispatch-team/dispatch-web/pull/131' },
        by: { login: 'maja-w', name: 'Maja W.' },
      });
      // A later push of the same commit (a forced push included) moves nothing; an earlier one moves it earlier.
      await push('main', [{ sha: squashed, message: 'Handover checklist (#131)' }], {
        pushedAt: T(11, 0),
        forced: true,
      });
      expect((await reached(item.key)).dev?.at).toBe('2026-12-02T10:00:00.000Z');
      expect(
        (
          await one(
            sql<{
              forced: boolean;
            }>`select forced_at is not null as forced from code_branch where name = 'main'`,
          )
        ).forced,
      ).toBe(true);
      await push('main', [{ sha: squashed, message: 'Handover checklist (#131)' }], {
        pushedAt: T(9, 0),
      });
      expect((await reached(item.key)).dev?.at).toBe('2026-12-02T09:00:00.000Z');
    });

    it('promotes to staging a branch created at a commit of dev, only what reached dev at or before it', async () => {
      const early = await seedIssue('DSP', 'Yard map legend', f.anna.userId);
      const late = await seedIssue('DSP', 'Yard map zoom', f.anna.userId);
      const cut = sha('promote-e1');
      await push('main', [{ sha: cut, message: `${early.key} Legend` }], { pushedAt: T(12, 0) });
      await push('main', [{ sha: sha('promote-l1'), message: `${late.key} Zoom` }], {
        pushedAt: T(12, 5),
      });
      expect((await reached(late.key)).dev).toMatchObject({ how: 'key_in_message' });
      // `git push origin <sha>:release/staging`: GitHub sends `created` with no commits.
      await push('release/staging', [], { created: true, after: cut, pushedAt: T(12, 10) });
      expect((await reached(early.key)).staging).toMatchObject({
        at: '2026-12-02T12:10:00.000Z',
        sha: cut,
        how: 'promotion',
        pullRequest: null,
        by: { login: 'jan-s', name: 'Jan S.' },
      });
      expect((await reached(late.key)).staging).toBeNull();
      expect((await project()).environments[1]).toMatchObject({ headSha: cut });
      // A cherry-pick to staging carries "(#135)": the issue of #135 reaches it, by the pusher.
      const picked = await seedIssue('DSP', 'Yard gates', f.anna.userId);
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 135,
          title: `${picked.key} Gates`,
          head: 'feature/gates',
        }),
      ).expect(200);
      await push('release/staging', [{ sha: sha('cherry-1'), message: 'Yard gates (#135)' }], {
        pushedAt: T(12, 20),
      });
      expect((await reached(picked.key)).staging).toMatchObject({
        sha: sha('cherry-1'),
        how: 'pull_request_in_message',
        pullRequest: { number: 135 },
        by: { login: 'jan-s', name: 'Jan S.' },
      });
    });

    it('promotes to production by a squash-merged "Release" pull request, only what reached staging at or before its head', async () => {
      const shipped = await seedIssue('DSP', 'Route sheet prints the old depot', f.anna.userId);
      const after = await seedIssue('DSP', 'Route sheet margins', f.anna.userId);
      const head = sha('release-h1');
      await push('release/staging', [{ sha: head, message: `${shipped.key} Old depot` }], {
        pushedAt: T(13, 0),
      });
      await push('release/staging', [{ sha: sha('release-h2'), message: `${after.key} Margins` }], {
        pushedAt: T(13, 5),
      });
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 140,
            title: 'Release',
            head: 'release/staging',
            base: 'production',
            headSha: head,
            merged: { at: T(14, 0), by: 'maja-w', sha: sha('release-p') },
          },
          'closed',
        ),
      ).expect(200);
      expect((await reached(shipped.key)).production).toEqual({
        at: '2026-12-02T14:00:00.000Z',
        sha: sha('release-p'),
        how: 'promotion',
        pullRequest: { number: 140, url: 'https://github.com/dispatch-team/dispatch-web/pull/140' },
        by: { login: 'maja-w', name: 'Maja W.' },
      });
      expect((await reached(after.key)).production).toBeNull();
      // Earlier promotions came along: what staging held at the head.
      const early = await one(
        sql<{
          key: string;
        }>`select 'DSP-' || i.number as key from issue i where i.title = 'Yard map legend'`,
      );
      expect((await reached(early.key)).production).toMatchObject({ how: 'promotion' });
    });

    it('promotes nothing by a back-merge from the staging branch into main', async () => {
      const after = await one(
        sql<{
          key: string;
        }>`select 'DSP-' || i.number as key from issue i where i.title = 'Route sheet margins'`,
      );
      expect((await reached(after.key)).staging).not.toBeNull();
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 141,
            title: 'Back-merge staging',
            head: 'release/staging',
            base: 'main',
            headSha: sha('release-h2'),
            merged: { at: T(14, 30), by: 'maja-w', sha: sha('backmerge-m') },
          },
          'closed',
        ),
      ).expect(200);
      expect((await reached(after.key)).production).toBeNull();
    });

    it('takes no issue to staging by commits of main its linked branch merged in', async () => {
      const own = await seedIssue('DSP', 'Fuel log per van', f.anna.userId);
      const feature = await seedIssue('DSP', 'Fuel alerts', f.anna.userId);
      const branch = `feature/${feature.key.toLowerCase()}-alerts`;
      const fromMain = { sha: sha('fuel-c'), message: `${own.key} Fuel log` };
      await push('main', [fromMain], { pushedAt: T(15) });
      await push(branch, [{ sha: sha('fuel-a1'), message: 'Alerts' }], { pushedAt: T(15, 5) });
      // `git merge main` on the feature branch: GitHub's push lists main's commits too.
      await push(
        branch,
        [fromMain, { sha: sha('fuel-m'), message: "Merge branch 'main' into alerts" }],
        { pushedAt: T(15, 10) },
      );
      await push('release/fuel', [fromMain], { pushedAt: T(15, 20) });
      expect((await reached(own.key)).staging).toMatchObject({
        sha: sha('fuel-c'),
        how: 'key_in_message',
      });
      expect(await reached(feature.key)).toMatchObject({ dev: null, staging: null });
    });

    it('lists the issue’s open pull requests with who they wait for, and nothing of a project without environments', async () => {
      const item = await seedIssue('DSP', 'Depot opening hours', f.anna.userId);
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 150,
          title: `${item.key} Opening hours`,
          head: 'feature/hours',
          reviewers: ['jan-s', 'tom-r'],
        }),
      ).expect(200);
      expect((await where(item.key)).openPullRequests).toEqual([
        {
          number: 150,
          url: 'https://github.com/dispatch-team/dispatch-web/pull/150',
          waitingFor: [
            { login: 'jan-s', name: 'Jan S.' },
            { login: 'tom-r', name: 'tom-r' },
          ],
        },
      ]);
      const depot = await seedIssue('DPF', 'Dock door sensors', f.anna.userId);
      expect(await where(depot.key)).toEqual({
        environments: [],
        release: null,
        planned: [{ name: '1.0', target: null, next: true }],
        suggestion: null,
        openPullRequests: [],
      });
    });

    it('takes a key-less branch’s merged pull request and its merger to dev, as the Code section names it', async () => {
      const item = await seedIssue('DSP', 'Stop list jumps after a delivery', f.anna.userId);
      const jan = { name: 'Jan S.', username: 'jan-s' };
      const fix = sha('keyless-p6-fix');
      // The branch and the pull request name no key; only the commit does.
      await push('keyless-p6', [{ sha: fix, message: `Fix ${item.key}`, author: jan }]);
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          {
            number: 300,
            title: 'Keep the stop list in place',
            head: 'keyless-p6',
            headSha: fix,
            merged: { at: T(15), by: 'maja-w', sha: sha('keyless-p6-merge') },
          },
          'closed',
        ),
      ).expect(200);
      await push(
        'main',
        [
          { sha: fix, message: `Fix ${item.key}`, author: jan },
          {
            sha: sha('keyless-p6-merge'),
            message: 'Merge pull request #300 from dispatch-team/keyless-p6',
            author: { name: 'Maja W.', username: 'maja-w' },
          },
        ],
        { pushedAt: T(15, 1) },
      );
      expect((await reached(item.key)).dev).toMatchObject({
        sha: fix,
        pullRequest: { number: 300 },
        by: { login: 'maja-w' },
      });
      const code = (await as(f.anna).get(`/issues/${item.key}/code`).expect(200)).body as {
        branches: {
          name: string;
          pullRequest: { number: number; state: string; base: string } | null;
          pushedSinceMerge: boolean;
        }[];
      };
      expect(code.branches.map((b) => [b.name, b.pullRequest, b.pushedSinceMerge])).toEqual([
        ['keyless-p6', { number: 300, state: 'merged', base: 'main' }, false],
      ]);
    });

    it("never names a fork's pull request from a branch of the same name as the one that brought a commit", async () => {
      const fork = { id: 5500999, fullName: 'tom-r/dispatch-web' };
      const merged = (number: number, head: string, at: string) =>
        send(
          'pull_request',
          pullRequestEvent(
            DISPATCH_WEB,
            {
              number,
              title: 'Gate timer, my take',
              head,
              headRepo: fork,
              merged: { at: T(16), by: 'tom-r', sha: sha(at) },
            },
            'closed',
          ),
        ).expect(200);
      // A branch named with the key, fast-forwarded into main; a fork's branch of its name was merged before.
      const named = await seedIssue('DSP', 'Yard gate opens late', f.anna.userId);
      const branch = `feature/${named.key.toLowerCase()}-gate`;
      await push(branch, [{ sha: sha('fork-ff-1'), message: 'Open on time' }]);
      await merged(310, branch, 'fork-ff-merge');
      // A key-less branch whose commit names the key; a fork's branch of its name merged in the same push.
      const keyless = await seedIssue('DSP', 'Yard gate log is empty', f.anna.userId);
      const fix = sha('fork-kl-fix');
      await push('keyless-gate', [{ sha: fix, message: `Fix ${keyless.key}` }]);
      await merged(311, 'keyless-gate', 'fork-kl-merge');
      await push(
        'main',
        [
          { sha: sha('fork-ff-1'), message: 'Open on time' },
          { sha: fix, message: `Fix ${keyless.key}` },
          { sha: sha('fork-kl-merge'), message: 'Merge pull request #311 from tom-r/keyless-gate' },
        ],
        { pushedAt: T(16, 5) },
      );
      expect((await reached(named.key)).dev).toMatchObject({
        how: 'branch_commit',
        pullRequest: null,
        by: { login: 'jan-s' },
      });
      expect((await reached(keyless.key)).dev).toMatchObject({
        sha: fix,
        how: 'key_in_message',
        pullRequest: null,
        by: { login: 'jan-s' },
      });
    });

    it('lists a commit pushed straight to a branch an environment reads as a direct commit', async () => {
      const item = await seedIssue('DSP', 'Hotfix the route sheet', f.anna.userId);
      // staging reads release/*: release/2.4 is not the repository's default branch, but a main branch all the same.
      await push('release/2.4', [{ sha: sha('release-24-hotfix'), message: `Hotfix ${item.key}` }]);
      const code = (await as(f.anna).get(`/issues/${item.key}/code`).expect(200)).body as {
        branches: unknown[];
        direct: { branch: string; commits: unknown[] }[];
      };
      expect(code.branches).toEqual([]);
      expect(code.direct.map((d) => [d.branch, d.commits.length])).toEqual([['release/2.4', 1]]);
    });
  });
});
