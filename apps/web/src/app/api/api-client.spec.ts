import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  issueSchema,
  projectListSchema,
  projectMemberSchema,
  projectSchema,
} from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ApiClient } from './api-client';
import { fakeServer, type Reply } from './testing';

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const refresh = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessionStore, useValue: { refresh } }],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return { api: TestBed.inject(ApiClient), fetch, calls: server.calls, refresh, navigate };
}
const fleet = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: null,
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
};

describe('ApiClient', () => {
  afterEach(() => vi.restoreAllMocks());
  it('sends JSON under /api/v1 and parses the answer with the contract', async () => {
    const { api, fetch, calls } = setup({ 'POST /projects': { status: 201, body: fleet } });
    expect(
      await api.post(
        '/projects',
        { key: 'FLT', name: 'Fleet', template: 'software' },
        projectSchema,
      ),
    ).toEqual({ ok: true, status: 201, data: fleet });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect([url, init?.method, new Headers(init?.headers).get('content-type')]).toEqual([
      '/api/v1/projects',
      'POST',
      'application/json',
    ]);
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/projects',
        body: { key: 'FLT', name: 'Fleet', template: 'software' },
      },
    ]);
  });
  it('gives the error body of a refusal, and a word of its own when there is none', async () => {
    const conflict = {
      statusCode: 409,
      code: 'version_conflict',
      message: 'This issue has changed since you loaded it.',
      version: 4,
    };
    const { api } = setup({
      'PATCH /issues/FLT-449': { status: 409, body: conflict },
      'GET /issues/FLT-1': { status: 502, body: '<html>Bad gateway</html>' },
      'GET /issues/FLT-2': { status: 200, body: { nonsense: true } },
      'GET /issues/FLT-3': 'offline',
    });
    expect(await api.patch('/issues/FLT-449', { version: 3, title: 'x' }, issueSchema)).toEqual({
      ok: false,
      status: 409,
      error: conflict,
    });
    expect(await api.get('/issues/FLT-1', issueSchema)).toEqual({
      ok: false,
      status: 502,
      error: { statusCode: 502, code: 'unknown', message: 'Something went wrong.' },
    });
    expect(await api.get('/issues/FLT-2', issueSchema)).toEqual({
      ok: false,
      status: 200,
      error: { statusCode: 200, code: 'bad_response', message: 'Something went wrong.' },
    });
    expect(await api.get('/issues/FLT-3', issueSchema)).toEqual({
      ok: false,
      status: 0,
      error: { statusCode: 0, code: 'offline', message: 'The server could not be reached.' },
    });
  });
  it("keeps what a refusal's code carries beyond the common keys, for the caller that knows the code", async () => {
    const loop = {
      statusCode: 422,
      code: 'link_loop',
      message: 'This link would make a loop of blockers.',
      path: ['DSP-214', 'DSP-209', 'DSP-212'],
    };
    const { api } = setup({ 'POST /issues/DSP-212/links': { status: 422, body: loop } });
    expect(
      await api.post('/issues/DSP-212/links', { as: 'blocks', other: 'DSP-214' }, issueSchema),
    ).toEqual({ ok: false, status: 422, error: loop });
  });
  it('sends a person whose session ended to the sign-in page, with the way back', async () => {
    const { api, refresh, navigate } = setup({
      'GET /projects': {
        status: 401,
        body: { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' },
      },
    });
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/issues/FLT-2?tab=a&b=c');
    expect((await api.get('/projects', projectListSchema)).ok).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/sign-in?returnUrl=%2Fissues%2FFLT-2%3Ftab%3Da%26b%3Dc');
  });
  it('stays on the sign-in page when a second request ends there too', async () => {
    const { api, refresh, navigate } = setup({
      'GET /projects': {
        status: 401,
        body: { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' },
      },
    });
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/sign-in?returnUrl=%2F');
    await api.get('/projects', projectListSchema);
    expect([refresh.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 0]);
  });
  it('asks for the rules again after a refusal, and stays on the page', async () => {
    const { api, refresh, navigate } = setup({
      'POST /projects': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
      'PATCH /issues/FLT-1': {
        status: 403,
        body: { statusCode: 403, code: 'origin_not_allowed', message: 'Origin not allowed' },
      },
    });
    expect(
      (
        await api.post(
          '/projects',
          { key: 'FLT', name: 'Fleet', template: 'software' },
          projectSchema,
        )
      ).ok,
    ).toBe(false);
    expect([refresh.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 0]);
    expect((await api.patch('/issues/FLT-1', { version: 1, title: 'x' }, issueSchema)).ok).toBe(
      false,
    );
    expect([refresh.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 0]);
  });
  it('sends PUT with a JSON body', async () => {
    const member = {
      person: { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null },
      role: 'Viewer',
      disabledAt: null,
    };
    const { api, fetch, calls } = setup({
      'PUT /projects/SEC/members/019aa0c0-0000-7000-8000-000000000002': {
        status: 200,
        body: member,
      },
    });
    expect(
      await api.put(
        '/projects/SEC/members/019aa0c0-0000-7000-8000-000000000002',
        { role: 'Viewer' },
        projectMemberSchema,
      ),
    ).toEqual({ ok: true, status: 200, data: member });
    const [, init] = fetch.mock.calls[0] ?? [];
    expect([init?.method, new Headers(init?.headers).get('content-type')]).toEqual([
      'PUT',
      'application/json',
    ]);
    expect(calls[0]?.body).toEqual({ role: 'Viewer' });
  });
  it('answers a DELETE’s 204 as ok with null data', async () => {
    const { api, fetch } = setup({ 'DELETE /projects/SEC/members/x': { status: 204 } });
    expect(await api.delete('/projects/SEC/members/x')).toEqual({
      ok: true,
      status: 204,
      data: null,
    });
    const [, init] = fetch.mock.calls[0] ?? [];
    expect([init?.method, init?.body]).toEqual(['DELETE', undefined]);
  });
  it('refreshes the session on a 403 forbidden from PUT and DELETE as from the others', async () => {
    const forbidden = {
      status: 403,
      body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
    };
    const { api, refresh } = setup({
      'PUT /projects/SEC/members/x': forbidden,
      'DELETE /projects/SEC/members/x': forbidden,
    });
    expect(
      (await api.put('/projects/SEC/members/x', { role: 'Admin' }, projectMemberSchema)).ok,
    ).toBe(false);
    expect((await api.delete('/projects/SEC/members/x')).ok).toBe(false);
    expect(refresh.mock.calls.length).toBe(2);
  });
});
