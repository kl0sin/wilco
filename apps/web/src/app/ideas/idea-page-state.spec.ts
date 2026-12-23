import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { IdeaPageState } from './idea-page-state';
import { IdeasStore } from './ideas.store';
import { ideaState } from './page-testing';
import { ideasBoard } from './testing';

const ME: Me = {
  ...ANNA,
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
  ideasBoards: [
    { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false },
    { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', onBoard: true, archived: false },
  ],
};
const ORG = ideasBoard();
const DSPI = ideasBoard({ project: { key: 'DSPI', name: 'Dispatch', archived: false } });

async function setUp(at: string | null, boards: readonly Reply[] = [{ status: 200, body: DSPI }]) {
  const server = fakeServer({
    'GET /ideas': { status: 200, body: ORG },
    'GET /projects/DSPI/ideas': boards,
    'GET /ideas/IDEA-3': { status: 200, body: ideaState(3) },
    'GET /ideas/DSPI-1': { status: 200, body: ideaState(3) },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      IdeaPageState,
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(ME), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const list = TestBed.inject(IdeasStore);
  await list.load(at);
  server.calls.length = 0;
  return { list, page: TestBed.inject(IdeaPageState), server };
}

describe('IdeaPageState, an idea of another place than the list’s (review of delivery 2, finding 2)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a project’s idea’s board for itself under the organisation’s list, which stays where it was', async () => {
    const { list, page, server } = await setUp(null);
    await page.open('DSPI-1');
    expect([list.at(), list.board()?.project.key, page.board()?.project.key]).toEqual([
      null,
      'IDEA',
      'DSPI',
    ]);
    expect(server.calls.map((call) => call.path)).toEqual([
      '/ideas/DSPI-1',
      '/projects/DSPI/ideas',
    ]);
  });

  it('reads the organisation’s idea’s board for itself under a project’s list, which stays where it was', async () => {
    const { list, page } = await setUp('DSPI');
    await page.open('IDEA-3');
    expect([list.at(), list.board()?.project.key, page.board()?.project.key]).toEqual([
      'DSPI',
      'DSPI',
      'IDEA',
    ]);
  });

  it('takes the list’s board, read once, for an idea of the list’s own place', async () => {
    const { list, page, server } = await setUp('DSPI');
    await page.open('DSPI-1');
    expect(page.board()).toBe(list.board());
    expect(server.calls.map((call) => call.path)).toEqual(['/ideas/DSPI-1']);
  });

  // Minors round 5: a live read's catch-up on the page's first load reads the idea again while its board is on its way. The first fix kept the board but still showed the idea without it meanwhile (Details 614 → 221 → 695, review C1); main dropped the board for good.
  it('shows an idea read again before its board answers only with the board', async () => {
    const { page, server } = await setUp(null);
    const { release } = holdBoards(server);
    const shown = published(page);
    const opened = page.open('DSPI-1');
    const again = page.refresh('DSPI-1');
    // Both reads of the idea have answered; the board's is held.
    await vi.waitFor(() => expect(asked(server, '/ideas/DSPI-1')).toBe(2));
    release(0);
    await Promise.all([opened, again]);
    expect([shown, !!page.stateOf('DSPI-1')]).toEqual([['DSPI'], true]);
  });

  // Review C2: the same idea opened twice within one board read, the older open answering last with a failed board read, nulled the board the newer one had.
  it('keeps the newest open’s board when an older open of the same idea answers last', async () => {
    // The server answers in the order the reads reach it: the newer open's first, then the older's, which fails.
    const { page, server } = await setUp(null, [
      { status: 200, body: DSPI },
      { status: 500, body: { statusCode: 500, code: 'internal', message: 'Internal' } },
    ]);
    const { release, boards } = holdBoards(server);
    const older = page.open('DSPI-1');
    const newer = page.open('DSPI-1');
    await vi.waitFor(() => expect(boards()).toBe(2));
    release(1);
    await newer;
    release(0);
    await older;
    expect([page.board()?.project.key, !!page.stateOf('DSPI-1')]).toEqual(['DSPI', true]);
  });
});

/** Holds each read of the board until `release(n)` for the n-th (`boards`: how many were asked), the rest answering at once. */
function holdBoards(server: ReturnType<typeof fakeServer>): {
  release: (n: number) => void;
  boards: () => number;
} {
  const gates: (() => void)[] = [];
  const held = [0, 1].map((n) => new Promise<void>((done) => (gates[n] = done)));
  let boards = 0;
  vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
    if (String(input).endsWith('/projects/DSPI/ideas')) await held[boards++];
    return server.fetch(input, init);
  });
  return { release: (n) => gates[n]!(), boards: () => boards };
}

function asked(server: ReturnType<typeof fakeServer>, path: string): number {
  return server.calls.filter((call) => call.path === path).length;
}

/** The board's project each time the idea's state is published, as the page would draw it then. */
function published(page: IdeaPageState): (string | undefined)[] {
  const shown: (string | undefined)[] = [];
  const answer = (page as unknown as { answer: WritableSignal<{ state: unknown } | null> }).answer;
  const set = answer.set.bind(answer);
  vi.spyOn(answer, 'set').mockImplementation((value) => {
    if (value?.state) shown.push(page.board()?.project.key);
    set(value);
  });
  return shown;
}
