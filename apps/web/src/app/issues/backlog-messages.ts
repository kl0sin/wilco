import type { Place } from '@wilco/contracts';
import type { PlanReason } from './backlog.store';
import type { UndoReason } from './placement';
import type { DropAt } from './pointer-drag';

/** What the backlog page says when a move did not land (plan decision 34); a dropped move says nothing, the page moved on. */
export const PLAN_MESSAGES: Readonly<Record<Exclude<PlanReason, 'dropped'>, string>> = {
  gone: $localize`The backlog changed meanwhile. It was loaded again.`,
  forbidden: $localize`You can no longer plan in this project.`,
  archived: $localize`This project is archived.`,
  not_saved: $localize`Your change was not saved. Try again.`,
};

/** A refused field of the sprint dialog, by `${field}.${code}` as the server names it (decision 34: no message says "Start"). */
export const SPRINT_FIELD_MESSAGES: Readonly<Record<string, string>> = {
  'startDate.required': $localize`Choose the first day.`,
  'startDate.too_small': $localize`Choose today or a later day.`,
  'startDate.too_big': $localize`Choose a day within a year.`,
  'startDate.started': $localize`This sprint has begun: its first day stays.`,
  'startDate.chained': $localize`This sprint begins the day after the one before it ends.`,
  'endDate.required': $localize`Choose the last day.`,
  'endDate.too_small': $localize`The last day cannot be before the first day or in the past.`,
  'endDate.too_big': $localize`A sprint lasts at most four weeks.`,
  'name.too_small': $localize`Give the sprint a name.`,
  'name.reserved': $localize`Current, next and backlog are words assistants use. Choose another name.`,
  'name.too_big': $localize`Keep the name to 60 characters.`,
  'goal.too_big': $localize`Keep the goal to 200 characters.`,
};

/** What a move says, politely, when it is shown (plan decision 30): where the row went, by the neighbour it now has in its list, an end of its list, or the list it went to ("the backlog" or a sprint's name). */
export function moveSentence(
  key: string,
  within: boolean,
  place: Place,
  listName: string | null,
): string {
  if (!within)
    return listName === null
      ? $localize`Moved ${key}:key: to the backlog.`
      : $localize`Moved ${key}:key: to ${listName}:list:.`;
  if (place.before !== undefined) return $localize`Moved ${key}:key: above ${place.before}:other:.`;
  if (place.after !== undefined) return $localize`Moved ${key}:key: below ${place.after}:other:.`;
  return place.at === 'bottom'
    ? $localize`Moved ${key}:key: to the bottom.`
    : $localize`Moved ${key}:key: to the top.`;
}

/** What an Undo says once the card or row is shown back (undo design), on the board and the backlog: the column or list it went back to by name ("the backlog" for null), or, back in the same one, the card or row now above it, or the top. */
export function backSentence(
  key: string,
  within: boolean,
  above: string | null,
  listName: string | null,
): string {
  if (!within)
    return listName === null
      ? $localize`Moved ${key}:key: back to the backlog.`
      : $localize`Moved ${key}:key: back to ${listName}:list:.`;
  return above === null
    ? $localize`Moved ${key}:key: back to the top.`
    : $localize`Moved ${key}:key: back below ${above}:other:.`;
}

