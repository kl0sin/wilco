import { describe, expect, it } from 'vitest';
import {
  draftOf,
  everyMove,
  rebase,
  sameDraft,
  targetsOf,
  unreachable,
  withSources,
} from './workflow-draft';

const [A, B, C] = [
  'a0000000-0000-7000-8000-000000000001',
  'b0000000-0000-7000-8000-000000000002',
  'c0000000-0000-7000-8000-000000000003',
];
const statuses = [{ id: A }, { id: B }, { id: C }];
const row = (from: string | null, to: string) => ({
  id: `${from}>${to}`,
  name: to,
  fromStatusId: from,
  toStatusId: to,
});

describe('the workflow draft', () => {
  it('reads from-any rows as any, explicit rows as sets, and no row as none', () => {
    const draft = draftOf(statuses, [row(null, A), row(A, B), row(C, B)]);
    expect(draft.get(A)).toBe('any');
    expect([...(draft.get(B) as Set<string>)]).toEqual([A, C]);
    expect([...(draft.get(C) as Set<string>)]).toEqual([]);
  });
  it('drops explicit rows beside a from-any row', () => {
    expect(draftOf(statuses, [row(null, B), row(A, B)]).get(B)).toBe('any');
  });
  it('makes one target per status in order, never from itself', () => {
    const draft = withSources(everyMove(statuses), B, new Set([B, C, A]));
    expect(targetsOf(statuses, draft)).toEqual([
      { toStatusId: A, from: 'any' },
      { toStatusId: B, from: [A, C] },
      { toStatusId: C, from: 'any' },
    ]);
  });
  it('finds the statuses nothing moves into', () => {
    expect(unreachable(withSources(everyMove(statuses), C, new Set()))).toEqual([C]);
  });
  it('rebases: keeps the targets the person changed, takes the rest from the reload, drops gone sources', () => {
    const base = everyMove(statuses);
    const mine = withSources(base, B, new Set([A, C]));
    const theirs = withSources(everyMove(statuses), C, new Set([A]));
    const next = rebase([{ id: A }, { id: B }], base, mine, theirs);
    expect(next.get(A)).toBe('any');
    expect([...(next.get(B) as Set<string>)]).toEqual([A]); // C is gone
    expect(next.has(C)).toBe(false);
    expect(rebase(statuses, base, mine, theirs).get(C)).toEqual(new Set([A])); // their narrowing of C kept
  });
  it('compares drafts by their sources', () => {
    expect(sameDraft(everyMove(statuses), everyMove(statuses))).toBe(true);
    expect(sameDraft(everyMove(statuses), withSources(everyMove(statuses), A, new Set([B])))).toBe(
      false,
    );
    expect(
      sameDraft(
        withSources(everyMove(statuses), A, new Set([B, C])),
        withSources(everyMove(statuses), A, new Set([C, B])),
      ),
    ).toBe(true);
  });
});
