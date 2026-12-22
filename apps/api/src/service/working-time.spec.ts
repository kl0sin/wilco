import {
  addWorkingMinutes,
  type Clock,
  dayMinutes,
  workingMinutesBetween,
  writeUntil,
} from './working-time.js';

// Monday to Friday 09:00 to 17:00 in Warsaw (Customer Service design, "Targets, per project"). December is CET, UTC+1.
const OFFICE: Clock = { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00', zone: 'Europe/Warsaw' };
// 2026-12-18 is a Friday.
const warsaw = (local: string) => new Date(`${local}+01:00`);
const summer = (local: string) => new Date(`${local}+02:00`);

describe('addWorkingMinutes', () => {
  it.each([
    ['Friday 16:00 + 3 days is Wednesday 16:00', '2026-12-18T16:00', 3 * 480, '2026-12-23T16:00'],
    ['Friday 16:30 + 60 is Monday 09:30', '2026-12-18T16:30', 60, '2026-12-21T09:30'],
    ['Saturday 10:00 + 30 is Monday 09:30', '2026-12-19T10:00', 30, '2026-12-21T09:30'],
    ['Thursday 08:00 + 30 is Thursday 09:30', '2026-12-17T08:00', 30, '2026-12-17T09:30'],
    ['Friday 16:00 + 60 ends the day', '2026-12-18T16:00', 60, '2026-12-18T17:00'],
    ['Monday 09:30 − 60 is Friday 16:30', '2026-12-21T09:30', -60, '2026-12-18T16:30'],
    ['Wednesday 16:00 − 3 days is Friday 16:00', '2026-12-23T16:00', -3 * 480, '2026-12-18T16:00'],
  ])('%s', (_label, at, minutes, expected) => {
    expect(addWorkingMinutes(warsaw(at), minutes, OFFICE)).toEqual(warsaw(expected));
  });

  it('counts local hours across the end of daylight saving (25 October 2026)', () => {
    // Monday after the change: 09:00 CET + 480 is 17:00 CET.
    expect(addWorkingMinutes(warsaw('2026-10-26T09:00'), 480, OFFICE)).toEqual(
      warsaw('2026-10-26T17:00'),
    );
    // Friday before it, 16:00 CEST, + one working day is Monday 16:00 CET: 49 hours of the wall clock, 50 of time.
    expect(addWorkingMinutes(summer('2026-10-23T16:00'), 480, OFFICE)).toEqual(
      warsaw('2026-10-26T16:00'),
    );
  });

  it('adds plain time around the clock', () => {
    expect(addWorkingMinutes(warsaw('2026-12-19T23:00'), 90, null)).toEqual(
      warsaw('2026-12-20T00:30'),
    );
  });

  it('reads the hours in the clock’s own zone', () => {
    const newYork: Clock = { ...OFFICE, zone: 'America/New_York' };
    // 15:00 in Warsaw is 09:00 in New York (EST, UTC−5).
    expect(addWorkingMinutes(warsaw('2026-12-17T15:00'), 30, newYork)).toEqual(
      warsaw('2026-12-17T15:30'),
    );
    expect(addWorkingMinutes(warsaw('2026-12-17T14:00'), 0, newYork)).toEqual(
      warsaw('2026-12-17T15:00'),
    );
  });
});

describe('workingMinutesBetween', () => {
  it.each([
    ['Friday 16:00 to Monday 10:00', '2026-12-18T16:00', '2026-12-21T10:00', 120],
    ['a whole working week', '2026-12-14T00:00', '2026-12-21T00:00', 5 * 480],
    ['a weekend', '2026-12-19T00:00', '2026-12-21T09:00', 0],
    ['backwards', '2026-12-21T10:00', '2026-12-18T16:00', 0],
    ['inside one day', '2026-12-17T10:15', '2026-12-17T12:45', 150],
  ])('%s', (_label, from, to, expected) => {
    expect(workingMinutesBetween(warsaw(from), warsaw(to), OFFICE)).toBe(expected);
  });

  it('measures plain time around the clock', () => {
    expect(
      workingMinutesBetween(warsaw('2026-12-18T16:00'), warsaw('2026-12-21T10:00'), null),
    ).toBe(66 * 60);
  });

  it('agrees with addWorkingMinutes across the change of time', () => {
    const start = summer('2026-10-23T11:00');
    expect(workingMinutesBetween(start, addWorkingMinutes(start, 1000, OFFICE), OFFICE)).toBe(1000);
  });
});

describe('dayMinutes', () => {
  it('is a whole day around the clock and one working day in working hours', () => {
    expect(dayMinutes(null)).toBe(1440);
    expect(dayMinutes(OFFICE)).toBe(480);
  });
});

// A week to answer (solved-when-shipped design, decision 3; the owner's call of 2026-12-22): the customer can write until the end of the seventh day after the tell, midnight in the request's zone.
describe('writeUntil', () => {
  // Told Tuesday 22 December at 09:00 in Warsaw: the last day is Tuesday 29 December there.
  const told = warsaw('2026-12-22T09:00');

  it('names the seventh day after the tell and holds it to midnight in the zone', () => {
    expect(writeUntil(told, told, 'Europe/Warsaw')).toBe('2026-12-29');
    // Later in the day than the tell, past 168 hours: still taken.
    expect(writeUntil(told, warsaw('2026-12-29T15:00'), 'Europe/Warsaw')).toBe('2026-12-29');
    expect(writeUntil(told, warsaw('2026-12-29T23:59'), 'Europe/Warsaw')).toBe('2026-12-29');
    expect(writeUntil(told, warsaw('2026-12-30T00:01'), 'Europe/Warsaw')).toBeNull();
  });

  it('counts the day in the zone, not in UTC', () => {
    // 23:30 in Warsaw is 22:30 UTC: the same instant is the 22nd there and in UTC, 08:30 on the 23rd in Tokyo.
    const late = warsaw('2026-12-22T23:30');
    expect(writeUntil(late, late, 'Europe/Warsaw')).toBe('2026-12-29');
    expect(writeUntil(late, late, 'Asia/Tokyo')).toBe('2026-12-30');
    // 00:30 in Warsaw is still the 21st in UTC.
    const early = warsaw('2026-12-22T00:30');
    expect(writeUntil(early, early, 'Europe/Warsaw')).toBe('2026-12-29');
    expect(writeUntil(early, early, 'UTC')).toBe('2026-12-28');
    // 00:10 on the 29th in Warsaw is still the 28th in UTC; 01:10 there is past it.
    expect(writeUntil(early, warsaw('2026-12-29T00:10'), 'UTC')).toBe('2026-12-28');
    expect(writeUntil(early, warsaw('2026-12-29T01:10'), 'UTC')).toBeNull();
  });

  it('ends at local midnight across the end of daylight saving (25 October 2026)', () => {
    const before = summer('2026-10-20T09:00');
    expect(writeUntil(before, warsaw('2026-10-27T23:59'), 'Europe/Warsaw')).toBe('2026-10-27');
    expect(writeUntil(before, warsaw('2026-10-28T00:01'), 'Europe/Warsaw')).toBeNull();
  });

  it('reads a zone the runtime does not know as UTC', () => {
    const early = warsaw('2026-12-22T00:30');
    expect(writeUntil(early, early, 'Mars/Olympus')).toBe('2026-12-28');
  });
});
