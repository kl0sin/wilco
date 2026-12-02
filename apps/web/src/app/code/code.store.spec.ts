import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { CodeStore } from './code.store';
import {
  CODE_PROJECT,
  CODE_PROJECT_ENVIRONMENTS,
  DRAFT_24,
  DSP_221_CODE,
  DSP_221_WHERE,
  ENVIRONMENTS,
  RELEASES,
  RELEASE_24,
  RELEASE_24_WRITTEN,
} from './testing';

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

  it('reads where an issue is each time the page asks, and once for a list’s hover card; a release and its draft', async () => {
    const { store, calls } = setup({
      'GET /issues/DSP-221/environments': ok(DSP_221_WHERE),
      'GET /projects/DSP/releases': ok(RELEASES),
      'GET /projects/DSP/releases/2.4': ok(RELEASE_24),
      'GET /projects/DSP/releases/2.4/draft': ok(DRAFT_24),
      'GET /projects/DSP/releases/9.9': {
        status: 404,
        body: { statusCode: 404, code: 'not_found', message: 'x' },
      },
    });
    await store.loadEnvironments('DSP-221', true);
    await store.loadEnvironments('DSP-221', true);
    await store.loadEnvironments('DSP-221');
    expect(store.environments('DSP-221')?.release).toEqual({ name: '2.4', state: 'open' });
    expect(await store.loadReleases('DSP')).toBe(200);
    expect(await store.loadRelease('DSP', '2.4')).toBe(200);
    expect(await store.loadRelease('DSP', '9.9')).toBe(404);
    expect([store.releases('DSP')?.cutFrom?.name, store.release('DSP', '2.4')?.toBranch]).toEqual([
      'staging',
      'release/staging',
    ]);
    expect(store.release('DSP', '9.9')).toBeNull();
    expect(await store.draft('DSP', '2.4')).toBe(DRAFT_24.description);
    expect(calls.map((call) => call.path)).toEqual([
      '/issues/DSP-221/environments',
      '/issues/DSP-221/environments',
      '/projects/DSP/releases',
      '/projects/DSP/releases/2.4',
      '/projects/DSP/releases/9.9',
      '/projects/DSP/releases/2.4/draft',
    ]);
  });

  it('cuts, keeps the new release and reads the list again, forgets where the project’s issues are (a release may hold them now); saves a description with the version shown', async () => {
    const { store, calls } = setup({
      'GET /issues/DSP-221/environments': ok(DSP_221_WHERE),
      'GET /issues/FLT-449/environments': ok(DSP_221_WHERE),
      'GET /projects/DSP/releases': ok(RELEASES),
      'POST /projects/DSP/releases': [
        { status: 201, body: RELEASE_24 },
        { status: 409, body: { statusCode: 409, code: 'nothing_to_cut', message: 'x' } },
      ],
      'PATCH /projects/DSP/releases/2.4': ok(RELEASE_24_WRITTEN),
    });
    await store.loadEnvironments('DSP-221');
    await store.loadEnvironments('FLT-449');
    const cut = await store.cut('DSP');
    expect(cut.ok && cut.release.name).toBe('2.4');
    expect(store.release('DSP', '2.4')?.version).toBe(3);
    // The issue's page then waits for its fresh read, so its Release row never comes in late.
    expect(store.environments('DSP-221')).toBeUndefined();
    expect(store.environments('FLT-449')).toEqual(DSP_221_WHERE);
    expect(await store.cut('DSP')).toEqual({
      ok: false,
      reason: 'refused',
      code: 'nothing_to_cut',
    });
    expect(await store.saveDescription('DSP', '2.4', 'Depot tablets print.')).toEqual({ ok: true });
    expect(store.release('DSP', '2.4')?.description).toBe(RELEASE_24_WRITTEN.description);
    expect(
      calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.body]),
    ).toEqual([
      ['POST', {}],
      ['POST', {}],
      ['PATCH', { version: 3, description: 'Depot tablets print.' }],
    ]);
  });

  it('sends the environments’ commands with the version shown, the removal’s in its body, and keeps each answer', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/code': ok(CODE_PROJECT),
      'POST /projects/DSP/environments': ok({ ...CODE_PROJECT_ENVIRONMENTS, version: 8 }),
      [`PATCH /projects/DSP/environments/${ENVIRONMENTS[1]!.id}`]: {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'x',
          fields: { name: 'taken' },
        },
      },
      'PUT /projects/DSP/environments/order': ok({ ...CODE_PROJECT_ENVIRONMENTS, version: 9 }),
      [`DELETE /projects/DSP/environments/${ENVIRONMENTS[2]!.id}`]: {
        status: 409,
        body: { statusCode: 409, code: 'environment_in_use', message: 'x' },
      },
    });
    await store.loadProject('DSP');
    const staging = {
      name: 'staging',
      repositoryId: ENVIRONMENTS[1]!.repositoryId,
      branch: 'release/*',
      url: null,
    };
    expect(await store.addEnvironment('DSP', staging)).toEqual({ ok: true });
    expect(store.project('DSP')?.environments).toHaveLength(3);
    expect(await store.changeEnvironment('DSP', ENVIRONMENTS[1]!.id, { name: 'dev' })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { name: 'taken' },
    });
    const ids = ENVIRONMENTS.map((env) => env.id).reverse();
    expect(await store.reorderEnvironments('DSP', ids)).toEqual({ ok: true });
    expect(await store.removeEnvironment('DSP', ENVIRONMENTS[2]!.id)).toEqual({
      ok: false,
      reason: 'refused',
      code: 'environment_in_use',
    });
    expect(
      calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.body]),
    ).toEqual([
      ['POST', { version: 7, ...staging }],
      ['PATCH', { version: 8, name: 'dev' }],
      ['PUT', { version: 8, ids }],
      ['DELETE', { version: 9 }],
    ]);
  });
});
