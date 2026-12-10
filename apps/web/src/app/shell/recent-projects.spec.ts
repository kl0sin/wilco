import { Component, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type Params } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { routes } from '../app.routes';
import { ProjectsStore } from '../projects/projects.store';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import {
  LAST_VIEWS_MAX,
  lastView,
  lastViewIn,
  projectHome,
  readRecent,
  rememberLastView,
  rememberRecent,
  switchTarget,
  switcherRows,
} from './recent-projects';
import { DEPOT, DISPATCH, projectItem } from './testing';

const ME = ANNA.user.id;

describe('recent projects', () => {
  beforeEach(() => localStorage.clear());

  it('lists the recent projects of this browser first, newest first, and keeps at most five', async () => {
    rememberRecent('OPS', ME);
    expect(readRecent(ME)).toEqual(['OPS']);
    for (const key of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']) rememberRecent(key, ME);
    expect(readRecent(ME)).toEqual(['A6', 'A5', 'A4', 'A3', 'A2']);
    // A project visited again moves to the top once, never twice in the list.
    rememberRecent('A4', ME);
    expect(readRecent(ME)).toEqual(['A4', 'A6', 'A5', 'A3', 'A2']);
    const rows = [
      { key: 'FLT', name: 'Fleet' },
      { key: 'OPS', name: 'Operations' },
      { key: 'A2', name: 'Two' },
    ];
    expect(switcherRows(rows, ['A2', 'OPS'], '').map((row) => row.key)).toEqual([
      'A2',
      'OPS',
      'FLT',
    ]);
  });
  it('falls back to the first projects when storage is empty, unreadable or blocked', () => {
    localStorage.setItem(`wilco.recent-projects.${ME}`, '{not json');
    expect(readRecent(ME)).toEqual([]);
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(readRecent(ME)).toEqual([]);
      expect(() => rememberRecent('FLT', ME)).not.toThrow();
    } finally {
      Storage.prototype.getItem = original;
    }
  });
  it('finds a project by name or key and stays short among hundreds', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ key: `P${i}`, name: `Project ${i}` }));
    expect(switcherRows(many, [], '').length).toBe(5);
    expect(switcherRows(many, [], 'project').length).toBe(8);
    expect(switcherRows(many, [], 'p29').map((row) => row.key)).toEqual([
      'P29',
      'P290',
      'P291',
      'P292',
      'P293',
      'P294',
      'P295',
      'P296',
    ]);
    expect(switcherRows([{ key: 'OPS', name: 'Operations' }], [], 'nothing')).toEqual([]);
  });
  it("keeps each person's recent projects apart: another person on this browser starts with none, and nobody's list is cleared", () => {
    rememberRecent('OPS', ME);
    expect([readRecent('someone-else'), readRecent(null)]).toEqual([[], []]);
    rememberRecent('FLT', 'someone-else');
    expect([readRecent(ME), readRecent('someone-else')]).toEqual([['OPS'], ['FLT']]);
  });
  it('keeps the view when switching: Board stays Board, an issue or a section goes to the view', () => {
    expect([
      switchTarget('/projects/FLT/board?scope=open', 'OPS'),
      switchTarget('/projects/FLT/backlog', 'OPS'),
      switchTarget('/projects/FLT/settings/types', 'OPS'),
      switchTarget('/projects/FLT/issues?type=Bug', 'OPS'),
      switchTarget('/projects/FLT/releases', 'OPS'),
      switchTarget('/issues/FLT-4', 'OPS'),
    ]).toEqual([
      '/projects/OPS/board',
      '/projects/OPS/backlog',
      '/projects/OPS/settings',
      '/projects/OPS/issues',
      // A view the other project may not have, an issue: the project as a whole, which opens on its own last view.
      '/projects/OPS',
      '/projects/OPS',
    ]);
  });
});

