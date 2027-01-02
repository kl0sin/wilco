import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Invitation, Me, UserListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { Toasts } from '../toasts/toasts';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { PeoplePage } from './people-page';
import {
  ANNA_ROW,
  JAN_ROW,
  PEOPLE,
  PEOPLE_FOR_MEMBERS,
  PIOTR_ROW,
  TOM_ROW,
  refused,
} from './testing';
import { setRoute } from '../../route-testing';
import { NOW } from '../ui/format/now';

/** The day the specs run on, in the viewer's zone. */
const TODAY = new Date(2026, 11, 10, 12, 0);
const daysAgo = (days: number) => new Date(2026, 11, 10 - days, 9, 0).toISOString();
/** The people as People's table shows them to an Owner or Admin (connect and people design, round 3). */
const WITH_FACTS: readonly UserListItem[] = [
  {
    ...ANNA_ROW,
    lastSeenAt: daysAgo(0),
    assistant: { name: 'Claude Code' },
    projects: ['DPF', 'DSP', 'OPS'],
    moreProjects: true,
    joinedAt: new Date(2026, 8, 2).toISOString(),
  },
  {
    ...JAN_ROW,
    lastSeenAt: daysAgo(3),
    assistant: { name: 'Claude Desktop' },
    projects: ['DSP'],
    joinedAt: new Date(2025, 9, 14).toISOString(),
  },
  { ...PIOTR_ROW, lastSeenAt: daysAgo(15), assistant: null, projects: [], joinedAt: daysAgo(20) },
  // Tom's client never said its name: "An assistant".
  {
    ...TOM_ROW,
    lastSeenAt: null,
    assistant: { name: null },
    projects: ['DSP', 'DPF', 'YRD'],
    moreProjects: true,
    joinedAt: daysAgo(40),
  },
];

const JAN_ME: Me = {
  user: { id: JAN_ROW.id, name: 'Jan S.', email: 'jan@example.com', image: null, avatar: null },
  organisationRole: 'Admin',
  rules: [{ action: ['read', 'updateRole', 'disable'], subject: 'User' }],
  ideasBoard: null,
  ideasBoards: [],
};
const TWO_OWNERS: readonly UserListItem[] = PEOPLE.map((person) =>
  person.id === JAN_ROW.id ? { ...person, organisationRole: 'Owner' } : person,
);

/** Open invitations, invented: Tom R.'s Gmail as Member, made today by Anna K.; Maja W.'s as Owner, three days ago. */
const TOM_INVITED: Invitation = {
  id: '019aa0c0-0000-7000-8000-000000000301',
  email: 'tom.r@gmail.com',
  role: 'Member',
  createdAt: daysAgo(0),
  invitedBy: 'Anna K.',
};
const MAJA_INVITED: Invitation = {
  id: '019aa0c0-0000-7000-8000-000000000302',
  email: 'maja.w@gmail.com',
  role: 'Owner',
  createdAt: daysAgo(3),
  invitedBy: 'Anna K.',
};
const invitations = (
  list: readonly Invitation[],
  domains = ['example.com'],
  mail = false,
): Reply => ({
  status: 200,
  body: { invitations: list, domains, mail },
});

interface Options {
  me?: Me;
  query?: string | string[];
  /** Answers each confirm with this; null leaves the real dialog in place. */
  confirm?: boolean | null;
}

