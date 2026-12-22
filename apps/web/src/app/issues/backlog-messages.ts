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

/** What a move says, politely, when it is shown (plan decision 30): where the row went, by the neighbour it now has in its list, an end of its list, or the list it went to ("the backlog" or a sprint's name). `filtered` (filters design, "Moves under a filter"): into another list it also names the row it is anchored to, or the end or place it took, since hidden rows may lie around it. */
export function moveSentence(
  key: string,
  within: boolean,
  place: Place,
  listName: string | null,
  filtered = false,
): string {
  if (!within && filtered) {
    if (listName === null) {
      if (place.before !== undefined)
        return $localize`Moved ${key}:key: to the backlog, above ${place.before}:other:.`;
      if (place.after !== undefined)
        return $localize`Moved ${key}:key: to the backlog, below ${place.after}:other:.`;
      return place.at === 'top'
        ? $localize`Moved ${key}:key: to the backlog, at its top.`
        : $localize`Moved ${key}:key: to the backlog, at its place in your order.`;
    }
    if (place.before !== undefined)
      return $localize`Moved ${key}:key: to ${listName}:list:, above ${place.before}:other:.`;
    if (place.after !== undefined)
      return $localize`Moved ${key}:key: to ${listName}:list:, below ${place.after}:other:.`;
    if (place.at === 'bottom')
      return $localize`Moved ${key}:key: to ${listName}:list:, at its bottom.`;
  }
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

/** What an Undo says once the card or row is shown back (undo design), on the board and the backlog: the column or list it went back to by name ("the backlog" for null), or, back in the same one, the card or row now above it, or the top. `filtered`: hidden rows may lie above a row no shown row was above, so it is named by the shown row `below` it, or "its place" when it was the only row shown (filters design, Undo). */
export function backSentence(
  key: string,
  within: boolean,
  above: string | null,
  listName: string | null,
  filtered = false,
  below: string | null = null,
): string {
  if (!within)
    return listName === null
      ? $localize`Moved ${key}:key: back to the backlog.`
      : $localize`Moved ${key}:key: back to ${listName}:list:.`;
  if (filtered && above === null)
    return below === null
      ? $localize`Moved ${key}:key: back to its place.`
      : $localize`Moved ${key}:key: back above ${below}:other:.`;
  return above === null
    ? $localize`Moved ${key}:key: back to the top.`
    : $localize`Moved ${key}:key: back below ${above}:other:.`;
}

/** What an Undo the server refused says (undo design), on `page` (the issue page's for a parent change, epics design): the reason after "FLT-441 was not put back", then that the page was read again where it was. `from` is where the move put the card, `to` and `resolution` what it had; `sprint` the server's sentence naming an ended sprint, or saying the project no longer uses sprints. "It was moved", never "somebody": the later change may be the person's own, in another tab. */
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
    case 'sprints_off':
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

/** What a move that changed a row's epic says in its toast (epics design, "Moves, one rule"): the epic it joined (`epic` null: it left its epic) and where, by the neighbour it now has, or at its place in the one order. `filtered`: leaving its epic names where too (filters design, "Moves under a filter"). */
export function joinSentence(
  key: string,
  epic: string | null,
  place: Place,
  filtered = false,
): string {
  if (epic === null && filtered) {
    if (place.before !== undefined)
      return $localize`${key}:key: left its epic, above ${place.before}:other:.`;
    if (place.after !== undefined)
      return $localize`${key}:key: left its epic, below ${place.after}:other:.`;
    return $localize`${key}:key: left its epic, at its place in your order.`;
  }
  if (epic === null) return $localize`${key}:key: left its epic.`;
  if (place.before !== undefined)
    return $localize`${key}:key: joined ${epic}:epic:, above ${place.before}:other:.`;
  if (place.after !== undefined)
    return $localize`${key}:key: joined ${epic}:epic:, below ${place.after}:other:.`;
  return $localize`${key}:key: joined ${epic}:epic:, at its place in your order.`;
}

/** What the lifted row says under it, of the grouped backlog's lists (epics design, the gesture table): into another epic's group between two rows (by the row below, as the drop places it) or keeping its place, out of its epic, within its own group by its neighbour, into a sprint. `filtered` (filters design, the gesture table): hidden rows may lie between the rows shown, so a drop names its anchor: `into`, a planned sprint by its name (the folded active sprint has none); `back`, a sprint's row into One list or its own epic's group; out of its epic, by the row below or above, or its place. */
export function dragWords(
  join: { epic: string | null } | null,
  at: DropAt,
  sprint: boolean,
  filtered: false | { into?: string; back?: 'one' | 'group' } = false,
): string | null {
  if (sprint && filtered && filtered.into !== undefined) {
    const name = filtered.into;
    if (at.above !== undefined) return $localize`Into ${name}:list:, after ${at.above}:key:`;
    if (at.below !== undefined) return $localize`Into ${name}:list:, before ${at.below}:key:`;
    return $localize`Into ${name}:list:, at its bottom`;
  }
  if (sprint) return $localize`Into this sprint`;
  if (filtered && filtered.back && !join) {
    if (!at.whole && at.above !== undefined)
      return $localize`To the backlog, after ${at.above}:key:`;
    if (!at.whole && at.below !== undefined)
      return $localize`To the backlog, before ${at.below}:key:`;
    return filtered.back === 'one'
      ? $localize`To the backlog, at its top`
      : $localize`To the backlog, keeps its place`;
  }
  if (join?.epic === null && filtered) {
    if (!at.whole && at.below !== undefined)
      return $localize`Leaves its epic, above ${at.below}:key:`;
    if (!at.whole && at.above !== undefined)
      return $localize`Leaves its epic, below ${at.above}:key:`;
    return $localize`Leaves its epic, keeps its place`;
  }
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

/** Alt+Arrow at the first or last row a list shows, said politely: nothing is sent (plan decision 30; epics design for a group, `group` its epic's name or "No epic"; `more`, the list has pages not loaded). `filtered` (filters design, "Edge sentences"): the row is only the first or last the filters show. */
export function edgeSentence(
  key: string,
  up: boolean,
  group: string | null,
  more: boolean,
  filtered = false,
): string {
  if (group === null) {
    if (!filtered)
      return up
        ? $localize`${key}:key: is already at the top.`
        : $localize`${key}:key: is already at the bottom.`;
    if (up)
      return $localize`${key}:key: is the first issue your filters show. To the top in Move to puts it above every issue.`;
    return more
      ? $localize`${key}:key: is the last issue shown. Show more shows the issues after it.`
      : $localize`${key}:key: is the last issue your filters show. To the bottom in Move to puts it below every issue.`;
  }
  if (up)
    return filtered
      ? $localize`${key}:key: is the first issue your filters show in ${group}:group:. Move to sends it to another epic.`
      : $localize`${key}:key: is already at the top of ${group}:group:. Move to sends it to another epic.`;
  if (more)
    return $localize`${key}:key: is the last row shown of ${group}:group:. Show more shows the rows after it.`;
  return filtered
    ? $localize`${key}:key: is the last issue your filters show in ${group}:group:. Move to sends it to another epic.`
    : $localize`${key}:key: is already at the bottom of ${group}:group:. Move to sends it to another epic.`;
}

/** Move to's item that sends a row to its list's top; in a group under a filter it is worded by the first shown row it goes above, since hidden rows of the epic may lie above that row (filters design, the Move to menu). */
export function topLabel(place: Place, filtered = false): string {
  return filtered && place.before !== undefined
    ? $localize`Above ${place.before}:key:`
    : $localize`To the top`;
}
