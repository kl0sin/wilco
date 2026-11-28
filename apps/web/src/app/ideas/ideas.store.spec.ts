import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { IdeasStore } from './ideas.store';
import { ideasBoard } from './testing';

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
    expect([store.state(), store.board()?.items.length, server.calls.length]).toEqual([
      'ready',
      21,
      1,
    ]);
  });

  it('takes "no board" (404 ideas_board_not_found) as a state of its own, not a failure', async () => {
    const { store } = await start({ 'GET /ideas': MISSING });
    await store.load();
    expect([store.state(), store.board()]).toEqual(['none', null]);
  });

  it('says a failed read, and keeps the board an earlier read gave', async () => {
    const { store } = await start({
      'GET /ideas': [{ status: 200, body: ideasBoard() }, 'offline'],
    });
    await store.load();
    await store.load();
    expect([store.state(), store.board()?.project.key]).toEqual(['failed', 'IDEA']);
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
      server.calls.map((call) => `${call.method} ${call.path}`),
      server.calls[1]?.body,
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
});
