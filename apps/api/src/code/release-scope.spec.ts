import {
  type FixFact,
  fixStateOf,
  groupOf,
  mergeScope,
  modeOf,
  nextReleaseName,
  stateOf,
} from './release-scope.js';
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

// Solved-when-shipped design, "Its fix, and when it ships": each issue of a request's fix is out, on its way, or holds nothing.
describe('a request’s fix', () => {
  const fact = (more: Partial<FixFact>): FixFact => ({
    stored: null,
    inNextByFact: false,
    environment: 'none',
    reopened: false,
    ...more,
  });

  it('is out once a shipped release holds it, or the last environment has it', () => {
    expect(fixStateOf(fact({ stored: { shipped: true } }))).toBe('out');
    expect(fixStateOf(fact({ environment: 'last' }))).toBe('out');
    // A cherry-pick to production is out though its release has not shipped.
    expect(fixStateOf(fact({ stored: { shipped: false }, environment: 'last' }))).toBe('out');
  });

  it('is on its way in a planned or open release, in the next release by fact, or on an environment before the last', () => {
    expect(fixStateOf(fact({ stored: { shipped: false } }))).toBe('on_its_way');
    expect(fixStateOf(fact({ inNextByFact: true }))).toBe('on_its_way');
    expect(fixStateOf(fact({ environment: 'before_last' }))).toBe('on_its_way');
  });

  it('holds nothing in no release and on no environment, or taken out', () => {
    expect(fixStateOf(fact({}))).toBe('nothing');
  });

  // Owner, 2026-12-22: a blocker reopened after the request's Done holds it until it is Done again, whatever its release or environment says.
  it('is on its way while reopened after the request’s Done, whatever holds it or not', () => {
    expect(fixStateOf(fact({ reopened: true }))).toBe('on_its_way');
    expect(fixStateOf(fact({ reopened: true, stored: { shipped: true } }))).toBe('on_its_way');
    expect(fixStateOf(fact({ reopened: true, environment: 'last' }))).toBe('on_its_way');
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
