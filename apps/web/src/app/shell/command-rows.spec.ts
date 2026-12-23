import { rank } from './command-rank';
import type { RecentIssue } from '../commands/recent-issues';
import {
  issueRow,
  lookupRow,
  rootRows,
  withIssues,
  type RootRow,
  type RootSources,
} from './command-rows';
import { DEPOT, DISPATCH, projectItem } from './testing';

/** The organisation's Ideas board: in the person's project list, never offered as a project. */
const BOARD = projectItem({
  id: '019aa0c0-0000-7000-8000-000000000230',
  key: 'IDEA',
  name: 'Ideas',
  kind: 'ideas',
  visibility: 'organisation_read',
});

function sources(url: string, more: Partial<RootSources> = {}): RootSources {
  return {
    url,
    projectKey: /^\/(?:projects|issues)\/(DSP|DPF)/.exec(url)?.[1] ?? null,
    projects: [DISPATCH, DEPOT],
    projectsFailed: false,
    recentProjects: [],
    page: null,
    can: { defineFields: false, createProject: true },
    theme: { resolved: 'light', choice: 'light' },
    click: 'preview',
    recentIssues: [],
    ...more,
  };
}

/** The empty list as the menu shows it: each group with its rows' labels, "Current" after the page you are on. */
function empty(rows: RootRow[]) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return rank('', rows).map((group) => [
    group.group,
    group.rows.map(({ row }) => {
      const view = byId.get(row.id)?.view;
      return `${view?.label}${view?.sub ? ` ${view.sub}` : ''}${view?.current ? ' (Current)' : ''}`;
    }),
  ]);
}
const find = (rows: RootRow[], label: string) => rows.find((row) => row.view.label === label);

const DSP_PAGES = ['Issues', 'Backlog', 'Board', 'Releases', 'Members', 'Settings'];
const marked = (current: string) =>
  DSP_PAGES.map((page) => (page === current ? `${page} (Current)` : page));

describe('rootRows, saved views', () => {
  const view = (id: string, page: 'board' | 'issues', name: string) => ({
    id,
    page,
    name,
    query: 'type=Bug',
    position: 0,
    version: 1,
    createdBy: { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null },
    updatedBy: { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null },
    updatedAt: '2026-11-27T09:00:00.000Z',
  });
  const BUGS = view('019aa0c0-0000-7000-8000-000000000201', 'board', 'Customer bugs');
  const TABLET = view('019aa0c0-0000-7000-8000-000000000202', 'issues', 'Tablet work');

  it('lists the open project’s views after its pages, with the page’s kind and the project, and marks the open one instead of its page', () => {
    const rows = rootRows(
      sources(`/projects/DSP/board?type=Bug&view=${BUGS.id}`, { views: [BUGS, TABLET] }),
    );
    const project = empty(rows).find(([group]) => group === 'project')?.[1] as string[];
    expect(project.slice(-2)).toEqual([
      'Customer bugs Board view in Dispatch (Current)',
      'Tablet work Issues view in Dispatch',
    ]);
    expect(project).toContain('Board');
    expect(find(rows, 'Tablet work')?.run).toEqual({
      kind: 'navigate',
      url: `/projects/DSP/issues?type=Bug&view=${TABLET.id}`,
    });
  });

  it('lists the organisation’s Ideas’ views after Ideas, as "Ideas view", the open one current', () => {
    const sales = {
      ...view('019aa0c0-0000-7000-8000-000000000204', 'board', 'Sales'),
      page: 'ideas' as const,
      query: 'health=at_risk',
    };
    const rows = rootRows(
      sources(`/ideas?health=at_risk&view=${sales.id}`, { ideas: { key: 'IDEA', views: [sales] } }),
    );
    const workspace = empty(rows).find(([group]) => group === 'workspace')?.[1] as string[];
    expect(workspace.slice(0, 2)).toEqual(['All ideas', 'Sales Ideas view (Current)']);
    const elsewhere = rootRows(sources('/people', { ideas: { key: 'IDEA', views: [sales] } }));
    expect(find(elsewhere, 'Sales')?.run).toEqual({
      kind: 'navigate',
      url: `/ideas?health=at_risk&view=${sales.id}`,
    });
    // Under its own key, where /ideas with a query lands for a person who reads more than one Ideas (Ideas per project design, "Workspace › Ideas"): the same rows current; on a project's Ideas, neither.
    const keyed = (url: string) =>
      (
        empty(rootRows(sources(url, { ideas: { key: 'IDEA', views: [sales] } }))).find(
          ([group]) => group === 'workspace',
        )?.[1] as string[]
      ).slice(0, 2);
    expect(keyed(`/projects/IDEA/ideas?health=at_risk&view=${sales.id}`)).toEqual([
      'All ideas',
      'Sales Ideas view (Current)',
    ]);
    expect(keyed('/projects/IDEA/ideas')).toEqual(['All ideas (Current)', 'Sales Ideas view']);
  });
});

