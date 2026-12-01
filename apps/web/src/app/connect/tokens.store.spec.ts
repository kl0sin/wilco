import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { FLT, MCP_URL, NOW_ISO, SECRET, list, token } from './testing';
import { TokensStore } from './tokens.store';

describe('TokensStore', () => {
  afterEach(() => vi.restoreAllMocks());
  // Signed in as Anna through a stubbed SessionClient, as ProjectsStore's spec does; NOW fixed.
  const setup = async (routes: Parameters<typeof fakeServer>[0], me = ANNA) => {
    const server = fakeServer(routes);
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        TokensStore,
        { provide: NOW, useValue: () => new Date(NOW_ISO) },
        {
          provide: SessionClient,
          useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    return { store: TestBed.inject(TokensStore), server };
  };
  const tail = (tokens: readonly { id: string }[]) => tokens.map((t) => t.id.slice(-2));

  it('splits active and ended tokens at the current time, and loads the projects for the picker', async () => {
    const { store } = await setup({
      'GET /tokens': list(
        token('d1'),
        token('d2', { revokedAt: '2026-11-20T09:00:00.000Z' }),
        token('d3', { expiresAt: '2026-11-20T14:00:00.000Z' }),
      ),
      'GET /projects': { status: 200, body: [FLT] },
    });
    expect(store.status()).toBe('loading');
    await store.load();
    expect([store.status(), store.mcpUrl()]).toEqual(['ready', MCP_URL]);
    expect([tail(store.active()), tail(store.ended())]).toEqual([['d1'], ['d2', 'd3']]);
    expect(store.projects()).toEqual([{ id: FLT.id, key: 'FLT', name: 'Fleet' }]);
  });

  it('leaves a project’s own Ideas out of the picker: its project’s limit reaches it (Ideas per project design, "Tokens")', async () => {
    const fleetIdeas = {
      ...FLT,
      id: '019aa0c0-0000-7000-8000-000000000101',
      key: 'FLTI',
      kind: 'ideas' as const,
    };
    const idea = {
      ...FLT,
      id: '019aa0c0-0000-7000-8000-000000000102',
      key: 'IDEA',
      name: 'Ideas',
      kind: 'ideas' as const,
    };
    const { store } = await setup(
      { 'GET /tokens': list(), 'GET /projects': { status: 200, body: [FLT, fleetIdeas, idea] } },
      {
        ...ANNA,
        ideasBoards: [
          { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false },
          { key: 'FLTI', parentKey: 'FLT', name: 'Fleet', onBoard: true, archived: false },
        ],
      },
    );
    await store.load();
    expect(store.projects().map((project) => project.key)).toEqual(['FLT', 'IDEA']);
  });

  it('fails the page when either answer fails, and keeps it on a failed refresh', async () => {
    const { store } = await setup({
      'GET /tokens': [
        {
          status: 500,
          body: {
            statusCode: 500,
            code: 'internal_server_error',
            message: 'Internal server error',
          },
        },
        list(token('d1')),
        'offline',
      ],
      'GET /projects': [{ status: 200, body: [FLT] }, { status: 200, body: [FLT] }, 'offline'],
    });
    await store.load();
    expect(store.status()).toBe('failed');
    await store.load();
    expect([store.status(), store.active().length]).toEqual(['ready', 1]);
    await store.refresh();
    expect([store.status(), store.active().length]).toEqual(['ready', 1]);
    // The projects failing alone fails the page too: the form could not offer them.
    await store.load();
    expect(store.status()).toBe('failed');
  });

  /** Holds the answer to the next `key` request (it is served in call order) until the returned function runs. */
  const holdNext = (server: ReturnType<typeof fakeServer>, key: string) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const reply = server.fetch(input, init);
      const call = `${(init?.method ?? 'GET').toUpperCase()} ${String(input).replace('/api/v1', '')}`;
      if (!held && call === key) {
        held = true;
        await gate;
      }
      return reply;
    });
    return release;
  };

  it('keeps only the latest answer when two loads overlap, also when the older one answers last', async () => {
    const { store, server } = await setup({
      'GET /tokens': [list(token('d1')), list(token('d1'), token('d2'))],
      'GET /projects': { status: 200, body: [] },
    });
    const release = holdNext(server, 'GET /tokens');
    const first = store.load();
    const second = store.load();
    await second;
    release();
    await first;
    expect(tail(store.active())).toEqual(['d1', 'd2']);
  });

  it('drops a refresh that was asked before a create landed, so the new token stays', async () => {
    const created = token('d9', { name: 'Codex, Fleet only' });
    const { store, server } = await setup({
      'GET /tokens': [list(token('d1')), list(token('d1'))],
      'GET /projects': { status: 200, body: [] },
      'POST /tokens': { status: 201, body: { token: created, secret: SECRET } },
    });
    await store.load();
    const release = holdNext(server, 'GET /tokens');
    const refresh = store.refresh();
    await store.create({ name: 'Codex, Fleet only', scope: 'issues:read', expiresInDays: 7 });
    expect(tail(store.active())).toEqual(['d9', 'd1']);
    release();
    await refresh;
    expect(tail(store.active())).toEqual(['d9', 'd1']);
  });

  it('drops a refresh that was asked before a revoke landed, so the token stays ended', async () => {
    const { store, server } = await setup({
      'GET /tokens': [list(token('d1'), token('d2')), list(token('d1'), token('d2'))],
      'GET /projects': { status: 200, body: [] },
      [`POST /tokens/${token('d1').id}/revoke`]: {
        status: 200,
        body: token('d1', { revokedAt: NOW_ISO }),
      },
    });
    await store.load();
    const release = holdNext(server, 'GET /tokens');
    const refresh = store.refresh();
    await store.revoke(token('d1').id);
    release();
    await refresh;
    expect([tail(store.active()), tail(store.ended())]).toEqual([['d2'], ['d1']]);
  });

  it('keeps one row for a created token that a refresh already brought', async () => {
    const created = token('d9', { name: 'Codex, Fleet only' });
    const { store, server } = await setup({
      'GET /tokens': [list(token('d1')), list(created, token('d1'))],
      'GET /projects': { status: 200, body: [] },
      'POST /tokens': { status: 201, body: { token: created, secret: SECRET } },
    });
    await store.load();
    const release = holdNext(server, 'POST /tokens');
    const create = store.create({
      name: 'Codex, Fleet only',
      scope: 'issues:read',
      expiresInDays: 7,
    });
    await store.refresh();
    release();
    await create;
    expect(tail(store.active())).toEqual(['d9', 'd1']);
  });

  it('revokes and moves the token to the ended ones without a reload', async () => {
    const { store, server } = await setup({
      'GET /tokens': list(token('d1'), token('d2')),
      'GET /projects': { status: 200, body: [] },
      [`POST /tokens/${token('d1').id}/revoke`]: {
        status: 200,
        body: token('d1', { revokedAt: NOW_ISO }),
      },
      [`POST /tokens/${token('d2').id}/revoke`]: 'offline',
    });
    await store.load();
    expect(await store.revoke(token('d1').id)).toEqual({ ok: true });
    expect([tail(store.active()), tail(store.ended())]).toEqual([['d2'], ['d1']]);
    expect(await store.revoke(token('d2').id)).toEqual({ ok: false });
    expect(tail(store.active())).toEqual(['d2']);
    expect(
      server.calls.filter((call) => call.method === 'GET' && call.path === '/tokens'),
    ).toHaveLength(1);
  });

  it('answers the cap from the active tokens only', async () => {
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    const active = Array.from({ length: 20 }, (_, i) => token(hex(i + 16)));
    const ended = [
      token('e1', { revokedAt: NOW_ISO }),
      token('e2', { expiresAt: '2026-11-20T14:00:00.000Z' }),
    ];
    const { store } = await setup({
      'GET /tokens': [list(...active, ...ended), list(...active.slice(1), ...ended)],
      'GET /projects': { status: 200, body: [] },
    });
    await store.load();
    expect(store.atCap()).toBe(true);
    await store.load();
    expect(store.atCap()).toBe(false);
  });

  it('adds a created token to the active ones and keeps no secret in its state', async () => {
    const created = token('d9', { name: 'Codex, Fleet only' });
    const { store, server } = await setup({
      'GET /tokens': list(token('d1')),
      'GET /projects': { status: 200, body: [FLT] },
      'POST /tokens': { status: 201, body: { token: created, secret: SECRET } },
    });
    await store.load();
    const input = {
      name: 'Codex, Fleet only',
      scope: 'issues:read' as const,
      projectIds: [FLT.id],
      expiresInDays: 7,
    };
    const result = await store.create(input);
    expect(result).toEqual({ ok: true, created: { token: created, secret: SECRET } });
    expect(tail(store.active())).toEqual(['d9', 'd1']);
    expect(JSON.stringify([store.active(), store.ended(), store.projects()])).not.toContain(SECRET);
    expect(server.calls.find((call) => call.method === 'POST')?.body).toEqual(input);
  });

  it('answers a refused or lost create with its error, the status of a lost one 0', async () => {
    const { store } = await setup({
      'GET /tokens': list(),
      'GET /projects': { status: 200, body: [] },
      'POST /tokens': [
        {
          status: 409,
          body: {
            statusCode: 409,
            code: 'token_limit_reached',
            message: 'You have 20 active tokens. Revoke one to create another.',
          },
        },
        'offline',
      ],
    });
    await store.load();
    const input = { name: 'A', scope: 'issues:read' as const, expiresInDays: 90 };
    const refused = await store.create(input);
    const lost = await store.create(input);
    expect([
      refused.ok ? null : refused.error.code,
      lost.ok ? null : [lost.error.statusCode, lost.error.code],
    ]).toEqual(['token_limit_reached', [0, 'offline']]);
    expect(store.active()).toEqual([]);
  });
});
