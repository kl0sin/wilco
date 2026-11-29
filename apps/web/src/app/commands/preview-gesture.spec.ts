import { Component, inject, viewChild, type AfterViewInit, type ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { SpyLocation, provideLocationMocks } from '@angular/common/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeClock } from '../ui/atoms/testing';
import { ClickChoice, type ClickChoiceValue } from '../session/click-choice';
import {
  PANE_WIDTH,
  PreviewGesture,
  fitWidth,
  paneTop,
  storeWidth,
  storedWidth,
} from './preview-gesture';

/** A view with two openers, the gesture installed on its root as a view does; `peek` read back from the address. */
@Component({
  template: `<div #root>
    <a [attr.data-peek]="'DSP-221'" href="/issues/DSP-221" (click)="followed.push('DSP-221')" i18n
      >DSP-221</a
    >
    <a [attr.data-peek]="'DSP-224'" href="/issues/DSP-224" (click)="followed.push('DSP-224')" i18n
      >DSP-224</a
    >
    <a href="/issues/DSP-9" class="plain" (click)="followed.push('DSP-9')" i18n>DSP-9</a>
    <div data-key-holder>
      <a [attr.data-peek]="'DSP-230'" href="/issues/DSP-230" (click)="followed.push('DSP-230')" i18n
        >DSP-230</a
      >
    </div>
  </div>`,
  providers: [PreviewGesture],
})
class View implements AfterViewInit {
  /** A reading place's install (issue preview plan, call 5): Space and Alt-click only. */
  static plain = true;
  /** An opener that decides for itself (Ideas' `openIdea`): what it answers, and what it was asked. */
  static decide: ((link: HTMLElement, how: string) => boolean) | undefined = undefined;
  readonly gesture = inject(PreviewGesture);
  private readonly router = inject(Router);
  readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  readonly followed: string[] = [];
  readonly origins: string[] = [];
  peek(): string | null {
    return this.router.parseUrl(this.router.url).queryParams['peek'] ?? null;
  }
  remove = () => undefined as void;
  ngAfterViewInit(): void {
    this.remove = this.gesture.install(
      this.root().nativeElement,
      () => this.peek(),
      (link) => this.origins.push(link.dataset['peek'] ?? ''),
      View.plain,
      View.decide,
    );
  }
}

@Component({ template: '' })
class Blank {}

async function setup(url = '/projects/DSP', choice: ClickChoiceValue = 'preview') {
  TestBed.configureTestingModule({
    providers: [
      { provide: ClickChoice, useValue: { value: () => choice } },
      // The history as a test double, so Back and a step back over several entries run in the spec's own time.
      provideLocationMocks(),
      provideRouter([
        { path: 'projects/:key', component: View },
        { path: 'issues/:key', component: Blank },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const tick = fakeClock(harness.fixture);
  const view = () => harness.routeDebugElement!.componentInstance as View;
  const router = TestBed.inject(Router);
  const link = (key: string) =>
    harness.routeNativeElement!.querySelector<HTMLAnchorElement>(`a[data-peek="${key}"]`)!;
  const click = async (target: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init });
    target.dispatchEvent(event);
    await tick(0);
    return event;
  };
  const space = async (target: HTMLElement) => {
    target.focus();
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    await tick(0);
    return event;
  };
  const location = TestBed.inject(Location) as SpyLocation;
  const depth = () => (location.getState() as { peekDepth?: number } | null)?.peekDepth ?? 0;
  /** The address writes since now, a replaced one marked "replace: " (the double's own record). */
  const writes =
    (from = location.urlChanges.length) =>
    () =>
      location.urlChanges.slice(from);
  /** The browser's step back over `n` entries, as it lands: on the view without peek. */
  const steps: number[] = [];
  vi.spyOn(location, 'historyGo').mockImplementation((n = 0) => {
    steps.push(n);
    void router.navigateByUrl(router.url.replace(/[?&]peek=[^&#]*/, ''));
  });
  return { harness, tick, view, router, link, click, space, depth, writes, steps };
}

describe('PreviewGesture (issue preview plan, task 2a.4)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens on a plain click: one step with its depth, the link never sees the click, the opener told', async () => {
    const { view, router, link, click, depth, writes } = await setup();
    const written = writes();
    const event = await click(link('DSP-221'));
    expect([
      router.url,
      depth(),
      written(),
      event.defaultPrevented,
      view().followed,
      view().origins,
    ]).toEqual([
      '/projects/DSP?peek=DSP-221',
      1,
      ['/projects/DSP?peek=DSP-221'],
      true,
      [],
      ['DSP-221'],
    ]);
  });

  it('leaves Enter (detail 0), a modified click and a middle click to the link', async () => {
    const { view, router, link, click } = await setup();
    const presses: MouseEventInit[] = [
      { detail: 0 },
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { button: 1 },
    ];
    const taken = [];
    for (const press of presses) taken.push((await click(link('DSP-221'), press)).defaultPrevented);
    expect([taken, router.url]).toEqual([[false, false, false, false, false], '/projects/DSP']);
    expect(view().followed.length).toBe(5);
  });

  it('opens on Alt-click too, and leaves a link that is not an opener alone', async () => {
    const { router, harness, link, click } = await setup();
    const plain = harness.routeNativeElement!.querySelector('a.plain')!;
    expect((await click(plain)).defaultPrevented).toBe(false);
    await click(link('DSP-224'), { altKey: true });
    expect(router.url).toBe('/projects/DSP?peek=DSP-224');
  });

  it('walks to another row while open, replacing the step and keeping its depth; a click on the open row keeps it', async () => {
    const { tick, router, link, click, depth, writes } = await setup();
    await click(link('DSP-221'));
    await tick(600);
    const written = writes();
    await click(link('DSP-224'));
    expect([router.url, depth(), written()]).toEqual([
      '/projects/DSP?peek=DSP-224',
      1,
      ['replace: /projects/DSP?peek=DSP-224'],
    ]);
    await click(link('DSP-224'));
    expect([router.url, written().length]).toEqual(['/projects/DSP?peek=DSP-224', 1]);
  });

  it('opens on Space, and Space on the open row closes it', async () => {
    const { router, link, space, steps } = await setup();
    expect((await space(link('DSP-221'))).defaultPrevented).toBe(true);
    expect(router.url).toBe('/projects/DSP?peek=DSP-221');
    await space(link('DSP-221'));
    expect([steps, router.url]).toEqual([[-1], '/projects/DSP']);
  });

  it('goes to the page on a second press within 500 ms, wherever it lands, replacing the step', async () => {
    const { tick, router, link, click, harness, writes } = await setup();
    await click(link('DSP-221'));
    await tick(200);
    const written = writes();
    await click(harness.routeNativeElement!.ownerDocument.body, { detail: 2 });
    await tick(0);
    expect([router.url, written()]).toEqual(['/issues/DSP-221', ['replace: /issues/DSP-221']]);
  });

  it('leaves a single click elsewhere within 500 ms alone (a filter, a field)', async () => {
    const { tick, router, link, click, harness } = await setup();
    await click(link('DSP-221'));
    await tick(100);
    const event = await click(harness.routeNativeElement!.ownerDocument.body);
    expect([event.defaultPrevented, router.url]).toEqual([false, '/projects/DSP?peek=DSP-221']);
  });

  it('keeps the frame on a second press after 500 ms', async () => {
    const { tick, router, link, click } = await setup();
    await click(link('DSP-221'));
    await tick(501);
    await click(link('DSP-221'));
    expect(router.url).toBe('/projects/DSP?peek=DSP-221');
  });

  it('takes nothing below 900 px', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(width < 900px)' }));
    const { router, link, click, space } = await setup();
    expect((await click(link('DSP-221'))).defaultPrevented).toBe(false);
    expect((await space(link('DSP-221'))).defaultPrevented).toBe(false);
    expect(router.url).toBe('/projects/DSP');
  });

  it('closes by stepping back over its steps: one, and two after a followed issue', async () => {
    const { tick, view, router, link, click, depth, steps } = await setup();
    await click(link('DSP-221'));
    await tick(600);
    await view().gesture.close();
    expect(router.url).toBe('/projects/DSP');
    await click(link('DSP-221'));
    await tick(600);
    await view().gesture.follow('DSP-9');
    await tick(0);
    expect([router.url, depth()]).toEqual(['/projects/DSP?peek=DSP-9', 2]);
    await view().gesture.close();
    expect([steps, router.url]).toEqual([[-1, -2], '/projects/DSP']);
  });

  // Review of 4a: Escape on a marked link inside the pane is answered by the pane and by its view; the second close is the first one, never a second step back.
  it('takes a close asked again while one is on its way as that same close: one step back', async () => {
    const { tick, view, router, link, click, steps } = await setup();
    await click(link('DSP-221'));
    await tick(600);
    const first = view().gesture.close();
    const again = view().gesture.close();
    await Promise.all([first, again]);
    expect([again === first, steps, router.url]).toEqual([true, [-1], '/projects/DSP']);
  });

  it('closes by replacing the address when it has no depth: a pasted address, or a filter changed since', async () => {
    const { tick, view, router, link, click, steps, writes } = await setup(
      '/projects/DSP?peek=DSP-221',
    );
    const written = writes();
    await view().gesture.close();
    expect([router.url, written(), steps]).toEqual([
      '/projects/DSP',
      ['replace: /projects/DSP'],
      [],
    ]);
    await click(link('DSP-221'));
    await tick(600);
    await router.navigateByUrl('/projects/DSP?status=open&peek=DSP-221');
    await view().gesture.close();
    expect([router.url, steps]).toEqual(['/projects/DSP?status=open', []]);
  });

  it('goes to the page from a link opened below 900 px, the view without peek under it', async () => {
    const { view, router, writes } = await setup('/projects/DSP?peek=DSP-221');
    const written = writes();
    await view().gesture.narrowed('DSP-221');
    expect([router.url, written()]).toEqual([
      '/issues/DSP-221',
      ['replace: /projects/DSP', '/issues/DSP-221'],
    ]);
  });
});

describe('PreviewGesture, the click setting (issue preview plan, task 2b.2)', () => {
  it('“Opens the page”: a plain click is the link’s, with no frame open and with one open; Alt-click and Space still preview', async () => {
    const { view, router, link, click, space } = await setup('/projects/DSP', 'page');
    const plain = await click(link('DSP-221'));
    expect([plain.defaultPrevented, router.url, view().followed]).toEqual([
      false,
      '/projects/DSP',
      ['DSP-221'],
    ]);
    await click(link('DSP-224'), { altKey: true });
    expect(router.url).toBe('/projects/DSP?peek=DSP-224');
    const again = await click(link('DSP-221'));
    expect([again.defaultPrevented, router.url]).toEqual([false, '/projects/DSP?peek=DSP-224']);
    await space(link('DSP-221'));
    expect(router.url).toBe('/projects/DSP?peek=DSP-221');
  });

  it('“Shows a preview”: a plain click previews, as before', async () => {
    const { router, link, click } = await setup('/projects/DSP', 'preview');
    expect((await click(link('DSP-221'))).defaultPrevented).toBe(true);
    expect(router.url).toBe('/projects/DSP?peek=DSP-221');
  });
});

describe('The pane’s width (issue preview plan, task 2b.3)', () => {
  afterEach(() => localStorage.clear());

  it('fits the asked width between 400 and 760, never past the sheet less 300, and 400 on a sheet under 700', () => {
    expect([
      fitWidth(420, 1169),
      fitWidth(300, 1169),
      fitWidth(900, 1169),
      fitWidth(760, 1000),
      fitWidth(760, 699),
      fitWidth(500, 700),
    ]).toEqual([420, 400, 760, 700, 400, 400]);
  });

  it('remembers a width per person in this browser, the default for anyone else or a value out of bounds, and nothing when storage throws', () => {
    storeWidth('p-1', 560);
    localStorage.setItem('wilco.preview-width:p-2', '9000');
    const kept = [storedWidth('p-1'), storedWidth('p-2'), storedWidth('p-3'), storedWidth(null)];
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => storeWidth('p-1', 600)).not.toThrow();
    expect([...kept, storedWidth('p-1')]).toEqual([560, 420, 420, 420, PANE_WIDTH.start]);
    vi.restoreAllMocks();
  });
});

describe('PreviewGesture, the backlog and the reading places (issue preview plan, tasks 4a.1 and 4a.2)', () => {
  afterEach(() => (View.plain = true));

  it('a reading place: a plain click stays a link; Alt-click and Space open the frame', async () => {
    View.plain = false;
    const { view, router, link, click, space } = await setup();
    const plain = await click(link('DSP-221'));
    expect([plain.defaultPrevented, router.url, view().followed]).toEqual([
      false,
      '/projects/DSP',
      ['DSP-221'],
    ]);
    expect((await click(link('DSP-221'), { altKey: true })).defaultPrevented).toBe(true);
    expect(router.url).toBe('/projects/DSP?peek=DSP-221');
    await space(link('DSP-224'));
    expect(router.url).toBe('/projects/DSP?peek=DSP-224');
  });

  it('never takes a marked link inside a frame (its own follow rule answers it): a click, Alt-click and Space are left alone', async () => {
    const { router, harness, click, space } = await setup();
    const inFrame = harness.routeNativeElement!.querySelector<HTMLAnchorElement>(
      '[data-key-holder] a[data-peek]',
    )!;
    const taken = [
      (await click(inFrame)).defaultPrevented,
      (await click(inFrame, { altKey: true })).defaultPrevented,
      (await space(inFrame)).defaultPrevented,
    ];
    expect([taken, router.url]).toEqual([[false, false, false], '/projects/DSP']);
  });

  it('closes at once on a pick-up (closeNow): the frame is told once that this close has no fade', async () => {
    const { tick, view, router, link, click, steps } = await setup();
    await click(link('DSP-221'));
    await tick(600);
    const closing = view().gesture.closeNow();
    expect([view().gesture.takeAbrupt(), view().gesture.takeAbrupt()]).toEqual([true, false]);
    await closing;
    expect([steps, router.url]).toEqual([[-1], '/projects/DSP']);
  });

  it('keeps the address’s fragment (a comment’s link on the issue page) when it opens and closes', async () => {
    const { view, router, link, click } = await setup('/projects/DSP#comment-1');
    await click(link('DSP-221'));
    expect(router.url).toBe('/projects/DSP?peek=DSP-221#comment-1');
    await view().gesture.close();
    expect(router.url).toBe('/projects/DSP#comment-1');
  });
});

describe('PreviewGesture with an opener that decides (issue preview plan, task 4b.2)', () => {
  afterEach(() => (View.decide = undefined));

  it('asks before an opening, with the gesture: a yes opens, a no leaves the event taken and the address as it was; a walk is not asked', async () => {
    const asked: string[] = [];
    let answer = false;
    View.decide = (link, how) => {
      asked.push(`${link.dataset['peek']} ${how}`);
      return answer;
    };
    const { view, router, link, click, space } = await setup();
    const refused = await click(link('DSP-221'));
    const after = [router.url, refused.defaultPrevented, view().followed];
    answer = true;
    await click(link('DSP-221'), { altKey: true });
    const opened = router.url;
    await space(link('DSP-224'));
    expect([after, opened, router.url, asked]).toEqual([
      ['/projects/DSP', true, []],
      '/projects/DSP?peek=DSP-221',
      '/projects/DSP?peek=DSP-224',
      ['DSP-221 click', 'DSP-221 alt'],
    ]);
  });
});

describe('paneTop', () => {
  const at = (element: Element, top: number, bottom: number) =>
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top, bottom } as DOMRect);

  it('stands under the view’s header and Showing line, and starts on the view’s card when it is the first thing under them (review 5, point 6)', () => {
    const sheet = document.createElement('main');
    sheet.innerHTML =
      '<header class="h"></header><p class="showing"></p><div class="card" data-pane-onto></div><section data-key-holder><div data-pane-onto></div></section>';
    at(sheet, 8, 900);
    at(sheet.querySelector('.h')!, 8, 140);
    at(sheet.querySelector('.showing')!, 148, 168);
    const card = sheet.querySelector('.card')!;
    at(card, 180, 900);
    const onCard = paneTop(sheet, '.h, .showing');
    card.setAttribute('hidden', '');
    const hidden = paneTop(sheet, '.h, .showing');
    expect([onCard, hidden, paneTop(sheet, null)]).toEqual([180, 168, 8]);
  });
});
