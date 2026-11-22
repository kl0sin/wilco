import type { DestroyRef, WritableSignal } from '@angular/core';

/** How long the styleguide's pretend server takes to answer. */
export const ANSWER_MS = 700;

/** The styleguide's pretend server: `busy` while it takes its time, then the answer is applied; never once `destroyRef` (when given) is destroyed, for an answer that renders or moves focus. */
export function answerLater(
  busy: WritableSignal<boolean>,
  apply: () => void,
  destroyRef?: DestroyRef,
): void {
  busy.set(true);
  const timer = setTimeout(() => {
    apply();
    busy.set(false);
  }, ANSWER_MS);
  destroyRef?.onDestroy(() => clearTimeout(timer));
}

/** The list with the item at `from` put at `to`, as the answer to a reorder orders it. */
export function reordered<T>(list: readonly T[], { from, to }: { from: number; to: number }): T[] {
  const order = [...list];
  const [item] = order.splice(from, 1);
  if (item !== undefined) order.splice(to, 0, item);
  return order;
}
