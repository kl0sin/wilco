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
  const rows = () => [...el.querySelectorAll<HTMLElement>('ul.wl-list > li')];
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

  it('shows Jan S. (Admin) Anna’s role as a badge with its reason, and no More on her row', async () => {
    const { rows } = await render({ 'GET /users': ok(PEOPLE) }, { me: JAN_ME });
    const anna = rows()[0];
    expect(anna?.querySelector('app-chip[data-tone="role"]')?.textContent?.trim()).toBe('Owner');
    expect(anna?.textContent).toContain('Only an Owner can change an Owner.');
    expect(anna?.querySelector('button[aria-label^="More for"]')).toBeNull();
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
