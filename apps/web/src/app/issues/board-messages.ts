import type { Status } from '@wilco/contracts';
import type { MoveReason } from './board.store';

/** Why a move did not land, as the toast says it (plan decision 26): every refusal but `not_saved` was followed by a reload (moves frame 20: a move the server did not answer is only rolled back). A move given up (`dropped`) says nothing. */
export function moveMessage(
  reason: Exclude<MoveReason, 'dropped'>,
  card: { key: string },
  to: Pick<Status, 'name'>,
  from: Pick<Status, 'name'>,
): string {
  const { key } = card;
  switch (reason) {
    case 'changed':
      return $localize`Somebody moved ${key}:key: meanwhile. The board was loaded again.`;
    case 'not_allowed':
      return $localize`Moving ${key}:key: to ${to.name}:to: is not allowed from ${from.name}:from:. The board was loaded again.`;
    case 'anchor':
      return $localize`The board changed meanwhile. It was loaded again.`;
    case 'forbidden':
      return $localize`You can no longer move cards in this project.`;
    case 'archived':
      return $localize`This project is archived. Its board is read-only.`;
    case 'not_saved':
      return $localize`Your move was not saved. Try again.`;
  }
}

/** The moves of other cards a refusal took back with it (they waited behind it in the queue), said after its own sentence: "Your move of FLT-527 was undone too." */
export function undoneToo(keys: readonly string[], locale: string): string {
  const list = new Intl.ListFormat(locale, { type: 'conjunction' }).format(keys);
  return keys.length === 1
    ? $localize`Your move of ${list}:keys: was undone too.`
    : $localize`Your moves of ${list}:keys: were undone too.`;
}
