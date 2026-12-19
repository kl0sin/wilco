import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Component } from '@angular/core';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { PORTAL_LOAD } from './portal.client';
import { SupportShell } from './support-shell';
import { LENA_ME, NORTHWIND_ID, PREVIEW_ME, PRODUCTS, ROWS } from './testing';

@Component({ template: `<h1 i18n>Requests</h1>` })
class Page {}

async function setup(me = LENA_ME, url = '/support') {
  const server = fakeServer({
    'GET /portal/me': { status: 200, body: me },
    'GET /portal/projects': { status: 200, body: PRODUCTS },
    'GET /portal/requests': { status: 200, body: { items: ROWS, nextCursor: null } },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const signOut = vi.fn(() => Promise.resolve(true));
  const load = vi.fn();
  history.replaceState(null, '', url);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'support', component: SupportShell, children: [{ path: '', component: Page }] },
        { path: 'support/sign-in', component: Page },
        { path: '', component: Page },
      ]),
      { provide: SessionClient, useValue: { signOut } },
      { provide: PORTAL_LOAD, useValue: load },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  return { harness, host: harness.routeNativeElement as HTMLElement, signOut, load };
}

describe('SupportShell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });
  it('names the organisation in its header; the one h1 is the page’s', async () => {
    const { host } = await setup();
    const header = host.querySelector('app-portal-header')!;
    expect(header.textContent?.replace(/\s+/g, ' ').trim()).toContain('Harbor Systems Support');
    expect(host.querySelectorAll('h1').length).toBe(1);
    expect(host.querySelector('h1')?.textContent).toBe('Requests');
    expect(host.querySelector('footer')?.textContent).toContain(
      'Questions about your access go to your contact at Harbor Systems.',
    );
  });
  it('signs out from the person’s menu, then loads the portal’s sign-in afresh, so no session stays in the tab', async () => {
    const { harness, host, signOut, load } = await setup();
    // What she typed and did not send goes with her session (customer review I1).
    sessionStorage.setItem('wilco.draft:someone:portal-new-request', 'x');
    (host.querySelector('app-portal-header button') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((each) =>
      each.textContent?.includes('Sign out'),
    )!;
    item.click();
    await harness.fixture.whenStable();
    expect(signOut).toHaveBeenCalledOnce();
    expect(load.mock.calls).toEqual([['/support/sign-in']]);
    expect(Object.keys(sessionStorage).filter((key) => key.startsWith('wilco.draft:'))).toEqual([]);
  });
  it('in a preview: the bar, Sign out unavailable, and Back to wilco leaves the preview', async () => {
    const { harness, host, signOut } = await setup(PREVIEW_ME, `/support?preview=${NORTHWIND_ID}`);
    const bar = host.querySelector('app-preview-bar')!;
    expect(bar.textContent?.replace(/\s+/g, ' ')).toContain(
      'You are seeing the support of Northwind Logistics as Lena P. sees it. Nothing can be sent from here.',
    );
    (host.querySelector('app-portal-header button') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((each) =>
      each.textContent?.includes('Sign out'),
    )!;
    expect(item.getAttribute('aria-disabled')).toBe('true');
    item.click();
    expect(signOut).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (bar.querySelector('button') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect([TestBed.inject(Router).url, sessionStorage.length]).toEqual(['/', 0]);
  });
});
