import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Invitation } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { InvitationsStore } from './invitations.store';
import { refused } from './testing';

const TOM: Invitation = {
  id: '019aa0c0-0000-7000-8000-000000000301',
  email: 'tom.r@gmail.com',
  role: 'Member',
  createdAt: '2026-12-10T09:00:00.000Z',
  invitedBy: 'Anna K.',
};
const MAJA: Invitation = {
  id: '019aa0c0-0000-7000-8000-000000000302',
  email: 'maja.w@gmail.com',
  role: 'Admin',
  createdAt: '2026-12-10T10:00:00.000Z',
  invitedBy: 'Anna K.',
};

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      InvitationsStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(InvitationsStore), calls: server.calls };
}

describe('InvitationsStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the open invitations and the allowed domains', async () => {
    const { store } = setup({
      'GET /invitations': {
        status: 200,
        body: { invitations: [TOM], domains: ['example.com'], mail: false },
      },
    });
    expect(store.state()).toBe('loading');
    await store.load();
    expect([store.state(), store.invitations(), store.domains()]).toEqual([
      'ready',
      [TOM],
      ['example.com'],
    ]);
  });

  it('says failed when the list does not come', async () => {
    const { store } = setup({ 'GET /invitations': 'offline' });
    await store.load();
    expect(store.state()).toBe('failed');
  });

  it('adds the server’s invitation only once it answers', async () => {
    const { store, calls } = setup({
      'GET /invitations': { status: 200, body: { invitations: [TOM], domains: [], mail: false } },
      'POST /invitations': { status: 201, body: MAJA },
    });
    await store.load();
    const pending = store.invite({ email: 'maja.w@gmail.com', role: 'Admin' });
    expect([store.inviting(), store.invitations()]).toEqual([true, [TOM]]);
    expect(await pending).toEqual({ ok: true, invitation: MAJA });
    expect([store.inviting(), store.invitations()]).toEqual([false, [TOM, MAJA]]);
    expect(calls.at(-1)).toEqual({
      method: 'POST',
      path: '/invitations',
      body: { email: 'maja.w@gmail.com', role: 'Admin' },
    });
  });

  it('maps the 409 codes and 403 forbidden to their reasons, everything else to failed', async () => {
    const { store } = setup({
      'GET /invitations': { status: 200, body: { invitations: [], domains: [], mail: false } },
      'POST /invitations': [
        refused(409, 'already_invited'),
        refused(409, 'already_member'),
        refused(409, 'disabled_member'),
        refused(403, 'forbidden'),
        refused(400, 'validation_failed'),
        'offline',
      ],
    });
    await store.load();
    const reasons = [];
    for (let i = 0; i < 6; i++)
      reasons.push(await store.invite({ email: 'maja.w@gmail.com', role: 'Member' }));
    expect(reasons).toEqual([
      { ok: false, reason: 'already_invited' },
      { ok: false, reason: 'already_member' },
      { ok: false, reason: 'disabled_member' },
      { ok: false, reason: 'forbidden' },
      { ok: false, reason: 'failed' },
      { ok: false, reason: 'failed' },
    ]);
    expect(store.invitations()).toEqual([]);
  });

  it('removes a cancelled invitation once the server answers, and keeps it on a refusal', async () => {
    const { store, calls } = setup({
      'GET /invitations': {
        status: 200,
        body: { invitations: [TOM, MAJA], domains: [], mail: false },
      },
      [`DELETE /invitations/${TOM.id}`]: { status: 204 },
      [`DELETE /invitations/${MAJA.id}`]: [refused(403, 'forbidden'), refused(404, 'not_found')],
    });
    await store.load();
    const pending = store.cancel(TOM.id);
    expect([store.busy().has(TOM.id), store.invitations()]).toEqual([true, [TOM, MAJA]]);
    expect(await pending).toEqual({ ok: true });
    expect([store.busy().has(TOM.id), store.invitations()]).toEqual([false, [MAJA]]);
    expect(await store.cancel(MAJA.id)).toEqual({ ok: false, reason: 'forbidden' });
    expect(await store.cancel(MAJA.id)).toEqual({ ok: false, reason: 'gone' });
    expect(store.invitations()).toEqual([MAJA]);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /invitations',
      `DELETE /invitations/${TOM.id}`,
      `DELETE /invitations/${MAJA.id}`,
      `DELETE /invitations/${MAJA.id}`,
    ]);
  });
});
