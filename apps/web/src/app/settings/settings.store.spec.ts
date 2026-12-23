import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { SettingsStore } from './settings.store';
import { FLEET_CHANGES, FLEET_SETTINGS, answered, refused, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(SettingsStore), calls: server.calls };
}

describe('SettingsStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the settings', async () => {
    const { store, calls } = setup({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    expect(store.state()).toBe('loading');
    await store.load('FLT');
    expect([store.state(), store.project()?.name, store.settings()?.fields.length]).toEqual([
      'ready',
      'Fleet',
      4,
    ]);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /projects/FLT/settings',
    ]);
  });

  it('answers failed when the settings cannot be read', async () => {
    const { store } = setup({ 'GET /projects/FLT/settings': 'offline' });
    await store.load('FLT');
    expect(store.state()).toBe('failed');
  });

  it('answers missing without a request for a key that cannot exist', async () => {
    const { store, calls } = setup({});
    await store.load('flt-1');
    expect([store.state(), calls.length]).toEqual(['missing', 0]);
  });

  it('answers missing for a 404', async () => {
    const { store } = setup({
      'GET /projects/FLT/settings': refused(404, 'project_not_found'),
    });
    await store.load('FLT');
    expect([store.state(), store.settings()]).toEqual(['missing', null]);
  });

  it('sends the version shown and replaces the settings with the answer', async () => {
    const after = answered(FLEET_SETTINGS, { name: 'Fleet north' });
    const { store, calls } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'PATCH /projects/FLT': ok(after),
    });
    await store.load('FLT');
    const outcome = await store.send('general', 'patch', '', { name: 'Fleet north' });
    expect(outcome).toEqual({ ok: true });
    expect(calls.at(-1)?.body).toEqual({ name: 'Fleet north', version: 7 });
    expect([store.project()?.name, store.project()?.configVersion]).toEqual(['Fleet north', 8]);
  });

  it('reads the settings again after a version conflict and answers conflict', async () => {
    const newer = answered(FLEET_SETTINGS, { description: 'Changed meanwhile' });
    const { store, calls } = setup({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(newer)],
      'PATCH /projects/FLT': refused(409, 'version_conflict', { version: 8 }),
    });
    await store.load('FLT');
    const outcome = await store.send('general', 'patch', '', { name: 'Fleet north' });
    expect(outcome).toEqual({ ok: false, reason: 'conflict' });
    expect(store.project()?.description).toBe('Changed meanwhile');
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2);
  });

  it('answers refused with the code and the server’s sentence for a rule and reads again', async () => {
    const { store, calls } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'POST /projects/FLT/types/x/retire': refused(409, 'last_standard_type'),
    });
    await store.load('FLT');
    const outcome = await store.send('type:x', 'post', '/types/x/retire', {});
    expect(outcome).toEqual({
      ok: false,
      reason: 'refused',
      code: 'last_standard_type',
      message: 'Refused.',
    });
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2);
  });

  it('answers invalid with the fields for a 422 without reading again', async () => {
    const { store, calls } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'PATCH /projects/FLT': refused(422, 'validation_failed', { fields: { name: 'too_small' } }),
    });
    await store.load('FLT');
    const outcome = await store.send('general', 'patch', '', { name: '' });
    expect(outcome).toEqual({ ok: false, reason: 'invalid', fields: { name: 'too_small' } });
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(1);
  });

  it('answers gone for a status, type or field that is gone, and reads again; missing when the project is', async () => {
    const { store } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'PATCH /projects/FLT/types/x': refused(404, 'type_not_found'),
      'POST /projects/FLT/archive': refused(404, 'project_not_found'),
    });
    await store.load('FLT');
    expect(await store.send('type:x', 'patch', '/types/x', { name: 'Story' })).toEqual({
      ok: false,
      reason: 'gone',
    });
    expect(store.state()).toBe('ready');
    expect(await store.send('archive', 'post', '/archive', {})).toEqual({
      ok: false,
      reason: 'gone',
    });
    expect(store.state()).toBe('missing');
  });

  it('answers forbidden for a 403 and reads again', async () => {
    const { store } = setup({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(settingsAs('Member'))],
      'PATCH /projects/FLT': refused(403, 'forbidden'),
    });
    await store.load('FLT');
    expect(await store.send('general', 'patch', '', { name: 'X' })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(store.editable()).toBe(false);
  });

  it('keeps a key busy while its command runs and refuses a second one', async () => {
    const { store, calls } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS)),
    });
    await store.load('FLT');
    const first = store.send('general', 'patch', '', { name: 'A' });
    expect(store.busy().has('general')).toBe(true);
    expect(await store.send('general', 'patch', '', { name: 'B' })).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await first).toEqual({ ok: true });
    expect(store.busy().has('general')).toBe(false);
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });

  it('drops a late load after a command’s answer', async () => {
    const after = answered(FLEET_SETTINGS, { name: 'Fleet north' });
    let release: (value: Response) => void = () => undefined;
    const server = fakeServer({ 'PATCH /projects/FLT': ok(after) });
    const { store } = setup({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    await store.load('FLT');
    // A reload is asked for, and its answer comes only after the command's.
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      (init?.method ?? 'GET') === 'GET'
        ? new Promise<Response>((resolve) => (release = resolve))
        : server.fetch(input, init),
    );
    const reload = store.load('FLT');
    await store.send('general', 'patch', '', { name: 'Fleet north' });
    release(new Response(JSON.stringify(FLEET_SETTINGS), { status: 200 }));
    await reload;
    expect(store.project()?.name).toBe('Fleet north');
  });

  it('is editable only for a project Admin of a project that is not archived', async () => {
    for (const [settings, editable] of [
      [settingsAs('Admin'), true],
      [settingsAs('Member'), false],
      [settingsAs('Viewer'), false],
      [answered(settingsAs('Admin'), { archivedAt: '2026-11-13T09:00:00.000Z' }), false],
    ] as const) {
      const { store } = setup({ 'GET /projects/FLT/settings': ok(settings) });
      await store.load('FLT');
      expect(store.editable(), `${settings.project.role} ${settings.project.archivedAt}`).toBe(
        editable,
      );
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('reads a page of the project’s changes, from a cursor, and answers null when it fails', async () => {
    const { store, calls } = setup({
      'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
      'GET /projects/FLT/changes?cursor=page-2': 'offline',
    });
    await store.load('FLT');
    expect(await store.changes()).toEqual(FLEET_CHANGES);
    expect(await store.changes('page-2')).toBeNull();
    expect(calls.map((call) => call.path).slice(1)).toEqual([
      '/projects/FLT/changes',
      '/projects/FLT/changes?cursor=page-2',
    ]);
  });
});
