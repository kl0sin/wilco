import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me, UserListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { Toasts } from '../toasts/toasts';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { MembersPage } from './members-page';
import {
  ANNA_ROW,
  FLEET_PROJECT,
  JAN_ROW,
  PEOPLE,
  PIOTR_ROW,
  SECRET,
  TOM_ROW,
  member,
  refused,
} from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const MEMBERS = [member(ANNA_ROW, 'Admin'), member(PIOTR_ROW, 'Viewer'), member(TOM_ROW, 'Viewer')];
const put = (person: UserListItem) => `PUT /projects/SEC/members/${person.id}`;
const del = (person: UserListItem) => `DELETE /projects/SEC/members/${person.id}`;
const secret = (routes: Record<string, Reply | readonly Reply[]> = {}) => ({
  'GET /projects/SEC': ok(SECRET),
  'GET /projects/SEC/members': ok(MEMBERS),
  'GET /users': ok(PEOPLE),
  ...routes,
});

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me; key?: string; confirm?: boolean } = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const asked: ConfirmRequest[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
      {
        provide: ConfirmDialog,
        useValue: {
          confirm: (request: ConfirmRequest) => {
            asked.push(request);
            return Promise.resolve(options.confirm ?? true);
          },
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const toasts = TestBed.createComponent(Toasts);
  const fixture = TestBed.createComponent(MembersPage);
  setRoute('params', { key: options.key ?? 'SEC' });
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    toasts.detectChanges();
    await fixture.whenStable();
  };
  await settle();
  const names = () =>
    [...el.querySelectorAll('ul.wl-list > li .name')].map((node) => node.textContent?.trim());
  const selectNamed = (prefix: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="listbox"]')].find((node) =>
      (node.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(' ')
        .startsWith(prefix),
    );
  const options_ = () =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((node) =>
      node.textContent?.trim(),
    );
  const pick = async (prefix: string, option: string) => {
    selectNamed(prefix)?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((node) => node.textContent?.trim() === option)
      ?.click();
    await settle();
  };
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) =>
        (node.getAttribute('aria-label') ?? node.textContent)?.replace(/\s+/g, ' ').trim() === name,
    );
  const removeVia = async (person: string, item = 'Remove…') => {
    button(`More for ${person}`)?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((node) => node.textContent?.trim() === item)
      ?.click();
    await settle();
  };
  const toast = () => (toasts.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
  return {
    fixture,
    el,
    server,
    asked,
    navigate,
    settle,
    names,
    selectNamed,
    options: options_,
    pick,
    button,
    removeVia,
    toast,
  };
}

