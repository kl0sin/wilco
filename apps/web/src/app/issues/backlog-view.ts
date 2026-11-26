import type { BacklogView } from './backlog.store';
import type { GroupId } from './placement';

/** The backlog's view and folds are remembered per browser (epics design, question 6), as `activity-show.ts` keeps the Activity filter; storage blocked or broken reads as grouped with every fold open. */
const VIEW = 'wilco:backlog:view';
const closedKey = (project: string) => `wilco:backlog:${project}:closed`;

/** The view last chosen in this browser; Grouped by epic, the default, when none is stored. */
export function readView(): BacklogView {
  try {
    return localStorage.getItem(VIEW) === 'one' ? 'one' : 'grouped';
  } catch {
    return 'grouped';
  }
}

/** Never throws. */
export function rememberView(view: BacklogView): void {
  try {
    localStorage.setItem(VIEW, view);
  } catch {
    // Blocked storage: grouped next time.
  }
}

/** The groups of `project` whose folds were closed, stored as the epics' keys ("none" for No epic). */
export function readClosed(project: string): GroupId[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(closedKey(project)) ?? '[]');
    return Array.isArray(stored)
      ? stored
          .filter((key): key is string => typeof key === 'string')
          .map((key) => `epic:${key}` as const)
      : [];
  } catch {
    return [];
  }
}

/** Never throws. */
export function rememberClosed(project: string, closed: Iterable<GroupId>): void {
  try {
    const keys = [...closed].map((id) => id.slice('epic:'.length));
    localStorage.setItem(closedKey(project), JSON.stringify(keys));
  } catch {
    // Blocked storage: every fold open next time.
  }
}
