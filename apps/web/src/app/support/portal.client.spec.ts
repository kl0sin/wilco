import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { portalMeSchema } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { FakeXhr } from '../attachments/testing';
import { PORTAL_XHR, PortalClient } from './portal.client';
import { NORTHWIND_ID, LENA_ME } from './testing';

function setup(routes: Record<string, Reply>, url = '/support/requests/14') {
  const server = fakeServer(routes);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  FakeXhr.made = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PORTAL_XHR, useValue: () => new FakeXhr() as unknown as XMLHttpRequest },
    ],
  });
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'url', 'get').mockReturnValue(url);
  const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return { client: TestBed.inject(PortalClient), fetch, navigate };
}
const headerOf = (fetch: ReturnType<typeof vi.spyOn>) =>
  new Headers((fetch.mock.calls.at(-1)?.[1] as RequestInit | undefined)?.headers).get(
    'x-wilco-preview',
  );

describe('PortalClient', () => {
  afterEach(() => vi.restoreAllMocks());
  it('asks the portal API only, and names the preview while one is on', async () => {
    const { client, fetch } = setup({ 'GET /portal/me': { status: 200, body: LENA_ME } });
    expect(await client.get('/me', portalMeSchema)).toEqual({
      ok: true,
      status: 200,
      data: LENA_ME,
    });
    expect(fetch.mock.calls.at(-1)?.[0]).toBe('/api/v1/portal/me');
    expect(headerOf(fetch)).toBeNull();
    client.preview.set({ company: NORTHWIND_ID, person: null });
    await client.get('/me', portalMeSchema);
    expect(headerOf(fetch)).toBe(NORTHWIND_ID);
    expect(client.fileUrl('f1')).toBe(`/api/v1/portal/files/f1?preview=${NORTHWIND_ID}`);
    expect(client.fileUrl('f1', 'download')).toBe(
      `/api/v1/portal/files/f1/download?preview=${NORTHWIND_ID}`,
    );
  });
  it('takes the tab to the portal’s sign-in when the session ended, and back here after', async () => {
    const { client, navigate } = setup({
      'GET /portal/me': {
        status: 401,
        body: { statusCode: 401, code: 'unauthenticated', message: 'Sign in to continue.' },
      },
    });
    expect((await client.get('/me', portalMeSchema)).ok).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/support/sign-in?next=%2Fsupport%2Frequests%2F14');
  });
  it('takes a team member without a preview to the portal’s sign-in', async () => {
    const { client, navigate } = setup({
      'GET /portal/me': {
        status: 403,
        body: {
          statusCode: 403,
          code: 'portal_only_customers',
          message: 'The support portal is for customers.',
        },
      },
    });
    await client.get('/me', portalMeSchema);
    expect(navigate).toHaveBeenCalledWith('/support/sign-in');
  });
  it('sends a file as its body, with its name, the preview header and its progress', async () => {
    const { client } = setup({});
    client.preview.set({ company: NORTHWIND_ID, person: null });
    const parts: number[] = [];
    const sent = client.upload(14, new File(['a'], 'route.csv'), (part) => parts.push(part), 'm1');
    const xhr = FakeXhr.made[0]!;
    expect([xhr.url, xhr.headers['x-wilco-preview']]).toEqual([
      '/api/v1/portal/requests/14/files?name=route.csv&message=m1',
      NORTHWIND_ID,
    ]);
    xhr.progress(0.5);
    const file = {
      id: '019aa0c0-0000-7000-8000-0000000f0001',
      name: 'route.csv',
      kind: 'csv',
      size: 1,
    };
    xhr.answer(201, file);
    expect(await sent).toEqual({ ok: true, status: 201, data: file });
    expect(parts).toEqual([0.5]);
  });
});
