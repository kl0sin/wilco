import { afterNextRender, type Injector } from '@angular/core';
import { focusHeading } from './retry';

/** After a change has rendered: when it took the focused control away (the row went, a select became a badge, so focus fell to the body, or focus is inside a row still fading out with `wl-fade-out`, which a dialog's restored focus can land in), focus goes to `target()`, or to the page's h1 when there is none (with `heading`, to what that lookup finds, as `focusHeading` says). Focus the person put somewhere else stays. */
export function refocusAfterRender(
  injector: Injector,
  page: HTMLElement,
  target: () => HTMLElement | null = () => null,
  heading?: () => HTMLElement | null,
): void {
  afterNextRender(
    () => {
      const now = document.activeElement;
      if (now !== null && now !== document.body && now.isConnected && !now.closest('.wl-fade-out'))
        return;
      const next = target();
      if (next) next.focus();
      else focusHeading(page, heading);
    },
    { injector },
  );
}
