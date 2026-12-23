import {
  type CodeRelease,
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  historyPageSchema,
  undoneSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import {
  auditRows,
  connect,
  eventRows,
  one,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import { seedCustomer, seedRequest } from './support/customers.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  DISPATCH_WEB,
  pullRequestEvent,
  pushEvent,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue, setDeleted } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Releases cut in wilco (code and releases plan, delivery 3, tasks 5 to 7), through release planning's Ship or Cut of the next release (release planning design): what a cut took is the same. Dispatch (DSP) moves code on dispatch-web from dev (main) to staging (release/staging) to production; pushes name their issues by key.
const T = (hour: number, minute = 0) =>
  `2026-12-02T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

describe('releases', () => {
  let f: Fleet;
  let ids: Map<number, string>;
  const as = (who: Person) => client(f.app, who);
  const releases = async () =>
    codeReleasesSchema.parse((await as(f.anna).get('/projects/DSP/releases').expect(200)).body);
  const release = async (name: string): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (await as(f.anna).get(`/projects/DSP/releases/${name}`).expect(200)).body,
    );
  // Ship or Cut of the next release by its real name, unfinished work moved on.
  const cut = async (status: number, who: Person = f.piotr) => {
    const answer = await as(who).post(
      `/projects/DSP/releases/${(await releases()).next.name}/ship`,
      { unfinished: 'move' },
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(status);
    return answer;
  };
  const next = async () => keys((await release('next')).issues);
  const land = (branch: string, key: string, seed: string, at: string) =>
    sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message: `${key} ${seed}` }], {
        pushedAt: at,
      }),
    ).expect(200);
  const issue = (title: string) => seedIssue('DSP', title, f.anna.userId);
  const keys = (list: readonly { key: string }[]) => list.map((i) => i.key);
  const setTo = (issueId: string, what: 'type' | 'status', name: string) =>
    rows(
      what === 'type'
        ? sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.name = ${name}) where id = ${issueId}::uuid`
        : sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = ${name}) where id = ${issueId}::uuid`,
    );
  const items: Record<string, { id: string; key: string }> = {};

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', {
        key: 'DSP',
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      })
      .expect(201);
    ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
    const { version } = codeProjectSchema.parse(
      (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
    );
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version,
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    for (const title of [
      'Pad rotation',
      'Old depot on route sheets',
      'Yard map',
      'Shift epic',
      'Gone',
      'Gate codes',
    ])
      items[title] = await issue(title);
  });
  afterAll(() => f?.app.close());

  it('releases by Done with fewer than two environments: the next release 1.0, nothing to ship', async () => {
    expect(await releases()).toEqual({
      mode: 'done',
      cutFrom: null,
      shipsTo: null,
      next: {
        name: '1.0',
        firstLine: null,
        target: null,
        targetSetAt: null,
        counts: { todo: 0, inProgress: 0, done: 0 },
      },
      takes: false,
      open: null,
      later: [],
      earlier: [],
      releases: [],
    });
    expect((await cut(409)).body.code).toBe('nothing_to_cut');
    for (const [name, branch] of [
      ['dev', 'main'],
      ['staging', 'release/staging'],
      ['production', 'production'],
    ]) {
      const { version } = codeProjectSchema.parse(
        (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
      );
      await as(f.anna)
        .post('/projects/DSP/environments', {
          version,
          name,
          repositoryId: ids.get(DISPATCH_WEB.id),
          branch,
        })
        .expect(201);
    }
  });

  it('lists as Next release exactly what a cut takes, and On dev what staging lacks', async () => {
    const { 'Pad rotation': pad, 'Old depot on route sheets': depot, 'Yard map': yard } = items;
    const { 'Shift epic': epic, Gone: gone } = items;
    await setTo(depot!.id, 'type', 'Bug');
    await setTo(epic!.id, 'type', 'Epic');
    await land('main', yard!.key, 'yard', T(9));
    await land('release/staging', pad!.key, 'pad', T(10));
    await land('release/staging', depot!.key, 'depot', T(10, 5));
    await land('release/staging', epic!.key, 'epic', T(10, 6));
    await land('release/staging', gone!.key, 'gone', T(10, 7));
    await setDeleted(gone!.id, f.anna.userId);
    const list = await releases();
    expect(list.cutFrom).toEqual({
      id: expect.any(String),
      name: 'staging',
      branch: 'release/staging',
    });
    expect(list.shipsTo).toMatchObject({ name: 'production', branch: 'production' });
    expect(list).toMatchObject({
      mode: 'environments',
      next: { name: '1.0', counts: { todo: 2, inProgress: 0, done: 0 } },
      takes: true,
    });
    // The next release's fact set, by number: no epic, nothing deleted.
    expect((await release('next')).issues).toEqual([
      expect.objectContaining({ key: pad!.key, section: 'new', reachedAt: T(10) }),
      {
        key: depot!.key,
        title: 'Old depot on route sheets',
        type: { name: 'Bug', icon: 'bug' },
        status: { name: 'To do', color: 'st-todo', category: 'todo' },
        section: 'fixes',
        reachedAt: T(10, 5),
        where: 'staging',
        how: { added: 'cut', by: null, at: null, from: null, epic: null, joinedAt: T(10, 5) },
        group: 'not_started',
        unfinished: false,
      },
    ]);
    expect(list.earlier).toEqual([
      {
        environment: expect.objectContaining({ name: 'dev', branch: 'main' }),
        issues: [expect.objectContaining({ key: yard!.key, reachedAt: T(9), release: null })],
      },
    ]);
  });

  it('cuts what waits from staging’s head, grows while open, drafts, and keeps a description', async () => {
    const { 'Pad rotation': pad, 'Old depot on route sheets': depot, 'Gate codes': gates } = items;
    const before = (await auditRows()).length;
    const answer = await cut(200);
    const cutOne = codeReleaseSchema.parse(answer.body);
    expect(cutOne).toMatchObject({
      name: '1.0',
      version: 1,
      state: 'open',
      next: false,
      cutFrom: { name: 'staging', branch: 'release/staging' },
      shipsTo: { name: 'production' },
      cutBy: { id: f.piotr.userId, name: 'Piotr', image: null },
      shippedAt: null,
      from: null,
      to: sha('gone'),
      toBranch: 'release/staging',
      compareUrl: null,
      description: '',
      warnings: [],
    });
    expect(cutOne.issues.map((i) => [i.key, i.where])).toEqual([
      [pad!.key, 'staging'],
      [depot!.key, 'staging'],
    ]);
    const audited = (await auditRows()).slice(before);
    expect(audited.map((e) => [e.action, e.outcome, e.target_type, e.details])).toEqual([
      [
        'code_release_cut',
        'success',
        'project',
        { releaseId: expect.any(String), unfinished: 'move' },
      ],
    ]);
    expect((await cut(409)).body.code).toBe('release_open');
    // Open, it takes what reaches staging, and its `to` follows staging's head.
    await land('release/staging', gates!.key, 'gates', T(11));
    const grown = await release('1.0');
    expect(keys(grown.issues)).toEqual([pad!.key, depot!.key, gates!.key]);
    expect(grown.to).toBe(sha('gates'));
    const list = await releases();
    expect(list.open).toMatchObject({ name: '1.0', counts: { todo: 3, inProgress: 0, done: 0 } });
    expect(list.next.name).toBe('1.1');
    expect(list.takes).toBe(false);
    expect((await release('1.0')).issues.map((i) => i.how.added)).toEqual(['cut', 'cut', 'after']);
    expect(
      codeIssueEnvironmentsSchema.parse(
        (await as(f.anna).get(`/issues/${pad!.key}/environments`).expect(200)).body,
      ).release,
    ).toEqual({ name: '1.0', state: 'open', next: false, target: null, byFact: false });
    expect(
      codeReleaseDraftSchema.parse(
        (await as(f.anna).get('/projects/DSP/releases/1.0/draft').expect(200)).body,
      ).description,
    ).toBe(
      `### New\n- Pad rotation (${pad!.key})\n- Gate codes (${gates!.key})\n\n### Fixes\n- Old depot on route sheets (${depot!.key})`,
    );
    const saved = codeReleaseSchema.parse(
      (
        await as(f.piotr)
          .patch('/projects/DSP/releases/1.0', {
            version: 1,
            description: 'Signature pads that stay centred.\n\n### New\n- Pad rotation',
          })
          .expect(200)
      ).body,
    );
    expect(saved.version).toBe(2);
    expect(
      (
        await as(f.piotr)
          .patch('/projects/DSP/releases/1.0', { version: 1, description: 'Stale' })
          .expect(409)
      ).body,
    ).toMatchObject({ code: 'version_conflict', version: 2 });
    expect((await releases()).releases).toEqual([
      {
        name: '1.0',
        firstLine: 'Signature pads that stay centred.',
        state: 'open',
        cutAt: cutOne.cutAt,
        shippedAt: null,
      },
    ]);
    await as(f.anna).get('/projects/DSP/releases/9.9').expect(404);
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    try {
      expect((await callTool(mcp, 'get_issue', { key: pad!.key })).text).toContain(
        'On staging since 2026-12-02 10:00 UTC (release 1.0, open)',
      );
    } finally {
      await mcp.close();
    }
  });

  it('warns before it ships, ships on a push to production carrying its last commit, and never offers its issues again', async () => {
    const { 'Pad rotation': pad, 'Old depot on route sheets': depot, 'Gate codes': gates } = items;
    await setTo(pad!.id, 'status', 'Done');
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, {
        number: 160,
        title: `${pad!.key} Follow-up`,
        head: 'feature/pad-follow-up',
        reviewers: ['maja-w'],
      }),
    ).expect(200);
    expect((await release('1.0')).warnings).toEqual([
      {
        kind: 'done_pull_request_open',
        issues: [
          {
            key: pad!.key,
            title: 'Pad rotation',
            status: { name: 'Done', color: 'st-done', category: 'done' },
            pullRequest: { number: 160, waitingFor: [{ login: 'maja-w', name: 'maja-w' }] },
          },
        ],
      },
    ]);
    await sendWebhook(
      f.app,
      'push',
      pushEvent(
        DISPATCH_WEB,
        'production',
        [{ sha: sha('gates'), message: `${gates!.key} gates` }],
        { pushedAt: T(15) },
      ),
    ).expect(200);
    const shipped = await release('1.0');
    expect(shipped).toMatchObject({ state: 'shipped', shippedAt: T(15) });
    expect(shipped.warnings.map((w) => [w.kind, keys(w.issues)])).toEqual([
      ['done_pull_request_open', [pad!.key]],
      ['shipped_not_done', [gates!.key]],
    ]);
    // Old depot is on staging, not on production, and in a shipped release: not Next, nothing to cut.
    expect(await next()).toEqual([]);
    expect(keys((await release('1.0')).issues)).toContain(depot!.key);
    expect((await cut(409)).body.code).toBe('nothing_to_cut');
  });

  it('names the next cut from the newest with its range, and ships by a promotion pull request or when all of it is on production', async () => {
    const one = await issue('Depot hours');
    await land('release/staging', one.key, 'hours', T(16));
    const { version } = await release('next');
    expect(
      (await as(f.piotr).patch('/projects/DSP/releases/1.1', { version, name: '1.0' }).expect(409))
        .body.code,
    ).toBe('release_name_taken');
    const second = codeReleaseSchema.parse((await cut(200)).body);
    expect(second).toMatchObject({
      name: '1.1',
      from: { release: '1.0', sha: sha('gates') },
      to: sha('hours'),
      compareUrl: `https://github.com/dispatch-team/dispatch-web/compare/${sha('gates')}...${sha('hours')}`,
    });
    expect(keys(second.issues)).toEqual([one.key]);
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          number: 170,
          title: 'Release',
          head: 'release/staging',
          base: 'production',
          headSha: sha('hours'),
          merged: { at: T(17), by: 'maja-w', sha: sha('release-170') },
        },
        'closed',
      ),
    ).expect(200);
    expect(await release('1.1')).toMatchObject({ state: 'shipped', shippedAt: T(17) });
    // A cherry-pick: no `to` on production, but every issue of the release is there.
    const two = await issue('Dock door sensors');
    await land('release/staging', two.key, 'sensors', T(18));
    expect(codeReleaseSchema.parse((await cut(200, f.anna)).body).name).toBe('1.2');
    await land('production', two.key, 'sensors-picked', T(19));
    expect(await release('1.2')).toMatchObject({ state: 'shipped', shippedAt: T(19) });
    expect((await releases()).releases.map((r) => [r.name, r.state])).toEqual([
      ['1.2', 'shipped'],
      ['1.1', 'shipped'],
      ['1.0', 'shipped'],
    ]);
    // An environment a release points at stays.
    const code = codeProjectSchema.parse(
      (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
    );
    const staging = code.environments.find((e) => e.name === 'staging')!;
    expect(
      (
        await as(f.anna)
          .delete(`/projects/DSP/environments/${staging.id}?version=${code.version}`)
          .expect(409)
      ).body.code,
    ).toBe('environment_in_use');
  });

  it('keeps out of Next what is on production, and ships by a promotion pull request whose head is its last commit', async () => {
    const there = await issue('Fuel cards');
    await land('production', there.key, 'cards-prod', T(20));
    await land('release/staging', there.key, 'cards-staging', T(20, 5));
    expect(await next()).toEqual([]);
    expect((await cut(409)).body.code).toBe('nothing_to_cut');
    // Staging on any release/* branch: one issue on release/b, the head on release/a.
    const code = codeProjectSchema.parse(
      (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
    );
    const staging = code.environments.find((e) => e.name === 'staging')!;
    await as(f.anna)
      .patch(`/projects/DSP/environments/${staging.id}`, {
        version: code.version,
        branch: 'release/*',
      })
      .expect(200);
    const pumps = await issue('Fuel pumps');
    const prices = await issue('Fuel prices');
    await land('release/b', pumps.key, 'pumps', T(21));
    await land('release/a', prices.key, 'prices', T(21, 5));
    const cutThree = codeReleaseSchema.parse((await cut(200)).body);
    expect(cutThree).toMatchObject({ name: '1.3', to: sha('prices'), toBranch: 'release/a' });
    expect(keys(cutThree.issues).sort()).toEqual([pumps.key, prices.key].sort());
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          number: 180,
          title: 'Release',
          head: 'release/a',
          base: 'production',
          headSha: sha('prices'),
          merged: { at: T(22), by: 'maja-w', sha: sha('release-180') },
        },
        'closed',
      ),
    ).expect(200);
    // Not every issue is on production: its last commit shipped it.
    expect(
      codeIssueEnvironmentsSchema
        .parse((await as(f.anna).get(`/issues/${pumps.key}/environments`).expect(200)).body)
        .environments.find((e) => e.name === 'production')?.reached,
    ).toBeNull();
    expect(await release('1.3')).toMatchObject({ state: 'shipped', shippedAt: T(22) });
  });

  it('ships by a promotion pull request whose head came after its last commit on that branch', async () => {
    const tax = await issue('Fuel tax');
    const tank = await issue('Fuel tank');
    await land('release/c', tax.key, 'tax', T(23));
    await land('release/d', tank.key, 'tank', T(23, 5));
    expect(codeReleaseSchema.parse((await cut(200)).body)).toMatchObject({
      name: '1.4',
      to: sha('tank'),
      toBranch: 'release/d',
    });
    // A push heard late, older than staging's head: neither the head nor `to` moves.
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, 'release/d', [{ sha: sha('tank-fix'), message: 'Tank fix' }], {
        pushedAt: T(22, 30),
      }),
    ).expect(200);
    expect((await release('1.4')).to).toBe(sha('tank'));
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          number: 181,
          title: 'Release',
          head: 'release/d',
          base: 'production',
          headSha: sha('tank-fix'),
          merged: { at: T(23, 30), by: 'maja-w', sha: sha('release-181') },
        },
        'closed',
      ),
    ).expect(200);
    expect(await release('1.4')).toMatchObject({
      state: 'shipped',
      shippedAt: T(23, 30),
      to: sha('tank-fix'),
    });
  });

  it('keeps a release’s description of an archived project', async () => {
    const version = (await as(f.anna).get('/projects/DSP/settings').expect(200)).body.project
      .configVersion as number;
    await as(f.anna).post('/projects/DSP/archive', { version }).expect(200);
    expect(
      (
        await as(f.piotr)
          .patch('/projects/DSP/releases/1.3', { version: 1, description: 'Fuel cards' })
          .expect(409)
      ).body.code,
    ).toBe('project_archived');
    expect((await release('1.3')).description).toBe('');
  });
});

