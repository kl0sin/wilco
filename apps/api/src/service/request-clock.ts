import type { StatusCategory } from '@wilco/contracts';
import { addWorkingMinutes, type Clock, workingMinutesBetween } from './working-time.js';

// The one time a request shows (Customer Service design, "Keeping requests in sight"): the due time of the target not yet met, or, without one, how long it has waited. `soonAt`: from then the due time turns orange, the last quarter of the target and at least its last working hour. ponytail: declared here until the contracts carry it (plan, Task 12).
export type RequestClock =
  | { kind: 'waiting'; since: string }
  | { kind: 'due'; target: 'reply' | 'solve'; at: string; soonAt: string };

// The state in words a customer sees, never a workflow's status names (design, "The state in words"). ponytail: declared here until the portal's contracts carry it (plan, Task 9).
export type PortalState = 'solved' | 'closed' | 'team_replied' | 'with_team';

export function requestClock(r: {
  resolvedAt: Date | null;
  createdAt: Date;
  waitingSince: Date | null;
  firstReplyDueAt: Date | null;
  firstReplyMinutes: number | null;
  solveDueAt: Date | null;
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
  if (r.solveDueAt !== null) return due('solve', r.solveDueAt);
  if (r.waitingSince !== null) return { kind: 'waiting', since: r.waitingSince.toISOString() };
  return null;
}

// Done with a resolution (only won't-do statuses ask one) is Closed, done is Solved; otherwise the team replied when it spoke last, else the request is with the team.
export function portalState(r: {
  category: StatusCategory;
  resolution: string | null;
  waitingSince: Date | null;
}): PortalState {
  if (r.category === 'done') return r.resolution ? 'closed' : 'solved';
  return r.waitingSince === null ? 'team_replied' : 'with_team';
}
