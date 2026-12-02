import {
  type CodeRelease,
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseSchema,
  codeReleasesSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, connect, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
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

// Releases cut in wilco (code and releases plan, delivery 3, tasks 5 to 7). Dispatch (DSP) moves code on dispatch-web from dev (main) to staging (release/staging) to production; pushes name their issues by key.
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
  const cut = (body: object = {}, who: Person = f.piotr) =>
    as(who).post('/projects/DSP/releases', body);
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

  it('releases by Done with fewer than two environments: nothing Done, nothing to cut', async () => {
    expect(await releases()).toEqual({
      cutFrom: null,
      shipsTo: null,
      next: { open: null, issues: [] },
      earlier: [],
      releases: [],
    });
    expect((await cut().expect(409)).body.code).toBe('nothing_to_cut');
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
    expect(list.next).toEqual({
      open: null,
      issues: [
        {
          key: depot!.key,
          title: 'Old depot on route sheets',
          type: { name: 'Bug', icon: 'bug' },
          status: { name: 'To do', color: 'st-todo', category: 'todo' },
          section: 'fixes',
          reachedAt: T(10, 5),
        },
        expect.objectContaining({ key: pad!.key, section: 'new', reachedAt: T(10) }),
      ],
    });
    expect(list.earlier).toEqual([
      {
        environment: expect.objectContaining({ name: 'dev', branch: 'main' }),
        issues: [expect.objectContaining({ key: yard!.key, reachedAt: T(9) })],
      },
    ]);
  });

  it('cuts what waits from staging’s head, grows while open, drafts, and keeps a description', async () => {
    const { 'Pad rotation': pad, 'Old depot on route sheets': depot, 'Gate codes': gates } = items;
    const before = (await auditRows()).length;
    const answer = await cut().expect(201);
    const cutOne = codeReleaseSchema.parse(answer.body);
    expect(cutOne).toMatchObject({
      name: '1.0',
      version: 1,
      state: 'open',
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
      ['code_release_cut', 'success', 'project', { releaseId: expect.any(String) }],
    ]);
    expect((await cut().expect(409)).body.code).toBe('release_open');
    // Open, it takes what reaches staging, and its `to` follows staging's head.
    await land('release/staging', gates!.key, 'gates', T(11));
    const grown = await release('1.0');
    expect(keys(grown.issues)).toEqual([pad!.key, depot!.key, gates!.key]);
    expect(grown.to).toBe(sha('gates'));
    const list = await releases();
    expect(list.next.open).toEqual({ name: '1.0' });
    expect(keys(list.next.issues)).toEqual([gates!.key, depot!.key, pad!.key]);
    expect(
      codeIssueEnvironmentsSchema.parse(
        (await as(f.anna).get(`/issues/${pad!.key}/environments`).expect(200)).body,
      ).release,
    ).toEqual({ name: '1.0', state: 'open' });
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
    const list = await releases();
    expect(list.next).toEqual({ open: null, issues: [] });
    expect(keys((await release('1.0')).issues)).toContain(depot!.key);
    expect((await cut().expect(409)).body.code).toBe('nothing_to_cut');
  });

  it('names the next cut from the newest with its range, and ships by a promotion pull request or when all of it is on production', async () => {
    const one = await issue('Depot hours');
    await land('release/staging', one.key, 'hours', T(16));
    expect((await cut({ name: '1.0' }).expect(409)).body.code).toBe('release_name_taken');
    const second = codeReleaseSchema.parse((await cut().expect(201)).body);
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
    expect(codeReleaseSchema.parse((await cut({}, f.anna).expect(201)).body).name).toBe('1.2');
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
    expect((await releases()).next).toEqual({ open: null, issues: [] });
    expect((await cut().expect(409)).body.code).toBe('nothing_to_cut');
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
    const cutThree = codeReleaseSchema.parse((await cut().expect(201)).body);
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
    expect(codeReleaseSchema.parse((await cut().expect(201)).body)).toMatchObject({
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
  const cut = (who: Person = f.piotr) => as(who).post('/projects/DPF/releases', {});
  const keys = (list: readonly { key: string }[]) => list.map((i) => i.key);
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
    expect((await releases()).next).toEqual({ open: null, issues: [] });
    expect((await cut().expect(409)).body.code).toBe('nothing_to_cut');

    // Done, newest first; an epic never.
    await done(printer!.id, T(8));
    await done(forklift!.id, T(9));
    await done(dock!.id, T(9, 30));
    await rows(
      sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.name = 'Epic') where id = ${dock!.id}::uuid`,
    );
    expect((await releases()).next).toEqual({
      open: null,
      issues: [
        {
          key: forklift!.key,
          title: 'Forklift log',
          type: { name: 'Task', icon: 'task' },
          status: { name: 'Done', color: 'st-done', category: 'done' },
          section: 'new',
          reachedAt: T(9),
        },
        expect.objectContaining({ key: printer!.key, reachedAt: T(8) }),
      ],
    });

    // The cut: shipped at once, no environments, no commits, audited by id.
    const before = (await auditRows()).length;
    const one = codeReleaseSchema.parse((await cut().expect(201)).body);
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
      ['code_release_cut', 'success', { releaseId: expect.any(String) }],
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
      release: { name: '1.0', state: 'shipped' },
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
    expect(list.next).toEqual({ open: null, issues: [] });
    expect(list.releases).toEqual([
      { name: '1.0', firstLine: null, state: 'shipped', cutAt: one.cutAt, shippedAt: one.cutAt },
    ]);
    expect((await cut().expect(409)).body.code).toBe('nothing_to_cut');

    // Done after the cut waits for the next; reopened, it leaves; Done again, it is back.
    await done(shift!.id, null);
    expect(keys((await releases()).next.issues)).toEqual([shift!.key]);
    await open(shift!.id);
    expect((await releases()).next.issues).toEqual([]);
    await done(shift!.id, null);
    expect(keys((await releases()).next.issues)).toEqual([shift!.key]);

    // Done before the newest cut and in no release (an undone reopen, a restored issue, a transition that committed after the cut read the Done issues): still offered, so no Done issue is left out of every release.
    await done(yard!.id, '2026-11-30T12:00:00.000Z');
    expect(keys((await releases()).next.issues)).toEqual([shift!.key, yard!.key]);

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
    expect(keys(byDone.next.issues)).toEqual([shift!.key, yard!.key]);

    // Two cuts at once: the project's row serialises them, so the Done issues go into one release and the other cut finds nothing.
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    let answers: { status: number; body: { code?: string } & Partial<CodeRelease> }[];
    try {
      await sql`select id from project where key = 'DPF' for update`.execute(trx);
      const first = Promise.resolve(as(f.piotr).post('/projects/DPF/releases', { name: '1.1' }));
      await untilWaiting(1);
      const second = Promise.resolve(as(f.piotr).post('/projects/DPF/releases', { name: '1.1.1' }));
      await untilWaiting(2);
      await trx.commit().execute();
      answers = await Promise.all([first, second]);
    } finally {
      await db.destroy();
    }
    const made = answers.find((a) => a.status === 201);
    expect(answers.map((a) => a.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(answers.find((a) => a.status === 409)?.body.code).toBe('nothing_to_cut');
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
    expect((await releases()).next.issues).toEqual([]);

    // Two environments: 1.0 stays as it was, and Next is by environments; Done that never reached one is not offered.
    await addEnvironment('production', 'production');
    expect(await release('1.0')).toEqual(one);
    const byEnvironments = await releases();
    expect(byEnvironments.cutFrom).toMatchObject({ name: 'staging' });
    expect(byEnvironments.next).toEqual({ open: null, issues: [] });
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, 'release/staging', [
        { sha: sha('gate'), message: `${gate!.key} gate passes` },
      ]),
    ).expect(200);
    expect(keys((await releases()).next.issues)).toEqual([gate!.key]);
    expect(codeReleaseSchema.parse((await cut().expect(201)).body)).toMatchObject({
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