describe('MembersPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('shows the lead "Organisation Owners and Admins can administer every project."', async () => {
    const { el, names } = await render(secret());
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Members');
    expect(el.textContent).toContain(
      'Organisation Owners and Admins can administer every project.',
    );
    // A workspace page: no crumb above the title (the sidebar names the project).
    expect(el.querySelector('app-page-header a')).toBeNull();
    expect(names()).toEqual(['Anna K.', 'Piotr', 'Tom R.']);
  });

  it('offers Add person and the role selects only with role Admin', async () => {
    const admin = await render(secret());
    expect(admin.selectNamed('Role of Piotr in Secret')).toBeDefined();
    expect(admin.el.textContent).toContain('Add person');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const viewer = await render(
      secret({ 'GET /projects/SEC': ok({ ...SECRET, role: 'Viewer' }) }),
      { me: PIOTR },
    );
    expect(viewer.el.querySelector('button[aria-haspopup="listbox"]')).toBeNull();
    expect(viewer.el.textContent).not.toContain('Add person');
    expect(viewer.el.querySelector('.more button')).toBeNull();
    expect(viewer.server.calls.some((call) => call.path === '/users')).toBe(false);
  });

  it('lists in the add picker the active people who are not members, searchable by name', async () => {
    const { selectNamed, settle, options } = await render(secret());
    selectNamed('Person to add')?.click();
    await settle();
    // Anna, Piotr and Tom are members; Tom is disabled too.
    expect(options()).toEqual(['Jan S.']);
  });

  it('adds through one inline row: a person, a role and Add', async () => {
    const { el, server, pick, button, settle, names, toast, selectNamed } = await render(
      secret({ [put(JAN_ROW)]: ok(member(JAN_ROW, 'Member')) }),
    );
    expect(button('Add')?.disabled).toBe(true);
    await pick('Person to add', 'Jan S.');
    await pick('Role to give', 'Member');
    expect(button('Add')?.disabled).toBe(false);
    button('Add')?.click();
    await settle();
    expect(server.calls.at(-1)).toEqual({
      method: 'PUT',
      path: `/projects/SEC/members/${JAN_ROW.id}`,
      body: { role: 'Member' },
    });
    expect(names()).toEqual(['Anna K.', 'Jan S.', 'Piotr', 'Tom R.']);
    expect(toast()).toContain('Jan S. is now a Member of Secret.');
    // Empty again, Viewer again, and Add waits for the next person.
    expect([
      selectNamed('Person to add')?.textContent?.trim(),
      button('Add')?.disabled,
      el.textContent,
    ]).toEqual(['Choose a person', true, expect.stringContaining('Add person')]);
  });

  it('tells two people of the same name apart with (1) and (2), and names the one added in the toast', async () => {
    const twin: UserListItem = { ...JAN_ROW, id: '019aa0c0-0000-7000-8000-000000000009' };
    const { selectNamed, settle, options, pick, button, toast } = await render(
      secret({
        'GET /users': ok([...PEOPLE, twin]),
        [put(twin)]: ok(member(twin, 'Viewer')),
      }),
    );
    selectNamed('Person to add')?.click();
    await settle();
    expect(options()).toEqual(['Jan S. (1)', 'Jan S. (2)']);
    document.body.click();
    await settle();
    await pick('Person to add', 'Jan S. (2)');
    button('Add')?.click();
    await settle();
    expect(toast()).toContain('Jan S. is now a Viewer of Secret.');
  });

  it('confirms a removal only when it ends access, with decision 40’s words, and "You will no longer see Secret." for yourself', async () => {
    const { asked, removeVia, server, names } = await render(
      secret({
        [del(PIOTR_ROW)]: { status: 204 },
        [del(ANNA_ROW)]: { status: 204 },
      }),
    );
    await removeVia('Piotr');
    expect(asked).toEqual([
      {
        heading: 'Remove Piotr from Secret?',
        body: 'Piotr will no longer see Secret or its issues. Assistant tokens limited to Secret stop working.',
        action: 'Remove Piotr',
        tone: 'danger',
      },
    ]);
    expect(names()).toEqual(['Anna K.', 'Tom R.']);
    // Anna is an organisation Owner: removing her binding ends nothing, so nothing is asked.
    await removeVia('Anna K.', 'Remove');
    expect(asked.length).toBe(1);
    expect(server.calls.filter((call) => call.method === 'DELETE').length).toBe(2);
  });

  it('asks Piotr, a Member of the organisation, before he removes himself', async () => {
    const { asked, removeVia } = await render(
      secret({
        'GET /users': ok(PEOPLE),
        [del(PIOTR_ROW)]: { status: 204 },
        'GET /projects/SEC/members': ok([
          member(ANNA_ROW, 'Admin', false),
          member(PIOTR_ROW, 'Admin', false),
        ]),
      }),
      { me: PIOTR },
    );
    await removeVia('Piotr');
    expect(asked).toEqual([
      {
        heading: 'Remove yourself from Secret?',
        body: 'You will no longer see Secret.',
        action: 'Remove me',
        tone: 'danger',
      },
    ]);
  });

  it('goes to the project list with "You are no longer a member of Secret." after removing yourself from a private project', async () => {
    const { removeVia, navigate, toast, settle } = await render(
      secret({
        [del(PIOTR_ROW)]: { status: 204 },
        'GET /projects/SEC/members': ok([
          member(ANNA_ROW, 'Admin', false),
          member(PIOTR_ROW, 'Admin', false),
        ]),
      }),
      { me: PIOTR },
    );
    await removeVia('Piotr');
    await settle();
    expect(navigate).toHaveBeenCalledWith('/');
    expect(toast()).toContain('You are no longer a member of Secret.');
  });

  it('confirms lowering yourself with "Make yourself a Member of Secret?"', async () => {
    const { asked, pick } = await render(
      secret({
        'GET /projects/SEC/members': ok([
          member(ANNA_ROW, 'Admin', false),
          member(PIOTR_ROW, 'Admin', false),
        ]),
        [put(PIOTR_ROW)]: ok(member(PIOTR_ROW, 'Member', false)),
      }),
      { me: PIOTR },
    );
    await pick('Role of Piotr in Secret', 'Member');
    expect(asked).toEqual([
      {
        heading: 'Make yourself a Member of Secret?',
        body: 'You will no longer be able to manage its members.',
        action: 'Make me a Member',
        tone: 'danger',
      },
    ]);
  });

  it('hides the controls after the caller lowers their own role', async () => {
    const { el, pick, server } = await render(
      secret({
        'GET /projects/SEC': [ok(SECRET), ok({ ...SECRET, role: 'Member' })],
        'GET /projects/SEC/members': ok([
          member(ANNA_ROW, 'Admin', false),
          member(PIOTR_ROW, 'Admin', false),
        ]),
        [put(PIOTR_ROW)]: ok(member(PIOTR_ROW, 'Member', false)),
      }),
      { me: PIOTR },
    );
    await pick('Role of Piotr in Secret', 'Member');
    expect(server.calls.filter((call) => call.path === '/projects/SEC').length).toBe(2);
    expect(el.querySelector('button[aria-haspopup="listbox"]')).toBeNull();
    expect(el.textContent).not.toContain('Add person');
  });

  it('changes another member’s role without asking, and says so', async () => {
    const { asked, pick, toast } = await render(
      secret({ [put(PIOTR_ROW)]: ok(member(PIOTR_ROW, 'Member')) }),
    );
    await pick('Role of Piotr in Secret', 'Member');
    expect([asked, toast()]).toEqual([
      [],
      expect.stringContaining('Piotr is now a Member of Secret.'),
    ]);
  });

  it('shows the note on Viewer rows of an organisation project, and asks nothing to remove there', async () => {
    const { el, asked, removeVia } = await render(
      {
        'GET /projects/FLT': ok(FLEET_PROJECT),
        'GET /projects/FLT/members': ok([member(ANNA_ROW, 'Admin'), member(PIOTR_ROW, 'Viewer')]),
        'GET /users': ok(PEOPLE),
        [`DELETE /projects/FLT/members/${PIOTR_ROW.id}`]: { status: 204 },
      },
      { key: 'FLT' },
    );
    expect(el.textContent).toContain(
      'Members of the organisation can already work in this project.',
    );
    await removeVia('Piotr', 'Remove');
    expect(asked).toEqual([]);
  });

  it('shows "Project not found" for a hidden or missing key, and for a key that cannot exist without asking the server', async () => {
    const hidden = await render({
      'GET /projects/SEC': refused(404, 'project_not_found'),
      'GET /projects/SEC/members': refused(404, 'project_not_found'),
    });
    expect(hidden.el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const odd = await render({}, { key: '..' });
    expect([odd.el.querySelector('h1')?.textContent?.trim(), odd.server.calls]).toEqual([
      'Project not found',
      [],
    ]);
  });

  it('reloads after a 403', async () => {
    const { pick, server, toast } = await render(
      secret({ [put(PIOTR_ROW)]: refused(403, 'forbidden') }),
    );
    await pick('Role of Piotr in Secret', 'Member');
    expect(server.calls.filter((call) => call.path === '/projects/SEC/members').length).toBe(2);
    expect(toast()).toContain('You can no longer do this. Your role may have changed.');
  });

  it('says a person who cannot be added may have been disabled, and reads the picker again', async () => {
    const { pick, button, settle, server, toast } = await render(
      secret({
        [put(JAN_ROW)]: {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'Refused.',
            fields: { userId: 'unknown' },
          },
        },
      }),
    );
    await pick('Person to add', 'Jan S.');
    button('Add')?.click();
    await settle();
    expect(toast()).toContain('Jan S. cannot be added. They may have been disabled.');
    expect(server.calls.filter((call) => call.path === '/users').length).toBe(2);
  });

  it('asks nothing when an organisation Owner lowers her own Admin row: she still administers every project', async () => {
    const { asked, pick, server } = await render(
      secret({ [put(ANNA_ROW)]: ok(member(ANNA_ROW, 'Member')) }),
    );
    await pick('Role of Anna K. in Secret', 'Member');
    expect(asked).toEqual([]);
    expect(server.calls.some((call) => call.method === 'PUT')).toBe(true);
  });

  it('puts focus on "Person to add" after an add, ready for the next person', async () => {
    const { pick, button, settle, selectNamed } = await render(
      secret({ [put(JAN_ROW)]: ok(member(JAN_ROW, 'Viewer')) }),
    );
    await pick('Person to add', 'Jan S.');
    button('Add')?.focus();
    button('Add')?.click();
    await settle();
    expect(document.activeElement).toBe(selectNamed('Person to add'));
  });

  const fleet = (rows = [ANNA_ROW, PIOTR_ROW, TOM_ROW]) => ({
    'GET /projects/FLT': ok(FLEET_PROJECT),
    'GET /projects/FLT/members': ok(rows.map((row) => member(row, 'Member'))),
    'GET /users': ok(PEOPLE),
    ...Object.fromEntries(
      rows.map((row) => [`DELETE /projects/FLT/members/${row.id}`, { status: 204 }]),
    ),
  });

  it('puts focus on the next row’s More after a removal, the previous one after the last row, and the heading when nobody is left', async () => {
    const { button, removeVia, el } = await render(fleet([JAN_ROW, PIOTR_ROW, TOM_ROW]), {
      key: 'FLT',
    });
    button('More for Piotr')?.focus();
    await removeVia('Piotr', 'Remove');
    expect(document.activeElement).toBe(button('More for Tom R.'));
    await removeVia('Tom R.', 'Remove');
    expect(document.activeElement).toBe(button('More for Jan S.'));
    await removeVia('Jan S.', 'Remove');
    expect([document.activeElement, el.textContent]).toEqual([
      el.querySelector('h1'),
      expect.stringContaining('Nobody has a role in Fleet yet.'),
    ]);
  });

  it('puts focus on the next row’s More after a removal the dialog confirmed', async () => {
    const { button, removeVia } = await render(secret({ [del(PIOTR_ROW)]: { status: 204 } }));
    button('More for Piotr')?.focus();
    await removeVia('Piotr');
    expect(document.activeElement).toBe(button('More for Tom R.'));
  });

  it('puts focus on the heading after the caller lowered their own role and lost the controls', async () => {
    const { el, pick, selectNamed, settle } = await render(
      secret({
        'GET /projects/SEC': [ok(SECRET), ok({ ...SECRET, role: 'Member' })],
        'GET /projects/SEC/members': ok([
          member(ANNA_ROW, 'Admin', false),
          member(PIOTR_ROW, 'Admin', false),
        ]),
        [put(PIOTR_ROW)]: ok(member(PIOTR_ROW, 'Member', false)),
      }),
      { me: PIOTR },
    );
    selectNamed('Role of Piotr in Secret')?.focus();
    await pick('Role of Piotr in Secret', 'Member');
    await settle();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('says "Everyone is already a member." when nobody is left to add', async () => {
    const { selectNamed, settle } = await render(
      secret({ 'GET /projects/SEC/members': ok(PEOPLE.map((row) => member(row, 'Viewer'))) }),
    );
    selectNamed('Person to add')?.click();
    await settle();
    expect(document.querySelector('.cdk-overlay-container .none')?.textContent?.trim()).toBe(
      'Everyone is already a member.',
    );
  });

  it('says the people to add could not be loaded when GET /users fails', async () => {
    const { selectNamed, settle } = await render(secret({ 'GET /users': 'offline' }));
    selectNamed('Person to add')?.click();
    await settle();
    expect(document.querySelector('.cdk-overlay-container .none')?.textContent?.trim()).toBe(
      'The people to add could not be loaded.',
    );
  });

  it('says so in words when the project has no members left', async () => {
    const { el } = await render(secret({ 'GET /projects/SEC/members': ok([]) }));
    expect(el.querySelector('ul.wl-list')).toBeNull();
    expect(el.textContent).toContain('Nobody has a role in Secret yet.');
  });

  it('forgets the chosen person when the address moves to another project', async () => {
    const { pick, selectNamed, settle } = await render({
      ...secret(),
      'GET /projects/FLT': ok(FLEET_PROJECT),
      'GET /projects/FLT/members': ok([member(ANNA_ROW, 'Admin')]),
    });
    await pick('Person to add', 'Jan S.');
    setRoute('params', { key: 'FLT' });
    await settle();
    expect(selectNamed('Person to add')?.textContent?.trim()).toBe('Choose a person');
  });
  // Ideas plan task 4.5 (ideas design, "Permissions and visibility"): anyone on the board adds people to it; the role choice is its Admins'.
  describe('of the Ideas board', () => {
    const IDEAS = {
      ...SECRET,
      key: 'IDEA',
      name: 'Ideas',
      visibility: 'organisation_read',
      kind: 'ideas',
    } as const;
    const ideas = (role: 'Admin' | 'Member' | 'Viewer', routes: Record<string, Reply> = {}) => ({
      'GET /projects/IDEA': ok({ ...IDEAS, role }),
      'GET /projects/IDEA/members': ok(MEMBERS),
      'GET /users': ok(PEOPLE),
      ...routes,
    });

    it('offers "Add people" to a Member of the board, with no role choice, adding as a Member', async () => {
      const { el, server, pick, button, settle, toast, selectNamed } = await render(
        ideas('Member', {
          [`PUT /projects/IDEA/members/${JAN_ROW.id}`]: ok(member(JAN_ROW, 'Member')),
        }),
        { me: PIOTR, key: 'IDEA' },
      );
      expect(el.textContent).toContain('Add people');
      expect(el.textContent).not.toContain('Add person');
      expect(selectNamed('Role to give')).toBeUndefined();
      // The rows stay badges: changing a role is an Admin's.
      expect(selectNamed('Role of Tom R. in Ideas')).toBeUndefined();
      await pick('Person to add', 'Jan S.');
      button('Add')?.click();
      await settle();
      expect(server.calls.at(-1)).toEqual({
        method: 'PUT',
        path: `/projects/IDEA/members/${JAN_ROW.id}`,
        body: { role: 'Member' },
      });
      expect(toast()).toContain('Jan S. is now a Member of Ideas.');
    });

    it('gives its Admins the role choice, a Member to start with', async () => {
      const { el, selectNamed } = await render(ideas('Admin'), { key: 'IDEA' });
      expect(el.textContent).toContain('Add people');
      expect(selectNamed('Role to give')?.textContent?.trim()).toBe('Member');
    });

    it('offers nothing to add to a reader not on the board', async () => {
      const { el, server } = await render(ideas('Viewer'), { me: PIOTR, key: 'IDEA' });
      expect(el.textContent).not.toContain('Add people');
      expect(server.calls.some((call) => call.path === '/users')).toBe(false);
    });
  });
});
