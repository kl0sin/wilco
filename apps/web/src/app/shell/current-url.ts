import { DestroyRef, inject, signal, type Signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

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
