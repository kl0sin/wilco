import { ANNA, PIOTR } from '../session/testing';
import {
  RECENT_ISSUES_MAX,
  RECENT_SHOWN,
  SEARCH_DEBOUNCE_MS,
  SEARCH_LIMIT,
  readRecentIssues,
  rememberIssue,
  type RecentIssue,
} from './recent-issues';

const ME = ANNA.user.id;
const issue = (n: number, category: RecentIssue['status']['category'] = 'todo'): RecentIssue => ({
  key: `DSP-${n}`,
  title: `Arrival window ${n}`,
  status: { name: 'To do', color: 'st-todo', category },
});
const keys = (person: string | null) => readRecentIssues(person).map((entry) => entry.key);

describe('recent issues', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the issues a person opened, newest first, at most five, each key once', () => {
    expect(RECENT_ISSUES_MAX).toBe(5);
    for (const n of [1, 2, 3, 4, 5, 6]) rememberIssue(ME, issue(n));
    expect(keys(ME)).toEqual(['DSP-6', 'DSP-5', 'DSP-4', 'DSP-3', 'DSP-2']);
    const moved: RecentIssue = {
      ...issue(4),
      status: { name: 'Done', color: 'st-done', category: 'done' },
    };
    rememberIssue(ME, moved);
    expect(readRecentIssues(ME)).toEqual([moved, issue(6), issue(5), issue(3), issue(2)]);
  });

  it("keeps each person's list apart, and keeps none without a person", () => {
    rememberIssue(ME, issue(14));
    rememberIssue(null, issue(7));
    rememberIssue(undefined, issue(7));
    expect([keys(ME), keys(PIOTR.user.id), keys(null)]).toEqual([['DSP-14'], [], []]);
    expect(localStorage.getItem(`wilco.recent-issues.${ME}`)).not.toBeNull();
  });

  it('reads a malformed stored value as none: not JSON, not a list, or an entry without its status category', () => {
    const at = `wilco.recent-issues.${ME}`;
    localStorage.setItem(at, '{not json');
    expect(readRecentIssues(ME)).toEqual([]);
    localStorage.setItem(at, '{"key":"DSP-14"}');
    expect(readRecentIssues(ME)).toEqual([]);
    localStorage.setItem(
      at,
      JSON.stringify([
        { ...issue(9), status: { name: 'To do', color: 'st-todo' } },
        { ...issue(8), status: { ...issue(8).status, category: 'parked' } },
        { key: 7, title: 'Seven', status: issue(7).status },
        'DSP-6',
        null,
        issue(5),
      ]),
    );
    expect(readRecentIssues(ME)).toEqual([issue(5)]);
  });

  it("holds the search's numbers the command menu and the link picker share", () => {
    expect([SEARCH_DEBOUNCE_MS, SEARCH_LIMIT, RECENT_SHOWN]).toEqual([150, 20, 4]);
  });

  it('reads blocked storage as none and never throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readRecentIssues(ME)).toEqual([]);
    expect(() => rememberIssue(ME, issue(14))).not.toThrow();
  });
});
