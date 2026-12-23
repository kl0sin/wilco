import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivationStart, NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer } from './api/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { FLEET } from './issues/testing';
import { SessionClient } from './session/session.client';
import { ANNA } from './session/testing';
import { list } from './connect/testing';
import { ReadinessClient } from './status/readiness.client';

describe('App', () => {
  it('creates the app', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it.each([
    ['/status', 'Status – wilco'],
    ['/nowhere', 'Page not found – wilco'],
  ])('titles %s as %s', async (url, title) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: ReadinessClient, useValue: { get: () => Promise.resolve(null) } },
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    expect(document.title).toBe(title);
  });
});

@Component({ template: '<p></p>' })
class Headless {}

describe('App, after a route change', () => {
  afterEach(() => vi.restoreAllMocks());
  async function open() {
    const server = fakeServer({
      'GET /projects': { status: 200, body: [] },
      'GET /projects/FLT': { status: 200, body: FLEET },
      'GET /projects/FLT/issues': { status: 200, body: { items: [], nextCursor: null } },
      'GET /tokens': list(),
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'headless', component: Headless }, ...routes]);
    const go = async (url: string) => {
      await router.navigateByUrl(url);
      await fixture.whenStable();
    };
    return { el, router, go, fixture };
  }
  async function start() {
    const app = await open();
    await app.go('/');
    return app;
  }
  it('leaves focus alone on the first page, and moves it to the heading of the next', async () => {
    const { el, go } = await start();
    expect(document.activeElement).toBe(document.body);
    await go('/projects/FLT');
    const heading = el.querySelector('main h1');
    expect([heading?.textContent?.trim(), document.activeElement]).toEqual(['Issues', heading]);
    expect(heading?.getAttribute('tabindex')).toBe('-1');
  });
  // Review-skeletons minor 13: a page opened from a scrolled list stood at the list's place under its skeleton, and its heading's focus then scrolled it.
  it('opens a new page at its top before it is drawn and focuses its heading without a scroll; Back leaves the place alone', async () => {
    const { el, go, router, fixture } = await start();
    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const focused = vi.spyOn(HTMLElement.prototype, 'focus');
    let drawn: Element | null | undefined;
    const ended = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) drawn = el.querySelector('main h1');
    });
    await go('/projects/FLT');
    const heading = el.querySelector('main h1');
    expect([drawn, scrolled.mock.calls, focused.mock.calls, document.activeElement]).toEqual([
      null,
      [[0, 0]],
      [[{ preventScroll: true }]],
      heading,
    ]);
    scrolled.mockClear();
    focused.mockClear();
    // As the app's first navigation does: Back and Forward reach the router.
    router.setUpLocationChangeListener();
    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(router.url).toBe('/'));
    await fixture.whenStable();
    ended.unsubscribe();
    expect([router.url, scrolled.mock.calls, focused.mock.calls.flat()]).toEqual([
      '/',
      [],
      [undefined],
    ]);
  });
  it('moves focus to the main landmark when the page has no heading', async () => {
    const { el, go } = await start();
    await go('/headless');
    expect(document.activeElement).toBe(el.querySelector('main'));
  });
  it('leaves focus alone when only the query changes', async () => {
    const { el, go } = await start();
    await go('/projects/FLT');
    const field = el.querySelector<HTMLElement>('main app-new-issue-button button') as HTMLElement;
    field.focus();
    await go('/projects/FLT?page=2');
    expect(document.activeElement).toBe(field);
  });
  it('moves focus from a control outside the page that kept it, such as the switcher', async () => {
    const { el, go } = await start();
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    await go('/projects/FLT');
    expect(document.activeElement).toBe(el.querySelector('main h1'));
    trigger.remove();
  });
  it('leaves focus where the person put it while the page was coming', async () => {
    const { router, go } = await start();
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    const moved = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) elsewhere.focus();
    });
    await go('/projects/FLT');
    moved.unsubscribe();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
  it('draws a page that stands alone without the sidebar and the sheet, and the shell again on the next page', async () => {
    const { el, go } = await start();
    const shell = () => [
      el.classList.contains('signed-in'),
      el.querySelector('#wl-sidebar') !== null,
      el.querySelector('.brand-line') !== null,
    ];
    expect(shell()).toEqual([true, true, false]);
    await go('/connect/done');
    expect(shell()).toEqual([false, false, true]);
    expect(document.activeElement).toBe(el.querySelector('main h1'));
    await go('/');
    expect(shell()).toEqual([true, true, false]);
  });
  it('never shows the sidebar when the first page stands alone, not even before the page has loaded', async () => {
    const { el, router, fixture, go } = await open();
    const seen: boolean[] = [];
    const looked = router.events.subscribe((event) => {
      if (!(event instanceof ActivationStart)) return;
      fixture.detectChanges();
      seen.push(el.querySelector('#wl-sidebar') !== null);
    });
    await go('/connect/done');
    looked.unsubscribe();
    expect([seen.length > 0, seen.includes(true), el.querySelector('#wl-sidebar')]).toEqual([
      true,
      false,
      null,
    ]);
  });
});