describe('the view a project opens on', () => {
  const ID = DISPATCH.id;
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the view of the five a project opens on, a release page as Releases, never Members, Settings or an issue', () => {
    expect(
      [
        '/projects/DSP/issues?type=Bug',
        '/projects/DSP/backlog',
        '/projects/DSP/board#x',
        '/projects/DSP/ideas',
        '/projects/DSP/releases/2.4',
        '/projects/DSP/members',
        '/projects/DSP/settings/types',
        '/projects/DSP',
        '/issues/DSP-4',
      ].map(lastViewIn),
    ).toEqual(['issues', 'backlog', 'board', 'ideas', 'releases', null, null, null, null]);
  });
  it('remembers the last view by project and person, keeps the newest 50, and reads nothing it cannot trust', () => {
    expect(lastView(ID, ME)).toBeNull();
    rememberLastView(ID, 'board', ME);
    rememberLastView(ID, 'backlog', ME);
    expect(lastView(ID, ME)).toBe('backlog');
    // Another person on the same browser starts with none; nobody signed in keeps nothing.
    expect([lastView(ID, PIOTR.user.id), lastView(ID, null)]).toEqual([null, null]);
    rememberLastView(ID, 'board', null);
    for (let i = 0; i < LAST_VIEWS_MAX; i++) rememberLastView(`p${i}`, 'board', ME);
    expect([lastView(ID, ME), lastView('p0', ME), lastView(`p${LAST_VIEWS_MAX - 1}`, ME)]).toEqual([
      null,
      'board',
      'board',
    ]);
    localStorage.setItem(`wilco.project-views.${ME}`, '{not json');
    expect(lastView('p0', ME)).toBeNull();
    localStorage.setItem(`wilco.project-views.${ME}`, JSON.stringify([[ID, 'settings'], [ID]]));
    expect(lastView(ID, ME)).toBeNull();
  });
  it('opens on Issues when storage is blocked', () => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(() => rememberLastView(ID, 'board', ME)).not.toThrow();
      expect(lastView(ID, ME)).toBeNull();
    } finally {
      Storage.prototype.getItem = original;
    }
  });

  @Component({ template: '' })
  class Page {}

  /** `held`: the project list's answer waits until it resolves. */
  function setUp(me: Me = ANNA, projects = [DISPATCH, DEPOT], held?: Promise<void>) {
    const server = fakeServer({ 'GET /projects': { status: 200, body: projects } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (held && String(input).endsWith('/projects')) await held;
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          // The app's own redirect, in front of plain pages for where it may go.
          routes.find((route) => route.path === 'projects/:key') ?? {},
          { path: '**', component: Page },
        ]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      ],
    });
    return server;
  }
  const home = (key: string, query: Params = {}, fragment: string | null = null) =>
    projectHome(TestBed.inject(Injector), key, query, fragment).then((tree) =>
      TestBed.inject(Router).serializeUrl(tree),
    );

  it('opens a project on Issues the first time, without waiting for the project list', async () => {
    const server = setUp();
    expect(await home('DSP')).toBe('/projects/DSP/issues');
    rememberLastView(ID, 'issues', ME);
    expect(await home('DSP')).toBe('/projects/DSP/issues');
    expect(server.calls.filter((call) => call.path === '/projects')).toEqual([]);
  });
  const listCalls = (server: ReturnType<typeof setUp>) =>
    server.calls.filter((call) => call.path === '/projects').length;

  it('takes the project list already in memory, as Projects read it, without asking again', async () => {
    const server = setUp();
    rememberLastView(ID, 'board', ME);
    await TestBed.inject(SessionStore).load();
    await TestBed.inject(ProjectsStore).load();
    expect(await home('DSP')).toBe('/projects/DSP/board');
    expect(listCalls(server)).toBe(1);
  });
  it('waits for the project list already on its way rather than asking a second time', async () => {
    let release: () => void = () => undefined;
    const server = setUp(ANNA, [DISPATCH, DEPOT], new Promise<void>((done) => (release = done)));
    rememberLastView(ID, 'board', ME);
    await TestBed.inject(SessionStore).load();
    const listing = TestBed.inject(ProjectsStore).load();
    const opened = home('DSP');
    release();
    await listing;
    expect(await opened).toBe('/projects/DSP/board');
    expect(listCalls(server)).toBe(1);
  });
  it('opens on Issues when the project list is still not there after 1.5 s', async () => {
    setUp(ANNA, [DISPATCH, DEPOT], new Promise<void>(() => undefined));
    rememberLastView(ID, 'board', ME);
    await TestBed.inject(SessionStore).load();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let answer: string | null = null;
      void home('DSP').then((url) => (answer = url));
      await vi.advanceTimersByTimeAsync(1400);
      expect(answer).toBeNull();
      await vi.advanceTimersByTimeAsync(200);
      expect(answer).toBe('/projects/DSP/issues');
    } finally {
      vi.useRealTimers();
    }
  });
  it('opens a project on the view the person used last in it, by its id, so a renamed key keeps it', async () => {
    setUp(ANNA, [projectItem({ key: 'DSX' }), DEPOT]);
    rememberLastView(ID, 'board', ME);
    rememberLastView(DEPOT.id, 'backlog', ME);
    expect([await home('DSX'), await home('DPF')]).toEqual([
      '/projects/DSX/board',
      '/projects/DPF/backlog',
    ]);
  });
  it('opens on Issues where the remembered view is gone: Releases of a project that is no longer a delivery one, Ideas it no longer has, a project the person cannot see', async () => {
    setUp(ANNA, [projectItem({ kind: 'ideas' }), DEPOT]);
    rememberLastView(ID, 'releases', ME);
    rememberLastView(DEPOT.id, 'ideas', ME);
    rememberLastView('gone', 'board', ME);
    expect([await home('DSP'), await home('DPF'), await home('SEC')]).toEqual([
      '/projects/DSP/issues',
      '/projects/DPF/issues',
      '/projects/SEC/issues',
    ]);
  });
  it("opens a project's own Ideas while it is live, and Releases of a delivery project", async () => {
    const place = {
      key: 'DPFI',
      parentKey: 'DPF',
      name: 'Depot floor',
      onBoard: true,
      archived: false,
    };
    setUp({ ...ANNA, ideasBoards: [place] });
    rememberLastView(ID, 'releases', ME);
    rememberLastView(DEPOT.id, 'ideas', ME);
    expect([await home('DSP'), await home('DPF')]).toEqual([
      '/projects/DSP/releases',
      '/projects/DPF/ideas',
    ]);
  });
  it('opens on Issues when the project list cannot be read', async () => {
    const server = fakeServer({ 'GET /projects': 'offline' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [{ provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } }],
    });
    rememberLastView(ID, 'board', ME);
    expect(await home('DSP')).toBe('/projects/DSP/issues');
  });
  it('another person on the same browser opens the project on Issues', async () => {
    setUp(PIOTR);
    rememberLastView(ID, 'board', ME);
    expect(await home('DSP')).toBe('/projects/DSP/issues');
  });
  it("forgets every person's last views at sign-out", async () => {
    setUp();
    TestBed.overrideProvider(SessionClient, {
      useValue: { me: () => Promise.resolve(ANNA), signOut: () => Promise.resolve(true) },
    });
    rememberLastView(ID, 'board', ME);
    rememberLastView(ID, 'board', PIOTR.user.id);
    const session = TestBed.inject(SessionStore);
    await session.load();
    await session.signOut();
    expect([lastView(ID, ME), lastView(ID, PIOTR.user.id)]).toEqual([null, null]);
  });
  it('sends someone not signed in to sign in, and back to the project as a whole after', async () => {
    setUp();
    TestBed.overrideProvider(SessionClient, { useValue: { me: () => Promise.resolve(null) } });
    expect(await home('DSP')).toBe('/sign-in?next=%2Fprojects%2FDSP');
  });
  it('takes an Issues address of before, with filters or a preview, to Issues with them', async () => {
    setUp();
    rememberLastView(ID, 'board', ME);
    expect([
      await home('DSP', { type: 'Bug', assignee: 'me' }),
      await home('DSP', { peek: 'DSP-4' }),
      await home('DSP', {}, 'top'),
    ]).toEqual([
      '/projects/DSP/issues?type=Bug&assignee=me',
      '/projects/DSP/issues?peek=DSP-4',
      '/projects/DSP/issues#top',
    ]);
  });
  it('redirects the bare address in one navigation; an explicit view address is never changed', async () => {
    setUp();
    rememberLastView(ID, 'board', ME);
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    await harness.navigateByUrl('/projects/DSP');
    expect(router.url).toBe('/projects/DSP/board');
    await harness.navigateByUrl('/projects/DSP/issues');
    expect(router.url).toBe('/projects/DSP/issues');
    await harness.navigateByUrl('/projects/DSP?type=Bug');
    expect(router.url).toBe('/projects/DSP/issues?type=Bug');
  });
});