describe('rootRows, a project’s own Ideas', () => {
  it.each([
    ['/projects/DSP/ideas', 'Ideas'],
    ['/projects/DSPI/settings', 'Ideas'],
    ['/projects/DSP/board', 'Board'],
  ])(
    'puts Ideas after Board while the project has its own Ideas, current on their addresses: %s',
    (url, current) => {
      const rows = rootRows(sources(url, { projectKey: 'DSP', projectIdeas: 'DSPI' }));
      const project = empty(rows).find(([group]) => group === 'project')?.[1] as string[];
      const pages = ['Issues', 'Backlog', 'Board', 'Releases', 'Ideas', 'Members', 'Settings'];
      expect(project.filter((row) => pages.some((page) => row.startsWith(page)))).toEqual(
        pages.map((page) => (page === current ? `${page} (Current)` : page)),
      );
      if (current !== 'Ideas')
        expect(rows.find((row) => row.id === 'page-project-ideas')?.run).toEqual({
          kind: 'navigate',
          url: '/projects/DSP/ideas',
        });
    },
  );

  it('offers another project’s own Ideas by typing, named with its project, only where that project has them', () => {
    const rows = rootRows(
      sources('/projects/DSP/board', { projectIdeas: null, ownIdeas: ['DPF'] }),
    );
    const typed = rows.filter((row) => row.typedOnly).map((row) => row.text);
    expect(typed).toContain('Ideas in Depot floor');
    expect(rows.find((row) => row.text === 'Ideas in Depot floor')?.run).toEqual({
      kind: 'navigate',
      url: '/projects/DPF/ideas',
    });
    // Dispatch has none: no Ideas row in its pages.
    expect(rows.some((row) => row.id === 'page-project-ideas')).toBe(false);
  });

  it('lists a project’s Ideas views under the project, opening at its Ideas', () => {
    const weighing = {
      id: '019aa0c0-0000-7000-8000-000000000205',
      page: 'ideas' as const,
      name: 'Weighing',
      query: 'stage=Exploring',
      position: 0,
      version: 1,
      createdBy: { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null },
      updatedBy: { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null },
      updatedAt: '2026-11-27T09:00:00.000Z',
    };
    const rows = rootRows(
      sources('/projects/DSP/board', { projectIdeas: 'DSPI', views: [weighing] }),
    );
    expect(find(rows, 'Weighing')?.run).toEqual({
      kind: 'navigate',
      url: `/projects/DSP/ideas?stage=Exploring&view=${weighing.id}`,
    });
  });
});

