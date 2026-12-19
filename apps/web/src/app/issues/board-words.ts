import type { LastChange } from '@wilco/contracts';

/** What the last change did, in the activity's words shortened for a card (plan decisions 9, 32): "moved this to Code review", "created this", "changed the title". People are not frozen in history (spec 8), so an assignee change says "assigned this" or "unassigned this" from whether the card has an assignee now (the change is the newest row, so the card shows its result). A custom field (its id is the field) says "changed a field"; a kind it does not know (one added later, such as `commented`) "changed this". */
export function lastChangeWords(change: LastChange, assigned = true): string {
  // A customer's own act in the portal, in the portal's words (Customer Service prototype, the card's foot).
  if (change.via === 'portal')
    return change.kind === 'created'
      ? $localize`raised it in the portal`
      : change.kind === 'attachment_added'
        ? $localize`sent a file in the portal`
        : $localize`wrote in the portal`;
  if (change.kind === 'created') return $localize`created this`;
  if (change.kind === 'restored') return $localize`restored this`;
  if (change.kind === 'transitioned')
    return change.newDisplay === null
      ? $localize`moved this`
      : $localize`moved this to ${change.newDisplay}:status:`;
  if (change.kind !== 'field_changed') return $localize`changed this`;
  const shown = change.newDisplay;
  switch (change.field) {
    case 'title':
      return $localize`changed the title`;
    case 'description':
      return $localize`changed the description`;
    case 'type':
      return $localize`changed the type`;
    case 'priority':
      return $localize`changed the priority`;
    case 'labels':
      return $localize`changed the labels`;
    case 'assignee':
      return assigned ? $localize`assigned this` : $localize`unassigned this`;
    case 'size':
      return shown === null ? $localize`cleared the size` : $localize`set the size`;
    case 'resolution':
      return shown === null
        ? $localize`cleared the resolution`
        : $localize`set the resolution to ${shown}:resolution:`;
    case 'sprint':
      return shown === null
        ? $localize`moved this to the backlog`
        : $localize`moved this to ${shown}:sprint:`;
    case 'release':
      return shown === null
        ? $localize`took this out of its release`
        : $localize`moved this to ${shown}:release:`;
    case 'parent':
      return shown === null
        ? $localize`took this out of its epic`
        : $localize`put this in ${shown}:key:`;
    case 'color':
      return $localize`changed the colour`;
    default:
      return $localize`changed a field`;
  }
}

/** Who made the change: the person's name, or "wilco" for the system's rows (part A's sprint rollover). */
export const actorName = (change: LastChange): string => change.actor?.name ?? $localize`wilco`;

/** The line a person pastes to their assistant (plan decision 22): it changes nothing in the web. */
export const copyLine = (key: string): string =>
  $localize`Start ${key}:key: in wilco: call start_issue with key ${key}:key:, then work from its brief.`;
