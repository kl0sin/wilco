import { describe, expect, it } from 'vitest';
import {
  ISSUE_KEY,
  branchName,
  codeBranchPatternSchema,
  codeBranchPrefixSchema,
  codeConnectionSchema,
  codeEnvironmentCreateSchema,
  codeIssueSchema,
  codeReachedHowSchema,
  codeRefusalSchema,
  codeReleaseCutSchema,
  codeReleasePatchSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  codeRepositoriesPutSchema,
  codeSettingsPatchSchema,
  issueKeysIn,
  releaseSchema,
} from './index.js';

const REPO = '019aa0c0-0000-7000-8000-0000000000c1';
const SHA = '9f2c1e0a41c0d2a90c3f19f2c1e0a41c0d2a90c3';
const ENV = {
  id: '019aa0c0-0000-7000-8000-0000000000e1',
  name: 'staging',
  branch: 'release/staging',
};

describe('issueKeysIn', () => {
  it('finds a key anywhere, in any case, after any prefix, each once', () => {
    expect(issueKeysIn('feature/tkt-1234-pad-rotation')).toEqual(['TKT-1234']);
    expect(issueKeysIn('hotfix/TKT-1234-something')).toEqual(['TKT-1234']);
    expect(issueKeysIn('Keep the pad centred (DSP-221), see dsp-221 and DSP-230.')).toEqual([
      'DSP-221',
      'DSP-230',
    ]);
    expect(issueKeysIn('feature_dsp-7')).toEqual(['DSP-7']);
  });

  it('names nothing after a letter or a digit, with a leading zero or inside a longer number', () => {
    // `xdsp-224` is the key of a project XDSP (linked only if that project exists), never DSP-224.
    expect(issueKeysIn('xdsp-224 9dsp-224')).toEqual(['XDSP-224']);
    expect(issueKeysIn('DSP-0224')).toEqual([]);
    expect(issueKeysIn('DSP-22a')).toEqual(['DSP-22']);
    expect(issueKeysIn('A-1 TOOLONGPROJ-1')).toEqual([]);
  });

  it('finds the branch name it builds', () => {
    const name = branchName('feature/', 'DSP-224', 'Keep the map tiles for the whole route');
    expect(issueKeysIn(name)).toEqual(['DSP-224']);
  });
});

describe('branchName', () => {
  it('gives the prefix, the key in lower case and the first words, never ending on a small word', () => {
    expect(branchName('feature/', 'DSP-224', 'Keep the map tiles for the whole route')).toBe(
      'feature/dsp-224-keep-the-map-tiles',
    );
    expect(branchName('', 'DSP-221', 'Signature pad draws off-centre on small tablets')).toBe(
      'dsp-221-signature-pad-draws-off-centre',
    );
    expect(branchName('hotfix/', 'DSP-9', 'Café’s Zaż')).toBe('hotfix/dsp-9-cafes-zaz');
    expect(branchName('feature/', 'DSP-1', '—')).toBe('feature/dsp-1');
    expect(ISSUE_KEY.test('DSP-1')).toBe(true);
  });
});

describe('the branch prefix and pattern', () => {
  it('takes empty and path parts ending in a slash', () => {
    for (const ok of ['', 'feature/', 'team/feature/', 'fix_1/'])
      expect(codeBranchPrefixSchema.safeParse(ok).success, ok).toBe(true);
  });

  it('refuses what git refuses', () => {
    for (const bad of [
      'feature',
      '/feature/',
      'a..b/',
      '.hidden/',
      'x.lock/',
      'a b/',
      'a//',
      'a./',
      'x'.repeat(40) + '/',
    ])
      expect(codeBranchPrefixSchema.safeParse(bad).success, bad).toBe(false);
    expect(codeSettingsPatchSchema.safeParse({ version: 3, branchPrefix: 'feat' }).success).toBe(
      false,
    );
  });

  it('takes a branch or a star pattern, and refuses a path that git refuses', () => {
    for (const ok of ['main', 'release/*', 'release/staging'])
      expect(codeBranchPatternSchema.safeParse(ok).success, ok).toBe(true);
    for (const bad of ['', '/main', 'release/', 'a..b', 'a//b', 'main branch'])
      expect(codeBranchPatternSchema.safeParse(bad).success, bad).toBe(false);
  });
});