// Releases without environments (design, "Releases without environments"): Depot floor (DPF) has no GitHub and no environment; a release is cut from the Done issues in no release, shipped at once, and stays as it was once environments come.
describe('releases by Done, without environments', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const releases = async () =>
    codeReleasesSchema.parse((await as(f.anna).get('/projects/DPF/releases').expect(200)).body);
  const release = async (name: string): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (await as(f.anna).get(`/projects/DPF/releases/${name}`).expect(200)).body,
    );
  const cut = async (status: number, who: Person = f.piotr) => {
    const answer = await as(who).post(
      `/projects/DPF/releases/${(await releases()).next.name}/ship`,
      { unfinished: 'move' },
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(status);
    return answer;
  };
  const keys = (list: readonly { key: string }[]) => list.map((i) => i.key);
  const next = async () => keys((await release('next')).issues);
  // Done as a transition leaves it: a Done status and the time it reached Done (null: now); `open` back to To do.
  const done = (id: string, at: string | null) =>
    rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'Done'), resolved_at = ${at === null ? sql`now()` : sql`${at}::timestamptz`} where id = ${id}::uuid`,
    );
  const open = (id: string) =>
    rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'To do'), resolved_at = null where id = ${id}::uuid`,
    );
  const items: Record<string, { id: string; key: string }> = {};

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'organisation',
      })
      .expect(201);
    for (const title of [
      'Label printer queue',
      'Forklift log',
      'Shift board',
      'Dock doors',
      'Yard map',
      'Gate passes',
    ])
      items[title] = await seedIssue('DPF', title, f.anna.userId);
  });
  afterAll(() => f?.app.close());

  it('lists the Done issues in no release, cuts them shipped at once, with one environment too, and keeps that release as it was when environments come', async () => {
    const { 'Label printer queue': printer, 'Forklift log': forklift } = items;
    const { 'Shift board': shift, 'Dock doors': dock } = items;
    const { 'Yard map': yard, 'Gate passes': gate } = items;
    expect(await next()).toEqual([]);
    expect((await cut(409)).body.code).toBe('nothing_to_cut');

    // Done, by number; an epic never.
    await done(printer!.id, T(8));
    await done(forklift!.id, T(9));
    await done(dock!.id, T(9, 30));
    await rows(
      sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.name = 'Epic') where id = ${dock!.id}::uuid`,
    );
    expect((await release('next')).issues).toEqual([
      expect.objectContaining({ key: printer!.key, reachedAt: null }),
      {
        key: forklift!.key,
        title: 'Forklift log',
        type: { name: 'Task', icon: 'task' },
        status: { name: 'Done', color: 'st-done', category: 'done' },
        section: 'new',
        reachedAt: null,
        where: null,
        how: { added: 'cut', by: null, at: null, from: null, epic: null, joinedAt: T(9) },
        group: 'done',
        unfinished: false,
      },
    ]);

    // The cut: shipped at once, no environments, no commits, audited by id.
    const before = (await auditRows()).length;
    const one = codeReleaseSchema.parse((await cut(200)).body);
    expect(one).toMatchObject({
      name: '1.0',
      version: 1,
      state: 'shipped',
      cutFrom: null,
      shipsTo: null,
      cutBy: { id: f.piotr.userId, name: 'Piotr', image: null },
      shippedAt: one.cutAt,
      from: null,
      to: null,
      toBranch: null,
      compareUrl: null,
      description: '',
      warnings: [],
    });
    expect(one.issues.map((i) => [i.key, i.where])).toEqual([
      [printer!.key, null],
      [forklift!.key, null],
    ]);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.details])).toEqual([
      ['code_release_cut', 'success', { releaseId: expect.any(String), unfinished: 'move' }],
    ]);
    expect(
      codeReleaseDraftSchema.parse(
        (await as(f.anna).get('/projects/DPF/releases/1.0/draft').expect(200)).body,
      ).description,
    ).toBe(`### New\n- Label printer queue (${printer!.key})\n- Forklift log (${forklift!.key})`);
    expect(
      codeIssueEnvironmentsSchema.parse(
        (await as(f.anna).get(`/issues/${printer!.key}/environments`).expect(200)).body,
      ),
    ).toEqual({
      environments: [],
      release: { name: '1.0', state: 'shipped', next: false, target: null, byFact: false },
      planned: [{ name: '1.1', target: null, next: true }],
      suggestion: null,
      openPullRequests: [],
    });
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    try {
      expect((await callTool(mcp, 'get_issue', { key: printer!.key })).text).toContain(
        'Release 1.0, shipped.',
      );
    } finally {
      await mcp.close();
    }
    const list = await releases();
    expect(await next()).toEqual([]);
    expect(list.releases).toEqual([
      { name: '1.0', firstLine: null, state: 'shipped', cutAt: one.cutAt, shippedAt: one.cutAt },
    ]);
    expect((await cut(409)).body.code).toBe('nothing_to_cut');

    // Done after the cut waits for the next; reopened, it leaves; Done again, it is back.
    await done(shift!.id, null);
    expect(await next()).toEqual([shift!.key]);
    await open(shift!.id);
    expect(await next()).toEqual([]);
    await done(shift!.id, null);
    expect(await next()).toEqual([shift!.key]);

    // Done before the newest cut and in no release (an undone reopen, a restored issue, a transition that committed after the cut read the Done issues): still offered, so no Done issue is left out of every release.
    await done(yard!.id, '2026-11-30T12:00:00.000Z');
    expect(await next()).toEqual([shift!.key, yard!.key]);

    // One environment, none to ship to: still by Done.
    const ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
    const version = async () =>
      codeProjectSchema.parse((await as(f.anna).get('/projects/DPF/code').expect(200)).body)
        .version;
    await as(f.anna)
      .put('/projects/DPF/code/repositories', {
        version: await version(),
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    const addEnvironment = async (name: string, branch: string) =>
      as(f.anna)
        .post('/projects/DPF/environments', {
          version: await version(),
          name,
          repositoryId: ids.get(DISPATCH_WEB.id),
          branch,
        })
        .expect(201);
    await addEnvironment('staging', 'release/staging');
    const byDone = await releases();
    expect([byDone.cutFrom, byDone.shipsTo]).toEqual([null, null]);
    expect(await next()).toEqual([shift!.key, yard!.key]);

    // Two ships of 1.1 at once: the project's row serialises them, so the Done issues go into one release and the other finds 1.1 is no longer the next one.
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    let answers: { status: number; body: { code?: string } & Partial<CodeRelease> }[];
    try {
      await sql`select id from project where key = 'DPF' for update`.execute(trx);
      const ship = () =>
        Promise.resolve(
          as(f.piotr).post('/projects/DPF/releases/1.1/ship', { unfinished: 'move' }),
        );
      const first = ship();
      await untilWaiting(1);
      const second = ship();
      await untilWaiting(2);
      await trx.commit().execute();
      answers = await Promise.all([first, second]);
    } finally {
      await db.destroy();
    }
    const made = answers.find((a) => a.status === 200);
    expect(answers.map((a) => a.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((a) => a.status === 409)?.body.code).toBe('release_not_next');
    expect(codeReleaseSchema.parse(made!.body)).toMatchObject({
      state: 'shipped',
      cutFrom: null,
      shipsTo: null,
      to: null,
      issues: [
        expect.objectContaining({ key: shift!.key }),
        expect.objectContaining({ key: yard!.key }),
      ],
    });
    expect(await next()).toEqual([]);

    // Two environments: 1.0 stays as it was, and Next is by environments; Done that never reached one is not offered.
    await addEnvironment('production', 'production');
    expect(await release('1.0')).toEqual(one);
    const byEnvironments = await releases();
    expect(byEnvironments.cutFrom).toMatchObject({ name: 'staging' });
    expect(byEnvironments.next.name).toBe('1.2');
    expect(await next()).toEqual([]);
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, 'release/staging', [
        { sha: sha('gate'), message: `${gate!.key} gate passes` },
      ]),
    ).expect(200);
    expect(await next()).toEqual([gate!.key]);
    expect(codeReleaseSchema.parse((await cut(200)).body)).toMatchObject({
      name: '1.2',
      state: 'open',
      cutFrom: { name: 'staging' },
      shipsTo: { name: 'production' },
      from: null,
      to: sha('gate'),
      toBranch: 'release/staging',
      compareUrl: null,
    });

    // A release is either by environments (both, its last commit and branch) or by Done (none of them, no range): nothing in between is stored.
    await expect(
      rows(
        sql`update code_release set to_sha = null where name = '1.2' and project_id = (select id from project where key = 'DPF')`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_by_environments_or_done' });
    await expect(
      rows(
        sql`update code_release set from_sha = ${sha('gate')} where name = '1.0' and project_id = (select id from project where key = 'DPF')`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_by_environments_or_done' });
  });
});

// Release planning (release planning design): Depot floor (DPF) ships by Done, Dispatch (DSP) by environments on dispatch-web. The plan wins: code never moves a planned issue; it suggests with its evidence, and a person answers.
describe('release planning', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const releases = async (key: string) =>
    codeReleasesSchema.parse((await as(f.anna).get(`/projects/${key}/releases`).expect(200)).body);
  const release = async (key: string, name: string): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (await as(f.anna).get(`/projects/${key}/releases/${name}`).expect(200)).body,
    );
  const keys = (list: readonly { key: string }[]) => list.map((i) => i.key);
  const put = async (key: string, body: object, status = 200, who: Person = f.piotr) => {
    const answer = await as(who).put(`/projects/${key}/release-issues`, body);
    expect(answer.status, JSON.stringify(answer.body)).toBe(status);
    return answer.body as {
      moved: string[];
      stayed: { key: string; release: string }[];
      move: string;
      code?: string;
      fields?: object;
    };
  };
  const ship = async (key: string, name: string, unfinished: 'move' | 'out', status = 200) => {
    const answer = await as(f.piotr).post(`/projects/${key}/releases/${name}/ship`, { unfinished });
    expect(answer.status, JSON.stringify(answer.body)).toBe(status);
    return answer.body as CodeRelease & { code?: string };
  };
  const undo = (project: string, key: string, move: string) =>
    as(f.piotr).post(`/projects/${project}/undo`, { key, move });
  const done = (id: string) =>
    rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'Done'), resolved_at = now() where id = ${id}::uuid`,
    );
  const where = async (key: string) =>
    codeIssueEnvironmentsSchema.parse(
      (await as(f.anna).get(`/issues/${key}/environments`).expect(200)).body,
    );
  const land = (branch: string, message: string, seed: string, at: string) =>
    sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message }], { pushedAt: at }),
    ).expect(200);
  const releaseRows = async (issueId: string) =>
    (await eventRows(issueId))
      .filter((e) => e.field_key === 'release')
      .map((e) => [e.old_display, e.new_display, e.meta]);

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name] of [
      ['DPF', 'Depot floor'],
      ['DSP', 'Dispatch'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'organisation' })
        .expect(201);
    // Piotr plans in both as a Member of the organisation's projects.
  });
  afterAll(() => f?.app.close());

  it('plans a later release, renames it and sets its target; next and none are no names', async () => {
    const before = (await auditRows()).length;
    const planned = codeReleaseSchema.parse(
      (await as(f.piotr).post('/projects/DPF/releases', {}).expect(201)).body,
    );
    expect(planned).toMatchObject({
      name: '1.1',
      state: 'planned',
      next: false,
      target: null,
      plannedBy: { id: f.piotr.userId, name: 'Piotr' },
      cutAt: null,
      issues: [],
      counts: { todo: 0, inProgress: 0, done: 0 },
    });
    expect(
      (await as(f.piotr).post('/projects/DPF/releases', { name: 'next' }).expect(422)).body.fields,
    ).toEqual({ name: 'reserved' });
    expect(
      (await as(f.piotr).post('/projects/DPF/releases', { name: '1.1' }).expect(409)).body.code,
    ).toBe('release_name_taken');
    const renamed = codeReleaseSchema.parse(
      (
        await as(f.piotr)
          .patch('/projects/DPF/releases/1.1', {
            version: planned.version,
            name: '1.5',
            target: '2026-12-18',
          })
          .expect(200)
      ).body,
    );
    expect(renamed).toMatchObject({ name: '1.5', target: '2026-12-18', version: 2 });
    expect(renamed.targetSetAt).not.toBeNull();
    await as(f.anna).get('/projects/DPF/releases/1.1').expect(404);
    const list = await releases('DPF');
    expect(list.next).toMatchObject({ name: '1.0', target: null });
    expect(list.later).toEqual([expect.objectContaining({ name: '1.5', target: '2026-12-18' })]);
    // The next release is wilco's: planned by nobody.
    expect((await release('DPF', 'next')).plannedBy).toBeNull();
    expect(
      (await auditRows())
        .slice(before)
        .map((e) => [e.action, Object.keys(e.details as object).sort()]),
    ).toEqual([
      ['code_release_planned', ['releaseId']],
      ['code_release_changed', ['fields', 'releaseId']],
    ]);
  });

  it('puts issues in a release, takes one out for good, plans it again, and undoes each', async () => {
    const a = await seedIssue('DPF', 'Label printer queue', f.anna.userId);
    const b = await seedIssue('DPF', 'Forklift log', f.anna.userId);
    expect((await put('DPF', { release: '1.5', keys: [a.key] })).moved).toEqual([a.key]);
    expect(await put('DPF', { release: '1.5', keys: [a.key] })).toMatchObject({ moved: [] });
    // A planned issue Done and reopened stays planned: the plan is not a fact that leaves.
    await done(a.id);
    await rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'To do'), resolved_at = null where id = ${a.id}::uuid`,
    );
    expect((await where(a.key)).release).toEqual({
      name: '1.5',
      state: 'planned',
      next: false,
      target: '2026-12-18',
      byFact: false,
    });
    expect((await where(a.key)).planned).toEqual([
      { name: '1.0', target: null, next: true },
      { name: '1.5', target: '2026-12-18', next: false },
    ]);
    expect(
      (await release('DPF', '1.5')).issues.map((i) => [
        i.key,
        i.how.added,
        i.how.by?.name,
        i.group,
      ]),
    ).toEqual([[a.key, 'planned', 'Piotr', 'not_started']]);

    // Done, B joins the next release by fact; taken out, it stays out though Done.
    await done(b.id);
    expect(keys((await release('DPF', 'next')).issues)).toEqual([b.key]);
    const out = await put('DPF', { release: null, keys: [b.key] });
    expect(out.moved).toEqual([b.key]);
    expect(keys((await release('DPF', 'next')).issues)).toEqual([]);
    // Undo: back in the fact set.
    // The Undo answers the card, its last change the release one.
    expect(
      undoneSchema.parse((await undo('DPF', b.key, out.move).expect(200)).body).lastChange,
    ).toMatchObject({ kind: 'field_changed', field: 'release', newDisplay: '1.0' });
    // Read back through the history route.
    expect(
      historyPageSchema
        .parse((await as(f.anna).get(`/issues/${b.key}/history`).expect(200)).body)
        .items.flatMap((e) => e.changes)
        .filter((c) => c.field === 'release')
        .map((c) => [c.oldDisplay, c.newDisplay]),
    ).toEqual([
      [null, '1.0'],
      ['1.0', null],
    ]);
    expect(keys((await release('DPF', 'next')).issues)).toEqual([b.key]);
    await put('DPF', { release: null, keys: [b.key] });
    expect(keys((await release('DPF', 'next')).issues)).toEqual([]);
    // Planned again, the exclusion is gone.
    const back = await put('DPF', { release: 'next', keys: [b.key] });
    expect((await release('DPF', 'next')).issues.map((i) => [i.key, i.how.added])).toEqual([
      [b.key, 'planned'],
    ]);
    expect(await releaseRows(b.id)).toEqual([
      [
        '1.0',
        null,
        expect.objectContaining({
          before: expect.objectContaining({ release: null, excluded: false }),
        }),
      ],
      [null, '1.0', expect.objectContaining({ undoes: out.move })],
      ['1.0', null, expect.objectContaining({ before: expect.anything() })],
      [
        null,
        '1.0',
        expect.objectContaining({ before: expect.objectContaining({ excluded: true }) }),
      ],
    ]);
    // Moved meanwhile: a later change refuses the earlier Undo.
    const moving = await put('DPF', { release: '1.5', keys: [b.key] });
    await put('DPF', { release: 'next', keys: [b.key] });
    expect((await undo('DPF', b.key, moving.move).expect(409)).body.code).toBe('moved_meanwhile');
    void back;
    // One request for two issues: each is undone on its own, back where it was planned.
    const c = await seedIssue('DPF', 'Shift board', f.anna.userId);
    const both = await put('DPF', { release: 'next', keys: [a.key, c.key] });
    expect(both.moved).toEqual([a.key, c.key]);
    await undo('DPF', a.key, both.move).expect(200);
    expect((await where(a.key)).release?.name).toBe('1.5');
    expect((await where(c.key)).release?.name).toBe('1.0');
    await undo('DPF', c.key, both.move).expect(200);
    expect((await where(c.key)).release).toBeNull();
    // An epic is never planned; a key of another project is unknown.
    const epic = await seedIssue('DPF', 'Dock epic', f.anna.userId);
    await rows(
      sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.name = 'Epic') where id = ${epic.id}::uuid`,
    );
    expect((await put('DPF', { release: 'next', keys: [epic.key] }, 422)).fields).toEqual({
      keys: 'epic',
    });
    expect(
      ((await put('DPF', { release: 'next', keys: ['DSP-1'] }, 422)) as { fields?: object }).fields,
    ).toEqual({ keys: 'unknown' });
  });

  it("adds an epic's open issues in no release and names those planned elsewhere", async () => {
    const epic = await seedIssue('DPF', 'Offline stops', f.anna.userId);
    await rows(
      sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.name = 'Epic') where id = ${epic.id}::uuid`,
    );
    const free = await seedIssue('DPF', 'Stops cache', f.anna.userId);
    const elsewhere = await seedIssue('DPF', 'Stops sync', f.anna.userId);
    const closed = await seedIssue('DPF', 'Stops icon', f.anna.userId);
    for (const child of [free, elsewhere, closed])
      await rows(sql`update issue set parent_id = ${epic.id}::uuid where id = ${child.id}::uuid`);
    await done(closed.id);
    await put('DPF', { release: '1.5', keys: [elsewhere.key] });
    const added = await put('DPF', { release: 'next', epic: epic.key });
    expect(added).toMatchObject({
      moved: [free.key],
      stayed: [{ key: elsewhere.key, release: '1.5' }],
    });
    expect((await release('DPF', 'next')).issues.find((i) => i.key === free.key)?.how.epic).toEqual(
      { key: epic.key, title: 'Offline stops' },
    );
    expect((await releaseRows(free.id)).at(-1)?.[2]).toMatchObject({ epic: epic.key });
  });

  it('ships by Done with the unfinished moved on, then with them taken out to join again by fact', async () => {
    const extra = await seedIssue('DPF', 'Gate passes', f.anna.userId);
    // A planned issue deleted before the Ship goes with the unfinished work, never into the shipped release.
    const deleted = await seedIssue('DPF', 'Old forklift list', f.anna.userId);
    await put('DPF', { release: 'next', keys: [deleted.key] });
    await done(deleted.id);
    await setDeleted(deleted.id, f.anna.userId);
    await done(extra.id);
    const before = await release('DPF', 'next');
    const unfinished = before.issues.filter((i) => i.unfinished).map((i) => i.key);
    expect(unfinished.length).toBeGreaterThan(0);
    expect((await ship('DPF', '1.5', 'move', 409)).code).toBe('release_not_next');
    expect((await ship('DPF', 'next', 'move', 404)).code).toBe('release_not_found');
    const shipped = await ship('DPF', '1.0', 'move');
    expect(shipped).toMatchObject({ name: '1.0', state: 'shipped' });
    expect(shipped.issues.every((i) => i.status.category === 'done')).toBe(true);
    expect(
      await rows(
        sql`select r.name, ri.added from code_release_issue ri join code_release r on r.id = ri.release_id where ri.issue_id = ${deleted.id}::uuid`,
      ),
    ).toEqual([{ name: '1.5', added: 'carried' }]);
    expect(keys(shipped.issues)).toContain(extra.key);
    const list = await releases('DPF');
    expect(list.next.name).toBe('1.5');
    const carried = (await release('DPF', '1.5')).issues.filter((i) => i.how.added === 'carried');
    expect(keys(carried).sort()).toEqual([...unfinished].sort());
    expect(carried[0]?.how.from).toBe('1.0');
    // The ship's move is history, and not undone.
    const carriedId = (
      await one(
        sql<{
          id: string;
        }>`select id from issue where project_id = (select id from project where key = 'DPF') and number = ${Number(unfinished[0]!.split('-')[1])}`,
      )
    ).id;
    expect((await releaseRows(carriedId)).at(-1)).toEqual([
      '1.0',
      '1.5',
      expect.objectContaining({ shipped: '1.0' }),
    ]);

    // Ship 1.5 with its unfinished taken out: a new 1.6 is next, and they join it again when Done.
    const open15 = (await release('DPF', '1.5')).issues.filter((i) => i.unfinished);
    expect(open15.length).toBeGreaterThan(0);
    const toFinish = (await release('DPF', '1.5')).issues.find((i) => !i.unfinished);
    if (toFinish === undefined) {
      const any = open15[0]!;
      const id = (
        await one(
          sql<{
            id: string;
          }>`select id from issue where project_id = (select id from project where key = 'DPF') and number = ${Number(any.key.split('-')[1])}`,
        )
      ).id;
      await done(id);
    }
    const left = (await release('DPF', '1.5')).issues.filter((i) => i.unfinished).map((i) => i.key);
    await ship('DPF', '1.5', 'out');
    expect((await releases('DPF')).next.name).toBe('1.6');
    for (const key of left) expect((await where(key)).release).toBeNull();
    const rejoin = left[0]!;
    await done(
      (
        await one(
          sql<{
            id: string;
          }>`select id from issue where project_id = (select id from project where key = 'DPF') and number = ${Number(rejoin.split('-')[1])}`,
        )
      ).id,
    );
    expect(keys((await release('DPF', 'next')).issues)).toContain(rejoin);
    expect((await auditRows('code_release_cut')).at(-1)?.details).toMatchObject({
      unfinished: 'out',
    });
  });

  it('plans an issue that joins the next release by fact, and its Undo puts it back in the fact set', async () => {
    const pallets = await seedIssue('DPF', 'Pallet labels', f.anna.userId);
    // Open, it is in no release.
    expect((await where(pallets.key)).release).toBeNull();
    await done(pallets.id);
    const how = async () =>
      (await release('DPF', 'next')).issues.find((i) => i.key === pallets.key)?.how.added;
    expect(await how()).toBe('cut');
    // The issue names the release that lists it, by fact (flow scan 2026-12-18: its page said None).
    const next = (await releases('DPF')).next;
    const byFact = {
      name: next.name,
      state: 'planned',
      next: true,
      target: next.target,
      byFact: true,
    };
    expect((await where(pallets.key)).release).toEqual(byFact);
    const planned = await put('DPF', { release: 'next', keys: [pallets.key] });
    expect(planned.moved).toEqual([pallets.key]);
    expect(await how()).toBe('planned');
    expect((await where(pallets.key)).release).toEqual({ ...byFact, byFact: false });
    await undo('DPF', pallets.key, planned.move).expect(200);
    expect((await where(pallets.key)).release).toEqual(byFact);
    expect(await how()).toBe('cut');
    // Taken out for good, it is in no release though Done.
    await put('DPF', { release: null, keys: [pallets.key] });
    expect((await where(pallets.key)).release).toBeNull();
  });

  describe('by environments', () => {
    let ids: Map<number, string>;
    const items: Record<string, { id: string; key: string }> = {};

    beforeAll(async () => {
      ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
      const version = async () =>
        codeProjectSchema.parse((await as(f.anna).get('/projects/DSP/code').expect(200)).body)
          .version;
      await as(f.anna)
        .put('/projects/DSP/code/repositories', {
          version: await version(),
          repositoryIds: [ids.get(DISPATCH_WEB.id)],
        })
        .expect(200);
      for (const [name, branch] of [
        ['dev', 'main'],
        ['staging', 'release/staging'],
        ['production', 'production'],
      ])
        await as(f.anna)
          .post('/projects/DSP/environments', {
            version: await version(),
            name,
            repositoryId: ids.get(DISPATCH_WEB.id),
            branch,
          })
          .expect(201);
      for (const title of ['Driver breaks', 'Route sheet header', 'Stop photos', 'Fuel log'])
        items[title] = await seedIssue('DSP', title, f.anna.userId);
      await as(f.piotr).post('/projects/DSP/releases', { name: '1.1' }).expect(201);
    });

    it('suggests a move from the code, strong for a branch and weak for a message only, and the plan stands', async () => {
      const { 'Driver breaks': breaks, 'Route sheet header': header } = items;
      await put('DSP', { release: '1.1', keys: [breaks!.key, header!.key] });
      // A branch naming DSP's issue, then its commit on staging.
      await sendWebhook(
        f.app,
        'push',
        pushEvent(
          DISPATCH_WEB,
          `feature/${breaks!.key.toLowerCase()}-driver-breaks`,
          [{ sha: sha('breaks'), message: 'Driver breaks' }],
          { pushedAt: T(9) },
        ),
      ).expect(200);
      await land('release/staging', 'Driver breaks', 'breaks', T(10));
      await land('release/staging', `Header tweak, see ${header!.key}`, 'header', T(10, 5));
      // The plan stands: both stay in 1.1.
      expect(keys((await release('DSP', '1.1')).issues)).toEqual([breaks!.key, header!.key]);
      const next = await release('DSP', '1.0');
      expect(
        next.suggestions.map((s) => [s.issue.key, s.from, s.to, s.toState, s.strength]),
      ).toEqual([
        [breaks!.key, '1.1', '1.0', 'planned', 'strong'],
        [header!.key, '1.1', '1.0', 'planned', 'weak'],
      ]);
      expect(next.suggestions[0]?.evidence).toMatchObject({
        branch: { name: `feature/${breaks!.key.toLowerCase()}-driver-breaks` },
        commit: { sha: sha('breaks'), environment: 'staging' },
      });
      expect(next.suggestions[1]?.evidence).toMatchObject({ branch: null, pullRequest: null });
      // Both directions: 1.1's page shows them too.
      expect((await release('DSP', '1.1')).suggestions).toHaveLength(2);
      expect((await where(breaks!.key)).suggestion?.strength).toBe('strong');
      // Planned by hand into the release its suggestion points to, the suggestion ends; planned back, the code asks again.
      await put('DSP', { release: '1.0', keys: [breaks!.key] });
      expect(
        await rows(
          sql`select id from code_release_suggestion where issue_id = ${breaks!.id}::uuid`,
        ),
      ).toEqual([]);
      await put('DSP', { release: '1.1', keys: [breaks!.key] });
      expect((await where(breaks!.key)).suggestion).toMatchObject({ to: '1.0', answer: null });
    });

    it('cuts the next release with its unfinished moved, refuses another while open, and moves by an answer into the open release', async () => {
      const { 'Driver breaks': breaks, 'Stop photos': photos, 'Fuel log': fuel } = items;
      await put('DSP', { release: 'next', keys: [photos!.key] }); // not on staging: unfinished
      await land('release/staging', `${fuel!.key} fuel log`, 'fuel', T(11)); // the fact set
      // On staging, the issue names the next release by fact, as that release lists it (flow scan 2026-12-18).
      expect((await where(fuel!.key)).release).toMatchObject({
        name: '1.0',
        state: 'planned',
        next: true,
        byFact: true,
      });
      expect((await ship('DSP', '1.1', 'move', 409)).code).toBe('release_not_next');
      const cut = await ship('DSP', '1.0', 'move');
      expect(cut).toMatchObject({ name: '1.0', state: 'open', to: sha('fuel') });
      expect(keys(cut.issues)).toEqual([fuel!.key]);
      expect((await where(fuel!.key)).release).toMatchObject({
        name: '1.0',
        state: 'open',
        byFact: false,
      });
      expect(
        (await release('DSP', '1.1')).issues.find((i) => i.key === photos!.key)?.how,
      ).toMatchObject({ added: 'carried', from: '1.0' });
      expect((await ship('DSP', '1.1', 'move', 409)).code).toBe('release_open');

      // The suggestion now points at the open 1.0; Move puts the issue there, Undo puts it back.
      const s = (await release('DSP', '1.0')).suggestions.find((x) => x.issue.key === breaks!.key)!;
      expect(s.toState).toBe('open');
      const moved = await as(f.piotr)
        .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'move' })
        .expect(200);
      expect(moved.body.suggestion.answer).toBe('move');
      expect(
        (await release('DSP', '1.0')).issues.find((i) => i.key === breaks!.key)?.how,
      ).toMatchObject({
        added: 'moved',
        from: '1.1',
        by: { name: 'Piotr' },
      });
      // Repeating the answer changes nothing; the other answer is refused.
      await as(f.piotr)
        .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'move' })
        .expect(200);
      expect(
        (
          await as(f.piotr)
            .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'keep' })
            .expect(409)
        ).body.code,
      ).toBe('suggestion_answered');
      await undo('DSP', breaks!.key, moved.body.move as string).expect(200);
      expect((await where(breaks!.key)).release?.name).toBe('1.1');
      expect((await where(breaks!.key)).suggestion).toMatchObject({ id: s.id, answer: null });
      // The trigger: an open release keeps its issues when the service is bypassed.
      await expect(
        rows(sql`delete from code_release_issue where issue_id = ${fuel!.id}::uuid`),
      ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    });

    it('keeps, undoes the keep, asks again on a new pull request, and moves after the release shipped', async () => {
      const { 'Route sheet header': header } = items;
      const s = (await release('DSP', '1.1')).suggestions.find((x) => x.issue.key === header!.key)!;
      await as(f.piotr)
        .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'keep' })
        .expect(200);
      expect((await where(header!.key)).suggestion).toMatchObject({
        answer: 'keep',
        answeredBy: { name: 'Piotr' },
      });
      // A kept one shows on its own release only.
      expect((await release('DSP', '1.0')).suggestions.map((x) => x.issue.key)).not.toContain(
        header!.key,
      );
      expect(
        (await as(f.piotr).delete(`/projects/DSP/release-suggestions/${s.id}/answer`).expect(200))
          .body.suggestion.answer,
      ).toBeNull();
      await as(f.piotr)
        .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'keep' })
        .expect(200);
      // The same commit again asks nothing; a new pull request naming it asks again, now strong.
      await land('release/staging', `Header tweak, see ${header!.key}`, 'header-2', T(12));
      expect((await where(header!.key)).suggestion?.answer).toBe('keep');
      await sendWebhook(
        f.app,
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, {
          number: 141,
          title: `${header!.key} Route sheet header`,
          head: 'feature/header',
        }),
      ).expect(200);
      expect((await where(header!.key)).suggestion).toMatchObject({
        answer: null,
        strength: 'strong',
      });
      // 1.0 ships on production; the suggestion still offers Move, into the shipped release.
      await land('production', `${header!.key} promote`, 'header-2', T(13));
      expect((await release('DSP', '1.0')).state).toBe('shipped');
      const after = (await where(header!.key)).suggestion!;
      expect(after.toState).toBe('shipped');
      await as(f.piotr)
        .post(`/projects/DSP/release-suggestions/${after.id}`, { answer: 'move' })
        .expect(200);
      expect(keys((await release('DSP', '1.0')).issues)).toContain(header!.key);
      // A cut release keeps its name and target, even bypassing the service.
      await expect(
        rows(
          sql`update code_release set name = '9.9' where name = '1.0' and project_id = (select id from project where key = 'DSP')`,
        ),
      ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    });

    it('searches a release, next with its fact set and none, and answers every release tool once', async () => {
      const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const fresh = await seedIssue('DSP', 'Depot hours', f.anna.userId);
        const listed = await callTool(mcp, 'list_releases', { project: 'DSP' });
        expect(listed.text).toContain('Next release: 1.1');
        expect(listed.text).not.toMatch(/\b\d+ issues?\b/);
        const created = await callTool(mcp, 'create_release', {
          project: 'DSP',
          target: '2026-12-24',
        });
        expect(created.text).toBe('Planned 1.2.');
        const updated = await callTool(mcp, 'update_release', {
          project: 'DSP',
          name: '1.2',
          newName: '1.3',
          target: null,
        });
        expect(updated.isError).toBe(false);
        const set = await callTool(mcp, 'set_release', { keys: [fresh.key], release: '1.3' });
        expect(set.text).toBe(`Added ${fresh.key} to 1.3.`);
        expect((await callTool(mcp, 'get_issue', { key: fresh.key })).text).toContain(
          'Planned for release 1.3.',
        );
        const got = await callTool(mcp, 'get_release', { project: 'DSP', name: '1.3' });
        expect(got.text).toContain(`${fresh.key} Depot hours`);
        const notes = await callTool(mcp, 'set_release_notes', {
          project: 'DSP',
          name: '1.3',
          markdown: 'Depot hours on every sheet.',
        });
        expect(notes.text).toBe('Saved the notes of 1.3.');
        const inNext = await callTool(mcp, 'search_issues', { project: 'DSP', release: 'next' });
        expect((inNext.structured!.issues as { key: string }[]).map((i) => i.key).sort()).toEqual(
          keys((await release('DSP', 'next')).issues).sort(),
        );
        const none = await callTool(mcp, 'search_issues', { project: 'DSP', release: 'none' });
        expect((none.structured!.issues as { key: string }[]).map((i) => i.key)).not.toContain(
          fresh.key,
        );
        // A suggestion answered by an assistant: recorded as the token's, with its client.
        await land('release/staging', `${fresh.key} depot hours`, 'hours', T(14));
        expect((await callTool(mcp, 'get_issue', { key: fresh.key })).text).toContain(
          'Planned for 1.3. A commit on staging names it, so cutting 1.1 would take that commit. This may be a stray reference.',
        );
        const answer = await callTool(mcp, 'answer_release_suggestion', {
          key: fresh.key,
          answer: 'keep',
        });
        expect(answer.text).toBe(`${fresh.key} stays in 1.3. This code will not ask again.`);
        expect(
          await rows(
            sql`select answer, answered_via, answered_client from code_release_suggestion where issue_id = ${fresh.id}::uuid`,
          ),
        ).toEqual([{ answer: 'keep', answered_via: 'token', answered_client: 'wilco-e2e' }]);
        const shipped = await callTool(mcp, 'ship_release', {
          project: 'DSP',
          name: '1.1',
          unfinished: 'move',
        });
        expect(shipped.text).toMatch(/^Cut 1\.1\./);
        const wrong = await callTool(mcp, 'ship_release', {
          project: 'DSP',
          name: 'next',
          unfinished: 'move',
        });
        expect(wrong.isError).toBe(true);
        expect((await callTool(mcp, 'get_issue_history', { key: fresh.key })).text).toContain(
          'moved this to 1.3',
        );
      } finally {
        await mcp.close();
      }
    });

    it('stops a suggestion once its issue’s own release is cut: Move is refused', async () => {
      // 1.1 is open; an issue planned for the next release 1.3 that reaches staging goes out with 1.1.
      const late = await seedIssue('DSP', 'Signature pad', f.anna.userId);
      await put('DSP', { release: 'next', keys: [late.key] });
      await land('release/staging', `${late.key} pad`, 'pad', T(15));
      const s = (await where(late.key)).suggestion!;
      expect(s).toMatchObject({ from: '1.3', to: '1.1', toState: 'open' });
      // 1.1 ships, then 1.3 is cut with the issue in it: its plan is a fact now.
      const head = (await release('DSP', '1.1')).to!;
      await sendWebhook(
        f.app,
        'push',
        pushEvent(DISPATCH_WEB, 'production', [{ sha: head, message: 'promote' }], {
          pushedAt: T(16),
        }),
      ).expect(200);
      expect((await release('DSP', '1.1')).state).toBe('shipped');
      await ship('DSP', '1.3', 'move');
      expect((await where(late.key)).suggestion).toBeNull();
      expect((await release('DSP', '1.1')).suggestions.map((x) => x.issue.key)).not.toContain(
        late.key,
      );
      expect(
        (
          await as(f.piotr)
            .post(`/projects/DSP/release-suggestions/${s.id}`, { answer: 'move' })
            .expect(409)
        ).body.code,
      ).toBe('release_not_planned');
    });

    it('asks again after a take-out is undone, and an assistant answers the suggestion Details shows', async () => {
      const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const next = (await releases('DSP')).next.name;
        // Two pending suggestions: an older one to the shipped 1.1 (written first, so it comes first unordered) and the newer one Details shows.
        const scales = await seedIssue('DSP', 'Depot scales', f.anna.userId);
        await put('DSP', { release: 'next', keys: [scales.key] });
        await rows(
          sql`insert into code_release_suggestion (issue_id, to_release_id, strength, evidence, first_seen_at)
            values (${scales.id}::uuid, (select id from code_release where name = '1.1' and project_id = (select id from project where key = 'DSP')), 'weak',
              ${JSON.stringify({ branch: null, pullRequest: null, commit: { sha: sha('old-scales'), how: 'key_in_message', environment: 'staging', matchedOn: null, message: null, at: T(16, 30) } })}::jsonb, now() - interval '1 day')`,
        );
        await land('release/staging', `${scales.key} scales`, 'scales', T(17));
        const shown = (await where(scales.key)).suggestion!;
        expect(shown).toMatchObject({ from: next, to: '1.3', answer: null });
        await callTool(mcp, 'answer_release_suggestion', { key: scales.key, answer: 'keep' });
        expect(
          await rows(
            sql`select r.name, s.answer from code_release_suggestion s join code_release r on r.id = s.to_release_id where s.issue_id = ${scales.id}::uuid order by r.name`,
          ),
        ).toEqual([
          { name: '1.1', answer: null },
          { name: '1.3', answer: 'keep' },
        ]);

        // Taken out, its suggestion goes; the Undo puts the issue back and asks again.
        const ramp = await seedIssue('DSP', 'Ramp lights', f.anna.userId);
        await put('DSP', { release: 'next', keys: [ramp.key] });
        await land('release/staging', `${ramp.key} ramp`, 'ramp', T(18));
        expect((await where(ramp.key)).suggestion).toMatchObject({ to: '1.3', answer: null });
        const out = await put('DSP', { release: null, keys: [ramp.key] });
        expect((await where(ramp.key)).suggestion).toBeNull();
        await undo('DSP', ramp.key, out.move).expect(200);
        expect((await where(ramp.key)).release?.name).toBe(next);
        expect((await where(ramp.key)).suggestion).toMatchObject({
          from: next,
          to: '1.3',
          answer: null,
        });
      } finally {
        await mcp.close();
      }
    });

    it('names the commit that matched on dev, with its message, when staging got the code by a cut from main', async () => {
      const map = await seedIssue('DSP', 'Depot map', f.anna.userId);
      const next = (await releases('DSP')).next.name;
      await put('DSP', { release: next, keys: [map.key] });
      // On dev: the commit naming the issue, then a later one that does not; `release/staging` is created at the later head.
      await sendWebhook(
        f.app,
        'push',
        pushEvent(
          DISPATCH_WEB,
          'main',
          [
            { sha: sha('map'), message: `Draw the depot map, prepares ${map.key}\n\nMore words.` },
            { sha: sha('map-later'), message: 'Tidy the stop list' },
          ],
          { pushedAt: T(19) },
        ),
      ).expect(200);
      await sendWebhook(
        f.app,
        'push',
        pushEvent(DISPATCH_WEB, 'release/staging', [], {
          created: true,
          after: sha('map-later'),
          pushedAt: T(19, 10),
        }),
      ).expect(200);
      const s = (await where(map.key)).suggestion!;
      expect(s).toMatchObject({ from: next, strength: 'weak', answer: null });
      expect(s.evidence.commit).toEqual({
        sha: sha('map'),
        how: 'key_in_message',
        environment: 'staging',
        matchedOn: 'dev',
        message: `Draw the depot map, prepares ${map.key}`,
        at: T(19),
      });
    });
  });
});

