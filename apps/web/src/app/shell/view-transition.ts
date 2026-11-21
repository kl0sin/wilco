import type { Params, Route } from '@angular/router';

/** The part of `ActivatedRouteSnapshot` the decision reads, so it can be tested without the router. */
export interface RouteSnapshot {
  readonly routeConfig: Route | null;
  readonly params: Params;
  readonly firstChild: RouteSnapshot | null;
}

function leaf(snapshot: RouteSnapshot): RouteSnapshot {
  let node = snapshot;
  while (node.firstChild) node = node.firstChild;
  return node;
}

function sameParams(a: Params, b: Params): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** Whether a page transition is skipped (docs/design/design-system.md 4.2): always under reduced motion, and when only the query changed (filters live in the address), which shows as the same leaf route with the same parameters. */
export function shouldSkipTransition(
  from: RouteSnapshot,
  to: RouteSnapshot,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion) return true;
  const a = leaf(from);
  const b = leaf(to);
  return a.routeConfig === b.routeConfig && sameParams(a.params, b.params);
}

/** Whether the person asked for reduced motion; false where the browser cannot say (tests). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
