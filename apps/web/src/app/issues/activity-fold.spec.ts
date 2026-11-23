import type { HistoryChange, HistoryEntry } from '@wilco/contracts';
import { foldOrderMoves } from './activity-fold';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const rank = (place: string): HistoryChange => ({
  kind: 'field_changed',
  field: 'rank',
  oldId: null,
  newId: null,
  oldDisplay: null,
  newDisplay: place,
});
const sprint: HistoryChange = { ...rank('Sprint 15'), field: 'sprint' };
/** An entry `minutes` after 09:00 on 20 Nov, newest first in the lists below as history answers. */
const at = (
  minutes: number,
  changes: HistoryChange[] = [rank(`after FLT-${500 + minutes}`)],
  extra: Partial<HistoryEntry> = {},
): HistoryEntry => ({
  requestId: `019aa0c0-0000-7000-8000-0000000008${String(minutes).padStart(2, '0')}`,
  occurredAt: new Date(Date.UTC(2026, 10, 20, 9, 0) + minutes * 60_000).toISOString(),
  actor: ANNA,
  via: 'web',
  clientName: null,
  changes,
  ...extra,
});
const minutes = (entries: HistoryEntry[]) =>
  entries.map((entry) => new Date(entry.occurredAt).getUTCMinutes());

describe('foldOrderMoves', () => {
  it('keeps the newest of a run of order moves by one person, which holds the last place', () => {
    expect(minutes(foldOrderMoves([at(9), at(5), at(1)]))).toEqual([9]);
  });

  it('keeps every move once the run spans more than ten minutes from its newest', () => {
    // 12 is newest; 2 is exactly ten minutes before it and folds, 1 is past the window and starts its own line.
    expect(minutes(foldOrderMoves([at(12), at(7), at(2), at(1)]))).toEqual([12, 1]);
  });

  it('breaks a run at another person, another kind of change, an entry with more than the order in it, and never folds entries without a person', () => {
    expect(
      minutes(
        foldOrderMoves([
          at(9),
          at(8, undefined, { actor: PIOTR }),
          at(7),
          at(6, [sprint, rank('bottom of Sprint 15')]),
          at(5),
          at(4, [{ ...rank('x'), field: 'title' }]),
          at(3),
          at(2, undefined, { actor: null, via: 'automation' }),
          at(1, undefined, { actor: null, via: 'automation' }),
        ]),
      ),
    ).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it('folds only moves made over one channel, so the line never names a channel some of its moves did not use', () => {
    expect(
      minutes(
        foldOrderMoves([
          at(9),
          at(8),
          at(7, undefined, { via: 'mcp' }),
          at(6, undefined, { via: 'mcp' }),
        ]),
      ),
    ).toEqual([9, 7]);
  });

  it('returns the list it was given when nothing folds, and an empty list as it is', () => {
    const list = [at(3, [sprint]), at(2)];
    expect([foldOrderMoves(list), foldOrderMoves([])]).toEqual([list, []]);
  });
});
