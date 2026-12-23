import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { EpicList, IssueListItem, SprintList } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { ToastService } from '../toasts/toast.service';
import { fyAct, fyAt, fyItem, FY_PIOTR } from '../for-you/testing';
import { ForYouClient } from '../session/for-you.client';
import { nextFor } from '../session/for-you-words';
import { BacklogStore } from './backlog.store';
import { NO_FILTERS, type Filters } from './filters';
import type { ListId } from './placement';
import {
  backlogItem,
  EPICS,
  FLEET,
  fleetIssue,
  HANDOVER,
  OFFLINE,
  SPRINTS as WITH_ACTIVE,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
/** The lists of these specs are the sprints' rows, which the backlog reads for planned sprints only (the active one is folded: plan P2B decision 33). */
const SPRINTS: SprintList = {
  ...WITH_ACTIVE,
  sprints: WITH_ACTIVE.sprints.map((sprint) => ({ ...sprint, state: 'planned' })),
};
const refused = (status: number, code: string, extra: object = {}): Reply => ({
  status,
  body: { statusCode: status, code, message: code, ...extra },
});
const page = (items: IssueListItem[], nextCursor: string | null = null) =>
  ok({ items, nextCursor });
const list = (...keys: string[]) => keys.map((key) => backlogItem(key));
const BACKLOG = 'GET /projects/FLT/issues?sprint=backlog';
const SPRINT_14 = 'GET /projects/FLT/issues?sprint=14&limit=100';
const SPRINT_15 = 'GET /projects/FLT/issues?sprint=15&limit=100';
const ORDER = 'POST /projects/FLT/order';
const EPICS_PAGE_PATH = 'GET /projects/FLT/epics?limit=20';
const placed = (...keys: string[]) =>
  ok({ issues: keys.map((key) => ({ key, sprint: null, parent: null })), move: null });
const LINES = 'GET /me/for-you?project=FLT';
/** What needs the person on the backlog: FLT-2, assigned to them. */
const NEEDS = {
  readAt: '2026-11-30T09:00:00.000Z',
  look: null,
  needs: [fyItem('FLT-2', 'Sign-in loop', [fyAct('assigned_you', FY_PIOTR, fyAt(30, 8, 52))])],
  follow: [],
  older: { needs: false, follow: false },
};
const READY: Record<string, Reply | readonly Reply[]> = {
  'GET /projects/FLT': ok(FLEET),
  [LINES]: ok(NEEDS),
  'GET /projects/FLT/sprints': ok(SPRINTS),
  [BACKLOG]: page(list('FLT-1', 'FLT-2', 'FLT-3')),
  [SPRINT_14]: page(list('FLT-4', 'FLT-5')),
  [SPRINT_15]: page([]),
};

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

function setup(
  routes: Record<string, Reply | readonly Reply[]> = {},
  held: Record<string, Promise<void>> = {},
) {
  const server = fakeServer({ ...READY, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      BacklogStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(null) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The store asked for the toast service.');
        },
      },
    ],
  });
  const store = TestBed.inject(BacklogStore);
  const keys = (id: ListId) => (store.lists().get(id) ?? []).map((item) => item.key);
  const sent = (method: string, path: string) =>
    server.calls.filter((call) => call.method === method && call.path === path);
  return { store, server, keys, sent };
}

