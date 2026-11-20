import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { SessionStore } from './session/session.store';
import { ThemeService } from './theme/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Applies the stored theme before the first render, on every page, and starts the session load without waiting for it: the guards wait for that same load, and a page without a guard gets the person when it arrives.
    provideAppInitializer(() => {
      inject(ThemeService);
      void inject(SessionStore).load();
    }),
  ],
};
