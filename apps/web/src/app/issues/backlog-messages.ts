import type { Place } from '@wilco/contracts';
import type { PlanReason } from './backlog.store';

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
