import { codeEpicBranchSchema, type CodeEpicBranch } from '@wilco/contracts';
import { epicShare, headState, looseWhere, needs, rowState, stretches } from './epic-branch-words';
import {
  EPIC_NOW,
  mergedEpicBranch,
  midEpicBranch,
  multiEpicBranch,
  readyEpicBranch,
  twoEpicBranch,
} from './testing';

const now = EPIC_NOW;
const repo = (b: CodeEpicBranch, i = 0) => b.repositories[i]!;

describe('the epic’s branch in words', () => {
  it('every sample is what the API answers', () => {
    for (const sample of [
      midEpicBranch(),
      multiEpicBranch(),
      twoEpicBranch(),
      readyEpicBranch(),
      mergedEpicBranch(),
    ])
      expect(codeEpicBranchSchema.safeParse(sample).success).toBe(true);
  });

  it('the share: in main, only in the branch, not in yet, floored, 0 % parts left out', () => {
    expect(epicShare(midEpicBranch())?.words).toBe(
      '11% in main · 44% only in the branch · 44% not in yet',
    );
    expect(epicShare(multiEpicBranch())?.words).toBe(
      '44% in main · 22% only in the branch · 33% not in yet',
    );
    expect(epicShare(mergedEpicBranch())).toEqual(
      expect.objectContaining({ main: 100, branch: 0, rest: 0, words: '100% in main' }),
    );
  });

  it('a done child with no code is left out of the share; a child in two repositories counts by its least advanced part', () => {
    const mid = midEpicBranch();
    mid.children = mid.children.map((child) =>
      child.key === 'DSP-227' ? { ...child, done: true } : child,
    );
    expect(epicShare(mid)?.words).toBe('12% in main · 50% only in the branch · 37% not in yet');
    // DSP-223 is in dispatch-api's branch, and on its way in dispatch-web: not in yet.
    expect(epicShare(twoEpicBranch())?.words).toBe(
      '11% in main · 33% only in the branch · 55% not in yet',
    );
  });

  it('a part above zero never shows 0 %, and no counted child is no share', () => {
    const mid = midEpicBranch();
    const many = Array.from({ length: 120 }, (_, i) => ({
      key: `DSP-${500 + i}`,
      title: 'x',
      done: false,
      named: false,
      assignee: null,
    }));
    mid.children = [...mid.children, ...many];
    expect(epicShare(mid)?.parts.map((one) => one.percent)).toEqual([1, 3, 96]);
    expect(epicShare({ ...midEpicBranch(), children: [] })).toBeNull();
  });

  it('the head and the epic page’s row say where the branch stands against main', () => {
    expect(headState(repo(midEpicBranch()), now)).toBe('No pull request into main yet');
    expect(rowState(repo(midEpicBranch()), now)).toBe('Not into main yet');
    expect(headState(repo(readyEpicBranch()), now)).toBe(
      `#${152} into main · opened 2 hours ago · waiting for Anna K.’s review`,
    );
    expect(rowState(repo(readyEpicBranch()), now)).toBe(`#${152} into main, open`);
    expect(headState(repo(multiEpicBranch()), now)).toBe(
      `Last into main: #${158} merged 22 hours ago by Piotr`,
    );
    expect(rowState(repo(multiEpicBranch()), now)).toBe(`Last into main: #${158} 22 hours ago`);
    expect(rowState(repo(mergedEpicBranch()), now)).toBe(`Last into main: #${152} 58 minutes ago`);
    const draft = readyEpicBranch();
    repo(draft).intoMain = { ...repo(draft).intoMain!, state: 'draft', waitingFor: [] };
    expect(headState(repo(draft), now)).toBe(`#${152} into main · draft, opened 2 hours ago`);
    expect(rowState(repo(draft), now)).toBe(`#${152} into main, draft`);
    const older = multiEpicBranch();
    repo(older).merges = repo(older).merges.slice(1);
    expect(rowState(repo(older), now)).toBe(`Last into main: #${150} on Tue 15 Dec`);
  });

  it('Needs action for mid: open, draft, closed, then no code yet; faces only for the assignee; never the skipped child', () => {
    const [part, ...more] = needs(midEpicBranch(), now);
    expect(more).toEqual([]);
    expect(part!.repository).toBeNull();
    expect(
      part!.rows.map((row) => [row.key, row.words, row.detail, row.number, row.who?.name ?? null]),
    ).toEqual([
      ['DSP-224', 'Waits for Tom R.’s review', null, 146, null],
      ['DSP-225', 'Draft', null, 147, 'Tom R.'],
      ['DSP-229', 'Closed without merging', null, 144, 'Piotr'],
      ['DSP-227', 'No code yet:', 'nothing names it', null, null],
    ]);
    expect(part!.rows.map((row) => row.person)).toEqual([false, true, true, true]);
    expect(part!.closing).toBeNull();
  });

  it('Needs action for multi: a branch with no pull request names it and its last commit', () => {
    const row = needs(multiEpicBranch(), now)[0]!.rows.find((one) => one.key === 'DSP-225')!;
    expect(row).toEqual(
      expect.objectContaining({
        kind: 'branch',
        words: 'Has a branch, no pull request yet',
        branchName: 'feature/dsp-225-two-edits',
        detail: 'last commit 21 hours ago',
      }),
    );
    expect(row.who?.name).toBe('Tom R.');
  });

  it(`ready closes with “Ready to go into main” for #${152}; merged with “Everything is in main”`, () => {
    const [ready] = needs(readyEpicBranch(), now);
    expect(ready!.rows.map((row) => [row.kind, row.number, row.title, row.words])).toEqual([
      ['into-main', 152, 'The epic’s branch into main', 'Waits for Anna K.’s review'],
    ]);
    expect([ready!.closing, ready!.readyNumber]).toEqual(['ready', 152]);
    expect(needs(mergedEpicBranch(), now)).toEqual([
      { repository: null, rows: [], closing: 'all-in', readyNumber: null },
    ]);
  });

  it('with two repositories: a part each, the branch’s own pull request first, ready per repository, then no code in any', () => {
    const parts = needs(twoEpicBranch(), now);
    expect(
      parts.map((one) => [one.repository, one.rows.map((row) => row.key ?? `#${row.number}`)]),
    ).toEqual([
      ['dispatch-web', ['DSP-223', 'DSP-224', 'DSP-225', 'DSP-229']],
      ['dispatch-api', ['#93']],
      [null, ['DSP-227']],
    ]);
    expect(parts.map((one) => one.closing)).toEqual([null, 'ready', null]);
    expect(parts[1]!.readyNumber).toBe(93);
  });

  it(`History for multi: since #${158}, into main with #${158} and #${150}, straight into main with #${139}, where the branch started`, () => {
    const parts = stretches(repo(multiEpicBranch()), multiEpicBranch(), now);
    expect(parts.map((one) => [one.head, one.sub, one.rows.map((row) => row.key)])).toEqual([
      [`Since #${158}, not in main yet`, null, ['DSP-229', 'DSP-226']],
      [`Into main with #${158}`, '22 hours ago by Piotr', ['DSP-223', 'DSP-222']],
      [`Into main with #${150}`, 'Tue 15 Dec by Anna K.', ['DSP-221']],
      [`Straight into main with #${139}`, 'Mon 14 Dec by Olek B.', ['DSP-228']],
      ['Branch started from main', '7 Dec', []],
    ]);
    expect(parts[3]!.rows[0]).toEqual(
      expect.objectContaining({ state: 'Skipped the epic’s branch', skip: true }),
    );
  });

  it('History’s row states: into the branch with the app’s time, pushed with its short SHA', () => {
    const b = midEpicBranch();
    const [branch] = stretches(repo(b), b, now);
    expect(branch!.head).toBe('In the branch, not in main yet');
    expect(branch!.rows.map((row) => [row.key, row.state, row.sha])).toEqual([
      ['DSP-226', 'Pushed to the branch, no pull request', 'a91c3e2'],
      ['DSP-223', `#${145} into the branch yesterday`, null],
      ['DSP-222', `#${143} into the branch on Wed 16 Dec`, null],
      ['DSP-221', `#${141} into the branch on Tue 15 Dec`, null],
    ]);
    const ready = readyEpicBranch();
    const [waiting] = stretches(repo(ready), ready, now);
    expect([waiting!.head, waiting!.pending]).toEqual([
      `In the branch, waiting to go into main with #${152}`,
      true,
    ]);
    const merged = mergedEpicBranch();
    const last = stretches(repo(merged), merged, now);
    expect(last.map((one) => one.kind)).toEqual(['merge', 'skip', 'start']);
    expect(last.at(-1)!.sub).toBe('7 Dec · deleted after the last merge');
  });

  it('a commit that names no issue is in main with the merge that took it, or only in the branch', () => {
    const [newest, older] = repo(multiEpicBranch()).loose;
    expect([looseWhere(newest!), looseWhere(older!)]).toEqual([
      'only in the branch',
      `in main with #${158}`,
    ]);
  });
});
