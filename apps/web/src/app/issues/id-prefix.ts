import { InjectionToken, signal, type Signal } from '@angular/core';

/** What the issue's parts put before each of their fixed ids (and the ids their `aria-labelledby` names), so two instances on one screen repeat none (issue preview design, call 35). `app-issue-work` provides it: empty on the issue page, so the page's ids are exactly as they were, and its own `p<n>-` in a frame. Outside it (the board's move dialog, the styleguide) it is empty. */
export const ID_PREFIX = new InjectionToken<Signal<string>>('ID_PREFIX', {
  factory: () => signal(''),
});
