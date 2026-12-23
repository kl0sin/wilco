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
  const told = { told: true, wroteAfterDone: false };
  it.each([
    [{ category: 'done', resolution: "Won't do", waitingSince: null, ...told }, 'closed'],
    [{ category: 'done', resolution: null, waitingSince: new Date(), ...told }, 'solved'],
    [{ category: 'in_progress', resolution: null, waitingSince: null, ...told }, 'team_replied'],
    [{ category: 'todo', resolution: null, waitingSince: new Date(), ...told }, 'with_team'],
  ] as const)('%j is %s', (request, expected) => {
    expect(portalState(request)).toBe(expected);
  });

  // Solved-when-shipped design, "Told, stored once" and settled 1.
  it('says fixed while done and not told, solved once told, closed with a resolution, and with the team while a message after Done waits', () => {
    const done = { category: 'done', resolution: null, waitingSince: null } as const;
    expect(portalState({ ...done, told: false, wroteAfterDone: false })).toBe('fixed');
    expect(portalState({ ...done, told: true, wroteAfterDone: false })).toBe('solved');
    expect(
      portalState({ ...done, resolution: "Won't do", told: true, wroteAfterDone: false }),
    ).toBe('closed');
    // A wait from before Done is answered by the Done; one after it is the team's.
    const waiting = { ...done, waitingSince: new Date() };
    expect(portalState({ ...waiting, told: false, wroteAfterDone: false })).toBe('fixed');
    expect(portalState({ ...waiting, told: false, wroteAfterDone: true })).toBe('with_team');
    expect(portalState({ ...waiting, told: true, wroteAfterDone: true })).toBe('with_team');
    expect(
      portalState({ ...waiting, resolution: "Won't do", told: true, wroteAfterDone: true }),
    ).toBe('with_team');
  });
});
