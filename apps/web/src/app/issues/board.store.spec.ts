import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Blocker, Board, BoardMoved } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { BoardStore, type BoardLoad } from './board.store';
import { NO_FILTERS, type Filters } from './filters';
import { fyAct, fyAt, fyItem, FY_PIOTR } from '../for-you/testing';
import { ForYouClient } from '../session/for-you.client';
import { nextFor } from '../session/for-you-words';
import { BOARD, boardCard, FLEET, fleetIssue, PEOPLE, status } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const refused = (code: number, word: string): Reply => ({
  status: code,
  body: { statusCode: code, code: word, message: word },
});
const BOARD_PATH = 'GET /projects/FLT/board';
const VISIT = 'POST /projects/FLT/board/visit';
const MOVE = 'POST /projects/FLT/board/move';
const SINCE = `?since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
const LOAD: BoardLoad = { scope: null, filters: NO_FILTERS };
const LINES = 'GET /me/for-you?project=FLT';
/** What needs the person on the board: FLT-449, assigned to them. */
const NEEDS = {
  readAt: '2026-11-30T09:00:00.000Z',
  look: null,
  needs: [fyItem('FLT-449', 'Sign-in loop', [fyAct('assigned_you', FY_PIOTR, fyAt(30, 8, 52))])],
  follow: [],
  older: { needs: false, follow: false },
};
const READY: Record<string, Reply | readonly Reply[]> = {
  'GET /projects/FLT': ok(FLEET),
  [LINES]: ok(NEEDS),
  [BOARD_PATH]: ok(BOARD),
  [`${BOARD_PATH}${SINCE}`]: ok(BOARD),
  [VISIT]: { status: 204 },
};
const moved = (key: string, name: string, extra: Partial<BoardMoved> = {}): Reply =>
  ok({
    key,
    status: status(name),
    resolution: null,
    lastChange: {
      kind: 'transitioned',
      field: 'status',
      newDisplay: name,
      actor: PEOPLE.anna,
      via: 'web',
      clientName: null,
      at: '2026-11-23T09:30:00.000Z',
    },
    version: 2,
    move: null,
    ...extra,
  } satisfies BoardMoved);

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** Counts the reads asked and not yet answered (parsed, not only sent): a spec waits until only the held ones are left, so whatever a store does with the others has run. */
function inFlight(): () => number {
  const api = TestBed.inject(ApiClient);
  const get = api.get.bind(api);
  let open = 0;
  vi.spyOn(api, 'get').mockImplementation((path, parser) => {
    ++open;
    return get(path, parser).finally(() => --open);
  });
  return () => open;
}

async function setup(
  routes: Record<string, Reply | readonly Reply[]> = {},
  held: Record<string, Promise<void>> = {},
  me = ANNA,
) {
  const server = fakeServer({ ...READY, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  let person = me;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      BoardStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(person) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The store asked for the toast service.');
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(BoardStore);
  const keys = (cards: readonly { key: string }[] | undefined) => (cards ?? []).map((c) => c.key);
  const sent = (method: string, path: string) =>
    server.calls.filter((call) => call.method === method && call.path === path);
  const gets = () =>
    server.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/projects/FLT/board'));
  /** A second page entry of the board route: a new store, the same root BoardVisits. */
  const entry = () => TestBed.runInInjectionContext(() => new BoardStore());
  const signIn = async (next: typeof ANNA) => {
    person = next;
    await TestBed.inject(SessionStore).refresh();
  };
  return { store, server, keys, sent, gets, entry, signIn };
}

/** A project's lanes as this browser keeps them for a person (minors round 2, review B1). */
const lanesKey = (project: string, person = ANNA) =>
  `wilco.board-lanes:${person.user.id}:${project}`;

describe('BoardStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the project and the board, and stamps the visit once after the first load', async () => {
    const { store, server } = await setup();
    expect(store.state()).toBe('loading');
    await store.load('FLT', LOAD);
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /projects/FLT',
      BOARD_PATH,
      LINES,
      VISIT,
    ]);
    expect(store.state()).toBe('ready');
    expect(store.project()?.key).toBe('FLT');
    expect(store.board()?.cards.length).toBe(BOARD.cards.length);
    await store.reload();
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('knows the open lanes and a return before the board answers: what this browser drew of the project last time, then the project’s answer, kept for the next visit (minors round 2)', async () => {
    localStorage.removeItem(lanesKey('FLT'));
    const open = FLEET.statuses.filter((each) => each.category !== 'done').length;
    const board = gate();
    const { store } = await setup({}, { [BOARD_PATH]: board.promise });
    const first = store.load('FLT', LOAD);
    const before = [store.openLanes(), store.returning()];
    await vi.waitFor(() => expect(store.openLanes()).toBe(open));
    const beforeBoard = store.state();
    board.open();
    await first;
    const kept = localStorage.getItem(lanesKey('FLT'));
    // Another project's page entry starts from what that project drew last.
    localStorage.setItem(lanesKey('DPF'), '2');
    const missing = store.load('DPF', LOAD);
    const other = [store.openLanes(), store.returning()];
    await missing;
    localStorage.removeItem(lanesKey('FLT'));
    localStorage.removeItem(lanesKey('DPF'));
    // Drawn here before: the board will have a visit to compare with, and its since-line.
    expect([before, beforeBoard, kept, other]).toEqual([
      [0, false],
      'loading',
      String(open),
      [2, true],
    ]);
  });

  it('stamps the visit with the time the board was read', async () => {
    const { store, sent } = await setup();
    await store.load('FLT', LOAD);
    expect(sent('POST', '/projects/FLT/board/visit').map((call) => call.body)).toEqual([
      { readAt: BOARD.readAt },
    ]);
  });

  it('shows the board without waiting for the stamp, and says nothing when the stamp fails', async () => {
    const held = gate();
    const { store, sent } = await setup({ [VISIT]: { status: 500 } }, { [VISIT]: held.promise });
    let loaded = false;
    void store.load('FLT', LOAD).then(() => (loaded = true));
    await vi.waitFor(() => expect(loaded).toBe(true));
    expect(store.state()).toBe('ready');
    // The stamp is still a pending task: whenStable waits for it.
    let stable = false;
    void TestBed.inject(ApplicationRef)
      .whenStable()
      .then(() => (stable = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stable).toBe(false);
    held.open();
    await vi.waitFor(() => expect(sent('POST', '/projects/FLT/board/visit')).toHaveLength(1));
    // A failed stamp is not sent again: the next entry stamps.
    await store.reload();
    expect(store.state()).toBe('ready');
    expect(sent('POST', '/projects/FLT/board/visit')).toHaveLength(1);
  });

  it('stamps nothing for a board it could not read, and once with the time of the read that worked', async () => {
    const later = { ...BOARD, readAt: '2026-11-23T09:05:00.000Z' };
    const { store, sent } = await setup({ [BOARD_PATH]: [{ status: 500 }, ok(later)] });
    await store.load('FLT', LOAD);
    expect(store.state()).toBe('failed');
    expect(sent('POST', '/projects/FLT/board/visit')).toEqual([]);
    await store.load('FLT', LOAD);
    expect(store.state()).toBe('ready');
    expect(sent('POST', '/projects/FLT/board/visit').map((call) => call.body)).toEqual([
      { readAt: later.readAt },
    ]);
  });

  it('stamps the visit only once every card of the board was read, with the time of the first read', async () => {
    const more = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const paged = { ...BOARD, nextCursor: 'c1' };
    const second = {
      ...BOARD,
      readAt: '2026-11-23T09:10:00.000Z',
      cards: [boardCard('FLT-600', { changed: true })],
      nextCursor: null,
      done: [],
    };
    const { store, sent } = await setup({ [BOARD_PATH]: ok(paged), [more]: ok(second) });
    await store.load('FLT', LOAD);
    // Cards not read yet are not seen: stamping now would hide their changes for good.
    expect(sent('POST', '/projects/FLT/board/visit')).toEqual([]);
    expect(await store.more()).toBe(true);
    // The later page was compared with the previous visit, and keeps its mark.
    expect(store.board()?.cards.find((card) => card.key === 'FLT-600')?.changed).toBe(true);
    await vi.waitFor(() =>
      expect(sent('POST', '/projects/FLT/board/visit').map((call) => call.body)).toEqual([
        { readAt: BOARD.readAt },
      ]),
    );
  });

  it('stamps nothing while filters show part of the board, and stamps once the whole board is shown', async () => {
    const filtered: BoardLoad = { scope: null, filters: { ...NO_FILTERS, priority: ['high'] } };
    const { store, sent } = await setup({ [`${BOARD_PATH}?priority=high`]: ok(BOARD) });
    await store.load('FLT', filtered);
    expect(sent('POST', '/projects/FLT/board/visit')).toEqual([]);
    await store.reload(LOAD);
    await vi.waitFor(() =>
      expect(sent('POST', '/projects/FLT/board/visit').map((call) => call.body)).toEqual([
        { readAt: BOARD.readAt },
      ]),
    );
  });

  it('stamps nothing for a project it cannot see', async () => {
    const { store, sent } = await setup({ [BOARD_PATH]: refused(404, 'project_not_found') });
    await store.load('FLT', LOAD);
    expect(store.state()).toBe('missing');
    expect(sent('POST', '/projects/FLT/board/visit')).toEqual([]);
  });

  it('keeps the visit it compared with for the whole visit', async () => {
    const later = { ...BOARD, lastVisit: '2026-11-23T09:00:00.000Z' };
    const { store, gets } = await setup({ [`${BOARD_PATH}${SINCE}`]: ok(later) });
    await store.load('FLT', LOAD);
    expect(store.since()).toBe(BOARD.lastVisit);
    await store.reload();
    await store.reload();
    expect(gets().map((call) => call.path)).toEqual([
      '/projects/FLT/board',
      `/projects/FLT/board${SINCE}`,
      `/projects/FLT/board${SINCE}`,
    ]);
    expect(store.since()).toBe(BOARD.lastVisit);
  });

  it('shows no marks on a first visit entered again', async () => {
    const first = { ...BOARD, lastVisit: null };
    const { store, entry, gets } = await setup({ [BOARD_PATH]: ok(first) });
    await store.load('FLT', LOAD);
    expect(store.since()).toBeNull();
    expect(store.board()?.cards.some((card) => card.changed)).toBe(false);
    // The server marks against the stamp of the first entry; the second entry still shows none.
    const again = entry();
    await again.load('FLT', LOAD);
    expect(gets().map((call) => call.path)).toEqual(['/projects/FLT/board', '/projects/FLT/board']);
    expect(again.since()).toBeNull();
    expect(again.board()?.cards.some((card) => card.changed)).toBe(false);
  });

  it('opening a card and coming back keeps the marks', async () => {
    const newer = { ...BOARD, lastVisit: '2026-11-23T09:00:00.000Z' };
    const { store, entry, gets } = await setup({ [`${BOARD_PATH}${SINCE}`]: ok(newer) });
    await store.load('FLT', LOAD);
    const back = entry();
    await back.load('FLT', LOAD);
    expect(gets().at(-1)?.path).toBe(`/projects/FLT/board${SINCE}`);
    expect(back.since()).toBe(BOARD.lastVisit);
    expect(back.board()?.cards.filter((card) => card.changed).length).toBe(4);
  });

  it('keeps one person’s lanes, and the return they tell, from another who signs in after them on the tab (review B1)', async () => {
    localStorage.removeItem(lanesKey('FLT'));
    const { store, entry, signIn } = await setup();
    await store.load('FLT', LOAD);
    const anna = localStorage.getItem(lanesKey('FLT'));
    await signIn(PIOTR);
    const piotr = entry();
    const loading = piotr.load('FLT', LOAD);
    const before = [piotr.openLanes(), piotr.returning()];
    await loading;
    localStorage.removeItem(lanesKey('FLT'));
    localStorage.removeItem(lanesKey('FLT', PIOTR));
    expect([anna, before]).toEqual([
      String(FLEET.statuses.filter((each) => each.category !== 'done').length),
      [0, false],
    ]);
  });

  it('keeps one person’s visit from another who signs in after them', async () => {
    const { store, entry, gets, signIn } = await setup();
    await store.load('FLT', LOAD);
    await signIn(PIOTR);
    const piotr = entry();
    await piotr.load('FLT', LOAD);
    expect(gets().map((call) => call.path)).toEqual(['/projects/FLT/board', '/projects/FLT/board']);
  });

  it('reloads without the skeleton', async () => {
    const held = gate();
    const { store } = await setup({}, { [`${BOARD_PATH}${SINCE}`]: held.promise });
    await store.load('FLT', LOAD);
    const shown = store.board();
    const reloading = store.reload();
    expect(store.state()).toBe('ready');
    expect(store.board()).toBe(shown);
    held.open();
    await reloading;
    expect(store.state()).toBe('ready');
  });

  it('reads live quietly: never "Updating…", the hook just before the answer is painted, and after a page of Show more', async () => {
    const held = gate();
    const more = `${BOARD_PATH}?since=${encodeURIComponent(BOARD.lastVisit ?? '')}&cursor=c1`;
    const page = gate();
    const { store, gets } = await setup(
      { [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }) },
      { [`${BOARD_PATH}${SINCE}`]: held.promise, [more]: page.promise },
    );
    await store.load('FLT', LOAD);
    const summary = store.shown();
    const paging = store.more();
    let painted: unknown = 'not yet';
    const live = store.live(() => (painted = store.board()));
    await Promise.resolve();
    // Waits for the page on its way.
    expect(gets().map((call) => call.path)).not.toContain(`/projects/FLT/board${SINCE}`);
    page.open();
    await paging;
    const shown = store.board();
    await new Promise((resolve) => setTimeout(resolve));
    expect(store.refreshing()).toBe(false);
    expect(painted).toBe('not yet');
    held.open();
    expect(await live).toBe(true);
    expect(painted).toBe(shown);
    expect(store.refreshing()).toBe(false);
    // The query shown is the same one: the page's Showing line (its summary's revision) is not said again.
    expect(store.shown()).toBe(summary);
    // After Show more's page, never cutting it off.
    expect(
      gets()
        .slice(-2)
        .map((call) => call.path),
    ).toEqual([more.replace('GET ', ''), `/projects/FLT/board${SINCE}`]);
  });

  it('holds a live read under a hold, and reads once when let go', async () => {
    const { store, gets } = await setup();
    await store.load('FLT', LOAD);
    const release = store.hold();
    const live = store.live();
    await Promise.resolve();
    expect(gets()).toHaveLength(1);
    release();
    expect(await live).toBe(true);
    expect(gets()).toHaveLength(2);
  });

  it('reads a live read held by a drag quietly when let go, its hook just before the paint (review 2026-12-11)', async () => {
    const { store } = await setup();
    await store.load('FLT', LOAD);
    const release = store.hold();
    let measured = false;
    const live = store.live(() => (measured = true));
    await Promise.resolve();
    release();
    expect(store.refreshing()).toBe(false);
    expect(await live).toBe(true);
    expect(measured).toBe(true);
  });

  it('answers a reload a live read took over only once that read is shown, so a refusal’s “loaded again” waits for the board (night CI 2026-12-11)', async () => {
    const held = gate();
    const { store } = await setup({}, { [`${BOARD_PATH}${SINCE}`]: held.promise });
    await store.load('FLT', LOAD);
    let painted = false;
    const reload = store.reload();
    const live = store.live(() => (painted = true));
    held.open();
    expect(await reload).toBe(true);
    expect(painted).toBe(true);
    expect(await live).toBe(true);
  });

  it('answers a reload with its own board when the live read that took over could not read, so a refusal never says the board did not load (review 2026-12-12)', async () => {
    const held = gate();
    const { store } = await setup(
      { [`${BOARD_PATH}${SINCE}`]: [ok(BOARD), refused(500, 'internal')] },
      { [`${BOARD_PATH}${SINCE}`]: held.promise },
    );
    await store.load('FLT', LOAD);
    const reload = store.reload();
    const live = store.live();
    held.open();
    expect(await live).toBe(false);
    expect(await reload).toBe(true);
    expect(store.state()).toBe('ready');
  });

  it('answers a reload the newest read’s way when a third read began while it waited for a live one (live-guard review 2026-12-12)', async () => {
    const gates = [gate(), gate(), gate()];
    let calls = 0;
    // Each read of the board waits for its own gate: the reload's, the live read's, then the third's.
    const held = {
      get [`${BOARD_PATH}${SINCE}`]() {
        return gates[calls++]!.promise;
      },
    };
    const { store } = await setup(
      {
        [`${BOARD_PATH}${SINCE}`]: [ok(BOARD), refused(500, 'internal'), refused(500, 'internal')],
      },
      held,
    );
    const open = inFlight();
    await store.load('FLT', LOAD);
    const reload = store.reload();
    const live = store.live();
    gates[0]!.open();
    // The reload's read has answered and waits for the live read that took over: only that one's board is still held.
    await vi.waitFor(() => expect(open()).toBe(1));
    const third = store.live();
    gates[1]!.open();
    gates[2]!.open();
    expect(await live).toBeNull();
    expect(await third).toBe(false);
    // Neither newer read could read: the reload's own board, which came, is shown, and it answers that it did.
    expect(await reload).toBe(true);
    expect(store.state()).toBe('ready');
  });

  describe('an older reload’s board never paints over a newer one shown (fix review 2026-12-13)', () => {
    /** The board a newer read brings: the first card gone. */
    const NEWER = { ...BOARD, cards: BOARD.cards.slice(1) };
    /** Each read of the board waits for its own gate, in the order the reads began. */
    const reads = (gates: { promise: Promise<void> }[]) => {
      let calls = 0;
      return {
        get [`${BOARD_PATH}${SINCE}`]() {
          return gates[calls++]!.promise;
        },
      };
    };

    it('when it waited for a newer reload that showed its board after a live read failed', async () => {
      const gates = [gate(), gate(), gate()];
      const { store, keys } = await setup(
        { [`${BOARD_PATH}${SINCE}`]: [ok(BOARD), ok(NEWER), refused(500, 'internal')] },
        reads(gates),
      );
      const open = inFlight();
      await store.load('FLT', LOAD);
      const older = store.reload();
      const newer = store.reload();
      gates[0]!.open();
      // The older reload's read has answered and waits for the newer one.
      await vi.waitFor(() => expect(open()).toBe(1));
      const live = store.live();
      gates[1]!.open();
      // The newer reload's read has answered and waits for the live read.
      await vi.waitFor(() => expect(open()).toBe(1));
      gates[2]!.open();
      expect(await live).toBe(false);
      expect(await newer).toBe(true);
      expect(await older).toBe(true);
      expect(keys(store.board()?.cards)).toEqual(keys(NEWER.cards));
      expect(store.refreshing()).toBe(false);
    });

    it('when a live read was shown while it read and a later live read failed', async () => {
      const gates = [gate(), gate(), gate()];
      const { store, keys } = await setup(
        // In the order the reads answer: the first live read's, the second's, then the reload's.
        { [`${BOARD_PATH}${SINCE}`]: [ok(NEWER), refused(500, 'internal'), ok(BOARD)] },
        reads(gates),
      );
      await store.load('FLT', LOAD);
      const reload = store.reload();
      const first = store.live();
      gates[1]!.open();
      expect(await first).toBe(true);
      const second = store.live();
      gates[2]!.open();
      expect(await second).toBe(false);
      gates[0]!.open();
      expect(await reload).toBe(true);
      expect(keys(store.board()?.cards)).toEqual(keys(NEWER.cards));
      expect(store.refreshing()).toBe(false);
    });
  });

  it('drops a live read a scope or filter change took over, so the new query’s cards are never tagged as just changed (review 2026-12-12)', async () => {
    const held = gate();
    const open = { ...BOARD, scope: 'open' as const };
    const { store } = await setup(
      {
        [`${BOARD_PATH}?scope=open`]: ok(open),
        [`${BOARD_PATH}?scope=open&${SINCE.slice(1)}`]: ok(open),
      },
      { [`${BOARD_PATH}${SINCE}`]: held.promise },
    );
    await store.load('FLT', LOAD);
    let painted = false;
    const live = store.live(() => (painted = true));
    const reload = store.reload({ ...LOAD, scope: 'open' });
    held.open();
    expect(await live).toBeNull();
    expect(painted).toBe(false);
    expect(await reload).toBe(true);
  });

  it('answers a reload with the failure of a scope change that took over, not with its own board of the old scope (live-guard review 2026-12-12)', async () => {
    const held = gate();
    const { store } = await setup(
      {
        [`${BOARD_PATH}?scope=open`]: refused(500, 'internal'),
        [`${BOARD_PATH}?scope=open&${SINCE.slice(1)}`]: refused(500, 'internal'),
      },
      { [`${BOARD_PATH}${SINCE}`]: held.promise },
    );
    await store.load('FLT', LOAD);
    const reload = store.reload();
    const scoped = store.reload({ ...LOAD, scope: 'open' });
    held.open();
    expect(await scoped).toBe(false);
    // The page says the scope change could not be read: the older reload does not take that back.
    expect(await reload).toBe(false);
  });

  it('answers a reload with its own board when a change away and back to its query took over and the read back could not read (minors line 162)', async () => {
    const gates = [gate(), gate()];
    let calls = 0;
    // The two reads of the query shown, each held by its own gate: the older reload's, then the one back.
    const held = {
      get [`${BOARD_PATH}${SINCE}`]() {
        return gates[calls++]!.promise;
      },
    };
    const { store } = await setup(
      {
        // In the order the reads answer: the one back, then the older reload's.
        [`${BOARD_PATH}${SINCE}`]: [refused(500, 'internal'), ok(BOARD)],
        [`${BOARD_PATH}?scope=open&${SINCE.slice(1)}`]: refused(500, 'internal'),
      },
      held,
    );
    await store.load('FLT', LOAD);
    const older = store.reload({ ...LOAD });
    const away = store.reload({ ...LOAD, scope: 'open' });
    // Back to the query the older reload asked for: equal filters, another object.
    const back = store.reload({ scope: null, filters: { ...NO_FILTERS } });
    gates[1]!.open();
    expect(await back).toBe(false);
    expect(await away).toBe(false);
    gates[0]!.open();
    // The query asked for now is the older reload's: its board, which came, is shown, and it says so.
    expect(await older).toBe(true);
    expect(store.state()).toBe('ready');
  });

  it('reads an owed read out loud when an ordinary reload asked for it too', async () => {
    const { store } = await setup();
    await store.load('FLT', LOAD);
    const release = store.hold();
    const live = store.live();
    const reload = store.reload();
    await Promise.resolve();
    release();
    expect(store.refreshing()).toBe(true);
    expect(await live).toBe(true);
    expect(await reload).toBe(true);
  });

  it('sends the scope and the filters it was given, and keeps the scope the API chose', async () => {
    const path = `${BOARD_PATH}?scope=open&text=tokens&assignee=me`;
    const { store, gets } = await setup({ [path]: ok({ ...BOARD, scope: 'open' }) });
    await store.load('FLT', {
      scope: 'open',
      filters: {
        ...NO_FILTERS,
        text: 'tokens',
        assignee: ['me'],
        status: ['Done'],
        sprint: ['backlog'],
      },
    });
    // No status: the columns are the statuses (plan decision 28); no sprint: the scope is.
    expect(gets()[0]?.path).toBe('/projects/FLT/board?scope=open&text=tokens&assignee=me');
    expect(store.board()?.scope).toBe('open');
    await store.reload({ scope: null, filters: NO_FILTERS });
    expect(gets().at(-1)?.path).toBe(`/projects/FLT/board${SINCE}`);
    expect(store.board()?.scope).toBe('sprint');
  });

  it('reads what needs the person on the board with it, keyed by issue, and again on a reload (For you plan, task 5.1)', async () => {
    const { store, sent } = await setup({
      [LINES]: [ok(NEEDS), ok({ ...NEEDS, needs: [] })],
    });
    await store.load('FLT', LOAD);
    expect([...store.lines().keys()]).toEqual(['FLT-449']);
    await store.reload();
    expect(sent('GET', '/me/for-you?project=FLT')).toHaveLength(2);
    expect(store.lines().size).toBe(0);
  });

  it('opens in place an issue the view’s frame shows, until the next read takes the server’s word (For you design, "The foot line on the work")', async () => {
    const { store } = await setup({
      [LINES]: [ok(NEEDS), ok(NEEDS)],
    });
    await store.load('FLT', LOAD);
    TestBed.inject(ForYouClient).seen('FLT-449');
    expect(store.lines().get('FLT-449')?.opened).toBe(true);
    expect(nextFor(['FLT-449'], store.lines(), null)).toBeNull();
    await store.reload();
    expect(store.lines().get('FLT-449')?.opened).toBe(false);
  });

  it('draws no foot line and still shows the board when that read fails', async () => {
    const { store } = await setup({ [LINES]: 'offline' });
    await store.load('FLT', LOAD);
    expect(store.state()).toBe('ready');
    expect(store.lines().size).toBe(0);
  });

  it('says missing for a project it cannot see and failed for anything else', async () => {
    const missing = await setup({ 'GET /projects/FLT': refused(404, 'project_not_found') });
    await missing.store.load('FLT', LOAD);
    expect(missing.store.state()).toBe('missing');
    expect(missing.sent('POST', '/projects/FLT/board/visit')).toEqual([]);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const failed = await setup({ [BOARD_PATH]: 'offline' });
    await failed.store.load('FLT', LOAD);
    expect(failed.store.state()).toBe('failed');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const broken = await setup({ [BOARD_PATH]: ok({ ...BOARD, cards: 'no' }) });
    await broken.store.load('FLT', LOAD);
    expect(broken.store.state()).toBe('failed');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    // A refusal to read is not a connection problem: the board is not there for this person.
    const refusedRead = await setup({ [BOARD_PATH]: refused(403, 'forbidden') });
    await refusedRead.store.load('FLT', LOAD);
    expect(refusedRead.store.state()).toBe('missing');
  });

  it('drops the answers of a load that a newer load replaced', async () => {
    const held = gate();
    const { store } = await setup(
      {
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB', name: 'Harbour' }),
        'GET /projects/HRB/board': ok({ ...BOARD, cards: [] }),
        'POST /projects/HRB/board/visit': { status: 204 },
      },
      { [BOARD_PATH]: held.promise },
    );
    const first = store.load('FLT', LOAD);
    await store.load('HRB', LOAD);
    held.open();
    await first;
    expect(store.project()?.key).toBe('HRB');
    expect(store.board()?.cards).toEqual([]);
  });

  it('pages the cards with more, appending without repeating, and keeps the panel of the first page', async () => {
    const more = `${BOARD_PATH}?since=${encodeURIComponent(BOARD.lastVisit ?? '')}&cursor=c1`;
    const { store, keys } = await setup({
      [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
      [more]: ok({
        ...BOARD,
        cards: [BOARD.cards[0]!, boardCard('FLT-600')],
        done: [],
        nextCursor: null,
      } satisfies Board),
    });
    await store.load('FLT', LOAD);
    expect(await store.more()).toBe(true);
    expect(keys(store.board()?.cards).slice(-2)).toEqual(['FLT-502', 'FLT-600']);
    expect(keys(store.board()?.cards).filter((key) => key === 'FLT-527')).toHaveLength(1);
    expect(store.board()?.nextCursor).toBeNull();
    expect(keys(store.board()?.done)).toEqual(['FLT-503', 'FLT-516', 'FLT-517']);
    expect(await store.more()).toBeNull();
  });

  it('answers false when more cards could not be loaded, and keeps the cards', async () => {
    const more = `${BOARD_PATH}?since=${encodeURIComponent(BOARD.lastVisit ?? '')}&cursor=c1`;
    const { store } = await setup({
      [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
      [more]: 'offline',
    });
    await store.load('FLT', LOAD);
    expect(await store.more()).toBe(false);
    expect(store.board()?.cards.length).toBe(BOARD.cards.length);
    expect(store.board()?.nextCursor).toBe('c1');
  });

  it('drops a page of more that a reload for another query overtook, and asks for none while a reload runs', async () => {
    const more = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const open = `${BOARD_PATH}?scope=open&since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
    const held = gate();
    const reloading = gate();
    const { store, keys, gets } = await setup(
      {
        [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
        [more]: ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: 'c2' }),
        [open]: ok({ ...BOARD, scope: 'open', cards: [boardCard('FLT-900')], nextCursor: null }),
      },
      { [more]: held.promise, [open]: reloading.promise },
    );
    await store.load('FLT', LOAD);
    const paging = store.more();
    const switched = store.reload({ scope: 'open', filters: NO_FILTERS });
    expect(store.refreshing()).toBe(true);
    // A reload is on its way: Show more asks for nothing, the answer will replace the cards.
    expect(await store.more()).toBeNull();
    reloading.open();
    expect(await switched).toBe(true);
    held.open();
    expect(await paging).toBeNull();
    expect(keys(store.board()?.cards)).toEqual(['FLT-900']);
    expect(store.board()?.nextCursor).toBeNull();
    expect(store.refreshing()).toBe(false);
    expect(gets().filter((call) => call.path.includes('cursor'))).toHaveLength(1);
  });

  it('reads again every page shown when the same board is reloaded, and only the first for another query', async () => {
    const page2 = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const open = `${BOARD_PATH}?scope=open&since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
    const { store, keys, gets } = await setup({
      [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
      [`${BOARD_PATH}${SINCE}`]: ok({ ...BOARD, nextCursor: 'c1' }),
      [page2]: ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
      [open]: ok({ ...BOARD, scope: 'open', nextCursor: 'c9' }),
    });
    await store.load('FLT', LOAD);
    await store.more();
    expect(await store.reload()).toBe(true);
    expect(keys(store.board()?.cards)).toContain('FLT-600');
    expect(store.board()?.nextCursor).toBeNull();
    expect(gets().filter((call) => `GET ${call.path}` === page2)).toHaveLength(2);
    await store.reload({ scope: 'open', filters: NO_FILTERS });
    expect(keys(store.board()?.cards)).not.toContain('FLT-600');
    expect(store.board()?.nextCursor).toBe('c9');
  });

  it('reads again every page shown on a change away and back to the board shown, before the change away answered (minors line 162)', async () => {
    const page2 = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const open = `${BOARD_PATH}?scope=open&${SINCE.slice(1)}`;
    const away = gate();
    const { store, keys, gets } = await setup(
      {
        [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
        [`${BOARD_PATH}${SINCE}`]: ok({ ...BOARD, nextCursor: 'c1' }),
        [page2]: ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
        [open]: ok({ ...BOARD, scope: 'open', cards: [], nextCursor: null }),
      },
      { [open]: away.promise },
    );
    await store.load('FLT', LOAD);
    await store.more();
    const changed = store.reload({ scope: 'open', filters: NO_FILTERS });
    // Back to the board shown while the change away is on its way: equal filters, another object.
    const back = store.reload({ scope: null, filters: { ...NO_FILTERS } });
    expect(await back).toBe(true);
    away.open();
    await changed;
    expect([
      keys(store.board()?.cards).includes('FLT-600'),
      gets().filter((call) => `GET ${call.path}` === page2).length,
    ]).toEqual([true, 2]);
  });

  it('keeps the board shown when a reload of the later pages fails, and says so', async () => {
    const page2 = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const { store, keys } = await setup({
      [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
      [`${BOARD_PATH}${SINCE}`]: ok({ ...BOARD, cards: [], nextCursor: 'c1' }),
      [page2]: [
        ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
        'offline',
      ],
    });
    await store.load('FLT', LOAD);
    await store.more();
    const before = keys(store.board()?.cards);
    expect(await store.reload()).toBe(false);
    expect(keys(store.board()?.cards)).toEqual(before);
  });

  it('says whether a filter change replaced the board, and keeps the filters of the cards shown', async () => {
    const high: Filters = { ...NO_FILTERS, priority: ['high'] };
    const path = `${BOARD_PATH}?priority=high&since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
    const { store } = await setup({ [path]: ['offline', ok({ ...BOARD, cards: [] })] });
    await store.load('FLT', LOAD);
    expect(store.shown()).toEqual(LOAD);
    expect(await store.reload({ scope: null, filters: high })).toBe(false);
    expect(store.shown()).toEqual(LOAD);
    expect(store.board()?.cards.length).toBe(BOARD.cards.length);
    expect(store.refreshing()).toBe(false);
    expect(await store.reload()).toBe(true);
    expect(store.shown()).toEqual({ scope: null, filters: high });
    expect(store.board()?.cards).toEqual([]);
  });

  it('pages with the query of the cards shown after a filter change failed', async () => {
    const high: Filters = { ...NO_FILTERS, priority: ['high'] };
    const path = `${BOARD_PATH}?priority=high&since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
    const more = `${BOARD_PATH}${SINCE}&cursor=c1`;
    const { store, gets } = await setup({
      [BOARD_PATH]: ok({ ...BOARD, nextCursor: 'c1' }),
      [path]: 'offline',
      [more]: ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
    });
    await store.load('FLT', LOAD);
    await store.reload({ scope: null, filters: high });
    expect(await store.more()).toBe(true);
    expect(gets().at(-1)?.path).toBe(more.replace('GET ', ''));
  });

  it('moves at once and sends the card, the status it showed, the target and the place', async () => {
    const held = gate();
    const { store, keys, sent } = await setup(
      { [MOVE]: moved('FLT-527', 'Code review') },
      { [MOVE]: held.promise },
    );
    await store.load('FLT', LOAD);
    const moving = store.move('FLT-527', status('Code review'), { after: 'FLT-502' });
    const column = () =>
      keys(store.board()?.cards.filter((card) => card.status.name === 'Code review'));
    expect(column()).toEqual(['FLT-502', 'FLT-527']);
    held.open();
    expect(await moving).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/board/move').map((call) => call.body)).toEqual([
      {
        key: 'FLT-527',
        fromStatusId: status('To do').id,
        toStatusId: status('Code review').id,
        after: 'FLT-502',
      },
    ]);
    const card = store.board()?.cards.find((each) => each.key === 'FLT-527');
    expect(card?.lastChange?.newDisplay).toBe('Code review');
    expect(card?.ticks).toContain('2026-11-23');
    expect(column()).toEqual(['FLT-502', 'FLT-527']);
  });

  it('moves a card into the panel and back, and keeps its changed mark', async () => {
    const { store, keys } = await setup({
      [MOVE]: [
        moved('FLT-508', 'Closed', { resolution: "Won't do" }),
        moved('FLT-508', 'Reopened'),
      ],
    });
    await store.load('FLT', LOAD);
    await store.move('FLT-508', status('Closed'), {}, { resolution: "Won't do", note: 'Not now' });
    expect(keys(store.board()?.cards)).not.toContain('FLT-508');
    const done = store.board()?.done.find((card) => card.key === 'FLT-508');
    expect(done?.resolution).toBe("Won't do");
    expect(done?.changed).toBe(true);
    await store.move('FLT-508', status('Reopened'), {});
    expect(keys(store.board()?.done)).not.toContain('FLT-508');
    expect(store.board()?.cards.find((card) => card.key === 'FLT-508')?.status.name).toBe(
      'Reopened',
    );
  });

  it('sends moves one after another, each from the state the previous left', async () => {
    const held = gate();
    const { store, sent } = await setup(
      { [MOVE]: [moved('FLT-527', 'Reopened'), moved('FLT-527', 'In progress')] },
      { [MOVE]: held.promise },
    );
    await store.load('FLT', LOAD);
    const one = store.move('FLT-527', status('Reopened'), {});
    const two = store.move('FLT-527', status('In progress'), {});
    held.open();
    await Promise.all([one, two]);
    expect(
      sent('POST', '/projects/FLT/board/move').map((call) => [
        (call.body as { fromStatusId: string }).fromStatusId,
        (call.body as { toStatusId: string }).toStatusId,
      ]),
    ).toEqual([
      [status('To do').id, status('Reopened').id],
      [status('Reopened').id, status('In progress').id],
    ]);
    expect(store.board()?.cards.find((card) => card.key === 'FLT-527')?.status.name).toBe(
      'In progress',
    );
  });

  it('rolls back and reloads when a move is refused, and rolls back without a reload when it was not saved', async () => {
    const cases: [Reply, string, number][] = [
      [refused(409, 'status_changed'), 'changed', 2],
      [refused(422, 'transition_not_allowed'), 'not_allowed', 2],
      [refused(422, 'validation_failed'), 'anchor', 2],
      [refused(409, 'project_archived'), 'archived', 2],
      [refused(403, 'forbidden'), 'forbidden', 2],
      [refused(404, 'issue_not_found'), 'forbidden', 2],
      // Moves frame 20: the network or a 500 says nothing about the board, so it is not read again; the person can try the same move.
      [refused(500, 'internal'), 'not_saved', 1],
      ['offline', 'not_saved', 1],
    ];
    for (const [reply, reason, reads] of cases) {
      const held = gate();
      const { store, gets } = await setup({ [MOVE]: reply }, { [MOVE]: held.promise });
      await store.load('FLT', LOAD);
      const moving = store.move('FLT-527', status('Code review'), {});
      expect(store.board()?.cards[0]?.status.name).toBe('Code review');
      held.open();
      expect(await moving).toEqual({ ok: false, reason });
      expect(store.board()?.cards[0]?.status.name).toBe('To do');
      // Loaded again, keeping the visit.
      if (reads === 2) expect(gets().at(-1)?.path).toBe(`/projects/FLT/board${SINCE}`);
      expect(gets()).toHaveLength(reads);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  it('keeps a saved move on screen when a reload read before the move was answered comes after it', async () => {
    const post = gate();
    const read = gate();
    const { store } = await setup(
      { [MOVE]: moved('FLT-527', 'Code review') },
      { [MOVE]: post.promise, [`${BOARD_PATH}${SINCE}`]: read.promise },
    );
    await store.load('FLT', LOAD);
    const column = () => store.board()?.cards.find((card) => card.key === 'FLT-527')?.status.name;
    const moving = store.move('FLT-527', status('Code review'), {});
    // A return to the tab: the board is read while the move is on its way, and answers after it.
    const reloading = store.reload();
    post.open();
    expect(await moving).toEqual({ ok: true });
    read.open();
    expect(await reloading).toBe(true);
    expect(column()).toBe('Code review');
    expect(
      store.board()?.cards.find((card) => card.key === 'FLT-527')?.lastChange?.newDisplay,
    ).toBe('Code review');
  });

  it('keeps a saved move on screen when a held reload let go with it answers after the move', async () => {
    const post = gate();
    const read = gate();
    const { store } = await setup(
      { [MOVE]: moved('FLT-527', 'Code review') },
      { [MOVE]: post.promise, [`${BOARD_PATH}${SINCE}`]: read.promise },
    );
    await store.load('FLT', LOAD);
    const release = store.hold();
    const owed = store.reload();
    const moving = store.move('FLT-527', status('Code review'), {});
    release();
    post.open();
    await moving;
    read.open();
    await owed;
    expect(store.board()?.cards.find((card) => card.key === 'FLT-527')?.status.name).toBe(
      'Code review',
    );
  });

  it('shows what the server holds once a reload began after the move was answered', async () => {
    const { store } = await setup({ [MOVE]: moved('FLT-527', 'Code review') });
    await store.load('FLT', LOAD);
    await store.move('FLT-527', status('Code review'), {});
    // Somebody moved it on since: the server's board is the truth now.
    await store.reload();
    expect(store.board()?.cards.find((card) => card.key === 'FLT-527')?.status.name).toBe('To do');
  });

  it('gives up the moves waiting behind one that was not saved, and names them in its outcome', async () => {
    const held = gate();
    const { store, sent } = await setup(
      { [MOVE]: [refused(500, 'internal'), moved('FLT-501', 'Reopened')] },
      { [MOVE]: held.promise },
    );
    await store.load('FLT', LOAD);
    const first = store.move('FLT-449', status('In progress'), {});
    const second = store.move('FLT-501', status('Reopened'), {});
    const third = store.move('FLT-449', status('Code review'), {});
    held.open();
    expect(await first).toEqual({ ok: false, reason: 'not_saved', undone: ['FLT-501'] });
    expect(await second).toEqual({ ok: false, reason: 'dropped' });
    expect(await third).toEqual({ ok: false, reason: 'dropped' });
    expect(sent('POST', '/projects/FLT/board/move')).toHaveLength(1);
    expect(store.board()?.cards.find((card) => card.key === 'FLT-501')?.status.name).toBe('To do');
    expect(store.board()?.cards.find((card) => card.key === 'FLT-449')?.status.name).toBe(
      'Reopened',
    );
  });

  it('holds every reload while asked to, answers a refusal at once, and reads the board once when let go', async () => {
    const { store, gets } = await setup({ [MOVE]: refused(409, 'status_changed') });
    await store.load('FLT', LOAD);
    const release = store.hold();
    expect(await store.move('FLT-527', status('Code review'), {})).toEqual({
      ok: false,
      reason: 'changed',
    });
    expect(store.board()?.cards[0]?.status.name).toBe('To do');
    const later = store.reload();
    expect(gets()).toHaveLength(1);
    release();
    release();
    expect(await later).toBe(true);
    expect(gets().map((call) => call.path)).toEqual([
      '/projects/FLT/board',
      `/projects/FLT/board${SINCE}`,
    ]);
  });

  it('reads nothing when let go if no reload was asked for, and waits for the last of two holds', async () => {
    const { store, gets } = await setup();
    await store.load('FLT', LOAD);
    store.hold()();
    expect(gets()).toHaveLength(1);
    const first = store.hold();
    const second = store.hold();
    void store.reload();
    first();
    expect(gets()).toHaveLength(1);
    second();
    await vi.waitFor(() => expect(gets()).toHaveLength(2));
  });

  describe('undo', () => {
    const MOVE_ID = '019a0000-0000-7000-8000-00000000a001';
    const UNDO = 'POST /projects/FLT/undo';
    const undone = (key: string, name: string, extra: Record<string, unknown> = {}): Reply =>
      ok({
        key,
        status: status(name),
        resolution: null,
        sprint: null,
        parent: null,
        lastChange: {
          kind: 'transitioned',
          field: 'status',
          newDisplay: name,
          actor: PEOPLE.anna,
          via: 'web',
          clientName: null,
          at: '2026-11-23T09:31:00.000Z',
        },
        version: 3,
        ...extra,
      });
    const keys = (cards: readonly { key: string }[] | undefined) =>
      (cards ?? []).map((card) => card.key);
    const reopened = () =>
      keys(
        store()
          .board()
          ?.cards.filter((card) => card.status.name === 'Reopened'),
      );
    let store: () => BoardStore;

    it('puts the card back at once after the card it followed, and sends only the key and the drop’s own move, after the drop', async () => {
      const held = gate();
      const page = await setup(
        {
          [MOVE]: moved('FLT-449', 'Code review', { move: MOVE_ID }),
          [UNDO]: undone('FLT-449', 'Reopened'),
        },
        { [MOVE]: held.promise },
      );
      store = () => page.store;
      await page.store.load('FLT', LOAD);
      const drop = page.store.move('FLT-449', status('Code review'), { after: 'FLT-502' });
      expect(reopened()).toEqual(['FLT-450']);
      // Pressed before the drop's answer: it names the move once the drop is answered.
      const undo = page.store.undo('FLT-449', status('Reopened'), drop, {
        resolution: null,
        after: 'FLT-508',
      });
      expect(reopened()).toEqual(['FLT-449', 'FLT-450']);
      expect(page.sent('POST', '/projects/FLT/undo')).toHaveLength(0);
      held.open();
      expect(await drop).toEqual({ ok: true, move: MOVE_ID });
      expect(await undo).toEqual({ ok: true });
      expect(page.sent('POST', '/projects/FLT/undo').map((call) => call.body)).toEqual([
        { key: 'FLT-449', move: MOVE_ID },
      ]);
      expect(reopened()).toEqual(['FLT-449', 'FLT-450']);
      const card = page.store.board()?.cards.find((each) => each.key === 'FLT-449');
      expect(card?.lastChange?.at).toBe('2026-11-23T09:31:00.000Z');
      // The order of the whole board, as before the drop.
      expect(keys(page.store.board()?.cards)).toEqual(keys(BOARD.cards));
    });

    it('puts a card back into the panel with the resolution it had', async () => {
      const page = await setup({
        [MOVE]: moved('FLT-517', 'Reopened', { move: MOVE_ID }),
        [UNDO]: undone('FLT-517', 'Closed', { resolution: "Won't do" }),
      });
      await page.store.load('FLT', LOAD);
      const drop = page.store.move('FLT-517', status('Reopened'), {});
      const undo = page.store.undo('FLT-517', status('Closed'), drop, {
        resolution: "Won't do",
        after: 'FLT-516',
      });
      expect(keys(page.store.board()?.done)).toEqual(keys(BOARD.done));
      expect(page.store.board()?.done.at(-1)?.resolution).toBe("Won't do");
      await undo;
      expect(keys(page.store.board()?.done)).toEqual(keys(BOARD.done));
    });

    it('sends nothing for a drop that wrote nothing, takes the card back off and reads the board again', async () => {
      const page = await setup({ [MOVE]: moved('FLT-449', 'Code review') });
      await page.store.load('FLT', LOAD);
      const drop = page.store.move('FLT-449', status('Code review'), {});
      const undo = page.store.undo('FLT-449', status('Reopened'), drop, {
        resolution: null,
        after: 'FLT-508',
      });
      expect(await undo).toEqual({ ok: false, reason: 'unchanged' });
      expect(page.sent('POST', '/projects/FLT/undo')).toHaveLength(0);
      expect(page.gets()).toHaveLength(2);
    });

    it('gives up an Undo whose drop was refused, saying nothing of its own', async () => {
      const page = await setup({ [MOVE]: refused(409, 'status_changed') });
      await page.store.load('FLT', LOAD);
      const drop = page.store.move('FLT-449', status('Code review'), {});
      const undo = page.store.undo('FLT-449', status('Reopened'), drop, {
        resolution: null,
        after: 'FLT-508',
      });
      expect(await drop).toMatchObject({ ok: false, reason: 'changed' });
      expect(await undo).toEqual({ ok: false, reason: 'dropped' });
      expect(page.sent('POST', '/projects/FLT/undo')).toHaveLength(0);
    });

    it('rolls a refused Undo back and reads the board again, and only rolls back one that was not saved', async () => {
      const cases: [Reply, Record<string, unknown>, number][] = [
        [refused(409, 'moved_meanwhile'), { reason: 'moved' }, 2],
        [refused(409, 'changed_meanwhile'), { reason: 'edited' }, 2],
        [refused(409, 'place_changed'), { reason: 'place' }, 2],
        [
          {
            status: 409,
            body: { statusCode: 409, code: 'sprint_ended', message: 'Sprint 14 has ended.' },
          },
          { reason: 'sprint_ended', sprint: 'Sprint 14 has ended.' },
          2,
        ],
        [
          {
            status: 409,
            body: {
              statusCode: 409,
              code: 'epic_gone',
              message: 'FLT-180 was deleted or is no longer an epic.',
            },
          },
          { reason: 'epic_gone', epic: 'FLT-180 was deleted or is no longer an epic.' },
          2,
        ],
        [refused(404, 'move_not_found'), { reason: 'gone' }, 2],
        [refused(403, 'forbidden'), { reason: 'forbidden' }, 2],
        [refused(500, 'internal'), { reason: 'not_saved' }, 1],
      ];
      for (const [reply, outcome, reads] of cases) {
        const page = await setup({
          [MOVE]: moved('FLT-449', 'Code review', { move: MOVE_ID }),
          [UNDO]: reply,
        });
        store = () => page.store;
        await page.store.load('FLT', LOAD);
        const drop = page.store.move('FLT-449', status('Code review'), {});
        await drop;
        const undo = page.store.undo('FLT-449', status('Reopened'), drop, {
          resolution: null,
          after: 'FLT-508',
        });
        expect(reopened()).toEqual(['FLT-449', 'FLT-450']);
        expect(await undo).toEqual({ ok: false, ...outcome });
        if (reads === 1) expect(reopened()).toEqual(['FLT-450']);
        expect(page.gets()).toHaveLength(reads);
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
      }
    });
  });

  it('sends nothing for a drop where the card already is', async () => {
    const { store, sent } = await setup();
    await store.load('FLT', LOAD);
    expect(await store.move('FLT-501', status('To do'), { after: 'FLT-527' })).toEqual({
      ok: true,
    });
    expect(await store.move('FLT-501', status('To do'), {})).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/board/move')).toEqual([]);
  });

  it('answers dropped for a move of a board no longer shown', async () => {
    const held = gate();
    const { store, sent } = await setup(
      {
        [MOVE]: moved('FLT-527', 'Reopened'),
        'GET /projects/HRB': ok({ ...FLEET, key: 'HRB' }),
        'GET /projects/HRB/board': ok({ ...BOARD, cards: [] }),
        'POST /projects/HRB/board/visit': { status: 204 },
      },
      { [MOVE]: held.promise },
    );
    await store.load('FLT', LOAD);
    const first = store.move('FLT-527', status('Reopened'), {});
    const second = store.move('FLT-501', status('Reopened'), {});
    await store.load('HRB', LOAD);
    held.open();
    expect(await first).toEqual({ ok: false, reason: 'dropped' });
    expect(await second).toEqual({ ok: false, reason: 'dropped' });
    expect(store.board()?.cards).toEqual([]);
    expect(sent('POST', '/projects/FLT/board/move').length).toBeLessThanOrEqual(1);
  });

  it('sends a card back to the backlog through the order route and removes it', async () => {
    const { store, keys, sent } = await setup({
      'POST /projects/FLT/order': ok({ issues: [{ key: 'FLT-527', sprint: null, parent: null }] }),
    });
    await store.load('FLT', LOAD);
    expect(await store.toBacklog('FLT-527')).toEqual({ ok: true });
    expect(sent('POST', '/projects/FLT/order').map((call) => call.body)).toEqual([
      { keys: ['FLT-527'], sprint: null },
    ]);
    expect(keys(store.board()?.cards)).not.toContain('FLT-527');
  });

  it('puts a card refused on its way to the backlog back, and reloads', async () => {
    const { store, keys, gets } = await setup({
      'POST /projects/FLT/order': refused(409, 'sprint_ended'),
    });
    await store.load('FLT', LOAD);
    expect(await store.toBacklog('FLT-527')).toEqual({ ok: false, reason: 'changed' });
    expect(keys(store.board()?.cards)).toContain('FLT-527');
    expect(gets()).toHaveLength(2);
  });

  it('loads the people and the labels once each, for the filters', async () => {
    const { store, sent } = await setup({
      'GET /projects/FLT/people?holders=1': ok([PEOPLE.anna, PEOPLE.piotr]),
      'GET /projects/FLT/labels': ok(['auth', 'tablet']),
    });
    await store.load('FLT', LOAD);
    await store.loadPeople();
    await store.loadPeople();
    await store.loadLabels();
    expect(store.people()?.map((person) => person.name)).toEqual(['Anna K.', 'Piotr']);
    expect(store.labels()).toEqual(['auth', 'tablet']);
    expect(sent('GET', '/projects/FLT/people?holders=1')).toHaveLength(1);
  });

  it('injects nothing from the UI', async () => {
    const { store } = await setup();
    // The toast service throws when asked for (setup): a load and a refused move ask for none.
    await store.load('FLT', LOAD);
    expect(store.state()).toBe('ready');
  });

  describe('blocked chips after a move (plan decision 27)', () => {
    const blocker = (key: string, name: string): Blocker => {
      const card = [...BOARD.cards, ...BOARD.done].find((each) => each.key === key);
      return { key, title: card?.title ?? key, status: status(name), assignee: PEOPLE.tom };
    };
    const DPF_41: Blocker = {
      key: 'DPF-41',
      title: 'Update the depot tablets to the new OS build',
      status: status('To do'),
      assignee: null,
    };
    // FLT-504 blocks FLT-501 and FLT-508; FLT-508 also waits on DPF-41 and blocks FLT-502.
    const BLOCKED: Board = {
      ...BOARD,
      cards: BOARD.cards.map((card) =>
        card.key === 'FLT-501'
          ? { ...card, blockedBy: [blocker('FLT-504', 'In progress')] }
          : card.key === 'FLT-508'
            ? { ...card, blockedBy: [blocker('FLT-504', 'In progress'), DPF_41] }
            : card.key === 'FLT-502'
              ? { ...card, blockedBy: [blocker('FLT-508', 'Code review')] }
              : card,
      ),
    };
    const BLOCKED_READY = { [BOARD_PATH]: ok(BLOCKED), [`${BOARD_PATH}${SINCE}`]: ok(BLOCKED) };
    const chips = (store: BoardStore) =>
      Object.fromEntries(
        [...(store.board()?.cards ?? []), ...(store.board()?.done ?? [])]
          .filter((card) => card.blockedBy.length)
          .map((card) => [card.key, card.blockedBy.map((one) => one.key)]),
      );
    const settled = () => TestBed.inject(ApplicationRef).whenStable();

    it('takes a blocker moved to Done off the cards it blocked, and a blocked card moved to Done loses its own, without a request', async () => {
      const { store, gets } = await setup({
        ...BLOCKED_READY,
        [MOVE]: [moved('FLT-504', 'Done'), moved('FLT-508', 'Done')],
      });
      await store.load('FLT', LOAD);
      expect(chips(store)).toEqual({
        'FLT-501': ['FLT-504'],
        'FLT-508': ['FLT-504', 'DPF-41'],
        'FLT-502': ['FLT-508'],
      });
      const reads = gets().length;
      expect(await store.move('FLT-504', status('Done'), {})).toEqual({ ok: true });
      expect(chips(store)).toEqual({ 'FLT-508': ['DPF-41'], 'FLT-502': ['FLT-508'] });
      expect(await store.move('FLT-508', status('Done'), {})).toEqual({ ok: true });
      await settled();
      expect(chips(store)).toEqual({});
      expect(gets()).toHaveLength(reads);
    });

    it('reads the board once for a card dragged out of Done, and once for one an Undo puts back out of Done', async () => {
      const MOVE_ID = '019a0000-0000-7000-8000-00000000a002';
      const { store, gets } = await setup({
        ...BLOCKED_READY,
        [MOVE]: [moved('FLT-503', 'In progress'), moved('FLT-504', 'Done', { move: MOVE_ID })],
        'POST /projects/FLT/undo': ok({
          key: 'FLT-504',
          status: status('In progress'),
          resolution: null,
          sprint: null,
          parent: null,
          lastChange: null,
          version: 3,
        }),
      });
      await store.load('FLT', LOAD);
      const reads = gets().length;
      await store.move('FLT-503', status('In progress'), {});
      await settled();
      expect(gets()).toHaveLength(reads + 1);
      const drop = store.move('FLT-504', status('Done'), {});
      await drop;
      await settled();
      expect(chips(store)['FLT-501']).toBeUndefined();
      expect(gets()).toHaveLength(reads + 1);
      expect(
        await store.undo('FLT-504', status('In progress'), drop, { resolution: null, after: null }),
      ).toEqual({ ok: true });
      await settled();
      expect(gets()).toHaveLength(reads + 2);
      // The server's read brings the chip back.
      expect(chips(store)['FLT-501']).toEqual(['FLT-504']);
    });

    it('shows the status the read out of Done answers when somebody moved the card again before it', async () => {
      const three = BOARD.done.find((card) => card.key === 'FLT-503');
      if (!three) throw new Error('FLT-503 is not in Done.');
      // Between the move and the read it asked for, another person moved FLT-503 on to Code review.
      const LATER: Board = {
        ...BLOCKED,
        cards: [...BLOCKED.cards, { ...three, status: status('Code review'), resolution: null }],
        done: BLOCKED.done.filter((card) => card.key !== 'FLT-503'),
      };
      const { store, gets } = await setup({
        ...BLOCKED_READY,
        [`${BOARD_PATH}${SINCE}`]: ok(LATER),
        [MOVE]: moved('FLT-503', 'In progress'),
      });
      await store.load('FLT', LOAD);
      const reads = gets().length;
      await store.move('FLT-503', status('In progress'), {});
      await settled();
      expect(gets()).toHaveLength(reads + 1);
      const card = store.board()?.cards.find((each) => each.key === 'FLT-503');
      expect(card?.status.name).toBe('Code review');
    });

    it('reads nothing and changes no chip for a move between open statuses', async () => {
      const { store, gets } = await setup({
        ...BLOCKED_READY,
        [MOVE]: moved('FLT-504', 'Code review'),
      });
      await store.load('FLT', LOAD);
      const reads = gets().length;
      const before = chips(store);
      await store.move('FLT-504', status('Code review'), {});
      await settled();
      expect([chips(store), gets().length]).toEqual([before, reads]);
    });
  });

  // Issue preview plan, task 3.2: a change made in the board's modal patches its card (design call 41).
  describe('a patch from the preview', () => {
    const card = () => BOARD.cards.find((each) => each.key === 'FLT-501')!;
    const issueOf = (overrides: Parameters<typeof fleetIssue>[0]) =>
      fleetIssue({
        id: card().id,
        key: 'FLT-501',
        status: card().status,
        sprint: { number: 14, name: 'Sprint 14' },
        ...overrides,
      });

    it('draws the issue’s fields into its card and keeps the board’s own marks', async () => {
      const { store } = await setup();
      await store.load('FLT', LOAD);
      store.patch(issueOf({ title: 'Queue for photos', priority: 'low', assignee: PEOPLE.piotr }));
      const after = store.board()!.cards.find((each) => each.key === 'FLT-501')!;
      expect([
        after.title,
        after.priority,
        after.assignee?.name,
        after.ticks,
        after.changed,
      ]).toEqual(['Queue for photos', 'low', PEOPLE.piotr.name, card().ticks, card().changed]);
    });

    it('moves a card whose status changed into its lane, and into Done', async () => {
      const { store } = await setup();
      await store.load('FLT', LOAD);
      store.patch(issueOf({ status: status('Code review') }));
      const review = store.board()!.cards.find((each) => each.key === 'FLT-501')?.status.name;
      store.patch(issueOf({ status: status('Done'), resolution: null }));
      expect([
        review,
        store.board()!.cards.some((each) => each.key === 'FLT-501'),
        store.board()!.done.find((each) => each.key === 'FLT-501')?.status.name,
      ]).toEqual(['Code review', false, 'Done']);
    });

    it('drops the blockers of a card moved into Done', async () => {
      const waits: Blocker = {
        key: 'DPF-41',
        title: 'Depot tablets',
        status: status('To do'),
        assignee: null,
      };
      const blocked: Board = {
        ...BOARD,
        cards: BOARD.cards.map((each) =>
          each.key === 'FLT-501' ? { ...each, blockedBy: [waits] } : each,
        ),
      };
      const { store } = await setup({
        [BOARD_PATH]: ok(blocked),
        [`${BOARD_PATH}${SINCE}`]: ok(blocked),
      });
      await store.load('FLT', LOAD);
      store.patch(issueOf({ status: status('Done'), resolution: null }));
      expect(store.board()!.done.find((each) => each.key === 'FLT-501')?.blockedBy).toEqual([]);
    });

    it('takes off a card whose sprint left the board, and leaves a card not on the board alone', async () => {
      const { store } = await setup();
      await store.load('FLT', LOAD);
      const before = store.board();
      store.patch(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000999', key: 'FLT-999' }));
      const same = store.board() === before;
      store.patch(issueOf({ sprint: null }));
      expect([same, store.board()!.cards.some((each) => each.key === 'FLT-501')]).toEqual([
        true,
        false,
      ]);
    });
  });
});
