import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { fleetIssue } from '../issues/testing';
import { fyAct, fyAt, fyItem, FY_PIOTR } from '../for-you/testing';
import { ForYouClient } from '../session/for-you.client';
import { nextFor } from '../session/for-you-words';
import { IdeasStore } from './ideas.store';
import { IDEA_FIELDS, IDEA_PEOPLE, ideaNumbered, ideasBoard } from './testing';

const MISSING = {
  status: 404,
  body: { statusCode: 404, code: 'ideas_board_not_found', message: 'Ideas board not found' },
};
const PROJECT = {
  id: '019aa0c0-0000-7000-8000-000000000120',
  key: 'IDEA',
  name: 'Ideas',
  description: null,
  visibility: 'organisation_read',
  kind: 'ideas',
  archivedAt: null,
  sprints: false,
};

/** The calls but the foot lines' read, which each board read sends beside it (For you plan, task 5.1). */
const reads = (server: ReturnType<typeof fakeServer>) =>
  server.calls.filter((call) => !call.path.startsWith('/me/for-you'));
const NEEDS = {
  readAt: '2026-11-30T09:00:00.000Z',
  look: null,
  needs: [
    fyItem('IDEA-3', 'Depot handover', [
      fyAct('health', FY_PIOTR, fyAt(27, 17, 5), { health: 'at_risk' }),
    ]),
  ],
  follow: [],
  older: { needs: false, follow: false },
};

async function start(routes: Parameters<typeof fakeServer>[0], who: () => Me | null = () => ANNA) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(who()), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const session = TestBed.inject(SessionStore);
  await session.load();
  return { server, session, store: TestBed.inject(IdeasStore) };
}

