import { inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** The project key of a project or issue page address. */
export function projectKeyOf(url: string): string | null {
  return (
    /^\/(?:projects|issues)\/([A-Z][A-Z0-9]{1,9})(?:-[1-9][0-9]*)?(?:[/?#]|$)/.exec(url)?.[1] ??
    null
  );
}

/** The address the router last arrived at, as a signal. In its own file, so the eager top bar can read it without pulling in the deferred switcher. Call it in an injection context. */
export function currentUrl(): Signal<string> {
  const router = inject(Router);
  return toSignal(
    router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: router.url },
  );
}
