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
  DSP_247_WHERE,
  ENVIRONMENTS,
  midEpicBranch,
  RELEASES,
  RELEASE_24,
  RELEASE_24_WRITTEN,
  RELEASE_25,
  RELEASE_27,
  SUGGESTION_247,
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

  it('runs a project’s code commands one after another, each with the version the one before answered, also after one failed', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/code': ok(CODE_PROJECT),
      'PATCH /projects/DSP/code': [
        ok({ ...CODE_PROJECT, version: 8, branchPrefix: 'fix/' }),
        'offline',
      ],
      'PUT /projects/DSP/code/repositories': [
        ok({ ...CODE_PROJECT, version: 9, branchPrefix: 'fix/' }),
        ok({ ...CODE_PROJECT, version: 10, branchPrefix: 'fix/' }),
      ],
    });
    await store.loadProject('DSP');
    // A prefix typed, then Save: the blur's PATCH and the PUT leave in the same moment.
    expect(
      await Promise.all([store.savePrefix('DSP', 'fix/'), store.saveRepositories('DSP', [])]),
    ).toEqual([{ ok: true }, { ok: true }]);
    expect(
      await Promise.all([store.savePrefix('DSP', 'team/'), store.saveRepositories('DSP', [])]),
    ).toEqual([{ ok: false, reason: 'failed' }, { ok: true }]);
    expect(
      calls
        .filter((call) => call.method !== 'GET')
        .map((call) => [call.method, (call.body as { version: number }).version]),
    ).toEqual([
      ['PATCH', 7],
      ['PUT', 8],
      ['PATCH', 9],
      ['PUT', 9],
    ]);
    expect(store.project('DSP')?.version).toBe(10);
  });

  it('a command behind a refused one keeps the version shown when it was asked: the set read again is not saved over', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/code': [ok(CODE_PROJECT), ok({ ...CODE_PROJECT, version: 8 })],
      'PATCH /projects/DSP/code': {
        status: 409,
        body: { statusCode: 409, code: 'version_conflict', message: 'Stale' },
      },
      'PUT /projects/DSP/code/repositories': {
        status: 409,
        body: { statusCode: 409, code: 'version_conflict', message: 'Stale' },
      },
    });
    await store.loadProject('DSP');
    await Promise.all([store.savePrefix('DSP', 'fix/'), store.saveRepositories('DSP', [])]);
    expect(
      calls
        .filter((call) => call.method === 'PUT')
        .map((call) => (call.body as { version: number }).version),
    ).toEqual([7]);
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
    expect(store.environments('DSP-221')?.release).toEqual({
      name: '2.4',
      state: 'open',
      next: false,
      target: null,
      byFact: false,
    });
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

  it('ships by the real name, plans, renames, sets issues, answers and undoes; each write reads the project’s Releases, its releases and its issues’ Details again before it is done', async () => {
    const MOVE = '019aa0c0-0000-7000-8000-0000000000aa';
    const { store, calls } = setup({
      'GET /issues/DSP-247/environments': ok(DSP_247_WHERE),
      'GET /issues/FLT-449/environments': ok(DSP_247_WHERE),
      'GET /projects/DSP/releases': ok(RELEASES),
      'GET /projects/DSP/releases/2.5': ok(RELEASE_25),
      'GET /projects/DSP/releases/2.8': ok({ ...RELEASE_27, name: '2.8' }),
      'POST /projects/DSP/releases/2.5/ship': [
        ok({ ...RELEASE_25, state: 'shipped' }),
        { status: 409, body: { statusCode: 409, code: 'nothing_to_cut', message: 'x' } },
      ],
      'POST /projects/DSP/releases': { status: 201, body: RELEASE_27 },
      'PATCH /projects/DSP/releases/2.5': ok({ ...RELEASE_25, name: '2.8' }),
      'PUT /projects/DSP/release-issues': ok({ moved: ['DSP-247'], stayed: [], move: MOVE }),
      [`POST /projects/DSP/release-suggestions/${SUGGESTION_247.id}`]: ok({
        suggestion: { ...SUGGESTION_247, answer: 'keep' },
        move: MOVE,
      }),
      [`DELETE /projects/DSP/release-suggestions/${SUGGESTION_247.id}/answer`]: ok({
        suggestion: SUGGESTION_247,
        move: MOVE,
      }),
      'POST /projects/DSP/undo': ok({}),
    });
    await store.loadEnvironments('DSP-247');
    await store.loadEnvironments('FLT-449');
    await store.loadReleases('DSP');
    await store.loadRelease('DSP', '2.5');
    calls.length = 0;
    const shipped = await store.ship('DSP', '2.5', 'move');
    expect(shipped.ok && shipped.value.state).toBe('shipped');
    // Read again before the write is done: Releases, the release, the project's issue (not another project's).
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /projects/DSP/releases/2.5/ship',
      'GET /projects/DSP/releases',
      'GET /projects/DSP/releases/2.5',
      'GET /issues/DSP-247/environments',
    ]);
    expect(await store.ship('DSP', '2.5', 'out')).toEqual({
      ok: false,
      reason: 'refused',
      code: 'nothing_to_cut',
    });
    expect((await store.plan('DSP', { name: '2.7', target: null })).ok).toBe(true);
    const renamed = await store.change('DSP', '2.5', { name: '2.8' });
    expect(renamed.ok && renamed.value.name).toBe('2.8');
    expect(store.release('DSP', '2.5')).toBeUndefined();
    const set = await store.setIssues('DSP', { release: '2.6', keys: ['DSP-247'] });
    expect(set.ok && set.value.move).toBe(MOVE);
    expect((await store.answer('DSP', SUGGESTION_247.id, 'keep')).ok).toBe(true);
    expect((await store.unanswer('DSP', SUGGESTION_247.id)).ok).toBe(true);
    expect((await store.undo('DSP', 'DSP-247', MOVE)).ok).toBe(true);
    expect(
      calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.body]),
    ).toEqual([
      ['POST', { unfinished: 'move' }],
      ['POST', { unfinished: 'out' }],
      ['POST', { name: '2.7', target: null }],
      ['PATCH', { version: 2, name: '2.8' }],
      ['PUT', { release: '2.6', keys: ['DSP-247'] }],
      ['POST', { answer: 'keep' }],
      ['DELETE', undefined],
      ['POST', { key: 'DSP-247', move: MOVE }],
    ]);
  });

  it('saves a description with the version shown', async () => {
    const { store, calls } = setup({
      'GET /projects/DSP/releases/2.4': ok(RELEASE_24),
      'PATCH /projects/DSP/releases/2.4': ok(RELEASE_24_WRITTEN),
    });
    await store.loadRelease('DSP', '2.4');
    expect(await store.saveDescription('DSP', '2.4', 'Depot tablets print.')).toEqual({ ok: true });
    expect(store.release('DSP', '2.4')?.description).toBe(RELEASE_24_WRITTEN.description);
    expect(calls.filter((call) => call.method !== 'GET').map((call) => call.body)).toEqual([
      { version: 3, description: 'Depot tablets print.' },
    ]);
  });

  it('sends the environments’ commands with the version shown, the removal’s in its query, and keeps each answer', async () => {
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
      [`DELETE /projects/DSP/environments/${ENVIRONMENTS[2]!.id}?version=9`]: {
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
      // The API reads a removal's version from the query, never from a body (a DELETE body was refused with 400 against the real API).
      ['DELETE', undefined],
    ]);
  });

  it('reads an epic’s branch and its choices; a set keeps the answer, a refused one says why with its fields', async () => {
    const mid = midEpicBranch();
    const set = { ...mid, repositories: [{ ...mid.repositories[0]!, found: 'hand' as const }] };
    const choices = {
      repositories: [
        { repository: 'dispatch-team/dispatch-web', set: null, offered: ['release/offline-sync'] },
      ],
    };
    const { store, calls } = setup({
      'GET /issues/DSP-180/epic-branch': ok(mid),
      'GET /issues/DSP-180/epic-branch/choices': ok(choices),
      'GET /issues/DSP-180/code': ok(DSP_221_CODE),
      'PUT /issues/DSP-180/epic-branch': [
        ok(set),
        {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'x',
            fields: { branch: 'default_branch' },
          },
        },
        { status: 409, body: { statusCode: 409, code: 'project_archived', message: 'x' } },
      ],
    });
    expect(await store.loadEpicBranch('DSP-180')).toBe(200);
    expect(store.epicBranch('DSP-180')?.repositories[0]?.found).toBe('key');
    expect(await store.epicBranchChoices('DSP-180')).toEqual(choices);
    const body = { repository: 'dispatch-team/dispatch-web', branch: 'release/offline-sync' };
    expect((await store.setEpicBranch('DSP-180', body)).ok).toBe(true);
    expect(store.epicBranch('DSP-180')?.repositories[0]?.found).toBe('hand');
    expect(await store.setEpicBranch('DSP-180', { ...body, branch: 'main' })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { branch: 'default_branch' },
    });
    expect(await store.setEpicBranch('DSP-180', { ...body, branch: null })).toEqual({
      ok: false,
      reason: 'refused',
      code: 'project_archived',
    });
    expect(store.epicBranch('DSP-180')?.repositories[0]?.found).toBe('hand');
    // Only the set that worked reads the epic's code again, for its Code card's row.
    expect(calls.filter((call) => call.path === '/issues/DSP-180/code')).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      body,
      { ...body, branch: 'main' },
      { ...body, branch: null },
    ]);
    expect(await store.loadEpicBranch('DSP-9')).toBe(404);
    expect(store.epicBranch('DSP-9')).toBeNull();
  });
});
