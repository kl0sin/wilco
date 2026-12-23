import { Component, ElementRef, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, provideRouter, Router, type Navigation } from '@angular/router';
import { keepPlace, listQueryFor } from './list-spot';

type Lists = ReadonlyMap<string | number, readonly string[]>;

/** The rows a list page draws, and the pages of Show more each shows (`had`); `pages` are what its Show more brings next, by list. */
const drawn = signal<Lists>(new Map());
let had = new Map<string | number, number>();
let pages = new Map<string | number, string[][]>();
const more = vi.fn(async (list: string | number): Promise<boolean | null> => {
  const next = pages.get(list)?.shift();
  if (!next) return null;
  drawn.update((lists) => new Map(lists).set(list, [...(lists.get(list) ?? []), ...next]));
  had.set(list, (had.get(list) ?? 0) + 1);
  return true;
});

/** A list page as `keepPlace` sees it: its lists' rows as links. */
@Component({
  template: `
    <h1 tabindex="-1" i18n>Backlog</h1>
    @for (list of lists(); track list[0]) {
      @for (key of list[1]; track key) {
        <a href="/issues/{{ key }}" [attr.data-peek]="key">{{ key }}</a>
      }
    }
  `,
})
class ListPage {
  protected readonly lists = () => [...drawn()];
  constructor() {
    keepPlace({
      host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
      rows: drawn,
      pages: (list) => had.get(list) ?? 0,
      peek: () => null,
      state: () => 'ready',
      more,
    });
  }
}

async function open(url: string, lists: Lists, shown = new Map<string | number, number>()) {
  drawn.set(lists);
  had = shown;
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(ListPage);
  await fixture.whenStable();
  return fixture;
}

/** The page drawn again by Back to `url`, as the router's popstate navigation creates it. */
async function back(url: string, lists: Lists) {
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'currentNavigation').mockReturnValue({
    trigger: 'popstate',
    extractedUrl: router.parseUrl(url),
    finalUrl: router.parseUrl(url),
  } as Navigation);
  drawn.set(lists);
  had = new Map();
  const fixture = TestBed.createComponent(ListPage);
  await fixture.whenStable();
  return fixture;
}

/** Leaves `url` for the issue `key`, with the window scrolled by `scrollY`. */
async function leave(fixture: { destroy(): void }, key: string, scrollY = 0) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY });
  await TestBed.inject(Router).navigateByUrl(`/issues/${key}`);
  fixture.destroy();
}

const link = (key: string) => document.querySelector<HTMLElement>(`a[data-peek="${key}"]`);

