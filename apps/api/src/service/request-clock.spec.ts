import { portalState, requestClock } from './request-clock.js';
import type { Clock } from './working-time.js';

const OFFICE: Clock = { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00', zone: 'Europe/Warsaw' };
const warsaw = (local: string) => new Date(`${local}+01:00`);
const iso = (local: string) => warsaw(local).toISOString();

describe('requestClock', () => {
  const base = {
    resolvedAt: null,
    createdAt: warsaw('2026-12-17T10:00'),
    waitingSince: warsaw('2026-12-17T10:00'),
    firstReplyDueAt: null,
    firstReplyMinutes: null,
    solveDueAt: null,
    solveMinutes: null,
    clock: OFFICE,
  };

  it('is nothing for a solved request', () => {
    expect(
      requestClock({
        ...base,
        resolvedAt: warsaw('2026-12-17T11:00'),
        solveDueAt: warsaw('2026-12-21T10:00'),
      }),
    ).toBeNull();
  });
  it('waits from the oldest unanswered message without targets, and is nothing once answered', () => {
    expect(requestClock(base)).toEqual({ kind: 'waiting', since: iso('2026-12-17T10:00') });
    expect(requestClock({ ...base, waitingSince: null })).toBeNull();
  });
  it('shows the reply due until it is met, then the solve due', () => {
    const targets = {
      ...base,
      firstReplyDueAt: warsaw('2026-12-17T14:00'),
      solveDueAt: warsaw('2026-12-21T10:00'),
    };
    expect(requestClock(targets)).toEqual({
      kind: 'due',
      target: 'reply',
      at: iso('2026-12-17T14:00'),
      soonAt: iso('2026-12-17T13:00'),
    });
    expect(requestClock({ ...targets, firstReplyMinutes: 30 })).toEqual({
      kind: 'due',
      target: 'solve',
      at: iso('2026-12-21T10:00'),
      // Two working days (960 minutes): the last quarter is four working hours.
      soonAt: iso('2026-12-18T14:00'),
    });
  });
  it('turns soon an hour before the end of a short target, at the least', () => {
    expect(requestClock({ ...base, firstReplyDueAt: warsaw('2026-12-17T12:00') })).toMatchObject({
      target: 'reply',
      soonAt: iso('2026-12-17T11:00'),
    });
  });
  it('shows no solve due once the request was solved, opened again or not', () => {
    expect(
      requestClock({
        ...base,
        firstReplyDueAt: warsaw('2026-12-17T14:00'),
        firstReplyMinutes: 20,
        solveDueAt: warsaw('2026-12-21T10:00'),
        solveMinutes: 300,
      }),
    ).toEqual({ kind: 'waiting', since: iso('2026-12-17T10:00') });
  });
  it('falls back to waiting when the reply was met and there is no solve target', () => {
    expect(
      requestClock({ ...base, firstReplyDueAt: warsaw('2026-12-17T14:00'), firstReplyMinutes: 20 }),
    ).toEqual({ kind: 'waiting', since: iso('2026-12-17T10:00') });
  });
});

describe('portalState', () => {
  it.each([
    [{ category: 'done', resolution: "Won't do", waitingSince: null }, 'closed'],
    [{ category: 'done', resolution: null, waitingSince: new Date() }, 'solved'],
    [{ category: 'in_progress', resolution: null, waitingSince: null }, 'team_replied'],
    [{ category: 'todo', resolution: null, waitingSince: new Date() }, 'with_team'],
  ] as const)('%j is %s', (request, expected) => {
    expect(portalState(request)).toBe(expected);
  });
});
