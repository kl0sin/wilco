import { type Injector, afterNextRender } from '@angular/core';

/** Where each `[data-key]` element under a root stood, and which of them held focus, taken just before a live read paints. */
interface Place {
  left: number;
  top: number;
}
export interface Stood {
  rects: ReadonlyMap<string, Place>;
  focused: string | null;
}

const KEYED = '[data-key]';

/** Where an element stands in its root, so a scroll between the measure and the paint moves nothing. */
const within = (root: HTMLElement, element: HTMLElement): Place => {
  const box = element.getBoundingClientRect();
  const origin = root.getBoundingClientRect();
  return { left: box.left - origin.left, top: box.top - origin.top };
};

const reduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** An element a script's exit holds at its end with `fill: forwards` is leaving: a slide would pull it back into its place. That catches the board's card sliding out at 390 (board-page.ts `leave`), `fadeOut` (attachments/glide.ts) and the drag's flight (pointer-drag.ts). The CSS exits (`wl-exit`, `wl-fade-out`) and the entrances fill `both` and are not caught: a finished one stays in effect, so `both` cannot tell leaving from done. */
const leaving = (element: HTMLElement): boolean =>
  typeof element.getAnimations === 'function' &&
  element.getAnimations().some((each) => each.effect?.getTiming().fill === 'forwards');

/** A duration token in ms, as `from` (the page's root unless given) reads it: the production build writes it in seconds (`.28s`), the source in ms. */
export function tokenMs(
  name: string,
  fallback: number,
  from: Element = document.documentElement,
): number {
  const token = getComputedStyle(from).getPropertyValue(name).trim();
  const ms = parseFloat(token) * (token.endsWith('ms') ? 1 : 1000);
  return Number.isNaN(ms) ? fallback : ms;
}

/** Where the keyed cards or rows under `root` stand now. */
export function measure(root: HTMLElement): Stood {
  const rects = new Map<string, Place>();
  for (const element of root.querySelectorAll<HTMLElement>(KEYED))
    if (element.dataset['key']) rects.set(element.dataset['key'], within(root, element));
  const active = root.ownerDocument.activeElement;
  const focused = active instanceof HTMLElement ? active.closest<HTMLElement>(KEYED) : null;
  return {
    rects,
    focused: focused && root.contains(focused) ? (focused.dataset['key'] ?? null) : null,
  };
}

/** After someone else's change was painted (live updates design, "How a change looks"): each card or row slides from where it stood to its new place, a FLIP written by hand on `transform` (`--dur-slow`, `--curve-move`) rather than a view transition, which could take the page's pointer for its length; a new one fades in. Nothing moves under reduced motion. Focus that was on a card goes back to it wherever it went (a card that changes column is drawn anew). */
export function slide(root: HTMLElement, stood: Stood): void {
  const elements = [...root.querySelectorAll<HTMLElement>(KEYED)];
  if (stood.focused !== null) {
    const active = root.ownerDocument.activeElement;
    // Only focus the paint lost (the card drawn anew drops it to the body): focus the person moved elsewhere meanwhile (a toast's Undo, a field) stays there.
    if (!active || active === root.ownerDocument.body) {
      const again = elements.find((element) => element.dataset['key'] === stood.focused);
      again
        ?.querySelector<HTMLElement>('a[href], button:not([disabled])')
        ?.focus({ preventScroll: true });
    }
  }
  if (reduced()) return;
  const duration = tokenMs('--dur-slow', 280, root.ownerDocument.documentElement);
  const easing =
    getComputedStyle(root.ownerDocument.documentElement).getPropertyValue('--curve-move').trim() ||
    'ease';
  // How far each one that stood before moved; a keyed element inside another moves with it, so it plays only its own part of the move (Settings › Code's repositories inside their fold).
  const moved = new Map<HTMLElement, Place>();
  for (const element of elements) {
    const was = stood.rects.get(element.dataset['key'] ?? '');
    if (!was) continue;
    const now = within(root, element);
    moved.set(element, { left: was.left - now.left, top: was.top - now.top });
  }
  for (const element of elements) {
    if (typeof element.animate !== 'function' || leaving(element)) continue;
    const own = moved.get(element);
    if (!own) {
      element.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
      continue;
    }
    const holder = element.parentElement?.closest<HTMLElement>(KEYED);
    const carried = holder && root.contains(holder) ? moved.get(holder) : undefined;
    const dx = own.left - (carried?.left ?? 0);
    const dy = own.top - (carried?.top ?? 0);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
      duration,
      easing,
    });
  }
}

/** Resolves once no card or row is lifted (`wl-dragging` on the root, set by every drag): a live read never moves anything under a pressed pointer. ponytail: polls every 150 ms; listen for the drag's end if it ever matters. */
export async function unlifted(document: Document): Promise<void> {
  while (document.documentElement.classList.contains('wl-dragging'))
    await new Promise((resolve) => setTimeout(resolve, 150));
}

/** A store's `draw` for a live read: once no row is lifted (a drag that began while the read was on its way), measures where the keyed rows under `root` stand, paints the change, and slides them once it is on screen. After the drag it answers within 200 ms whatever happens, so a store's queue never waits on a render that does not come. */
export function liveDraw(root: HTMLElement, injector: Injector) {
  return async (change: () => void): Promise<void> => {
    await unlifted(root.ownerDocument);
    const stood = measure(root);
    change();
    await Promise.race([
      new Promise<void>((resolve) =>
        afterNextRender(
          () => {
            slide(root, stood);
            resolve();
          },
          { injector },
        ),
      ),
      new Promise((resolve) => setTimeout(resolve, 200)),
    ]);
  };
}
