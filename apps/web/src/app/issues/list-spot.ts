import type { Params } from '@angular/router';

/** Where the issue list was left (flow fixes 2026-12-18): its address without the preview (`url`, with its `query`), the issue opened from it or the row that had focus, the window's scroll, how many rows were drawn, and the navigation that left it. Back to the same address puts the place back (`IssueListPage`); the issue page that navigation opened keeps the list's filters in its "Issues" crumb. One per tab, gone with a reload. */
export interface ListSpot {
  readonly url: string;
  readonly project: string;
  readonly query: Params;
  readonly key: string | null;
  readonly scrollY: number;
  readonly rows: number;
  readonly navigation: number;
}

let left: ListSpot | null = null;

export function leaveList(spot: ListSpot): void {
  left = spot;
}

/** The place left at `url`, once: Back to that address. */
export function placeAt(url: string): ListSpot | null {
  const spot = left;
  if (spot?.url !== url) return null;
  left = null;
  return spot;
}

/** The list's filters for the "Issues" crumb of `project`'s issue opened by `navigation` from it; null when it was opened any other way. */
export function listQueryFor(navigation: number | undefined, project: string): Params | null {
  return left && left.navigation === navigation && left.project === project ? left.query : null;
}
