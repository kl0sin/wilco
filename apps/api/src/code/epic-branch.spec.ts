import { describe, expect, it } from 'vitest';
import {
  type ChildRows,
  type CommitRow,
  isMainMerge,
  mergeThatTook,
  type PullRow,
  standingOf,
} from './epic-branch.js';
import { pickBranch } from './epic-branches.js';

// The epic's branch's rules as pure functions (design 2026-12-18-wilco-epic-branch, "How the page decides").

const EPIC = 'feature/dsp-180-driver-app-offline';
const at = (day: number) => new Date(Date.UTC(2026, 11, day, 9));
const pull = (over: Partial<PullRow>): PullRow => ({
  number: 140,
  state: 'open',
  draft: false,
  head_branch: 'feature/dsp-224-keep-tiles',
  base_branch: EPIC,
  url: 'https://github.com/dispatch-team/dispatch-web/pull/140',
  opened_at: at(10),
  merged_at: null,
  closed_at: null,
  merged_by_login: null,
  requested_reviewers: [],
  from_fork: null,
  ...over,
});
const merged = (over: Partial<PullRow>) =>
  pull({ state: 'closed', merged_at: at(12), closed_at: at(12), ...over });
const commit = (over: Partial<CommitRow>): CommitRow => ({
  sha: 'a91c3e2a91c3e2a91c3e2a91c3e2a91c3e2a91c3',
  url: 'https://github.com/dispatch-team/dispatch-web/commit/a91c3e2',
  first_branch: EPIC,
  first_push: true,
  pushed_at: at(11),
  merge_commit: false,
  copy: false,
  ...over,
});
const rows = (over: Partial<ChildRows>): ChildRows => ({
  pullRequests: [],
  commits: [],
  branches: [],
  ...over,
});
const standing = (r: ChildRows) => standingOf(r, EPIC, 'main')?.standing ?? null;

describe('standingOf', () => {
  const each = {
    in: rows({ pullRequests: [merged({ number: 141 })] }),
    pushed: rows({ commits: [commit({})] }),
    skipped: rows({ pullRequests: [merged({ number: 139, base_branch: 'main' })] }),
    way: rows({ pullRequests: [pull({ number: 146 })] }),
    branch: rows({
      branches: [
        {
          name: 'feature/dsp-225-two-edits',
          last_at: at(9),
          has_pull_request: false,
          deleted: false,
        },
      ],
    }),
    closed: rows({ pullRequests: [pull({ number: 144, state: 'closed', closed_at: at(9) })] }),
    outside: rows({ pullRequests: [pull({ number: 212, base_branch: 'develop' })] }),
  };
  const order = ['in', 'pushed', 'skipped', 'way', 'branch', 'closed', 'outside'] as const;

  it('takes each standing alone', () => {
    for (const name of order) expect(standing(each[name])).toBe(name);
    expect(standingOf(rows({}), EPIC, 'main')).toBeNull();
  });

  it('takes the earlier of each pair', () => {
    for (const [i, first] of order.entries())
      for (const second of order.slice(i + 1)) {
        const both: ChildRows = {
          pullRequests: [...each[first].pullRequests, ...each[second].pullRequests],
          commits: [...each[first].commits, ...each[second].commits],
          branches: [...each[first].branches, ...each[second].branches],
        };
        expect(standing(both), `${first} over ${second}`).toBe(first);
      }
  });

  it('keeps a child that went straight into main skipped after main is merged back in', () => {
    expect(
      standing(
        rows({
          pullRequests: [
            merged({ number: 139, base_branch: 'main', head_branch: 'feature/dsp-228' }),
          ],
          commits: [commit({ first_push: false })],
        }),
      ),
    ).toBe('skipped');
  });

  it("never takes the epic branch's own pull requests or a sync from main for a child's", () => {
    // #158 takes the branch into main and its body names DSP-224: DSP-224 stays on its way.
    expect(
      standing(
        rows({
          pullRequests: [
            merged({ number: 158, head_branch: EPIC, base_branch: 'main' }),
            pull({ number: 146 }),
          ],
        }),
      ),
    ).toBe('way');
    // An open pull request from main into the branch naming DSP-227 gives it no part.
    expect(
      standing(rows({ pullRequests: [pull({ number: 160, head_branch: 'main' })] })),
    ).toBeNull();
    // A fork's from its own main, or from a branch named as the epic's, is a child's like any other (0047).
    for (const head of ['main', EPIC])
      expect(
        standing(
          rows({ pullRequests: [pull({ number: 161, head_branch: head, from_fork: true })] }),
        ),
      ).toBe('way');
  });

  it('never counts a merge commit, a copy, or a commit first seen elsewhere as pushed', () => {
    expect(standing(rows({ commits: [commit({ merge_commit: true })] }))).toBeNull();
    expect(standing(rows({ commits: [commit({ copy: true })] }))).toBeNull();
    expect(standing(rows({ commits: [commit({ first_push: false })] }))).toBeNull();
    expect(standing(rows({ commits: [commit({ first_push: null })] }))).toBe('pushed');
  });

  it('says where a child’s own code goes when it goes elsewhere: a pull request into another branch, else a commit on another branch', () => {
    const elsewhere = (r: ChildRows) => {
      const s = standingOf(r, EPIC, 'main');
      return [s?.standing, s?.pullRequest?.number ?? s?.commit?.sha.slice(0, 7), s?.branchName];
    };
    expect(
      elsewhere(rows({ pullRequests: [pull({ number: 212, base_branch: 'develop' })] })),
    ).toEqual(['outside', 212, 'develop']);
    // Open straight into main: not yet skipped, but outside.
    expect(elsewhere(rows({ pullRequests: [pull({ number: 213, base_branch: 'main' })] }))).toEqual(
      ['outside', 213, 'main'],
    );
    expect(
      elsewhere(
        rows({ commits: [commit({ sha: 'a3f9c1e'.padEnd(40, '0'), first_branch: 'main' })] }),
      ),
    ).toEqual(['outside', 'a3f9c1e', 'main']);
    expect(elsewhere(rows({ commits: [commit({ first_branch: 'wip-gates' })] }))).toEqual([
      'outside',
      'a91c3e2',
      'wip-gates',
    ]);
    // Never the branch's own way into main, a sync, a merge commit or a copy.
    expect(
      standing(
        rows({
          pullRequests: [
            merged({ number: 158, head_branch: EPIC, base_branch: 'main' }),
            pull({ number: 160, head_branch: 'main' }),
          ],
          commits: [
            commit({ first_branch: 'main', merge_commit: true }),
            commit({ first_branch: 'main', copy: true }),
          ],
        }),
      ),
    ).toBeNull();
  });

  it('gives a branch with a pull request from it, or deleted, no standing', () => {
    const branch = {
      name: 'feature/dsp-225',
      last_at: at(9),
      has_pull_request: false,
      deleted: false,
    };
    expect(standing(rows({ branches: [{ ...branch, has_pull_request: true }] }))).toBeNull();
    expect(standing(rows({ branches: [{ ...branch, deleted: true }] }))).toBeNull();
  });

  it('answers the newest merge, the newest pull request on its way, and their times', () => {
    const answer = standingOf(
      rows({
        pullRequests: [
          merged({ number: 141, merged_at: at(10) }),
          merged({ number: 143, merged_at: at(16) }),
        ],
      }),
      EPIC,
      'main',
    );
    expect(answer).toMatchObject({ standing: 'in', at: at(16) });
    expect(answer?.pullRequest?.number).toBe(143);
    const way = standingOf(
      rows({
        pullRequests: [
          pull({ number: 146, opened_at: at(10) }),
          pull({ number: 147, opened_at: at(14), draft: true }),
        ],
      }),
      EPIC,
      'main',
    );
    expect(way).toMatchObject({ standing: 'way', at: at(14) });
    expect(way?.pullRequest?.number).toBe(147);
  });
});