// Solved when the fix ships, delivery 1 (design 2026-12-21, "Releases: a request joins by code or by plan"): a Done customer's request joins the next release by Done only when code names it (a merged pull request, or a commit on the default branch or on an environment); a plan puts it in as any issue; the team's own Done work joins as before.
describe('a customer’s request in a release by Done', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const release = async (name: string): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (await as(f.anna).get(`/projects/DSP/releases/${name}`).expect(200)).body,
    );
  const keys = (list: readonly { key: string }[]) => list.map((i) => i.key);
  const done = (id: string) =>
    rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'Done'), resolved_at = now() where id = ${id}::uuid`,
    );
  const push = (branch: string, key: string, seed: string) =>
    sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message: `${key} ${seed}` }]),
    ).expect(200);

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', {
        key: 'DSP',
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      })
      .expect(201);
    const ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
    const { version } = codeProjectSchema.parse(
      (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
    );
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version,
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    // One environment, none to ship to: still by Done, and a commit that reached it names its issue.
    await as(f.anna)
      .post('/projects/DSP/environments', {
        version: codeProjectSchema.parse(
          (await as(f.anna).get('/projects/DSP/code').expect(200)).body,
        ).version,
        name: 'production',
        repositoryId: ids.get(DISPATCH_WEB.id),
        branch: 'production',
      })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it('keeps a Done request out of the next release until a merged pull request (into any branch) or a commit on the default branch or an environment names it; an open pull request does not; a plan puts it in', async () => {
    const { companyId } = await seedCustomer({
      company: 'Northwind Logistics',
      email: 'lena@northwind.example',
      name: 'Lena P.',
      projectKeys: ['DSP'],
    });
    const { userId } = await one(
      sql<{
        userId: string;
      }>`select id as "userId" from "user" where email = 'lena@northwind.example'`,
    );
    let number = 0;
    const request = async (title: string) => {
      const made = await seedIssue('DSP', title, f.anna.userId);
      await seedRequest({
        issueId: made.id,
        userId,
        companyId,
        number: ++number,
        title,
        message: `${title}.`,
      });
      await done(made.id);
      return made;
    };
    const question = await request('Can we export the week to Excel?');
    const branchOnly = await request('Gate 3 scanner offline');
    const merged = await request('Route export leaves out the last stop');
    const onMain = await request('Dock door 4 stuck');
    const onProduction = await request('Driver app logs out every hour');
    const openPull = await request('Proof photos upload twice');
    const intoEpic = await request('Holiday routes do not open');
    const planned = await request('Wrong depot on van WX 4420');
    const team = await seedIssue('DSP', 'Rotate the dock keys', f.anna.userId);
    await done(team.id);

    // A branch and a commit on it name one; a merged pull request names another; a commit pushed to main names a third.
    await push(`feature/${branchOnly.key}-scanner`, branchOnly.key, 'scanner');
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          number: 160,
          title: `${merged.key} Keep the last stop`,
          head: `feature/${merged.key}-last-stop`,
          merged: { at: '2026-12-22T10:00:00Z', by: 'jan-s', sha: sha('merge-160') },
        },
        'closed',
      ),
    ).expect(200);
    await push('main', onMain.key, 'dock-door');
    // An open pull request names one (review I1): an unmerged branch, not yet code that matters.
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, {
        number: 161,
        title: `${openPull.key} Upload each proof photo once`,
        head: `feature/${openPull.key}-photos`,
      }),
    ).expect(200);
    // A pull request merged into an epic's branch, not main, names another: it counts (any base branch, review I1).
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          number: 162,
          title: `${intoEpic.key} Open the holiday routes`,
          head: `feature/${intoEpic.key}-holidays`,
          base: 'feature/holiday-planning',
          merged: { at: '2026-12-22T11:00:00Z', by: 'jan-s', sha: sha('merge-162') },
        },
        'closed',
      ),
    ).expect(200);
    await push('production', onProduction.key, 'logout');
    const next = (await release('next')).name;
    await as(f.piotr)
      .put('/projects/DSP/release-issues', { release: next, keys: [planned.key] })
      .expect(200);

    const taken = [
      team.key,
      merged.key,
      onMain.key,
      onProduction.key,
      intoEpic.key,
      planned.key,
    ].sort();
    expect(keys((await release('next')).issues).sort()).toEqual(taken);
    const draft = codeReleaseDraftSchema.parse(
      (await as(f.anna).get('/projects/DSP/releases/next/draft').expect(200)).body,
    ).description;
    for (const left of [question, branchOnly, openPull]) expect(draft).not.toContain(left.key);
    for (const key of taken) expect(draft).toContain(key);
    // Details' Release row says the same.
    const releaseOf = async (key: string) =>
      codeIssueEnvironmentsSchema.parse(
        (await as(f.anna).get(`/issues/${key}/environments`).expect(200)).body,
      ).release;
    expect(await releaseOf(question.key)).toBeNull();
    expect(await releaseOf(openPull.key)).toBeNull();
    expect(await releaseOf(merged.key)).toMatchObject({ next: true, byFact: true });
    expect(await releaseOf(intoEpic.key)).toMatchObject({ next: true, byFact: true });

    // Ship: the code's request is cut, the planned one keeps its row, the question stays in no release.
    const shipped = codeReleaseSchema.parse(
      (
        await as(f.piotr)
          .post(`/projects/DSP/releases/${next}/ship`, { unfinished: 'move' })
          .expect(200)
      ).body,
    );
    expect(keys(shipped.issues).sort()).toEqual(taken);
    const how = (key: string) => shipped.issues.find((i) => i.key === key)?.how.added;
    expect(how(merged.key)).toBe('cut');
    expect(how(onMain.key)).toBe('cut');
    expect(how(onProduction.key)).toBe('cut');
    expect(how(intoEpic.key)).toBe('cut');
    expect(how(planned.key)).toBe('planned');
    expect(keys((await release('next')).issues)).toEqual([]);
    expect(await releaseOf(question.key)).toBeNull();
    expect(await releaseOf(branchOnly.key)).toBeNull();
    expect(await releaseOf(openPull.key)).toBeNull();
  });
});
