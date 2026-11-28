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
import { IdeasPage } from './ideas-page';
import { IdeasStore } from './ideas.store';
import { ideasBoard } from './testing';

@Component({ template: '<h1 i18n>An idea</h1>' })
class IdeaPage {}

async function start() {
  const server = fakeServer({ 'GET /ideas': { status: 200, body: ideasBoard() } });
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
    const open = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockResolvedValue(true);
    title(el, 'IDEA-7').click();
    expect(open.mock.calls).toEqual([['IDEA-7', 'list']]);
  });

  it('leaves a middle click and a click with a modifier to the browser: the title is a link with the idea’s address', async () => {
    const { el } = await start();
    const open = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockResolvedValue(true);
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
});
