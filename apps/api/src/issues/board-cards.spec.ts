import { isStuck } from './board-cards.js';

describe('isStuck', () => {
  it.each([
    [5, { median: 1, stays: 10 }, true],
    [3, { median: 1, stays: 10 }, false], // not past usual + 2
    [4, { median: 1, stays: 10 }, true],
    [5, { median: 1, stays: 9 }, false], // too little history
    [9, { median: 4, stays: 30 }, true], // past twice the usual
    [8, { median: 4, stays: 30 }, false],
    [0, { median: 0.2, stays: 30 }, false],
  ])('a card %i days in a status with %o is stuck: %s', (days, usual, expected) => {
    expect(isStuck(days, usual)).toBe(expected);
  });
  it('is never stuck without any history of the status', () => {
    expect(isStuck(40, undefined)).toBe(false);
  });
});
