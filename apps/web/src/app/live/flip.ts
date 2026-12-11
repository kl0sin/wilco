/** Where each `[data-key]` element under a root stood, and which of them held focus, taken just before a live read paints. */
export type Stood = { rects: ReadonlyMap<string, DOMRect>; focused: string | null };

const KEYED = '[data-key]';

const reduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the keyed cards or rows under `root` stand now. */
export function measure(root: HTMLElement): Stood {
  const rects = new Map<string, DOMRect>();
  for (const element of root.querySelectorAll<HTMLElement>(KEYED))
    if (element.dataset['key']) rects.set(element.dataset['key'], element.getBoundingClientRect());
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
    if (!active || active === root.ownerDocument.body || !root.contains(active)) {
      const again = elements.find((element) => element.dataset['key'] === stood.focused);
      again
        ?.querySelector<HTMLElement>('a[href], button:not([disabled])')
        ?.focus({ preventScroll: true });
    }
  }
  if (reduced()) return;
  const style = getComputedStyle(root.ownerDocument.documentElement);
  const duration = parseFloat(style.getPropertyValue('--dur-slow')) || 280;
  const easing = style.getPropertyValue('--curve-move').trim() || 'ease';
  for (const element of elements) {
    if (typeof element.animate !== 'function') continue;
    const key = element.dataset['key'] ?? '';
    const was = stood.rects.get(key);
    if (!was) {
      element.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
      continue;
    }
    const now = element.getBoundingClientRect();
    const dx = was.left - now.left;
    const dy = was.top - now.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
      duration,
      easing,
    });
  }
}
