import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { ForYouProbe } from '../session/for-you-probe';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ThemeService } from '../theme/theme.service';
import { ON_MAC } from '../ui/atoms/shortcut';
import { menuChunk } from './command-launcher';
import { Sidebar, organisationLinks, readCollapsed } from './sidebar';

@Component({ template: '' })
class Blank {}

@Component({ imports: [Sidebar], template: '<app-sidebar /><main><p i18n>Page</p></main>' })
class Shell {}

async function render(
  person: Me['user'] | null,
  url = '/',
  definesFields = false,
  ideasBoard: Me['ideasBoard'] = null,
  isNew = signal(false),
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: ForYouProbe, useValue: { isNew } },
      {
        provide: SessionStore,
        useValue: {
          person: signal(person),
          ideasBoard: signal(ideasBoard),
          me: signal(null),
          signOut: () => Promise.resolve(true),
          can: (action: string) => definesFields && action === 'defineFields',
        },
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(Shell);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, settle: () => fixture.whenStable() };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  describe('For you (For you design, "The mark on the sidebar\'s row")', () => {
    const NEW = 'Something new for you';
    const mark = (node: Element | null | undefined) =>
      node?.querySelector('app-changed-mark [role="img"]')?.getAttribute('aria-label') ?? null;

    it('is the first row under "Search or jump to", with its glyph and name, current on its page', async () => {
      const { el, settle } = await render(ANNA.user, '/for-you');
      const jump = el.querySelector('aside .wl-jump');
      const row = jump?.nextElementSibling;
      expect([row?.tagName, words(row), row?.getAttribute('href')]).toEqual([
        'A',
        'For you',
        '/for-you',
      ]);
      expect(row?.getAttribute('aria-current')).toBe('page');
      expect(row?.querySelector('app-icon')).not.toBeNull();
      expect(row?.nextElementSibling?.tagName).not.toBe('NAV');
      await TestBed.inject(Router).navigateByUrl('/people');
      await settle();
      expect(row?.getAttribute('aria-current')).toBeNull();
    });

    it('carries the mark, named "Something new for you", only when something is new, and never a digit', async () => {
      const isNew = signal(false);
      const { el, fixture } = await render(ANNA.user, '/', false, null, isNew);
      const row = el.querySelector('aside a[href="/for-you"]');
      expect(mark(row)).toBeNull();
      isNew.set(true);
      await fixture.whenStable();
      expect(mark(row)).toBe(NEW);
      expect(words(row)).toBe('For you');
      for (const link of el.querySelectorAll('a[href="/for-you"]'))
        expect(link.textContent ?? '').not.toMatch(/\d/);
    });

    it("keeps the mark folded to icons, the name as the row's tip", async () => {
      localStorage.setItem('wilco.sidebar', 'collapsed');
      const { el } = await render(ANNA.user, '/', false, null, signal(true));
      const row = el.querySelector('aside.wl-collapsed a[href="/for-you"]');
      expect(row?.getAttribute('data-tip')).toBe('For you');
      expect(mark(row)).toBe(NEW);
    });

    it('is on the slim top line between the wordmark and the search button, with the mark', async () => {
      const { el } = await render(ANNA.user, '/', false, null, signal(true));
      const line = el.querySelector('.top-line');
      const link = line?.querySelector('a[href="/for-you"]');
      expect(link?.previousElementSibling?.classList.contains('brand')).toBe(true);
      expect(link?.nextElementSibling?.getAttribute('aria-label')).toBe('Search or jump to');
      expect(words(link)).toBe('For you');
      expect(mark(link)).toBe(NEW);
    });
  });

  it('shows only the wordmark, the way home, when nobody is signed in', async () => {
    const { el } = await render(null);
    const home = el.querySelector('header a');
    expect([words(home), home?.getAttribute('href')]).toEqual(['wilco', '/']);
    expect(el.querySelector('nav, aside')).toBeNull();
  });

  it('lists the organisation’s pages, Organisation for everyone, and marks the current one and the one above a page under it', async () => {
    const { el } = await render(ANNA.user, '/people');
    const nav = el.querySelector('nav[aria-label="Workspace"]');
    expect(
      [...(nav?.querySelectorAll('a') ?? [])].map((link) => [
        words(link),
        link.getAttribute('href'),
        link.getAttribute('aria-current'),
      ]),
    ).toEqual([
      ['Ideas', '/ideas', null],
      ['Projects', '/', null],
      ['People', '/people', 'page'],
      ['Organisation', '/settings', null],
      ['Connect your assistant', '/connect', null],
    ]);
    const marks = (path: string) =>
      organisationLinks(path, null).map((link) => [link.path, link.current]);
    expect(marks('/projects/new')).toEqual([
      ['/ideas', null],
      ['/', 'true'],
      ['/people', null],
      ['/settings', null],
      ['/connect', null],
    ]);
    expect([marks('/settings')[3], marks('/settings/fields')[3]]).toEqual([
      ['/settings', 'page'],
      ['/settings', 'true'],
    ]);
  });

  it('puts Ideas first, with the board’s glyph, for everyone whether or not the board exists; current on the list, and above an idea’s page and the board’s own pages', async () => {
    const { el } = await render(ANNA.user, '/ideas', false, {
      key: 'IDEA',
      onBoard: true,
      archived: false,
    });
    const ideas = el.querySelector('nav[aria-label="Workspace"] a');
    expect([
      words(ideas),
      ideas?.getAttribute('href'),
      ideas?.getAttribute('aria-current'),
      ideas?.querySelector('app-icon svg [d^="M6 11.5c"]') ? 'idea glyph' : 'other',
    ]).toEqual(['Ideas', '/ideas', 'page', 'idea glyph']);
    const ideasMark = (path: string, key: string | null = 'IDEA') =>
      organisationLinks(path, key)[0]?.current;
    expect([
      ideasMark('/ideas'),
      ideasMark('/issues/IDEA-3'),
      ideasMark('/projects/IDEA'),
      ideasMark('/projects/IDEA/settings/fields'),
      ideasMark('/issues/DSP-3'),
      ideasMark('/projects/IDEAS'),
      ideasMark('/issues/IDEA-3', null),
      ideasMark('/ideas', null),
    ]).toEqual(['page', 'true', 'true', 'true', null, null, null, 'page']);
  });

  it('keeps Ideas the current page on the organisation’s list under its own key, never on a project’s Ideas (Ideas per project design, "Workspace › Ideas")', () => {
    const ideasMark = (path: string) => organisationLinks(path, 'IDEA')[0]?.current;
    expect([
      ideasMark('/projects/IDEA/ideas'),
      ideasMark('/projects/DSP/ideas'),
      ideasMark('/projects/DSPI/ideas'),
      ideasMark('/projects/DSPI/settings'),
      ideasMark('/issues/DSPI-3'),
    ]).toEqual(['page', null, null, null, null]);
  });

  it('marks Ideas above an idea’s page by the board the session names', async () => {
    const board = { key: 'IDEA', onBoard: false, archived: false };
    const current = async (url: string, ideasBoard: Me['ideasBoard']) => {
      TestBed.resetTestingModule();
      const { el } = await render(ANNA.user, url, false, ideasBoard);
      return el.querySelector('nav[aria-label="Workspace"] a')?.getAttribute('aria-current');
    };
    expect([
      await current('/issues/IDEA-3', board),
      await current('/issues/IDEA-3', null),
      await current('/issues/DSP-3', board),
    ]).toEqual(['true', null, null]);
  });

  it('folds to icons on demand and remembers it in this browser; blocked storage keeps it open', async () => {
    const { el, settle } = await render(ANNA.user);
    const aside = el.querySelector('aside');
    const fold = el.querySelector<HTMLButtonElement>('button[aria-pressed]');
    expect([aside?.classList.contains('wl-collapsed'), fold?.getAttribute('aria-label')]).toEqual([
      false,
      'Fold the sidebar to icons',
    ]);
    fold?.click();
    await settle();
    expect([aside?.classList.contains('wl-collapsed'), fold?.getAttribute('aria-label')]).toEqual([
      true,
      'Unfold the sidebar',
    ]);
    expect(readCollapsed()).toBe(true);
    // The organisation's links keep their names when only their icons show.
    expect(words(el.querySelector('nav[aria-label="Workspace"] a'))).toBe('Ideas');
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(readCollapsed()).toBe(false);
    } finally {
      Storage.prototype.getItem = original;
    }
  });

  it('slides over the page from the menu button: the page is inert, Escape closes it and focus goes back', async () => {
    const { el, settle } = await render(ANNA.user);
    const opener = el.querySelector<HTMLButtonElement>('button[aria-controls="wl-sidebar"]');
    const aside = el.querySelector<HTMLElement>('#wl-sidebar');
    expect([opener?.getAttribute('aria-expanded'), opener?.getAttribute('aria-label')]).toEqual([
      'false',
      'Menu',
    ]);
    opener?.click();
    await settle();
    expect([
      opener?.getAttribute('aria-expanded'),
      aside?.getAttribute('role'),
      aside?.getAttribute('aria-modal'),
      el.querySelector('main')?.hasAttribute('inert'),
    ]).toEqual(['true', 'dialog', 'true', true]);
    // The menu button shows under 900 px only, so the test window cannot focus it: what counts is that it is asked to, once it is no longer inert.
    const focus = vi.spyOn(opener as HTMLButtonElement, 'focus');
    aside?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect([focus.mock.calls.length, opener?.closest('[inert]')]).toEqual([1, null]);
    await settle();
    expect([
      opener?.getAttribute('aria-expanded'),
      el.querySelector('main')?.hasAttribute('inert'),
    ]).toEqual(['false', false]);
  });

  it('closes the slide-over when a page opens', async () => {
    const { el, settle } = await render(ANNA.user);
    el.querySelector<HTMLButtonElement>('button[aria-controls="wl-sidebar"]')?.click();
    await settle();
    await TestBed.inject(Router).navigateByUrl('/people');
    await settle();
    expect(el.querySelector('main')?.hasAttribute('inert')).toBe(false);
  });

  it('closes the slide-over when the window grows past 900 px, and lifts the inert page', async () => {
    const listeners: ((event: MediaQueryListEvent) => void)[] = [];
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: false,
          addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
            if (query.includes('900px')) listeners.push(listener);
          },
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    try {
      const { el, settle } = await render(ANNA.user);
      el.querySelector<HTMLButtonElement>('button[aria-controls="wl-sidebar"]')?.click();
      await settle();
      expect(el.querySelector('main')?.hasAttribute('inert')).toBe(true);
      listeners.forEach((listener) => listener({ matches: false } as MediaQueryListEvent));
      await settle();
      expect(el.querySelector('main')?.hasAttribute('inert')).toBe(true);
      listeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));
      await settle();
      expect([listeners.length > 0, el.querySelector('main')?.hasAttribute('inert')]).toEqual([
        true,
        false,
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('switches the theme from the brand row and says which way it goes', async () => {
    const { el, settle } = await render(ANNA.user);
    TestBed.inject(ThemeService).set('light');
    await settle();
    const button = el.querySelector<HTMLButtonElement>('.brand-row button');
    expect(button?.getAttribute('aria-label')).toBe('Switch to the dark theme');
    button?.click();
    await settle();
    expect([
      TestBed.inject(ThemeService).choice(),
      document.documentElement.getAttribute('data-theme'),
      button?.getAttribute('aria-label'),
    ]).toEqual(['dark', 'dark', 'Switch to the light theme']);
  });
  describe('the command menu’s openers', () => {
    const original = menuChunk.load;
    let load: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      // The chunk does not load (a toast says so): what counts here is whether the launcher was asked.
      load = vi.fn(() => Promise.reject(new Error('not loaded in this spec')));
      menuChunk.load = load as unknown as typeof original;
    });
    afterEach(() => {
      menuChunk.load = original;
    });
    const chord = () =>
      new KeyboardEvent('keydown', {
        key: 'k',
        bubbles: true,
        cancelable: true,
        ...(ON_MAC ? { metaKey: true } : { ctrlKey: true }),
      });

    it('shows the field and the narrow button only to a signed-in person, each marked as an opener', async () => {
      expect((await render(null)).el.querySelectorAll('[data-command-opener]').length).toBe(0);
      TestBed.resetTestingModule();
      const { el } = await render(ANNA.user);
      const field = el.querySelector<HTMLButtonElement>('aside [data-command-opener]');
      const narrow = el.querySelector<HTMLButtonElement>('.top-line [data-command-opener]');
      const cap = field?.querySelector('app-key-cap');
      expect([
        words(field?.querySelector('.wl-nav-label')),
        field?.getAttribute('aria-label'),
        field?.getAttribute('aria-keyshortcuts'),
        words(cap),
        cap?.getAttribute('aria-hidden'),
        field?.getAttribute('data-tip'),
        narrow?.getAttribute('aria-label'),
        narrow?.getAttribute('aria-keyshortcuts'),
      ]).toEqual([
        // Named by its words: the cap is hidden from screen readers.
        'Search or jump to',
        null,
        ON_MAC ? 'Meta+K' : 'Control+K',
        ON_MAC ? '⌘K' : 'Ctrl K',
        'true',
        'Search or jump to',
        'Search or jump to',
        ON_MAC ? 'Meta+K' : 'Control+K',
      ]);
    });

    it('opens the menu on Mod+K only while someone is signed in, and takes the key from the browser', async () => {
      await render(null);
      const before = chord();
      document.dispatchEvent(before);
      expect([load.mock.calls.length, before.defaultPrevented]).toEqual([0, false]);
      TestBed.resetTestingModule();
      await render(ANNA.user);
      const event = chord();
      document.dispatchEvent(event);
      expect([load.mock.calls.length, event.defaultPrevented]).toEqual([1, true]);
    });

    it('closes the slide-over from its field without sending focus back to the menu button, then opens the menu', async () => {
      const { el, settle } = await render(ANNA.user);
      const opener = el.querySelector<HTMLButtonElement>('button[aria-controls="wl-sidebar"]');
      opener?.click();
      await settle();
      const focus = vi.spyOn(opener as HTMLButtonElement, 'focus');
      el.querySelector<HTMLButtonElement>('aside [data-command-opener]')?.click();
      await settle();
      expect([
        opener?.getAttribute('aria-expanded'),
        el.querySelector('main')?.hasAttribute('inert'),
        focus.mock.calls.length,
        load.mock.calls.length,
      ]).toEqual(['false', false, 0, 1]);
    });
  });
});
