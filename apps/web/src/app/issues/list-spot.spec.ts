import { Component, ElementRef, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, provideRouter, Router, type Navigation } from '@angular/router';
import { keepPlace, listQueryFor } from './list-spot';

type Lists = ReadonlyMap<string | number, readonly string[]>;

/** The rows a list page draws on Back; `pages` are what its Show more brings next, by list. */
const drawn = signal<Lists>(new Map());
let pages = new Map<string | number, string[][]>();
const more = vi.fn(async (list: string | number): Promise<boolean | null> => {
  const next = pages.get(list)?.shift();
  if (!next) return null;
  drawn.update((lists) => new Map(lists).set(list, [...(lists.get(list) ?? []), ...next]));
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
      peek: () => null,
      state: () => 'ready',
      more,
    });
  }
}

async function open(url: string, lists: Lists) {
  drawn.set(lists);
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
  const fixture = TestBed.createComponent(ListPage);
  await fixture.whenStable();
  return fixture;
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

  it('on Back draws each list’s rows again by Show more, focuses the row that was opened and puts the scroll back', async () => {
    const url = '/projects/DSP/backlog';
    const fixture = await open(
      url,
      new Map<string | number, string[]>([
        ['epic:DSP-9', ['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4']],
        ['epic:none', ['DSP-5', 'DSP-6', 'DSP-7']],
        [14, ['DSP-8']],
      ]),
    );
    link('DSP-7')?.focus();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 });
    await TestBed.inject(Router).navigateByUrl('/issues/DSP-7');
    fixture.destroy();

    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    pages = new Map([
      ['epic:DSP-9', [['DSP-3', 'DSP-4']]],
      ['epic:none', [['DSP-7']]],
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
