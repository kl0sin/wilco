import { TestBed } from '@angular/core/testing';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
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

async function setUp(at: string | null) {
  const server = fakeServer({
    'GET /ideas': { status: 200, body: ORG },
    'GET /projects/DSPI/ideas': { status: 200, body: DSPI },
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
});
