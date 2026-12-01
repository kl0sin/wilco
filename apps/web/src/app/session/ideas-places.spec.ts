import type { IdeasPlace } from '@wilco/contracts';
import { ideasOfProject, ideasPlaceWords, ideasRedirect, parentOf } from './ideas-places';
import type { SessionStore } from './session.store';

const IDEA: IdeasPlace = {
  key: 'IDEA',
  parentKey: null,
  name: 'Ideas',
  onBoard: true,
  archived: false,
};
const DSPI: IdeasPlace = {
  key: 'DSPI',
  parentKey: 'DSP',
  name: 'Dispatch',
  onBoard: true,
  archived: false,
};

describe('the Ideas a person reads (Ideas per project design)', () => {
  it('finds a project’s own live Ideas, and the project an Ideas belongs to', () => {
    expect(ideasOfProject([IDEA, DSPI], 'DSP')).toBe(DSPI);
    expect(ideasOfProject([IDEA, { ...DSPI, archived: true }], 'DSP')).toBeNull();
    expect(ideasOfProject([IDEA, DSPI], 'DPF')).toBeNull();
    expect([
      parentOf([IDEA, DSPI], 'DSPI'),
      parentOf([IDEA, DSPI], 'IDEA'),
      parentOf([], 'DSP'),
    ]).toEqual(['DSP', null, null]);
  });

  it('names an idea’s place only when there is more than one', () => {
    expect(ideasPlaceWords([IDEA], 'IDEA')).toBeNull();
    expect(ideasPlaceWords([IDEA, DSPI], 'IDEA')).toBe("in the organisation's ideas");
    expect(ideasPlaceWords([IDEA, DSPI], 'DSPI')).toBe("in Dispatch's ideas");
    expect(ideasPlaceWords([IDEA, DSPI], 'NOPE')).toBeNull();
  });

  it('sends the Ideas’ own key’s pages to the project’s: its list, Board and Backlog to its Ideas, its Members to the project’s Members; the organisation’s Board and Backlog to /ideas; any other key stays', () => {
    const session = {
      ideasBoard: () => ({ key: 'IDEA', onBoard: true, archived: false }),
      me: () => ({ ideasBoards: [IDEA, DSPI] }),
    } as unknown as SessionStore;
    const pages = ['issues', 'board', 'backlog', 'members'] as const;
    expect(pages.map((page) => ideasRedirect(session, 'DSPI', page))).toEqual([
      '/projects/DSP/ideas',
      '/projects/DSP/ideas',
      '/projects/DSP/ideas',
      '/projects/DSP/members',
    ]);
    expect(pages.map((page) => ideasRedirect(session, 'IDEA', page))).toEqual([
      null,
      '/ideas',
      '/ideas',
      null,
    ]);
    expect(pages.map((page) => ideasRedirect(session, 'DSP', page))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});
