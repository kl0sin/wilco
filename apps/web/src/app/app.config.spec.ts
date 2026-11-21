import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap, type ResolveFn } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer } from './api/testing';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { DEV_ROUTES as PRODUCTION_DEV_ROUTES } from './dev-routes.prod';
import { FLEET, fleetIssue } from './issues/testing';
import { SessionClient } from './session/session.client';
import { ANNA } from './session/testing';

describe('appConfig', () => {
  afterEach(() => vi.restoreAllMocks());
  it('starts loading the session when the app starts, without waiting for the answer', async () => {
    const me = vi.fn(() => new Promise<null>(() => undefined)); // never answers
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: SessionClient, useValue: { me } }],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(me).toHaveBeenCalledOnce();
  });
  it('keeps the routes in order, each with a title, the not-found page last and without a guard', () => {
    expect(
      routes.map((route) => [
        route.path,
        typeof route.title === 'function' ? 'resolver' : route.title,
        route.canActivate?.length ?? 0,
        route.loadComponent !== undefined,
      ]),
    ).toEqual([
      // The two pages a first visit lands on are lazy too, so the initial bundle keeps their parts out.
      ['', 'Projects – wilco', 1, true],
      ['projects/new', 'New project – wilco', 1, true],
      ['projects/:key', 'resolver', 1, true],
      ['projects/:key/members', 'resolver', 1, true],
      ['issues/:key', 'resolver', 1, true],
      ['connect', 'Connect your assistant – wilco', 1, true],
      ['people', 'People – wilco', 1, true],
      ['status', 'Status – wilco', 1, false],
      ['sign-in', 'Sign in – wilco', 1, true],
      // Development only: the production build replaces dev-routes.ts with dev-routes.prod.ts.
      ['styleguide', 'Styleguide – wilco', 0, false],
      ['**', 'Page not found – wilco', 0, false],
    ]);
  });
  it('titles the members page after the project’s key', () => {
    const title = routes.find((route) => route.path === 'projects/:key/members')
      ?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key: 'SEC' }) } as never, {} as never),
      ),
    ).toBe('SEC members – wilco');
  });
  it('has no development routes in production', () => {
    expect(PRODUCTION_DEV_ROUTES).toEqual([]);
  });
  it.each([
    ['projects/:key', 'FLT'],
    ['issues/:key', 'FLT-449'],
  ])('titles %s after its key', (path, key) => {
    const title = routes.find((route) => route.path === path)?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key }) } as never, {} as never),
      ),
    ).toBe(`${key} – wilco`);
  });
  it('hands the key in the address to the issue list', async () => {
    const server = fakeServer({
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
    const harness = await RouterTestingHarness.create('/projects/FLT');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent?.trim()).toBe('Fleet');
  });
  it('hands the key in the address to the issue page', async () => {
    const server = fakeServer({
      'GET /issues/FLT-449': { status: 200, body: fleetIssue() },
      'GET /projects/FLT': { status: 200, body: FLEET },
      'GET /issues/FLT-449/history': { status: 200, body: { items: [], nextCursor: null } },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const harness = await RouterTestingHarness.create('/issues/FLT-449');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent?.trim()).toBe(
      'Sign-in loop with single sign-on',
    );
  });
});