describe('IdeasStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the board once per load: loading until the answer, then the board', async () => {
    const { store, server } = await start({ 'GET /ideas': { status: 200, body: ideasBoard() } });
    expect([store.state(), store.board()]).toEqual(['loading', null]);
    await store.load();
    expect([store.state(), store.board()?.items.length, reads(server).length]).toEqual([
      'ready',
      21,
      1,
    ]);
  });

  it('reads a project’s own Ideas by its key, and never draws one place’s board for another (Ideas per project design, "The page")', async () => {
    const dispatch = ideasBoard({
      project: { key: 'DSPI', name: 'Dispatch', archived: false },
      items: [],
    });
    const { store, server } = await start({
      'GET /ideas': { status: 200, body: ideasBoard() },
      'GET /projects/DSPI/ideas': { status: 200, body: dispatch },
      'PUT /projects/DSPI/ideas/view': { status: 200, body: dispatch.view },
    });
    await store.load();
    expect(store.board()?.project.key).toBe('IDEA');
    const keyed = store.load('DSPI');
    // The organisation's rows are gone at once: the project's are on their way.
    expect([store.state(), store.board()]).toEqual(['loading', null]);
    await keyed;
    expect([store.base(), store.board()?.project.name]).toEqual([
      '/projects/DSPI/ideas',
      'Dispatch',
    ]);
    expect(reads(server).map((call) => call.path)).toEqual(['/ideas', '/projects/DSPI/ideas']);
    // Read again without a place, the same place is read.
    await store.load();
    expect(reads(server).at(-1)?.path).toBe('/projects/DSPI/ideas');
  });

  it('reads what needs the person on the ideas by the board’s own key, beside the board, never an assumed key (For you plan, task 5.1)', async () => {
    const dispatch = ideasBoard({
      project: { key: 'DSPI', name: 'Dispatch', archived: false },
      items: [],
    });
    const { store, server } = await start({
      'GET /ideas': { status: 200, body: ideasBoard() },
      'GET /projects/DSPI/ideas': { status: 200, body: dispatch },
      'GET /projects/DSP/ideas': { status: 200, body: dispatch },
      'GET /me/for-you?project=IDEA': { status: 200, body: NEEDS },
      'GET /me/for-you?project=DSPI': { status: 200, body: { ...NEEDS, needs: [] } },
    });
    const lines = () => server.calls.filter((call) => call.path.startsWith('/me/for-you'));
    // The organisation's: its key from the board's answer, the session naming none.
    await store.load();
    expect([...store.lines().keys()]).toEqual(['IDEA-3']);
    // A project's own Ideas by its own key, read beside the board.
    await store.load('DSPI');
    expect(store.lines().size).toBe(0);
    // Asked by the parent's address key, the answer for that key is dropped and read by the board's own.
    await store.load('DSP');
    expect(lines().map((call) => call.path)).toEqual([
      '/me/for-you?project=IDEA',
      '/me/for-you?project=DSPI',
      '/me/for-you?project=DSP',
      '/me/for-you?project=DSPI',
    ]);
  });

  it('opens in place an idea the page’s frame shows, until the next read takes the server’s word (For you design, "The foot line on the work")', async () => {
    const { store } = await start({
      'GET /ideas': { status: 200, body: ideasBoard() },
      'GET /me/for-you?project=IDEA': { status: 200, body: NEEDS },
    });
    await store.load();
    TestBed.inject(ForYouClient).seen('IDEA-3');
    expect(store.lines().get('IDEA-3')?.opened).toBe(true);
    expect(nextFor(['IDEA-3'], store.lines(), null)).toBeNull();
    await store.load();
    expect(store.lines().get('IDEA-3')?.opened).toBe(false);
  });

  it('draws no foot line and still shows the board when that read fails', async () => {
    const { store } = await start({
      'GET /ideas': { status: 200, body: ideasBoard() },
      'GET /me/for-you?project=IDEA': 'offline',
    });
    await store.load();
    expect([store.state(), store.lines().size]).toEqual(['ready', 0]);
  });

  it('takes a project the person cannot read (404 project_not_found) as missing, and one without Ideas as none', async () => {
    const { store } = await start({
      'GET /projects/DSP/ideas': [
        {
          status: 404,
          body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
        },
        MISSING,
      ],
    });
    await store.load('DSP');
    expect([store.state(), store.board()]).toEqual(['missing', null]);
    await store.load('DSP');
    expect(store.state()).toBe('none');
  });

  it('drops a live answer that left before one’s own reorder, so the row never flickers back (review 2026-12-11)', async () => {
    const { store, server } = await start({
      'GET /ideas': { status: 200, body: ideasBoard() },
      'POST /projects/IDEA/order': { status: 200, body: { issues: [], move: null } },
    });
    await store.load();
    const [first, second] = store.board()!.items.map((item) => item.key);
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).includes('/ideas')) await gate;
      return server.fetch(input, init);
    });
    const live = store.load(store.at(), true);
    await new Promise((resolve) => setTimeout(resolve));
    const moved = store.move(second!, { before: first! }, async (apply) => apply());
    await new Promise((resolve) => setTimeout(resolve));
    open();
    await live;
    await moved;
    expect(
      store
        .board()!
        .items.slice(0, 2)
        .map((item) => item.key),
    ).toEqual([second, first]);
  });

  it('keeps the view the page shows when a live answer left before it was made the board’s default (night CI 2026-12-13)', async () => {
    const { store, server } = await start({ 'GET /ideas': { status: 200, body: ideasBoard() } });
    await store.load();
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).includes('/ideas')) await gate;
      return server.fetch(input, init);
    });
    const live = store.load(store.at(), true);
    await new Promise((resolve) => setTimeout(resolve));
    const made = { ...store.board()!.boardView, sort: 'title' };
    store.patchBoard({ boardView: made });
    open();
    await live;
    expect(store.board()!.boardView).toEqual(made);
  });

  it('drops a live answer that left before a save in the pane, so the row keeps the saved owner (night CI 2026-12-11)', async () => {
    const { store, server } = await start({ 'GET /ideas': { status: 200, body: ideasBoard() } });
    await store.load();
    const row = store.board()!.items[0]!;
    let open = () => undefined as void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).includes('/ideas')) await gate;
      return server.fetch(input, init);
    });
    const live = store.load(store.at(), true);
    await new Promise((resolve) => setTimeout(resolve));
    const maja = { id: '019aa0c0-0000-7000-8000-00000000a0a5', name: 'Maja W.', image: null };
    store.patch(fleetIssue({ key: row.key, assignee: maja, version: row.version + 1 }));
    open();
    await live;
    expect(store.board()!.items[0]!.owner?.name).toBe('Maja W.');
  });

  describe('a live answer beside one’s own saves (review 2026-12-12)', () => {
    const LATER = 'Photos sync over the depot Wi-Fi';
    /** The board, then the same board with another person's change to its second idea. */
    const twice = () => {
      const board = ideasBoard();
      const later = {
        ...board,
        items: board.items.map((item, i) =>
          i === 1 ? { ...item, title: LATER, version: item.version + 1 } : item,
        ),
      };
      return [
        { status: 200, body: board },
        { status: 200, body: later },
      ];
    };
    /** Holds every read of the board until `open`. */
    const hold = (server: Awaited<ReturnType<typeof start>>['server']) => {
      let open = () => undefined as void;
      const gate = new Promise<void>((resolve) => (open = resolve));
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if ((init?.method ?? 'GET') === 'GET' && String(input).includes('/ideas')) await gate;
        return server.fetch(input, init);
      });
      return () => open();
    };

    it('paints a live answer that left before a pane read the idea again after a refused save, keeping the idea as that read showed it', async () => {
      const { store, server } = await start({ 'GET /ideas': twice() });
      await store.load();
      const row = store.board()!.items[0]!;
      const open = hold(server);
      const live = store.load(store.at(), true);
      await new Promise((resolve) => setTimeout(resolve));
      // A 409 in the pane: IssueStore reads the idea again and hands it on, with another person's owner.
      const maja = { id: '019aa0c0-0000-7000-8000-00000000a0a5', name: 'Maja W.', image: null };
      store.patch(fleetIssue({ key: row.key, assignee: maja, version: row.version + 1 }));
      open();
      await live;
      expect([store.board()!.items[0]!.owner?.name, store.board()!.items[1]!.title]).toEqual([
        'Maja W.',
        LATER,
      ]);
    });

    it('paints a live answer that left before a save in place that was refused (not a conflict)', async () => {
      const row = ideasBoard().items[0]!;
      const { store, server } = await start({
        'GET /ideas': twice(),
        [`PATCH /issues/${row.key}`]: {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'forbidden' },
        },
      });
      await store.load();
      const open = hold(server);
      const live = store.load(store.at(), true);
      await new Promise((resolve) => setTimeout(resolve));
      expect(await store.edit(row.key, { assigneeId: null })).toEqual({
        ok: false,
        reason: 'forbidden',
      });
      open();
      await live;
      expect(store.board()!.items[1]!.title).toBe(LATER);
    });
  });

  it('takes "no board" (404 ideas_board_not_found) as a state of its own, not a failure', async () => {
    const { store } = await start({ 'GET /ideas': MISSING });
    await store.load();
    expect([store.state(), store.board()]).toEqual(['none', null]);
  });

  it('says a failed read, and keeps the board and the foot lines an earlier read gave', async () => {
    const { store } = await start({
      'GET /ideas': [{ status: 200, body: ideasBoard() }, 'offline'],
      'GET /me/for-you?project=IDEA': { status: 200, body: NEEDS },
    });
    await store.load();
    await store.load();
    expect([store.state(), store.board()?.project.key, [...store.lines().keys()]]).toEqual([
      'failed',
      'IDEA',
      ['IDEA-3'],
    ]);
  });

  it('starts the board from the template as Ideas, IDEA, reads the session again and then the board', async () => {
    let me: Me = ANNA;
    const { store, server, session } = await start(
      {
        'GET /ideas': [MISSING, { status: 200, body: ideasBoard({ items: [] }) }],
        'POST /projects': { status: 201, body: PROJECT },
      },
      () => me,
    );
    await store.load();
    me = { ...ANNA, ideasBoard: { key: 'IDEA', onBoard: true, archived: false } };
    const result = await store.start();
    expect([
      result.ok,
      reads(server).map((call) => `${call.method} ${call.path}`),
      reads(server)[1]?.body,
      session.ideasBoard(),
      store.state(),
    ]).toEqual([
      true,
      ['GET /ideas', 'POST /projects', 'GET /ideas'],
      { key: 'IDEA', name: 'Ideas', template: 'ideas' },
      { key: 'IDEA', onBoard: true, archived: false },
      'ready',
    ]);
  });

  it('shows nobody the board of the person who signed out', async () => {
    let me: Me | null = ANNA;
    const { store, session } = await start(
      { 'GET /ideas': { status: 200, body: ideasBoard() } },
      () => me,
    );
    await store.load();
    store.leaveFrom('IDEA-3', 400);
    await session.signOut();
    me = PIOTR;
    await session.refresh();
    expect([store.board(), store.state(), store.focusedKey()]).toEqual([null, 'loading', null]);
  });

  it('keeps the row and the scroll a list left from until Back takes them, once', async () => {
    const { store } = await start({ 'GET /ideas': { status: 200, body: ideasBoard() } });
    store.leaveFrom('IDEA-24', 1840);
    expect([store.focusedKey(), store.takeSpot(), store.takeSpot()]).toEqual([
      'IDEA-24',
      { key: 'IDEA-24', scrollY: 1840 },
      null,
    ]);
  });

  describe('the row at work (ideas plan, tasks 3.1 and 3.2)', () => {
    const IDEA_3 = ideaNumbered(3);
    const UPDATE_ID = '019aa0c0-0000-7000-8000-000000009001';
    const posted = (health: string, body: string) => ({
      id: UPDATE_ID,
      issueKey: 'IDEA-3',
      author: IDEA_PEOPLE.jan,
      occurredAt: '2026-11-27T09:00:00.000Z',
      via: 'web',
      clientName: null,
      body,
      version: 1,
      editedAt: null,
      deleted: null,
      health,
    });
    /** `PATCH /issues/IDEA-3` answers the issue: its owner, values and version, which the row takes. */
    const patched = (change: Partial<Parameters<typeof fleetIssue>[0]> = {}) =>
      fleetIssue({
        key: 'IDEA-3',
        projectKey: 'IDEA',
        projectKind: 'ideas',
        title: IDEA_3.title,
        assignee: IDEA_3.owner,
        customValues: IDEA_3.customValues,
        version: 2,
        updatedAt: '2026-11-27T09:00:00.000Z',
        ...change,
      });
    const row = (store: IdeasStore, key = 'IDEA-3') =>
      store.board()?.items.find((item) => item.key === key);

    it('posts an update with its id and draws the row from the answer, nothing before it', async () => {
      const { store, server } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'POST /issues/IDEA-3/updates': {
          status: 201,
          body: posted('at_risk', 'Photos pile up offline.'),
        },
      });
      await store.load();
      const sending = store.postUpdate('IDEA-3', {
        id: UPDATE_ID,
        health: 'at_risk',
        body: 'Photos pile up offline.',
      });
      expect(row(store)?.latestUpdate?.health).toBe('on_track');
      const result = await sending;
      expect([result.ok, server.calls.at(-1)?.body, row(store)?.latestUpdate]).toEqual([
        true,
        { id: UPDATE_ID, health: 'at_risk', body: 'Photos pile up offline.' },
        {
          id: UPDATE_ID,
          health: 'at_risk',
          body: 'Photos pile up offline.',
          author: IDEA_PEOPLE.jan,
          occurredAt: '2026-11-27T09:00:00.000Z',
          editedAt: null,
        },
      ]);
    });

    it('keeps the row as it was when the post is refused', async () => {
      const { store } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'POST /issues/IDEA-3/updates': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
        },
      });
      await store.load();
      const result = await store.postUpdate('IDEA-3', {
        id: UPDATE_ID,
        health: 'off_track',
        body: '',
      });
      expect([result.ok, row(store)?.latestUpdate]).toEqual([false, IDEA_3.latestUpdate]);
    });

    it('takes an update back by deleting it, then reads the board again for the health before it', async () => {
      const { store, server } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'DELETE /comments/019aa0c0-0000-7000-8000-000000009001': { status: 204 },
      });
      await store.load();
      const result = await store.takeBack(UPDATE_ID);
      expect([result.ok, reads(server).map((call) => `${call.method} ${call.path}`)]).toEqual([
        true,
        ['GET /ideas', `DELETE /comments/${UPDATE_ID}`, 'GET /ideas'],
      ]);
    });

    it('saves an owner or a field by PATCH with the row’s version, and the row takes the answer’s values and version', async () => {
      const { store, server } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'PATCH /issues/IDEA-3': {
          status: 200,
          body: patched({ assignee: IDEA_PEOPLE.piotr, version: 2 }),
        },
      });
      await store.load();
      const outcome = await store.edit('IDEA-3', { assigneeId: IDEA_PEOPLE.piotr.id });
      expect([outcome, server.calls.at(-1)?.body, row(store)?.owner, row(store)?.version]).toEqual([
        { ok: true },
        { version: 1, assigneeId: IDEA_PEOPLE.piotr.id },
        IDEA_PEOPLE.piotr,
        2,
      ]);
    });

    it('queues the saves of one row, each sent with the version the one before it answered', async () => {
      const impact = IDEA_FIELDS.impact;
      const { store, server } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'PATCH /issues/IDEA-3': [
          { status: 200, body: patched({ assignee: IDEA_PEOPLE.piotr, version: 2 }) },
          {
            status: 200,
            body: patched({
              assignee: IDEA_PEOPLE.piotr,
              customValues: { ...IDEA_3.customValues, [impact.id]: impact.options[1]!.id },
              version: 3,
            }),
          },
        ],
      });
      await store.load();
      const first = store.edit('IDEA-3', { assigneeId: IDEA_PEOPLE.piotr.id });
      const second = store.edit('IDEA-3', { customValues: { [impact.id]: impact.options[1]!.id } });
      expect(await Promise.all([first, second])).toEqual([{ ok: true }, { ok: true }]);
      expect(
        server.calls.filter((call) => call.method === 'PATCH').map((call) => call.body),
      ).toEqual([
        { version: 1, assigneeId: IDEA_PEOPLE.piotr.id },
        { version: 2, customValues: { [impact.id]: impact.options[1]!.id } },
      ]);
      expect([row(store)?.version, row(store)?.customValues[impact.id]]).toEqual([
        3,
        impact.options[1]!.id,
      ]);
    });

    it('reads the board again on a 409, so the row shows the other person’s change', async () => {
      const changed = ideasBoard({
        items: ideasBoard().items.map((item) =>
          item.key === 'IDEA-3' ? { ...item, owner: IDEA_PEOPLE.tom, version: 4 } : item,
        ),
      });
      const { store } = await start({
        'GET /ideas': [
          { status: 200, body: ideasBoard() },
          { status: 200, body: changed },
        ],
        'PATCH /issues/IDEA-3': {
          status: 409,
          body: { statusCode: 409, code: 'version_conflict', message: 'Conflict' },
        },
      });
      await store.load();
      const outcome = await store.edit('IDEA-3', { assigneeId: IDEA_PEOPLE.piotr.id });
      expect([outcome, row(store)?.owner, row(store)?.version]).toEqual([
        { ok: false, reason: 'conflict' },
        IDEA_PEOPLE.tom,
        4,
      ]);
    });

    it('keeps the row as it was on any other refusal, and drops the saves queued behind it', async () => {
      const { store, server } = await start({
        'GET /ideas': { status: 200, body: ideasBoard() },
        'PATCH /issues/IDEA-3': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
        },
      });
      await store.load();
      const first = store.edit('IDEA-3', { assigneeId: IDEA_PEOPLE.piotr.id });
      const second = store.edit('IDEA-3', { assigneeId: IDEA_PEOPLE.tom.id });
      expect(await Promise.all([first, second])).toEqual([
        { ok: false, reason: 'forbidden' },
        { ok: false, reason: 'dropped' },
      ]);
      expect([row(store)?.owner, server.calls.filter((c) => c.method === 'PATCH').length]).toEqual([
        IDEA_3.owner,
        1,
      ]);
    });
  });

  it('patches a row from an issue the preview’s pane saved: its title, owner, fields and version, nothing else (issue preview plan 4b.3)', async () => {
    const { store } = await start({ 'GET /ideas': { status: 200, body: ideasBoard() } });
    await store.load();
    const before = store.board()!.items.find((row) => row.key === 'IDEA-3')!;
    store.patch(
      fleetIssue({
        key: 'IDEA-3',
        title: 'Drivers keep working without signal',
        assignee: IDEA_PEOPLE.maja,
        customValues: { [IDEA_FIELDS.impact.id]: IDEA_FIELDS.impact.options![0]!.id },
        version: before.version + 1,
        updatedAt: '2026-11-27T10:00:00.000Z',
      }),
    );
    const after = store.board()!.items.find((row) => row.key === 'IDEA-3')!;
    expect(after).toEqual({
      ...before,
      title: 'Drivers keep working without signal',
      owner: IDEA_PEOPLE.maja,
      customValues: { [IDEA_FIELDS.impact.id]: IDEA_FIELDS.impact.options![0]!.id },
      version: before.version + 1,
      updatedAt: '2026-11-27T10:00:00.000Z',
    });
  });
});
