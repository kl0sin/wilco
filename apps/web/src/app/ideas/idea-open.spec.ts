import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IdeaOpen } from './idea-open';
import { IdeasPage, briefPaneWidth, ideaPaneWidth } from './ideas-page';
import { By } from '@angular/platform-browser';
import { IssuePreview } from '../issues/issue-preview';
import { IdeasStore } from './ideas.store';
import { ideaIssue } from './page-testing';
import { IDEAS, ideasBoard } from './testing';

@Component({ template: '<h1 i18n>An idea</h1>' })
class IdeaPage {}

async function start(boards = [ideasBoard()]) {
  const server = fakeServer({ 'GET /ideas': boards.map((body) => ({ status: 200, body })) });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const scrolled: [number, number][] = [];
  vi.spyOn(window, 'scrollTo').mockImplementation(((x: number, y: number) => {
    scrolled.push([x, y]);
  }) as unknown as typeof window.scrollTo);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ideas', component: IdeasPage },
        { path: 'issues/:key', component: IdeaPage },
      ]),
      provideLocationMocks(),
      {
        provide: SessionClient,
        useValue: {
          me: () =>
            Promise.resolve({
              ...ANNA,
              ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
            }),
          signOut: () => Promise.resolve(true),
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const harness = await RouterTestingHarness.create('/ideas');
  // As the app's first navigation does: Back and Forward reach the router.
  TestBed.inject(Router).setUpLocationChangeListener();
  await harness.fixture.whenStable();
  return { harness, scrolled, server, el: harness.routeNativeElement as HTMLElement };
}

const title = (el: HTMLElement, key: string) =>
  el.querySelector<HTMLAnchorElement>(`li[data-key="${key}"] a.title`)!;

describe('openIdea', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is what a row’s title calls on a plain click, with the idea’s key and the list as its opener', async () => {
    const { el } = await start();
    const open = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockReturnValue(false);
    title(el, 'IDEA-7').click();
    expect(open.mock.calls).toEqual([['IDEA-7', 'list']]);
  });

  it('leaves a middle click and a click with a modifier to the browser: the title is a link with the idea’s address', async () => {
    const { el } = await start();
    const open = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockReturnValue(false);
    const link = title(el, 'IDEA-3');
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(middle);
    const meta = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    link.dispatchEvent(meta);
    expect([
      link.getAttribute('href'),
      open.mock.calls,
      middle.defaultPrevented,
      meta.defaultPrevented,
    ]).toEqual(['/issues/IDEA-3', [], false, false]);
  });

  it('opens the idea’s page, and Back brings the list back at its scroll with that row’s title focused', async () => {
    const { harness, scrolled, el } = await start();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1840 });
    title(el, 'IDEA-24').click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/issues/IDEA-24');
    TestBed.inject(Location).back();
    await harness.fixture.whenStable();
    await vi.waitFor(() => expect(scrolled).toEqual([[0, 1840]]));
    const back = harness.routeNativeElement as HTMLElement;
    expect([TestBed.inject(Router).url, document.activeElement]).toEqual([
      '/ideas',
      title(back, 'IDEA-24'),
    ]);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('does not restore anything when the list is opened anew rather than by Back', async () => {
    const { harness, scrolled, el } = await start();
    title(el, 'IDEA-24').click();
    await harness.fixture.whenStable();
    await harness.navigateByUrl('/ideas');
    await harness.fixture.whenStable();
    expect([scrolled, TestBed.inject(IdeasStore).focusedKey()]).toEqual([[], null]);
  });

  it('previews a click, Space or Alt-click while the pane fits over the state zone, and goes to the idea’s page for Enter or where it does not fit (issue preview plan 4b.2)', async () => {
    await start();
    const opener = TestBed.inject(IdeaOpen);
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    opener.fits = () => true;
    const fitting = (['click', 'space', 'alt', 'enter'] as const).map((how) =>
      opener.openIdea('IDEA-7', 'briefing', how),
    );
    opener.fits = () => false;
    const narrow = opener.openIdea('IDEA-7', 'added', 'click');
    expect([fitting, narrow, go.mock.calls]).toEqual([
      [true, true, true, false],
      false,
      [['/issues/IDEA-7'], ['/issues/IDEA-7']],
    ]);
  });

  it('opens the pane on a plain click while it fits: `?peek` on the list’s address, the row the current one; Enter on the title still goes to the page', async () => {
    const { harness, el } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    title(el, 'IDEA-7').dispatchEvent(click);
    await harness.fixture.whenStable();
    const router = TestBed.inject(Router);
    const opened = [router.url, click.defaultPrevented];
    await vi.waitFor(() => expect(title(el, 'IDEA-7').getAttribute('aria-current')).toBe('true'));
    title(el, 'IDEA-24').dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }),
    );
    await harness.fixture.whenStable();
    expect([opened, router.url]).toEqual([['/ideas?peek=IDEA-7', true], '/issues/IDEA-24']);
  });

  it('walks with J and K across the titles as drawn while the pane is open, says the edge, and closes on Escape on a title', async () => {
    const { harness, el } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    const router = TestBed.inject(Router);
    const keys = [...el.querySelectorAll<HTMLElement>('a[data-peek]')].map(
      (a) => a.dataset['peek'],
    );
    const first = title(el, keys[0]!);
    first.focus();
    first.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    await harness.fixture.whenStable();
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
      await harness.fixture.whenStable();
      await new Promise((done) => setTimeout(done));
      return new URL(router.url, 'http://x').searchParams.get('peek');
    };
    const walked = [await press('j'), await press('k'), await press('k')];
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
        'That is the first idea here.',
      ),
    );
    expect([walked, document.activeElement, await press('Escape')]).toEqual([
      [keys[1], keys[0], keys[0]],
      first,
      null,
    ]);
  });

  it('measures the pane over the state zone as the app draws it, from 420 to 760, else none (plan 4b.1’s figures)', () => {
    // The list’s card at windows of 1100 and 1440 with the sidebar open and 1100 folded, as the probe measured them, and a card that ends far from a wide sheet’s edge.
    expect([
      ideaPaneWidth({ left: 274, right: 1064 }, 1092),
      ideaPaneWidth({ left: 274, right: 1404 }, 1432),
      ideaPaneWidth({ left: 92, right: 1064 }, 1092),
      ideaPaneWidth({ left: 0, right: 1800 }, 2640),
    ]).toEqual([null, 500, 467, null]);
  });
  it('measures the pane beside Briefing over the room right of its 800 px column only, never narrowing it: that room up to 760, none under 420 (polish 2, point 1)', () => {
    // Briefing's panel at windows of 1440 and 1280 with the sidebar open (no room: the page opens), 1920 open (room enough), and a panel narrower than the column.
    expect([
      briefPaneWidth({ left: 274, right: 1404 }, 1432),
      briefPaneWidth({ left: 274, right: 1244 }, 1272),
      briefPaneWidth({ left: 274, right: 1884 }, 1912),
      briefPaneWidth({ left: 0, right: 3000 }, 3028),
      briefPaneWidth({ left: 274, right: 900 }, 1600),
    ]).toEqual([null, null, 433, 760, 700]);
  });
  // Review of delivery 4b: what only the flow pinned, or nothing did.
  const plain = () => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  const peekOf = () => new URL(TestBed.inject(Router).url, 'http://x').searchParams.get('peek');
  const label = () =>
    document.querySelector('.wl-issue-preview section')?.getAttribute('aria-label');

  it('goes to the idea’s page where the pane does not fit (jsdom lays nothing out): a click, and a pasted address', async () => {
    const { harness, el } = await start();
    const router = TestBed.inject(Router);
    title(el, 'IDEA-7').dispatchEvent(plain());
    await harness.fixture.whenStable();
    const clicked = router.url;
    await harness.navigateByUrl('/ideas?peek=IDEA-3');
    await vi.waitFor(() => expect(router.url).toBe('/issues/IDEA-3'));
    expect(clicked).toBe('/issues/IDEA-7');
  });

  it('follows the sheet with the pane open, and closes it once the pane no longer fits', async () => {
    const watchers: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          watchers.push(changed);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    try {
      const { harness, el } = await start();
      const opener = TestBed.inject(IdeaOpen);
      opener.fits = () => true;
      title(el, 'IDEA-7').dispatchEvent(plain());
      await harness.fixture.whenStable();
      for (const each of watchers) each();
      await harness.fixture.whenStable();
      const kept = peekOf();
      opener.fits = () => false;
      for (const each of watchers) each();
      await vi.waitFor(() => expect(peekOf()).toBeNull());
      expect(kept).toBe('IDEA-7');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('names the pane for the idea only for an idea of the board, not for an issue followed from Delivered by', async () => {
    const { harness } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    await harness.navigateByUrl('/ideas?peek=IDEA-7');
    await vi.waitFor(() => expect(label()).toBe('Preview of the idea'));
    await harness.navigateByUrl('/ideas?peek=DSP-221');
    await vi.waitFor(() => expect(label()).toBe('Preview of DSP-221'));
  });

  it('walks the titles in the order drawn when the pane opened, though the board is read again meanwhile', async () => {
    const reversed = ideasBoard({ items: [...IDEAS].reverse() });
    const { harness, el } = await start([ideasBoard(), reversed]);
    TestBed.inject(IdeaOpen).fits = () => true;
    const keys = [...el.querySelectorAll<HTMLElement>('a[data-peek]')].map(
      (a) => a.dataset['peek'],
    );
    const first = title(el, keys[0]!);
    first.focus();
    first.dispatchEvent(plain());
    await harness.fixture.whenStable();
    await TestBed.inject(IdeasStore).load();
    await harness.fixture.whenStable();
    const walk = async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }),
      );
      await harness.fixture.whenStable();
      await new Promise((done) => setTimeout(done));
      return peekOf();
    };
    expect([await walk(), await walk()]).toEqual([keys[1], keys[2]]);
  });

  it('patches the row from a change made in the pane, and reads the board again when it closes', async () => {
    const { harness, el, server } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    title(el, 'IDEA-3').dispatchEvent(plain());
    await harness.fixture.whenStable();
    const preview = await vi.waitFor(() => {
      const found = harness.fixture.debugElement.query(By.directive(IssuePreview));
      expect(found).not.toBeNull();
      return found.componentInstance as IssuePreview;
    });
    preview.changed.emit(ideaIssue(3, { title: 'Drivers work the whole shift offline' }));
    await harness.fixture.whenStable();
    const patched = title(el, 'IDEA-3').textContent?.trim();
    const reads = () => server.calls.filter((call) => call.path === '/ideas').length;
    const before = reads();
    title(el, 'IDEA-3').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(reads()).toBe(before + 1));
    expect(patched).toBe('Drivers work the whole shift offline');
  });
  it('walks Briefing’s titles after a pasted address, once Briefing has drawn them (review 5)', async () => {
    const { harness, el } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    await harness.navigateByUrl('/ideas?tab=brief&peek=IDEA-3');
    const titles = await vi.waitFor(() => {
      const found = [
        ...new Set(
          [...el.querySelectorAll<HTMLElement>('app-briefing a[data-peek]')].map(
            (a) => a.dataset['peek']!,
          ),
        ),
      ];
      expect(found).toContain('IDEA-3');
      return found;
    });
    await harness.fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    const at = titles.indexOf('IDEA-3');
    const next = titles[at + 1] ?? titles[at - 1];
    const from = el.querySelector<HTMLElement>('app-briefing a[data-peek="IDEA-3"]')!;
    from.focus();
    from.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: at + 1 < titles.length ? 'j' : 'k',
        bubbles: true,
        cancelable: true,
      }),
    );
    await harness.fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    expect(peekOf()).toBe(next);
  });

  it('says Briefing’s title of the idea the pane shows as the current one', async () => {
    const { harness, el } = await start();
    TestBed.inject(IdeaOpen).fits = () => true;
    await harness.navigateByUrl('/ideas?tab=brief&peek=IDEA-3');
    await vi.waitFor(() =>
      expect(
        [...el.querySelectorAll('app-briefing a[aria-current="true"]')].map((a) =>
          a.getAttribute('data-peek'),
        ),
      ).toEqual(['IDEA-3']),
    );
  });
});
