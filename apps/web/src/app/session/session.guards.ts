import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { SessionStore } from './session.store';

/** Waits for the first load; anyone not signed in goes to the sign-in page, with a reason when the session could not be read. */
export const signedIn: CanActivateFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  const status = store.status();
  if (status === 'ready') return true;
  return router.createUrlTree(
    ['/sign-in'],
    status === 'error' ? { queryParams: { error: 'server_error' } } : {},
  );
};

/** Waits for the first load; somebody signed in goes to the app. */
export const signedOut: CanActivateFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  return store.status() === 'ready' ? router.createUrlTree(['/']) : true;
};
