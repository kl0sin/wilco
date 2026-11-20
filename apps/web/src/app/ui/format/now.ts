import { InjectionToken } from '@angular/core';

/** The clock, as a function: specs and the styleguide fix it, the app reads the real time. */
export const NOW = new InjectionToken<() => Date>('NOW', {
  providedIn: 'root',
  factory: () => () => new Date(),
});