/** What an Undo the server refused says (undo design), on `page` (the issue page's for a parent change, epics design): the reason after "FLT-441 was not put back", then that the page was read again where it was. `from` is where the move put the card, `to` and `resolution` what it had; `sprint` the server's sentence naming an ended sprint. "It was moved", never "somebody": the later change may be the person's own, in another tab. */
export function undoMessage(
  reason: Exclude<UndoReason, 'not_saved'>,
  page: 'board' | 'backlog' | 'issue',
  key: string,
  names: {
    from?: string;
    to?: string;
    resolution?: string | null;
    sprint?: string;
    epic?: string;
  } = {},
): string {
  const loaded =
    page === 'board'
      ? $localize`The board was loaded again.`
      : page === 'issue'
        ? $localize`The issue was loaded again.`
        : $localize`The backlog was loaded again.`;
  const lead = (why: string) => `${why} ${loaded}`;
  switch (reason) {
    case 'moved':
      return lead($localize`${key}:key: was not put back: it was moved meanwhile.`);
    case 'edited':
      return lead(
        $localize`${key}:key: was not put back: it was edited meanwhile, and Undo never overwrites a change.`,
      );
    case 'place':
      return lead(
        $localize`${key}:key: was not put back: the order around its old place changed meanwhile.`,
      );
    case 'not_allowed':
      return lead(
        $localize`${key}:key: was not put back: the workflow no longer leads from ${names.from ?? ''}:from: back to ${names.to ?? ''}:to:.`,
      );
    case 'resolution_invalid':
      return lead(
        $localize`${key}:key: was not put back: ${names.to ?? ''}:to: no longer offers ${names.resolution ?? ''}:resolution:.`,
      );
    case 'resolution_required':
      return lead(
        $localize`${key}:key: was not put back: ${names.to ?? ''}:to: now asks for a resolution.`,
      );
    case 'sprint_ended':
      return lead($localize`${key}:key: was not put back: ${names.sprint ?? ''}:sprint:`);
    case 'epic_gone':
      return lead($localize`${key}:key: was not put back: ${names.epic ?? ''}:epic:`);
    case 'gone':
      return lead($localize`${key}:key: was not put back: it is no longer there.`);
    case 'unchanged':
      return lead($localize`${key}:key: was not put back: the move changed nothing to put back.`);
    case 'forbidden':
      return page === 'board'
        ? $localize`${key}:key: was not put back. You can no longer move cards in this project.`
        : $localize`${key}:key: was not put back. You can no longer plan in this project.`;
    case 'archived':
      return page === 'board'
        ? $localize`${key}:key: was not put back. This project is archived. Its board is read-only.`
        : $localize`${key}:key: was not put back. This project is archived.`;
  }
}

/** An Undo that was not saved: nothing changed, and the same Undo is offered again with it. */
export const undoNotSaved = (key: string): string =>
  $localize`${key}:key: was not put back. Your move was not saved. Try again.`;

/** Said at once when Undo is pressed for a card or row already shown elsewhere, or that a read shows changed since. */
export const undoMovedAlready = (key: string): string =>
  $localize`${key}:key: was not put back: it was moved meanwhile.`;
export const undoWithdrawn = (key: string): string =>
  $localize`${key}:key: changed meanwhile: it can no longer be put back.`;

/** What a move that changed a row's epic says in its toast (epics design, "Moves, one rule"): the epic it joined (`epic` null: it left its epic) and where, by the neighbour it now has, or at its place in the one order. */
export function joinSentence(key: string, epic: string | null, place: Place): string {
  if (epic === null) return $localize`${key}:key: left its epic.`;
  if (place.before !== undefined)
    return $localize`${key}:key: joined ${epic}:epic:, above ${place.before}:other:.`;
  if (place.after !== undefined)
    return $localize`${key}:key: joined ${epic}:epic:, below ${place.after}:other:.`;
  return $localize`${key}:key: joined ${epic}:epic:, at its place in your order.`;
}

/** What the lifted row says under it, of the grouped backlog's lists (epics design, the gesture table): into another epic's group between two rows (by the row below, as the drop places it) or keeping its place, out of its epic, within its own group by its neighbour, into a sprint. */
export function dragWords(
  join: { epic: string | null } | null,
  at: DropAt,
  sprint: boolean,
): string | null {
  if (sprint) return $localize`Into this sprint`;
  if (join?.epic === null) return $localize`Leaves its epic`;
  if (join) {
    const name = join.epic;
    if (at.whole) return $localize`Joins ${name}:epic:, keeps its place`;
    if (at.below !== undefined) return $localize`Joins ${name}:epic:, above ${at.below}:key:`;
    if (at.above !== undefined) return $localize`Joins ${name}:epic:, below ${at.above}:key:`;
    return $localize`Joins ${name}:epic:, keeps its place`;
  }
  // As the drop places it: after the row above, else before the row below.
  if (at.above !== undefined) return $localize`After ${at.above}:key:`;
  if (at.below !== undefined) return $localize`Before ${at.below}:key:`;
  return null;
}
