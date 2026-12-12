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
  if (asked.size === 0) root.style.removeProperty('--toast-lift');
  else root.style.setProperty('--toast-lift', `${Math.max(...asked.values())}px`);
}

/** The height from the window's bottom where the toast is drawn when nothing lifts it: its 24 px gap and two lines of text. */
const TOAST_BAND = 96;

/** `appToastClear` on a form's actions (Save, Cancel): while a toast is shown where they sit, at the bottom of the window (the end of a page, a phone) and across one of its buttons, the toast sits above them, as it does above the save bar, so it never covers Save; anywhere else the toast stays where it is. The toast is read from the page (`app-toasts`), as ui/ does not import the toasts service (6.4). */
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
      const { top, bottom } = el.getBoundingClientRect();
      // The buttons, not the row: a row as wide as the form holds its buttons at one end.
      const under =
        !!toast &&
        top < view.innerHeight &&
        bottom > view.innerHeight - TOAST_BAND &&
        [...el.children].some((child) => {
          const { left, right } = child.getBoundingClientRect();
          return left < toast.right && right > toast.left;
        });
      liftToast(root, this, under ? Math.ceil(view.innerHeight - top) : 0);
    };
    afterNextRender(place);
    view.addEventListener('scroll', place, { passive: true, capture: true });
    view.addEventListener('resize', place, { passive: true });
    // The form above the actions grows and shrinks as it is filled in, moving them.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(el.parentElement ?? el);
    // A toast that comes or goes.
    const toasts = new MutationObserver(place);
    const host = document.querySelector('app-toasts');
    if (host) toasts.observe(host, { childList: true });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      toasts.disconnect();
      view.removeEventListener('scroll', place, { capture: true });
      view.removeEventListener('resize', place);
      liftToast(root, this, null);
    });
  }
}
