import {
  DOCUMENT,
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  inject,
} from '@angular/core';

/** How far each part asks the app's toast to sit above the window's bottom, in px: the root's `--toast-lift` is the most asked (docs/design/design-system.md 2.4), unset while nobody asks. */
const asked = new Map<object, number>();

/** Asks for `owner` that the toast sit `px` above the window's bottom (0: nothing to clear now), or takes the ask back (null). The save bar asks while it is in sight; `appToastClear` while its actions sit where the toast is drawn. */
export function liftToast(root: HTMLElement, owner: object, px: number | null): void {
  if (px === null) asked.delete(owner);
  else asked.set(owner, px);
  const value = asked.size === 0 ? '' : `${Math.max(...asked.values())}px`;
  if (root.style.getPropertyValue('--toast-lift') === value) return;
  if (value) root.style.setProperty('--toast-lift', value);
  else root.style.removeProperty('--toast-lift');
}

/** `appToastClear` on a form's actions (Save, Cancel): while a shown toast, where it stands unlifted at the bottom of the window, would cover one of their buttons (the end of a page, a phone), the toast sits above them, as it does above the save bar, so it never covers Save; anywhere else the toast stays where it is. The toast is read from the page (`app-toasts`), as ui/ does not import the toasts service (6.4). */
@Directive({ selector: '[appToastClear]' })
export class ToastClear {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    const view = document.defaultView;
    const root = document.documentElement;
    if (!view) return;
    const place = () => {
      const toast = document.querySelector('app-toasts .toast')?.getBoundingClientRect();
      if (!toast) return liftToast(root, this, 0);
      // Where the toast stands when nothing lifts it: its own height above the toast's gap from the window's bottom (toasts.ts, `--space-24`).
      const gap = parseFloat(view.getComputedStyle(root).getPropertyValue('--space-24')) || 24;
      const natural = view.innerHeight - gap - toast.height;
      // The buttons, not the row: a row as wide as the form holds its buttons at one end, and may hold a line beside them.
      const under = [...el.children].some((child) => {
        const { left, right, top, bottom } = child.getBoundingClientRect();
        return (
          top < view.innerHeight && bottom > natural && left < toast.right && right > toast.left
        );
      });
      liftToast(
        root,
        this,
        under ? Math.ceil(view.innerHeight - el.getBoundingClientRect().top) : 0,
      );
    };
    // The form above the actions grows and shrinks as it is filled in, moving them. It may hold them in a part of their own that does not grow with it (app-editor-foot beside the composer's field), so every box around them is watched, once they are in the page (a part drawn by an @if is put there after its constructor).
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    afterNextRender(() => {
      for (let box = el.parentElement; box; box = box.parentElement) observer?.observe(box);
      place();
    });
    view.addEventListener('scroll', place, { passive: true, capture: true });
    view.addEventListener('resize', place, { passive: true });
    // A toast that comes or goes, or whose words change in place.
    const toasts = new MutationObserver(place);
    const host = document.querySelector('app-toasts');
    if (host) toasts.observe(host, { childList: true, subtree: true, characterData: true });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      toasts.disconnect();
      view.removeEventListener('scroll', place, { capture: true });
      view.removeEventListener('resize', place);
      liftToast(root, this, null);
    });
  }
}
