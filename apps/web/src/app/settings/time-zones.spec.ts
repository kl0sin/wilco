import { dayIn, matchZone, offsetMinutes, zoneChange, zoneOption, zoneOptions } from './time-zones';

/** Tuesday 24 November 2026, 22:00 UTC: already Wednesday in Tokyo, still Tuesday in Warsaw. */
const LATE = new Date('2026-11-24T22:00:00Z');

describe('time zones', () => {
  it('names a zone by its city and region, with its offset and the time there now', () => {
    expect(zoneOption('Asia/Tokyo', LATE)).toMatchObject({
      value: 'Asia/Tokyo',
      city: 'Tokyo',
      region: 'Asia',
      offset: 'GMT+9',
      minutes: 540,
      time: '7:00 AM',
      label: 'Tokyo, Asia, GMT+9, 7:00 AM',
    });
    expect(zoneOption('America/Argentina/Buenos_Aires', LATE)).toMatchObject({
      city: 'Buenos Aires',
      region: 'America · Argentina',
      offset: 'GMT-3',
    });
    expect(zoneOption('UTC', LATE)).toMatchObject({
      city: 'UTC',
      region: 'Coordinated Universal Time',
      minutes: 0,
    });
  });

  it('shows today’s name of a city the browser still spells the old way, and keeps the old one searchable', () => {
    const calcutta = zoneOption('Asia/Calcutta', LATE);
    expect([calcutta.city, calcutta.offset]).toEqual(['Kolkata', 'GMT+5:30']);
    expect(matchZone(calcutta, 'calc')).toBe(true);
    expect(matchZone(calcutta, 'kolk')).toBe(true);
  });

  it('lists every zone the browser knows, UTC among them, west to east, the suggested ones first with their note', () => {
    const list = zoneOptions(LATE, ['Asia/Tokyo', 'Europe/Warsaw', 'America/New_York'], {
      browser: 'Europe/Warsaw',
      saved: 'UTC',
    });
    expect(list.map((zone) => [zone.value, zone.note ?? null])).toEqual([
      ['Europe/Warsaw', 'Your time zone'],
      ['UTC', 'Saved'],
      ['America/New_York', null],
      ['Asia/Tokyo', null],
    ]);
  });

  it('keeps a saved zone the browser does not list, and suggests the browser’s zone once when it is the saved one', () => {
    const list = zoneOptions(LATE, ['Asia/Tokyo'], { browser: 'Asia/Tokyo', saved: 'Etc/GMT-14' });
    expect(list.map((zone) => [zone.value, zone.note ?? null, zone.offset])).toEqual([
      ['Asia/Tokyo', 'Your time zone', 'GMT+9'],
      ['Etc/GMT-14', 'Saved', 'GMT+14'],
      ['UTC', null, 'GMT+0'],
    ]);
  });

  it.each([
    ['tok', true],
    ['asia tok', true],
    ['europe', false],
    ['japan', true],
    ['+9', true],
    ['gmt+9', true],
    ['UTC+09:00', true],
    ['+5:30', false],
    ['-3', false],
  ])('finds Tokyo by “%s”: %s', (query, found) => {
    expect(matchZone(zoneOption('Asia/Tokyo', LATE), query)).toBe(found);
  });

  it('reads the day and the offset in a zone', () => {
    expect([
      dayIn('UTC', LATE),
      dayIn('Asia/Tokyo', LATE),
      dayIn('America/New_York', LATE),
    ]).toEqual(['2026-11-24', '2026-11-25', '2026-11-24']);
    expect([offsetMinutes('Asia/Kolkata', LATE), offsetMinutes('America/St_Johns', LATE)]).toEqual([
      330, -210,
    ]);
  });

  it('says what a change of zone does to the organisation’s days before it is saved', () => {
    expect(zoneChange('UTC', 'Asia/Tokyo', LATE)).toEqual({
      ends: 'Days will end at midnight in Tokyo, 9 hours before midnight in UTC.',
      today:
        'It is already Wednesday, November 25 there, so “today” on every board and backlog becomes that day.',
      ending:
        'A running sprint whose last day is Tuesday, November 24 ends the next time anyone opens its project, and its unfinished issues move to the next sprint or the backlog. Changing the zone back does not reopen it.',
    });
    expect(zoneChange('Asia/Tokyo', 'UTC', LATE)).toEqual({
      ends: 'Days will end at midnight in UTC, 9 hours after midnight in Tokyo.',
      today:
        'It is still Tuesday, November 24 there, so “today” on every board and backlog becomes that day.',
      ending: null,
    });
    expect(zoneChange('Europe/London', 'Asia/Kolkata', LATE)).toMatchObject({
      ends: 'Days will end at midnight in Kolkata, 5 hours 30 minutes before midnight in London.',
    });
    expect(zoneChange('Europe/Warsaw', 'Europe/Berlin', LATE)).toEqual({
      ends: 'Days will end at midnight in Berlin, at the same moment as midnight in Warsaw.',
      today: null,
      ending: null,
    });
    expect(zoneChange('UTC', 'Europe/London', LATE).ends).toBe(
      'Days will end at midnight in London, at the same moment as midnight in UTC.',
    );
    expect(zoneChange('UTC', 'Africa/Lagos', LATE).ends).toBe(
      'Days will end at midnight in Lagos, 1 hour before midnight in UTC.',
    );
  });
});
