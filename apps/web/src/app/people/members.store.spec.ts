import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { MembersStore } from './members.store';
import {
  ANNA_ROW,
  FLEET_PROJECT,
  JAN_ROW,
  PEOPLE,
  PIOTR_ROW,
  SECRET,
  member,
  refused,
} from './testing';

const MEMBERS = [member(ANNA_ROW, 'Admin'), member(PIOTR_ROW, 'Viewer')];

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      MembersStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(MembersStore), calls: server.calls };
}

const ok = (body: unknown): Reply => ({ status: 200, body });
const loaded = {
  'GET /projects/SEC': ok(SECRET),
  'GET /projects/SEC/members': ok(MEMBERS),
  'GET /users': ok(PEOPLE),
};

describe('MembersStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the project and its members, and the people to add for its Admin', async () => {
    const { store, calls } = setup(loaded);
    expect(store.state()).toBe('loading');
    await store.load('SEC');
    expect([
      store.state(),
      store.project()?.name,
      store.members().map((row) => [row.person.name, row.role]),
      store.people().length,
    ]).toEqual([
      'ready',
      'Secret',
      [
        ['Anna K.', 'Admin'],
        ['Piotr', 'Viewer'],
      ],
      4,
    ]);
    expect(calls.map((call) => call.path).sort()).toEqual(
      ['/projects/SEC', '/projects/SEC/members', '/users'].sort(),
    );
  });

  it('asks nobody for the people when the caller cannot administer the project', async () => {
    const { store, calls } = setup({
      ...loaded,
      'GET /projects/SEC': ok({ ...SECRET, role: 'Viewer' }),
    });
    await store.load('SEC');
    expect([store.state(), calls.some((call) => call.path === '/users')]).toEqual(['ready', false]);
  });

  it('answers missing for a 404 of either', async () => {
    for (const path of ['GET /projects/SEC', 'GET /projects/SEC/members']) {
      const { store } = setup({ ...loaded, [path]: refused(404, 'project_not_found') });
      await store.load('SEC');
      expect(store.state(), path).toBe('missing');
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('answers missing without a request for a key that cannot exist', async () => {
    const { store, calls } = setup(loaded);
    await store.load('..');
    await store.load('sec');
    expect([store.state(), calls]).toEqual(['missing', []]);
  });

  it('says failed when the answer does not come', async () => {
    const { store } = setup({ ...loaded, 'GET /projects/SEC/members': 'offline' });
    await store.load('SEC');
    expect(store.state()).toBe('failed');
  });

  it('replaces or adds the member with the server’s answer', async () => {
    const { store, calls } = setup({
      ...loaded,
      [`PUT /projects/SEC/members/${PIOTR_ROW.id}`]: ok(member(PIOTR_ROW, 'Member')),
      [`PUT /projects/SEC/members/${JAN_ROW.id}`]: ok(member(JAN_ROW, 'Viewer')),
    });
    await store.load('SEC');
    expect(await store.put(PIOTR_ROW.id, 'Member')).toEqual({ ok: true });
    expect(await store.put(JAN_ROW.id, 'Viewer')).toEqual({ ok: true });
    // Added in name order.
    expect(store.members().map((row) => [row.person.name, row.role])).toEqual([
      ['Anna K.', 'Admin'],
      ['Jan S.', 'Viewer'],
      ['Piotr', 'Member'],
    ]);
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ role: 'Member' });
  });

  it('removes the row on 204', async () => {
    const { store } = setup({
      ...loaded,
      [`DELETE /projects/SEC/members/${PIOTR_ROW.id}`]: { status: 204 },
    });
    await store.load('SEC');
    expect(await store.remove(PIOTR_ROW.id)).toEqual({ ok: true });
    expect(store.members().map((row) => row.person.name)).toEqual(['Anna K.']);
  });

  it('maps 403 to forbidden and 422 to unknown', async () => {
    const { store } = setup({
      ...loaded,
      [`PUT /projects/SEC/members/${JAN_ROW.id}`]: [
        refused(403, 'forbidden'),
        {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'Refused.',
            fields: { userId: 'unknown' },
          },
        },
        refused(404, 'project_not_found'),
        'offline',
      ],
    });
    await store.load('SEC');
    const outcomes = [];
    for (let i = 0; i < 4; i++) outcomes.push(await store.put(JAN_ROW.id, 'Viewer'));
    expect(outcomes).toEqual([
      { ok: false, reason: 'forbidden' },
      { ok: false, reason: 'unknown' },
      { ok: false, reason: 'missing' },
      { ok: false, reason: 'failed' },
    ]);
    expect(store.members().length).toBe(2);
  });

  it('keeps one change per person at a time', async () => {
    const { store, calls } = setup({
      ...loaded,
      [`PUT /projects/SEC/members/${PIOTR_ROW.id}`]: ok(member(PIOTR_ROW, 'Member')),
    });
    await store.load('SEC');
    const first = store.put(PIOTR_ROW.id, 'Member');
    expect(store.busy().has(PIOTR_ROW.id)).toBe(true);
    expect(await store.remove(PIOTR_ROW.id)).toEqual({ ok: false, reason: 'failed' });
    await first;
    expect(calls.filter((call) => call.method !== 'GET').length).toBe(1);
  });

  const twoProjects = {
    ...loaded,
    'GET /projects/FLT': ok(FLEET_PROJECT),
    'GET /projects/FLT/members': ok([member(ANNA_ROW, 'Admin')]),
    [`DELETE /projects/SEC/members/${PIOTR_ROW.id}`]: { status: 204 },
    [`DELETE /projects/FLT/members/${PIOTR_ROW.id}`]: { status: 204 },
  };

  it('drops the old project while another key loads, and refuses a change until it is there', async () => {
    const { store, calls } = setup(twoProjects);
    await store.load('SEC');
    const loading = store.load('FLT');
    expect([store.state(), store.project(), store.members()]).toEqual(['loading', null, []]);
    expect(await store.remove(PIOTR_ROW.id)).toEqual({ ok: false, reason: 'failed' });
    await loading;
    expect([store.project()?.key, store.members().map((row) => row.person.name)]).toEqual([
      'FLT',
      ['Anna K.'],
    ]);
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('keeps the rows while the same key loads again', async () => {
    const { store } = setup(loaded);
    await store.load('SEC');
    const loading = store.load('SEC');
    expect([store.state(), store.members().length]).toEqual(['ready', 2]);
    await loading;
  });

  it('does not let a change sent for the old key throw away the new key’s answer', async () => {
    const { store } = setup(twoProjects);
    await store.load('SEC');
    const removed = store.remove(PIOTR_ROW.id);
    const loading = store.load('FLT');
    expect(await removed).toEqual({ ok: true });
    await loading;
    expect([store.project()?.key, store.members().map((row) => row.person.name)]).toEqual([
      'FLT',
      ['Anna K.'],
    ]);
  });

  it('says whether the people to add are still loading, loaded or failed', async () => {
    const { store } = setup({ ...loaded, 'GET /users': [{ status: 500 }, ok(PEOPLE)] });
    expect(store.peopleState()).toBe('loading');
    await store.load('SEC');
    expect([store.peopleState(), store.people()]).toEqual(['failed', []]);
    await store.loadPeople();
    expect([store.peopleState(), store.people().length]).toEqual(['ready', 4]);
  });
});
