import type { Status } from '@wilco/contracts';
import type { MoveReason } from './board.store';

/** Why a move did not land, as the toast says it (plan decision 26): every refusal was followed by a reload (the store reads the board again after any refusal, `not_saved` too). A move given up (`dropped`) says nothing. */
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
