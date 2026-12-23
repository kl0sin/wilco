import {
  type CodeEpicBranch,
  type CodeEpicPart,
  codeEpicBranchChoicesSchema,
  codeEpicBranchSchema,
  codeIssueSchema,
  type Issue,
  issueSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { CompiledQuery, type Kysely, sql } from 'kysely';
import pg from 'pg';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  type CommitArg,
  DISPATCH_API,
  DISPATCH_WEB,
  type PullArg,
  pullRequestEvent,
  pushEvent,
  type Repo,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { setDeleted } from './support/links.js';

// The epic's branch (design 2026-12-18-wilco-epic-branch; plan tasks 1 to 3): what is stored for it, the read GET /issues/:key/epic-branch, and setting it by hand. Dispatch (DSP) uses dispatch-web and dispatch-api; its epic DSP-180 "Driver app works offline in tunnels and car parks" has the children DSP-221 to DSP-230 in the prototype's mid state, in dispatch-web. Every other test makes its own epic, branches and pull request numbers, so none reads another's code.

const BRANCH = 'feature/dsp-180-driver-app-offline';
const MERGED_141 = sha('merge:141');
const MERGED_139 = sha('merge:139');
const PUSHED_226 = sha('DSP-226 Cache the route');
const LOOSE = ['Set up the offline store', 'Tidy the sync worker'];

describe("the epic's branch", () => {
  let f: Fleet;
  let tom: Person;
  let ids: Map<number, string>;
  let epicTypeId: string;
  let epic: Issue;
  const as = (who: Person) => client(f.app, who);
  const push = (repo: Repo, branch: string, commits: readonly CommitArg[], pushedAt?: string) =>
    sendWebhook(
      f.app,
      'push',
      pushEvent(repo, branch, commits, pushedAt === undefined ? {} : { pushedAt }),
    ).expect(200);
  const pull = (repo: Repo, arg: PullArg) =>
    sendWebhook(f.app, 'pull_request', pullRequestEvent(repo, arg, 'opened')).expect(200);
  const create = async (body: object, key = 'DSP'): Promise<Issue> =>
    issueSchema.parse((await as(f.anna).post(`/projects/${key}/issues`, body).expect(201)).body);
  const makeEpic = (title: string, key = 'DSP') => create({ title, typeId: epicTypeId }, key);
  const branchOf = (issue: Issue, rest: string) => `feature/${issue.key.toLowerCase()}-${rest}`;
  const read = async (key: string, who: Person = f.anna): Promise<CodeEpicBranch> =>
    codeEpicBranchSchema.parse((await as(who).get(`/issues/${key}/epic-branch`).expect(200)).body);
  const partsOf = (answer: CodeEpicBranch, repo: Repo = DISPATCH_WEB) =>
    new Map(
      answer.repositories
        .find((r) => r.repository === repo.fullName)!
        .parts.map((p): [string, CodeEpicPart] => [p.key, p]),
    );
  const firstPushes = (branch: string, shas: readonly string[]) =>
    rows(sql<{ sha: string; first_push: boolean | null }>`
      select c.sha, bc.first_push from code_branch_commit bc
      join code_branch b on b.id = bc.branch_id join code_commit c on c.id = bc.commit_id
      where b.name = ${branch} and c.sha = any(${shas}::text[])`);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await as(f.anna)
      .post('/projects', {
        key: 'DSP',
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      })
      .expect(201);
    epicTypeId = projectDetailSchema
      .parse((await as(f.anna).get('/projects/DSP').expect(200)).body)
      .types.find((type) => type.level === 'epic')!.id;
    ids = await seedConnection(f.app, f.anna);
    const { version } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version,
        repositoryIds: [ids.get(DISPATCH_WEB.id), ids.get(DISPATCH_API.id)],
      })
      .expect(200);
    await rows(sql`update project set next_issue_number = 180 where key = 'DSP'`);
    epic = await makeEpic('Driver app works offline in tunnels and car parks');
    expect(epic.key).toBe('DSP-180');
    await rows(sql`update project set next_issue_number = 221 where key = 'DSP'`);
    for (const title of [
      'Offline queue for stops',
      'Retry the sync in tunnels',
      'Show the last sync time',
      'Keep the map tiles for the route',
      'Two edits of one stop at once',
      "Cache the route's map tiles",
      'Warn before the cache fills',
      'Show the depot clock',
      'Sync over the car park wifi',
      'Edit a stop twice offline',
    ])
      await create({ title, parentId: epic.id });
    await rows(sql`
      update issue set assignee_id = ${tom.userId}::uuid
      where number = 225 and project_id = (select id from project where key = 'DSP')`);
  });
  afterAll(() => f?.app.close());

  describe('what is stored', () => {
    it('a push records which commits were first pushed', async () => {
      const own = await makeEpic('Depot handover sheet');
      const branch = branchOf(own, 'handover');
      const commits = ['one', 'two', 'three'].map((word) => ({
        sha: sha(`first-push:${word}`),
        message: `Handover sheet, ${word}`,
      }));
      await push(DISPATCH_WEB, branch, [
        commits[0]!,
        commits[1]!,
        { ...commits[2]!, distinct: false },
      ]);
      const stored = await firstPushes(
        branch,
        commits.map((c) => c.sha),
      );
      expect(commits.map((c) => stored.find((row) => row.sha === c.sha)?.first_push)).toEqual([
        true,
        true,
        false,
      ]);
    });

    it('a branch set by hand keeps every commit from then on', async () => {
      const own = await makeEpic('Depot night shift');
      await rows(sql`
        insert into epic_branch (issue_id, repository_id, branch, set_by)
        values (${own.id}::uuid, ${ids.get(DISPATCH_WEB.id)!}::uuid, 'release/night-shift', ${f.anna.userId}::uuid)`);
      const commits = (branch: string) =>
        ['Tidy the shift worker', 'Bump the clock library'].map((message) => ({
          sha: sha(`${branch}:${message}`),
          message,
        }));
      await push(DISPATCH_WEB, 'release/night-shift', commits('release/night-shift'));
      await push(DISPATCH_WEB, 'release/day-shift', commits('release/day-shift'));
      expect(
        await firstPushes(
          'release/night-shift',
          commits('release/night-shift').map((c) => c.sha),
        ),
      ).toHaveLength(2);
      const elsewhere = commits('release/day-shift').map((c) => c.sha);
      expect(
        await rows(sql`select sha from code_commit where sha = any(${elsewhere}::text[])`),
      ).toEqual([]);
      expect(await rows(sql`select id from code_branch where name = 'release/day-shift'`)).toEqual(
        [],
      );
    });

    it('a deleted epic’s hand-set branch keeps storing, so after its restore every commit is on the epic', async () => {
      const own = await makeEpic('Depot night gate');
      await rows(sql`
        insert into epic_branch (issue_id, repository_id, branch, set_by)
        values (${own.id}::uuid, ${ids.get(DISPATCH_WEB.id)!}::uuid, 'release/night-gate', ${f.anna.userId}::uuid)`);
      await as(f.anna).delete(`/issues/${own.key}`).expect(204);
      await push(DISPATCH_WEB, 'release/night-gate', [
        { sha: sha('night-gate:deleted'), message: 'Gate lights while the epic was deleted' },
      ]);
      await as(f.anna).post(`/issues/${own.key}/restore`).expect(200);
      const web = (await read(own.key)).repositories.find(
        (repo) => repo.repository === DISPATCH_WEB.fullName,
      );
      expect([web?.branch, web?.found, web?.loose.map((c) => c.firstLine)]).toEqual([
        'release/night-gate',
        'hand',
        ['Gate lights while the epic was deleted'],
      ]);
    });
  });

  describe('the read', () => {
    // The prototype's mid state in dispatch-web: DSP-221 to 223 merged into the epic's branch, DSP-224 open waiting for Tom R., DSP-225 a draft, DSP-226 a commit pushed straight to the branch, DSP-227 nothing, DSP-228 merged straight into main with #139, DSP-229 closed, DSP-230 a branch with no pull request.
    beforeAll(async () => {
      await push(
        DISPATCH_WEB,
        BRANCH,
        LOOSE.map((message) => ({ sha: sha(message), message })),
        '2026-12-07T09:00:00Z',
      );
      const into = (number: number, key: string, title: string, more: Partial<PullArg>) =>
        pull(DISPATCH_WEB, {
          number,
          title: `${key} ${title}`,
          head: `feature/${key.toLowerCase()}-work`,
          base: BRANCH,
          openedAt: '2026-12-08T09:00:00Z',
          ...more,
        });
      const merged = (at: string, by = 'piotr', mergeSha = sha(`merge:${at}`)) => ({
        merged: { at, by, sha: mergeSha },
        updatedAt: at,
      });
      await into(
        141,
        'DSP-221',
        'Offline queue',
        merged('2026-12-10T09:00:00Z', 'piotr', MERGED_141),
      );
      await push(
        DISPATCH_WEB,
        BRANCH,
        [
          {
            sha: MERGED_141,
            message: 'Merge pull request #141 from dispatch-team/feature/dsp-221-work',
          },
        ],
        '2026-12-10T09:00:05Z',
      );
      await pull(DISPATCH_WEB, {
        number: 139,
        title: 'DSP-228 Show the depot clock',
        head: 'feature/dsp-228-depot-clock',
        base: 'main',
        openedAt: '2026-12-13T09:00:00Z',
        ...merged('2026-12-14T09:00:00Z', 'olek-b', MERGED_139),
      });
      await push(
        DISPATCH_WEB,
        BRANCH,
        [{ sha: PUSHED_226, message: "DSP-226 Cache the route's map tiles" }],
        '2026-12-15T09:00:00Z',
      );
      await into(143, 'DSP-222', 'Retry the sync', merged('2026-12-17T09:59:59Z'));
      await into(145, 'DSP-223', 'Last sync time', merged('2026-12-17T10:00:01Z'));
      await into(146, 'DSP-224', 'Keep the tiles', {
        openedAt: '2026-12-16T09:00:00Z',
        reviewers: ['tom-r'],
      });
      await into(147, 'DSP-225', 'Two edits', { openedAt: '2026-12-17T09:00:00Z', draft: true });
      await into(144, 'DSP-229', 'Car park wifi', {
        closedAt: '2026-12-12T09:00:00Z',
        updatedAt: '2026-12-12T09:00:00Z',
      });
      await push(
        DISPATCH_WEB,
        'feature/dsp-230-edit-twice',
        [{ message: 'Edit a stop twice', author: { name: 'Tom R.', username: 'tom-r' } }],
        '2026-12-16T12:00:00Z',
      );
    });

    it('the mid state', async () => {
      const answer = await read('DSP-180');
      expect(answer).toMatchObject({
        connected: true,
        epic: {
          key: 'DSP-180',
          title: 'Driver app works offline in tunnels and car parks',
          project: { key: 'DSP', name: 'Dispatch' },
        },
        unbranched: [DISPATCH_API.fullName],
      });
      expect(answer.repositories).toHaveLength(1);
      const [web] = answer.repositories;
      expect(web).toMatchObject({
        repository: DISPATCH_WEB.fullName,
        branch: BRANCH,
        found: 'key',
        deleted: false,
        defaultBranch: 'main',
        intoMain: null,
        merges: [],
      });
      expect(web!.startedAt).not.toBeNull();
      const parts = partsOf(answer);
      expect(Object.fromEntries([...parts].map(([key, p]) => [key, p.standing]))).toEqual({
        'DSP-221': 'in',
        'DSP-222': 'in',
        'DSP-223': 'in',
        'DSP-224': 'way',
        'DSP-225': 'way',
        'DSP-226': 'pushed',
        'DSP-228': 'skipped',
        'DSP-229': 'closed',
        'DSP-230': 'branch',
      });
      expect(parts.get('DSP-221')).toMatchObject({
        at: '2026-12-10T09:00:00.000Z',
        pullRequest: { number: 141, state: 'merged', mergedBy: { login: 'piotr' } },
      });
      expect(parts.get('DSP-224')?.pullRequest).toMatchObject({
        number: 146,
        state: 'open',
        waitingFor: [{ login: 'tom-r', name: 'Tom R.' }],
      });
      expect(parts.get('DSP-225')?.pullRequest).toMatchObject({ number: 147, state: 'draft' });
      expect(parts.get('DSP-226')).toMatchObject({
        at: '2026-12-15T09:00:00.000Z',
        commit: { sha: PUSHED_226 },
        pullRequest: null,
      });
      expect(parts.get('DSP-228')).toMatchObject({
        at: '2026-12-14T09:00:00.000Z',
        pullRequest: { number: 139, state: 'merged', mergedBy: { login: 'olek-b' } },
      });
      expect(parts.get('DSP-229')?.pullRequest).toMatchObject({ number: 144, state: 'closed' });
      expect(parts.get('DSP-230')).toMatchObject({ branchName: 'feature/dsp-230-edit-twice' });
      expect([...parts.values()].map((p) => p.inMain)).toEqual(Array(9).fill(null));
      expect(web!.loose.map((c) => c.firstLine).sort()).toEqual(LOOSE);
      expect(web!.loose.every((c) => c.inMain === null)).toBe(true);
      expect(answer.children.map((c) => c.key)).toEqual(
        Array.from({ length: 10 }, (_, i) => `DSP-${221 + i}`),
      );
      expect(answer.children.filter((c) => !c.named).map((c) => c.key)).toEqual(['DSP-227']);
      expect(answer.children.find((c) => c.key === 'DSP-225')?.assignee).toMatchObject({
        id: tom.userId,
        name: 'Tom R.',
      });
    });

    it('into main twice', async () => {
      const toMain = (number: number, more: Partial<PullArg>) =>
        pull(DISPATCH_WEB, {
          number,
          title: 'The offline work into main',
          head: BRANCH,
          base: 'main',
          openedAt: '2026-12-11T09:00:00Z',
          ...more,
        });
      await toMain(150, {
        merged: { at: '2026-12-12T09:00:00Z', by: 'anna-k', sha: sha('merge:150') },
      });
      // #158's body names DSP-224 and DSP-221: neither gets it for a child's.
      await toMain(158, {
        body: 'Takes DSP-221, DSP-224 and DSP-226.',
        merged: { at: '2026-12-17T10:00:00Z', by: 'piotr', sha: sha('merge:158') },
      });
      await toMain(160, { openedAt: '2026-12-18T09:00:00Z', reviewers: ['anna-k'] });
      const answer = await read('DSP-180');
      const [web] = answer.repositories;
      expect(web!.merges.map((m) => m.number)).toEqual([158, 150]);
      expect(web!.merges[0]).toMatchObject({
        mergedAt: '2026-12-17T10:00:00.000Z',
        mergedBy: { login: 'piotr' },
      });
      expect(web!.intoMain).toMatchObject({
        number: 160,
        state: 'open',
        openedAt: '2026-12-18T09:00:00.000Z',
        waitingFor: [{ login: 'anna-k' }],
      });
      const parts = partsOf(answer);
      expect(
        Object.fromEntries(
          ['DSP-221', 'DSP-222', 'DSP-223', 'DSP-224', 'DSP-226'].map((key) => [
            key,
            [parts.get(key)?.standing, parts.get(key)?.inMain],
          ]),
        ),
      ).toEqual({
        'DSP-221': ['in', 150],
        // One second before #158 merged: it went with #158; one second after: not in main yet.
        'DSP-222': ['in', 158],
        'DSP-223': ['in', null],
        'DSP-224': ['way', null],
        'DSP-226': ['pushed', 158],
      });
      expect(web!.loose.map((c) => c.inMain)).toEqual([150, 150]);
    });

    it('a merge of main back in', async () => {
      const before = await read('DSP-180');
      await push(
        DISPATCH_WEB,
        BRANCH,
        [
          {
            sha: sha('main:depot-clock'),
            message: 'DSP-228 Show the depot clock',
            distinct: false,
          },
          {
            sha: MERGED_139,
            message: 'Merge pull request #139 from dispatch-team/feature/dsp-228-depot-clock',
            distinct: false,
          },
          { sha: sha('main:login-timeout'), message: 'Fix the login timeout', distinct: false },
          { message: "Merge branch 'main' into feature/dsp-180-driver-app-offline" },
        ],
        '2026-12-18T10:00:00Z',
      );
      const after = await read('DSP-180');
      expect(after.repositories[0]!.loose).toEqual(before.repositories[0]!.loose);
      expect(partsOf(after).get('DSP-228')).toEqual(partsOf(before).get('DSP-228'));
      expect(partsOf(after).get('DSP-228')?.standing).toBe('skipped');
    });

    it('two repositories', async () => {
      const both = await makeEpic('Depot gate scanners');
      const [web, api] = [
        await create({ title: 'Scan at gate 3', parentId: both.id }),
        await create({ title: 'Store the scans', parentId: both.id }),
      ];
      await push(DISPATCH_WEB, branchOf(both, 'gates-web'), [{ message: 'Start the gates' }]);
      await push(DISPATCH_API, branchOf(both, 'gates-api'), [{ message: 'Start the gates' }]);
      await pull(DISPATCH_WEB, {
        number: 301,
        title: `${web.key} Scan at gate 3`,
        head: branchOf(web, 'scan'),
        base: branchOf(both, 'gates-web'),
        merged: { at: '2026-12-15T09:00:00Z', by: 'piotr', sha: sha('merge:301') },
      });
      await pull(DISPATCH_API, {
        number: 302,
        title: `${api.key} Store the scans`,
        head: branchOf(api, 'store'),
        base: branchOf(both, 'gates-api'),
      });
      const answer = await read(both.key);
      expect(answer.unbranched).toEqual([]);
      expect(answer.repositories.map((r) => [r.repository, r.branch])).toEqual([
        [DISPATCH_API.fullName, branchOf(both, 'gates-api')],
        [DISPATCH_WEB.fullName, branchOf(both, 'gates-web')],
      ]);
      expect(partsOf(answer, DISPATCH_WEB).get(web.key)?.standing).toBe('in');
      expect(partsOf(answer, DISPATCH_API).get(api.key)?.standing).toBe('way');
      expect(partsOf(answer, DISPATCH_WEB).has(api.key)).toBe(false);
      // Its issue read counts both rows.
      expect(
        issueSchema.parse((await as(f.anna).get(`/issues/${both.key}`).expect(200)).body)
          .epicBranches,
      ).toBe(2);
    });

    it('a child whose only code is in a repository without an epic branch has no part', async () => {
      const one = await makeEpic('Depot weighbridge');
      const child = await create({ title: 'Read the weighbridge', parentId: one.id });
      await push(DISPATCH_WEB, branchOf(one, 'weighbridge'), [{ message: 'Start' }]);
      await pull(DISPATCH_API, {
        number: 303,
        title: `${child.key} Read the weighbridge`,
        head: branchOf(child, 'read'),
        base: 'main',
        merged: { at: '2026-12-15T09:00:00Z', by: 'piotr', sha: sha('merge:303') },
      });
      const answer = await read(one.key);
      expect(answer.unbranched).toEqual([DISPATCH_API.fullName]);
      expect(answer.repositories.map((r) => r.repository)).toEqual([DISPATCH_WEB.fullName]);
      expect(answer.repositories[0]!.parts).toEqual([]);
      expect(answer.children).toMatchObject([{ key: child.key, named: true }]);
    });

    it('the branch’s own pull request into main, a sync from main and a squash of the branch name no child', async () => {
      const lights = await makeEpic('Depot lights at night');
      const fit = await create({ title: 'Fit the yard lights', parentId: lights.id });
      const dim = await create({ title: 'Dim the lights at dawn', parentId: lights.id });
      const branch = branchOf(lights, 'lights');
      await push(DISPATCH_WEB, branch, [{ message: 'Start the lights' }]);
      await pull(DISPATCH_WEB, {
        number: 901,
        title: `${fit.key} Fit the yard lights`,
        head: branchOf(fit, 'fit'),
        base: branch,
        merged: { at: '2026-12-15T09:00:00Z', by: 'piotr', sha: sha('merge:901') },
      });
      const named = (answer: CodeEpicBranch) => answer.children.map((c) => [c.key, c.named]);
      expect(named(await read(lights.key))).toEqual([
        [fit.key, true],
        [dim.key, false],
      ]);
      // The branch's way into main lists both, its squash on main names both, a sync from main names the other.
      await pull(DISPATCH_WEB, {
        number: 902,
        title: 'The lights into main',
        body: `Brings ${fit.key} and ${dim.key}.`,
        head: branch,
        base: 'main',
        merged: { at: '2026-12-16T09:00:00Z', by: 'anna-k', sha: sha('merge:902') },
      });
      await push(DISPATCH_WEB, 'main', [
        {
          sha: sha('merge:902'),
          message: `The lights into main (#902)\n\n* ${fit.key} Fit the yard lights\n* ${dim.key} Dim the lights`,
        },
      ]);
      await pull(DISPATCH_WEB, {
        number: 903,
        title: `Sync main into the lights for ${dim.key}`,
        head: 'main',
        base: branch,
      });
      const answer = await read(lights.key);
      expect(named(answer)).toEqual([
        [fit.key, true],
        [dim.key, false],
      ]);
      expect([...partsOf(answer).keys()]).toEqual([fit.key]);
    });

    it("a fork's pull request from a branch named like the epic's, main or a child's is never the branch's own", async () => {
      const fork: Repo = { id: 5500999, fullName: 'tom-r/dispatch-web' };
      const shift = await makeEpic('Depot night shift');
      const rota = await create({ title: 'Night rota', parentId: shift.id });
      const lamps = await create({ title: 'Lamps on the dock', parentId: shift.id });
      const radio = await create({ title: 'Radio check at dusk', parentId: shift.id });
      const branch = branchOf(shift, 'night');
      await push(DISPATCH_WEB, branch, [{ message: 'Start the night shift' }]);
      // A fork's branch of the epic branch's name, into main: not the branch's way into main.
      await pull(DISPATCH_WEB, {
        number: 920,
        title: 'Night shift, my take',
        head: branch,
        base: 'main',
        headRepo: fork,
      });
      // A fork's main into the epic's branch names a child: the child's own, not a sync.
      await pull(DISPATCH_WEB, {
        number: 921,
        title: `${rota.key} Night rota`,
        head: 'main',
        base: branch,
        headRepo: fork,
      });
      // A fork's main merged into the epic's branch: its squash names a child, which it brought.
      await pull(DISPATCH_WEB, {
        number: 922,
        title: 'Dock lamps',
        head: 'main',
        base: branch,
        headRepo: fork,
        merged: { at: '2026-12-19T09:00:00Z', by: 'tom-r', sha: sha('merge:922') },
      });
      await push(DISPATCH_WEB, branch, [
        {
          sha: sha('merge:922'),
          message: `Dock lamps (#922)\n\n* ${lamps.key} Lamps on the dock`,
        },
      ]);
      // A child's branch, and a fork's closed pull request from a branch of its name: the child's branch has no pull request.
      const radioBranch = branchOf(radio, 'radio');
      await push(DISPATCH_WEB, radioBranch, [{ message: 'Check the radios' }]);
      await pull(DISPATCH_WEB, {
        number: 923,
        title: 'Radio check',
        head: radioBranch,
        base: branch,
        headRepo: fork,
        state: 'closed',
        closedAt: '2026-12-19T10:00:00Z',
      });
      const answer = await read(shift.key);
      const web = answer.repositories.find((r) => r.repository === DISPATCH_WEB.fullName)!;
      expect([web.intoMain, web.merges]).toEqual([null, []]);
      expect(answer.children.map((c) => [c.key, c.named])).toEqual([
        [rota.key, true],
        [lamps.key, true],
        [radio.key, true],
      ]);
      expect(partsOf(answer).get(radio.key)).toMatchObject({
        standing: 'branch',
        branchName: radioBranch,
      });
    });

    it('a child whose own code goes elsewhere in the repository is outside the branch, and says where', async () => {
      const gates = await makeEpic('Depot gate barriers');
      const lift = await create({ title: 'Lift the barrier on a scan', parentId: gates.id });
      const close = await create({ title: 'Close it after a truck', parentId: gates.id });
      const sense = await create({ title: 'Barrier sensors', parentId: gates.id });
      await push(DISPATCH_WEB, branchOf(gates, 'gates'), [{ message: 'Start the barriers' }]);
      await push(
        DISPATCH_WEB,
        'main',
        [{ sha: sha('gates:direct'), message: `${lift.key} Lift the barrier on a scan` }],
        '2026-12-15T09:00:00Z',
      );
      await push(DISPATCH_WEB, 'wip-gates', [
        { sha: sha('gates:wip'), message: `${close.key} Close the barrier after a truck` },
      ]);
      await pull(DISPATCH_WEB, {
        number: 904,
        title: `${sense.key} Barrier sensors`,
        head: 'feature/barrier-sensors',
        base: 'develop',
        merged: { at: '2026-12-16T09:00:00Z', by: 'piotr', sha: sha('merge:904') },
      });
      const answer = await read(gates.key);
      const parts = partsOf(answer);
      expect(
        [lift, close, sense].map((c) => {
          const p = parts.get(c.key);
          return [p?.standing, p?.pullRequest?.number ?? p?.commit?.sha, p?.branchName];
        }),
      ).toEqual([
        ['outside', sha('gates:direct'), 'main'],
        ['outside', sha('gates:wip'), 'wip-gates'],
        ['outside', 904, 'develop'],
      ]);
      expect(parts.get(sense.key)?.pullRequest).toMatchObject({ state: 'merged' });
      expect(answer.children.every((c) => c.named)).toBe(true);
    });

    it('the epic’s code carries its Code card row; a standard issue’s does not', async () => {
      const code = codeIssueSchema.parse(
        (await as(f.anna).get('/issues/DSP-180/code').expect(200)).body,
      );
      expect(code.epicBranch).toEqual({
        repositories: [
          {
            repository: DISPATCH_WEB.fullName,
            branch: BRANCH,
            found: 'key',
            intoMain: { number: 160, state: 'open' },
            merges: [{ number: 158, mergedAt: '2026-12-17T10:00:00.000Z' }],
          },
        ],
        unbranched: [DISPATCH_API.fullName],
      });
      const child = codeIssueSchema.parse(
        (await as(f.anna).get('/issues/DSP-221/code').expect(200)).body,
      );
      expect(child.epicBranch).toBeUndefined();
      // The issue read says as much (minors round 2): the epic's page holds the row's room from the first paint.
      const issueRead = async (key: string) =>
        issueSchema.parse((await as(f.anna).get(`/issues/${key}`).expect(200)).body).epicBranches;
      expect([await issueRead('DSP-180'), await issueRead('DSP-221')]).toEqual([1, undefined]);
    });

    it('checks a rebase copy by its author time, not the whole repository', async () => {
      // A repository whose main an environment reads keeps every commit: 3,000 of them, and the epic's branch's newest commits checked against them (review of the build, I2: 1.6 s at 30,000 commits without the index, 2.6 ms with it).
      await rows(sql`
        insert into code_commit (repository_id, sha, first_line, author_login, author_name, authored_at, url)
        select r.id, md5('volume:' || n) || substr(md5('more:' || n), 1, 8), 'Volume ' || n, 'jan-s', 'Jan S.',
          timestamptz '2026-11-01' + n * interval '1 minute', 'https://github.com/dispatch-team/dispatch-web/commit/' || n
        from code_repository r, generate_series(1, 3000) n where r.github_id = ${DISPATCH_WEB.id}`);
      await rows(sql`analyze code_commit`);
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      let calls: unknown[][];
      try {
        await read('DSP-180');
      } finally {
        calls = [...spy.mock.calls];
        spy.mockRestore();
      }
      const sent = calls
        .map(([text, values]) => ({
          text: typeof text === 'string' ? text : (text as { text: string }).text,
          values: (values ?? []) as unknown[],
        }))
        .find((call) => call.text.includes('first_push is not false'));
      if (!sent) throw new Error('The statement of the commits that name no issue was not sent.');
      const db = f.app.get<Kysely<DB>>(KYSELY);
      const [plan] = (
        await db.executeQuery<{ 'QUERY PLAN': unknown }>(
          CompiledQuery.raw(`explain (format json) ${sent.text}`, sent.values),
        )
      ).rows.map((row) => JSON.stringify(row['QUERY PLAN']));
      expect(plan).toContain('code_commit_authored');
      expect(plan).not.toMatch(/"Seq Scan"[^}]*"Relation Name":"code_commit"/);
    });

    it('a standard issue, a deleted epic and an unknown key are 404', async () => {
      const missing = await as(f.anna).get('/issues/DSP-9999/epic-branch').expect(404);
      expect(missing.body).toMatchObject({ code: 'issue_not_found' });
      const standard = await as(f.anna).get('/issues/DSP-221/epic-branch').expect(404);
      expect(standard.body).toEqual(missing.body);
      const gone = await makeEpic('Depot lights');
      await read(gone.key);
      await setDeleted(gone.id, f.anna.userId);
      expect((await as(f.anna).get(`/issues/${gone.key}/epic-branch`).expect(404)).body).toEqual(
        missing.body,
      );
    });

    it('an Ideas project’s issue is 404 on the read, the choices and the set', async () => {
      await as(f.anna).post('/projects/DSP/ideas').expect(201);
      const idea = await create({ title: 'Charge the vans overnight' }, 'DSPI');
      const body = { repository: DISPATCH_WEB.fullName, branch: 'release/x' };
      const missing = [
        (await as(f.anna).get('/issues/DSPI-9999/epic-branch').expect(404)).body,
        (await as(f.anna).get('/issues/DSPI-9999/epic-branch/choices').expect(404)).body,
        (await as(f.anna).put('/issues/DSPI-9999/epic-branch', body).expect(404)).body,
      ];
      expect([
        (await as(f.anna).get(`/issues/${idea.key}/epic-branch`).expect(404)).body,
        (await as(f.anna).get(`/issues/${idea.key}/epic-branch/choices`).expect(404)).body,
        (await as(f.anna).put(`/issues/${idea.key}/epic-branch`, body).expect(404)).body,
      ]).toEqual(missing);
    });

    it('an epic without repositories is not connected', async () => {
      await as(f.anna)
        .post('/projects', {
          key: 'DPF',
          name: 'Depot floor',
          template: 'software',
          visibility: 'organisation',
        })
        .expect(201);
      const type = projectDetailSchema
        .parse((await as(f.anna).get('/projects/DPF').expect(200)).body)
        .types.find((t) => t.level === 'epic')!.id;
      const floor = await create({ title: 'Floor plan', typeId: type }, 'DPF');
      await create({ title: 'Mark the bays', parentId: floor.id }, 'DPF');
      expect(await read(floor.key)).toMatchObject({
        connected: false,
        epic: { key: floor.key, project: { key: 'DPF', name: 'Depot floor' } },
        repositories: [],
        unbranched: [],
        children: [],
      });
      expect(
        issueSchema.parse((await as(f.anna).get(`/issues/${floor.key}`).expect(200)).body)
          .epicBranches,
      ).toBe(0);
    });
  });

  describe('set by hand', () => {
    let yard: Issue;
    let gate: Issue;
    const put = (key: string, body: object, who: Person = tom) =>
      as(who).put(`/issues/${key}/epic-branch`, body);

    beforeAll(async () => {
      yard = await makeEpic('Yard handover');
      gate = await create({ title: 'Open the yard gate', parentId: yard.id });
      await push(DISPATCH_WEB, branchOf(yard, 'yard'), [{ message: 'Start the yard' }]);
      await pull(DISPATCH_WEB, {
        number: 401,
        title: `${gate.key} Open the yard gate`,
        head: branchOf(gate, 'gate'),
        base: 'release/yard-sync',
        openedAt: '2026-12-19T09:00:00Z',
        merged: { at: '2026-12-19T10:00:00Z', by: 'piotr', sha: sha('merge:401') },
      });
    });

    it('a Member sets and clears the branch', async () => {
      const before = (await auditRows('epic_branch_set')).length;
      const set = codeEpicBranchSchema.parse(
        (
          await put(yard.key, {
            repository: DISPATCH_WEB.fullName,
            branch: 'release/yard-sync',
          }).expect(200)
        ).body,
      );
      expect(set.repositories).toMatchObject([
        {
          repository: DISPATCH_WEB.fullName,
          branch: 'release/yard-sync',
          found: 'hand',
          deleted: false,
          // No stored row for the branch: the first pull request into it.
          startedAt: '2026-12-19T09:00:00.000Z',
          parts: [{ key: gate.key, standing: 'in', pullRequest: { number: 401 } }],
        },
      ]);
      expect(await read(yard.key)).toEqual(set);
      // The same again is no change.
      await put(yard.key, {
        repository: DISPATCH_WEB.fullName,
        branch: 'release/yard-sync',
      }).expect(200);
      const choices = codeEpicBranchChoicesSchema.parse(
        (await as(tom).get(`/issues/${yard.key}/epic-branch/choices`).expect(200)).body,
      );
      expect(choices.repositories.map((r) => r.repository)).toEqual([
        DISPATCH_API.fullName,
        DISPATCH_WEB.fullName,
      ]);
      const web = choices.repositories[1]!;
      expect(web.set).toBe('release/yard-sync');
      expect(web.offered[0]).toBe('release/yard-sync');
      expect(web.offered).toContain(BRANCH);
      expect(web.offered).not.toContain('main');
      expect(new Set(web.offered).size).toBe(web.offered.length);
      expect(choices.repositories[0]!.set).toBeNull();

      const cleared = codeEpicBranchSchema.parse(
        (await put(yard.key, { repository: DISPATCH_WEB.fullName, branch: null }).expect(200)).body,
      );
      // Cleared: the branch named with the key again, where the gate's pull request goes elsewhere.
      expect(cleared.repositories).toMatchObject([
        {
          branch: branchOf(yard, 'yard'),
          found: 'key',
          parts: [{ key: gate.key, standing: 'outside', branchName: 'release/yard-sync' }],
        },
      ]);
      await put(yard.key, { repository: DISPATCH_WEB.fullName, branch: null }).expect(200);
      const audit = (await auditRows('epic_branch_set')).slice(before);
      expect(
        audit.map((a) => [a.outcome, a.actor_id, a.target_type, a.target_id, a.details]),
      ).toEqual([
        [
          'success',
          tom.userId,
          'issue',
          yard.id,
          { repositoryId: ids.get(DISPATCH_WEB.id), branch: 'release/yard-sync' },
        ],
        [
          'success',
          tom.userId,
          'issue',
          yard.id,
          { repositoryId: ids.get(DISPATCH_WEB.id), branch: null },
        ],
      ]);
    });

    it('keeps merge commits, rebase copies and merges of main out of the commits that name no issue', async () => {
      const tiles = await makeEpic('Map tiles for the night routes');
      const trim = await create({ title: 'Trim the tile cache', parentId: tiles.id });
      const BRANCH_BY_HAND = 'release/tiles-sync';
      const at = '2026-12-10T09:00:00+01:00';
      // The original of a rebase merge, on the child's own branch.
      await push(DISPATCH_WEB, branchOf(trim, 'tiles'), [
        { sha: sha('tiles:original'), message: 'Trim the tile cache', at },
      ]);
      // Its pull request into the branch first: only then does the form offer the branch.
      await pull(DISPATCH_WEB, {
        number: 501,
        title: `${trim.key} Trim the tile cache`,
        head: 'fix/tiles',
        base: BRANCH_BY_HAND,
        merged: { at: '2026-12-11T09:00:00Z', by: 'piotr', sha: sha('merge:501') },
      });
      await put(tiles.key, { repository: DISPATCH_WEB.fullName, branch: BRANCH_BY_HAND }).expect(
        200,
      );
      await push(DISPATCH_WEB, BRANCH_BY_HAND, [
        { sha: sha('tiles:control'), message: 'Bump the tile cache size' },
        { sha: sha('merge:501'), message: 'Merge pull request #501 from dispatch-team/fix/tiles' },
        { sha: sha('tiles:copy'), message: 'Trim the tile cache', at },
        { message: "Merge branch 'main' into release/tiles-sync" },
      ]);
      const [web] = (await read(tiles.key)).repositories;
      expect(web!.loose.map((c) => c.firstLine)).toEqual(['Bump the tile cache size']);
      expect(web!.parts).toMatchObject([{ key: trim.key, standing: 'in' }]);
    });

    it('refusals', async () => {
      const web = DISPATCH_WEB.fullName;
      const fields = async (body: object) =>
        (await put(yard.key, body).expect(422)).body as { code: string; fields: object };
      expect(await fields({ repository: 'dispatch-team/harbour-api', branch: 'x' })).toMatchObject({
        code: 'validation_failed',
        fields: { repository: 'not_used' },
      });
      expect(await fields({ repository: web, branch: 'main' })).toMatchObject({
        fields: { branch: 'default_branch' },
      });
      for (const branch of ['a b', 'a..b', ''])
        expect(Object.keys((await fields({ repository: web, branch })).fields)).toEqual(['branch']);
      // A branch no pull request of Dispatch goes into is not offered, so it is not set.
      expect(await fields({ repository: web, branch: 'release/nobody-merges-here' })).toMatchObject(
        {
          fields: { branch: 'not_offered' },
        },
      );
      await put('DSP-221', { repository: web, branch: 'release/x' }).expect(404);
      await as(tom).get('/issues/DSP-221/epic-branch/choices').expect(404);

      // Harbour (HRB) is private and uses dispatch-web; Piotr only views it.
      await as(f.anna)
        .post('/projects', {
          key: 'HRB',
          name: 'Harbour',
          template: 'software',
          visibility: 'private',
        })
        .expect(201);
      await as(f.anna)
        .put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' })
        .expect(200);
      const { version } = (await as(f.anna).get('/projects/HRB/code').expect(200)).body as {
        version: number;
      };
      await as(f.anna)
        .put('/projects/HRB/code/repositories', {
          version,
          repositoryIds: [ids.get(DISPATCH_WEB.id)],
        })
        .expect(200);
      const type = projectDetailSchema
        .parse((await as(f.anna).get('/projects/HRB').expect(200)).body)
        .types.find((t) => t.level === 'epic')!.id;
      const berths = await create({ title: 'Berths for the night shift', typeId: type }, 'HRB');
      const before = (await auditRows('epic_branch_set')).length;
      const denied = await put(berths.key, { repository: web, branch: 'release/berths' }, f.piotr);
      expect(denied.status).toBe(403);
      await as(f.piotr).get(`/issues/${berths.key}/epic-branch/choices`).expect(200);
      expect((await auditRows('epic_branch_set')).slice(before)).toMatchObject([
        { outcome: 'denied', actor_id: f.piotr.userId, target_id: berths.id },
      ]);
      const configVersion = (
        (await as(f.anna).get('/projects/HRB/settings').expect(200)).body as {
          project: { configVersion: number };
        }
      ).project.configVersion;
      await as(f.anna).post('/projects/HRB/archive', { version: configVersion }).expect(200);
      expect(
        (await put(berths.key, { repository: web, branch: 'release/berths' }, f.anna).expect(409))
          .body,
      ).toMatchObject({ code: 'project_archived' });
      expect(
        await rows(sql`select * from epic_branch where issue_id = ${berths.id}::uuid`),
      ).toEqual([]);
    });
  });
});
