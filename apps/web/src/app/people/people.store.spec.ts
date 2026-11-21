import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { PeopleStore } from './people.store';
import { JAN_ROW, PEOPLE, PIOTR_ROW, refused } from './testing';

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      PeopleStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(PeopleStore), calls: server.calls };
}

const role = (id: string) => `PATCH /users/${id}/role`;

describe('PeopleStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the people once', async () => {
    const { store, calls } = setup({ 'GET /users': { status: 200, body: PEOPLE } });
    expect(store.state()).toBe('loading');
    await store.load();
    expect([store.state(), store.people().map((person) => person.name)]).toEqual([
      'ready',
      ['Anna K.', 'Jan S.', 'Piotr', 'Tom R.'],
    ]);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /users']);
  });

  it('says failed when the list does not come', async () => {
    const { store } = setup({ 'GET /users': 'offline' });
    await store.load();
    expect(store.state()).toBe('failed');
  });

  it('replaces the row with the server’s answer and never changes it before', async () => {
    const { store, calls } = setup({
      'GET /users': { status: 200, body: PEOPLE },
      [role(PIOTR_ROW.id)]: { status: 200, body: { ...PIOTR_ROW, organisationRole: 'Admin' } },
    });
    await store.load();
    const pending = store.changeRole(PIOTR_ROW.id, 'Admin');
    // Asked, not yet answered: the row is busy and still a Member.
    expect([store.busy().has(PIOTR_ROW.id), store.people()[2]?.organisationRole]).toEqual([
      true,
      'Member',
    ]);
    expect(await pending).toEqual({
      ok: true,
      person: { ...PIOTR_ROW, organisationRole: 'Admin' },
    });
    expect([store.busy().has(PIOTR_ROW.id), store.people()[2]?.organisationRole]).toEqual([
      false,
      'Admin',
    ]);
    expect(calls.at(-1)).toEqual({
      method: 'PATCH',
      path: `/users/${PIOTR_ROW.id}/role`,
      body: { role: 'Admin' },
    });
  });

  it('maps 409 last_owner, 403 forbidden and 404 to their reasons, everything else to failed', async () => {
    const { store } = setup({
      'GET /users': { status: 200, body: PEOPLE },
      [role(PIOTR_ROW.id)]: [
        refused(409, 'last_owner'),
        refused(403, 'forbidden'),
        refused(404, 'not_found'),
        refused(409, 'cannot_disable_self'),
        refused(403, 'origin_not_allowed'),
        'offline',
      ],
    });
    await store.load();
    const reasons = [];
    for (let i = 0; i < 6; i++) reasons.push(await store.changeRole(PIOTR_ROW.id, 'Admin'));
    expect(reasons).toEqual([
      { ok: false, reason: 'last_owner' },
      { ok: false, reason: 'forbidden' },
      { ok: false, reason: 'gone' },
      { ok: false, reason: 'failed' },
      { ok: false, reason: 'failed' },
      { ok: false, reason: 'failed' },
    ]);
    // A refusal leaves the row as it was.
    expect(store.people()[2]).toEqual(PIOTR_ROW);
  });

  it('keeps one request per row and lets other rows change meanwhile', async () => {
    const { store, calls } = setup({
      'GET /users': { status: 200, body: PEOPLE },
      [role(PIOTR_ROW.id)]: { status: 200, body: { ...PIOTR_ROW, organisationRole: 'Admin' } },
      [`POST /users/${JAN_ROW.id}/disable`]: {
        status: 200,
        body: { ...JAN_ROW, disabledAt: '2026-11-21T10:00:00.000Z' },
      },
    });
    await store.load();
    const first = store.changeRole(PIOTR_ROW.id, 'Admin');
    const second = store.disable(PIOTR_ROW.id);
    const other = store.disable(JAN_ROW.id);
    expect([...store.busy()].sort()).toEqual([PIOTR_ROW.id, JAN_ROW.id].sort());
    expect((await second).ok).toBe(false);
    await Promise.all([first, other]);
    expect(
      calls.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`),
    ).toEqual([`PATCH /users/${PIOTR_ROW.id}/role`, `POST /users/${JAN_ROW.id}/disable`]);
    expect(store.people()[1]?.disabledAt).toBe('2026-11-21T10:00:00.000Z');
  });

  it('enables a disabled person with the server’s answer', async () => {
    const tom = PEOPLE[3];
    const { store } = setup({
      'GET /users': { status: 200, body: PEOPLE },
      [`POST /users/${tom?.id}/enable`]: { status: 200, body: { ...tom, disabledAt: null } },
    });
    await store.load();
    expect((await store.enable(tom?.id ?? '')).ok).toBe(true);
    expect(store.people()[3]?.disabledAt).toBeNull();
  });

  it('drops an answer for a list loaded again meanwhile', async () => {
    const renamed = PEOPLE.map((person) => ({ ...person, name: `${person.name} (new)` }));
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (release = resolve));
    const server = fakeServer({ 'GET /users': { status: 200, body: renamed } });
    let first = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (first) {
        first = false;
        await slow;
        return new Response(JSON.stringify(PEOPLE), { status: 200 });
      }
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        PeopleStore,
        { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
      ],
    });
    const store = TestBed.inject(PeopleStore);
    const old = store.load();
    await store.load();
    release();
    await old;
    expect(store.people()[0]?.name).toBe('Anna K. (new)');
  });
});
