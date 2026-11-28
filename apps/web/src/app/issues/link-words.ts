import type { LinkAs } from '@wilco/contracts';
import type { LinkRefusal, UnlinkOutcome } from './issue.store';

/** The page's order of the groups; the store places links by it. */
export { LINK_ORDER } from './link-order';

/** Each group's label, said from this issue's side. */
export const LINK_GROUPS: Readonly<Record<LinkAs, string>> = {
  blocked_by: $localize`Blocked by`,
  blocks: $localize`Blocks`,
  duplicates: $localize`Duplicates`,
  duplicated_by: $localize`Duplicated by`,
  relates: $localize`Relates to`,
  delivers: $localize`Delivers the idea`,
  delivered_by: $localize`Delivered by`,
};

/** The picker's pills, after the legend "This issue", in the prototype's order ("The picker", 1). */
export const PILL_ORDER: readonly LinkAs[] = [
  'blocked_by',
  'blocks',
  'relates',
  'duplicates',
  'duplicated_by',
];
export const PILL_WORDS: Readonly<Record<LinkAs, string>> = {
  blocked_by: $localize`is blocked by`,
  blocks: $localize`blocks`,
  relates: $localize`relates to`,
  duplicates: $localize`duplicates`,
  duplicated_by: $localize`is duplicated by`,
  delivers: $localize`delivers the idea`,
  delivered_by: $localize`is delivered by`,
};

/** Why a result cannot be linked, in the assignee's track ("The picker", 3). A wording is never lower-cased in code: each sentence that names one is its own message (plan decision 15). */
export const REASON_SELF = $localize`This issue`;
export const REASON_ARCHIVED = $localize`Its project is archived`;
export const REASON_READ_ONLY = $localize`You can only read it`;
export function reasonLinked(as: LinkAs): string {
  switch (as) {
    case 'blocked_by':
      return $localize`Already linked: blocked by`;
    case 'blocks':
      return $localize`Already linked: blocks`;
    case 'duplicates':
      return $localize`Already linked: duplicates`;
    case 'duplicated_by':
      return $localize`Already linked: duplicated by`;
    case 'relates':
      return $localize`Already linked: relates to`;
    case 'delivers':
      return $localize`Already linked: delivers the idea`;
    case 'delivered_by':
      return $localize`Already linked: delivered by`;
  }
}

export type PickReason =
  { kind: 'self' } | { kind: 'linked'; as: LinkAs } | { kind: 'archived' } | { kind: 'read_only' };

/** Enter on a result that cannot be linked: its reason in the note line, nothing sent. */
export function reasonNote(key: string, reason: PickReason): string {
  switch (reason.kind) {
    case 'self':
      return $localize`${key}:key:: this issue.`;
    case 'archived':
      return $localize`${key}:key:: its project is archived.`;
    case 'read_only':
      return $localize`${key}:key:: you can only read it.`;
    case 'linked':
      switch (reason.as) {
        case 'blocked_by':
          return $localize`${key}:key:: already linked: blocked by.`;
        case 'blocks':
          return $localize`${key}:key:: already linked: blocks.`;
        case 'duplicates':
          return $localize`${key}:key:: already linked: duplicates.`;
        case 'duplicated_by':
          return $localize`${key}:key:: already linked: duplicated by.`;
        case 'relates':
          return $localize`${key}:key:: already linked: relates to.`;
        case 'delivers':
          return $localize`${key}:key:: already linked: delivers the idea.`;
        case 'delivered_by':
          return $localize`${key}:key:: already linked: delivered by.`;
      }
  }
}

export const nothingMatches = (text: string): string => $localize`Nothing matches “${text}:text:”.`;

/** Said politely after a link ("Announcements"). */
export function linked(as: LinkAs, key: string): string {
  switch (as) {
    case 'blocked_by':
      return $localize`Linked: this issue is blocked by ${key}:key:.`;
    case 'blocks':
      return $localize`Linked: this issue blocks ${key}:key:.`;
    case 'duplicates':
      return $localize`Linked: this issue duplicates ${key}:key:.`;
    case 'duplicated_by':
      return $localize`Linked: this issue is duplicated by ${key}:key:.`;
    case 'relates':
      return $localize`Linked: this issue relates to ${key}:key:.`;
    case 'delivers':
      return $localize`Linked: this issue delivers the idea ${key}:key:.`;
    case 'delivered_by':
      return $localize`Linked: this idea is delivered by ${key}:key:.`;
  }
}

