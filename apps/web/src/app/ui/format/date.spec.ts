import { formatDate as angularFormatDate } from '@angular/common';
import { formatDate } from './date';

const PATTERNS = [
  'd MMM',
  'd MMM y',
  'EEE d MMM',
  'EEE HH:mm',
  'HH:mm',
  'EEE d MMM, HH:mm',
  'EEE d MMM y, HH:mm',
];
const TIMES = [
  '2026-01-05T00:00:00Z',
  '2026-02-28T23:59:00Z',
  '2025-09-14T07:05:00Z',
  '2026-11-19T09:12',
  '2024-02-29T12:30:45.123Z',
  '2026-12-31T23:00:00+02:00',
  '2026-12-02T09:36:00.000000Z',
  '2026-11-19',
];

describe('formatDate', () => {
  it("writes what Angular's formatDate writes for every pattern the app uses, in the viewer's zone and in UTC", () => {
    for (const time of TIMES)
      for (const pattern of PATTERNS) {
        expect(formatDate(time, pattern)).toBe(angularFormatDate(time, pattern, 'en-US'));
        expect(formatDate(time, pattern, 'en-US', 'UTC')).toBe(
          angularFormatDate(time, pattern, 'en-US', 'UTC'),
        );
      }
  });

  it('takes a Date and a number as Angular does', () => {
    const at = new Date(2026, 10, 3, 14, 7);
    expect(formatDate(at, 'EEE d MMM, HH:mm')).toBe('Tue 3 Nov, 14:07');
    expect(formatDate(at.getTime(), 'd MMM y')).toBe('3 Nov 2026');
  });

  it('throws for a value that is no time, as Angular does', () => {
    expect(() => formatDate('soon', 'd MMM')).toThrow();
  });
});