async function render(routes: Record<string, Reply | readonly Reply[]>, options: Options = {}) {
  const server = fakeServer({ 'GET /invitations': invitations([]), ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const me = vi.fn(() => Promise.resolve(options.me ?? ANNA));
  const asked: ConfirmRequest[] = [];
  const copy = vi.fn(() => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me } },
      { provide: Clipboard, useValue: { copy } },
      { provide: NOW, useValue: () => TODAY },
      ...(options.confirm === null
        ? []
        : [
            {
              provide: ConfirmDialog,
              useValue: {
                confirm: (request: ConfirmRequest) => {
                  asked.push(request);
                  return Promise.resolve(options.confirm ?? true);
                },
              },
            },
          ]),
    ],
  });
  await TestBed.inject(SessionStore).load();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const toasts = TestBed.createComponent(Toasts);
  const fixture = TestBed.createComponent(PeoplePage);
  if (options.query !== undefined) setRoute('queryParams', { q: options.query });
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    toasts.detectChanges();
    await fixture.whenStable();
  };
  await settle();
  const rows = () => [
    ...el.querySelectorAll<HTMLElement>('ul.wl-list > li, app-people-table tbody tr'),
  ];
  const names = () => rows().map((row) => row.querySelector('.name')?.textContent?.trim());
  const button = (name: string, root: ParentNode = el) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) =>
        (node.getAttribute('aria-label') ?? node.textContent)?.replace(/\s+/g, ' ').trim() === name,
    );
  const roleSelect = (person: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="listbox"]')].find((node) =>
      (node.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(' ')
        .startsWith(`Role of ${person} `),
    );
  const choose = async (person: string, role: string) => {
    roleSelect(person)?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.textContent?.trim() === role)
      ?.click();
    await settle();
  };
  const menuItem = async (more: string, item: string) => {
    button(more)?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((node) => node.textContent?.trim() === item)
      ?.click();
    await settle();
  };
  const type = async (text: string) => {
    const field = el.querySelector<HTMLInputElement>('input[type="search"]');
    if (field) field.value = text;
    field?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const toast = () => (toasts.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
  return {
    fixture,
    el,
    server,
    me,
    asked,
    copy,
    navigate,
    settle,
    rows,
    names,
    button,
    roleSelect,
    choose,
    menuItem,
    type,
    toast,
  };
}

const ok = (body: unknown): Reply => ({ status: 200, body });
const roleOf = (person: UserListItem) => `PATCH /users/${person.id}/role`;
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

describe('PeoplePage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
    document.getElementById('wl-announcer')?.replaceChildren();
  });

  it('shows Owners and Admins the lead with Copy link and the emails', async () => {
    const { el, names, button } = await render({ 'GET /users': ok(PEOPLE) });
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('People');
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
      `People from example.com join by signing in at ${location.host}/sign-in. Invite anyone else.`,
    );
    expect(button('Copy link to the sign-in page')?.textContent?.trim()).toBe('Copy link');
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    expect(el.textContent).toContain('jan@example.com');
    expect(
      el.querySelector<HTMLInputElement>('input[type="search"]')?.getAttribute('aria-label'),
    ).toBe('Find by name or email');
  });

  it('copies the sign-in address and says "Copied" inline', async () => {
    const { el, copy, button, settle } = await render({ 'GET /users': ok(PEOPLE) });
    button('Copy link to the sign-in page')?.click();
    await settle();
    expect(copy).toHaveBeenCalledWith(`${location.origin}/sign-in`);
    expect(el.textContent).toContain('Copied');
  });

  it('shows Members the list without lead, emails, controls or invitations', async () => {
    const { el, names, roleSelect, button, server } = await render(
      { 'GET /users': ok(PEOPLE_FOR_MEMBERS) },
      { me: PIOTR },
    );
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    expect(el.textContent).not.toContain('join by signing in');
    expect(button('Invite')).toBeUndefined();
    expect(server.calls.some((call) => call.path === '/invitations')).toBe(false);
    expect(el.textContent).not.toContain('@example.com');
    expect(roleSelect('Jan S.')).toBeUndefined();
    expect(el.querySelector('button[aria-label^="More for"]')).toBeNull();
    expect(el.querySelector('app-people-table, .chips')).toBeNull();
    expect(
      [...el.querySelectorAll('app-chip[data-tone="role"]')].map((chip) =>
        chip.textContent?.trim(),
      ),
    ).toEqual(['Owner', 'Admin', 'Member', 'Member']);
    expect(
      el.querySelector<HTMLInputElement>('input[type="search"]')?.getAttribute('aria-label'),
    ).toBe('Find by name');
  });

  it('filters by name, and by email for Owners and Admins, and writes ?q= without a history entry', async () => {
    const { names, type, navigate } = await render({ 'GET /users': ok(PEOPLE) });
    await type('PIO');
    expect(names()).toEqual(['Piotr']);
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { q: 'PIO' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    await type('tom@');
    expect(names()).toEqual(['Tom R.']);
    await type('');
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { q: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('starts from the search in the address', async () => {
    const { names } = await render({ 'GET /users': ok(PEOPLE) }, { query: 'jan' });
    expect(names()).toEqual(['Jan S.']);
  });

  it('takes the first of a repeated ?q=', async () => {
    const { names } = await render({ 'GET /users': ok(PEOPLE) }, { query: ['jan', 'tom'] });
    expect(names()).toEqual(['Jan S.']);
  });

  it('says "Nobody matches “xyz”." with Clear search, and announces it through the summary', async () => {
    const { el, names, type, button, settle } = await render({ 'GET /users': ok(PEOPLE) });
    await type('xyz');
    expect(names()).toEqual([]);
    expect(el.textContent).toContain('Nobody matches “xyz”.');
    await vi.waitFor(() => expect(announced()).toBe('Nobody matches “xyz”.'));
    await type('jan');
    await vi.waitFor(() => expect(announced()).toBe('Showing people matching jan'));
    button('Clear search')?.click();
    await settle();
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
  });

  it('renders and filters hundreds of people', async () => {
    const many = Array.from({ length: 500 }, (_, i) => ({
      ...PIOTR_ROW,
      id: `019aa0c0-0000-7000-8000-${String(i).padStart(12, '0')}`,
      name: `Person ${i}`,
      email: `person${i}@example.com`,
    }));
    const { rows, type } = await render({ 'GET /users': ok([ANNA_ROW, ...many]) });
    expect(rows().length).toBe(501);
    await type('Person 49');
    expect(rows().length).toBe(11);
  });

  it('confirms a disable, a promotion to Owner, a demotion of another Owner and a self-demotion with decision 39’s words, and nothing else', async () => {
    // The server answers each change with the person as they were, so every row keeps its controls for the next question.
    const { asked, choose, menuItem } = await render({
      'GET /users': ok(TWO_OWNERS),
      [roleOf(PIOTR_ROW)]: ok(PIOTR_ROW),
      [roleOf(JAN_ROW)]: ok(TWO_OWNERS[1]),
      [roleOf(ANNA_ROW)]: ok(ANNA_ROW),
      [`POST /users/${PIOTR_ROW.id}/disable`]: ok(PIOTR_ROW),
      [`POST /users/${TOM_ROW.id}/enable`]: ok({ ...TOM_ROW, disabledAt: null }),
    });
    await menuItem('More for Piotr', 'Disable Piotr…');
    await choose('Piotr', 'Owner');
    await choose('Jan S.', 'Admin');
    await choose('Anna K.', 'Member');
    await menuItem('More for Tom R.', 'Enable Tom R.');
    expect(asked).toEqual([
      {
        heading: 'Disable Piotr?',
        body: 'Piotr is signed out everywhere at once, and every assistant token Piotr made stops working. Their issues and history stay as they are. You can enable Piotr again later, but the tokens stay revoked.',
        action: 'Disable Piotr',
        tone: 'danger',
      },
      {
        heading: 'Make Piotr an Owner?',
        body: 'Owners can do everything, including changing your role and disabling you.',
        action: 'Make Piotr an Owner',
        tone: 'default',
      },
      {
        heading: 'Make Jan S. an Admin?',
        body: 'Jan S. will no longer be able to name Owners or change organisation settings. Project roles given to Jan S. stay.',
        action: 'Make Jan S. an Admin',
        tone: 'default',
      },
      {
        heading: 'Make yourself a Member?',
        body: 'You will no longer be able to manage people or create projects. Only an Owner or an Admin can give the role back. Project roles given to you stay.',
        action: 'Make me a Member',
        tone: 'danger',
      },
    ]);
  });

  it('asks nothing when an Admin changes a Member to Admin, and confirms an Owner lowering herself to Admin', async () => {
    const { asked, choose, server } = await render({
      'GET /users': ok(TWO_OWNERS),
      [roleOf(PIOTR_ROW)]: ok({ ...PIOTR_ROW, organisationRole: 'Admin' }),
      [roleOf(ANNA_ROW)]: ok({ ...ANNA_ROW, organisationRole: 'Admin' }),
    });
    await choose('Piotr', 'Admin');
    expect(asked).toEqual([]);
    await choose('Anna K.', 'Admin');
    expect(asked).toEqual([
      {
        heading: 'Make yourself an Admin?',
        body: 'You will no longer be able to name Owners or change organisation settings. Only another Owner can make you an Owner again.',
        action: 'Make me an Admin',
        tone: 'danger',
      },
    ]);
    expect(server.calls.filter((call) => call.method === 'PATCH').length).toBe(2);
  });

  it('sends nothing when the dialog is cancelled', async () => {
    const { choose, server, roleSelect } = await render(
      { 'GET /users': ok(PEOPLE) },
      { confirm: false },
    );
    await choose('Piotr', 'Owner');
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /users',
      'GET /invitations',
    ]);
    expect(roleSelect('Piotr')?.textContent?.trim()).toBe('Member');
  });

  it('toasts "Piotr is now an Admin." after the server answered', async () => {
    const { choose, toast, roleSelect } = await render({
      'GET /users': ok(PEOPLE),
      [roleOf(PIOTR_ROW)]: ok({ ...PIOTR_ROW, organisationRole: 'Admin' }),
    });
    await choose('Piotr', 'Admin');
    expect(toast()).toContain('Piotr is now an Admin.');
    expect(roleSelect('Piotr')?.textContent?.trim()).toBe('Admin');
  });

  it('says Tom R. can sign in again after Enable, without a dialog', async () => {
    const { asked, menuItem, toast } = await render({
      'GET /users': ok(PEOPLE),
      [`POST /users/${TOM_ROW.id}/enable`]: ok({ ...TOM_ROW, disabledAt: null }),
    });
    await menuItem('More for Tom R.', 'Enable Tom R.');
    expect(asked).toEqual([]);
    expect(toast()).toContain('Tom R. can sign in again. Their old assistant tokens stay revoked.');
  });

  it('reloads the list after 409 last_owner, 404 and 403', async () => {
    const { choose, server, toast, me } = await render({
      'GET /users': ok(PEOPLE),
      [roleOf(PIOTR_ROW)]: [
        refused(409, 'last_owner'),
        refused(404, 'not_found'),
        refused(403, 'forbidden'),
        'offline',
      ],
    });
    const gets = () => server.calls.filter((call) => call.path === '/users').length;
    await choose('Piotr', 'Admin');
    expect([gets(), toast()]).toEqual([
      2,
      expect.stringContaining('The organisation must keep one active Owner.'),
    ]);
    await choose('Piotr', 'Admin');
    expect([gets(), toast()]).toEqual([
      3,
      expect.stringContaining('This person is no longer in the list.'),
    ]);
    const sessions = me.mock.calls.length;
    await choose('Piotr', 'Admin');
    // The client has refreshed the session already: the page reloads the list only.
    expect([gets(), me.mock.calls.length - sessions, toast()]).toEqual([
      4,
      1,
      expect.stringContaining('You can no longer do this. Your role may have changed.'),
    ]);
    await choose('Piotr', 'Admin');
    expect([gets(), toast()]).toEqual([
      4,
      expect.stringContaining('Could not change Piotr’s role. Try again.'),
    ]);
  });

  it('refreshes the session after a self-demotion', async () => {
    const { choose, me, server } = await render(
      {
        'GET /users': ok(PEOPLE),
        [roleOf(JAN_ROW)]: ok({ ...JAN_ROW, organisationRole: 'Member' }),
      },
      { me: JAN_ME },
    );
    const before = me.mock.calls.length;
    await choose('Jan S.', 'Member');
    expect(me.mock.calls.length - before).toBe(1);
    expect(server.calls.filter((call) => call.path === '/users').length).toBe(2);
  });

  it('keeps the reason inside the role menu: an Owner seen by an Admin, and the last active Owner', async () => {
    const menu = async (person: string) => {
      roleSelect(person)?.click();
      await settle();
      const list = document.querySelector('.cdk-overlay-container [role="listbox"]');
      const shown = [...(list?.querySelectorAll('[role="option"]') ?? [])].map((option) => [
        option.textContent?.trim(),
        option.getAttribute('aria-disabled'),
      ]);
      const why = document.getElementById(list?.getAttribute('aria-describedby') ?? '');
      roleSelect(person)?.click();
      await settle();
      return [shown, why?.textContent?.trim()];
    };
    let { rows, roleSelect, settle } = await render({ 'GET /users': ok(PEOPLE) }, { me: JAN_ME });
    expect(rows()[0]?.textContent).not.toContain('Only an Owner can change an Owner.');
    expect(await menu('Anna K.')).toEqual([
      [
        ['Owner', 'false'],
        ['Admin', 'true'],
        ['Member', 'true'],
      ],
      'Only an Owner can change an Owner.',
    ]);
    expect(rows()[0]?.querySelector('button[aria-label^="More for"]')).toBeNull();
    TestBed.resetTestingModule();
    ({ rows, roleSelect, settle } = await render({ 'GET /users': ok(PEOPLE) }));
    expect(rows()[0]?.textContent).not.toContain('only active Owner');
    expect((await menu('Anna K.'))[1]).toBe(
      'You are the only active Owner. Make someone else an Owner before you change your role.',
    );
  });

  it('shows Owners and Admins a table: last seen, the assistant, their projects and the day joined, by last seen', async () => {
    const { rows, el } = await render({ 'GET /users': ok(WITH_FACTS) });
    const cells = (row: HTMLElement | undefined) =>
      [...(row?.querySelectorAll('td') ?? [])].map((cell) =>
        cell.textContent?.replace(/\s+/g, ' ').trim(),
      );
    expect([...el.querySelectorAll('th')].map((th) => th.textContent?.trim())).toEqual([
      'Person',
      'Role',
      'Last seen',
      'Assistant',
      'Projects',
      'Joined',
      'Actions',
    ]);
    expect(rows().map((row) => cells(row).slice(2, 6))).toEqual([
      ['Today', 'Claude Code', 'Every project', '2 Sep'],
      ['3 days ago', 'Claude Desktop', 'Every project', '14 Oct 2025'],
      ['2 weeks ago', 'No assistant yet', 'No projects', '20 Nov'],
      ['Never signed in', 'An assistant', 'DSP DPF YRD and more', '31 Oct'],
    ]);
    expect(cells(rows()[3])[0]).toBe('Tom R.Disabled 12 Novtom@example.com');
    // The green dot stands beside "Today" only; the assistant's mark says its kind.
    expect(rows().map((row) => row.querySelector('.here') !== null)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(
      rows()
        .slice(0, 2)
        .map((row) => row.querySelector('.client app-icon rect')?.getAttribute('height')),
    ).toEqual(['9', '7.5']); // a terminal's frame, a desktop's screen (icon.ts)
    expect(el.querySelector('th[aria-sort]')?.textContent?.trim()).toBe('Last seen');
    expect(el.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('descending');
  });

  it('sorts by a header, and turns it round on a second press; an empty cell stays last', async () => {
    const { names, button, el, settle } = await render({ 'GET /users': ok(WITH_FACTS) });
    const sorted = () => [
      el.querySelector('th[aria-sort]')?.textContent?.trim(),
      el.querySelector('th[aria-sort]')?.getAttribute('aria-sort'),
      names(),
    ];
    button('Person')?.click();
    await settle();
    expect(sorted()).toEqual(['Person', 'ascending', ['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']]);
    button('Person')?.click();
    await settle();
    expect(sorted()).toEqual(['Person', 'descending', ['Tom R.', 'Piotr', 'Jan S.', 'Anna K.']]);
    button('Last seen')?.click();
    await settle();
    button('Last seen')?.click();
    await settle();
    expect(sorted()).toEqual(['Last seen', 'ascending', ['Piotr', 'Jan S.', 'Anna K.', 'Tom R.']]);
    button('Joined')?.click();
    await settle();
    expect(sorted()).toEqual(['Joined', 'descending', ['Piotr', 'Tom R.', 'Anna K.', 'Jan S.']]);
    // "Every project" (an Owner or Admin) before any tiles, "No projects" last either way.
    button('Projects')?.click();
    await settle();
    expect(sorted()).toEqual(['Projects', 'ascending', ['Anna K.', 'Jan S.', 'Tom R.', 'Piotr']]);
    button('Projects')?.click();
    await settle();
    expect(sorted()).toEqual(['Projects', 'descending', ['Tom R.', 'Anna K.', 'Jan S.', 'Piotr']]);
  });

  // Minors line 10: stacked under 960 px the headers go; the table's own Sort, as the Ideas list's, takes their place.
  it('sorts the stacked table by its Sort menu, as the Ideas list’s: each item says its way, and the chosen one again changes nothing', async () => {
    const { names, el, settle } = await render({ 'GET /users': ok(WITH_FACTS) });
    const sort = el.querySelector<HTMLButtonElement>('app-people-table .sorting button')!;
    const said = () => sort.textContent?.replace(/\s+/g, ' ').trim();
    const pick = async (choice: string) => {
      sort.click();
      await settle();
      const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
      // Review m8: the menu's "Sort" heading, then every column both ways, each in words.
      expect([
        menu.getAttribute('aria-label'),
        menu.querySelector('.heading')?.textContent?.trim(),
        [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].map((item) => [
          item.textContent?.trim(),
          item.getAttribute('aria-checked'),
        ]),
      ]).toEqual([
        'Sort',
        'Sort',
        [
          'Person, A to Z',
          'Person, Z to A',
          'Role, Owner first',
          'Role, Member first',
          'Last seen, most recent first',
          'Last seen, least recent first',
          'Assistant, A to Z',
          'Assistant, Z to A',
          'Projects, A to Z',
          'Projects, Z to A',
          'Joined, newest first',
          'Joined, oldest first',
        ].map((words) => [words, String(said() === `Sort: ${words}`)]),
      ]);
      [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
        .find((item) => item.textContent?.trim() === choice)!
        .click();
      await settle();
    };
    expect(said()).toBe('Sort: Last seen, most recent first');
    await pick('Person, A to Z');
    expect([said(), names()]).toEqual([
      'Sort: Person, A to Z',
      ['Anna K.', 'Jan S.', 'Piotr', 'Tom R.'],
    ]);
    await pick('Person, Z to A');
    expect([said(), names()]).toEqual([
      'Sort: Person, Z to A',
      ['Tom R.', 'Piotr', 'Jan S.', 'Anna K.'],
    ]);
    // The chosen one again turns nothing round.
    await pick('Person, Z to A');
    expect([said(), names()]).toEqual([
      'Sort: Person, Z to A',
      ['Tom R.', 'Piotr', 'Jan S.', 'Anna K.'],
    ]);
    // The wide table's header says the same sort.
    expect(el.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('descending');
    await pick('Joined, newest first');
    expect([said(), names()]).toEqual([
      'Sort: Joined, newest first',
      ['Piotr', 'Tom R.', 'Anna K.', 'Jan S.'],
    ]);
  });

  it('narrows the table with the chips, and a chip that keeps nobody says so with Show everyone', async () => {
    const { el, names, button, settle, type } = await render({ 'GET /users': ok(WITH_FACTS) });
    const press = async (chip: string) => {
      button(chip)?.click();
      await settle();
    };
    expect(button('Everyone')?.getAttribute('aria-pressed')).toBe('true');
    await press('No assistant yet');
    expect(button('No assistant yet')?.getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Piotr']);
    await press('Not seen for 2 weeks');
    expect(names()).toEqual(['Piotr']);
    await press('Disabled');
    expect(names()).toEqual(['Tom R.']);
    // A chip that keeps someone, and a search none of them matches: the search's sentence, not the chip's.
    await press('No assistant yet');
    await type('xyz');
    expect(el.querySelector('.nobody p')?.textContent?.trim()).toBe('Nobody matches “xyz”.');
    button('Clear search')?.click();
    await settle();
    expect(names()).toEqual(['Piotr']);
    TestBed.resetTestingModule();
    const again = await render({
      'GET /users': ok(WITH_FACTS.map((person) => ({ ...person, disabledAt: null }))),
    });
    button('Disabled', again.el)?.click();
    await again.settle();
    expect(again.el.querySelector('.nobody p')?.textContent?.trim()).toBe('Nobody is disabled.');
    button('Show everyone', again.el)?.click();
    await again.settle();
    expect(again.names()).toHaveLength(4);
  });

  it('returns focus to the row’s trigger after the dialog', async () => {
    const { button, settle } = await render({ 'GET /users': ok(PEOPLE) }, { confirm: null });
    const more = button('More for Piotr');
    more?.focus();
    more?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((node) => node.textContent?.trim() === 'Disable Piotr…')
      ?.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    button('Cancel', document)?.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(button('More for Piotr'));
  });

  it('shows the loading state, then the failed state with Try again', async () => {
    const { el, button, settle, names } = await render({
      'GET /users': ['offline', ok(PEOPLE)],
    });
    expect(el.textContent).toContain('The people could not be loaded.');
    expect(el.querySelector('input[type="search"]')).toBeNull();
    button('Try again')?.click();
    await settle();
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    // The search stands on the header's filter line, as on Issues and Board.
    expect(el.querySelector('app-page-header .filters input[type="search"]')).not.toBeNull();
  });

  it('puts focus on the heading after a self-demotion took the controls away', async () => {
    const { el, choose, me, roleSelect, settle } = await render(
      {
        'GET /users': ok(PEOPLE),
        [roleOf(JAN_ROW)]: ok({ ...JAN_ROW, organisationRole: 'Member' }),
      },
      { me: JAN_ME },
    );
    me.mockImplementation(() =>
      Promise.resolve({ ...JAN_ME, organisationRole: 'Member', rules: [] }),
    );
    roleSelect('Jan S.')?.focus();
    await choose('Jan S.', 'Member');
    await settle();
    expect(roleSelect('Jan S.')).toBeUndefined();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('keeps the visually hidden summary off the atom’s host', async () => {
    const { el } = await render({ 'GET /users': ok(PEOPLE) });
    const summary = el.querySelector('app-result-summary');
    expect([summary?.classList.contains('tw:sr-only'), summary?.parentElement?.className]).toEqual([
      false,
      'tw:sr-only',
    ]);
  });

  describe('invitations', () => {
    const cells = (row: HTMLElement | undefined) =>
      [...(row?.querySelectorAll('td') ?? [])].map((cell) =>
        cell.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const form = (el: HTMLElement) => el.querySelector<HTMLElement>('app-invite-form');
    const address = (el: HTMLElement) =>
      el.querySelector<HTMLInputElement>('app-invite-form input[type="email"]');
    const write = (el: HTMLElement, text: string) => {
      const field = address(el);
      if (field) field.value = text;
      field?.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const submit = (el: HTMLElement) =>
      el
        .querySelector('app-invite-form form')
        ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const roleOptions = async (el: HTMLElement, settle: () => Promise<void>) => {
      el.querySelector<HTMLElement>('app-invite-form [aria-haspopup="listbox"]')?.click();
      await settle();
      const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
      return options;
    };

    it('says how people join, with domains and without', async () => {
      const { el } = await render({
        'GET /users': ok(PEOPLE),
        'GET /invitations': invitations([], ['example.com', 'example.org']),
      });
      expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
        `People from example.com and example.org join by signing in at ${location.host}/sign-in. Invite anyone else.`,
      );
      TestBed.resetTestingModule();
      const without = await render({
        'GET /users': ok(PEOPLE),
        'GET /invitations': invitations([], []),
      });
      expect(without.el.textContent?.replace(/\s+/g, ' ')).toContain(
        `People you invite join by signing in with Google at ${location.host}/sign-in`,
      );
      TestBed.resetTestingModule();
      const mailed = await render({
        'GET /users': ok(PEOPLE),
        'GET /invitations': invitations([], [], true),
      });
      expect(mailed.el.textContent?.replace(/\s+/g, ' ')).toContain(
        `People you invite join by signing in at ${location.host}/sign-in`,
      );
    });

    it('draws invited people first whatever the sort: the address, Invited, who and when, the role in words, Never signed in', async () => {
      const { el, rows, button, settle } = await render({
        'GET /users': ok(WITH_FACTS),
        'GET /invitations': invitations([TOM_INVITED, MAJA_INVITED]),
      });
      const words = (row: HTMLElement | undefined, selector: string) =>
        row?.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
      expect([
        words(rows()[0], '.name')?.replace(/\s/g, ''),
        words(rows()[0], 'app-chip'),
        words(rows()[0], '.sub'),
      ]).toEqual(['tom.r@gmail.com', 'Invited', 'Invited today by Anna K.']);
      expect(cells(rows()[0]).slice(1)).toEqual(['Member', 'Never signed in', '–', '–', '–', '']);
      expect(words(rows()[1], '.sub')).toBe('Invited 3 days ago by Anna K.');
      // No role menu on an invitation: the role is plain words.
      expect(rows()[0]?.querySelector('[aria-haspopup="listbox"]')).toBeNull();
      expect(button('More for tom.r@gmail.com')).toBeDefined();
      button('Person')?.click();
      await settle();
      expect(
        rows().map((row) => row.querySelector('.name')?.textContent?.replace(/\s+/g, '')),
      ).toEqual(['tom.r@gmail.com', 'maja.w@gmail.com', 'AnnaK.', 'JanS.', 'Piotr', 'TomR.']);
      // A search finds an invitation by its address.
      const field = el.querySelector<HTMLInputElement>('input[type="search"]');
      if (field) field.value = 'maja';
      field?.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      expect(
        rows().map((row) => row.querySelector('.name')?.textContent?.replace(/\s+/g, '')),
      ).toEqual(['maja.w@gmail.com']);
    });

    it('gives an Admin no Cancel on an Owner invitation, and no Owner to invite', async () => {
      const { el, button, settle } = await render(
        {
          'GET /users': ok(PEOPLE),
          'GET /invitations': invitations([TOM_INVITED, MAJA_INVITED]),
        },
        { me: JAN_ME },
      );
      expect(button('More for tom.r@gmail.com')).toBeDefined();
      expect(button('More for maja.w@gmail.com')).toBeUndefined();
      button('Invite')?.click();
      await settle();
      expect((await roleOptions(el, settle)).map((option) => option.textContent?.trim())).toEqual([
        'Member',
        'Admin',
      ]);
    });

    it('keeps only invited people under Invited, and says "Nobody is invited." with Show everyone', async () => {
      const { el, names, button, settle } = await render({
        'GET /users': ok(PEOPLE),
        'GET /invitations': invitations([TOM_INVITED]),
      });
      const chips = [...el.querySelectorAll('.chips button')].map((chip) =>
        chip.textContent?.trim(),
      );
      expect(chips.at(-1)).toBe('Invited');
      // The other chips are about people in wilco: no invitation there.
      button('No assistant yet')?.click();
      await settle();
      expect(el.textContent).not.toContain('tom.r@gmail.com');
      button('Invited')?.click();
      await settle();
      expect(names().map((name) => name?.replace(/\s+/g, ''))).toEqual(['tom.r@gmail.com']);
      TestBed.resetTestingModule();
      const again = await render({ 'GET /users': ok(PEOPLE) });
      button('Invited', again.el)?.click();
      await again.settle();
      expect(again.el.querySelector('.nobody p')?.textContent?.trim()).toBe('Nobody is invited.');
      button('Show everyone', again.el)?.click();
      await again.settle();
      expect(again.names()).toHaveLength(4);
    });

    it('opens the Invite line with focus on the address; Cancel and Escape close it and focus goes back to Invite', async () => {
      const { el, button, settle } = await render({ 'GET /users': ok(PEOPLE) });
      const invite = button('Invite');
      expect(invite?.getAttribute('aria-expanded')).toBe('false');
      invite?.click();
      await settle();
      expect(invite?.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(address(el));
      expect(el.querySelector('app-invite-form label')?.textContent?.trim()).toBe('Google address');
      expect(form(el)?.textContent?.replace(/\s+/g, ' ')).toContain(
        'They sign in with Google on this address and join with this role. wilco sends no email: tell them yourself.',
      );
      expect((await roleOptions(el, settle)).map((option) => option.textContent?.trim())).toEqual([
        'Member',
        'Admin',
        'Owner',
      ]);
      document.body.click();
      await settle();
      button('Cancel', form(el) ?? el)?.click();
      await settle();
      expect(form(el)).toBeNull();
      expect(document.activeElement).toBe(invite);
      invite?.click();
      await settle();
      address(el)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      expect(form(el)).toBeNull();
      expect(document.activeElement).toBe(invite);
    });

    it('invites: the row appears once the server answers, the line closes and a toast says it', async () => {
      const { el, button, settle, server, toast, names } = await render({
        'GET /users': ok(PEOPLE),
        'POST /invitations': {
          status: 201,
          body: { ...TOM_INVITED, role: 'Admin', email: 'Tom.R@gmail.com' },
        },
      });
      button('Invite')?.click();
      await settle();
      write(el, '  Tom.R@gmail.com ');
      const options = await roleOptions(el, settle);
      options.find((option) => option.textContent?.trim() === 'Admin')?.click();
      await settle();
      submit(el);
      await settle();
      expect(server.calls.at(-1)).toEqual({
        method: 'POST',
        path: '/invitations',
        body: { email: 'Tom.R@gmail.com', role: 'Admin' },
      });
      expect(form(el)).toBeNull();
      expect(document.activeElement).toBe(button('Invite'));
      expect(names()[0]?.replace(/\s+/g, '')).toBe('Tom.R@gmail.com');
      expect(toast()).toContain('Tom.R@gmail.com invited as Admin.');
    });

    it('says a refusal under the line and keeps what was typed', async () => {
      const { el, button, settle, server } = await render({
        'GET /users': ok(PEOPLE),
        'POST /invitations': [
          refused(409, 'already_invited'),
          refused(409, 'already_member'),
          refused(409, 'disabled_member'),
        ],
      });
      button('Invite')?.click();
      await settle();
      const said: (string | undefined)[] = [];
      for (const email of ['tom.r@gmail.com', 'jan@example.com', 'tom@example.com']) {
        write(el, email);
        submit(el);
        await settle();
        said.push(form(el)?.querySelector('.wl-error')?.textContent?.trim());
        expect(address(el)?.value).toBe(email);
        expect(address(el)?.getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(address(el));
      }
      expect(said).toEqual([
        'tom.r@gmail.com is already invited.',
        'jan@example.com is already in wilco.',
        'tom@example.com is disabled. Enable them instead.',
      ]);
      // Not an address: said here, nothing sent.
      const sent = server.calls.length;
      write(el, 'tom.r');
      submit(el);
      await settle();
      expect(form(el)?.querySelector('.wl-error')?.textContent?.trim()).toBe(
        'Enter an address such as name@gmail.com.',
      );
      expect(server.calls.length).toBe(sent);
    });

    it('cancels an invitation from More, once the server answers', async () => {
      const { button, settle, server, toast, names } = await render({
        'GET /users': ok(PEOPLE),
        'GET /invitations': invitations([TOM_INVITED]),
        [`DELETE /invitations/${TOM_INVITED.id}`]: { status: 204 },
      });
      button('More for tom.r@gmail.com')?.click();
      await settle();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((node) => node.textContent?.trim() === 'Cancel invitation')
        ?.click();
      await settle();
      expect(server.calls.at(-1)).toMatchObject({
        method: 'DELETE',
        path: `/invitations/${TOM_INVITED.id}`,
      });
      expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
      expect(toast()).toContain('The invitation of tom.r@gmail.com is cancelled.');
    });
  });
});
