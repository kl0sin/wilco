import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';
import { routes } from './app.routes';
import { SessionStore } from './session/session.store';
import { shouldSkipTransition } from './shell/view-transition';
import { ThemeService } from './theme/theme.service';
import { reducedMotion } from './ui/atoms/reorder-motion';

/** The kill switch for page transitions, should a browser's view-transition bug show up. */
export const VIEW_TRANSITIONS = true;

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      ...(VIEW_TRANSITIONS
        ? [
            withViewTransitions({
              skipInitialTransition: true,
              onViewTransitionCreated: ({ transition, from, to }) => {
                if (shouldSkipTransition(from, to, reducedMotion())) transition.skipTransition();
              },
            }),
          ]
        : []),
    ),
    // Applies the stored theme before the first render, on every page, and starts the session load without waiting for it: the guards wait for that same load, and a page without a guard gets the person when it arrives.
    provideAppInitializer(() => {
      inject(ThemeService);
      void inject(SessionStore).load();
    }),
  ],
};
