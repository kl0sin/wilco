import { Location } from '@angular/common';
import { SpyLocation, provideLocationMocks } from '@angular/common/testing';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { IdeasPlace } from '@wilco/contracts';
import {
  ideasEntry,
  ideasOfProject,
  ideasPlaceWords,
  ideasRedirect,
  isIdeaKey,
  parentOf,
  placesFirst,
} from './ideas-places';
import { SessionClient } from './session.client';
import { SessionStore } from './session.store';
import { ANNA } from './testing';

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

  it('knows an idea’s key before the issue is read by its project’s exact key, never by its letters', () => {
    const session = (board: string | null, places: readonly IdeasPlace[]) =>
      ({
        ideasBoard: () => (board ? { key: board } : null),
        me: () => ({ ideasBoards: places }),
      }) as unknown as SessionStore;
    const reads = session('IDEA', [IDEA, DSPI]);
    expect([
      isIdeaKey(reads, 'IDEA-3'),
      isIdeaKey(reads, 'DSPI-1'),
      isIdeaKey(reads, 'DSP-12'),
      isIdeaKey(reads, 'IDEAS-1'),
      isIdeaKey(reads, 'DSPIX-1'),
      isIdeaKey(session('IDEA', []), 'IDEA-3'),
      isIdeaKey(session(null, [DSPI]), 'IDEA-3'),
      isIdeaKey(session(null, []), 'DSPI-1'),
    ]).toEqual([true, true, false, false, false, true, false, false]);
  });

  it('names an idea’s place only when there is more than one', () => {
    expect(ideasPlaceWords([IDEA], 'IDEA')).toBeNull();
    expect(ideasPlaceWords([IDEA, DSPI], 'IDEA')).toBe("in the organisation's ideas");
    expect(ideasPlaceWords([IDEA, DSPI], 'DSPI')).toBe("in Dispatch's ideas");
    expect(ideasPlaceWords([IDEA, DSPI], 'NOPE')).toBeNull();
  });

  it('sends the Ideas’ own key’s pages to the project’s: its list, Board and Backlog to its Ideas, its Members to the project’s Members; the organisation’s Board and Backlog to its list under its own key; any other key stays', () => {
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
      '/projects/IDEA/ideas',
      '/projects/IDEA/ideas',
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

@Component({ template: '<p i18n>the places</p>' })
class Places {}
@Component({ template: '<p i18n>a list</p>' })
class List {}

describe('Workspace › Ideas, chosen before anything draws (Ideas per project design, "Workspace › Ideas")', () => {
  it('is the places with two or more, the one place’s list with one, today’s list with none', () => {
    const archived = { ...DSPI, archived: true };
    expect([
      ideasEntry([IDEA, DSPI], false),
      ideasEntry([IDEA, DSPI], true),
      ideasEntry([DSPI], false),
      ideasEntry([DSPI], true),
      ideasEntry([IDEA], true),
      ideasEntry([IDEA, archived], false),
      ideasEntry([{ ...IDEA, archived: true }, DSPI], false),
      ideasEntry([], false),
      ideasEntry([DSPI, { ...DSPI, key: 'DPFI', parentKey: 'DPF' }], true),
    ]).toEqual([
      'places',
      ['/projects', 'IDEA', 'ideas'],
      ['/projects', 'DSP', 'ideas'],
      ['/projects', 'DSP', 'ideas'],
      'list',
      'list',
      'places',
      'list',
      'places',
    ]);
  });

  async function at(url: string, places: readonly IdeasPlace[]) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'ideas',
            canMatch: [() => placesFirst(inject(SessionStore), inject(Router))],
            component: Places,
          },
          { path: 'ideas', component: List },
          { path: 'projects/:key/ideas', component: List },
        ]),
        provideLocationMocks(),
        {
          provide: SessionClient,
          useValue: { me: () => Promise.resolve({ ...ANNA, ideasBoards: places }) },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    return [TestBed.inject(Router).url, harness.routeNativeElement?.textContent];
  }

  it('draws the places at /ideas for a person who reads two', async () => {
    expect(await at('/ideas', [IDEA, DSPI])).toEqual(['/ideas', 'the places']);
  });

  it('lands /ideas with any query on the organisation’s list under its own key, the query as it was', async () => {
    expect(
      await at('/ideas?stage=Being%20built&stage=Shipped&tab=brief&view=v1', [IDEA, DSPI]),
    ).toEqual([
      '/projects/IDEA/ideas?stage=Being%20built&stage=Shipped&tab=brief&view=v1',
      'a list',
    ]);
  });

  it('keeps /ideas and its query as they are for a person who reads the organisation’s alone', async () => {
    expect(await at('/ideas?health=at_risk&tab=brief', [IDEA])).toEqual([
      '/ideas?health=at_risk&tab=brief',
      'a list',
    ]);
    TestBed.resetTestingModule();
    expect(await at('/ideas', [IDEA, { ...DSPI, archived: true }])).toEqual(['/ideas', 'a list']);
  });

  it('replaces a pasted address, so Back never comes to it again, and keeps the page a click in the app came from', async () => {
    await at('/ideas?tab=brief', [IDEA, DSPI]);
    const location = TestBed.inject(Location) as SpyLocation;
    expect(location.urlChanges.at(-1)).toBe('replace: /projects/IDEA/ideas?tab=brief');
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/projects/DSP/ideas');
    await router.navigateByUrl('/ideas?view=v1');
    expect([router.url, location.urlChanges.slice(-2)]).toEqual([
      '/projects/IDEA/ideas?view=v1',
      ['/projects/DSP/ideas', '/projects/IDEA/ideas?view=v1'],
    ]);
  });

  it('opens a project’s Ideas for a person who reads it alone', async () => {
    expect(await at('/ideas?tab=brief', [DSPI])).toEqual([
      '/projects/DSP/ideas?tab=brief',
      'a list',
    ]);
  });
});