describe('BacklogStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it("loads the project, the sprints, the backlog and each open sprint's first page", async () => {
    const { store, server, keys } = setup();
    expect(store.state()).toBe('loading');
    await store.load('FLT');
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /projects/FLT',
      'GET /projects/FLT/sprints',
      LINES,
      BACKLOG,
      SPRINT_14,
      SPRINT_15,
    ]);
    expect(store.state()).toBe('ready');
    expect(store.project()?.key).toBe('FLT');
    expect(store.sprints()).toEqual(SPRINTS);
    expect([...store.lists().keys()]).toEqual(['backlog', 14, 15]);
    expect([keys('backlog'), keys(14), keys(15)]).toEqual([
      ['FLT-1', 'FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-5'],
      [],
    ]);
    expect([...store.cursors().values()]).toEqual([null, null, null]);
  });

  it('reads what needs the person with the lists, keyed by issue, and again when they are read again (For you plan, task 5.1)', async () => {
    const { store, sent } = setup({
      [LINES]: [ok(NEEDS), ok({ ...NEEDS, needs: [] })],
    });
    await store.load('FLT');
    expect([...store.lines().keys()]).toEqual(['FLT-2']);
    await store.reread(async (change) => change());
    expect(sent('GET', '/me/for-you?project=FLT')).toHaveLength(2);
    expect(store.lines().size).toBe(0);
  });

  it('opens in place an issue the view’s frame shows, until the next read takes the server’s word (For you design, "The foot line on the work")', async () => {
    const { store } = setup({
      [LINES]: [ok(NEEDS), ok(NEEDS)],
    });
    await store.load('FLT');
    TestBed.inject(ForYouClient).seen('FLT-2');
    expect(store.lines().get('FLT-2')?.opened).toBe(true);
    expect(nextFor(['FLT-2'], store.lines(), null)).toBeNull();
    await store.reread(async (change) => change());
    expect(store.lines().get('FLT-2')?.opened).toBe(false);
  });

  it('draws no foot line and still shows the lists when that read fails', async () => {
    const { store, keys } = setup({ [LINES]: 'offline' });
    await store.load('FLT');
    expect(store.state()).toBe('ready');
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    expect(store.lines().size).toBe(0);
  });

  it('reads no rows for the active sprint, which the backlog folds', async () => {
    const { store, server, keys } = setup({ 'GET /projects/FLT/sprints': ok(WITH_ACTIVE) });
    await store.load('FLT');
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).not.toContain(SPRINT_14);
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toContain(SPRINT_15);
    expect(keys(14)).toEqual([]);
    expect(store.cursors().get(14)).toBeNull();
  });

  it('loads only the backlog when no sprint is open', async () => {
    const { store, server } = setup({
      'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] } satisfies SprintList),
    });
    await store.load('FLT');
    expect(server.calls.length).toBe(4);
    expect([...store.lists().keys()]).toEqual(['backlog']);
    expect(store.state()).toBe('ready');
  });

  it('holds one backlog of every open issue in a project with sprints off, a hidden sprint’s issues too, and forgets that on a change of project (sprints switch design)', async () => {
    const held = gate();
    const { store, server, keys } = setup(
      {
        'GET /projects/FLT': ok({ ...FLEET, sprints: false }),
        // The API's answers for an off project: no sprint, and the backlog lists FLT-4 and FLT-5 of the hidden Sprint 14.
        'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] } satisfies SprintList),
        [BACKLOG]: page(list('FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5')),
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB', name: 'Harbour' }),
        'GET /projects/HRB/sprints': ok({ ...SPRINTS, sprints: [] }),
        'GET /projects/HRB/issues?sprint=backlog': page(list('HRB-1')),
      },
      { 'GET /projects/HRB': held.promise },
    );
    await store.load('FLT');
    expect(store.usesSprints()).toBe(false);
    expect([...store.lists().keys()]).toEqual(['backlog']);
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5']);
    expect(server.calls.some((call) => /sprint=\d/.test(call.path))).toBe(false);
    const next = store.load('HRB');
    expect(store.usesSprints()).toBeNull();
    held.open();
    await next;
    expect(store.usesSprints()).toBe(true);
  });

  it('says missing for a project it cannot see and failed for anything else', async () => {
    const missing = setup({ 'GET /projects/FLT': refused(404, 'project_not_found') });
    await missing.store.load('FLT');
    expect(missing.store.state()).toBe('missing');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const failed = setup({ [SPRINT_15]: 'offline' });
    await failed.store.load('FLT');
    expect(failed.store.state()).toBe('failed');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const broken = setup({ 'GET /projects/FLT/sprints': refused(500, 'internal') });
    await broken.store.load('FLT');
    expect(broken.store.state()).toBe('failed');
  });

  it('drops the answers of a load that a newer load replaced', async () => {
    const held = gate();
    const { store, keys } = setup(
      {
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB', name: 'Harbour' }),
        'GET /projects/HRB/sprints': ok({ ...SPRINTS, sprints: [] }),
        'GET /projects/HRB/issues?sprint=backlog': page(list('HRB-1')),
      },
      { [BACKLOG]: held.promise },
    );
    const first = store.load('FLT');
    await store.load('HRB');
    held.open();
    await first;
    expect(store.project()?.key).toBe('HRB');
    expect(keys('backlog')).toEqual(['HRB-1']);
    expect([...store.lists().keys()]).toEqual(['backlog']);
  });

  it('moves at once and sends the keys, the list and the place', async () => {
    const held = gate();
    const { store, keys, sent } = setup({ [ORDER]: placed('FLT-1') }, { [ORDER]: held.promise });
    await store.load('FLT');
    const moving = store.place(['FLT-1'], 14, { after: 'FLT-4' });
    expect([keys('backlog'), keys(14)]).toEqual([
      ['FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-1', 'FLT-5'],
    ]);
    held.open();
    expect(await moving).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/order').map((call) => call.body)).toEqual([
      { keys: ['FLT-1'], sprint: 14, after: 'FLT-4' },
    ]);
    await store.place(['FLT-1'], 'backlog', { at: 'top' });
    expect(sent('POST', '/projects/FLT/order').at(-1)?.body).toEqual({
      keys: ['FLT-1'],
      sprint: null,
      at: 'top',
    });
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });

  it("reads the sprints again after a move that changed an issue's sprint, for their tallies, and not after a move within one list", async () => {
    const { store, sent } = setup({ [ORDER]: placed('FLT-1') });
    await store.load('FLT');
    await store.place(['FLT-2'], 'backlog', { before: 'FLT-1' });
    expect(sent('GET', '/projects/FLT/sprints').length).toBe(1);
    await store.place(['FLT-1'], 15, { at: 'top' });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(sent('GET', '/projects/FLT/sprints').length).toBe(2);
  });

  it('sends moves one after another, each from the state the previous left', async () => {
    const held = gate();
    const { store, keys, server } = setup({ [ORDER]: placed('FLT-1') }, { [ORDER]: held.promise });
    await store.load('FLT');
    const first = store.place(['FLT-3'], 'backlog', { before: 'FLT-1' });
    const second = store.place(['FLT-2'], 'backlog', { before: 'FLT-3' });
    expect(keys('backlog')).toEqual(['FLT-2', 'FLT-3', 'FLT-1']);
    await new Promise((resolve) => setTimeout(resolve));
    const posts = () =>
      vi.mocked(globalThis.fetch).mock.calls.filter(([, init]) => init?.method === 'POST').length;
    // The second waits for the first answer.
    expect(posts()).toBe(1);
    held.open();
    expect(await first).toEqual({ ok: true });
    expect(await second).toEqual({ ok: true });
    expect(server.calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { keys: ['FLT-3'], sprint: null, before: 'FLT-1' },
      { keys: ['FLT-2'], sprint: null, before: 'FLT-3' },
    ]);
  });

  it.each([
    [
      'a 422 (the anchor or a key changed meanwhile)',
      refused(422, 'validation_failed', { fields: { keys: 'unknown' } }),
      'gone',
    ],
    ['a 409 (the target sprint ended meanwhile)', refused(409, 'sprint_ended'), 'gone'],
    ['a 403', refused(403, 'forbidden'), 'forbidden'],
    ['a 404 (the project hidden meanwhile)', refused(404, 'project_not_found'), 'forbidden'],
    ['a 409 for an archived project', refused(409, 'project_archived'), 'archived'],
    ['a 500', refused(500, 'internal'), 'not_saved'],
    ['a network failure', 'offline' as const, 'not_saved'],
  ] as const)('rolls back and reloads when a move is refused: %s', async (_, reply, reason) => {
    const { store, keys, sent } = setup({ [ORDER]: reply });
    await store.load('FLT');
    const states: string[] = [];
    const moving = store.place(['FLT-1'], 14, { at: 'bottom' });
    expect(keys(14)).toEqual(['FLT-4', 'FLT-5', 'FLT-1']);
    const watch = setInterval(() => states.push(store.state()), 0);
    expect(await moving).toEqual({ ok: false, reason });
    clearInterval(watch);
    expect([keys('backlog'), keys(14)]).toEqual([
      ['FLT-1', 'FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-5'],
    ]);
    // Loaded again, without passing through the loading state (the page keeps its lists and its focus).
    expect(sent('GET', '/projects/FLT/sprints').length).toBe(2);
    expect(sent('GET', BACKLOG.slice(4)).length).toBe(2);
    expect(states.every((state) => state === 'ready')).toBe(true);
    expect(store.state()).toBe('ready');
  });

  it("carries the server's sentence when the project turned sprints off meanwhile, and reads the lists again (sprints switch review M3)", async () => {
    const { store, sent } = setup({
      [ORDER]: refused(409, 'sprints_off', {
        message: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      }),
    });
    await store.load('FLT');
    expect(await store.place(['FLT-1'], 15, { at: 'top' })).toEqual({
      ok: false,
      reason: 'gone',
      said: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
    });
    expect(sent('GET', '/projects/FLT').length).toBe(2);
  });

  it('shows the lists as the server has them after a refusal', async () => {
    const { store, keys } = setup({
      [ORDER]: refused(409, 'sprint_ended'),
      [BACKLOG]: [page(list('FLT-1', 'FLT-2', 'FLT-3')), page(list('FLT-2', 'FLT-3'))],
      [SPRINT_14]: [page(list('FLT-4', 'FLT-5')), page(list('FLT-4', 'FLT-5', 'FLT-1'))],
    });
    await store.load('FLT');
    await store.place(['FLT-1'], 15, { at: 'top' });
    expect([keys('backlog'), keys(14), keys(15)]).toEqual([
      ['FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-5', 'FLT-1'],
      [],
    ]);
  });

  it('drops a move waiting behind one that was refused, and sends nothing for it', async () => {
    const held = gate();
    const { store, keys, sent } = setup(
      { [ORDER]: refused(409, 'sprint_ended') },
      { [ORDER]: held.promise },
    );
    await store.load('FLT');
    const first = store.place(['FLT-1'], 15, { at: 'top' });
    const second = store.place(['FLT-2'], 'backlog', { at: 'bottom' });
    held.open();
    expect(await first).toEqual({ ok: false, reason: 'gone' });
    expect(await second).toEqual({ ok: false, reason: 'dropped' });
    expect(sent('POST', '/projects/FLT/order').length).toBe(1);
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });

  it('keeps a move made while a refused move reloads', async () => {
    const held: Record<string, Promise<void>> = {};
    const { store, keys } = setup(
      { [ORDER]: [refused(409, 'sprint_ended'), placed('FLT-3')] },
      held,
    );
    await store.load('FLT');
    const reloading = gate();
    held['GET /projects/FLT/sprints'] = reloading.promise;
    const refusedMove = store.place(['FLT-1'], 15, { at: 'top' });
    // The quiet reload has asked for the sprints and waits for them.
    const asked = () =>
      vi.mocked(globalThis.fetch).mock.calls.filter(([input]) => String(input).endsWith('/sprints'))
        .length;
    await vi.waitFor(() => expect(asked()).toBe(2));
    const second = store.place(['FLT-3'], 'backlog', { at: 'top' });
    expect(keys('backlog')).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
    reloading.open();
    expect(await refusedMove).toEqual({ ok: false, reason: 'gone' });
    expect(await second).toEqual({ ok: true });
    expect(keys('backlog')).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
  });

  it('keeps a move on its way when an early end reads every list again', async () => {
    const held = gate();
    const ended: SprintList = {
      ...SPRINTS,
      sprints: SPRINTS.sprints.filter((sprint) => sprint.number !== 14),
    };
    const { store, keys } = setup(
      { [ORDER]: placed('FLT-3'), 'POST /projects/FLT/sprints/14/end': ok(ended) },
      { [ORDER]: held.promise },
    );
    await store.load('FLT');
    const moving = store.place(['FLT-3'], 'backlog', { at: 'top' });
    expect(await store.endSprint(14)).toEqual({ ok: true });
    expect(keys('backlog')).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
    held.open();
    expect(await moving).toEqual({ ok: true });
    expect(keys('backlog')).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
  });

  it('puts a refused move back when the reload after it fails, and keeps a row added meanwhile', async () => {
    const held = gate();
    const created = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-7' });
    const { store, keys } = setup(
      {
        [ORDER]: refused(409, 'sprint_ended'),
        'POST /projects/FLT/issues': { status: 201, body: created },
        [BACKLOG]: [page(list('FLT-1', 'FLT-2', 'FLT-3')), 'offline'],
      },
      { [ORDER]: held.promise },
    );
    await store.load('FLT');
    const moving = store.place(['FLT-1'], 14, { at: 'bottom' });
    expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
    expect(keys('backlog')).toEqual(['FLT-2', 'FLT-3', 'FLT-7']);
    held.open();
    expect(await moving).toEqual({ ok: false, reason: 'gone' });
    expect([keys('backlog'), keys(14)]).toEqual([
      ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7'],
      ['FLT-4', 'FLT-5'],
    ]);
    expect(store.state()).toBe('ready');
  });

  describe('a row added while a read was on its way (flaky backlog:66, 2026-12-13)', () => {
    const created = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-7' });

    it('keeps it over a live read that began before the add answered', async () => {
      const held: Record<string, Promise<void>> = {};
      const { store, keys } = setup(
        { 'POST /projects/FLT/issues': { status: 201, body: created } },
        held,
      );
      await store.load('FLT');
      const read = gate();
      held[BACKLOG] = read.promise;
      const live = store.reread(async (change) => change());
      await new Promise((resolve) => setTimeout(resolve));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
      read.open();
      await live;
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
    });

    it('keeps it over an early end’s read that began before the add answered', async () => {
      const held: Record<string, Promise<void>> = {};
      const ended: SprintList = {
        ...SPRINTS,
        sprints: SPRINTS.sprints.filter((sprint) => sprint.number !== 14),
      };
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': { status: 201, body: created },
          'POST /projects/FLT/sprints/14/end': ok(ended),
        },
        held,
      );
      await store.load('FLT');
      const read = gate();
      held[BACKLOG] = read.promise;
      const ending = store.endSprint(14);
      await new Promise((resolve) => setTimeout(resolve));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      read.open();
      expect(await ending).toEqual({ ok: true });
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
    });

    it('keeps it over an early end’s read that answers after a full read that began after the add (minors line 147)', async () => {
      const ended: SprintList = {
        ...SPRINTS,
        sprints: SPRINTS.sprints.filter((sprint) => sprint.number !== 14),
      };
      const read = gate();
      let reached = false;
      let reads = 0;
      // The early end's read of the backlog (the second) waits; the full read after the add goes by it.
      const held = {
        get [BACKLOG]() {
          if (++reads !== 2) return Promise.resolve();
          reached = true;
          return read.promise;
        },
      };
      const added = backlogItem('FLT-7', { id: created.id });
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': { status: 201, body: created },
          'POST /projects/FLT/sprints/14/end': ok(ended),
          // The load's; the full read's, which began after the add; the early end's, which began before it.
          [BACKLOG]: [
            page(list('FLT-1', 'FLT-2', 'FLT-3')),
            page([...list('FLT-1', 'FLT-2', 'FLT-3'), added]),
            page(list('FLT-1', 'FLT-2', 'FLT-3')),
          ],
        },
        held,
      );
      await store.load('FLT');
      const ending = store.endSprint(14);
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      await store.reread(async (change) => change());
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
      read.open();
      expect(await ending).toEqual({ ok: true });
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
    });

    it('keeps it in the list the person moved it to during a read that began before the add, not in its first list (minors line 160)', async () => {
      const read = gate();
      let reached = false;
      let reads = 0;
      // The read again's backlog (the second) waits until the add and the move have answered.
      const held = {
        get [BACKLOG]() {
          if (++reads !== 2) return Promise.resolve();
          reached = true;
          return read.promise;
        },
      };
      const { store, keys } = setup(
        { 'POST /projects/FLT/issues': { status: 201, body: created }, [ORDER]: placed('FLT-7') },
        held,
      );
      await store.load('FLT');
      const refreshing = store.refresh();
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(await store.place(['FLT-7'], 15, { at: 'top' })).toEqual({ ok: true });
      expect([keys('backlog'), keys(15)]).toEqual([['FLT-1', 'FLT-2', 'FLT-3'], ['FLT-7']]);
      read.open();
      await refreshing;
      expect([keys('backlog'), keys(15)]).toEqual([['FLT-1', 'FLT-2', 'FLT-3'], ['FLT-7']]);
    });

    it('keeps it in its group when it answered while a switch to Grouped by epic was read (minors line 160)', async () => {
      const read = gate();
      let reached = false;
      const held = {
        get [EPICS_PAGE_PATH]() {
          reached = true;
          return read.promise;
        },
      };
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': { status: 201, body: created },
          [EPICS_PAGE_PATH]: ok(EPICS),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page(list('FLT-6')),
        },
        held,
      );
      await store.load('FLT');
      const switching = store.switchView('grouped');
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
      read.open();
      await switching;
      expect(store.view()).toBe('grouped');
      expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
    });

    it('takes the server’s word from a read that began after the add answered', async () => {
      const { store, keys } = setup({
        'POST /projects/FLT/issues': { status: 201, body: created },
        [BACKLOG]: [page(list('FLT-1', 'FLT-2', 'FLT-3')), page(list('FLT-1', 'FLT-2', 'FLT-3'))],
      });
      await store.load('FLT');
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      await store.reread(async (change) => change());
      // Another person deleted it meanwhile: the read that began after the add holds that.
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('takes the word of a read that began after the add over an early end’s read that began before it and answers last (review m1)', async () => {
      const ended: SprintList = {
        ...SPRINTS,
        sprints: SPRINTS.sprints.filter((sprint) => sprint.number !== 14),
      };
      const read = gate();
      let reached = false;
      let reads = 0;
      // The early end's read of the backlog (the second) waits until the read after the add has answered.
      const held = {
        get [BACKLOG]() {
          if (++reads !== 2) return Promise.resolve();
          reached = true;
          return read.promise;
        },
      };
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': { status: 201, body: created },
          'POST /projects/FLT/sprints/14/end': ok(ended),
        },
        held,
      );
      await store.load('FLT');
      const ending = store.endSprint(14);
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
      // Another person deleted it: the read that began after the add shows it gone.
      await store.reread(async (change) => change());
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
      read.open();
      expect(await ending).toEqual({ ok: true });
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('keeps it where the person dropped it in a sprint during a read that began before the add, not at the bottom (review I3)', async () => {
      const read = gate();
      let reached = false;
      let reads = 0;
      const held = {
        get [BACKLOG]() {
          if (++reads !== 2) return Promise.resolve();
          reached = true;
          return read.promise;
        },
      };
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': { status: 201, body: created },
          [ORDER]: placed('FLT-7'),
          [SPRINT_15]: page(list('FLT-8', 'FLT-9')),
        },
        held,
      );
      await store.load('FLT');
      const refreshing = store.refresh();
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(await store.place(['FLT-7'], 15, { at: 'top' })).toEqual({ ok: true });
      expect(keys(15)).toEqual(['FLT-7', 'FLT-8', 'FLT-9']);
      read.open();
      await refreshing;
      expect(keys(15)).toEqual(['FLT-7', 'FLT-8', 'FLT-9']);
    });

    it('keeps it once when the same issue was added twice during a read that began before both (review m3)', async () => {
      const read = gate();
      let reached = false;
      let reads = 0;
      const held = {
        get [BACKLOG]() {
          if (++reads !== 2) return Promise.resolve();
          reached = true;
          return read.promise;
        },
      };
      // A repeated create answers with the issue it made first.
      const { store, keys } = setup(
        {
          'POST /projects/FLT/issues': [
            { status: 201, body: created },
            { status: 201, body: created },
          ],
        },
        held,
      );
      await store.load('FLT');
      const refreshing = store.refresh();
      await vi.waitFor(() => expect(reached).toBe(true));
      expect((await store.add({ id: created.id, title: 'Dark map style' })).ok).toBe(true);
      expect((await store.add({ id: created.id, title: 'Dark map style' })).ok).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
      read.open();
      await refreshing;
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
    });
  });

  it('leaves a move to the bottom of a list with more pages out of sight until its page comes', async () => {
    const { store, keys, sent } = setup({
      [ORDER]: placed('FLT-4'),
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': page(list('FLT-3', 'FLT-6', 'FLT-4')),
    });
    await store.load('FLT');
    expect(await store.place(['FLT-4'], 'backlog', { at: 'bottom' })).toEqual({ ok: true });
    expect([keys('backlog'), keys(14)]).toEqual([['FLT-1', 'FLT-2'], ['FLT-5']]);
    // The last loaded row is not the bottom of a list with more pages: the move is sent.
    expect(await store.place(['FLT-2'], 'backlog', { at: 'bottom' })).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/order').length).toBe(2);
    expect(keys('backlog')).toEqual(['FLT-1']);
    await store.more('backlog');
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-3', 'FLT-6', 'FLT-4']);
  });

  it('reads every list on to the rows it shows when it reads again, so the pages Show more brought stay (live updates design)', async () => {
    const { store, keys, server } = setup({
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': page(list('FLT-3', 'FLT-6')),
    });
    await store.load('FLT');
    await store.more('backlog');
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6']);
    const pages = () =>
      server.calls.filter((call) => call.path === '/projects/FLT/issues?sprint=backlog&cursor=c1')
        .length;
    await store.reread(async (change) => change());
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6']);
    expect(pages()).toBe(2);
  });

  it('reads a list on by the pages Show more brought, never by the rows a move brought in (night CI 2026-12-11)', async () => {
    const { store, keys, sent } = setup({
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': page(list('FLT-3', 'FLT-6')),
      [ORDER]: placed('FLT-4'),
    });
    await store.load('FLT');
    await store.place(['FLT-4'], 'backlog', { after: 'FLT-1' });
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-4', 'FLT-2']);
    await store.reread(async (change) => change());
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2']);
    expect(sent('GET', '/projects/FLT/issues?sprint=backlog&cursor=c1')).toEqual([]);
  });

  describe('the pages Show more brought (review 2026-12-12)', () => {
    const NEXT = '/projects/FLT/issues?sprint=backlog&cursor=c1';
    const PAGED = {
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      [`GET ${NEXT}`]: page(list('FLT-3', 'FLT-6')),
    };

    it('forgets them when End sprint reads every list’s first page, so a later read does not bring them back', async () => {
      const { store, keys, sent } = setup({
        ...PAGED,
        'POST /projects/FLT/sprints/14/end': ok(SPRINTS),
      });
      await store.load('FLT');
      expect(await store.more('backlog')).toBe(true);
      expect(await store.endSprint(14)).toEqual({ ok: true });
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2']);
      await store.reread(async (change) => change());
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2']);
      expect(sent('GET', NEXT)).toHaveLength(1);
    });

    it('forgets them on a switch of view, so the list switched back to shows its first page', async () => {
      const { store, keys, sent } = setup({
        ...PAGED,
        'GET /projects/FLT/epics?limit=20': ok(EPICS),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([]),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
        'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
      });
      await store.load('FLT');
      expect(await store.more('backlog')).toBe(true);
      await store.switchView('grouped');
      expect(store.view()).toBe('grouped');
      await store.switchView('one');
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2']);
      expect(sent('GET', NEXT)).toHaveLength(1);
    });

    it('switches the view without waiting for a page of Show more on its way, which then never counts for the new view (minors line 153)', async () => {
      const MORE_15 = `${SPRINT_15}&cursor=s1`;
      const next = gate();
      let reached = false;
      const held = {
        get [MORE_15]() {
          reached = true;
          return next.promise;
        },
      };
      const { store, keys, sent } = setup(
        {
          [SPRINT_15]: page(list('FLT-8'), 's1'),
          [MORE_15]: page(list('FLT-9')),
          [EPICS_PAGE_PATH]: ok(EPICS),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
        },
        held,
      );
      await store.load('FLT');
      const more = store.more(15);
      await vi.waitFor(() => expect(reached).toBe(true));
      const switching = store.switchView('grouped');
      await vi.waitFor(() => expect(sent('GET', EPICS_PAGE_PATH.slice(4))).toHaveLength(1));
      await switching;
      expect(store.view()).toBe('grouped');
      next.open();
      expect(await more).toBeNull();
      expect(keys(15)).toEqual(['FLT-8']);
      await store.reread(async (change) => change());
      expect(keys(15)).toEqual(['FLT-8']);
      expect(sent('GET', MORE_15.slice(4))).toHaveLength(1);
    });

    it('keeps a page of Show more pressed while a live read is drawn, and reads on by it next time', async () => {
      const { store, keys, sent } = setup(PAGED);
      await store.load('FLT');
      const drawn = gate();
      let drawing = false;
      const live = store.reread(async (change) => {
        drawing = true;
        await drawn.promise;
        change();
      });
      await vi.waitFor(() => expect(drawing).toBe(true));
      const more = store.more('backlog');
      await new Promise((resolve) => setTimeout(resolve));
      drawn.open();
      await live;
      expect(await more).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6']);
      await store.reread(async (change) => change());
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6']);
      expect(sent('GET', NEXT)).toHaveLength(2);
    });

    it('reads again only after a page of Show more on its way, and reads on by it', async () => {
      const next = gate();
      const { store, keys, sent } = setup(
        {
          ...PAGED,
          [`GET ${NEXT}`]: [page(list('FLT-3', 'FLT-6')), page(list('FLT-3'))],
        },
        { [`GET ${NEXT}`]: next.promise },
      );
      await store.load('FLT');
      const more = store.more('backlog');
      const live = store.reread(async (change) => change());
      await new Promise((resolve) => setTimeout(resolve));
      next.open();
      await Promise.all([more, live]);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
      expect(sent('GET', NEXT)).toHaveLength(2);
    });

    it.each(['refresh', 'again'] as const)(
      'keeps a page of Show more pressed while %s() reads the lists on, and reads on by it next time (live-guard review 2026-12-12)',
      async (how) => {
        const LAST = '/projects/FLT/issues?sprint=backlog&cursor=c2';
        const on = gate();
        let reads = 0;
        // Show more's read of the second page answers at once; the read again's, reading the list on by it, waits.
        const held = {
          get [`GET ${NEXT}`]() {
            return reads++ === 0 ? Promise.resolve() : on.promise;
          },
        };
        const { store, keys } = setup(
          {
            ...PAGED,
            [`GET ${NEXT}`]: page(list('FLT-3', 'FLT-6'), 'c2'),
            [`GET ${LAST}`]: page(list('FLT-7')),
          },
          held,
        );
        await store.load('FLT');
        expect(await store.more('backlog')).toBe(true);
        const read = how === 'refresh' ? store.refresh() : store.again();
        await vi.waitFor(() => expect(reads).toBe(2));
        const more = store.more('backlog');
        await new Promise((resolve) => setTimeout(resolve));
        on.open();
        await read;
        expect(await more).toBe(true);
        const all = ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6', 'FLT-7'];
        expect(keys('backlog')).toEqual(all);
        await store.reread(async (change) => change());
        expect(keys('backlog')).toEqual(all);
      },
    );

    it.each(['refresh', 'again'] as const)(
      'reads again by a page of Show more on its way when %s() begins (live-guard review 2026-12-12; live-races review: Try again)',
      async (how) => {
        const LAST = '/projects/FLT/issues?sprint=backlog&cursor=c2';
        const [on, last] = [gate(), gate()];
        let reads = 0;
        // Show more's first page answers at once, a read on by it waits for `on`; the next page, pressed before refresh(), waits for `last`.
        const held = {
          get [`GET ${NEXT}`]() {
            return reads++ === 0 ? Promise.resolve() : on.promise;
          },
          [`GET ${LAST}`]: last.promise,
        };
        const { store, keys } = setup(
          {
            ...PAGED,
            [`GET ${NEXT}`]: page(list('FLT-3', 'FLT-6'), 'c2'),
            [`GET ${LAST}`]: page(list('FLT-7')),
          },
          held,
        );
        await store.load('FLT');
        expect(await store.more('backlog')).toBe(true);
        const more = store.more('backlog');
        const read = how === 'refresh' ? store.refresh() : store.again();
        await new Promise((resolve) => setTimeout(resolve, 20));
        last.open();
        await new Promise((resolve) => setTimeout(resolve, 20));
        on.open();
        await Promise.all([more, read]);
        const all = ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-6', 'FLT-7'];
        expect(keys('backlog')).toEqual(all);
        await store.reread(async (change) => change());
        expect(keys('backlog')).toEqual(all);
      },
    );
  });

  describe('a page of Show more beside a read again that does not wait for it (fix review 2026-12-13)', () => {
    /** Sprint 14 in three pages: its first, the one Show more brought, the one on its way. */
    const S14_NEXT = `${SPRINT_14}&cursor=s1`;
    const S14_LAST = `${SPRINT_14}&cursor=s2`;
    const PAGES = {
      [SPRINT_14]: page(list('FLT-4', 'FLT-5'), 's1'),
      [S14_NEXT]: page(list('FLT-10', 'FLT-11'), 's2'),
      [S14_LAST]: page(list('FLT-12')),
    };
    const ALL = ['FLT-4', 'FLT-5', 'FLT-10', 'FLT-11', 'FLT-12'];
    const GROUPS = {
      'GET /projects/FLT/epics?limit=20': ok(EPICS),
      'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([]),
      'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
      'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page(list('FLT-1')),
    };
    /** What reads every list again without waiting for Show more: a refused move, a refused sprint change, a refused epic move (each inside or beside the move queue). */
    const REFUSALS = {
      move: {
        routes: { [ORDER]: refused(409, 'sprint_ended') },
        view: 'one' as const,
        act: (store: BacklogStore) => store.place(['FLT-1'], 15, { at: 'top' }),
      },
      'sprint change': {
        routes: { 'PATCH /projects/FLT/sprints/15': refused(409, 'version_conflict') },
        view: 'one' as const,
        act: (store: BacklogStore) => store.changeSprint(15, { name: 'Pilot' }),
      },
      'epic move': {
        routes: { ...GROUPS, [ORDER]: refused(409, 'status_changed') },
        view: 'grouped' as const,
        act: (store: BacklogStore) => store.moveEpic('FLT-212', { before: 'FLT-180' }),
      },
    };
    const asked = (path: string) =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.filter(([input]) => input === `/api/v1${path.slice(4)}`).length;

    it.each(Object.keys(REFUSALS) as (keyof typeof REFUSALS)[])(
      'keeps a page on its way that answers while a refused %s’s read reads the list on by the pages it counted, and counts it',
      async (name) => {
        const { routes, view, act } = REFUSALS[name];
        const [on, last] = [gate(), gate()];
        let reads = 0;
        // Show more's first read of the second page answers at once; the read again's, reading the list on by it, waits.
        const held = {
          get [S14_NEXT]() {
            return reads++ === 0 ? Promise.resolve() : on.promise;
          },
          [S14_LAST]: last.promise,
        };
        const { store, keys } = setup({ ...routes, ...PAGES }, held);
        await store.load('FLT', { view });
        expect(await store.more(14)).toBe(true);
        const more = store.more(14);
        const done = act(store);
        await vi.waitFor(() => expect(reads).toBe(2));
        last.open();
        expect(await more).toBe(true);
        expect(keys(14)).toEqual(ALL);
        on.open();
        expect((await done).ok).toBe(false);
        expect(keys(14)).toEqual(ALL);
        await store.reread(async (change) => change());
        expect(keys(14)).toEqual(ALL);
      },
    );

    it('leaves out of a list it keeps a row the read found in another list (moved meanwhile)', async () => {
      const [on, last] = [gate(), gate()];
      let reads = 0;
      const held = {
        get [S14_NEXT]() {
          return reads++ === 0 ? Promise.resolve() : on.promise;
        },
        [S14_LAST]: last.promise,
      };
      const { store, keys } = setup(
        {
          ...REFUSALS.move.routes,
          ...PAGES,
          // Another person moved FLT-10 to the backlog: the refusal's read finds it there.
          [BACKLOG]: [
            page(list('FLT-1', 'FLT-2', 'FLT-3')),
            page(list('FLT-1', 'FLT-2', 'FLT-3', 'FLT-10')),
          ],
        },
        held,
      );
      await store.load('FLT');
      expect(await store.more(14)).toBe(true);
      const more = store.more(14);
      const done = REFUSALS.move.act(store);
      await vi.waitFor(() => expect(reads).toBe(2));
      last.open();
      expect(await more).toBe(true);
      on.open();
      expect((await done).ok).toBe(false);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-10']);
      expect(keys(14)).toEqual(['FLT-4', 'FLT-5', 'FLT-11', 'FLT-12']);
    });

    it.each([...(Object.keys(REFUSALS) as (keyof typeof REFUSALS)[]), 'early end' as const])(
      'reads a page pressed while a %s’s read is on its way after it, on from the lists it shows',
      async (name) => {
        const early = name === 'early end';
        const { routes, view, act } = early
          ? {
              routes: { 'POST /projects/FLT/sprints/15/end': ok(SPRINTS) },
              view: 'one' as const,
              act: (store: BacklogStore) => store.endSprint(15),
            }
          : REFUSALS[name];
        const read = gate();
        let reads = 0;
        // The read again's read of sprint 14 waits: on by the page Show more brought (a refusal's), or its first page (an early end's, which reads first pages only).
        const path = early ? SPRINT_14 : S14_NEXT;
        const held = {
          get [path]() {
            return reads++ === 0 ? Promise.resolve() : read.promise;
          },
        };
        const { store, keys } = setup({ ...routes, ...PAGES }, held);
        await store.load('FLT', { view });
        expect(await store.more(14)).toBe(true);
        const done = act(store);
        await vi.waitFor(() => expect(reads).toBe(2));
        const more = store.more(14);
        await new Promise((resolve) => setTimeout(resolve));
        // It waits for the read again: nothing is asked by the lists that read replaces.
        expect(asked(S14_LAST)).toBe(0);
        read.open();
        await done;
        expect(await more).toBe(true);
        expect(keys(14)).toEqual(early ? ['FLT-4', 'FLT-5', 'FLT-10', 'FLT-11'] : ALL);
      },
    );

    it('drops a page on its way when an early end began, once the end showed every list’s first page', async () => {
      const [read, last] = [gate(), gate()];
      let reads = 0;
      const held = {
        get [SPRINT_14]() {
          return reads++ === 0 ? Promise.resolve() : read.promise;
        },
        [S14_LAST]: last.promise,
      };
      const { store, keys } = setup(
        { 'POST /projects/FLT/sprints/15/end': ok(SPRINTS), ...PAGES },
        held,
      );
      await store.load('FLT');
      expect(await store.more(14)).toBe(true);
      const more = store.more(14);
      const ending = store.endSprint(15);
      await vi.waitFor(() => expect(reads).toBe(2));
      read.open();
      expect(await ending).toEqual({ ok: true });
      last.open();
      // Its page follows a list no longer shown: put under the first page, it would leave a gap.
      expect(await more).toBeNull();
      expect(keys(14)).toEqual(['FLT-4', 'FLT-5']);
      expect(store.cursors().get(14)).toBe('s1');
    });

    it('keeps a page that answers while a sprint change reads a new sprint’s first page (that read keeps every list shown)', async () => {
      const added = {
        ...SPRINTS,
        sprints: [...SPRINTS.sprints, { ...SPRINTS.sprints[1]!, number: 16, name: 'Sprint 16' }],
      };
      const [fresh, last] = [gate(), gate()];
      const S16 = 'GET /projects/FLT/issues?sprint=16&limit=100';
      const { store, keys } = setup(
        { 'PATCH /projects/FLT/sprints/15': ok(added), [S16]: page([]), ...PAGES },
        { [S16]: fresh.promise, [S14_LAST]: last.promise },
      );
      await store.load('FLT');
      expect(await store.more(14)).toBe(true);
      const more = store.more(14);
      const changed = store.changeSprint(15, { name: 'Pilot' });
      await vi.waitFor(() => expect(asked(S16)).toBe(1));
      last.open();
      expect(await more).toBe(true);
      fresh.open();
      expect(await changed).toEqual({ ok: true });
      expect(keys(14)).toEqual(ALL);
    });
  });

  it('never shows a row of the next page that another list already shows', async () => {
    const { store, keys } = setup({
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': page(list('FLT-4', 'FLT-3')),
    });
    await store.load('FLT');
    await store.more('backlog');
    expect([keys('backlog'), keys(14)]).toEqual([
      ['FLT-1', 'FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-5'],
    ]);
  });

  it('sends nothing for a move to where the block already is', async () => {
    const { store, keys, server } = setup();
    await store.load('FLT');
    const before = store.lists();
    expect(await store.place(['FLT-2'], 'backlog', { after: 'FLT-1' })).toEqual({ ok: true });
    expect(await store.place(['FLT-1'], 'backlog', { at: 'top' })).toEqual({ ok: true });
    expect(server.calls.some((call) => call.method === 'POST')).toBe(false);
    expect(store.lists()).toBe(before);
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });

  it('answers dropped for a move of a list no longer shown', async () => {
    const held = gate();
    const { store, keys } = setup(
      {
        [ORDER]: refused(409, 'sprint_ended'),
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB', name: 'Harbour' }),
        'GET /projects/HRB/sprints': ok({ ...SPRINTS, sprints: [] }),
        'GET /projects/HRB/issues?sprint=backlog': page(list('HRB-1')),
      },
      { [ORDER]: held.promise },
    );
    await store.load('FLT');
    const moving = store.place(['FLT-1'], 14, { at: 'top' });
    await store.load('HRB');
    held.open();
    expect(await moving).toEqual({ ok: false, reason: 'dropped' });
    expect(keys('backlog')).toEqual(['HRB-1']);
    // The old project's move is not drawn on the new one's lists.
    expect([...store.lists().keys()]).toEqual(['backlog']);
    expect(store.project()?.key).toBe('HRB');
  });

  describe('undo', () => {
    const MOVE_ID = '019a0000-0000-7000-8000-00000000b001';
    const UNDO = 'POST /projects/FLT/undo';
    const undone = ok({
      key: 'FLT-2',
      status: FLEET.statuses[0],
      resolution: null,
      sprint: null,
      parent: null,
      lastChange: null,
      version: 2,
    });

    it('answers the move a drag of one issue wrote, and none for a block', async () => {
      const { store } = setup({
        [ORDER]: [ok({ issues: [], move: MOVE_ID }), ok({ issues: [], move: null })],
      });
      await store.load('FLT');
      expect(await store.place(['FLT-2'], 14, { at: 'top' })).toEqual({ ok: true, move: MOVE_ID });
      expect(await store.place(['FLT-1', 'FLT-3'], 14, { at: 'top' })).toEqual({ ok: true });
    });

    it('puts the row back at once where it was, and sends only the key and the drag’s own move, after the drag', async () => {
      const held = gate();
      const { store, keys, sent } = setup(
        { [ORDER]: ok({ issues: [], move: MOVE_ID }), [UNDO]: undone },
        { [ORDER]: held.promise },
      );
      await store.load('FLT');
      const drag = store.place(['FLT-2'], 14, { after: 'FLT-4' });
      expect([keys('backlog'), keys(14)]).toEqual([
        ['FLT-1', 'FLT-3'],
        ['FLT-4', 'FLT-2', 'FLT-5'],
      ]);
      // Pressed before the drag's answer: it names the move once the drag is answered.
      const undo = store.undo('FLT-2', 'backlog', { after: 'FLT-1' }, drag);
      expect([keys('backlog'), keys(14)]).toEqual([
        ['FLT-1', 'FLT-2', 'FLT-3'],
        ['FLT-4', 'FLT-5'],
      ]);
      held.open();
      expect(await undo).toEqual({ ok: true });
      expect(sent('POST', '/projects/FLT/undo').map((call) => call.body)).toEqual([
        { key: 'FLT-2', move: MOVE_ID },
      ]);
      expect([keys('backlog'), keys(14)]).toEqual([
        ['FLT-1', 'FLT-2', 'FLT-3'],
        ['FLT-4', 'FLT-5'],
      ]);
      // The sprints' tallies are read again: the issue changed its list twice.
      expect(sent('GET', '/projects/FLT/sprints')).toHaveLength(3);
    });

    it('puts a reorder back at the top', async () => {
      const { store, keys } = setup({
        [ORDER]: ok({ issues: [], move: MOVE_ID }),
        [UNDO]: undone,
      });
      await store.load('FLT');
      const drag = store.place(['FLT-1'], 'backlog', { after: 'FLT-3' });
      expect(keys('backlog')).toEqual(['FLT-2', 'FLT-3', 'FLT-1']);
      expect(await store.undo('FLT-1', 'backlog', { at: 'top' }, drag)).toEqual({ ok: true });
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('sends nothing for a drag that wrote nothing, and reads the lists again', async () => {
      const { store, sent } = setup({ [ORDER]: placed() });
      await store.load('FLT');
      const drag = store.place(['FLT-2'], 14, { at: 'top' });
      expect(await store.undo('FLT-2', 'backlog', { after: 'FLT-1' }, drag)).toEqual({
        ok: false,
        reason: 'unchanged',
      });
      expect(sent('POST', '/projects/FLT/undo')).toHaveLength(0);
      expect(sent('GET', BACKLOG.slice(4))).toHaveLength(2);
    });

    it('rolls a refused Undo back and reads the lists again, and only rolls back one that was not saved', async () => {
      const cases: [Reply, Record<string, unknown>, number][] = [
        [refused(409, 'place_changed'), { reason: 'place' }, 2],
        [
          refused(409, 'sprint_ended', { message: 'Sprint 14 has ended.' }),
          { reason: 'sprint_ended', sprint: 'Sprint 14 has ended.' },
          2,
        ],
        [
          refused(409, 'sprints_off', {
            message: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
          }),
          {
            reason: 'sprints_off',
            sprint: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
          },
          2,
        ],
        [refused(403, 'forbidden'), { reason: 'forbidden' }, 2],
        [refused(500, 'internal'), { reason: 'not_saved' }, 1],
      ];
      for (const [reply, outcome, reads] of cases) {
        const { store, keys, sent } = setup({
          [ORDER]: ok({ issues: [], move: MOVE_ID }),
          [UNDO]: reply,
        });
        await store.load('FLT');
        const drag = store.place(['FLT-2'], 14, { at: 'top' });
        await drag;
        const undo = store.undo('FLT-2', 'backlog', { after: 'FLT-1' }, drag);
        expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
        expect(await undo).toEqual({ ok: false, ...outcome });
        expect(sent('GET', BACKLOG.slice(4))).toHaveLength(reads);
        if (reads === 1) expect(keys(14)).toEqual(['FLT-2', 'FLT-4', 'FLT-5']);
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
      }
    });
  });

  it('adds an issue with the same id after a failure, at the bottom of the backlog when its last page is loaded', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000999',
      key: 'FLT-7',
      title: 'Dark map style',
    });
    const { store, keys, sent } = setup({
      'POST /projects/FLT/issues': ['offline', { status: 201, body: created }],
    });
    await store.load('FLT');
    const failed = await store.add({ title: 'Dark map style' });
    expect(failed.ok).toBe(false);
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    const added = await store.add({ title: 'Dark map style' });
    expect(added.ok && added.data.key).toBe('FLT-7');
    const ids = sent('POST', '/projects/FLT/issues').map(
      (call) => (call.body as { id: string }).id,
    );
    expect(ids[0]).toBe(ids[1]);
    expect(sent('POST', '/projects/FLT/issues').at(-1)?.body).toEqual({
      id: ids[0],
      title: 'Dark map style',
    });
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-7']);
  });

  it('adds an issue without showing it while the backlog has more pages', async () => {
    const created = fleetIssue({ key: 'FLT-7' });
    const { store, keys } = setup({
      [BACKLOG]: page(list('FLT-1'), 'next'),
      'POST /projects/FLT/issues': { status: 201, body: created },
    });
    await store.load('FLT');
    expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
    expect(keys('backlog')).toEqual(['FLT-1']);
  });

  it('reads the project again when an add is refused for the role or an archived project', async () => {
    const { store, sent } = setup({
      'POST /projects/FLT/issues': refused(409, 'project_archived'),
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, archivedAt: '2026-11-21T10:00:00.000Z' })],
    });
    await store.load('FLT');
    await store.add({ title: 'Dark map style' });
    expect(sent('GET', '/projects/FLT').length).toBe(2);
    expect(store.project()?.archivedAt).not.toBeNull();
  });

  it('pages a list with more and appends without repeating rows', async () => {
    const { store, keys } = setup({
      [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': page(list('FLT-2', 'FLT-3')),
      [SPRINT_14]: page(list('FLT-4'), 'c2'),
      'GET /projects/FLT/issues?sprint=14&limit=100&cursor=c2': page(list('FLT-5')),
    });
    await store.load('FLT');
    expect(store.cursors().get('backlog')).toBe('c1');
    const [one, two] = await Promise.all([store.more('backlog'), store.more('backlog')]);
    expect([one, two]).toEqual([true, null]);
    expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    expect(store.cursors().get('backlog')).toBeNull();
    expect(await store.more('backlog')).toBeNull();
    expect(await store.more(14)).toBe(true);
    expect(keys(14)).toEqual(['FLT-4', 'FLT-5']);
  });

  it('answers false for a page that could not be loaded, and keeps the rows', async () => {
    const { store, keys } = setup({
      [BACKLOG]: page(list('FLT-1'), 'c1'),
      'GET /projects/FLT/issues?sprint=backlog&cursor=c1': 'offline',
    });
    await store.load('FLT');
    expect(await store.more('backlog')).toBe(false);
    expect(keys('backlog')).toEqual(['FLT-1']);
    expect(store.cursors().get('backlog')).toBe('c1');
  });

  it('plans, changes and ends a sprint and shows the list the server answers', async () => {
    const planned: SprintList = {
      ...SPRINTS,
      sprints: [
        ...SPRINTS.sprints,
        {
          ...SPRINTS.sprints[1]!,
          number: 16,
          name: 'Sprint 16',
          startDate: '2026-12-11',
          endDate: '2026-12-24',
          version: 1,
        },
      ],
    };
    const renamed: SprintList = {
      ...planned,
      sprints: planned.sprints.map((sprint) =>
        sprint.number === 15 ? { ...sprint, name: 'Pilot', version: 2 } : sprint,
      ),
    };
    const ended: SprintList = {
      ...renamed,
      sprints: renamed.sprints.filter((sprint) => sprint.number !== 14),
      lastEnded: { number: 14, name: 'Sprint 14', endDate: '2026-11-21' },
    };
    const { store, sent, keys } = setup({
      'POST /projects/FLT/sprints': ok(planned),
      'GET /projects/FLT/issues?sprint=16&limit=100': page([]),
      'PATCH /projects/FLT/sprints/15': ok(renamed),
      'POST /projects/FLT/sprints/14/end': ok(ended),
      [SPRINT_15]: [page([]), page(list('FLT-5'))],
    });
    await store.load('FLT');
    expect(await store.planSprint({ weeks: 2 })).toEqual({ ok: true });
    expect(store.sprints()).toEqual(planned);
    expect(sent('POST', '/projects/FLT/sprints')[0]?.body).toEqual({ weeks: 2 });
    expect([...store.lists().keys()]).toEqual(['backlog', 14, 15, 16]);
    expect(await store.changeSprint(15, { name: 'Pilot' })).toEqual({ ok: true });
    expect(sent('PATCH', '/projects/FLT/sprints/15')[0]?.body).toEqual({
      name: 'Pilot',
      version: 1,
    });
    expect(store.sprints()).toEqual(renamed);
    expect(await store.endSprint(14)).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/sprints/14/end')[0]?.body).toEqual({});
    expect(store.sprints()).toEqual(ended);
    // The issues moved on: every list is read again, and the ended sprint's list is gone.
    expect([...store.lists().keys()]).toEqual(['backlog', 15, 16]);
    expect(keys(15)).toEqual(['FLT-5']);
  });

  it('plans one sprint for a double click', async () => {
    const held = gate();
    const { store, sent } = setup(
      { 'POST /projects/FLT/sprints': ok(SPRINTS) },
      { 'POST /projects/FLT/sprints': held.promise },
    );
    await store.load('FLT');
    const first = store.planSprint({});
    const second = store.planSprint({});
    held.open();
    expect(await second).toEqual({ ok: false, reason: 'dropped' });
    expect(await first).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/sprints').length).toBe(1);
  });

  it('answers invalid with the fields of a refused sprint body, and conflict with a stale version', async () => {
    const newer: SprintList = {
      ...SPRINTS,
      sprints: SPRINTS.sprints.map((sprint) =>
        sprint.number === 15 ? { ...sprint, version: 4 } : sprint,
      ),
    };
    const { store, sent } = setup({
      'POST /projects/FLT/sprints': refused(422, 'validation_failed', {
        fields: { startDate: 'too_small' },
      }),
      'PATCH /projects/FLT/sprints/15': refused(409, 'version_conflict', { version: 4 }),
      'GET /projects/FLT/sprints': [ok(SPRINTS), ok(newer)],
    });
    await store.load('FLT');
    expect(await store.planSprint({ startDate: '2026-11-01' })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { startDate: 'too_small' },
    });
    expect(await store.changeSprint(15, { endDate: '2026-12-11' })).toEqual({
      ok: false,
      reason: 'conflict',
      code: 'version_conflict',
    });
    expect(sent('PATCH', '/projects/FLT/sprints/15')[0]?.body).toEqual({
      endDate: '2026-12-11',
      version: 1,
    });
    // The sprints were read again, so the next try sends the newer version.
    expect(store.sprints()).toEqual(newer);
  });

  it.each([
    [
      'sprint_not_active',
      refused(409, 'sprint_not_active'),
      { ok: false, reason: 'conflict', code: 'sprint_not_active' },
    ],
    [
      'too_many_sprints',
      refused(422, 'too_many_sprints'),
      { ok: false, reason: 'conflict', code: 'too_many_sprints' },
    ],
    [
      'sprints_off',
      refused(409, 'sprints_off', {
        message: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      }),
      {
        ok: false,
        reason: 'conflict',
        code: 'sprints_off',
        said: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      },
    ],
    ['forbidden', refused(403, 'forbidden'), { ok: false, reason: 'forbidden' }],
    ['project_archived', refused(409, 'project_archived'), { ok: false, reason: 'archived' }],
    ['a network failure', 'offline' as const, { ok: false, reason: 'not_saved' }],
  ] as const)('maps a refused sprint command: %s', async (_, reply, outcome) => {
    const { store } = setup({ 'POST /projects/FLT/sprints/14/end': reply });
    await store.load('FLT');
    expect(await store.endSprint(14)).toEqual(outcome);
  });

  it('answers dropped for a sprint command answered after another project was loaded', async () => {
    const held = gate();
    const { store } = setup(
      {
        'POST /projects/FLT/sprints': ok(SPRINTS),
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB' }),
        'GET /projects/HRB/sprints': ok({ ...SPRINTS, sprints: [] }),
        'GET /projects/HRB/issues?sprint=backlog': page([]),
      },
      { 'POST /projects/FLT/sprints': held.promise },
    );
    await store.load('FLT');
    const planning = store.planSprint({});
    await store.load('HRB');
    held.open();
    expect(await planning).toEqual({ ok: false, reason: 'dropped' });
    expect(store.sprints()?.sprints).toEqual([]);
  });

  // Epics plan task 3.1: the grouped backlog's lists, each group read on its own (design, "Paging the grouped backlog, exactly" and "The lists in the store").
  describe('grouped by epic', () => {
    const EPICS_PAGE = 'GET /projects/FLT/epics?limit=20';
    const group = (epic: string, limit = 20) =>
      `GET /projects/FLT/issues?sprint=backlog&epic=${epic}&limit=${limit}`;
    const G180 = group('FLT-180');
    const G212 = group('FLT-212');
    const NONE = group('none', 50);
    const UNDO = 'POST /projects/FLT/undo';
    const MOVE_ID = '019a0000-0000-7000-8000-00000000b002';
    const inOffline = (...keys: string[]) =>
      keys.map((key) => backlogItem(key, { parent: OFFLINE }));
    const inHandover = (...keys: string[]) =>
      keys.map((key) => backlogItem(key, { parent: HANDOVER }));
    const GROUPED: Record<string, Reply | readonly Reply[]> = {
      [EPICS_PAGE]: ok(EPICS),
      [G180]: page(inOffline('FLT-1', 'FLT-2')),
      [G212]: page(inHandover('FLT-3')),
      [NONE]: page(list('FLT-6')),
    };
    const counts = (store: BacklogStore) =>
      store.epics()?.items.map((epic) => [epic.key, epic.children]);
    const paths = (server: ReturnType<typeof setup>['server']) =>
      server.calls.map((call) => `${call.method} ${call.path}`);

    it('shows One list in a project with no epic-level type, though grouped was asked for, and says nothing failed', async () => {
      const plain = { ...FLEET, types: FLEET.types.filter((each) => each.level === 'standard') };
      const { store, keys } = setup({ ...GROUPED, 'GET /projects/FLT': ok(plain) });
      await store.load('FLT', { view: 'grouped' });
      expect(store.state()).toBe('ready');
      expect(store.view()).toBe('one');
      expect(store.epicsFailed()).toBe(false);
      expect(store.epics()).toBeNull();
      expect([...store.lists().keys()]).toEqual(['backlog', 14, 15]);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('reads no epics and no group in a project with no epic-level type, though grouped was asked for', async () => {
      const plain = { ...FLEET, types: FLEET.types.filter((each) => each.level === 'standard') };
      const { store, server } = setup({ ...GROUPED, 'GET /projects/FLT': ok(plain) });
      expect(store.epicType()).toBeNull();
      await store.load('FLT', { view: 'grouped' });
      expect(store.epicType()).toBe(false);
      expect(
        paths(server).filter((path) => path.includes('/epics') || path.includes('epic=')),
      ).toEqual([]);
    });

    it('switches between the views quietly: the page stays ready and keeps its lists until the other view has loaded', async () => {
      const { store, server, keys } = setup(GROUPED);
      await store.load('FLT');
      expect(store.view()).toBe('one');
      const states: string[] = [];
      const shown = store.switchView('grouped');
      states.push(store.state());
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
      await shown;
      states.push(store.state());
      expect(states).toEqual(['ready', 'ready']);
      expect(store.view()).toBe('grouped');
      expect(keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      expect(
        server.calls.filter((call) => call.path === '/projects/FLT/epics?limit=20'),
      ).toHaveLength(1);
      await store.switchView('one');
      expect(store.view()).toBe('one');
      expect([...store.lists().keys()]).toEqual(['backlog', 14, 15]);
    });

    it('loads the epics, then each open group\'s first page with "No epic" last, beside today\'s project and sprint reads', async () => {
      const { store, server, keys } = setup(GROUPED);
      await store.load('FLT', { view: 'grouped' });
      expect(paths(server)).toEqual([
        'GET /projects/FLT',
        'GET /projects/FLT/sprints',
        LINES,
        EPICS_PAGE,
        G180,
        G212,
        NONE,
        SPRINT_14,
        SPRINT_15,
      ]);
      expect(store.state()).toBe('ready');
      expect(store.view()).toBe('grouped');
      expect(store.epics()).toEqual(EPICS);
      expect([...store.lists().keys()]).toEqual([
        'epic:FLT-180',
        'epic:FLT-212',
        'epic:none',
        14,
        15,
      ]);
      expect([keys('epic:FLT-180'), keys('epic:FLT-212'), keys('epic:none')]).toEqual([
        ['FLT-1', 'FLT-2'],
        ['FLT-3'],
        ['FLT-6'],
      ]);
    });

    it('sends at most 22 epics and group requests for a load, whatever the number of epics, none for a closed fold, and 21 more for the next epics', async () => {
      const epics = (from: number, count: number) =>
        Array.from({ length: count }, (_, i) => ({ ...EPICS.items[0]!, key: `FLT-${from + i}` }));
      const groups = Object.fromEntries(
        Array.from({ length: 30 }, (_, i) => [group(`FLT-${300 + i}`), page([])]),
      );
      const routes = {
        ...groups,
        [EPICS_PAGE]: ok({ items: epics(300, 20), nextCursor: 'e1' } satisfies EpicList),
        'GET /projects/FLT/epics?limit=20&cursor=e1': ok({
          items: epics(320, 10),
          nextCursor: null,
        } satisfies EpicList),
        [NONE]: page([]),
      };
      const grouping = (server: ReturnType<typeof setup>['server']) =>
        paths(server).filter((path) => /\/epics|epic=/.test(path));
      const open = setup(routes);
      await open.store.load('FLT', { view: 'grouped' });
      expect(grouping(open.server)).toHaveLength(22);
      expect(grouping(open.server).at(-1)).toBe(NONE);
      expect(await open.store.moreEpics()).toBe(true);
      expect(grouping(open.server)).toHaveLength(22 + 11);
      expect(open.store.epics()?.items).toHaveLength(30);
      expect(open.store.lists().has('epic:FLT-329')).toBe(true);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const folded = setup(routes);
      await folded.store.load('FLT', { view: 'grouped', closed: ['epic:FLT-301', 'epic:none'] });
      expect(grouping(folded.server)).toHaveLength(20);
      expect(grouping(folded.server)).not.toContain(group('FLT-301'));
      expect(folded.store.lists().has('epic:FLT-301')).toBe(false);
      // Opened, a fold reads its first page; closed again, it keeps what it has and sends nothing.
      expect(await folded.store.unfold('epic:FLT-301')).toBe(true);
      expect(folded.store.lists().has('epic:FLT-301')).toBe(true);
      folded.store.fold('epic:FLT-301');
      expect(await folded.store.unfold('epic:FLT-301')).toBeNull();
      expect(grouping(folded.server)).toHaveLength(21);
    });

    /** Holds every request for "No epic", the last group a read asks for, until `open`; `reached` once one was asked. */
    function holdNoEpic(server: ReturnType<typeof setup>['server']) {
      const held = gate();
      const state = { reached: false, open: held.open };
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('epic=none')) {
          state.reached = true;
          await held.promise;
        }
        return server.fetch(input, init);
      });
      return state;
    }

    it('keeps a fold opened while a live read was on its way, with the rows it read (night CI 2026-12-11)', async () => {
      const { store, server, keys } = setup(GROUPED);
      await store.load('FLT', { view: 'grouped', closed: ['epic:FLT-212'] });
      const held = holdNoEpic(server);
      const live = store.reread(async (change) => change());
      await vi.waitFor(() => expect(held.reached).toBe(true));
      expect(await store.unfold('epic:FLT-212')).toBe(true);
      held.open();
      await live;
      expect(keys('epic:FLT-212')).toEqual(['FLT-3']);
    });

    it('reads a fold closed and opened again while a live read was on its way, so it does not keep the rows it had before it closed (review 2026-12-12)', async () => {
      const { store, server, keys } = setup({
        ...GROUPED,
        [G212]: [page(inHandover('FLT-3')), page(inHandover('FLT-3', 'FLT-7'))],
      });
      await store.load('FLT', { view: 'grouped' });
      store.fold('epic:FLT-212');
      const held = holdNoEpic(server);
      const live = store.reread(async (change) => change());
      await vi.waitFor(() => expect(held.reached).toBe(true));
      const opened = store.unfold('epic:FLT-212');
      held.open();
      await live;
      expect(await opened).toBe(true);
      expect(keys('epic:FLT-212')).toEqual(['FLT-3', 'FLT-7']);
    });

    it('keeps the place of an epic moved while a live read was on its way (night CI 2026-12-11)', async () => {
      const { store, server } = setup({ ...GROUPED, [ORDER]: placed() });
      await store.load('FLT', { view: 'grouped' });
      const held = holdNoEpic(server);
      const live = store.reread(async (change) => change());
      await vi.waitFor(() => expect(held.reached).toBe(true));
      const moved = store.moveEpic('FLT-212', { before: 'FLT-180' });
      held.open();
      await live;
      expect(store.epics()?.items.map((epic) => epic.key)).toEqual(['FLT-212', 'FLT-180']);
      expect(await moved).toEqual({ ok: true });
    });

    /** Three epics, FLT-180, FLT-212 and FLT-300, in that order, and the order another person left after them. */
    const third = { ...EPICS.items[0]!, key: 'FLT-300' };
    const THREE = { ...EPICS, items: [...EPICS.items, third] };
    const keysOf = (store: BacklogStore) => store.epics()?.items.map((epic) => epic.key);
    const order = (...keys: string[]) =>
      ok({ ...THREE, items: keys.map((key) => THREE.items.find((epic) => epic.key === key)!) });

    it('shows another person’s epic order under an epic moved while a live read was on its way, with only the own move on top (review 2026-12-12)', async () => {
      const { store, server } = setup({
        ...GROUPED,
        [EPICS_PAGE]: [
          order('FLT-180', 'FLT-212', 'FLT-300'),
          order('FLT-212', 'FLT-180', 'FLT-300'),
        ],
        [group('FLT-300')]: page([]),
        [ORDER]: placed(),
      });
      await store.load('FLT', { view: 'grouped' });
      const held = holdNoEpic(server);
      const live = store.reread(async (change) => change());
      await vi.waitFor(() => expect(held.reached).toBe(true));
      const moved = store.moveEpic('FLT-300', { before: 'FLT-180' });
      held.open();
      await live;
      expect(keysOf(store)).toEqual(['FLT-212', 'FLT-300', 'FLT-180']);
      expect(await moved).toEqual({ ok: true });
    });

    it('does not keep a refused epic move in place when another was made during the read its refusal asked for (review 2026-12-12)', async () => {
      const { store, server } = setup({
        ...GROUPED,
        [EPICS_PAGE]: order('FLT-180', 'FLT-212', 'FLT-300'),
        [group('FLT-300')]: page([]),
        [ORDER]: [refused(409, 'status_changed'), placed()],
      });
      await store.load('FLT', { view: 'grouped' });
      const held = holdNoEpic(server);
      const first = store.moveEpic('FLT-300', { before: 'FLT-180' });
      await vi.waitFor(() => expect(held.reached).toBe(true));
      const second = store.moveEpic('FLT-212', { before: 'FLT-180' });
      held.open();
      expect((await first).ok).toBe(false);
      expect(keysOf(store)).toEqual(['FLT-212', 'FLT-180', 'FLT-300']);
      expect(await second).toEqual({ ok: true });
    });

    it('keeps an epic moved and saved while a read that does not wait for it was on its way (review 2026-12-12)', async () => {
      const { store, server } = setup({
        ...GROUPED,
        [EPICS_PAGE]: order('FLT-180', 'FLT-212', 'FLT-300'),
        [group('FLT-300')]: page([]),
        [ORDER]: placed(),
      });
      await store.load('FLT', { view: 'grouped' });
      const held = holdNoEpic(server);
      const read = store.refresh();
      await vi.waitFor(() => expect(held.reached).toBe(true));
      expect(await store.moveEpic('FLT-300', { before: 'FLT-180' })).toEqual({ ok: true });
      held.open();
      await read;
      expect(keysOf(store)).toEqual(['FLT-300', 'FLT-180', 'FLT-212']);
    });

    it("continues a group's own cursor fifty at a time", async () => {
      const { store, keys, sent } = setup({
        ...GROUPED,
        [G180]: page(inOffline('FLT-1'), 'g1'),
        [`${G180.replace('limit=20', 'limit=50')}&cursor=g1`]: page(inOffline('FLT-2')),
      });
      await store.load('FLT', { view: 'grouped' });
      expect(store.cursors().get('epic:FLT-180')).toBe('g1');
      expect(await store.more('epic:FLT-180')).toBe(true);
      expect(
        sent('GET', '/projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=50&cursor=g1'),
      ).toHaveLength(1);
      expect(keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      expect(store.cursors().get('epic:FLT-180')).toBeNull();
    });

    it('sends the epic and the place in one request for a drop between rows of another group, and moves the row with its epic', async () => {
      const held = gate();
      const { store, keys, sent } = setup(
        { ...GROUPED, [ORDER]: ok({ issues: [], move: MOVE_ID }) },
        { [ORDER]: held.promise },
      );
      await store.load('FLT', { view: 'grouped' });
      const moving = store.place(['FLT-1'], 'epic:FLT-212', { before: 'FLT-3' });
      expect([keys('epic:FLT-180'), keys('epic:FLT-212')]).toEqual([['FLT-2'], ['FLT-1', 'FLT-3']]);
      expect(store.lists().get('epic:FLT-212')?.[0]?.parent).toEqual(HANDOVER);
      held.open();
      expect(await moving).toEqual({ ok: true, move: MOVE_ID });
      expect(sent('POST', '/projects/FLT/order').map((call) => call.body)).toEqual([
        { keys: ['FLT-1'], sprint: null, before: 'FLT-3', parent: 'FLT-212' },
      ]);
      // Inside its own group no epic is sent, and leaving for "No epic" sends none.
      await store.place(['FLT-3'], 'epic:FLT-212', { before: 'FLT-1' });
      await store.place(['FLT-3'], 'epic:none', { after: 'FLT-6' });
      expect(
        sent('POST', '/projects/FLT/order')
          .slice(1)
          .map((call) => call.body),
      ).toEqual([
        { keys: ['FLT-3'], sprint: null, before: 'FLT-1' },
        { keys: ['FLT-3'], sprint: null, after: 'FLT-6', parent: null },
      ]);
      expect(store.lists().get('epic:none')?.at(-1)?.parent).toBeNull();
    });

    it('takes a row that joins by keeping its place out of sight, then reads the joined group back and shows the row where the answer puts it', async () => {
      const held = gate();
      const readBack = group('FLT-212', 2);
      const { store, keys, sent } = setup(
        {
          ...GROUPED,
          [ORDER]: ok({ issues: [], move: MOVE_ID }),
          [readBack]: page([backlogItem('FLT-1', { parent: HANDOVER }), ...inHandover('FLT-3')]),
        },
        { [ORDER]: held.promise },
      );
      await store.load('FLT', { view: 'grouped' });
      const moving = store.place(['FLT-1'], 'epic:FLT-212', {});
      // Not at the group's top for convenience, nor at its foot: nowhere until the answer says where.
      expect([keys('epic:FLT-180'), keys('epic:FLT-212')]).toEqual([['FLT-2'], ['FLT-3']]);
      held.open();
      expect(await moving).toEqual({ ok: true, move: MOVE_ID });
      expect(sent('POST', '/projects/FLT/order')[0]?.body).toEqual({
        keys: ['FLT-1'],
        sprint: null,
        parent: 'FLT-212',
      });
      // The group had all its rows: one more than it showed is read, from the top.
      expect(sent('GET', readBack.slice(4))).toHaveLength(1);
      expect([keys('epic:FLT-180'), keys('epic:FLT-212')]).toEqual([['FLT-2'], ['FLT-1', 'FLT-3']]);
    });

    it('leaves a joined row out of a group whose loaded rows end before its place, and continues from the answer’s cursor', async () => {
      const readBack = group('FLT-212', 1);
      const { store, keys } = setup({
        ...GROUPED,
        [G212]: page(inHandover('FLT-3'), 'g2'),
        [ORDER]: ok({ issues: [], move: MOVE_ID }),
        [readBack]: page(inHandover('FLT-3'), 'g3'),
      });
      await store.load('FLT', { view: 'grouped' });
      expect(await store.place(['FLT-1'], 'epic:FLT-212', {})).toEqual({ ok: true, move: MOVE_ID });
      expect([keys('epic:FLT-180'), keys('epic:FLT-212')]).toEqual([['FLT-2'], ['FLT-3']]);
      expect(store.cursors().get('epic:FLT-212')).toBe('g3');
      // A closed fold keeps its place too and reads nothing back.
      store.fold('epic:FLT-180');
      expect(await store.place(['FLT-3'], 'epic:FLT-180', {})).toEqual({ ok: true, move: MOVE_ID });
      expect(keys('epic:FLT-212')).toEqual([]);
    });

    it('adjusts the counts of the epic left and the epic joined after an answered move and after its Undo, and of none for a reorder', async () => {
      const { store } = setup({
        ...GROUPED,
        [ORDER]: ok({ issues: [], move: MOVE_ID }),
        [UNDO]: ok({
          key: 'FLT-1',
          status: FLEET.statuses[0],
          resolution: null,
          sprint: null,
          parent: OFFLINE,
          lastChange: null,
          version: 2,
        }),
      });
      await store.load('FLT', { view: 'grouped' });
      const before = counts(store);
      await store.place(['FLT-2'], 'epic:FLT-180', { at: 'top' });
      expect(counts(store)).toEqual(before);
      const drag = store.place(['FLT-1'], 'epic:FLT-212', { before: 'FLT-3' });
      // Shown at once, counted once the server agreed.
      expect(counts(store)).toEqual(before);
      await drag;
      expect(counts(store)).toEqual([
        ['FLT-180', { todo: 1, inProgress: 1, done: 0 }],
        ['FLT-212', { todo: 3, inProgress: 1, done: 0 }],
      ]);
      expect(await store.undo('FLT-1', 'epic:FLT-180', { at: 'top' }, drag)).toEqual({ ok: true });
      expect(counts(store)).toEqual(before);
    });

    it('puts a row dropped on a closed group back at its place on Undo, with its epic and both counts, before any read', async () => {
      const held = gate();
      const { store, keys, server } = setup(
        {
          ...GROUPED,
          [ORDER]: ok({ issues: [], move: MOVE_ID }),
          [UNDO]: ok({
            key: 'FLT-2',
            status: FLEET.statuses[0],
            resolution: null,
            sprint: null,
            parent: OFFLINE,
            lastChange: null,
            version: 2,
          }),
        },
        { [UNDO]: held.promise },
      );
      await store.load('FLT', { view: 'grouped', closed: ['epic:FLT-212'] });
      const before = counts(store);
      const drag = store.place(['FLT-2'], 'epic:FLT-212', {});
      await drag;
      expect(keys('epic:FLT-180')).toEqual(['FLT-1']);
      const lists = () =>
        server.calls.filter((call) => call.method === 'GET' && call.path.includes('/issues'));
      const reads = lists().length;
      const undone = store.undo('FLT-2', 'epic:FLT-180', { after: 'FLT-1' }, drag);
      // At once, as the drag left it but with the epic it had.
      expect(keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      expect(store.lists().get('epic:FLT-180')?.[1]?.parent).toEqual(OFFLINE);
      held.open();
      expect(await undone).toEqual({ ok: true });
      expect(keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      expect(counts(store)).toEqual(before);
      // No list is read again for it (only the sprints' tallies, as after every Undo).
      expect(lists()).toHaveLength(reads);
    });

    it('passes on the sentence of an Undo refused because the epic is gone', async () => {
      const { store } = setup({
        ...GROUPED,
        [ORDER]: ok({ issues: [], move: MOVE_ID }),
        [UNDO]: refused(409, 'epic_gone', {
          message: 'FLT-180 was deleted or is no longer an epic.',
        }),
      });
      await store.load('FLT', { view: 'grouped' });
      const drag = store.place(['FLT-1'], 'epic:FLT-212', { before: 'FLT-3' });
      expect(await store.undo('FLT-1', 'epic:FLT-180', { at: 'top' }, drag)).toEqual({
        ok: false,
        reason: 'epic_gone',
        epic: 'FLT-180 was deleted or is no longer an epic.',
      });
    });

    it('shows a created issue in "No epic" only while its last page is loaded', async () => {
      const created = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-7' });
      const shown = setup({
        ...GROUPED,
        'POST /projects/FLT/issues': { status: 201, body: created },
      });
      await shown.store.load('FLT', { view: 'grouped' });
      expect((await shown.store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(shown.keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
      expect(shown.keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const paged = setup({
        ...GROUPED,
        [NONE]: page(list('FLT-6'), 'n1'),
        'POST /projects/FLT/issues': { status: 201, body: created },
      });
      await paged.store.load('FLT', { view: 'grouped' });
      expect((await paged.store.add({ title: 'Dark map style' })).ok).toBe(true);
      expect(paged.keys('epic:none')).toEqual(['FLT-6']);
    });

    it('falls back to One list when the epics do not load, and says so', async () => {
      const { store, server, keys } = setup({ ...GROUPED, [EPICS_PAGE]: refused(500, 'internal') });
      await store.load('FLT', { view: 'grouped' });
      expect(paths(server)).toContain(BACKLOG);
      expect(store.state()).toBe('ready');
      expect(store.view()).toBe('one');
      expect(store.epicsFailed()).toBe(true);
      expect([...store.lists().keys()]).toEqual(['backlog', 14, 15]);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('marks a group that did not load, keeps the others, and loads it on Try again', async () => {
      const { store, keys } = setup({
        ...GROUPED,
        [G212]: ['offline', page(inHandover('FLT-3'))],
      });
      await store.load('FLT', { view: 'grouped' });
      expect(store.state()).toBe('ready');
      expect([...store.failedGroups()]).toEqual(['epic:FLT-212']);
      expect(store.lists().has('epic:FLT-212')).toBe(false);
      expect(keys('epic:FLT-180')).toEqual(['FLT-1', 'FLT-2']);
      expect(await store.retry('epic:FLT-212')).toBe(true);
      expect([...store.failedGroups()]).toEqual([]);
      expect(keys('epic:FLT-212')).toEqual(['FLT-3']);
    });

    describe('a row added while one group was read (flaky-lists, 2026-12-13)', () => {
      const created = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-7' });
      const ADD = { 'POST /projects/FLT/issues': { status: 201, body: created } };

      it('keeps it over a group’s Try again that began before the add answered', async () => {
        const held: Record<string, Promise<void>> = {};
        const { store, keys } = setup({ ...GROUPED, ...ADD }, held);
        await store.load('FLT', { view: 'grouped' });
        const read = gate();
        held[NONE] = read.promise;
        const retried = store.retry('epic:none');
        await new Promise((resolve) => setTimeout(resolve));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
        read.open();
        expect(await retried).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
      });

      it('keeps it over a group’s Try again that answers after a full read that began after the add (minors line 183)', async () => {
        const read = gate();
        let reached = false;
        let reads = 0;
        // The Try again's read (the second) waits; the full read after the add goes by it.
        const held = {
          get [NONE]() {
            if (++reads !== 2) return Promise.resolve();
            reached = true;
            return read.promise;
          },
        };
        const added = backlogItem('FLT-7', { id: created.id });
        const { store, keys } = setup(
          {
            ...GROUPED,
            ...ADD,
            [NONE]: [page(list('FLT-6')), page([...list('FLT-6'), added]), page(list('FLT-6'))],
          },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        const retried = store.retry('epic:none');
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        await store.reread(async (change) => change());
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
        read.open();
        expect(await retried).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
      });

      it('keeps it in a group that was not on screen when it answered, over a failed group’s Try again on its way (minors line 147)', async () => {
        const read = gate();
        let reached = false;
        let reads = 0;
        const held = {
          get [NONE]() {
            if (++reads !== 2) return Promise.resolve();
            reached = true;
            return read.promise;
          },
        };
        const { store, keys } = setup(
          { ...GROUPED, ...ADD, [NONE]: ['offline', page(list('FLT-6'))] },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        expect(store.failedGroups().has('epic:none')).toBe(true);
        const retried = store.retry('epic:none');
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        read.open();
        expect(await retried).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
      });

      it('keeps it in the group of an epic Show more epics brought, over that group’s read on its way (minors line 147)', async () => {
        const read = gate();
        let reached = false;
        const held = {
          get [G212]() {
            reached = true;
            return read.promise;
          },
        };
        const { store, keys } = setup(
          {
            ...GROUPED,
            [EPICS_PAGE]: ok({ items: [EPICS.items[0]], nextCursor: 'e1' }),
            'GET /projects/FLT/epics?limit=20&cursor=e1': ok({
              items: [EPICS.items[1]],
              nextCursor: null,
            }),
            'POST /projects/FLT/issues': {
              status: 201,
              body: {
                ...created,
                parentId: '019aa0c0-0000-7000-8000-000000000212',
                parent: HANDOVER,
              },
            },
          },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        const more = store.moreEpics();
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        read.open();
        expect(await more).toBe(true);
        expect(keys('epic:FLT-212')).toEqual(['FLT-3', 'FLT-7']);
      });

      it('leaves it where the person moved it during a group’s Try again, not in the group as well', async () => {
        const held: Record<string, Promise<void>> = {};
        const { store, keys } = setup({ ...GROUPED, ...ADD, [ORDER]: placed('FLT-7') }, held);
        await store.load('FLT', { view: 'grouped' });
        const read = gate();
        held[NONE] = read.promise;
        const retried = store.retry('epic:none');
        await new Promise((resolve) => setTimeout(resolve));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        expect(await store.place(['FLT-7'], 15, { at: 'top' })).toEqual({ ok: true });
        read.open();
        expect(await retried).toBe(true);
        expect([keys('epic:none'), keys(15)]).toEqual([['FLT-6'], ['FLT-7']]);
      });

      it('keeps it over a joined group read back that began before the add answered', async () => {
        const back = gate();
        let reached = false;
        const readBack = group('none', 2);
        const held = {
          get [readBack]() {
            reached = true;
            return back.promise;
          },
        };
        const { store, keys } = setup(
          {
            ...GROUPED,
            ...ADD,
            [ORDER]: ok({ issues: [], move: MOVE_ID }),
            [readBack]: page([backlogItem('FLT-1'), ...list('FLT-6')]),
          },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        const moving = store.place(['FLT-1'], 'epic:none', {});
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        back.open();
        expect(await moving).toEqual({ ok: true, move: MOVE_ID });
        expect(keys('epic:none')).toEqual(['FLT-1', 'FLT-6', 'FLT-7']);
      });

      it('keeps it over a live read that began before the add, when a Try again began and answered after it', async () => {
        const read = gate();
        let live: Promise<void> | null = null;
        let reached = false;
        const held = {
          get [G180]() {
            if (!live) return Promise.resolve();
            reached = true;
            return read.promise;
          },
        };
        // The live read's answer, which began before the add, does not hold the row; the Try again's, after it, does.
        const added = backlogItem('FLT-7', { id: created.id });
        const { store, keys } = setup(
          {
            ...GROUPED,
            ...ADD,
            [NONE]: [page(list('FLT-6')), page(list('FLT-6')), page([...list('FLT-6'), added])],
          },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        live = store.reread(async (change) => change());
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        expect(await store.retry('epic:none')).toBe(true);
        read.open();
        await live;
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
      });

      /** The lists that show `key`: a row stands in one. */
      const holders = (store: BacklogStore, key: string) =>
        [...store.lists()]
          .filter(([, rows]) => rows.some((row) => row.key === key))
          .map(([id]) => id);
      /** The preview gives the row the Depot handover epic: patched in place, where it stands until the pane closes and the page reads again (issue preview design). */
      const toHandover = (store: BacklogStore) =>
        store.patch({
          ...created,
          parentId: '019aa0c0-0000-7000-8000-000000000212',
          parent: HANDOVER,
        });

      it('shows it once, where it stands, when the pane gave it another epic during a failed group’s Try again (review B1)', async () => {
        const read = gate();
        let reached = false;
        let reads = 0;
        const held = {
          get [G212]() {
            if (++reads !== 2) return Promise.resolve();
            reached = true;
            return read.promise;
          },
        };
        const { store, keys } = setup(
          { ...GROUPED, ...ADD, [G212]: ['offline', page(inHandover('FLT-3'))] },
          held,
        );
        await store.load('FLT', { view: 'grouped' });
        expect(store.failedGroups().has('epic:FLT-212')).toBe(true);
        const retried = store.retry('epic:FLT-212');
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
        toHandover(store);
        read.open();
        expect(await retried).toBe(true);
        expect(holders(store, 'FLT-7')).toEqual(['epic:none']);
        expect(keys('epic:FLT-212')).toEqual(['FLT-3']);
      });

      it('keeps it where it stands when the pane gave it the epic of a folded group during a read again (review m10)', async () => {
        const read = gate();
        let reached = false;
        let reads = 0;
        const held = {
          get [NONE]() {
            if (++reads !== 2) return Promise.resolve();
            reached = true;
            return read.promise;
          },
        };
        const { store, keys } = setup({ ...GROUPED, ...ADD }, held);
        await store.load('FLT', { view: 'grouped', closed: ['epic:FLT-212'] });
        const live = store.reread(async (change) => change());
        await vi.waitFor(() => expect(reached).toBe(true));
        expect((await store.add({ title: 'Dark map style' })).ok).toBe(true);
        expect(keys('epic:none')).toEqual(['FLT-6', 'FLT-7']);
        toHandover(store);
        read.open();
        await live;
        expect(holders(store, 'FLT-7')).toEqual(['epic:none']);
      });
    });

    it('reads the groups again, not One list, after a refused move', async () => {
      const { store, sent } = setup({ ...GROUPED, [ORDER]: refused(409, 'sprint_ended') });
      await store.load('FLT', { view: 'grouped' });
      expect(await store.place(['FLT-1'], 15, { at: 'top' })).toEqual({
        ok: false,
        reason: 'gone',
      });
      expect(sent('GET', G180.slice(4))).toHaveLength(2);
      expect(sent('GET', BACKLOG.slice(4))).toHaveLength(0);
      expect(store.view()).toBe('grouped');
    });
  });

  describe('under a filter', () => {
    const MOVE_ID = '019a0000-0000-7000-8000-00000000b002';
    const filtered = (more: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...more });
    /** Type Bug, assigned to me, the epic FLT-180: and a status and a sprint, which the backlog never sends. */
    const BUGS = filtered({
      type: ['Bug'],
      assignee: ['me'],
      epic: ['FLT-180'],
      status: ['Done'],
      sprint: ['15'],
    });
    const Q = 'type=Bug&assignee=me&epic=FLT-180';
    const F_BACKLOG = `GET /projects/FLT/issues?sprint=backlog&${Q}`;
    const F_14 = `GET /projects/FLT/issues?sprint=14&${Q}&limit=100`;
    const F_15 = `GET /projects/FLT/issues?sprint=15&${Q}&limit=100`;
    const FILTERED: Record<string, Reply | readonly Reply[]> = {
      [F_BACKLOG]: page(list('FLT-2')),
      [F_14]: page(list('FLT-5')),
      [F_15]: page([]),
    };
    const group = (epic: string, rest = 'type=Bug&assignee=me', limit = 20) =>
      `GET /projects/FLT/issues?sprint=backlog&epic=${epic}&${rest}&limit=${limit}`;
    const inOffline = (...keys: string[]) =>
      keys.map((key) => backlogItem(key, { parent: OFFLINE }));
    const paths = (server: ReturnType<typeof setup>['server']) =>
      server.calls.map((call) => `${call.method} ${call.path}`);
    const reads = (server: ReturnType<typeof setup>['server']) =>
      paths(server).filter((path) => path.startsWith('GET') && /\/issues|\/epics/.test(path));
    /** Whether `GET path` was asked for, answered or still held. */
    const asked = (path: string) =>
      vi.mocked(globalThis.fetch).mock.calls.filter(([input]) => input === `/api/v1${path}`).length;

    it("adds the filter to One list's and each planned sprint's read, in the address's key order, without status or sprint", async () => {
      const { store, server, keys } = setup(FILTERED);
      await store.load('FLT', { filters: BUGS });
      expect(reads(server)).toEqual([F_BACKLOG, F_14, F_15]);
      expect([keys('backlog'), keys(14), keys(15)]).toEqual([['FLT-2'], ['FLT-5'], []]);
      expect(store.shown()).toEqual({ ...BUGS, status: [], sprint: [] });
    });

    it('reads every list unfiltered, word for word as today, with no filter', async () => {
      const { store, server } = setup();
      await store.load('FLT', { filters: NO_FILTERS });
      expect(reads(server)).toEqual([BACKLOG, SPRINT_14, SPRINT_15]);
      expect(store.shownRevision()).toBe(0);
    });

    it('asks the epics list for the epics of the filter, and each group for its own epic with the rest of the filter', async () => {
      const both = filtered({ type: ['Bug'], assignee: ['me'], epic: ['FLT-180', 'none'] });
      const { store, server, keys } = setup({
        'GET /projects/FLT/epics?limit=20&epic=FLT-180&epic=none': ok({
          items: [EPICS.items[0]],
          nextCursor: null,
        }),
        [group('FLT-180')]: page(inOffline('FLT-1')),
        [group('none', 'type=Bug&assignee=me', 50)]: page(list('FLT-6')),
        'GET /projects/FLT/issues?sprint=14&type=Bug&assignee=me&epic=FLT-180&epic=none&limit=100':
          page([]),
        'GET /projects/FLT/issues?sprint=15&type=Bug&assignee=me&epic=FLT-180&epic=none&limit=100':
          page([]),
      });
      await store.load('FLT', { view: 'grouped', filters: both });
      expect(reads(server).slice(0, 3)).toEqual([
        'GET /projects/FLT/epics?limit=20&epic=FLT-180&epic=none',
        group('FLT-180'),
        group('none', 'type=Bug&assignee=me', 50),
      ]);
      // The groups are the answered epics in their order, then "No epic" as `none` was asked for.
      expect([...store.lists().keys()]).toEqual(['epic:FLT-180', 'epic:none', 14, 15]);
      expect([keys('epic:FLT-180'), keys('epic:none')]).toEqual([['FLT-1'], ['FLT-6']]);
    });

    it('shows no group for an Epic filter of only keys the epics list does not answer, and no "No epic" without none', async () => {
      const { store, server } = setup({
        'GET /projects/FLT/epics?limit=20&epic=FLT-188': ok({ items: [], nextCursor: null }),
        'GET /projects/FLT/issues?sprint=14&epic=FLT-188&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=15&epic=FLT-188&limit=100': page([]),
      });
      await store.load('FLT', { view: 'grouped', filters: filtered({ epic: ['FLT-188'] }) });
      expect(store.view()).toBe('grouped');
      expect(store.epics()).toEqual({ items: [], nextCursor: null });
      expect([...store.lists().keys()]).toEqual([14, 15]);
      expect(reads(server).filter((path) => path.includes('sprint=backlog'))).toEqual([]);
    });

    it('asks the epics list as today under a filter with no Epic key, and every group with the filter', async () => {
      const mine = filtered({ assignee: ['me'] });
      const { store, server } = setup({
        [EPICS_PAGE_PATH]: ok(EPICS),
        [group('FLT-180', 'assignee=me')]: page([]),
        [group('FLT-212', 'assignee=me')]: page([]),
        [group('none', 'assignee=me', 50)]: page([]),
        'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
      });
      await store.load('FLT', { view: 'grouped', filters: mine });
      expect(reads(server).slice(0, 4)).toEqual([
        EPICS_PAGE_PATH,
        group('FLT-180', 'assignee=me'),
        group('FLT-212', 'assignee=me'),
        group('none', 'assignee=me', 50),
      ]);
      expect([...store.lists().keys()]).toEqual([
        'epic:FLT-180',
        'epic:FLT-212',
        'epic:none',
        14,
        15,
      ]);
    });

    it('reads no group rows with only epic-level types in Type, and still reads and pages the epics', async () => {
      const epicsOnly = filtered({ type: ['epic'] });
      const { store, server } = setup({
        [EPICS_PAGE_PATH]: ok({ items: [EPICS.items[0]], nextCursor: 'e1' }),
        'GET /projects/FLT/epics?limit=20&cursor=e1': ok({
          items: [EPICS.items[1]],
          nextCursor: null,
        }),
        'GET /projects/FLT/issues?sprint=14&type=epic&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=15&type=epic&limit=100': page([]),
      });
      await store.load('FLT', { view: 'grouped', filters: epicsOnly });
      expect(await store.moreEpics()).toBe(true);
      expect(store.epics()?.items.map((epic) => epic.key)).toEqual(['FLT-180', 'FLT-212']);
      expect(reads(server).filter((path) => path.includes('sprint=backlog'))).toEqual([]);
      // The heads stay, each group showing no row.
      expect([...store.lists().keys()]).toEqual([
        'epic:FLT-180',
        'epic:none',
        14,
        15,
        'epic:FLT-212',
      ]);
      expect([...store.lists().values()].flat()).toEqual([]);
    });

    it('sends a move waiting in the queue first, then reads every list with the new filter; the move is not dropped', async () => {
      const held = gate();
      const { store, server, keys } = setup(
        { ...FILTERED, [ORDER]: ok({ issues: [], move: MOVE_ID }) },
        { [ORDER]: held.promise },
      );
      await store.load('FLT');
      const moving = store.place(['FLT-1'], 14, { after: 'FLT-4' });
      const changed = store.filter(BUGS);
      expect(store.refreshing()).toBe(true);
      held.open();
      expect(await moving).toEqual({ ok: true, move: MOVE_ID });
      await changed;
      const after = paths(server).slice(paths(server).indexOf(`POST /projects/FLT/order`));
      expect(after.filter((path) => path.includes('/issues'))).toEqual([F_BACKLOG, F_14, F_15]);
      expect(store.refreshing()).toBe(false);
      expect([keys('backlog'), keys(14)]).toEqual([['FLT-2'], ['FLT-5']]);
      expect(store.state()).toBe('ready');
    });

    it('counts a revision only when an answer with another filter is painted', async () => {
      const { store } = setup({ ...FILTERED, [ORDER]: refused(409, 'sprint_ended') });
      await store.load('FLT');
      expect(store.shownRevision()).toBe(0);
      const changed = store.filter(BUGS);
      // The lists shown keep their filter until the answer.
      expect(store.shown()).toEqual(NO_FILTERS);
      expect(store.shownRevision()).toBe(0);
      await changed;
      expect(store.shownRevision()).toBe(1);
      // A refused move reads the lists again with the same filter: no new revision.
      await store.place(['FLT-2'], 15, { at: 'top' });
      expect(store.shownRevision()).toBe(1);
      await store.filter(NO_FILTERS);
      expect(store.shownRevision()).toBe(2);
    });

    it('drops the answer of a filter change that another change followed while it was on its way, and keeps refreshing until the last', async () => {
      const held = gate();
      const mine = filtered({ assignee: ['me'] });
      const { store, keys } = setup(
        {
          ...FILTERED,
          'GET /projects/FLT/issues?sprint=backlog&assignee=me': page(list('FLT-3')),
          'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': page([]),
          'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
        },
        { [F_BACKLOG]: held.promise },
      );
      await store.load('FLT');
      const first = store.filter(BUGS);
      await vi.waitFor(() => expect(asked(F_BACKLOG.slice(4))).toBe(1));
      const second = store.filter(mine);
      held.open();
      await first;
      // The first answer is for a filter no longer asked for: nothing of it is painted.
      expect(store.refreshing()).toBe(true);
      expect(store.shown()).toEqual(NO_FILTERS);
      expect(store.shownRevision()).toBe(0);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
      await second;
      expect(store.refreshing()).toBe(false);
      expect(store.shown()).toEqual(mine);
      expect(store.shownRevision()).toBe(1);
      expect(keys('backlog')).toEqual(['FLT-3']);
    });

    it('never paints the first load’s answer over a filter change that answered before it', async () => {
      const held = gate();
      const { store, keys } = setup(FILTERED, { [BACKLOG]: held.promise });
      const loading = store.load('FLT');
      const changed = store.filter(BUGS);
      await changed;
      expect(store.state()).toBe('ready');
      held.open();
      await loading;
      expect(store.shown()).toEqual({ ...BUGS, status: [], sprint: [] });
      expect(keys('backlog')).toEqual(['FLT-2']);
    });

    it('shows the first load’s answer when the filter change asked before it could not be read', async () => {
      const held = gate();
      const { store, keys } = setup(
        { ...FILTERED, [F_BACKLOG]: refused(500, 'internal') },
        { [BACKLOG]: held.promise },
      );
      const loading = store.load('FLT');
      await store.filter(BUGS);
      held.open();
      await loading;
      expect(store.state()).toBe('ready');
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
      expect(store.updateFailed()).toBe(true);
    });

    it('reads every list again with the filter shown when a new sprint’s page was asked for before a filter change was painted', async () => {
      const held = gate();
      const planned: SprintList = {
        ...SPRINTS,
        sprints: [...SPRINTS.sprints, { ...SPRINTS.sprints[1]!, number: 16, name: 'Sprint 16' }],
      };
      const SPRINT_16 = 'GET /projects/FLT/issues?sprint=16&limit=100';
      const F_16 = `GET /projects/FLT/issues?sprint=16&${Q}&limit=100`;
      const { store, keys } = setup(
        {
          ...FILTERED,
          'POST /projects/FLT/sprints': ok(planned),
          'GET /projects/FLT/sprints': [ok(SPRINTS), ok(planned)],
          [SPRINT_16]: page(list('FLT-9')),
          [F_16]: page(list('FLT-7')),
        },
        { [SPRINT_16]: held.promise },
      );
      await store.load('FLT');
      const planning = store.planSprint({ weeks: 2 });
      await vi.waitFor(() => expect(asked(SPRINT_16.slice(4))).toBe(1));
      await store.filter(BUGS);
      held.open();
      expect(await planning).toEqual({ ok: true });
      await TestBed.inject(ApplicationRef).whenStable();
      expect([keys('backlog'), keys(16)]).toEqual([['FLT-2'], ['FLT-7']]);
      expect(store.shown()).toEqual({ ...BUGS, status: [], sprint: [] });
    });

    it('keeps every list and the filter shown when a filtered read fails, says so, and reads again with the address’s filter', async () => {
      const { store, keys, sent } = setup({
        ...FILTERED,
        [F_BACKLOG]: [refused(500, 'internal'), page(list('FLT-2'))],
      });
      await store.load('FLT');
      await store.filter(BUGS);
      expect(store.updateFailed()).toBe(true);
      expect(store.refreshing()).toBe(false);
      expect(store.shown()).toEqual(NO_FILTERS);
      expect([keys('backlog'), keys(14)]).toEqual([
        ['FLT-1', 'FLT-2', 'FLT-3'],
        ['FLT-4', 'FLT-5'],
      ]);
      expect(store.state()).toBe('ready');
      await store.again();
      expect(sent('GET', F_BACKLOG.slice(4))).toHaveLength(2);
      expect(store.updateFailed()).toBe(false);
      expect(keys('backlog')).toEqual(['FLT-2']);
    });

    it('keeps one-list reads on a change back to the filter shown: a page of Show more stays, and the read waits for it (filters design, decision 5; minors line 185)', async () => {
      const bugs = gate();
      const next = gate();
      const NEXT = `${BACKLOG}&cursor=c1`;
      const { store, keys } = setup(
        {
          ...FILTERED,
          [BACKLOG]: page(list('FLT-1'), 'c1'),
          [NEXT]: page(list('FLT-3')),
        },
        { [F_BACKLOG]: bugs.promise, [NEXT]: next.promise },
      );
      await store.load('FLT');
      const away = store.filter(BUGS);
      await vi.waitFor(() => expect(asked(F_BACKLOG.slice(4))).toBe(1));
      const more = store.more('backlog');
      // Back to the filter shown before the change away was painted.
      const back = store.filter(NO_FILTERS);
      bugs.open();
      await vi.waitFor(() => expect(asked(NEXT.slice(4))).toBe(1));
      // The read back waits for the page on its way: the backlog is not read again from its top yet.
      expect(asked(BACKLOG.slice(4))).toBe(1);
      next.open();
      expect(await more).toBe(true);
      await Promise.all([away, back]);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-3']);
      expect(store.updateFailed()).toBe(false);
    });

    it('keeps a page of Show more on its way when Try again of a filter fails again (live-races review)', async () => {
      const next = gate();
      const NEXT = `${BACKLOG}&cursor=c1`;
      const { store, keys } = setup(
        {
          ...FILTERED,
          [BACKLOG]: page(list('FLT-1', 'FLT-2'), 'c1'),
          [NEXT]: page(list('FLT-3')),
          [F_BACKLOG]: [refused(500, 'internal'), refused(500, 'internal')],
        },
        { [NEXT]: next.promise },
      );
      await store.load('FLT');
      await store.filter(BUGS);
      expect(store.updateFailed()).toBe(true);
      const more = store.more('backlog');
      const again = store.again();
      next.open();
      await again;
      expect(store.updateFailed()).toBe(true);
      expect(await more).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    });

    it('keeps the grouped view when the epics list fails for a filter change, and says the update failed', async () => {
      const { store, keys } = setup({
        [EPICS_PAGE_PATH]: ok(EPICS),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page(inOffline('FLT-1')),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
        'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
        'GET /projects/FLT/epics?limit=20&epic=FLT-180': refused(500, 'internal'),
      });
      await store.load('FLT', { view: 'grouped' });
      await store.filter(filtered({ epic: ['FLT-180'] }));
      expect(store.view()).toBe('grouped');
      expect(store.epicsFailed()).toBe(false);
      expect(store.updateFailed()).toBe(true);
      expect(keys('epic:FLT-180')).toEqual(['FLT-1']);
    });

    it('drops a page of Show more sent before a filter change, and keeps the mark of the one sent after it', async () => {
      const old = gate();
      const fresh = gate();
      const { store, keys, sent } = setup(
        {
          [BACKLOG]: page(list('FLT-1'), 'c1'),
          [`${BACKLOG}&cursor=c1`]: page(list('FLT-9')),
          ...FILTERED,
          [F_BACKLOG]: page(list('FLT-2'), 'f1'),
          [`${F_BACKLOG}&cursor=f1`]: page(list('FLT-3')),
        },
        { [`${BACKLOG}&cursor=c1`]: old.promise, [`${F_BACKLOG}&cursor=f1`]: fresh.promise },
      );
      await store.load('FLT');
      const stale = store.more('backlog');
      await store.filter(BUGS);
      const next = store.more('backlog');
      // Its mark is set while it is on its way: a second press asks nothing.
      expect(await store.more('backlog')).toBeNull();
      old.open();
      expect(await stale).toBeNull();
      expect(keys('backlog')).toEqual(['FLT-2']);
      expect(store.cursors().get('backlog')).toBe('f1');
      expect(await store.more('backlog')).toBeNull();
      fresh.open();
      expect(await next).toBe(true);
      expect(keys('backlog')).toEqual(['FLT-2', 'FLT-3']);
      expect(sent('GET', `${F_BACKLOG.slice(4)}&cursor=f1`)).toHaveLength(1);
    });

    it('drops a page of Show more pressed after a filter change but before its answer: it waits for the filter’s read and never reads with the old filter (live-guard review 2026-12-12)', async () => {
      const read = gate();
      const { store, keys } = setup(
        {
          [BACKLOG]: page(list('FLT-1'), 'c1'),
          [`${BACKLOG}&cursor=c1`]: page(list('FLT-9')),
          ...FILTERED,
          // The filter's backlog has a next page: once the filter's read is shown, the page pressed before it still has a cursor to read, which it must not.
          [F_BACKLOG]: page(list('FLT-2'), 'f1'),
          [`${F_BACKLOG}&cursor=f1`]: page(list('FLT-8')),
        },
        { [F_BACKLOG]: read.promise },
      );
      await store.load('FLT');
      const changed = store.filter(BUGS);
      const between = store.more('backlog');
      read.open();
      await changed;
      expect(await between).toBeNull();
      expect(asked(`${BACKLOG.slice(4)}&cursor=c1`)).toBe(0);
      expect(asked(`${F_BACKLOG.slice(4)}&cursor=f1`)).toBe(0);
      expect(keys('backlog')).toEqual(['FLT-2']);
    });

    it('drops a group’s Try again (and so a fold opened) and Show more epics sent before a filter change, and leaves no mark set', async () => {
      const groupHeld = gate();
      const epicsHeld = gate();
      const mine = filtered({ assignee: ['me'] });
      const RETRY = 'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20';
      const holds: Record<string, Promise<void>> = {};
      const { store, keys } = setup(
        {
          [EPICS_PAGE_PATH]: ok({ ...EPICS, nextCursor: 'e1' }),
          'GET /projects/FLT/epics?limit=20&cursor=e1': ok({
            items: [{ ...EPICS.items[0]!, key: 'FLT-300' }],
            nextCursor: null,
          }),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page(inOffline('FLT-1')),
          [RETRY]: ['offline', page(list('FLT-8'))],
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-300&limit=20': page(list('FLT-9')),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
          [group('FLT-180', 'assignee=me')]: page([]),
          [group('FLT-212', 'assignee=me')]: page(list('FLT-3')),
          [group('FLT-300', 'assignee=me')]: page([]),
          [group('none', 'assignee=me', 50)]: page([]),
          'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': page([]),
          'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
        },
        holds,
      );
      await store.load('FLT', { view: 'grouped' });
      expect([...store.failedGroups()]).toEqual(['epic:FLT-212']);
      holds[RETRY] = groupHeld.promise;
      holds['GET /projects/FLT/epics?limit=20&cursor=e1'] = epicsHeld.promise;
      const retry = store.retry('epic:FLT-212');
      const moreEpics = store.moreEpics();
      await store.filter(mine);
      groupHeld.open();
      epicsHeld.open();
      expect(await moreEpics).toBeNull();
      expect(await retry).toBe(false);
      expect(store.epics()?.items.map((epic) => epic.key)).toEqual(['FLT-180', 'FLT-212']);
      expect(store.lists().has('epic:FLT-300')).toBe(false);
      expect(keys('epic:FLT-212')).toEqual(['FLT-3']);
      expect([...store.failedGroups()]).toEqual([]);
      // Show more epics is asked for again, with the filter shown, and its group read with it.
      expect(await store.moreEpics()).toBe(true);
      expect(store.lists().has('epic:FLT-300')).toBe(true);
      expect(asked(group('FLT-300', 'assignee=me').slice(4))).toBe(1);
    });

    it('drops the groups of Show more epics whose epics answered before a filter change and their rows after it', async () => {
      const held = gate();
      const MORE = 'GET /projects/FLT/issues?sprint=backlog&epic=FLT-300&limit=20';
      const mine = filtered({ assignee: ['me'] });
      const { store } = setup(
        {
          [EPICS_PAGE_PATH]: ok({ ...EPICS, nextCursor: 'e1' }),
          'GET /projects/FLT/epics?limit=20&cursor=e1': ok({
            items: [{ ...EPICS.items[0]!, key: 'FLT-300' }],
            nextCursor: null,
          }),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
          [MORE]: page(list('FLT-9')),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
          [group('FLT-180', 'assignee=me')]: page([]),
          [group('FLT-212', 'assignee=me')]: page([]),
          [group('none', 'assignee=me', 50)]: page([]),
          'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': page([]),
          'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
        },
        { [MORE]: held.promise },
      );
      await store.load('FLT', { view: 'grouped' });
      const moreEpics = store.moreEpics();
      await vi.waitFor(() => expect(asked(MORE.slice(4))).toBe(1));
      await store.filter(mine);
      held.open();
      expect(await moreEpics).toBeNull();
      expect(store.lists().has('epic:FLT-300')).toBe(false);
    });

    it('drops the read back of a join sent before a filter change', async () => {
      const held = gate();
      const readBack = 'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=2';
      const mine = filtered({ assignee: ['me'] });
      const { store, keys } = setup(
        {
          [EPICS_PAGE_PATH]: ok(EPICS),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page(
            inOffline('FLT-1', 'FLT-2'),
          ),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page(
            list('FLT-3').map((row) => ({ ...row, parent: HANDOVER })),
          ),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([]),
          [ORDER]: ok({ issues: [], move: MOVE_ID }),
          [readBack]: page(list('FLT-1', 'FLT-3')),
          [group('FLT-180', 'assignee=me')]: page([]),
          [group('FLT-212', 'assignee=me')]: page([]),
          [group('none', 'assignee=me', 50)]: page([]),
          // The filtered read fails: the lists stay, so only the dropped read back keeps the row out.
          'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': refused(500, 'internal'),
          'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
        },
        { [readBack]: held.promise },
      );
      await store.load('FLT', { view: 'grouped' });
      const joined = store.place(['FLT-1'], 'epic:FLT-212', {});
      await vi.waitFor(() => expect(asked(readBack.slice(4))).toBe(1));
      const changed = store.filter(mine);
      held.open();
      await joined;
      await changed;
      expect(store.updateFailed()).toBe(true);
      expect(keys('epic:FLT-212')).toEqual(['FLT-3']);
    });

    it('sends To the top from the first row shown under a filter, and nothing for it unfiltered', async () => {
      const { store, sent } = setup({ ...FILTERED, [ORDER]: placed('FLT-2') });
      await store.load('FLT');
      await store.place(['FLT-1'], 'backlog', { at: 'top' });
      expect(sent('POST', '/projects/FLT/order')).toHaveLength(0);
      await store.filter(BUGS);
      await store.place(['FLT-2'], 'backlog', { at: 'top' });
      expect(sent('POST', '/projects/FLT/order').map((call) => call.body)).toEqual([
        { keys: ['FLT-2'], sprint: null, at: 'top' },
      ]);
    });

    it('adds a created issue that matches the filter shown, and says hidden for one that does not', async () => {
      const created = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-7' });
      const bugs = filtered({ type: ['Bug'] });
      const tasks = filtered({ type: ['Task'] });
      const { store, keys } = setup({
        'GET /projects/FLT/issues?sprint=backlog&type=Bug': page(list('FLT-2')),
        'GET /projects/FLT/issues?sprint=14&type=Bug&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=15&type=Bug&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=backlog&type=Task': page(list('FLT-3')),
        'GET /projects/FLT/issues?sprint=14&type=Task&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=15&type=Task&limit=100': page([]),
        'POST /projects/FLT/issues': { status: 201, body: created },
      });
      await store.load('FLT', { filters: bugs });
      const shown = await store.add({ title: 'Sign-in loop' }, null);
      expect(shown.ok && 'hidden' in shown).toBe(false);
      expect(keys('backlog')).toEqual(['FLT-2', 'FLT-7']);
      await store.filter(tasks);
      const hidden = await store.add({ title: 'Sign-in loop' }, null);
      expect(hidden).toMatchObject({ ok: true, hidden: true });
      expect(keys('backlog')).toEqual(['FLT-3']);
    });

    it('holds what the filter bar’s menus choose from, read once per project, as the board’s store does', async () => {
      const person = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
      const { store, sent } = setup({
        'GET /projects/FLT/people?holders=1': ok([person]),
        'GET /projects/FLT/labels': ok(['depot']),
        'GET /projects/FLT/epics?limit=100': ok(EPICS),
        'GET /projects/FLT/epics?text=hand&limit=100': ok({
          items: [EPICS.items[1]],
          nextCursor: null,
        }),
      });
      await store.load('FLT');
      expect([store.people(), store.labels(), store.epicChoices()]).toEqual([null, null, null]);
      await Promise.all([store.loadPeople(), store.loadLabels(), store.loadEpics()]);
      await store.loadPeople();
      expect(store.people()).toEqual([person]);
      expect(store.labels()).toEqual(['depot']);
      expect(store.epicChoices()?.map((epic) => epic.key)).toEqual(['FLT-180', 'FLT-212']);
      expect(store.epicsComplete()).toBe(true);
      await store.loadEpics('hand');
      expect(sent('GET', '/projects/FLT/people?holders=1')).toHaveLength(1);
      expect(sent('GET', '/projects/FLT/epics?text=hand&limit=100')).toHaveLength(1);
    });
  });

  it('injects nothing from the UI', () => {
    // setup() makes the toast service throw when asked for, and provides no Router use beyond ApiClient's.
    const { store } = setup();
    expect(store).toBeInstanceOf(BacklogStore);
  });
});

// Issue preview plan, task 4a.1: a change made in the pane, drawn into its row.
describe('BacklogStore, a patch from the preview', () => {
  afterEach(() => vi.restoreAllMocks());

  it('patches the row of an issue the preview’s save answered, in whichever list shows it, and leaves the rest alone', async () => {
    const { store, keys } = setup();
    await store.load('FLT');
    const row = store.lists().get(14)![1]!;
    store.patch(fleetIssue({ id: row.id, key: row.key, title: 'Retry queue stalls' }));
    store.patch(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-99' }));
    expect([
      store.lists().get(14)![1]!.title,
      keys('backlog'),
      keys(14),
      store.lists().get('backlog')![0]!.title,
    ]).toEqual([
      'Retry queue stalls',
      ['FLT-1', 'FLT-2', 'FLT-3'],
      ['FLT-4', 'FLT-5'],
      'Issue FLT-1',
    ]);
  });
});
