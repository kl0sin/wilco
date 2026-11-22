import type { Params, Route } from '@angular/router';
import { shouldSkipTransition, type RouteSnapshot } from './view-transition';

const LIST: Route = { path: 'projects/:key' };
const ISSUE: Route = { path: 'issues/:key' };

/** A root snapshot whose leaf is the given route, as the router hands it to onViewTransitionCreated. */
function at(route: Route, params: Params = {}, depth = 1): RouteSnapshot {
  const leaf: RouteSnapshot = { routeConfig: route, params, firstChild: null };
  let node = leaf;
  for (let i = 0; i < depth; i++) node = { routeConfig: null, params: {}, firstChild: node };
  return node;
}

describe('shouldSkipTransition', () => {
  it('lets a move to another page run', () => {
    expect(shouldSkipTransition(at(LIST, { key: 'FLT' }), at(ISSUE, { key: 'FLT-1' }), false)).toBe(
      false,
    );
  });
  it('lets a move to the same page with other parameters run', () => {
    expect(shouldSkipTransition(at(LIST, { key: 'FLT' }), at(LIST, { key: 'TWO' }), false)).toBe(
      false,
    );
  });
  it('lets a move run when a parameter is added or removed', () => {
    expect(
      shouldSkipTransition(at(LIST, { key: 'FLT' }), at(LIST, { key: 'FLT', tab: 'x' }), false),
    ).toBe(false);
    expect(
      shouldSkipTransition(at(LIST, { key: 'FLT', tab: 'x' }), at(LIST, { key: 'FLT' }), false),
    ).toBe(false);
  });
  it('skips a change of the query alone: same leaf, same parameters', () => {
    expect(shouldSkipTransition(at(LIST, { key: 'FLT' }), at(LIST, { key: 'FLT' }), false)).toBe(
      true,
    );
  });
  it('walks to the leaf however deep it is', () => {
    expect(
      shouldSkipTransition(at(LIST, { key: 'FLT' }, 3), at(LIST, { key: 'FLT' }, 3), false),
    ).toBe(true);
    expect(
      shouldSkipTransition(at(LIST, { key: 'FLT' }, 3), at(ISSUE, { key: 'FLT' }, 1), false),
    ).toBe(false);
  });
  it('skips every transition when the person asked for reduced motion', () => {
    expect(shouldSkipTransition(at(LIST, { key: 'FLT' }), at(ISSUE, { key: 'FLT-1' }), true)).toBe(
      true,
    );
  });
  it('skips a move between two sections of one page, whose header and nav stay (settings), and lets a move to another project’s run', () => {
    const SETTINGS: Route = { path: 'projects/:key/settings' };
    const GENERAL: Route = { path: '' };
    const TYPES: Route = { path: 'types' };
    const section = (key: string, child: Route): RouteSnapshot => ({
      routeConfig: null,
      params: {},
      firstChild: {
        routeConfig: SETTINGS,
        params: { key },
        firstChild: { routeConfig: child, params: {}, firstChild: null },
      },
    });
    expect(shouldSkipTransition(section('FLT', GENERAL), section('FLT', TYPES), false)).toBe(true);
    expect(shouldSkipTransition(section('FLT', TYPES), section('HRB', TYPES), false)).toBe(false);
    expect(shouldSkipTransition(section('FLT', TYPES), at(LIST, { key: 'FLT' }), false)).toBe(
      false,
    );
  });
  it('lets a move between two pages without a route config run (the root alone)', () => {
    const root: RouteSnapshot = { routeConfig: null, params: {}, firstChild: null };
    expect(shouldSkipTransition(root, at(LIST, { key: 'FLT' }), false)).toBe(false);
  });
});
