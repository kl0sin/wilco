import { afterNextRender, type Injector } from '@angular/core';
import { focusHeading } from '../ui/atoms/retry';

/** After a change has rendered: when it took the focused control away (the row went, a select became a badge, so focus fell to the body), focus goes to `target()`, or to the page's h1 when there is none. Focus the person put somewhere else stays. */
export function refocusAfterRender(
  injector: Injector,
  page: HTMLElement,
  target: () => HTMLElement | null = () => null,
): void {
  afterNextRender(
    () => {
      const now = document.activeElement;
      if (now !== null && now !== document.body && now.isConnected) return;
      const next = target();
      if (next) next.focus();
      else focusHeading(page);
    },
    { injector },
  );
}
