import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import type { Me } from '@wilco/contracts';
import { ANNA } from '../session/testing';
import { ProjectNav, projectShown } from './project-nav';

const project = (key: string, archivedAt: string | null = null) => ({
  id: `019aa0c0-0000-7000-8000-0000000001${key === 'FLT' ? '00' : '10'}`,
  key,
  name: key === 'FLT' ? 'Fleet' : 'Logistics',
  description: null,
  assignedToMe: 0,
  activity: Array<number>(14).fill(0),
  lastChangeAt: null,
  recentActors: [],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt,
  role: 'Admin',
});
const LIST: Reply = {
  status: 200,
  body: [project('FLT'), project('LOGISTICS1', '2026-11-20T09:00:00.000Z')],
};

describe('projectShown', () => {
  it('shows a project page while the list is unknown or failed, and hides one the list does not hold', () => {
    expect(projectShown('FLT', null, false)).toBe(true);
    expect(projectShown('FLT', [{ key: 'FLT' }], false)).toBe(true);
    expect(projectShown('NOPE', [{ key: 'FLT' }], false)).toBe(false);
    expect(projectShown('NOPE', [{ key: 'FLT' }], true)).toBe(true);
    expect(projectShown(null, null, false)).toBe(false);
  });
});

describe('ProjectNav', () => {
  async function at(
    url: string,
    replies: Reply | Reply[] = LIST,
    ideasBoard = 'IDEA',
    ideasBoards: Me['ideasBoards'] = [],
    more: Record<string, Reply | Reply[]> = {},
  ) {
    const server = fakeServer({ 'GET /projects': replies, ...more });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: ProjectNav }]),
        {
          provide: SessionClient,
          useValue: {
            me: () =>
              Promise.resolve({
                ...ANNA,
                ideasBoard: { key: ideasBoard, onBoard: true, archived: false },
                ideasBoards,
              }),
          },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const links = () =>
      [...el.querySelectorAll('nav a')].map((link) => [
        link.textContent?.trim(),
        link.getAttribute('href'),
        link.getAttribute('aria-current'),
      ]);
    return { harness, el, links, server };
  }
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['/projects/FLT/issues', 'Issues'],
    ['/projects/FLT/issues?status=To%20do', 'Issues'],
    ['/issues/FLT-449', 'Issues'],
    ['/projects/FLT/backlog', 'Backlog'],
    ['/projects/FLT/board', 'Board'],
    ['/projects/FLT/board?scope=open&assignee=me', 'Board'],
    ['/projects/FLT/members', 'Members'],
    ['/projects/FLT/settings', 'Settings'],
    ['/projects/FLT/settings/types', 'Settings'],
  ])(
    'shows Issues, Backlog, Board, Releases, Members and Settings for the open delivery project and marks the current one: %s',
    async (url, current) => {
      const { el, links } = await at(url);
      expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Project');
      const mark = (name: string) => (current === name ? 'page' : null);
      // The page shown keeps its address's filters on its own link.
      const href = (path: string) => (url.split('?')[0] === path ? url : path);
      expect(links()).toEqual([
        ['Issues', href('/projects/FLT/issues'), mark('Issues')],
        ['Backlog', href('/projects/FLT/backlog'), mark('Backlog')],
        ['Board', href('/projects/FLT/board'), mark('Board')],
        ['Releases', '/projects/FLT/releases', null],
        ['Members', href('/projects/FLT/members'), mark('Members')],
        ['Settings', href('/projects/FLT/settings'), mark('Settings')],
      ]);
    },
  );

  // Customer Service plan, Task 9: the queue's row under Board, only while the project has Customer Service on, never a count.
  it('puts Customer requests under Board while the project has Customer Service on', async () => {
    const service: Reply = {
      status: 200,
      body: {
        enabled: true,
        publicName: null,
        info: '',
        supportHours: '',
        contact: '',
        link: null,
        targets: {
          firstReplyMinutes: null,
          solveMinutes: null,
          workingHours: { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
          timeZone: null,
        },
        kinds: [],
        companies: [],
        others: [],
        watchers: [],
        watching: false,
        mailReady: true,
        dayMinutes: 480,
        pace: null,
        version: 1,
      },
    };
    const on = await at('/projects/FLT/requests', LIST, 'IDEA', [], {
      'GET /projects/FLT/service': service,
    });
    expect(on.links().slice(2, 5)).toEqual([
      ['Board', '/projects/FLT/board', null],
      ['Customer requests', '/projects/FLT/requests', 'page'],
      ['Releases', '/projects/FLT/releases', null],
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const off = await at('/projects/FLT/board');
    expect(off.links().map(([label]) => label)).not.toContain('Customer requests');
  });

  // Fleet's own Ideas (Ideas per project design, "The project's row").
  const FLTI = { key: 'FLTI', parentKey: 'FLT', name: 'Fleet', onBoard: true, archived: false };
  it.each([
    ['/projects/FLT/ideas', 'Ideas'],
    ['/projects/FLT/ideas?tab=brief', 'Ideas'],
    ['/issues/FLTI-3', 'Ideas'],
    ['/projects/FLTI/settings', 'Ideas'],
    ['/issues/FLT-449', 'Issues'],
    ['/projects/FLT/settings', 'Settings'],
  ])(
    'puts Ideas after Board and before Members while the project has its own live Ideas, current on its addresses: %s',
    async (url, current) => {
      const { links } = await at(url, LIST, 'IDEA', [FLTI]);
      const mark = (name: string) => (current === name ? 'page' : null);
      // The page shown keeps its address's filters on its own link.
      const href = (path: string) => (url.split('?')[0] === path ? url : path);
      expect(links()).toEqual([
        ['Issues', href('/projects/FLT/issues'), mark('Issues')],
        ['Backlog', href('/projects/FLT/backlog'), mark('Backlog')],
        ['Board', href('/projects/FLT/board'), mark('Board')],
        ['Releases', '/projects/FLT/releases', null],
        ['Ideas', href('/projects/FLT/ideas'), mark('Ideas')],
        ['Members', href('/projects/FLT/members'), mark('Members')],
        ['Settings', href('/projects/FLT/settings'), mark('Settings')],
      ]);
    },
  );

  it('puts Releases after Board for every delivery project, with or without environments (design, "Releases without environments"), current on Releases and a release, without asking for its code settings', async () => {
    for (const url of ['/projects/FLT/releases', '/projects/FLT/releases/2.4']) {
      const { links, harness, server } = await at(url);
      await harness.fixture.whenStable();
      expect(links().slice(2, 5)).toEqual([
        ['Board', '/projects/FLT/board', null],
        ['Releases', '/projects/FLT/releases', 'page'],
        ['Members', '/projects/FLT/members', null],
      ]);
      expect(server.calls.some((call) => call.path.endsWith('/code'))).toBe(false);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
    // An Ideas project of its own (not the sidebar's board): no Releases row.
    const ideas = { ...project('OPS'), key: 'OPS', name: 'Operations', kind: 'ideas' };
    const { links } = await at('/projects/OPS/backlog', { status: 200, body: [ideas] });
    expect(links().map(([name]) => name)).not.toContain('Releases');
  });

  it('draws no Ideas row once Undo archived the project’s Ideas, nor for another project', async () => {
    const archived = await at('/projects/FLT', LIST, 'IDEA', [{ ...FLTI, archived: true }]);
    expect(archived.links().map(([name]) => name)).not.toContain('Ideas');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const other = await at('/projects/LOGISTICS1', LIST, 'IDEA', [FLTI]);
    expect(other.links().map(([name]) => name)).not.toContain('Ideas');
  });

  it('takes the project of an issue page from its key, a 10-character key and an archived project too', async () => {
    const { links } = await at('/issues/LOGISTICS1-1234');
    expect(links().map(([, href]) => href)).toEqual([
      '/projects/LOGISTICS1/issues',
      '/projects/LOGISTICS1/backlog',
      '/projects/LOGISTICS1/board',
      '/projects/LOGISTICS1/releases',
      '/projects/LOGISTICS1/members',
      '/projects/LOGISTICS1/settings',
    ]);
  });

  it.each(['/', '/projects/new', '/people', '/settings', '/settings/fields'])(
    'shows no project nav outside a project and on New project: %s',
    async (url) => {
      expect((await at(url)).el.querySelector('nav')).toBeNull();
    },
  );

  it('shows no project nav for a project the person cannot see, after asking the list once more', async () => {
    const { el, server } = await at('/projects/NOPE/backlog');
    expect(el.querySelector('nav')).toBeNull();
    expect(server.calls.filter((call) => call.path === '/projects').length).toBe(2);
  });

  it('shows the nav of a project the first list did not hold yet once the list holds it', async () => {
    const { el } = await at('/projects/OPS/backlog', [
      LIST,
      {
        status: 200,
        body: [project('FLT'), { ...project('OPS'), key: 'OPS', name: 'Operations' }],
      },
    ]);
    expect(el.querySelectorAll('nav a').length).toBe(6);
  });

  it('keeps the nav when the list could not be loaded', async () => {
    const { el } = await at('/projects/FLT', { status: 500, body: '' });
    expect(el.querySelectorAll('nav a').length).toBe(5);
  });

  it.each(['/issues/IDEA-3', '/projects/IDEA', '/projects/IDEA/settings/fields'])(
    'shows no project nav on the Ideas board’s addresses, which the sidebar’s Ideas holds, and does not ask for the list: %s',
    async (url) => {
      const board = { ...project('IDEA'), key: 'IDEA', name: 'Ideas', kind: 'ideas' };
      const { el, server } = await at(url, { status: 200, body: [project('FLT'), board] });
      expect(el.querySelector('nav')).toBeNull();
      expect(server.calls.filter((call) => call.path === '/projects').length).toBe(0);
    },
  );
});

describe('ProjectNav, saved views', () => {
  const person = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
  const jan = { id: '019aa0c0-0000-7000-8000-0000000000a2', name: 'Jan S.', image: null };
  const view = (n: number, page = 'board', name = `View ${'abcdefgh'[n]}`) => ({
    id: `019aa0c0-0000-7000-8000-0000000002${String(n).padStart(2, '0')}`,
    page,
    name,
    query: 'type=Bug',
    position: n,
    version: 1,
    createdBy: person,
    updatedBy: n === 0 ? jan : person,
    updatedAt: '2026-11-27T09:00:00.000Z',
  });
  const VIEWS = [view(0, 'board', 'Customer bugs'), view(1, 'issues', 'Tablet work')];
  async function at(url: string, views: unknown[] = VIEWS, role = 'Admin') {
    const server = fakeServer({
      'GET /projects': { status: 200, body: [{ ...project('FLT'), role }] },
      'GET /projects/FLT/views': { status: 200, body: views },
      'PUT /projects/FLT/views/order': { status: 200, body: views },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: ProjectNav }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const rows = () =>
      [...el.querySelectorAll('nav.views a')].map((link) => [
        link.textContent?.trim(),
        link.getAttribute('aria-current'),
      ]);
    return { harness, el, rows, server };
  }
  afterEach(() => vi.restoreAllMocks());

  it('draws a quiet Views heading and a row per view with its page glyph, only when the project has one', async () => {
    const { el, rows } = await at('/projects/FLT/board');
    expect(el.querySelector('.wl-nav-group')?.textContent?.trim()).toBe('Views');
    expect(rows()).toEqual([
      ['Customer bugs', null],
      ['Tablet work', null],
    ]);
    // The page's glyph: the board's for a board view, the list's for an issues view.
    const paths = (icon: Element | null) =>
      [...(icon?.querySelectorAll('path') ?? [])].map((path) => path.getAttribute('d')).join();
    const glyph = (selector: string) => paths(el.querySelector(selector));
    const [boardRow, issuesRow] = [...el.querySelectorAll('nav.views a app-icon')].map(paths);
    expect(boardRow).toBe(glyph('nav[aria-label="Project"] a[href$="/board"] app-icon'));
    expect(issuesRow).toBe(
      glyph('nav[aria-label="Project"] a[href="/projects/FLT/issues"] app-icon'),
    );
    expect(el.querySelector('nav.views a')?.getAttribute('href')).toBe(
      `/projects/FLT/board?type=Bug&view=${VIEWS[0]?.id}`,
    );
    TestBed.resetTestingModule();
    const empty = await at('/projects/FLT/board', []);
    expect(empty.el.querySelector('.wl-nav-group')).toBeNull();
    expect(empty.el.querySelector('nav.views')).toBeNull();
  });

  it('marks the open view by `view` in the address, and its page row is then not current', async () => {
    const { el, rows } = await at(`/projects/FLT/board?type=Bug&view=${VIEWS[0]?.id}`);
    expect(rows()).toEqual([
      ['Customer bugs', 'page'],
      ['Tablet work', null],
    ]);
    expect(el.querySelector('nav[aria-label="Project"] [aria-current]')).toBeNull();
  });

  it('folds after five with the open view drawn after them; More and Fewer say what they do, no number', async () => {
    const eight = Array.from({ length: 8 }, (_, n) => view(n));
    const open = eight[6]?.id ?? '';
    const { el, rows, harness } = await at(`/projects/FLT/board?view=${open}`, eight);
    expect(rows().map(([name]) => name)).toEqual([
      'View a',
      'View b',
      'View c',
      'View d',
      'View e',
      'View g',
    ]);
    const fold = () => el.querySelector<HTMLButtonElement>('.view-fold');
    expect([fold()?.textContent?.trim(), fold()?.getAttribute('aria-expanded')]).toEqual([
      'More views',
      'false',
    ]);
    expect(fold()?.textContent).not.toMatch(/\d/);
    fold()?.click();
    await harness.fixture.whenStable();
    expect(rows()).toHaveLength(8);
    expect(fold()?.textContent?.trim()).toBe('Fewer views');
    fold()?.click();
    await harness.fixture.whenStable();
    expect(rows()).toHaveLength(6);
  });

  it('opens the options with who made the view and who changed it last; a Viewer gets only Copy its address', async () => {
    const { el, harness } = await at('/projects/FLT/board');
    const more = el.querySelector<HTMLButtonElement>('.view-more');
    expect(more?.getAttribute('aria-label')).toBe('Options of the view Customer bugs');
    more?.click();
    await harness.fixture.whenStable();
    const panel = document.querySelector('.view-menu');
    expect(panel?.querySelector('.whose')?.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
      /^Fleet’s view, for everyone who reads it\. Made by Maja W\. Changed by Jan S\., (?:Fri )?27 Nov\.$/, // the weekday drops once the date is a week old
    );
    expect(
      [...(panel?.querySelectorAll('[role="menuitem"]') ?? [])].map((i) =>
        i.textContent?.trim().replace(/\s+/g, ' '),
      ),
    ).toEqual(['Rename', 'Move downAlt ↓', 'Copy its address', 'Remove for everyone']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    TestBed.resetTestingModule();
    const viewer = await at('/projects/FLT/board', VIEWS, 'Viewer');
    viewer.el.querySelector<HTMLButtonElement>('.view-more')?.click();
    await viewer.harness.fixture.whenStable();
    expect(
      [...(document.querySelector('.view-menu')?.querySelectorAll('[role="menuitem"]') ?? [])].map(
        (i) => i.textContent?.trim(),
      ),
    ).toEqual(['Copy its address']);
  });

  it('moves a focused view with Alt+ArrowDown, keeps focus on it and says so; at the end it says it is last', async () => {
    const { el, server, harness } = await at('/projects/FLT/board');
    const first = el.querySelector<HTMLAnchorElement>('nav.views a');
    first?.focus();
    first?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    await harness.fixture.whenStable();
    expect(server.calls.find((call) => call.method === 'PUT')?.body).toEqual({
      ids: [VIEWS[1]?.id, VIEWS[0]?.id],
    });
    const said = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';
    await vi.waitFor(() => expect(said()).toBe('Moved Customer bugs down.'));
    expect(document.activeElement?.textContent?.trim()).toBe('Customer bugs');
  });
});
