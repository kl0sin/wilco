import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NOW } from './now';
import { RelativeTimePipe, relativeTime } from './relative-time';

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
