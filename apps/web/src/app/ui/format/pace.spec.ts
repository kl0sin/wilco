import { durationWords, paceWords } from './pace';

describe('durationWords', () => {
  it('says minutes under an hour, hours under two days, else days, rounded down', () => {
    expect(
      [0, 40, 59, 60, 179, 47 * 60 + 59, 48 * 60, 5 * 1440 + 600].map((m) => durationWords(m)),
    ).toEqual(['1 min', '40 min', '59 min', '1 h', '2 h', '47 h', '2 days', '5 days']);
  });

  it('counts days in the clock’s own day: two working days of eight hours are 2 days', () => {
    expect([durationWords(480, 480), durationWords(959, 480), durationWords(960, 480)]).toEqual([
      '8 h',
      '15 h',
      '2 days',
    ]);
  });
});

describe('paceWords', () => {
  it('says the medians and the on-time ratio, each only when known', () => {
    expect(
      paceWords({ firstReplyMinutes: 180, solveMinutes: 960, onTimeInTen: 9, dayMinutes: 480 }),
    ).toBe('Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time');
    expect(
      paceWords({ firstReplyMinutes: 45, solveMinutes: null, onTimeInTen: null, dayMinutes: 1440 }),
    ).toBe('Last 30 days: first reply in 45 min');
  });

  it('says there is not enough yet under five requests', () => {
    expect(paceWords(null)).toBe('Not enough requests yet to show the pace.');
  });
});
