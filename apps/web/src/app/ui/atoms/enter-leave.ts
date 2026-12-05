import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/** The app's enter and leave motion (docs/design/design-system.md 4.2), in place of Angular's `animate.enter` and `animate.leave`, whose runtime put about 9 kB into the initial bundle. The classes are motion.css's (`wl-enter`, `wl-exit`, `wl-fade-out`) or a part's own. As Angular's, nothing is animated where the browser has no Web Animations (jsdom, so unit specs see parts come and go at once). */
const animated =
  typeof document !== 'undefined' && typeof document.documentElement.getAnimations === 'function';

type Classes = string | readonly string[];
const classesOf = (value: Classes): string[] =>
  (typeof value === 'string' ? value.split(/\s+/) : [...value]).filter(Boolean);

/** Calls `done` once the element's own finite CSS animations (the ones the classes started) have finished or been cancelled, or at once when they started none. By their `finished` promises, so a motion paused and then finished by script (as a flow does to step it) still ends; one task later, so the frame's `animationstart` and `animationend` have been dispatched by then and a listener on them still finds the animation (the styleguide's motion checks read it there). */
const afterMotion = (el: HTMLElement, done: () => void): void => {
  const motions = el
    .getAnimations()
    .filter(
      (animation) =>
        animation instanceof CSSAnimation &&
        Number.isFinite(animation.effect?.getComputedTiming().endTime),
    );
  if (motions.length === 0) return done();
  void Promise.allSettled(motions.map((animation) => animation.finished)).then(() =>
    setTimeout(done),
  );
};

/** `[appEnter]="'wl-enter'"`: the element takes the classes when it is first drawn and gives them back once their animation has ended, so a later move or show never plays it again. The value is read once, at the first draw: a list passes `[]` until it has rendered, so the rows already there do not enter. */
@Directive({ selector: '[appEnter]' })
export class Enter {
  readonly appEnter = input.required<Classes>();

  constructor() {
    const el: HTMLElement = inject(ElementRef).nativeElement;
    if (!animated) return;
    afterNextRender(() => {
      const classes = classesOf(this.appEnter());
      if (classes.length === 0) return;
      el.classList.add(...classes);
      afterMotion(el, () => el.classList.remove(...classes));
    });
  }
}

/** Elements still playing their leave, with what ends it at once. */
const leaving = new Map<Node, () => void>();

/**
 * `[appLeave]="'wl-exit'"`, on the first element of an `@if` or `@for` block: when the block removes it, it is put back where it stood, inert and hidden from assistive technology, takes the classes, and goes once their animation has ended (at once without one; under reduced motion the tokens make it 0.01 ms). Angular removes a block's elements before it destroys the block, so the place is read from a MutationObserver's record of that removal. A new element of the same block drawn right after one still leaving (a toast or save bar shown again) ends that leave at once, as Angular's did, so the two are never drawn together.
 */
@Directive({ selector: '[appLeave]' })
export class Leave {
  readonly appLeave = input.required<Classes>();

  constructor() {
    const el: HTMLElement = inject(ElementRef).nativeElement;
    if (!animated) return;
    // The callback is empty: records are dropped each microtask, and the one of the removal is taken synchronously below.
    const observer = new MutationObserver(() => undefined);
    afterNextRender(() => {
      const before = el.previousSibling;
      if (before) leaving.get(before)?.();
      if (el.parentNode) observer.observe(el.parentNode, { childList: true });
    });
    inject(DestroyRef).onDestroy(() => {
      const removal = observer
        .takeRecords()
        .filter((record) => Array.from(record.removedNodes).includes(el))
        .at(-1);
      observer.disconnect();
      const parent = removal?.target;
      if (!removal || !parent?.isConnected || el.isConnected) return;
      const next =
        removal.nextSibling?.parentNode === parent
          ? removal.nextSibling
          : removal.previousSibling?.parentNode === parent
            ? removal.previousSibling.nextSibling
            : null;
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
      parent.insertBefore(el, next);
      el.classList.add(...classesOf(this.appLeave()));
      const done = () => {
        leaving.delete(el);
        el.remove();
      };
      leaving.set(el, done);
      afterMotion(el, done);
    });
  }
}
