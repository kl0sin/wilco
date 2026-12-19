import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { SessionStore } from './session.store';

/** The sign-in page for someone not signed in, with a reason when the session could not be read, and with `next`, the page they asked for, so signing in returns there. A customer goes to the support portal instead, whatever team page they opened (Customer Service plan, Review Focus 2). */
export function signInFor(router: Router, store: SessionStore, url: string | undefined): UrlTree {
  if (store.customer()) return router.createUrlTree(['/support']);
  const next = url && url !== '/' ? { next: url } : {};
  return router.createUrlTree(['/sign-in'], {
    queryParams: store.status() === 'error' ? { error: 'server_error', ...next } : next,
  });
}

/** Waits for the first load; anyone not signed in goes to the sign-in page (MCP sign-in design, decision 7: the consent page). */
export const signedIn: CanActivateFn = async (_route, state) => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  return store.status() === 'ready' ? true : signInFor(router, store, state?.url);
};

/** The not-found page's: waits for the first load and sends a customer to the support portal, whatever address they opened (an old bookmark); anyone else sees the page. */
export const customerToPortal: CanActivateFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  return store.customer() ? router.createUrlTree(['/support']) : true;
};

/** Waits for the first load; somebody signed in goes to the app, a customer to the support portal. */
export const signedOut: CanActivateFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.load();
  if (store.customer()) return router.createUrlTree(['/support']);
  return store.status() === 'ready' ? router.createUrlTree(['/']) : true;
};
