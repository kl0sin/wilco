import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NOW } from './now';
import { RelativeTimePipe, daysAgo, relativeTime, sentenceTime } from './relative-time';

const NOW_ISO = '2026-11-20T14:35:00Z';

describe('RelativeTimePipe', () => {
  let pipe: RelativeTimePipe;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [RelativeTimePipe, { provide: NOW, useValue: () => new Date(NOW_ISO) }],
    });
    pipe = TestBed.inject(RelativeTimePipe);
  });

  it.each([
    ['2026-11-20T14:34:40Z', 'just now'],
    ['2026-11-20T14:35:20Z', 'just now'],
    ['2026-11-20T14:33:00Z', '2 minutes ago'],
    ['2026-11-20T14:34:00Z', '1 minute ago'],
    ['2026-11-20T11:35:00Z', '3 hours ago'],
    ['2026-11-19T15:00:00Z', '23 hours ago'],
    // Lower case: the words sit inside a sentence ("Last used yesterday"); a cell that shows them alone capitalises the first letter with CSS.
    ['2026-11-19T09:00:00Z', 'yesterday'],
    ['2026-11-12T09:00:00Z', '12 Nov'],
    ['2025-11-12T09:00:00Z', '12 Nov 2025'],
    ['2027-02-18T14:35:00Z', 'in 90 days'],
    ['2026-11-23T10:00:00Z', 'in 3 days'],
    ['2026-11-20T20:00:00Z', 'in 5 hours'],
    ['2026-11-20T14:50:00Z', 'in 15 minutes'],
    ['2026-11-21T14:35:00Z', 'in 1 day'],
  ])('says %s as %s', (iso, expected) => {
    expect(pipe.transform(iso)).toBe(expected);
  });

  it('takes another now when given one, and says nothing for a time it cannot read', () => {
    expect(pipe.transform('2026-11-20T14:33:00Z', new Date('2026-11-20T15:33:00Z'))).toBe(
      '1 hour ago',
    );
    expect(pipe.transform('not a time')).toBe('');
  });

  it('says it in the language of the page', () => {
    expect(relativeTime(new Date('2026-11-20T11:35:00Z'), new Date(NOW_ISO), 'pl')).toBe(
      '3 godziny temu',
    );
    expect(TestBed.inject(LOCALE_ID)).toBe('en-US');
  });
});

describe('sentenceTime', () => {
  // Local times: the day a time falls on is the viewer's.
  const now = new Date(2026, 10, 27, 14, 0);
  it.each([
    [new Date(2026, 10, 27, 13, 59, 40), 'just now', false],
    [new Date(2026, 10, 27, 12, 0), '2 hours ago', false],
    [new Date(2026, 10, 26, 9, 0), 'yesterday', false],
    // More than a day back and still yesterday on the calendar: relativeTime's own word.
    [new Date(2026, 10, 26, 8, 0), 'yesterday', false],
    // Two or more calendar days back: lastChange's day, said with "on", whatever the hours.
    [new Date(2026, 10, 25, 23, 0), 'Wed 25 Nov', true],
    [new Date(2026, 10, 3, 9, 0), '3 Nov', true],
  ])('words %s as %s, after "on" %s', (at, words, on) => {
    expect(sentenceTime(at, now)).toEqual({ words, on });
    expect(relativeTime(at, now)).toBe(words);
  });
});

// Connect and people design: People's "Seen …" and "…, used …" count calendar days, then weeks, then name the day.
describe('daysAgo', () => {
  const now = new Date(2026, 11, 10, 9, 0);
  it.each([
    [new Date(2026, 11, 10, 0, 5), 'today'],
    [new Date(2026, 11, 10, 18, 0), 'today'],
    [new Date(2026, 11, 9, 23, 50), 'yesterday'],
    [new Date(2026, 11, 7, 12, 0), '3 days ago'],
    [new Date(2026, 11, 4, 12, 0), '6 days ago'],
    [new Date(2026, 11, 3, 12, 0), '1 week ago'],
    [new Date(2026, 10, 26, 12, 0), '2 weeks ago'],
    [new Date(2026, 10, 13, 12, 0), '3 weeks ago'],
    [new Date(2026, 10, 12, 12, 0), '12 Nov'],
    [new Date(2025, 10, 11, 12, 0), '11 Nov 2025'],
    [new Date(Number.NaN), ''],
  ])('says %s as "%s"', (at, words) => {
    expect(daysAgo(at, now)).toBe(words);
  });
});
