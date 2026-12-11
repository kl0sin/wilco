import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me, UserListItem } from '@wilco/contracts';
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

interface Options {
  me?: Me;
  query?: string | string[];
  /** Answers each confirm with this; null leaves the real dialog in place. */
  confirm?: boolean | null;
}

async function render(routes: Record<string, Reply | readonly Reply[]>, options: Options = {}) {
  const server = fakeServer(routes);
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
      `People from your allowed domains join by signing in at ${location.host}/sign-in`,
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

  it('shows Members the list without lead, emails or controls', async () => {
    const { el, names, roleSelect } = await render(
      { 'GET /users': ok(PEOPLE_FOR_MEMBERS) },
      { me: PIOTR },
    );
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    expect(el.textContent).not.toContain('allowed domains');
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
    expect(server.calls.map((call) => call.method)).toEqual(['GET']);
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
});