describe('mergeThatTook', () => {
  const T = new Date('2026-12-17T10:00:00Z');
  const second = (s: number) => new Date(T.getTime() + s * 1000);

  it('is the first merge into main at or after the time', () => {
    const merges = [{ number: 158, mergedAt: T }];
    expect(mergeThatTook(merges, second(-1))).toBe(158);
    expect(mergeThatTook(merges, T)).toBe(158);
    expect(mergeThatTook(merges, second(1))).toBeNull();
  });

  it('takes the earliest of several, whatever their order', () => {
    const merges = [
      { number: 158, mergedAt: T },
      { number: 150, mergedAt: second(-86_400) },
    ];
    expect(mergeThatTook(merges, second(-90_000))).toBe(150);
    expect(mergeThatTook(merges, second(-3600))).toBe(158);
    expect(mergeThatTook([], T)).toBeNull();
  });
});

describe('pickBranch', () => {
  const day = (d: number) => new Date(Date.UTC(2026, 11, d));
  it('takes the base of the most pull requests, then the first heard', () => {
    expect(pickBranch([])).toBeNull();
    expect(
      pickBranch([
        { name: 'feature/dsp-180-a', based: 1, firstHeard: day(1) },
        { name: 'feature/dsp-180-b', based: 3, firstHeard: day(5) },
      ]),
    ).toBe('feature/dsp-180-b');
    expect(
      pickBranch([
        { name: 'feature/dsp-180-late', based: 2, firstHeard: day(5) },
        { name: 'feature/dsp-180-early', based: 2, firstHeard: day(1) },
      ]),
    ).toBe('feature/dsp-180-early');
  });
});

describe('isMainMerge', () => {
  it("knows git's and GitHub's merges of the default branch by their first line", () => {
    expect(isMainMerge("Merge branch 'main' into feature/dsp-180-offline", 'main')).toBe(true);
    expect(isMainMerge("Merge remote-tracking branch 'origin/main' into x", 'main')).toBe(true);
    expect(isMainMerge("Merge branch 'trunk' into release/offline-sync", 'trunk')).toBe(true);
    expect(isMainMerge('Merge pull request #146 from dispatch-team/feature/dsp-224', 'main')).toBe(
      false,
    );
    expect(isMainMerge("Merge branch 'main-old' into x", 'main')).toBe(false);
    expect(isMainMerge("Merge branch 'main' into x", 'trunk')).toBe(false);
  });
});
