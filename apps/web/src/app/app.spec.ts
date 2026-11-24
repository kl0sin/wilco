import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer } from './api/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { FLEET } from './issues/testing';
import { SessionClient } from './session/session.client';
import { ANNA } from './session/testing';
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
  async function start() {
    const server = fakeServer({
      'GET /projects': { status: 200, body: [] },
      'GET /projects/FLT': { status: 200, body: FLEET },
      'GET /projects/FLT/issues': { status: 200, body: { items: [], nextCursor: null } },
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
    await go('/');
    return { el, router, go };
  }
  it('leaves focus alone on the first page, and moves it to the heading of the next', async () => {
    const { el, go } = await start();
    expect(document.activeElement).toBe(document.body);
    await go('/projects/FLT');
    const heading = el.querySelector('main h1');
    expect([heading?.textContent?.trim(), document.activeElement]).toEqual(['Issues', heading]);
    expect(heading?.getAttribute('tabindex')).toBe('-1');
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
});
