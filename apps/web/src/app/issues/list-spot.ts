import {
  afterNextRender,
  DestroyRef,
  effect,
  inject,
  Injector,
  PendingTasks,
  untracked,
} from '@angular/core';
import { NavigationStart, Router, type Params } from '@angular/router';
import { focusHeading } from '../ui/atoms/retry';

/** A list of a page, by the page's own name for it: the issue list has one, the backlog one per sprint and its backlog or epic groups. */
type ListName = string | number;

/** A list page whose place Back puts back (`keepPlace`): its own element, holding its rows' links (`a[data-peek]`); the rows each list draws, by key, in the order the screen draws the lists (a list whose pages bring other lists, the backlog's epics, holds their names); the pages of Show more a list shows beyond its first; the issue its preview shows; its state, 'loading' until the first answer; and the next page of a list (Show more), true when it came. */
export interface ListPage {
  readonly host: HTMLElement;
  rows(): ReadonlyMap<ListName, readonly string[]>;
  pages(list: ListName): number;
  peek(): string | null;
  state(): string;
  more(list: ListName): Promise<boolean | null>;
}

/** Where a list page was left (flow fixes 2026-12-18; the backlog, minors round 2): its address without the preview (`url`, with its `query`), the issue opened from it or the row that had focus, the list that drew that row, its index there and how far down the window it stood (`at`, null when no list drew it), the window's scroll, what Back reads (`reads`), and the navigation that left it. Back to the same address puts the place back (`keepPlace`); the issue page that navigation opened from the issue list keeps the list's filters in its "Issues" crumb. One per tab, gone with a reload. */
interface ListSpot {
  readonly url: string;
  readonly query: Params;
  readonly key: string | null;
  readonly at: { readonly list: ListName; readonly index: number; readonly top: number } | null;
  readonly scrollY: number;
  readonly reads: readonly Read[];
  readonly navigation: number;
}

/** What Back reads of a list (review I1, I2, m2): pages of Show more, never more than it had, and only until it draws `until` (the opened row in its own list, its list in the list whose pages bring it). */
interface Read {
  readonly list: ListName;
  readonly pages: number;
  readonly until: string | null;
}

/** The preview's query parameter: a list's place is its address without it. */
const PEEK = 'peek';

let left: ListSpot | null = null;

/** The place left at `url`, once: Back to that address. */
function placeAt(url: string): ListSpot | null {
  const spot = left;
  if (spot?.url !== url) return null;
  left = null;
  return spot;
}

const row = (page: ListPage, key: string) =>
  page.host.querySelector<HTMLElement>(`a[data-peek="${CSS.escape(key)}"]`);

/** How far down the page `element` is laid out: where it stands, not where a slide on its way shows it (the groups under a page of Show more slide from where they stood). */
function depth(element: HTMLElement): number {
  let y = 0;
  for (let at: Element | null = element; at instanceof HTMLElement; at = at.offsetParent)
    y += at.offsetTop;
  return y;
}

