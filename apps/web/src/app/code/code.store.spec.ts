import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { CodeStore } from './code.store';
import { CODE_PROJECT, DSP_221_CODE } from './testing';

const ANNA_ID = '019aa0c0-0000-7000-8000-000000000001';
const JAN_ID = '019aa0c0-0000-7000-8000-000000000003';

const ok = (body: unknown): Reply => ({ status: 200, body });

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const person = signal<{ id: string } | null>({ id: ANNA_ID });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve(), person } },
    ],
  });
  return { store: TestBed.inject(CodeStore), calls: server.calls, person };
}

describe('CodeStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a project’s code settings once, unless asked again, and an issue’s code each time', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/code': ok(CODE_PROJECT),
      'GET /issues/DSP-221/code': ok(DSP_221_CODE),
    });
    expect(store.project('DSP')).toBeUndefined();
    await store.loadProject('DSP');
    await store.loadProject('DSP');
    await store.loadIssue('DSP-221');
    await store.loadIssue('DSP-221');
    expect([store.project('DSP')?.branchPrefix, store.issue('DSP-221')?.counts]).toEqual([
      'feature/',
      { pullRequests: 2, commits: 7 },
    ]);
    await store.loadProject('DSP', true);
    expect(calls.map((call) => call.path)).toEqual([
      '/projects/DSP/code',
      '/issues/DSP-221/code',
      '/issues/DSP-221/code',
      '/projects/DSP/code',
    ]);
  });

  it('answers null for what cannot be read (an Ideas project, a deleted issue: 404), and keeps what it had when a read again fails', async () => {
    const { store } = setup({
      'GET /issues/DSP-221/code': [ok(DSP_221_CODE), 'offline'],
    });
    await store.loadProject('IDEA');
    await store.loadIssue('DSP-9');
    expect([store.project('IDEA'), store.issue('DSP-9')]).toEqual([null, null]);
    await store.loadIssue('DSP-221');
    await store.loadIssue('DSP-221');
    expect(store.issue('DSP-221')?.connected).toBe(true);
  });

  it('a read refused after an answer (403, 404) puts null in its place: what the person can no longer read is not kept', async () => {
    const gone: Reply = { status: 404, body: { statusCode: 404, code: 'not_found', message: 'x' } };
    const { store } = setup({
      'GET /projects/DSP/code': [ok(CODE_PROJECT), { ...gone, status: 403 }],
      'GET /issues/DSP-221/code': [ok(DSP_221_CODE), gone],
    });
    await store.loadProject('DSP');
    await store.loadIssue('DSP-221');
    await store.loadProject('DSP', true);
    await store.loadIssue('DSP-221');
    expect([store.project('DSP'), store.issue('DSP-221')]).toEqual([null, null]);
  });

  it('answers only the person it read for: after a sign-out and another sign-in nothing of the first is shown, and the next person reads afresh', async () => {
    const { store, calls, person } = setup({
      'GET /projects/DSP/code': ok(CODE_PROJECT),
      'GET /issues/DSP-221/code': [ok(DSP_221_CODE), { status: 500, body: '' }],
      'GET /issues/DSP-222/code': ok(DSP_221_CODE),
    });
    await store.loadProject('DSP');
    await store.loadIssue('DSP-221');
    person.set(null);
    expect([store.project('DSP'), store.issue('DSP-221')]).toEqual([undefined, undefined]);
    person.set({ id: JAN_ID });
    expect([store.project('DSP'), store.issue('DSP-221')]).toEqual([undefined, undefined]);
    await store.loadProject('DSP');
    expect(store.project('DSP')?.branchPrefix).toBe('feature/');
    // Jan's own read fails: he gets nothing, never Anna's answer.
    await store.loadIssue('DSP-221');
    expect(store.issue('DSP-221')).toBeNull();
    expect(calls.filter((call) => call.path === '/projects/DSP/code')).toHaveLength(2);
    // An answer read for Jan never shows for Anna, who signs in while it is on its way.
    const read = store.loadIssue('DSP-222');
    person.set({ id: ANNA_ID });
    await read;
    expect(store.issue('DSP-222')).toBeUndefined();
  });

  it('saves the prefix with the version shown and keeps the answer; reads again on a conflict', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/code': ok(CODE_PROJECT),
      'PATCH /projects/DSP/code': [
        ok({ ...CODE_PROJECT, version: 8, branchPrefix: 'hotfix/' }),
        { status: 409, body: { statusCode: 409, code: 'version_conflict', message: 'Stale' } },
      ],
    });
    await store.loadProject('DSP');
    expect(await store.savePrefix('DSP', 'hotfix/')).toEqual({ ok: true });
    expect(store.project('DSP')?.branchPrefix).toBe('hotfix/');
    expect(await store.savePrefix('DSP', 'team/')).toEqual({ ok: false, reason: 'conflict' });
    expect(calls.map((call) => [call.method, call.path, call.body])).toEqual([
      ['GET', '/projects/DSP/code', undefined],
      ['PATCH', '/projects/DSP/code', { version: 7, branchPrefix: 'hotfix/' }],
      ['PATCH', '/projects/DSP/code', { version: 8, branchPrefix: 'team/' }],
      ['GET', '/projects/DSP/code', undefined],
    ]);
  });
});
