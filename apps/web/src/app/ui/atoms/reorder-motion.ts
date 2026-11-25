import { computed, signal, type ApplicationRef, type Signal } from '@angular/core';

/** How many running reorders touch each list: a count, so two overlapping moves do not clear each other's names midway. */
const running = signal<ReadonlyMap<string, number>>(new Map());

/** The lists a running reorder touches (empty when none): only their rows bind `view-transition-name: row-<id>`, so the names never meet a page transition and a move snapshots its lists, not every row (docs/design/design-system.md 4.2 "reorder"). */
export const reordering: Signal<ReadonlySet<string>> = computed(() => new Set(running().keys()));

function count(lists: readonly string[], by: 1 | -1): void {
  running.update((now) => {
    const next = new Map(now);
    for (const list of lists) {
      const left = (next.get(list) ?? 0) + by;
      if (left > 0) next.set(list, left);
      else next.delete(list);
    }
    return next;
  });
}

/** Whether the person asked for reduced motion; false where the browser cannot say (tests). The `reduced` argument of `withReorderMotion`, for the lists that run it, and of the page transition's skip (`app.config.ts`). */
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True where view transitions take types (the options form of `startViewTransition`). Safari 18.0 and 18.1 take the update callback only and throw on the options; without the type motion.css could not keep the page fade off a reorder either, so there is no slide there. */
const typedTransitions = (): boolean =>
  typeof document.startViewTransition === 'function' &&
  typeof ViewTransition !== 'undefined' &&
  'types' in ViewTransition.prototype;

/** Runs `change` inside a view transition of the type `reorder`, so the rows of `lists` slide to their new places (design system 4.2 "reorder"; plan decision 29): the type keeps motion.css's page fade off this transition and the page's root out of it, and lets presses through its overlay, so the rest of the page stays live and still (a press on a sliding row is held by PointerDrag until the slide ends). At once under reduced motion, without the API, or where it takes no types. Resolves when the slide has finished. */
export function withReorderMotion(
  change: () => void,
  appRef: ApplicationRef,
  reduced: boolean,
  lists: readonly string[],
): Promise<void> {
  if (reduced || !typedTransitions()) {
    change();
    return Promise.resolve();
  }
  count(lists, 1);
  // The rows carry their names before the old picture is taken. A microtask first: a move may be asked for while the app is rendering (an effect that settles an answer), where a render cannot start.
  return Promise.resolve()
    .then(() => {
      appRef.tick();
      return document.startViewTransition({
        update: () => {
          change();
          appRef.tick();
        },
        types: ['reorder'],
      }).finished;
    })
    .finally(() => count(lists, -1));
}
