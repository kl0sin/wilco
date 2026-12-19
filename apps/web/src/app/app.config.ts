import {
  ApplicationConfig,
  DOCUMENT,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { REMOVE_STYLES_ON_COMPONENT_DESTROY } from '@angular/platform-browser';
import { provideRouter, withViewTransitions } from '@angular/router';
import { routes } from './app.routes';
import { HelpStore } from './help/help.store';
import { PAGE_HELP } from './ui/atoms/page-help';
import { SessionStore } from './session/session.store';
import { shouldSkipTransition } from './shell/view-transition';
import { ThemeService } from './theme/theme.service';
import { reducedMotion } from './ui/atoms/reduced-motion';

/** An address of the support portal (`/support` and below). */
export const isPortal = (path: string): boolean => /^\/support(\/|$)/.test(path);

/** The kill switch for page transitions, should a browser's view-transition bug show up. */
export const VIEW_TRANSITIONS = true;

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // A part's styles stay once loaded: a leaving element (appLeave, ui/atoms/enter-leave.ts) outlives its block, and the last instance of a part inside it (the idea's update composer) would otherwise fade out unstyled. Every component style is emulated, so what stays matches only that part's own elements.
    { provide: REMOVE_STYLES_ON_COMPONENT_DESTROY, useValue: false },
    // The page header's help button reads the screen's help from the help store (help prototype, recommendation 8).
    { provide: PAGE_HELP, useFactory: () => inject(HelpStore).header },
    provideRouter(
      routes,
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
    // Applies the stored theme before the first render, on every page, and starts the session load without waiting for it: the guards wait for that same load, and a page without a guard gets the person when it arrives. The support portal never reads the team's session (Customer Service plan, Task 1): its own store asks the portal API. The address is the document's, as the router has not navigated yet.
    provideAppInitializer(() => {
      inject(ThemeService);
      if (!isPortal(inject(DOCUMENT).location.pathname)) void inject(SessionStore).load();
    }),
  ],
};
