import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, type ResolveFn, type Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer } from './api/testing';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { DEV_ROUTES as PRODUCTION_DEV_ROUTES } from './dev-routes.prod';
import { FLEET, fleetIssue } from './issues/testing';
import { SessionClient } from './session/session.client';
import { SessionStore } from './session/session.store';
import { FLEET_SETTINGS } from './settings/testing';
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
  it('reads no team session on an address of the support portal', async () => {
    const me = vi.fn(() => new Promise<null>(() => undefined));
    const before = location.pathname;
    history.replaceState(null, '', '/support/requests/14');
    try {
      TestBed.configureTestingModule({
        providers: [...appConfig.providers, { provide: SessionClient, useValue: { me } }],
      });
      await TestBed.inject(ApplicationInitStatus).donePromise;
      expect(me).not.toHaveBeenCalled();
    } finally {
      history.replaceState(null, '', before);
    }
  });
  it('keeps the routes in order, each with a title, the not-found page last', () => {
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
      // The project as a whole: a redirect to the view the person used last in it, else Issues (design 2026-12-10-wilco-project-last-view).
      ['projects/:key', undefined, 0, false],
      ['projects/:key/issues', 'resolver', 1, true],
      ['projects/:key/backlog', 'resolver', 1, true],
      ['projects/:key/board', 'resolver', 1, true],
      // The Customer requests queue (Customer Service design).
      ['projects/:key/requests', 'resolver', 1, true],
      ['projects/:key/releases', 'resolver', 1, true],
      ['projects/:key/releases/:name', 'resolver', 1, true],
      ['projects/:key/ideas', 'resolver', 1, true],
      ['projects/:key/members', 'resolver', 1, true],
      ['projects/:key/settings', 'resolver', 1, true],
      // The epic's branch (epic branch design).
      ['issues/:key/branch', 'resolver', 1, true],
      ['issues/:key', 'resolver', 1, true],
      ['connect/authorize', 'Connect an assistant – wilco', 1, true],
      ['connect/done', 'resolver', 1, true],
      ['connect', 'Connect your assistant – wilco', 1, true],
      // Workspace › Ideas (Ideas per project design): the places when its lazy canMatch says so, else the organisation's list.
      ['ideas', 'Ideas – wilco', 1, true],
      ['ideas', 'Ideas – wilco', 1, true],
      ['for-you', 'For you – wilco', 1, true],
      ['people', 'People – wilco', 1, true],
      // A customer company's page (Customer Service design, Organisation › Customers).
      ['settings/customers/:id', 'Customers – wilco', 1, true],
      // The organisation's settings, General and Custom fields (M7 Task 22) its sections.
      ['settings', 'Organisation settings – wilco', 1, true],
      // Help (help prototype): the home and a page of the guide.
      ['help', 'Help – wilco', 1, true],
      ['help/:category/:page', 'Help – wilco', 1, true],
      // Lazy since M7 web part 2: its readiness schema would bring zod into the initial bundle.
      ['status', 'Status – wilco', 1, true],
      ['sign-in', 'Sign in – wilco', 1, true],
      ['sign-in/link', 'Sign in – wilco', 0, true],
      // The support portal (Customer Service web plan, Task 1): no team guard, its own client.
      ['support/sign-in', 'Sign in – Support', 0, true],
      ['support/sign-in/link', 'Sign in – Support', 0, true],
      ['support', 'Support', 0, true],
      // Development only: the production build replaces dev-routes.ts with dev-routes.prod.ts.
      ['styleguide', 'Styleguide – wilco', 0, false],
      // Lazy since the shell redesign's stage 3: it was the last eager user of the page header and page parts. Its guard sends a customer to the portal.
      ['**', 'Page not found – wilco', 1, true],
    ]);
  });
  it('opens the portal’s start on any other portal address, never the team’s Page not found', () => {
    expect(routes.find((route) => route.path === 'support')?.children?.at(-1)).toEqual({
      path: '**',
      redirectTo: '',
    });
  });
  it('names the guide page of each screen that has one, for its header’s help and ?', () => {
    // Help in the app (help prototype, recommendation 8); scripts/guide.test.mjs checks each page is in docs/guide.
    const helps = (list: Routes, under = ''): [string, unknown][] =>
      list.flatMap((route) => {
        const path = [under, route.path].filter(Boolean).join('/');
        return [
          ...(route.data?.['help'] ? [[path, route.data['help']] as [string, unknown]] : []),
          ...helps(route.children ?? [], path),
        ];
      });
    expect(helps(routes)).toEqual([
      ['', 'start/sign-in-and-find-your-way'],
      ['projects/new', 'admin/create-a-project'],
      ['projects/:key/issues', 'views/filter-the-issue-list'],
      ['projects/:key/backlog', 'plan/order-the-backlog'],
      ['projects/:key/board', 'views/work-on-the-board'],
      ['projects/:key/requests', 'issues/answer-a-customer'],
      ['projects/:key/releases', 'plan/plan-and-ship-a-release'],
      ['projects/:key/releases/:name', 'plan/plan-and-ship-a-release'],
      ['projects/:key/ideas', 'ideas/put-in-an-idea'],
      ['projects/:key/members', 'admin/give-people-a-role'],
      ['projects/:key/settings', 'admin/who-sees-what'],
      ['projects/:key/settings/types', 'admin/change-statuses-types-and-workflow'],
      ['projects/:key/settings/statuses', 'admin/change-statuses-types-and-workflow'],
      ['projects/:key/settings/workflow', 'admin/change-statuses-types-and-workflow'],
      ['projects/:key/settings/fields', 'admin/add-custom-fields'],
      ['projects/:key/settings/code', 'admin/connect-github-and-environments'],
      ['projects/:key/settings/service', 'admin/run-customer-service'],
      ['projects/:key/settings/changes', 'admin/change-statuses-types-and-workflow'],
      ['projects/:key/settings/deleted', 'issues/delete-and-restore-an-issue'],
      ['issues/:key/branch', 'plan/follow-an-epics-branch'],
      ['issues/:key', 'issues/change-an-issues-details'],
      ['connect/authorize', 'assistants/connect-an-assistant'],
      ['connect', 'assistants/connect-an-assistant'],
      ['ideas', 'ideas/put-in-an-idea'],
      ['ideas', 'ideas/put-in-an-idea'],
      ['for-you', 'start/see-what-needs-you'],
      ['people', 'admin/manage-people'],
      ['settings/customers/:id', 'admin/run-customer-service'],
      ['settings', 'admin/set-the-organisation-name-and-time-zone'],
      ['settings/fields', 'admin/add-custom-fields'],
      ['settings/github', 'admin/connect-github-and-environments'],
      ['settings/customers', 'admin/run-customer-service'],
    ]);
  });
  it('titles the Connected page by its result, and draws it without the shell', () => {
    const route = routes.find((each) => each.path === 'connect/done');
    const title = route?.title as ResolveFn<string>;
    const titled = (query: Record<string, string>) =>
      TestBed.runInInjectionContext(() =>
        title({ queryParamMap: convertToParamMap(query) } as never, {} as never),
      );
    expect([titled({}), titled({ result: 'denied' }), titled({ result: 'other' })]).toEqual([
      'Connected – wilco',
      'Not connected – wilco',
      'Connected – wilco',
    ]);
    expect(route?.data).toEqual({ bare: true });
  });
  it('titles the backlog after the project’s key and loads it lazily for people signed in', () => {
    const route = routes.find((each) => each.path === 'projects/:key/backlog');
    const title = route?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key: 'LOGISTICS1' }) } as never, {} as never),
      ),
    ).toBe('LOGISTICS1 backlog – wilco');
    expect([
      route?.loadComponent !== undefined,
      route?.component,
      route?.canActivate?.length,
    ]).toEqual([true, undefined, 1]);
  });
  it('titles the board after the project’s key and loads it lazily for people signed in', () => {
    const route = routes.find((each) => each.path === 'projects/:key/board');
    const title = route?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key: 'FLT' }) } as never, {} as never),
      ),
    ).toBe('FLT board – wilco');
    expect([
      route?.loadComponent !== undefined,
      route?.component,
      route?.canActivate?.length,
    ]).toEqual([true, undefined, 1]);
  });
  it('titles a project’s own Ideas after its key, and the organisation’s list under its own key as /ideas is titled', async () => {
    const me = { ...ANNA, ideasBoard: { key: 'IDEA', onBoard: true, archived: false } };
    TestBed.configureTestingModule({
      providers: [{ provide: SessionClient, useValue: { me: () => Promise.resolve(me) } }],
    });
    await TestBed.inject(SessionStore).load();
    const title = routes.find((route) => route.path === 'projects/:key/ideas')
      ?.title as ResolveFn<string>;
    const titled = (key: string) =>
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key }) } as never, {} as never),
      );
    expect([titled('DSP'), titled('IDEA')]).toEqual(['DSP ideas – wilco', 'Ideas – wilco']);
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
  it('titles the settings after the project’s key, loads them lazily with their sections', () => {
    const route = routes.find((each) => each.path === 'projects/:key/settings');
    const title = route?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key: 'FLT' }) } as never, {} as never),
      ),
    ).toBe('FLT settings – wilco');
    expect(route?.loadComponent).toBeDefined();
    expect(
      (route?.children ?? []).map((child) => [
        child.path,
        child.loadComponent !== undefined,
        child.canDeactivate?.length ?? 0,
      ]),
    ).toEqual([
      ['', true, 1],
      ['types', true, 0],
      ['statuses', true, 0],
      ['workflow', true, 1],
      ['fields', true, 0],
      // Code and environments (code and releases design): GitHub, the repositories, the branch prefix; unsaved repository ticks ask before leaving.
      ['code', true, 1],
      // Customer Service: the switch, what customers see, targets; unsaved edits ask before leaving.
      ['service', true, 1],
      ['changes', true, 0],
      // Deleted issues (deleted issues design): its own chunk, for the project's Admins.
      ['deleted', true, 0],
    ]);
  });
  it('loads the organisation’s settings lazily with General, Custom fields and GitHub as sections, General asking before a draft is left, Custom fields titled as before', () => {
    const route = routes.find((each) => each.path === 'settings');
    expect(
      (route?.children ?? []).map((child) => [
        child.path,
        child.loadComponent !== undefined,
        child.canDeactivate?.length ?? 0,
        child.title ?? null,
      ]),
    ).toEqual([
      ['', true, 1, null],
      ['fields', true, 0, 'Custom fields – wilco'],
      ['github', true, 0, 'GitHub – wilco'],
      ['customers', true, 0, 'Customers – wilco'],
    ]);
  });
  it('hands the key in the address to the settings', async () => {
    const server = fakeServer({
      'GET /projects/FLT/settings': { status: 200, body: FLEET_SETTINGS },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const harness = await RouterTestingHarness.create('/projects/FLT/settings');
    await harness.fixture.whenStable();
    const el = harness.routeNativeElement;
    expect(el?.querySelector('h1')?.textContent?.trim()).toBe('Settings');
    expect(el?.querySelector('h2')?.textContent?.trim()).toBe('General');
  });
  it.each([
    ['missing', 404],
    ['failed', 500],
  ])('lets a person leave a settings page that is %s', async (_state, status) => {
    const server = fakeServer({
      'GET /projects/FLT/settings': {
        status,
        body: {
          statusCode: status,
          code: status === 404 ? 'project_not_found' : 'x',
          message: 'x',
        },
      },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    const harness = await RouterTestingHarness.create('/projects/FLT/settings');
    await harness.fixture.whenStable();
    await expect(harness.navigateByUrl('/status')).resolves.toBeDefined();
    expect(TestBed.inject(Router).url).toBe('/status');
  });
  it('has no development routes in production', () => {
    expect(PRODUCTION_DEV_ROUTES).toEqual([]);
  });
  it.each([
    ['projects/:key/issues', 'FLT'],
    ['issues/:key', 'FLT-449'],
  ])('titles %s after its key', (path, key) => {
    const title = routes.find((route) => route.path === path)?.title as ResolveFn<string>;
    expect(
      TestBed.runInInjectionContext(() =>
        title({ paramMap: convertToParamMap({ key }) } as never, {} as never),
      ),
    ).toBe(`${key} – wilco`);
  });
  it('hands the key in the address to the issue list, where a project opens the first time', async () => {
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
    // The project the key names was read: its New issue button shows under the view's title.
    expect([
      harness.routeNativeElement?.querySelector('h1')?.textContent?.trim(),
      harness.routeNativeElement?.querySelector('app-new-issue-button') !== null,
    ]).toEqual(['Issues', true]);
  });
  it('hands the key in the address to the issue page', async () => {
    const server = fakeServer({
      'GET /issues/FLT-449': { status: 200, body: fleetIssue() },
      'GET /projects/FLT': { status: 200, body: FLEET },
      'GET /issues/FLT-449/activity': { status: 200, body: { items: [], nextCursor: null } },
      'GET /issues/FLT-449/links': { status: 200, body: { items: [] } },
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
