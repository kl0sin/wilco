import {
  type CodeRelease,
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseSchema,
  codeReleasesSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, rows } from './support/db.js';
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

  it('has no Next release and cuts nothing with fewer than two environments', async () => {
    expect(await releases()).toEqual({
      cutFrom: null,
      shipsTo: null,
      next: null,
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
    expect(list.next?.open).toEqual({ name: '1.0' });
    expect(keys(list.next!.issues)).toEqual([gates!.key, depot!.key, pad!.key]);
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
