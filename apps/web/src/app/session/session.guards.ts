import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { SessionStore } from './session.store';

/** Waits for the first load; anyone not signed in goes to the sign-in page, with a reason when the session could not be read, and with `next`, the page they asked for, so signing in returns there (MCP sign-in design, decision 7: the consent page). */
export const signedIn: CanActivateFn = async (_route, state) => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  const status = store.status();
  if (status === 'ready') return true;
  const next = state?.url && state.url !== '/' ? { next: state.url } : {};
  return router.createUrlTree(['/sign-in'], {
    queryParams: status === 'error' ? { error: 'server_error', ...next } : next,
  });
};

/** Waits for the first load; somebody signed in goes to the app. */
export const signedOut: CanActivateFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  return store.status() === 'ready' ? router.createUrlTree(['/']) : true;
};
