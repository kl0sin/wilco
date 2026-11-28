import { InjectionToken, afterNextRender, type Injector } from '@angular/core';
import { focusHeading } from './retry';

/** A holder's own heading lookup, for every refocus made under it that passes none: `app-issue-work` provides its title, so a part drawn in a frame (the epic section, Status updates) never reaches the h1 of the page the frame stands over (issue preview design, call 33). None outside a holder. */
export const HOLDER_HEADING = new InjectionToken<() => HTMLElement | null>('HOLDER_HEADING');

/** After a change has rendered: when it took the focused control away (the row went, a select became a badge, so focus fell to the body, or focus is inside a row still fading out with `wl-fade-out`, which a dialog's restored focus can land in), focus goes to `target()`, or to the page's h1 when there is none (with `heading`, or else the `HOLDER_HEADING` its injector reaches, to what that lookup finds, as `focusHeading` says). Focus the person put somewhere else stays. */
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
      else focusHeading(page, heading ?? injector.get(HOLDER_HEADING, null) ?? undefined);
    },
    { injector },
  );
}
