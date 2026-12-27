import type { Issue, ProjectDetail, Status, Transition } from '@wilco/contracts';
import { lanesOf } from './board';

export interface MoveTarget {
  status: Status;
  transition: Transition;
  direction: 'forward' | 'done' | 'back';
}
export interface MoveTargets {
  /** Forward (nearest first), then done, then back (nearest first). */
  allowed: readonly MoveTarget[];
  /** The project's other statuses, in its order, the current one left out. */
  locked: readonly Status[];
  /** A status id: the first forward target (in a delivery project, the first not drawn with the red ring, `st-reopened`), else the first done one for an open issue, else none. */
  preselect: string | null;
}

/** The moves from `status` as the API reads them for an issue (`issue.service.ts`): from any status or from this one, never to itself, to a status the project still has, by the target's place in the project then by id. For a header drawn from a row's seed, which carries no transitions. */
export function transitionsFrom(project: ProjectDetail, status: Status): Transition[] {
  const place = new Map(project.statuses.map((each, at) => [each.id, at]));
  return project.transitions
    .filter(
      (each) =>
        (each.fromStatusId === null || each.fromStatusId === status.id) &&
        each.toStatusId !== status.id &&
        place.has(each.toStatusId),
    )
    .sort(
      (a, b) => place.get(a.toStatusId)! - place.get(b.toStatusId)! || a.id.localeCompare(b.id),
    );
}

/** "Send to"'s status for an issue in `status` (the issue page's, `orderTargets`' preselect: the next column, passing over a red ring in a delivery project), for a person who may move it; null for none. */
export function sendTo(project: ProjectDetail, status: Status): Status | null {
  const targets = orderTargets(project, { status, transitions: transitionsFrom(project, status) });
  return targets.allowed.find((target) => target.status.id === targets.preselect)?.status ?? null;
}

/** The command menu's Move step (design 2026-11-24, the actions table): the issue's allowed targets ordered by their place in the project's lanes (`lanesOf`, open then done), one per target status, the transition from the current status winning over one from any status. From a done status every open target is backward, so a done issue preselects nothing and a backward move is never preselected. In a delivery project the next step is the first forward target not drawn with the red ring (`st-reopened`, the colour a reopen status carries: To do goes to In progress, not to Reopened beside it, flow scan 2026-12-18; Backlog goes to Selected for development, the owner's choice of 2026-12-24), else the first forward one; an idea's stages go one by one. */
export function orderTargets(
  project: ProjectDetail,
  issue: Pick<Issue, 'status' | 'transitions'>,
): MoveTargets {
  const { open, done } = lanesOf(project);
  const lanes = [...open, ...done];
  const here = lanes.findIndex((status) => status.id === issue.status.id);
  const isDone = issue.status.category === 'done';
  const chosen = new Map<string, Transition>();
  for (const transition of issue.transitions) {
    if (transition.toStatusId === issue.status.id) continue;
    const known = chosen.get(transition.toStatusId);
    if (!known || (known.fromStatusId === null && transition.fromStatusId === issue.status.id))
      chosen.set(transition.toStatusId, transition);
  }
  const targets = lanes.flatMap((status, at): (MoveTarget & { at: number })[] => {
    const transition = chosen.get(status.id);
    if (!transition) return [];
    const direction =
      status.category === 'done' ? 'done' : !isDone && at > here ? 'forward' : 'back';
    return [{ status, transition, direction, at }];
  });
  const of = (direction: MoveTarget['direction']) =>
    targets.filter((target) => target.direction === direction);
  const allowed = [...of('forward'), ...of('done'), ...of('back').reverse()].map(
    ({ status, transition, direction }) => ({ status, transition, direction }),
  );
  const forward = of('forward');
  const started =
    project.kind === 'delivery'
      ? forward.find((target) => target.status.color !== 'st-reopened')
      : undefined;
  const first = started ?? forward[0] ?? (isDone ? undefined : of('done')[0]);
  return {
    allowed,
    locked: lanes.filter((status) => status.id !== issue.status.id && !chosen.has(status.id)),
    preselect: first?.status.id ?? null,
  };
}
