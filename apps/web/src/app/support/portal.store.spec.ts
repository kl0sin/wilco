import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { FakeXhr } from '../attachments/testing';
import { PORTAL_XHR, PortalClient } from './portal.client';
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
  FakeXhr.made = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      PortalStore,
      { provide: PORTAL_XHR, useValue: () => new FakeXhr() as unknown as XMLHttpRequest },
    ],
  });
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
    // A draft another person left in the tab is not hers to see (customer review I1); her own stays.
    sessionStorage.setItem('wilco.draft:someone-else:portal-new-request', 'x');
    sessionStorage.setItem(`wilco.draft:${LENA_ME.person!.id}:portal-new-request`, 'y');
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
    expect(Object.keys(sessionStorage).filter((key) => key.startsWith('wilco.draft:'))).toEqual([
      `wilco.draft:${LENA_ME.person!.id}:portal-new-request`,
    ]);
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
  it('sends files one at a time to their message, and keeps each refusal with its reason', async () => {
    const { store } = setup({});
    const tick = () => new Promise((done) => setTimeout(done));
    const file = (name: string) => new File(['x'], name);
    store.upload(14, [file('a.png'), file('b.png'), file('c.png'), file('d.png')], 'm-1');
    await tick();
    expect(FakeXhr.made.length).toBe(1);
    expect(FakeXhr.made[0]!.url).toContain('/api/v1/portal/requests/14/files');
    expect(FakeXhr.made[0]!.query()).toEqual({ name: 'a.png', message: 'm-1' });
    FakeXhr.made[0]!.progress(0.5);
    expect(store.uploads()[0]!.progress).toBe(0.5);
    FakeXhr.made[0]!.answer(201, {
      id: '019aa0c0-0000-7000-8000-0000000f0009',
      name: 'a.png',
      kind: 'image',
      size: 1,
    });
    await tick();
    expect([store.filesSent(), store.uploads().length]).toEqual([1, 3]);
    FakeXhr.made[1]!.answer(413, { statusCode: 413, code: 'too_large', message: 'Too large.' });
    await tick();
    FakeXhr.made[2]!.answer(500, { statusCode: 500, code: 'internal', message: 'Oops.' });
    await tick();
    FakeXhr.made[3]!.answer(409, { statusCode: 409, code: 'request_solved', message: 'Solved.' });
    await tick();
    expect(store.uploads().map(({ file, reason, again }) => [file.name, reason, again])).toEqual([
      ['b.png', 'Too large to send.', false],
      ['c.png', 'Could not be sent.', true],
      ['d.png', 'Not sent: the request is finished.', false],
    ]);
    store.retry(store.uploads()[1]!.key);
    await tick();
    expect(FakeXhr.made[4]!.query()).toEqual({ name: 'c.png', message: 'm-1' });
    FakeXhr.made[4]!.answer(201, {
      id: '019aa0c0-0000-7000-8000-0000000f0009',
      name: 'c.png',
      kind: 'image',
      size: 1,
    });
    await tick();
    store.dropUpload(store.uploads()[0]!.key);
    expect([store.filesSent(), store.uploads().map((each) => each.file.name)]).toEqual([
      2,
      ['d.png'],
    ]);
  });
  it('says a file refused by its bytes is a kind the portal does not take, with no Try again: sending it again would be refused again (role scan review 2026-12-20)', async () => {
    const { store } = setup({});
    const tick = () => new Promise((done) => setTimeout(done));
    store.upload(14, [new File(['plain words'], 'route-map.png')]);
    await tick();
    FakeXhr.made[0]!.answer(415, {
      statusCode: 415,
      code: 'kind_not_allowed',
      message: 'This kind is not allowed.',
    });
    await tick();
    expect(store.uploads().map(({ state, reason, again }) => [state, reason, again])).toEqual([
      ['failed', 'This kind is not allowed.', false],
    ]);
  });
});