describe('list-spot', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    more.mockClear();
    pages = new Map();
  });
  afterEach(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    vi.restoreAllMocks();
  });

  it('keeps the issue list’s filters for the crumb of the issue opened from it, never another list page’s', async () => {
    const router = TestBed.inject(Router);
    let fixture = await open('/projects/DSP/backlog?label=yard', new Map([['backlog', ['DSP-1']]]));
    let id = 0;
    const sub = router.events.subscribe((event) => {
      if (event instanceof NavigationStart) id = event.id;
    });
    await router.navigateByUrl('/issues/DSP-1');
    expect(listQueryFor(id, 'DSP', 'DSP-1')).toBeNull();
    fixture.destroy();

    fixture = await open('/projects/DSP/issues?label=yard', new Map([['issues', ['DSP-1']]]));
    await router.navigateByUrl('/issues/DSP-1');
    expect(listQueryFor(id, 'DSP', 'DSP-1')).toEqual({ label: 'yard' });
    expect(listQueryFor(id, 'DSP', 'DSP-2')).toBeNull();
    sub.unsubscribe();
    fixture.destroy();
  });

  it('on Back reads the lists above the opened row’s as many pages as they had, its own until the row and none below, focuses the row and puts the scroll back', async () => {
    const url = '/projects/DSP/backlog';
    const fixture = await open(
      url,
      new Map<string | number, string[]>([
        ['epic:DSP-9', ['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4']],
        ['epic:none', ['DSP-5', 'DSP-6', 'DSP-7', 'DSP-11']],
        [14, ['DSP-8', 'DSP-12']],
      ]),
      new Map<string | number, number>([
        ['epic:DSP-9', 1],
        ['epic:none', 2],
        [14, 1],
      ]),
    );
    link('DSP-7')?.focus();
    await leave(fixture, 'DSP-7', 640);

    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    // Each list could read on past what the person had.
    pages = new Map<string | number, string[][]>([
      ['epic:DSP-9', [['DSP-3', 'DSP-4'], ['DSP-13']]],
      ['epic:none', [['DSP-7'], ['DSP-11']]],
      [14, [['DSP-12']]],
    ]);
    await back(
      url,
      new Map<string | number, string[]>([
        ['epic:DSP-9', ['DSP-1', 'DSP-2']],
        ['epic:none', ['DSP-5', 'DSP-6']],
        [14, ['DSP-8']],
      ]),
    );
    expect(more.mock.calls).toEqual([['epic:DSP-9'], ['epic:none']]);
    expect(document.activeElement).toBe(link('DSP-7'));
    expect(scrolled).toHaveBeenCalledWith(0, 640);
  });

  it('on Back to the issue list reads no page when the opened row is on its first (review I1)', async () => {
    const url = '/projects/DSP/issues';
    const rows = Array.from({ length: 10 }, (_, i) => `DSP-${i + 1}`);
    const fixture = await open(url, new Map([['issues', rows]]), new Map([['issues', 4]]));
    link('DSP-1')?.focus();
    await leave(fixture, 'DSP-1');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    pages = new Map([
      [
        'issues',
        [
          ['DSP-3', 'DSP-4'],
          ['DSP-5', 'DSP-6'],
          ['DSP-7', 'DSP-8'],
          ['DSP-9', 'DSP-10'],
        ],
      ],
    ]);
    await back(url, new Map([['issues', ['DSP-1', 'DSP-2']]]));
    expect(document.activeElement).toBe(link('DSP-1'));
    expect(more).toHaveBeenCalledTimes(0);
  });

  it('on Back counts the pages a list had, not its rows: one a move grew reads no page more (review m2)', async () => {
    const url = '/projects/DSP/backlog';
    // Two rows moved into the backlog from sprint 14: no page of Show more brought them.
    const fixture = await open(
      url,
      new Map<string | number, string[]>([
        ['backlog', ['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4']],
        [14, ['DSP-8']],
      ]),
    );
    await leave(fixture, 'DSP-8');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    pages = new Map([['backlog', [['DSP-5', 'DSP-6']]]]);
    await back(
      url,
      new Map<string | number, string[]>([
        ['backlog', ['DSP-1', 'DSP-2']],
        [14, ['DSP-8']],
      ]),
    );
    expect(more).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(link('DSP-8'));
  });

  it('on Back reads the list that brings the opened row’s list only until it draws it, never more pages than it had, and gives the heading focus when that list is gone (review I2)', async () => {
    const url = '/projects/DSP/backlog';
    const fixture = await open(
      url,
      new Map<string | number, string[]>([
        ['epics', ['epic:DSP-9', 'epic:DSP-12']],
        ['epic:DSP-9', ['DSP-1']],
        ['epic:DSP-12', ['DSP-7']],
        ['epic:none', ['DSP-5']],
      ]),
      new Map([['epics', 1]]),
    );
    await leave(fixture, 'DSP-7', 640);
    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    // Its epic left the epics: the next pages bring others.
    pages = new Map([['epics', [['epic:DSP-13'], ['epic:DSP-14']]]]);
    await back(
      url,
      new Map<string | number, string[]>([
        ['epics', ['epic:DSP-9']],
        ['epic:DSP-9', ['DSP-1']],
        ['epic:none', ['DSP-5']],
      ]),
    );
    expect(more.mock.calls).toEqual([['epics']]);
    expect(document.activeElement?.tagName).toBe('H1');
    expect(scrolled).toHaveBeenCalledWith(0, 640);
  });

  it('on Back reads nothing when no row was opened or had focus', async () => {
    const url = '/projects/DSP/backlog';
    const fixture = await open(
      url,
      new Map([['backlog', ['DSP-1', 'DSP-2']]]),
      new Map([['backlog', 1]]),
    );
    await TestBed.inject(Router).navigateByUrl('/projects/DSP/board');
    fixture.destroy();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    pages = new Map([['backlog', [['DSP-2']]]]);
    await back(url, new Map([['backlog', ['DSP-1']]]));
    expect(more).not.toHaveBeenCalled();
  });

  it('on Back puts the opened row where it stood in the window by where it is laid out, not where a slide on its way shows it', async () => {
    // The row is laid out 1000 px down the page; on Back the groups under a Show more page that came back still slide from where they stood.
    let sliding = 0;
    const down = (element: HTMLElement) => (element.dataset['peek'] === 'DSP-2' ? 1000 : 0);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return down(this);
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return { top: down(this) - window.scrollY + sliding } as DOMRect;
    });
    const url = '/projects/DSP/backlog';
    const fixture = await open(url, new Map([['backlog', ['DSP-1', 'DSP-2']]]));
    await leave(fixture, 'DSP-2', 640);
    sliding = -98;
    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const by = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    await back(url, new Map([['backlog', ['DSP-1', 'DSP-2']]]));
    expect(document.activeElement).toBe(link('DSP-2'));
    expect(scrolled).toHaveBeenLastCalledWith(0, 640);
    expect(by).not.toHaveBeenCalled();
  });

  it('on Back focuses the row now at the opened row’s place when that issue left its list', async () => {
    const url = '/projects/DSP/backlog';
    const fixture = await open(url, new Map([['backlog', ['DSP-1', 'DSP-2', 'DSP-3']]]));
    await TestBed.inject(Router).navigateByUrl('/issues/DSP-2');
    fixture.destroy();

    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    await back(url, new Map([['backlog', ['DSP-1', 'DSP-3']]]));
    expect(document.activeElement).toBe(link('DSP-3'));
  });

  it('puts nothing back when the page is reached by a link, not Back', async () => {
    const url = '/projects/DSP/backlog';
    let fixture = await open(url, new Map([['backlog', ['DSP-1', 'DSP-2']]]));
    await TestBed.inject(Router).navigateByUrl('/issues/DSP-2');
    fixture.destroy();
    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    fixture = await open(url, new Map([['backlog', ['DSP-1', 'DSP-2']]]));
    expect(scrolled).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(link('DSP-2'));
    fixture.destroy();
  });
});
