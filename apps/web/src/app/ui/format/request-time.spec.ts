import type { RequestClock } from '@wilco/contracts';
import { requestStateWords, requestTimeWords } from './request-time';

const NOW = new Date('2026-12-17T10:00:00.000Z'); // Thu 17 Dec, 11:00 in Warsaw
const ZONE = 'Europe/Warsaw';
const words = (clock: RequestClock, now = NOW, zone = ZONE) =>
  requestTimeWords(clock, now, zone, 'en-US');
const due = (target: 'reply' | 'solve', at: string, soonAt = '2026-12-31T00:00:00.000Z') =>
  ({ kind: 'due', target, at, soonAt }) as const;

describe('requestTimeWords', () => {
  it('says how long a request has waited, with no short form', () => {
    expect(words({ kind: 'waiting', since: '2026-12-15T09:00:00.000Z' })).toEqual({
      text: 'Waiting 2 days',
      short: null,
      tone: 'plain',
    });
    expect(words({ kind: 'waiting', since: '2026-12-16T15:00:00.000Z' }).text).toBe('Waiting 19 h');
    expect(words({ kind: 'waiting', since: '2026-12-17T09:59:30.000Z' }).text).toBe(
      'Waiting 1 min',
    );
  });

  it('says a first reply is due in so long, and turns soon at soonAt', () => {
    const clock = due('reply', '2026-12-17T10:40:00.000Z', '2026-12-17T10:00:00.000Z');
    expect(words(clock)).toEqual({
      text: 'Reply due in 40 min',
      short: 'Due in 40 min',
      tone: 'soon',
    });
    expect(words(clock, new Date('2026-12-17T09:59:59.999Z')).tone).toBe('plain');
  });

  it('says a solve time today, within six days and later', () => {
    expect(words(due('solve', '2026-12-17T15:00:00.000Z'))).toEqual({
      text: 'Solve by 16:00',
      short: 'By 16:00',
      tone: 'plain',
    });
    expect(words(due('solve', '2026-12-17T23:30:00.000Z')).text).toBe('Solve by Fri 00:30');
    expect(words(due('solve', '2026-12-23T14:20:00.000Z')).text).toBe('Solve by Wed 15:20');
    expect(words(due('solve', '2026-12-24T14:20:00.000Z')).text).toBe('Solve by Thu 24 Dec');
  });

  it('counts days in the viewer’s zone: just before midnight in Warsaw is still today', () => {
    expect(words(due('solve', '2026-12-17T22:59:00.000Z')).text).toBe('Solve by 23:59');
    expect(words(due('solve', '2026-12-17T22:59:00.000Z'), NOW, 'UTC').text).toBe('Solve by 22:59');
    expect(words(due('solve', '2026-12-17T23:00:00.000Z')).text).toBe('Solve by Fri 00:00');
  });

  it('keeps the wall clock across the October change to winter time', () => {
    const before = new Date('2026-10-24T10:00:00.000Z'); // Sat 24 Oct, 12:00 CEST
    expect(words(due('solve', '2026-10-26T08:00:00.000Z'), before).text).toBe('Solve by Mon 09:00');
  });

  it('says how late, from the due time on', () => {
    expect(words(due('reply', '2026-12-17T08:00:00.000Z'))).toEqual({
      text: 'Reply 2 h late',
      short: '2 h late',
      tone: 'late',
    });
    expect(words(due('solve', '2026-12-14T10:00:00.000Z')).text).toBe('Solve 3 days late');
    expect(words(due('reply', '2026-12-17T10:00:00.000Z')).tone).toBe('late');
  });
});

describe('requestStateWords', () => {
  it('says Fixed, not out yet', () => {
    expect(requestStateWords('fixed')).toBe('Fixed, not out yet');
    expect(requestStateWords('closed')).toBe('Closed');
    expect(requestStateWords('solved')).toBe('Solved');
  });
});
