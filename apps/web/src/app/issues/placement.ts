import type { IssueListItem, Place, Sprint } from '@wilco/contracts';

/** A list of the backlog page: the backlog, or a sprint by its number. */
export type ListId = 'backlog' | number;
export type Lists = ReadonlyMap<ListId, readonly IssueListItem[]>;

/** Why the server refused `POST /projects/:key/order` (plan Task 10), read once for the backlog page and the issue page's Sprint row: an archived project its own reason, 403 or 404 a right or a project that went, a 409 or a 422 an order or a sprint that changed meanwhile (the sprint ended, the issue is done); anything else was not saved. */
export function orderRefusal(result: {
  status: number;
  error: { code: string };
}): 'gone' | 'forbidden' | 'archived' | 'not_saved' {
  if (result.error.code === 'project_archived') return 'archived';
  if (result.status === 403 || result.status === 404) return 'forbidden';
  if (result.status === 409 || result.status === 422) return 'gone';
  return 'not_saved';
}

/** Why the server refused `POST /projects/:key/undo` (undo design), shared by the board and the backlog: the card moved, was edited, or the order around its old place changed meanwhile; the workflow, a status's resolutions or a sprint's end refuse the way back; the right or the project went; it is no longer there (or the move is not one to put back); the drop wrote nothing to put back (`nothing_written`, the web's own); anything else was not saved. */
export type UndoReason =
  | 'moved'
  | 'edited'
  | 'place'
  | 'not_allowed'
  | 'resolution_invalid'
  | 'resolution_required'
  | 'sprint_ended'
  | 'epic_gone'
  | 'forbidden'
  | 'archived'
  | 'gone'
  | 'unchanged'
  | 'not_saved';

const UNDO_CODES: Readonly<Record<string, UndoReason>> = {
  moved_meanwhile: 'moved',
  changed_meanwhile: 'edited',
  place_changed: 'place',
  transition_not_allowed: 'not_allowed',
  resolution_invalid: 'resolution_invalid',
  resolution_required: 'resolution_required',
  sprint_ended: 'sprint_ended',
  epic_gone: 'epic_gone',
  project_archived: 'archived',
  issue_not_found: 'gone',
  move_not_found: 'gone',
  nothing_written: 'unchanged',
};

/** By the code first (a 404 of the issue or the move is "no longer there", not a lost right); `sprint` carries the server's sentence naming the sprint, `epic` the one naming the epic that is gone (epics design, "Undo"). */
export function undoReason(result: { status: number; error: { code: string; message: string } }): {
  reason: UndoReason;
  sprint?: string;
  epic?: string;
} {
  const { code } = result.error;
  const reason = Object.hasOwn(UNDO_CODES, code)
    ? (UNDO_CODES[code] as UndoReason)
    : result.status === 403 || result.status === 404
      ? 'forbidden'
      : 'not_saved';
  if (reason === 'sprint_ended') return { reason, sprint: result.error.message };
  return reason === 'epic_gone' ? { reason, epic: result.error.message } : { reason };
}

/** The place of an issue dropped at `index` of `list`, a list that no longer holds it: after the issue above the gap, before the first, or the top of an empty list (plan decision 3). */
export function placeForDrop(list: readonly IssueListItem[], index: number): Place {
  const above = list[index - 1];
  if (above) return { after: above.key };
  const below = list[index];
  return below ? { before: below.key } : { at: 'top' };
}

/** Alt+ArrowUp or Alt+ArrowDown: one place within the list, or null at its end (plan decision 30). */
export function placeForStep(
  list: readonly IssueListItem[],
  key: string,
  step: -1 | 1,
): Place | null {
  const index = list.findIndex((item) => item.key === key);
  const neighbour = index < 0 ? undefined : list[index + step];
  if (!neighbour) return null;
  return step === -1 ? { before: neighbour.key } : { after: neighbour.key };
}