/** A list page's place (flow fixes 2026-12-18): left for another page, it is kept; Back to the same address draws what stood above the opened row again (Show more, never more pages than each list had), puts focus on the row that was opened where it stood in the window, and the scroll, before the app's move to the heading. Call it in the page's injection context. */
export function keepPlace(page: ListPage): void {
  const router = inject(Router);
  const address = (url: string) => {
    const tree = router.parseUrl(url);
    const query = { ...tree.queryParams };
    delete query[PEEK];
    tree.queryParams = query;
    return { url: router.serializeUrl(tree), query };
  };
  const leaving = router.events.subscribe((event) => {
    if (!(event instanceof NavigationStart)) return;
    const path = (url: string) => url.split(/[?#]/)[0];
    if (path(event.url) === path(router.url)) return;
    const opened = /^\/issues\/([^/?#]+)/.exec(event.url)?.[1];
    const focused = document.activeElement?.closest<HTMLElement>('a[data-peek]');
    const key = opened ? decodeURIComponent(opened) : (focused?.dataset['peek'] ?? page.peek());
    const lists = page.rows();
    const holderOf = (item: string) => [...lists].find(([, keys]) => keys.includes(item))?.[0];
    const holder = key === null ? undefined : holderOf(key);
    // Only what stands above the opened row is read again: the lists above its list as many pages as they had, its list until the row, the list whose pages bring its list until that list; nothing below it.
    const over = holder === undefined ? undefined : holderOf(String(holder));
    const reads: Read[] = [];
    if (holder !== undefined)
      for (const [list] of lists) {
        const until = list === holder ? key : list === over ? String(holder) : null;
        reads.push({ list, pages: page.pages(list), until });
        if (list === holder) break;
      }
    const link = key === null ? null : row(page, key);
    left = {
      ...address(router.url),
      key,
      at:
        key && holder !== undefined
          ? {
              list: holder,
              index: lists.get(holder)?.indexOf(key) ?? 0,
              top: link ? depth(link) - window.scrollY : 0,
            }
          : null,
      scrollY: window.scrollY,
      reads,
      navigation: event.id,
    };
  });
  inject(DestroyRef).onDestroy(() => leaving.unsubscribe());
  const navigation = router.currentNavigation();
  if (navigation?.trigger !== 'popstate') return;
  const spot = placeAt(
    address(router.serializeUrl(navigation.finalUrl ?? navigation.extractedUrl)).url,
  );
  if (spot) putBack(page, spot);
}

function putBack(page: ListPage, spot: ListSpot): void {
  const injector = inject(Injector);
  // The app's move to the heading waits for it (`whenStable`); a page left before it ends lets go too.
  const done = inject(PendingTasks).add();
  inject(DestroyRef).onDestroy(done);
  const { key: opened, at } = spot;
  const drawn = () =>
    opened !== null && [...page.rows().values()].some((keys) => keys.includes(opened));
  const wait = effect(
    () => {
      if (page.state() === 'loading') return;
      wait.destroy();
      untracked(async () => {
        try {
          // The scroll stands on what is above the row: it is drawn again, by pages, and nothing past it (a list that is gone is not chased).
          for (const { list, pages, until } of spot.reads)
            while (
              page.state() === 'ready' &&
              !(until !== null && page.rows().get(list)?.includes(until)) &&
              page.pages(list) < pages &&
              (await page.more(list))
            );
          await new Promise<void>((resolve) => afterNextRender(() => resolve(), { injector }));
          // The opened issue's row, in whichever list draws it now; when the issue has left its list (assigned from "Unassigned"), the row now at its place; with no row (its list is gone too), the heading, with the window where it was, before the app's own move to it would scroll to the top. The scroll comes back after.
          const keys = at ? (page.rows().get(at.list) ?? []) : [];
          const key = drawn() ? opened : at && keys[Math.min(at.index, keys.length - 1)];
          const found = key ? row(page, key) : null;
          if (found) found.focus({ preventScroll: true });
          else focusHeading(page.host);
          // The opened row where it stood in the window, also when what is above it is drawn otherwise now (the preview's pane was open as it was left); else the scroll as it was.
          window.scrollTo(0, found && key === opened && at ? depth(found) - at.top : spot.scrollY);
        } finally {
          done();
        }
      });
    },
    { injector },
  );
}

/** The list's filters for the "Issues" crumb of `project`'s issue `key` opened by `navigation` from the issue list; null when it was opened any other way (from another list page, a link, a reload, Back or Forward to it), or reached from there by a link (the issue page is reused, so its navigation stays the list's). */
export function listQueryFor(
  navigation: number | undefined,
  project: string,
  key: string,
): Params | null {
  return left &&
    left.navigation === navigation &&
    left.key === key &&
    left.url.split('?')[0] === `/projects/${encodeURIComponent(project)}/issues`
    ? left.query
    : null;
}