describe('rootRows', () => {
  it.each([
    ['/projects/DSP/board', 'Board', false],
    ['/projects/DSP/backlog', 'Backlog', false],
    ['/projects/DSP/issues', 'Issues', false],
    ['/projects/DSP/members', 'Members', true],
    ['/projects/DSP/settings', 'Settings', true],
    ['/projects/DSP/settings/workflow', 'Settings', true],
    ['/issues/DSP-14', '', true],
  ])(
    'lists the empty list of %s as the design’s table, the page shown marked Current, New issue first where it is the menu’s own',
    (url, current, ownNewIssue) => {
      expect(empty(rootRows(sources(url)))).toEqual([
        ['project', [...(ownNewIssue ? ['New issue'] : []), ...marked(current)]],
        ['projects', ['Depot floor']],
        ['general', ['Switch to the dark theme', 'Connect your assistant']],
      ]);
    },
  );

  it.each(['/', '/people', '/settings', '/settings/fields', '/connect', '/status'])(
    'lists the empty list of %s without a project: projects, the workspace with the page shown marked, the theme',
    (url) => {
      const rows = rootRows(sources(url, { can: { defineFields: true, createProject: true } }));
      const page = (path: string, label: string) => (url === path ? `${label} (Current)` : label);
      expect(empty(rows)).toEqual([
        ['projects', ['Dispatch', 'Depot floor']],
        [
          'workspace',
          [
            page('/ideas', 'All ideas'),
            page('/', 'Projects'),
            page('/people', 'People'),
            page('/settings', 'Organisation'),
            page('/connect', 'Connect your assistant'),
          ],
        ],
        ['general', ['Switch to the dark theme']],
      ]);
    },
  );

  it('keeps the current project’s pages while the project list is not known or could not be read, named by its key', () => {
    for (const more of [{ projects: null }, { projects: null, projectsFailed: true }]) {
      const rows = rootRows(sources('/projects/DSP/board', more));
      // Releases waits for the list, as in the sidebar: whether the project is a delivery project is the list's to say.
      expect(empty(rows)).toEqual([
        ['project', marked('Board').filter((page) => page !== 'Releases')],
        ['general', ['Switch to the dark theme', 'Connect your assistant']],
      ]);
    }
  });

  describe('the menu’s own New issue', () => {
    const own = (rows: RootRow[]) => rows.find((row) => row.id === 'verb-new-issue');

    it.each([
      '/issues/DSP-14',
      '/projects/DSP/members',
      '/projects/DSP/settings',
      '/projects/DSP/settings/types',
    ])(
      'is row 1 on %s for a Member: no key cap, found by its synonyms, and it asks the Issues page of the project for the dialog',
      (url) => {
        const rows = rootRows(sources(url));
        const row = own(rows);
        expect([
          rank('', rows)[0]?.rows[0]?.row.id,
          row?.view.label,
          row?.view.keyCap,
          row?.view.hidden,
          row?.run,
          rank('bug', rows)[0]?.rows[0]?.row.id,
        ]).toEqual([
          'verb-new-issue',
          'New issue',
          undefined,
          undefined,
          { kind: 'new-issue', projectKey: 'DSP' },
          'verb-new-issue',
        ]);
      },
    );

    it.each(['/projects/DSP/issues', '/projects/DSP/backlog', '/projects/DSP/board'])(
      'is never offered on %s, where the page registers its own New issue, also while it loads',
      (url) => {
        expect(own(rootRows(sources(url)))).toBeUndefined();
      },
    );

    it('follows mayWork on the project’s list item: none for a Viewer, in an archived project, or while the list is not known or could not be read', () => {
      const offered = (more: Partial<RootSources>) =>
        own(rootRows(sources('/issues/DSP-14', more))) !== undefined;
      expect([
        offered({}),
        offered({ projects: [{ ...DISPATCH, role: 'Viewer' }, DEPOT] }),
        offered({ projects: [{ ...DISPATCH, role: 'Admin' }, DEPOT] }),
        offered({ projects: [{ ...DISPATCH, archivedAt: '2026-11-20T09:00:00.000Z' }, DEPOT] }),
        offered({ projects: null }),
        offered({ projectsFailed: true }),
      ]).toEqual([true, false, true, false, false, false]);
    });

    it('gives way to a New issue the page registers', () => {
      const page = {
        verbs: [
          {
            id: 'new-issue' as const,
            label: 'New issue',
            synonyms: [],
            icon: 'plus',
            keys: 'C' as const,
          },
        ],
      };
      const rows = rootRows(sources('/projects/DSP/members', { page }));
      expect(rows.filter((row) => row.id === 'verb-new-issue').map((row) => row.run.kind)).toEqual([
        'verb',
      ]);
    });

    // For you plan, task 4c.3: Nothing to answer belongs to the issue on screen, after Follow, with its X cap.
    it('puts Nothing to answer after Follow among the issue’s verbs, with its key cap', () => {
      const verb = (id: 'follow' | 'release', label: string, keys: 'F' | 'X') => ({
        id,
        label,
        synonyms: [],
        icon: id === 'follow' ? 'eye' : 'check',
        keys,
      });
      const page = {
        subject: { key: 'DSP-14', title: 'Offline queue' },
        verbs: [
          verb('release', 'Nothing to answer on DSP-14', 'X'),
          verb('follow', 'Stop following DSP-14', 'F'),
        ],
      };
      const rows = rootRows(sources('/issues/DSP-14', { page })).filter((row) =>
        row.id.startsWith('verb-'),
      );
      expect(rows.slice(0, 2).map((row) => [row.view.label, row.view.keyCap])).toEqual([
        ['Stop following DSP-14', 'F'],
        ['Nothing to answer on DSP-14', 'X'],
      ]);
    });

    it('draws Parent…’s epic as its tag before the name, as Move draws its status', () => {
      const epic = { key: 'DSP-29', title: 'Driver app works offline', color: 'violet' as const };
      const page = {
        subject: { key: 'DSP-14', title: 'Offline queue' },
        verbs: [
          {
            id: 'parent' as const,
            label: 'Parent…',
            synonyms: [],
            icon: 'issues',
            value: { kind: 'epic' as const, epic },
          },
        ],
      };
      const rows = rootRows(sources('/issues/DSP-14', { page }));
      expect(rows.find((row) => row.id === 'verb-parent')?.view.value).toEqual({
        glyph: { kind: 'epic', epic },
        text: 'Driver app works offline',
      });
    });
  });

  it('runs a page by its address, and the page shown by closing the menu', () => {
    const rows = rootRows(sources('/projects/DSP/board'));
    expect(find(rows, 'Backlog')?.run).toEqual({ kind: 'navigate', url: '/projects/DSP/backlog' });
    expect(find(rows, 'Issues')?.run).toEqual({ kind: 'navigate', url: '/projects/DSP/issues' });
    expect(find(rows, 'Board')?.run).toEqual({ kind: 'close' });
    // On an issue page Issues is not the page shown: Enter opens the list.
    expect(find(rootRows(sources('/issues/DSP-14')), 'Issues')?.run).toEqual({
      kind: 'navigate',
      url: '/projects/DSP/issues',
    });
  });

  it('lists other projects as the switcher does, recent first and archived ones left out, the first 4 in the empty list and the rest by typing', () => {
    const more = ['ROUTE', 'YARD', 'FLEET', 'DOCK'].map((key, n) =>
      projectItem({
        id: `019aa0c0-0000-7000-8000-00000000030${n}`,
        key,
        name: `${key[0]}${key.slice(1).toLowerCase()}`,
      }),
    );
    const archived = projectItem({
      id: '019aa0c0-0000-7000-8000-000000000399',
      key: 'OLD',
      name: 'Old depot',
      archivedAt: '2026-11-01T10:00:00.000Z',
    });
    const rows = rootRows(
      sources('/projects/DSP/board', {
        projects: [DISPATCH, DEPOT, ...more, archived],
        recentProjects: ['DOCK', 'DSP', 'YARD'],
      }),
    );
    expect(empty(rows)[1]).toEqual(['projects', ['Dock', 'Yard', 'Depot floor', 'Route']]);
    expect(rank('fle', rows).flatMap((group) => group.rows.map(({ row }) => row.id))).toContain(
      find(rows, 'Fleet')?.id,
    );
    expect(find(rows, 'Old depot')).toBeUndefined();
    // Depot floor from the board keeps the board.
    expect(find(rows, 'Depot floor')?.run).toEqual({
      kind: 'navigate',
      url: '/projects/DPF/board',
    });
    expect(find(rows, 'Depot floor')?.view).toMatchObject({
      kind: 'project',
      meta: 'DPF',
      start: { kind: 'project', project: { id: DEPOT.id, key: 'DPF' } },
    });
  });

  it('offers the current project’s own row by typing only, with the switcher’s check', () => {
    const own = find(rootRows(sources('/projects/DSP/board')), 'Dispatch');
    expect([own?.typedOnly, own?.ownProjectRow, own?.view.checked]).toEqual([true, true, true]);
  });

  it('offers Ideas among the workspace pages, current on the list, and never the Ideas board as a project or its pages', () => {
    const onList = rootRows(sources('/ideas', { projects: [DISPATCH, BOARD, DEPOT] }));
    const ideas = find(onList, 'All ideas');
    expect([ideas?.id, ideas?.group, ideas?.view.current, ideas?.run]).toEqual([
      'page-ideas',
      'workspace',
      true,
      { kind: 'close' },
    ]);
    expect(empty(onList)[0]).toEqual(['projects', ['Dispatch', 'Depot floor']]);
    const elsewhere = rootRows(
      sources('/projects/DSP/board', { projects: [DISPATCH, BOARD, DEPOT] }),
    );
    expect(find(elsewhere, 'All ideas')?.run).toEqual({ kind: 'navigate', url: '/ideas' });
    expect(
      elsewhere.filter((row) => row.id.includes('IDEA') || row.view.sub === 'in Ideas'),
    ).toEqual([]);
    expect(rank('ideas', elsewhere)[0]?.rows[0]?.row.id).toBe('page-ideas');
  });

  it('on the Ideas list, offers the page’s “New idea” with its key cap first among the workspace rows, though the list has no project (ideas design, "Command menu")', () => {
    const verb = {
      id: 'new-idea' as const,
      label: 'New idea',
      synonyms: ['add', 'idea'],
      icon: 'plus',
      keys: 'C' as const,
      open: () => undefined,
    };
    const rows = rootRows(
      sources('/ideas', { projects: [DISPATCH, BOARD, DEPOT], page: { verbs: [verb] } }),
    );
    const row = find(rows, 'New idea');
    expect([row?.id, row?.group, row?.view.keyCap, row?.view.hidden, row?.run]).toEqual([
      'verb-new-idea',
      'workspace',
      'C',
      '(C on this page)',
      { kind: 'verb', verb },
    ]);
    expect(empty(rows).find(([group]) => group === 'workspace')?.[1]?.[0]).toBe('New idea');
    expect(rank('new idea', rows)[0]?.rows[0]?.row.id).toBe('verb-new-idea');
  });

  it('offers a view’s “Next for you” with its N cap: among the project’s rows on a board, among the workspace rows on the organisation’s Ideas (For you plan, task 5.3)', () => {
    const verb = {
      id: 'next-for-you' as const,
      label: 'Next for you',
      synonyms: [],
      icon: 'for-you',
      keys: 'N' as const,
      open: () => undefined,
    };
    const onBoard = rootRows(
      sources('/projects/DSP/board', {
        projects: [DISPATCH, BOARD, DEPOT],
        page: { verbs: [verb] },
      }),
    );
    const onIdeas = rootRows(
      sources('/ideas', { projects: [DISPATCH, BOARD, DEPOT], page: { verbs: [verb] } }),
    );
    const said = (rows: ReturnType<typeof rootRows>) => {
      const row = find(rows, 'Next for you');
      return [row?.id, row?.group, row?.view.keyCap, row?.view.hidden, row?.run];
    };
    expect([said(onBoard), said(onIdeas)]).toEqual([
      ['verb-next-for-you', 'project', 'N', '(N on this page)', { kind: 'verb', verb }],
      ['verb-next-for-you', 'workspace', 'N', '(N on this page)', { kind: 'verb', verb }],
    ]);
  });

  it('offers other projects’ pages by typing, named with their project', () => {
    const rows = rootRows(sources('/projects/DSP/board'));
    const board = rows.find((row) => row.text === 'Board in Depot floor');
    expect([board?.typedOnly, board?.view.label, board?.view.sub, board?.run]).toEqual([
      true,
      'Board',
      'in Depot floor',
      { kind: 'navigate', url: '/projects/DPF/board' },
    ]);
  });

  // Flow fixes 2026-12-18, item 7: Releases and Customer requests were in the sidebar but not in ⌘K.
  it('offers Releases and Customer requests as the sidebar shows them, per project, and never a page a project does not have', () => {
    const yard = projectItem({
      id: '019aa0c0-0000-7000-8000-000000000220',
      key: 'YRD',
      name: 'Yard check',
      customerService: true,
    });
    const rows = rootRows(
      sources('/projects/YRD/releases/2.6', {
        projectKey: 'YRD',
        projects: [yard, DISPATCH],
      }),
    );
    const project = empty(rows).find(([group]) => group === 'project')?.[1] as string[];
    expect(project).toEqual(
      expect.arrayContaining([
        'Issues',
        'Backlog',
        'Board',
        'Customer requests',
        'Releases (Current)',
        'Members',
        'Settings',
      ]),
    );
    expect(find(rows, 'Customer requests')?.run).toEqual({
      kind: 'navigate',
      url: '/projects/YRD/requests',
    });
    // Another project's Releases by typing; its Customer requests only with Customer Service on.
    const typed = rows.filter((row) => row.typedOnly).map((row) => row.text);
    expect(typed).toContain('Releases in Dispatch');
    expect(typed).not.toContain('Customer requests in Dispatch');
  });

  it('finds For you by typing, everywhere, as a page row to its address', () => {
    for (const path of ['/people', '/projects/DSP/board']) {
      const row = find(rootRows(sources(path)), 'For you');
      expect([row?.typedOnly, row?.group, row?.run]).toEqual([
        true,
        'workspace',
        { kind: 'navigate', url: '/for-you' },
      ]);
    }
    expect(find(rootRows(sources('/for-you')), 'For you')?.view.current).toBe(true);
  });

  it('makes the workspace pages, Custom fields and New project typed-only while a project is current, and follows the rules for the last two; Custom fields is typed-only everywhere', () => {
    const typed = (more: Partial<RootSources>) =>
      rootRows(sources('/projects/DSP/board', more))
        .filter((row) => row.typedOnly && row.group === 'workspace')
        .map((row) => row.view.label);
    expect(typed({})).toEqual([
      'For you',
      'Help',
      'All ideas',
      'Projects',
      'People',
      'Organisation',
      'New project',
    ]);
    expect(typed({ can: { defineFields: true, createProject: false } })).toEqual([
      'For you',
      'Help',
      'All ideas',
      'Projects',
      'People',
      'Organisation',
      'Custom fields',
    ]);
    const fields = find(
      rootRows(sources('/settings', { can: { defineFields: true, createProject: false } })),
      'Custom fields',
    );
    expect([fields?.typedOnly, fields?.run]).toEqual([
      true,
      { kind: 'navigate', url: '/settings/fields' },
    ]);
    // The organisation's settings and the current project's Settings are two rows.
    const both = rootRows(sources('/projects/DSP/board')).filter(
      (row) => row.view.label === 'Organisation' || row.view.label === 'Settings',
    );
    expect(new Set(both.map((row) => row.id)).size).toBe(both.length);
    // Without a project New project stays typed-only, and is there only for those who may create one.
    const away = rootRows(
      sources('/people', { can: { defineFields: false, createProject: false } }),
    );
    expect(find(away, 'New project')).toBeUndefined();
    expect(find(rootRows(sources('/people')), 'New project')?.typedOnly).toBe(true);
  });

  it('offers the current project’s settings sections by typing, named “in Settings”, the section shown marked Current, to every role', () => {
    const rows = rootRows(sources('/projects/DSP/settings/workflow'));
    const sections = rows.filter((row) => row.id.startsWith('page-project-settings-'));
    expect(
      sections.map((row) => [row.view.label, row.view.sub, row.typedOnly, row.group, row.run]),
    ).toEqual([
      [
        'Issue types',
        'in Settings',
        true,
        'project',
        { kind: 'navigate', url: '/projects/DSP/settings/types' },
      ],
      [
        'Statuses',
        'in Settings',
        true,
        'project',
        { kind: 'navigate', url: '/projects/DSP/settings/statuses' },
      ],
      ['Workflow', 'in Settings', true, 'project', { kind: 'close' }],
      [
        'Fields',
        'in Settings',
        true,
        'project',
        { kind: 'navigate', url: '/projects/DSP/settings/fields' },
      ],
      [
        'Changes',
        'in Settings',
        true,
        'project',
        { kind: 'navigate', url: '/projects/DSP/settings/changes' },
      ],
    ]);
    // A Viewer reads every section too; no project, no sections; never the organisation’s Custom fields’ id.
    const viewer = rootRows(
      sources('/projects/DSP/issues', { projects: [{ ...DISPATCH, role: 'Viewer' }, DEPOT] }),
    );
    expect(viewer.filter((row) => row.id.startsWith('page-project-settings-'))).toHaveLength(5);
    expect(
      rootRows(sources('/people')).some((row) => row.id.startsWith('page-project-settings-')),
    ).toBe(false);
    const ids = rootRows(
      sources('/projects/DSP/issues', { can: { defineFields: true, createProject: true } }),
    ).map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Typed: “workflow” finds the section first.
    expect(rank('workflow', rows)[0]?.rows[0]?.row.id).toBe('page-project-settings-workflow');
  });

  it('offers Deleted issues in Settings, last, to the project’s Admins only (deleted issues design)', () => {
    const admin = rootRows(
      sources('/projects/DSP/settings/deleted', { projects: [{ ...DISPATCH, role: 'Admin' }] }),
    ).filter((row) => row.id.startsWith('page-project-settings-'));
    expect(admin.at(-1)).toMatchObject({
      id: 'page-project-settings-deleted',
      typedOnly: true,
      view: { label: 'Deleted issues', sub: 'in Settings', current: true },
      run: { kind: 'close' },
    });
    const shown = (role: 'Member' | 'Viewer' | 'Admin', projects = true) =>
      rootRows(
        sources('/projects/DSP/issues', {
          projects: projects ? [{ ...DISPATCH, role }] : null,
        }),
      ).some((row) => row.id === 'page-project-settings-deleted');
    expect([shown('Admin'), shown('Member'), shown('Viewer'), shown('Admin', false)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    // Typed: “deleted” finds it first for an Admin.
    const typed = rootRows(
      sources('/projects/DSP/issues', { projects: [{ ...DISPATCH, role: 'Admin' }] }),
    );
    expect(rank('deleted', typed)[0]?.rows[0]?.row.id).toBe('page-project-settings-deleted');
  });

  it('offers Issues assigned to… in the current project by typing, as a step', () => {
    const rows = rootRows(sources('/projects/DSP/board'));
    const assigned = rows.find((row) => row.id === 'assigned-to');
    expect([
      assigned?.view.label,
      assigned?.view.chevron,
      assigned?.typedOnly,
      assigned?.group,
      assigned?.run,
    ]).toEqual([
      'Issues assigned to…',
      true,
      true,
      'project',
      { kind: 'assigned', projectKey: 'DSP', projectName: 'Dispatch' },
    ]);
    expect(rank('assigned', rows)[0]?.rows[0]?.row.id).toBe('assigned-to');
    expect(rank('my issues', rows)[0]?.rows[0]?.row.id).toBe('assigned-to');
    expect(rootRows(sources('/people')).some((row) => row.id === 'assigned-to')).toBe(false);
  });

  it('offers “Use wilco from the terminal” by typing, everywhere, to Connect with the wilco CLI chosen', () => {
    const ids = (query: string, rows: RootRow[]) =>
      rank(query, rows).flatMap((group) => group.rows.map(({ row }) => row.id));
    for (const path of ['/people', '/projects/DSP/board', '/connect']) {
      const rows = rootRows(sources(path));
      const row = find(rows, 'Use wilco from the terminal');
      expect([
        row?.id,
        row?.typedOnly,
        row?.group,
        row?.view.start,
        row?.view.current,
        row?.run,
      ]).toEqual([
        'page-terminal',
        true,
        'general',
        { kind: 'icon', name: 'prompt' },
        undefined,
        { kind: 'navigate', url: '/connect?use=cli' },
      ]);
      expect(ids('', rows)).not.toContain('page-terminal');
      expect(ids('terminal', rows)[0]).toBe('page-terminal');
      for (const query of ['cli', 'command line', 'wilco command'])
        expect(ids(query, rows)).toContain('page-terminal');
    }
  });

  it('offers the other theme, and Use the Auto theme by typing unless Auto is already chosen', () => {
    const dark = rootRows(sources('/', { theme: { resolved: 'dark', choice: 'system' } }));
    expect(find(dark, 'Switch to the light theme')?.run).toEqual({ kind: 'theme', to: 'light' });
    expect(find(dark, 'Use the Auto theme')).toBeUndefined();
    const light = rootRows(sources('/', { theme: { resolved: 'light', choice: 'light' } }));
    expect(find(light, 'Switch to the dark theme')?.run).toEqual({ kind: 'theme', to: 'dark' });
    const auto = find(light, 'Use the Auto theme');
    expect([auto?.typedOnly, auto?.view.sub, auto?.run]).toEqual([
      true,
      'Auto follows your system',
      { kind: 'theme', to: 'system' },
    ]);
    expect(
      rank('system theme', light).flatMap((group) => group.rows.map(({ row }) => row.id)),
    ).toEqual([auto?.id]);
  });
});

describe('rootRows, the click setting (issue preview plan, task 2b.2)', () => {
  const ids = (query: string, rows: RootRow[]) =>
    rank(query, rows).flatMap((group) => group.rows.map(({ row }) => row.id));

  it('offers the one value not in force, by typing only, found by its words and synonyms', () => {
    const preview = rootRows(sources('/projects/DSP/issues'));
    const row = find(preview, 'A click on an issue opens its page');
    expect([
      row?.typedOnly,
      row?.run,
      find(preview, 'A click on an issue shows a preview'),
      ids('', preview).includes('click-setting'),
      ids('click', preview)[0],
      ids('preview', preview).includes('click-setting'),
    ]).toEqual([true, { kind: 'click', to: 'page' }, undefined, false, 'click-setting', true]);
    const page = rootRows(sources('/projects/DSP/issues', { click: 'page' }));
    expect([
      find(page, 'A click on an issue shows a preview')?.run,
      find(page, 'A click on an issue opens its page'),
    ]).toEqual([{ kind: 'click', to: 'preview' }, undefined]);
  });
});

const recent = (key: string, title: string, category: 'todo' | 'done' = 'todo'): RecentIssue => ({
  key,
  title,
  status: { name: category === 'done' ? 'Done' : 'To do', color: 'st-todo', category },
});
const RECENTS = [
  recent('DSP-14', 'Arrival window shows in the wrong time zone'),
  recent('DPF-7', 'Dock doors stay locked after the night shift'),
  recent('DSP-9', 'Print the loading board for the early shift', 'done'),
  recent('DSP-31', 'Board columns lose their order after a reload'),
  recent('DPF-4', 'Board view for the depot’s night crew'),
];

describe('recent issues', () => {
  it('lists up to 4, newest first, after the current project and before other projects, leaving out the issue on screen', () => {
    const board = empty(rootRows(sources('/projects/DSP/board', { recentIssues: RECENTS })));
    expect(board[1]).toEqual(['recent', RECENTS.slice(0, 4).map((each) => each.title)]);
    expect(board.map(([group]) => group)).toEqual(['project', 'recent', 'projects', 'general']);
    const issue = empty(rootRows(sources('/issues/DSP-14', { recentIssues: RECENTS })));
    expect(issue[1]).toEqual(['recent', RECENTS.slice(1).map((each) => each.title)]);
  });

  it('comes first without a project, so row 1 is the most recent issue', () => {
    const groups = rank('', rootRows(sources('/people', { recentIssues: RECENTS })));
    expect(groups[0]?.group).toBe('recent');
    expect(groups[0]?.rows[0]?.row.id).toBe('issue-DSP-14');
  });

  it('draws a recent with its status glyph, key and title, no face, another project’s tile and name, opens it, and finds the fifth by typing', () => {
    const rows = rootRows(sources('/projects/DSP/board', { recentIssues: RECENTS }));
    const dpf = rows.find((row) => row.id === 'issue-DPF-7');
    expect(dpf?.view).toEqual({
      id: 'issue-DPF-7',
      kind: 'issue',
      start: { kind: 'status', name: 'To do', color: 'st-todo' },
      issueKey: 'DPF-7',
      label: 'Dock doors stay locked after the night shift',
      otherProject: { id: 'DPF', key: 'DPF', name: DEPOT.name },
    });
    expect(rows.find((row) => row.id === 'issue-DSP-31')?.view.otherProject).toBeUndefined();
    expect(dpf?.run).toEqual({ kind: 'navigate', url: '/issues/DPF-7' });
    expect(rows.find((row) => row.id === 'issue-DSP-9')?.issue?.open).toBe(false);
    const typed = rank('depot', rows).flatMap((group) => group.rows.map(({ row }) => row.id));
    expect(typed).toContain('issue-DPF-4');
  });
});

describe('issue rows', () => {
  const hit = {
    key: 'DPF-11',
    title: 'Dock doors stay locked',
    status: { name: 'To do', color: 'st-todo', category: 'todo' as const },
    assignee: null,
    project: { key: 'DPF', name: 'Depot floor' },
  };

  it('ends an issue of another project with its project, and one of the current project with the assignee’s face', () => {
    expect(issueRow(hit, 'DSP', { group: 'issues', order: 0 }).view.otherProject).toEqual({
      id: 'DPF',
      key: 'DPF',
      name: 'Depot floor',
    });
    const own = issueRow(hit, 'DPF', { group: 'issues', order: 0 }).view;
    expect([own.otherProject, own.value]).toEqual([
      undefined,
      { glyph: { kind: 'person', person: null, size: 16 }, text: '' },
    ]);
  });

  it('draws an issue’s epic as its tag after the key, and nothing for an issue with none', () => {
    const epic = { key: 'DPF-4', title: 'Depot handover', color: 'moss' as const };
    expect([
      issueRow({ ...hit, parent: epic }, 'DPF', { group: 'issues', order: 0 }).view.epic,
      issueRow({ ...hit, parent: null }, 'DPF', { group: 'issues', order: 0 }).view.epic,
      issueRow(hit, 'DPF', { group: 'issues', order: 0 }).view.epic,
    ]).toEqual([epic, undefined, undefined]);
  });

  it('draws the lookup row with the issue’s row id: looking up, open after a failure, none once missing', () => {
    const pending = lookupRow({ key: 'DPF-11', state: 'pending' }, 'DSP', 0);
    expect([pending?.id, pending?.lookup, pending?.view.issueKey, pending?.view.label]).toEqual([
      'issue-DPF-11',
      true,
      'DPF-11',
      'Looking up this key…',
    ]);
    expect(lookupRow({ key: 'DPF-11', state: 'failed' }, 'DSP', 0)?.view.label).toBe('Open DPF-11');
    expect(lookupRow({ key: 'DPF-11', state: 'missing' }, 'DSP', 0)).toBeNull();
    const found = lookupRow({ key: 'DPF-11', state: 'found', hit }, 'DSP', 0);
    expect([found?.id, found?.view.label, found?.run]).toEqual([
      'issue-DPF-11',
      'Dock doors stay locked',
      { kind: 'navigate', url: '/issues/DPF-11' },
    ]);
  });

  it('keeps one row per key: a found issue takes its recent’s place and stays recent', () => {
    const rows = rootRows(sources('/projects/DSP/board', { recentIssues: RECENTS }));
    const before = rows.findIndex((row) => row.id === 'issue-DPF-7');
    const found = issueRow({ ...hit, key: 'DPF-7', title: 'Dock doors' }, 'DSP', {
      group: 'issues',
      order: 99,
    });
    const merged = withIssues(rows, [found]);
    expect(merged).toHaveLength(rows.length);
    expect(merged[before]).toMatchObject({
      group: 'recent',
      order: rows[before]?.order,
      issue: { recent: true },
      view: { label: 'Dock doors' },
    });
  });
});
