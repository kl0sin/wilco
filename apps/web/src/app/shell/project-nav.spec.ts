import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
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
  async function at(url: string, replies: Reply | Reply[] = LIST, ideasBoard = 'IDEA') {
    const server = fakeServer({ 'GET /projects': replies });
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
    ['/projects/FLT', 'Issues'],
    ['/projects/FLT?status=To%20do', 'Issues'],
    ['/issues/FLT-449', 'Issues'],
    ['/projects/FLT/backlog', 'Backlog'],
    ['/projects/FLT/board', 'Board'],
    ['/projects/FLT/board?scope=open&assignee=me', 'Board'],
    ['/projects/FLT/members', 'Members'],
    ['/projects/FLT/settings', 'Settings'],
    ['/projects/FLT/settings/types', 'Settings'],
  ])(
    'shows Issues, Backlog, Board, Members and Settings for the open project and marks the current one: %s',
    async (url, current) => {
      const { el, links } = await at(url);
      expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Project');
      const mark = (name: string) => (current === name ? 'page' : null);
      expect(links()).toEqual([
        ['Issues', '/projects/FLT', mark('Issues')],
        ['Backlog', '/projects/FLT/backlog', mark('Backlog')],
        ['Board', '/projects/FLT/board', mark('Board')],
        ['Members', '/projects/FLT/members', mark('Members')],
        ['Settings', '/projects/FLT/settings', mark('Settings')],
      ]);
    },
  );

  it('takes the project of an issue page from its key, a 10-character key and an archived project too', async () => {
    const { links } = await at('/issues/LOGISTICS1-1234');
    expect(links().map(([, href]) => href)).toEqual([
      '/projects/LOGISTICS1',
      '/projects/LOGISTICS1/backlog',
      '/projects/LOGISTICS1/board',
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
    expect(el.querySelectorAll('nav a').length).toBe(5);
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
