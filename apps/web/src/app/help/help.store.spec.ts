import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { HelpStore } from './help.store';

@Component({ template: '' })
class Blank {}

const INDEX = {
  pages: [
    {
      path: 'plan/plan-and-ship-a-release',
      category: 'plan',
      title: 'Plan and ship a release',
      summary: 'Ship it.',
      for: 'Everyone.',
      also: [],
      headings: [],
    },
  ],
  images: {},
};

async function setUp(url: string, wide = true) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: wide,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () => new Response(JSON.stringify(INDEX), { status: 200 }),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/releases', component: Blank, data: { help: INDEX.pages[0]?.path } },
        { path: '**', component: Blank },
      ]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(HelpStore);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await store.load();
  return { store, router };
}

const press = (store: HelpStore, init: KeyboardEventInit, target: Element = document.body) => {
  const event = new KeyboardEvent('keydown', {
    key: '?',
    bubbles: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(event, 'target', { value: target });
  store.key(event);
  return event.defaultPrevented;
};

describe('HelpStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('knows the help of the screen from its route, and the header’s title for it', async () => {
    const { store, router } = await setUp('/projects/DSP/releases');
    expect([store.routeHelp(), store.header.title(), store.header.expanded()]).toEqual([
      'plan/plan-and-ship-a-release',
      'Plan and ship a release',
      false,
    ]);
    await router.navigateByUrl('/projects/DSP/board');
    expect([store.routeHelp(), store.header.title()]).toEqual([null, null]);
  });

  it('? opens the screen’s help beside the page, and again closes it and gives focus back', async () => {
    const { store } = await setUp('/projects/DSP/releases');
    const opener = document.body.appendChild(document.createElement('button'));
    opener.className = 'help';
    const header = document.body.appendChild(document.createElement('app-page-header'));
    header.appendChild(opener);
    expect(press(store, {})).toBe(true);
    expect(store.pane()).toBe('plan/plan-and-ship-a-release');
    press(store, {});
    expect([store.pane(), document.activeElement === opener]).toEqual([null, true]);
    header.remove();
  });

  it('opens the help page instead under 900 px, and the help home where a screen has none or on help', async () => {
    const narrow = await setUp('/projects/DSP/releases', false);
    press(narrow.store, {});
    await TestBed.inject(Router).navigated;
    await vi.waitFor(() => expect(narrow.router.url).toBe('/help/plan/plan-and-ship-a-release'));
    press(narrow.store, {});
    await vi.waitFor(() => expect(narrow.router.url).toBe('/help'));
    TestBed.resetTestingModule();
    const none = await setUp('/projects/DSP/board');
    press(none.store, {});
    await vi.waitFor(() => expect(none.router.url).toBe('/help'));
  });

  it('leaves ? to fields, menus and dialogs, and to a modifier or a held key', async () => {
    const { store } = await setUp('/projects/DSP/releases');
    const field = document.body.appendChild(document.createElement('input'));
    expect(press(store, {}, field)).toBe(false);
    expect(press(store, { metaKey: true })).toBe(false);
    expect(press(store, { repeat: true })).toBe(false);
    expect(press(store, { key: '/' })).toBe(false);
    expect(store.pane()).toBeNull();
    field.remove();
  });
});
