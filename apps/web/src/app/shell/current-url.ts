import { DestroyRef, inject, signal, type Signal } from '@angular/core';
import {
  NavigationEnd,
  RoutesRecognized,
  Router,
  type ActivatedRouteSnapshot,
} from '@angular/router';

/** The project key of a project or issue page address. */
export function projectKeyOf(url: string): string | null {
  return (
    /^\/(?:projects|issues)\/([A-Z][A-Z0-9]{1,9})(?:-[1-9][0-9]*)?(?:[/?#]|$)/.exec(url)?.[1] ??
    null
  );
}

/** The address the router last arrived at, as a signal. In its own file, so the eager top bar can read it without pulling in the deferred switcher. Call it in an injection context. A plain subscription, not toSignal: the eager files import nothing of rxjs-interop (App's note). */
export function currentUrl(): Signal<string> {
  const router = inject(Router);
  const url = signal(router.url);
  const arrived = router.events.subscribe((event) => {
    if (event instanceof NavigationEnd) url.set(event.urlAfterRedirects);
  });
  inject(DestroyRef).onDestroy(() => arrived.unsubscribe());
  return url.asReadonly();
}

/** Whether the page asks to stand alone, without the shell (`data: { bare: true }`: /connect/done, a full screen of its own as sign-in; `'portal'`: the support portal, which draws its own header, so not even the wordmark). Learned on the first navigation as soon as its route is known, before the guard lets the session in, so a page opened in a new tab never shows the sidebar for a moment; on later ones when the navigation ends, so the shell changes with the page. A plain subscription, as above. */
export function bareRoute(): Signal<boolean | 'portal'> {
  const router = inject(Router);
  const bare = signal<boolean | 'portal'>(false);
  const leaf = (node: ActivatedRouteSnapshot): boolean | 'portal' => {
    while (node.firstChild) node = node.firstChild;
    const value: unknown = node.data['bare'];
    return value === 'portal' ? value : value === true;
  };
  const arrived = router.events.subscribe((event) => {
    if (event instanceof RoutesRecognized && !router.navigated) bare.set(leaf(event.state.root));
    if (event instanceof NavigationEnd) bare.set(leaf(router.routerState.snapshot.root));
  });
  inject(DestroyRef).onDestroy(() => arrived.unsubscribe());
  return bare.asReadonly();
}
