import { afterNextRender, type Injector } from '@angular/core';
import { reducedMotion } from '../ui/atoms/reduced-motion';

const ms = (token: string, fallback: number) =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token)) || fallback;

/** Runs `change` and lets `targets` that it moved glide from where they stood to where they are, by transform only (attachments design: a new or deleted file's neighbours and the sections below slide). Nothing under reduced motion. */
export function glide(
  targets: () => readonly Element[],
  change: () => void,
  injector: Injector,
): void {
  if (reducedMotion()) {
    change();
    return;
  }
  const before = new Map(targets().map((el) => [el, el.getBoundingClientRect()]));
  change();
  afterNextRender(
    () => {
      for (const [el, was] of before) {
        if (!el.isConnected) continue;
        const now = el.getBoundingClientRect();
        const dx = was.left - now.left;
        const dy = was.top - now.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: ms('--dur-base', 200),
          easing:
            getComputedStyle(document.documentElement).getPropertyValue('--curve-move').trim() ||
            'ease',
        });
      }
    },
    { injector },
  );
}

/** Fades `el` out (opacity only) in the fast duration, then answers. */
export function fadeOut(el: Element | null): Promise<void> {
  if (!el || reducedMotion() || typeof el.animate !== 'function') return Promise.resolve();
  return el
    .animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: ms('--dur-fast', 120),
      fill: 'forwards',
    })
    .finished.then(
      () => undefined,
      () => undefined,
    );
}

/** Lets the issue's files glide whenever their list changes: the strip's tiles and rows and what stands below `card` in the issue's body (the sections a file's coming or going moves). */
export function glideBelow(
  files: { motion: (change: () => void) => void },
  card: Element,
  injector: Injector,
): void {
  files.motion = (change) =>
    glide(
      () => {
        const out: Element[] = [...card.querySelectorAll('app-file-strip li')];
        for (let el = card.nextElementSibling; el; el = el.nextElementSibling) out.push(el);
        return out;
      },
      change,
      injector,
    );
}
