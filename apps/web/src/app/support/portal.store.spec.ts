import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { PortalClient } from './portal.client';
import { PortalStore } from './portal.store';
import { readPreview } from './preview';
import { LENA_ME, NORTHWIND_ID, PREVIEW_ME, PRODUCTS, ROWS } from './testing';

const PAGE = { items: ROWS, nextCursor: null };
function setup(routes: Record<string, Reply>, url = '/support') {
  const server = fakeServer({
    'GET /portal/projects': { status: 200, body: PRODUCTS },
    'GET /portal/requests': { status: 200, body: PAGE },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  history.replaceState(null, '', url);
  TestBed.configureTestingModule({ providers: [provideRouter([]), PortalStore] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return { store: TestBed.inject(PortalStore), calls: server.calls, navigate };
}

describe('PortalStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });
  it('loads who is signed in, the products and the requests; nothing may be written before', async () => {
    const { store } = setup({ 'GET /portal/me': { status: 200, body: LENA_ME } });
    expect([store.state(), store.mayWrite()]).toEqual(['loading', false]);
    await store.load();
    expect([
      store.state(),
      store.me(),
      store.projects(),
      store.requests(),
      store.mayWrite(),
    ]).toEqual(['ready', LENA_ME, PRODUCTS, ROWS, true]);
  });
  it('sends a team member who opens /support without a preview to the portal’s sign-in', async () => {
    const refused = {
      status: 403,
      body: {
        statusCode: 403,
        code: 'portal_only_customers',
        message: 'The support portal is for customers.',
      },
    };
    const { store, navigate } = setup({
      'GET /portal/me': refused,
      'GET /portal/projects': refused,
      'GET /portal/requests': refused,
    });
    await store.load();
    expect(navigate).toHaveBeenCalledWith('/support/sign-in');
  });
  it('is a preview only when the portal says so: a customer who opens a preview address stays a customer', async () => {
    const { store } = setup(
      { 'GET /portal/me': { status: 200, body: LENA_ME } },
      `/support?preview=${NORTHWIND_ID}`,
    );
    await store.load();
    expect([store.preview(), store.mayWrite(), readPreview('/support')]).toEqual([
      null,
      true,
      null,
    ]);
  });
  it('keeps a team member’s preview for the tab, and writes nothing', async () => {
    const { store, calls } = setup(
      { 'GET /portal/me': { status: 200, body: PREVIEW_ME } },
      `/support?preview=${NORTHWIND_ID}`,
    );
    await store.load();
    expect([store.preview(), store.mayWrite()]).toEqual([{ cut: false }, false]);
    expect(TestBed.inject(PortalClient).preview()).toEqual({ company: NORTHWIND_ID, person: null });
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET', 'GET']);
    store.leavePreview();
    expect(readPreview('/support')).toBeNull();
  });
  it('reads the next page of requests while there is one', async () => {
    const { store } = setup({
      'GET /portal/me': { status: 200, body: LENA_ME },
      'GET /portal/requests': { status: 200, body: { items: ROWS.slice(0, 2), nextCursor: 'c2' } },
      'GET /portal/requests?cursor=c2': {
        status: 200,
        body: { items: ROWS.slice(2), nextCursor: null },
      },
    });
    await store.load();
    expect(store.hasMore()).toBe(true);
    await store.more();
    expect([store.requests(), store.hasMore()]).toEqual([ROWS, false]);
  });
});