/** The lists after a move as the server will order them: the optimistic picture (plan decision 27). The block keeps the order of `keys`, and done rows stay at the list's foot. `complete` is false for a target with pages not loaded yet: a place past its loaded rows (the bottom, or an anchor it does not show) is not known, so the block leaves its list and shows when its page comes, as a new issue does. */
export function applyPlace(
  lists: Lists,
  keys: readonly string[],
  to: ListId,
  place: Place,
  complete = true,
): Map<ListId, IssueListItem[]> {
  const moving: IssueListItem[] = [];
  const next = new Map<ListId, IssueListItem[]>();
  for (const [id, items] of lists)
    next.set(
      id,
      items.filter((item) => {
        if (!keys.includes(item.key)) return true;
        moving.push(item);
        return false;
      }),
    );
  moving.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
  const target = next.get(to) ?? [];
  const anchor = place.before ?? place.after;
  const found = anchor === undefined ? -1 : target.findIndex((item) => item.key === anchor);
  if (found < 0 && place.at !== 'top' && !complete) return next;
  // ponytail: an anchor this page does not show (never sent by it), or a move that keeps the order, lands at the end until the next load.
  const at =
    found >= 0
      ? place.before !== undefined
        ? found
        : found + 1
      : place.at === 'top'
        ? 0
        : target.length;
  const placed = [...target.slice(0, at), ...moving, ...target.slice(at)];
  // A sprint's list shows its open issues first and its done ones at the foot (plan decision 18), whatever their ranks.
  next.set(to, [...movable(placed), ...placed.filter(isDone)]);
  return next;
}

/** A done issue stays where it was done (plan decision 38): it has no handle, no step and no drop position. */
export const isDone = (item: IssueListItem): boolean => item.status.category === 'done';
/** The open part of a list (a sprint's done rows sit at its foot): drops, steps and the menu work on this only. */
export const movable = (list: readonly IssueListItem[]): IssueListItem[] =>
  list.filter((item) => !isDone(item));

/** True when `keys` already sit, in that order, at `place` of `list`: a drop back where it was sends nothing. A place that names nothing keeps the order, so it is where the block is. */
export function samePlace(
  list: readonly IssueListItem[],
  keys: readonly string[],
  place: Place,
): boolean {
  const at = list.findIndex((item) => item.key === keys[0]);
  if (at < 0 || keys.some((key, i) => list[at + i]?.key !== key)) return false;
  if (place.at === 'top') return at === 0;
  if (place.at === 'bottom') return at + keys.length === list.length;
  if (place.after !== undefined) return list[at - 1]?.key === place.after;
  if (place.before !== undefined) return list[at + keys.length]?.key === place.before;
  return true;
}

/** One way the Move to menu moves a row (plan decision 30). */
export interface MenuMove {
  kind: 'up' | 'down' | 'top' | 'bottom' | 'list';
  to: ListId;
  place: Place;
}

/** The Move to menu of the row `key` of the list `from`: one place up and down, its list's ends where it is not already, then every other list; a sprint is entered at its bottom, the backlog at its top. Nothing for a done row (plan decisions 30, 38). */
export function menuMoves(
  from: ListId,
  list: readonly IssueListItem[],
  key: string,
  sprints: readonly Pick<Sprint, 'number'>[],
): MenuMove[] {
  const open = movable(list);
  const index = open.findIndex((item) => item.key === key);
  if (index < 0) return [];
  const up = placeForStep(open, key, -1);
  const down = placeForStep(open, key, 1);
  return [
    ...(up ? [{ kind: 'up' as const, to: from, place: up }] : []),
    ...(down ? [{ kind: 'down' as const, to: from, place: down }] : []),
    ...(index > 0 ? [{ kind: 'top' as const, to: from, place: { at: 'top' as const } }] : []),
    ...(index < open.length - 1
      ? [{ kind: 'bottom' as const, to: from, place: { at: 'bottom' as const } }]
      : []),
    ...sprints
      .filter((sprint) => sprint.number !== from)
      .map((sprint) => ({
        kind: 'list' as const,
        to: sprint.number,
        place: { at: 'bottom' as const },
      })),
    ...(from === 'backlog'
      ? []
      : [{ kind: 'list' as const, to: 'backlog' as const, place: { at: 'top' as const } }]),
  ];
}
