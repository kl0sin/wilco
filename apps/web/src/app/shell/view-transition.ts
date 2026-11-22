import type { Params, Route } from '@angular/router';

/** The part of `ActivatedRouteSnapshot` the decision reads, so it can be tested without the router. */
export interface RouteSnapshot {
  readonly routeConfig: Route | null;
  readonly params: Params;
  readonly firstChild: RouteSnapshot | null;
}

/** The snapshots from the root to the leaf. */
function chain(snapshot: RouteSnapshot): RouteSnapshot[] {
  const nodes = [snapshot];
  for (let node = snapshot.firstChild; node; node = node.firstChild) nodes.push(node);
  return nodes;
}

function same(a: RouteSnapshot, b: RouteSnapshot | undefined): boolean {
  return !!b && a.routeConfig === b.routeConfig && sameParams(a.params, b.params);
}

function sameParams(a: Params, b: Params): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** Whether a page transition is skipped (docs/design/design-system.md 4.2): always under reduced motion; when only the query changed (filters live in the address), which shows as the same leaf route with the same parameters; and when only the section inside one page changed (a project's settings: the leaf's parent is the same page with the same parameters), as tabs move nothing. That last rule holds for any two leaves under one parent route with the same parameters, not only the settings: the styleguide's index and its sample pages also change without the page fade. */
export function shouldSkipTransition(
  from: RouteSnapshot,
  to: RouteSnapshot,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion) return true;
  const a = chain(from);
  const b = chain(to);
  const sameDown = (depth: number) =>
    a.length === b.length && a.slice(0, depth).every((node, i) => same(node, b[i]));
  return sameDown(a.length) || (!!a.at(-2)?.routeConfig && sameDown(a.length - 1));
}

/** Whether the person asked for reduced motion; false where the browser cannot say (tests). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