function alreadyLinked(key: string, as: LinkAs): string {
  switch (as) {
    case 'blocked_by':
      return $localize`${key}:key: is already linked: blocked by.`;
    case 'blocks':
      return $localize`${key}:key: is already linked: blocks.`;
    case 'duplicates':
      return $localize`${key}:key: is already linked: duplicates.`;
    case 'duplicated_by':
      return $localize`${key}:key: is already linked: duplicated by.`;
    case 'relates':
      return $localize`${key}:key: is already linked: relates to.`;
    case 'delivers':
      return $localize`${key}:key: is already linked: delivers the idea.`;
    case 'delivered_by':
      return $localize`${key}:key: is already linked: delivered by.`;
  }
}

const NO_CHANGE = $localize`You cannot change both of these issues.`;

/** A refused link ("Linking"), for the note line; `failed` is the toast's sentence, `dropped` has none. `key` is the other end's; `project` the archived project's name (`IssueStore.archivedName`), null when the page does not know it. */
export function linkRefused(
  key: string,
  refusal: LinkRefusal,
  project: string | null,
): string | null {
  switch (refusal.reason) {
    case 'already_linked':
      return alreadyLinked(key, refusal.as);
    case 'link_loop':
      return $localize`Not linked: it would close a loop of blockers (${refusal.path.join(', ')}:path:).`;
    case 'link_loop_unchecked':
      return $localize`Not linked: its chain of blockers is too long to check.`;
    case 'not_found':
      return $localize`There is no such issue, or you cannot see it.`;
    case 'forbidden':
      return NO_CHANGE;
    case 'archived':
      return project === null
        ? $localize`Its project is archived: its issues cannot be linked.`
        : $localize`${project}:project: is archived: its issues cannot be linked.`;
    case 'failed':
      return $localize`The link was not added. Try again.`;
    case 'dropped':
      return null;
  }
}

/** The name of a row's Remove ("Remove"), bound as a property: an i18n attribute with an interpolation would bring its runtime into the main chunk. */
export const removeName = (key: string): string => $localize`Remove the link to ${key}:key:`;

/** The toast after a remove ("Removing"). */
export const removed = (key: string): string => $localize`Removed the link to ${key}:key:.`;

/** A refused remove, for the toast; `dropped` has none. */
export function unlinkRefused(
  key: string,
  refusal: Exclude<UnlinkOutcome, { ok: true }>,
  project: string | null,
): string | null {
  switch (refusal.reason) {
    case 'forbidden':
      return NO_CHANGE;
    case 'archived':
      return project === null
        ? $localize`Its project is archived: its links cannot be changed.`
        : $localize`${project}:project: is archived: its links cannot be changed.`;
    case 'link_replaced':
      return $localize`${key}:key: was linked again meanwhile.`;
    case 'link_not_found':
      return $localize`That link is no longer there.`;
    case 'failed':
      return $localize`The link was not removed. Try again.`;
    case 'dropped':
      return null;
  }
}

/** Said in the toast as the Undo is pressed and the row shows back, as the board's Undo says "Moved DSP-6 back to To do." ("Undo"). */
export const putBack = (key: string): string => $localize`The link to ${key}:key: is back.`;

/** Not saved (a network failure): the same Undo is offered again. */
export const undoNotSaved = (key: string): string =>
  $localize`The link to ${key}:key: was not put back. Try again.`;

/** A refused Undo, the reason in the words of Linking; `failed` is the not-saved sentence, `dropped` has none. */
export function undoRefused(
  key: string,
  refusal: LinkRefusal,
  project: string | null,
): string | null {
  if (refusal.reason === 'failed') return undoNotSaved(key);
  const reason = linkRefused(key, refusal, project);
  return reason === null
    ? null
    : $localize`The link to ${key}:key: was not put back. ${reason}:reason:`;
}
