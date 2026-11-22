import { addDays, daysBetween } from './sprint-settle.js';

describe('sprint days', () => {
  it.each([
    ['2026-11-26', 1, '2026-11-27'],
    ['2026-11-30', 1, '2026-12-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-28', 2, '2026-03-30'], // a summer-time change in Europe changes nothing in UTC
    ['2026-11-27', -11, '2026-11-16'],
  ])('adds to %s %i days: %s', (from, days, to) => {
    expect(addDays(from, days)).toBe(to);
    expect(daysBetween(from, to)).toBe(days);
  });
  it('counts the same days with the process 14 hours east of UTC', () => {
    const zone = 'Pacific/Kiritimati';
    const was = process.env.TZ;
    process.env.TZ = zone; // Node reads TZ again when it changes
    try {
      expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
      expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
      expect(daysBetween('2026-11-16', '2026-11-27')).toBe(11);
    } finally {
      if (was === undefined) delete process.env.TZ;
      else process.env.TZ = was;
    }
  });
});
