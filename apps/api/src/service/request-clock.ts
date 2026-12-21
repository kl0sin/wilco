import type { PortalState, RequestClock, StatusCategory } from '@wilco/contracts';
import { addWorkingMinutes, type Clock, workingMinutesBetween } from './working-time.js';

// The one time a request shows (Customer Service design, "Keeping requests in sight"): the due time of the target not yet met (a request solved and opened again has met its solve target), or, without one, how long it has waited. `soonAt`: from then the due time turns orange, the last quarter of the target and at least its last working hour.
export function requestClock(r: {
  resolvedAt: Date | null;
  createdAt: Date;
  waitingSince: Date | null;
  firstReplyDueAt: Date | null;
  firstReplyMinutes: number | null;
  solveDueAt: Date | null;
  solveMinutes: number | null;
  clock: Clock;
}): RequestClock | null {
  if (r.resolvedAt !== null) return null;
  const due = (target: 'reply' | 'solve', at: Date): RequestClock => {
    const length = workingMinutesBetween(r.createdAt, at, r.clock);
    const soon = Math.max(Math.ceil(length / 4), 60);
    return {
      kind: 'due',
      target,
      at: at.toISOString(),
      soonAt: addWorkingMinutes(at, -soon, r.clock).toISOString(),
    };
  };
  if (r.firstReplyMinutes === null && r.firstReplyDueAt !== null)
    return due('reply', r.firstReplyDueAt);
  if (r.solveMinutes === null && r.solveDueAt !== null) return due('solve', r.solveDueAt);
  if (r.waitingSince !== null) return { kind: 'waiting', since: r.waitingSince.toISOString() };
  return null;
}

// Done (solved-when-shipped design, "Told, stored once"): with the team while the customer wrote after Done and waits (settled 1), else Closed with a resolution (only won't-do statuses ask one), Solved once its customer was told for this Done, else Fixed (its fix on its way). Otherwise the team replied when it spoke last, else the request is with the team.
export function portalState(r: {
  category: StatusCategory;
  resolution: string | null;
  waitingSince: Date | null;
  told: boolean;
  wroteAfterDone: boolean;
}): PortalState {
  if (r.category === 'done') {
    if (r.waitingSince !== null && r.wroteAfterDone) return 'with_team';
    if (r.resolution) return 'closed';
    return r.told ? 'solved' : 'fixed';
  }
  return r.waitingSince === null ? 'team_replied' : 'with_team';
}
