import { groupOf, mergeScope, modeOf, nextReleaseName, stateOf } from './release-scope.js';
import { asksAgain, strengthOf } from './suggestions.js';

const at = (iso: string) => new Date(iso);

describe('a release’s scope', () => {
  it('lets the plan win: an issue with a stored row is never in the fact set', () => {
    const stored = [{ issue_id: 'a' }, { issue_id: 'b' }];
    const fact = [
      { id: 'b', reached_at: null },
      { id: 'c', reached_at: at('2026-12-03T10:00:00Z') },
    ];
    expect(mergeScope(stored, fact)).toEqual({
      stored,
      fact: [{ id: 'c', reached_at: at('2026-12-03T10:00:00Z') }],
    });
  });

  it('derives the state and the group, and the mode from the environments', () => {
    expect(stateOf({ cut_at: null, shipped_at: null })).toBe('planned');
    expect(stateOf({ cut_at: at('2026-12-03T10:00:00Z'), shipped_at: null })).toBe('open');
    const t = at('2026-12-03T10:00:00Z');
    expect(stateOf({ cut_at: t, shipped_at: t })).toBe('shipped');
    expect([groupOf('todo'), groupOf('in_progress'), groupOf('done')]).toEqual([
      'not_started',
      'in_progress',
      'done',
    ]);
    const env = (name: string, position: number) => ({
      id: name,
      name,
      branch: name,
      url: null,
      position,
    });
    expect(modeOf([env('dev', 0)]).kind).toBe('done');
    expect(modeOf([env('dev', 0), env('staging', 1), env('production', 2)])).toMatchObject({
      kind: 'environments',
      cutFrom: { name: 'staging' },
      shipsTo: { name: 'production' },
    });
  });

  it('names by the rule', () => {
    expect(nextReleaseName('2.7')).toBe('2.8');
    expect(nextReleaseName(undefined)).toBe('1.0');
  });
});

describe('suggestions', () => {
  const commit = {
    sha: 'a'.repeat(40),
    how: 'key_in_message' as const,
    environment: 'staging',
    matchedOn: null,
    message: null,
    at: '2026-12-03T10:00:00.000Z',
  };
  it('is strong with a branch or a pull request, weak with a commit message only', () => {
    expect(strengthOf({ branch: null, pullRequest: null, commit })).toBe('weak');
    expect(
      strengthOf({
        branch: { repository: 'dispatch-team/dispatch-web', name: 'feature/dsp-247' },
        pullRequest: null,
        commit,
      }),
    ).toBe('strong');
  });

  it('keeps a Keep for the same evidence and asks again for a link first seen after it', () => {
    const answered = at('2026-12-03T12:00:00Z');
    expect(asksAgain(answered, [{ first_seen_at: at('2026-12-03T11:00:00Z') }])).toBe(false);
    expect(asksAgain(answered, [])).toBe(false);
    expect(asksAgain(answered, [{ first_seen_at: at('2026-12-03T13:00:00Z') }])).toBe(true);
  });
});