describe('refusals', () => {
  it('refuses an extra key on every command', () => {
    expect(codeSettingsPatchSchema.safeParse({ version: 1, branchPrefix: '', x: 1 }).success).toBe(
      false,
    );
    expect(codeReleaseCutSchema.safeParse({ name: '2.4', notes: '' }).success).toBe(false);
    expect(
      codeReleasePatchSchema.safeParse({ version: 1, description: '', name: '2.5' }).success,
    ).toBe(false);
    expect(
      codeEnvironmentCreateSchema.safeParse({
        version: 1,
        name: 'qa',
        repositoryId: REPO,
        branch: 'qa',
        source: 'tag',
      }).success,
    ).toBe(false);
  });

  it('never lets a secret into the connection the web sees', () => {
    const connection = {
      state: 'installed',
      app: {
        slug: 'wilco-dispatch',
        installUrl: 'https://wilco.dispatch.test/api/v1/code/github/install?project=DSP',
      },
      account: 'dispatch-team',
      since: '2026-11-12T09:00:00.000Z',
      lastHeardAt: '2026-12-03T11:38:00.000Z',
      manageUrl: 'https://github.com/organizations/dispatch-team/settings/installations',
    };
    expect(codeConnectionSchema.safeParse(connection).success).toBe(true);
    expect(codeConnectionSchema.safeParse({ ...connection, privateKey: 'pem' }).success).toBe(
      false,
    );
    expect(codeConnectionSchema.safeParse({ ...connection, webhookSecret: 's' }).success).toBe(
      false,
    );
  });

  it('refuses an unknown state', () => {
    expect(
      codeConnectionSchema.safeParse({
        state: 'pending',
        app: null,
        account: null,
        since: null,
        lastHeardAt: null,
        manageUrl: null,
      }).success,
    ).toBe(false);
    const release = {
      name: '2.4',
      version: 1,
      state: 'open',
      cutFrom: ENV,
      shipsTo: { ...ENV, name: 'production', branch: 'production' },
      cutAt: '2026-12-02T16:00:00.000Z',
      cutBy: null,
      shippedAt: null,
      from: null,
      to: SHA,
      toBranch: 'release/staging',
      compareUrl: null,
      description: '',
      issues: [],
      warnings: [],
    };
    expect(codeReleaseSchema.safeParse(release).success).toBe(true);
    expect(codeReleaseSchema.safeParse({ ...release, state: 'draft' }).success).toBe(false);
    expect(codeReleaseSchema.safeParse({ ...release, to: '9f2c1e0' }).success).toBe(false);
    const { toBranch: _, ...noBranch } = release;
    expect(codeReleaseSchema.safeParse(noBranch).success).toBe(false);
    // A release cut by Done (design, "Releases without environments"): no environments, no commits, shipped at its cut.
    const byDone = {
      ...release,
      state: 'shipped',
      cutFrom: null,
      shipsTo: null,
      shippedAt: release.cutAt,
      to: null,
      toBranch: null,
    };
    expect(codeReleaseSchema.safeParse(byDone).success).toBe(true);
    // Releases always answer "Next release"; without two environments it is the Done issues.
    const list = {
      cutFrom: null,
      shipsTo: null,
      next: { open: null, issues: [] },
      earlier: [],
      releases: [],
    };
    expect(codeReleasesSchema.safeParse(list).success).toBe(true);
    expect(codeReleasesSchema.safeParse({ ...list, next: null }).success).toBe(false);
  });

  it('refuses a repository twice, a release name that cannot stand in an address, and a pull request state it does not know', () => {
    expect(
      codeRepositoriesPutSchema.safeParse({ version: 1, repositoryIds: [REPO, REPO] }).success,
    ).toBe(false);
    expect(codeReleaseCutSchema.safeParse({ name: '2.4 beta' }).success).toBe(false);
    expect(codeReleaseCutSchema.safeParse({ name: '../2.4' }).success).toBe(false);
    expect(codeReleaseCutSchema.safeParse({}).success).toBe(true);
    const issue = {
      connected: true,
      branchName: 'feature/dsp-221-signature-pad-draws-off-centre',
      counts: { pullRequests: 1, commits: 0 },
      pullRequests: [
        {
          repository: 'dispatch-team/dispatch-web',
          number: 133,
          title: 'Keep the pad centred after rotation',
          state: 'open',
          headBranch: 'feature/dsp-221-pad-rotation',
          baseBranch: 'main',
          url: 'https://github.com/dispatch-team/dispatch-web/pull/133',
          author: { login: 'anna-k', name: 'Anna K.' },
          openedAt: '2026-12-03T09:40:00.000Z',
          mergedAt: null,
          mergedBy: null,
          closedAt: null,
          waitingFor: [{ login: 'tom-r', name: 'Tom R.' }],
        },
      ],
      branches: [],
      direct: [],
    };
    expect(codeIssueSchema.safeParse(issue).success).toBe(true);
    const reopened = { ...issue.pullRequests[0], state: 'reopened' };
    expect(codeIssueSchema.safeParse({ ...issue, pullRequests: [reopened] }).success).toBe(false);
  });

  it('leaves For you’s release untouched, its `nothing_waits` too', () => {
    expect(releaseSchema.safeParse({ previous: null }).success).toBe(true);
    expect(codeRefusalSchema.safeParse('nothing_waits').success).toBe(false);
    expect(codeRefusalSchema.safeParse('nothing_to_cut').success).toBe(true);
  });

  it('names a promotion as a way an issue reaches an environment', () => {
    expect(codeReachedHowSchema.safeParse('promotion').success).toBe(true);
  });
});
