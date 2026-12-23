import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Navigation } from '@angular/router';
import type { IssueListItem, SprintList } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { CommandRegistry } from '../commands/command-registry';
import { IssueHints } from '../commands/issue-hints';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { fakeLive } from '../live/testing';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import type { NewIssueCreated } from './new-issue';
import { reordering } from '../ui/atoms/reorder-motion';
import { declared, fakeClock } from '../ui/atoms/testing';
import type { Moved } from './backlog-list';
import { BacklogPage } from './backlog-page';
import { BacklogStore } from './backlog.store';
import { NO_FILTERS } from './filters';
import { NO_EPIC, type ListId } from './placement';
import type { DragDrop, DropAt } from './pointer-drag';
import {
  backlogItem,
  createInDialog,
  dialogClosed,
  EPICS,
  FLEET,
  HANDOVER,
  OFFLINE,
  fleetIssue,
  issueLink,
  NEW_ISSUE_VERB,
  newIssueDialog,
  offeredNewIssue,
  SPRINTS,
} from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const page = (items: IssueListItem[], nextCursor: string | null = null) =>
  ok({ items, nextCursor });
const BACKLOG = 'GET /projects/FLT/issues?sprint=backlog';
const READY: Record<string, Reply | readonly Reply[]> = {
  'GET /projects/FLT': ok(FLEET),
  'GET /projects/FLT/sprints': ok(SPRINTS),
  [BACKLOG]: page([
    backlogItem('FLT-529', { title: 'Sync stalls when the device clock changes' }),
    backlogItem('FLT-530', { title: 'Crew switcher in the header' }),
  ]),
  'GET /projects/FLT/issues?sprint=14&limit=100': page([
    backlogItem('FLT-501', { title: 'Offline queue for proof-of-delivery photos' }),
    backlogItem('FLT-503', { title: 'Store photos in the app’s private folder', done: true }),
  ]),
  'GET /projects/FLT/issues?sprint=15&limit=100': page([]),
};

const PLACED = ok({ issues: [], move: null });
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
const TYPED = { prototype: { types: null } };

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  {
    held = {},
    settle = true,
    url = '/',
  }: { held?: Record<string, Promise<void>>; settle?: boolean; url?: string } = {},
) {
  const server = fakeServer({ ...READY, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(BacklogPage);
  setRoute('params', { key: 'FLT' });
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const list = (heading: string) => {
    const id = [...el.querySelectorAll('h2, h3')].find((h) => text(h) === heading)?.id;
    return id ? el.querySelector(`ul[aria-labelledby="${id}"]`) : null;
  };
  const keys = (heading: string) =>
    [...(list(heading)?.querySelectorAll('li a') ?? [])].map((link) =>
      text(link.querySelector('app-issue-key')),
    );
  /** The header's New issue button: null where the person may not plan. */
  const field = () => el.querySelector<HTMLButtonElement>('app-new-issue-button button');
  const title = () =>
    document.querySelector<HTMLTextAreaElement>('app-new-issue-dialog textarea.title');
  /** Creates through the dialog and waits for the answer and, when it created, the dialog's fall. */
  const add = async (text: string) => {
    createInDialog(await newIssueDialog(fixture), text);
    await fixture.whenStable();
    if (!document.querySelector('app-new-issue-dialog .closing')) return;
    await dialogClosed();
    await fixture.whenStable();
  };
  const row = (key: string) => el.querySelector<HTMLElement>(`li[data-key="${key}"]`);
  const press = async (key: string, arrow: 'ArrowUp' | 'ArrowDown', on: 'a' | 'button' = 'a') => {
    const target = row(key)?.querySelector<HTMLElement>(
      on === 'a' ? 'a' : 'app-backlog-handle button',
    );
    target?.focus();
    target?.dispatchEvent(
      new KeyboardEvent('keydown', { key: arrow, altKey: true, bubbles: true }),
    );
    await fixture.whenStable();
  };
  const posts = () => server.calls.filter((call) => call.method === 'POST');
  /** A drop as the page's drag tells it (`PointerDrag`'s hooks): jsdom lays nothing out, so the drag's own pointer work is pointer-drag's (board-drag.spec); `index` among the target's open rows without the row, `previousIndex` its index where it was. */
  const drop = async (
    key: string,
    to: ListId,
    index: number,
    previousIndex = 0,
    outside = false,
    at: Partial<DropAt> = {},
  ) => {
    const view = fixture.componentInstance as unknown as {
      dropped(drop: DragDrop<IssueListItem, ListId>): void;
    };
    const from = row(key)?.closest('[data-zone]')?.getAttribute('data-zone');
    view.dropped({
      card: backlogItem(key),
      to,
      index,
      within: from === String(to),
      previousIndex,
      outside,
      ...at,
    });
    await fixture.whenStable();
  };
  /** Goes to another address of the same page (a filter change, Back), and waits for what it reads. */
  const go = async (to: string) => {
    await router.navigateByUrl(to);
    await fixture.whenStable();
  };
  return {
    fixture,
    el,
    server,
    router,
    go,
    text,
    list,
    keys,
    field,
    title,
    add,
    row,
    press,
    posts,
    drop,
  };
}

describe('BacklogPage', () => {
  // These cases are One list's (epics plan Task 3.5: the view set to One list in the setup).
  beforeEach(() => localStorage.setItem('wilco:backlog:view', 'one'));
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows the backlog and the sprints of the project in two panes, under the one heading', async () => {
    const { el, text, keys, server } = await render();
    expect([...el.querySelectorAll('h1')].map(text)).toEqual(['Backlog']);
    // The folded active sprint's rows are on the board: they are not read here.
    expect(server.calls.map((call) => call.path)).not.toContain(
      '/projects/FLT/issues?sprint=14&limit=100',
    );
    expect([...el.querySelectorAll('h2')].map(text)).toEqual(['Backlog', 'Sprints']);
    expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Sprint 14', 'Sprint 15']);
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    // The active sprint is folded: its rows are on the board (plan P2B decision 33).
    expect(keys('Sprint 14')).toEqual([]);
    expect(text(el.querySelector('app-sprint-card a'))).toBe('Open board');
    // Fleet has an epic-level type: One list's lead says that epics set the groups' order (epics plan Task 3.2, the two leads).
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'Your order: the first issue is worked on next; epics set the order of the groups.',
    );
    // The rows are wave C's, without a status (plan decision 28).
    expect(el.querySelector('app-issue-row .status')).toBeNull();
  });

  it('reads the lists and the sprints again, quietly, when a nudge names the project, and a new issue appears (live updates design)', async () => {
    const first = [
      backlogItem('FLT-529', { title: 'Sync stalls when the device clock changes' }),
      backlogItem('FLT-530', { title: 'Crew switcher in the header' }),
    ];
    const { keys, server, fixture, el } = await render({
      [BACKLOG]: [
        page(first),
        page([backlogItem('FLT-531', { title: 'Depot gate times' }), ...first]),
      ],
    });
    const reads = () => server.calls.filter((call) => call.path === '/projects/FLT/sprints').length;
    const before = reads();
    await fakeLive().tell({ project: 'DPF', keys: ['DPF-1'] });
    expect(reads()).toBe(before);
    await fakeLive().tell({ project: 'FLT', keys: ['FLT-531'] });
    await fixture.whenStable();
    expect(reads()).toBe(before + 1);
    expect(keys('Backlog')).toEqual(['FLT-531', 'FLT-529', 'FLT-530']);
    expect(el.querySelector('[role="status"].wl-updating, .updating')).toBeNull();
  });

  it('reads the lists once the first load has answered, when a nudge came while it was on its way (review 2026-12-12)', async () => {
    const first = gate();
    const { keys, fixture } = await render(
      {
        [BACKLOG]: [
          page([backlogItem('FLT-529')]),
          page([backlogItem('FLT-531'), backlogItem('FLT-529')]),
        ],
      },
      { held: { 'GET /projects/FLT/sprints': first.promise }, settle: false },
    );
    const told = fakeLive().tell({ project: 'FLT', keys: ['FLT-531'] });
    first.open();
    await told;
    await fixture.whenStable();
    expect(keys('Backlog')).toEqual(['FLT-531', 'FLT-529']);
  });

  it('names each pane and each list by its heading, and skips to the sprints from the first link', async () => {
    const { el, text, list } = await render();
    for (const heading of ['Backlog', 'Sprint 14', 'Sprint 15']) {
      const named = list(heading) ?? el.querySelector(`section[aria-labelledby]`);
      expect(named).not.toBeNull();
    }
    const panes = [...el.querySelectorAll('section.pane')];
    expect(
      panes.map((pane) =>
        text(document.getElementById(pane.getAttribute('aria-labelledby') ?? '')),
      ),
    ).toEqual(['Backlog', 'Sprints']);
    const skip = el.querySelector('section.pane a.skip') as HTMLAnchorElement;
    expect(text(skip)).toBe('Skip to sprints');
    // Its address is this page's, so a middle click or Copy link keeps to the backlog (the base is /).
    expect(skip.getAttribute('href')).toBe('/projects/FLT/backlog#wl-sprints-pane');
    // Out of sight through the one visually hidden rule until it has focus (design system 3.3).
    expect([...skip.classList]).toEqual(
      expect.arrayContaining(['tw:sr-only', 'tw:focus:not-sr-only']),
    );
    skip.click();
    expect(document.activeElement?.textContent?.trim()).toBe('Sprints');
  });

  it('shows the loading shape, then the page, without a skeleton flash for a fast answer', async () => {
    const late = gate();
    const { el, fixture } = await render({}, { held: { [BACKLOG]: late.promise }, settle: false });
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Loading the backlog…');
    expect(el.querySelectorAll('.wl-skeleton').length).toBeGreaterThan(0);
    // The skeleton waits --delay-busy before it shows (motion.css), so a quick answer flashes nothing.
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Backlog');
    late.open();
    await fixture.whenStable();
    expect(el.querySelector('.wl-skeleton')).toBeNull();
    expect(el.querySelectorAll('ul[aria-labelledby] li').length).toBe(2);
  });

  it('says the backlog could not be loaded and loads again on Try again', async () => {
    const { el, fixture, keys } = await render({
      'GET /projects/FLT/sprints': [{ status: 500, body: '' }, ok(SPRINTS)],
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'The backlog could not be loaded.',
    );
    const again = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Try again',
    );
    again?.click();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
  });

  it('says when the project is not there, with the way back to all projects', async () => {
    const { el, text } = await render({
      'GET /projects/FLT': {
        status: 404,
        body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
      },
    });
    expect(text(el.querySelector('h1'))).toBe('Project not found');
    expect(el.querySelector('a[href="/"]')?.textContent?.trim()).toBe('All projects');
    expect(el.querySelector('input')).toBeNull();
  });

  it('says Nothing waiting with the sentence whole, and tells a Viewer who can add one', async () => {
    const { el, text } = await render({ [BACKLOG]: page([]) });
    expect(text(el.querySelector('.empty'))).toBe('Nothing waiting. Create one with New issue.');
    expect(el.querySelector('ul[aria-labelledby="wl-backlog-pane"]')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const viewer = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
      [BACKLOG]: page([]),
    });
    expect(viewer.text(viewer.el.querySelector('.empty'))).toBe(
      'Nothing waiting. Ask a project Admin or Member to add the first issue.',
    );
  });

  it('says No sprint planned when the project has no open sprint, and tells a Viewer and an archived project who plans', async () => {
    const none = {
      'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] } satisfies SprintList),
    };
    const { el, text } = await render(none);
    // The planner's sentence comes with its Plan a sprint button (plan Task 14), never without it.
    expect(text(el.querySelector('.no-sprint'))).toBe(
      'No sprint planned Plan a sprint to choose what the team works on next. Plan a sprint',
    );
    expect(el.querySelectorAll('h3').length).toBe(1);
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const reader = await render({ ...none, 'GET /projects/FLT': ok(project) });
      expect(reader.text(reader.el.querySelector('.no-sprint'))).toBe(
        'No sprint planned Ask a project Admin or Member to plan one.',
      );
    }
  });

  it('shows no New issue to a Viewer, nor in an archived project, which says it is read-only', async () => {
    const viewer = await render({ 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }) });
    expect(viewer.field()).toBeNull();
    expect(viewer.el.querySelectorAll('ul li').length).toBe(2);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const archived = await render({
      'GET /projects/FLT': ok({ ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' }),
    });
    expect(archived.field()).toBeNull();
    expect(archived.text(archived.el.querySelector('app-banner'))).toContain(
      'Fleet is archived. It is read-only.',
    );
  });

  it('offers the command menu New issue with C while its button shows, opening the dialog with the typed title; none for a Viewer or in an archived project', async () => {
    const member = await render();
    expect(offeredNewIssue()).toMatchObject(NEW_ISSUE_VERB);
    offeredNewIssue()?.open?.({ title: 'Gate log', returnTo: null });
    await vi.waitFor(() => expect(member.title()?.value).toBe('Gate log'));
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      await render({ 'GET /projects/FLT': ok(project) });
      expect(offeredNewIssue()).toBeUndefined();
    }
  });

  it('creates an issue through the dialog, names it in a toast with a link, and keeps an in-flight create from repeating', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000999',
      key: 'FLT-7',
      title: 'Dark map style',
    });
    const late = gate();
    const { el, fixture, server, keys, title } = await render(
      { 'POST /projects/FLT/issues': { status: 201, body: created } },
      { held: { 'POST /projects/FLT/issues': late.promise } },
    );
    expect(el.querySelector('app-page-header app-new-issue-button[actions]')).not.toBeNull();
    const dialog = await newIssueDialog(fixture);
    createInDialog(dialog, 'Dark map style');
    createInDialog(dialog, 'Dark map style');
    late.open();
    await fixture.whenStable();
    await vi.waitFor(() => expect(title()).toBeNull());
    expect(server.calls.filter((call) => call.method === 'POST').length).toBe(1);
    expect(TestBed.inject(ToastService).current()).toEqual({
      text: 'Created FLT-7.',
      tone: 'done',
      link: ['/issues', 'FLT-7'],
    });
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530', 'FLT-7']);
  });

  it('reads the lists again quietly when the dialog placed the new issue in a sprint, and says why when it could not', async () => {
    const { fixture, server, el } = await render();
    const page = fixture.componentInstance as unknown as {
      created(outcome: { key: string; sprint: number | null; sprintFailed: string | null }): void;
    };
    const reads = () => server.calls.filter((call) => call.path === '/projects/FLT/sprints').length;
    const before = reads();
    page.created({ key: 'FLT-7', sprint: 15, sprintFailed: null });
    await fixture.whenStable();
    expect([reads(), el.querySelector('app-page-state')]).toEqual([before + 1, null]);
    page.created({ key: 'FLT-8', sprint: null, sprintFailed: 'Created FLT-8 in the backlog: x.' });
    await fixture.whenStable();
    expect([reads(), TestBed.inject(ToastService).current()?.tone]).toEqual([
      before + 1,
      'failure',
    ]);
  });

  it('says in the created toast how many of the dialog’s files were not added', async () => {
    const { fixture } = await render();
    await (
      fixture.componentInstance as unknown as {
        created(outcome: NewIssueCreated): Promise<void> | void;
      }
    ).created({ key: 'FLT-7', sprint: null, sprintFailed: null, another: false, notAdded: 2 });
    expect(TestBed.inject(ToastService).current()?.text).toBe(
      'Created FLT-7. 2 files were not added.',
    );
  });

  it('keeps the title and says so on the error line when the create did not get through', async () => {
    const { title, add } = await render({ 'POST /projects/FLT/issues': 'offline' });
    await add('Dark map style');
    expect(document.querySelector('app-new-issue-dialog [role="alert"]')?.textContent?.trim()).toBe(
      'The issue was not created. Try again.',
    );
    expect(title()?.value).toBe('Dark map style');
  });

  it('closes the dialog for an archived project, says so, and puts focus on the heading when New issue goes', async () => {
    const { el, field, add } = await render({
      'POST /projects/FLT/issues': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'x' },
      },
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, archivedAt: '2026-11-21T10:00:00.000Z' })],
    });
    field()?.focus();
    await add('Dark map style');
    // The page reads its project again before New issue goes.
    await vi.waitFor(() =>
      expect([TestBed.inject(ToastService).message(), field()]).toEqual([
        'This project is archived.',
        null,
      ]),
    );
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
  });

  it("shows a refused move's sentence as a toast and the page as the server has it", async () => {
    const { fixture, keys } = await render({
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprint_ended', message: 'x' },
      },
      [BACKLOG]: [
        page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        page([backlogItem('FLT-530')]),
      ],
    });
    const outcome = await fixture.componentInstance.move(['FLT-529'], 15, { at: 'top' });
    await fixture.whenStable();
    expect(outcome).toEqual({ ok: false, reason: 'gone' });
    expect(TestBed.inject(ToastService).message()).toBe(
      'The backlog changed meanwhile. It was loaded again.',
    );
    expect(keys('Backlog')).toEqual(['FLT-530']);
  });

  it("says the server's sentence for a move into a sprint once the project turned sprints off, and draws the page without sprints (sprints switch review M3)", async () => {
    const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
    const { fixture, el } = await render({
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, sprints: false })],
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprints_off', message: said },
      },
    });
    const outcome = await fixture.componentInstance.move(['FLT-529'], 15, { at: 'top' });
    await fixture.whenStable();
    expect(outcome).toEqual({ ok: false, reason: 'gone', said });
    expect(TestBed.inject(ToastService).message()).toBe(said);
    await vi.waitFor(() => expect(el.querySelector('#wl-sprints-pane')).toBeNull());
  });

  it('says nothing for a move that landed', async () => {
    const { fixture } = await render({
      'POST /projects/FLT/order': ok({ issues: [], move: null }),
    });
    expect(
      await fixture.componentInstance.move(['FLT-530'], 'backlog', { before: 'FLT-529' }),
    ).toEqual({ ok: true });
    expect(TestBed.inject(ToastService).message()).toBeNull();
  });

  it('moves a row with Alt+ArrowUp, says where it went and keeps focus on its link', async () => {
    const { keys, press, posts, row } = await render({ 'POST /projects/FLT/order': PLACED });
    await press('FLT-530', 'ArrowUp');
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-530'], sprint: null, before: 'FLT-529' },
    ]);
    expect(keys('Backlog')).toEqual(['FLT-530', 'FLT-529']);
    await vi.waitFor(() => expect(announced()).toBe('Moved FLT-530 above FLT-529.'));
    expect(document.activeElement).toBe(row('FLT-530')?.querySelector('a'));
  });

  it('says the row is already at the top and sends nothing', async () => {
    const { press, posts, keys } = await render();
    await press('FLT-529', 'ArrowUp', 'button');
    await vi.waitFor(() => expect(announced()).toBe('FLT-529 is already at the top.'));
    expect(posts()).toEqual([]);
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
  });

  it('moves a row to a sprint from Move to, says so and puts focus on its handle there', async () => {
    const { fixture, keys, posts, row } = await render({
      'POST /projects/FLT/order': PLACED,
      'GET /projects/FLT/issues?sprint=15&limit=100': page([
        backlogItem('FLT-512'),
        backlogItem('FLT-513', { done: true }),
      ]),
    });
    const handle = row('FLT-530')?.querySelector<HTMLButtonElement>('app-backlog-handle button');
    handle?.focus();
    handle?.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')];
    expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Move up',
      'To the top',
      'Sprint 14 · active',
      'Sprint 15',
    ]);
    items[3]?.click();
    await fixture.whenStable();
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-530'], sprint: 15, at: 'bottom' },
    ]);
    // Placed after the open rows: a done row stays at the sprint's foot (decision 38).
    expect(keys('Sprint 15')).toEqual(['FLT-512', 'FLT-530', 'FLT-513']);
    await vi.waitFor(() => expect(announced()).toBe('Moved FLT-530 to Sprint 15.'));
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Move FLT-530'),
    );
    expect(document.activeElement?.closest('ul')?.getAttribute('aria-labelledby')).toBe(
      'wl-sprint-15',
    );
  });

  it('moves a row into the folded active sprint from Move to, and puts focus on its heading', async () => {
    const { fixture, keys, posts, row } = await render({ 'POST /projects/FLT/order': PLACED });
    const handle = row('FLT-530')?.querySelector<HTMLButtonElement>('app-backlog-handle button');
    handle?.focus();
    handle?.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')]
      .find((item) => item.textContent?.trim() === 'Sprint 14 · active')
      ?.click();
    await fixture.whenStable();
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-530'], sprint: 14, at: 'bottom' },
    ]);
    expect(keys('Backlog')).toEqual(['FLT-529']);
    expect(row('FLT-530')).toBeNull();
    await vi.waitFor(() => expect(announced()).toBe('Moved FLT-530 to Sprint 14.'));
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprint-14'));
  });

  it('puts focus on the sprint heading after Move to into a sprint whose row lands past the loaded rows', async () => {
    const { fixture, posts, row } = await render({
      'POST /projects/FLT/order': PLACED,
      'GET /projects/FLT/issues?sprint=15&limit=100': page([backlogItem('FLT-512')], 'next'),
    });
    const handle = row('FLT-530')?.querySelector<HTMLButtonElement>('app-backlog-handle button');
    handle?.focus();
    handle?.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')]
      .find((item) => item.textContent?.trim() === 'Sprint 15')
      ?.click();
    await fixture.whenStable();
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-530'], sprint: 15, at: 'bottom' },
    ]);
    expect(row('FLT-530')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprint-15'));
  });

  it('does no focus work for a refused move answered after the page has gone', async () => {
    const answer = gate();
    const { fixture } = await render(
      {
        'POST /projects/FLT/order': {
          status: 409,
          body: { statusCode: 409, code: 'sprint_ended', message: 'x' },
        },
      },
      { held: { 'POST /projects/FLT/order': answer.promise } },
    );
    const moved = (fixture.componentInstance as unknown as { moved(m: Moved): Promise<void> })
      .moved;
    const done = moved.call(fixture.componentInstance, {
      keys: ['FLT-530'],
      from: 'backlog',
      to: 'backlog',
      place: { before: 'FLT-529' },
      how: 'step',
    });
    await Promise.resolve();
    fixture.destroy();
    answer.open();
    await expect(done).resolves.toBeUndefined();
  });

  it('puts focus on the list heading after a refused drop took the row away', async () => {
    const { fixture, drop } = await render({
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprint_ended', message: 'x' },
      },
      [BACKLOG]: [
        page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        page([backlogItem('FLT-529')]),
      ],
    });
    await drop('FLT-530', 15, 0, 1);
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-backlog-pane'));
    // With its ring, as the Sprints heading shows it.
    expect(declared(document.activeElement as Element, 'outline')).toBe('var(--focus-ring)');
  });

  it('places a drop by the open rows of the target without the row: within the backlog, into a sprint, past its done rows', async () => {
    const { posts, drop, fixture } = await render({
      'POST /projects/FLT/order': [PLACED, PLACED, PLACED],
      [BACKLOG]: page([backlogItem('FLT-529'), backlogItem('FLT-530'), backlogItem('FLT-531')]),
      'GET /projects/FLT/issues?sprint=15&limit=100': page([
        backlogItem('FLT-512'),
        backlogItem('FLT-513'),
        backlogItem('FLT-504', { done: true }),
      ]),
    });
    // FLT-531 to the top of the backlog: above FLT-529.
    await drop('FLT-531', 'backlog', 0, 2);
    // FLT-529 (now second) to the foot: after the last of the others.
    await drop('FLT-529', 'backlog', 2, 1);
    // FLT-530 into Sprint 15 at an index past its open rows (among the done ones): after the last open row.
    await drop('FLT-530', 15, 3, 0);
    await fixture.whenStable();
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-531'], sprint: null, before: 'FLT-529' },
      { keys: ['FLT-529'], sprint: null, after: 'FLT-530' },
      { keys: ['FLT-530'], sprint: 15, after: 'FLT-513' },
    ]);
  });

  it('places a drop by the rows around its preview at release, though the lists were read again during its flight', async () => {
    const { posts, fixture } = await render({
      'POST /projects/FLT/order': PLACED,
      [BACKLOG]: [
        page([backlogItem('FLT-529'), backlogItem('FLT-530'), backlogItem('FLT-531')]),
        // An earlier move's rollback read lands while the row flies: a row came in on top.
        page([
          backlogItem('FLT-528'),
          backlogItem('FLT-529'),
          backlogItem('FLT-530'),
          backlogItem('FLT-531'),
        ]),
      ],
    });
    // FLT-531 let go between FLT-529 and FLT-530: index 1, its neighbours captured at release.
    const release: DragDrop<IssueListItem, ListId> = {
      card: backlogItem('FLT-531'),
      to: 'backlog',
      index: 1,
      within: true,
      previousIndex: 2,
      outside: false,
      above: 'FLT-529',
      below: 'FLT-530',
    };
    await fixture.debugElement.injector.get(BacklogStore).refresh();
    await fixture.whenStable();
    (fixture.componentInstance as unknown as { dropped(drop: typeof release): void }).dropped(
      release,
    );
    await fixture.whenStable();
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-531'], sprint: null, after: 'FLT-529' },
    ]);
  });

  it('puts focus back on the row where it returns after a drop the server refuses, when focus was on the row', async () => {
    const { fixture, drop, row, keys } = await render({
      'POST /projects/FLT/order': {
        status: 500,
        body: { statusCode: 500, code: 'internal', message: 'x' },
      },
    });
    const dropping = drop('FLT-530', 'backlog', 0, 1);
    // The drag focuses the row's link in its new place before the write is answered.
    fixture.detectChanges();
    row('FLT-530')?.querySelector<HTMLElement>('a')?.focus();
    await dropping;
    await vi.waitFor(() => expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']));
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        row('FLT-530')?.querySelector('app-backlog-handle button'),
      ),
    );
  });

  it('puts focus on the folded sprint’s heading after a drop on it, as Move to does', async () => {
    const { posts, drop } = await render({ 'POST /projects/FLT/order': PLACED });
    (document.activeElement as HTMLElement | null)?.blur();
    await drop('FLT-530', 14, 0, 1);
    expect(posts().map((call) => call.body)).toEqual([
      { keys: ['FLT-530'], sprint: 14, at: 'bottom' },
    ]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprint-14'));
  });

  it("puts focus on the sprints' heading after a refused move when its sprint is gone", async () => {
    const { fixture, press } = await render({
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprint_ended', message: 'x' },
      },
      'GET /projects/FLT/sprints': [
        ok(SPRINTS),
        ok({ ...SPRINTS, sprints: SPRINTS.sprints.slice(0, 1) } satisfies SprintList),
      ],
      'GET /projects/FLT/issues?sprint=15&limit=100': page([
        backlogItem('FLT-501'),
        backlogItem('FLT-502'),
      ]),
    });
    await press('FLT-502', 'ArrowUp');
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprints-pane'));
  });

  it('rolls the rows back, says the backlog changed and puts focus on the moved row, or on its list heading when it is gone', async () => {
    const refused = {
      status: 422,
      body: { statusCode: 422, code: 'validation_failed', message: 'x', fields: {} },
    };
    const { fixture, keys, press, row } = await render({
      'POST /projects/FLT/order': [refused, refused],
      [BACKLOG]: [
        page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        page([backlogItem('FLT-529')]),
      ],
    });
    await press('FLT-530', 'ArrowUp');
    await fixture.whenStable();
    expect(TestBed.inject(ToastService).message()).toBe(
      'The backlog changed meanwhile. It was loaded again.',
    );
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    await vi.waitFor(() => expect(document.activeElement).toBe(row('FLT-530')?.querySelector('a')));
    await press('FLT-530', 'ArrowUp');
    await fixture.whenStable();
    expect(keys('Backlog')).toEqual(['FLT-529']);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-backlog-pane'));
  });

  it('sends nothing for a drop where the row was, and moves a dropped row into a sprint without a slide', async () => {
    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    vi.stubGlobal('ViewTransition', TYPED);
    try {
      const { posts, keys, drop } = await render({ 'POST /projects/FLT/order': PLACED });
      await drop('FLT-529', 'backlog', 0, 0);
      expect(posts()).toEqual([]);
      // Let go outside every list, or put back: nothing sent.
      await drop('FLT-529', 'backlog', 1, 0, true);
      expect(posts()).toEqual([]);
      await drop('FLT-529', 15, 0, 0);
      expect(posts().map((call) => call.body)).toEqual([
        { keys: ['FLT-529'], sprint: 15, at: 'top' },
      ]);
      expect(keys('Sprint 15')).toEqual(['FLT-529']);
      // A drag says where the row went in a toast, as on the board (its Undo went: this answer wrote nothing).
      expect(TestBed.inject(ToastService).current()).toMatchObject({
        text: 'Moved FLT-529 to Sprint 15.',
        tone: 'done',
      });
      // The drag flies the row into its slot; a second motion would be one too many (decision 29).
      expect(start).not.toHaveBeenCalled();
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      vi.unstubAllGlobals();
    }
  });

  it('says under a row lifted in One list what its drop does, as the grouped view does', async () => {
    const { fixture, el } = await render();
    const says = (to: ListId, at: DropAt) =>
      (
        fixture.componentInstance as unknown as {
          dragSays(card: IssueListItem, to: ListId, at: DropAt): string | null;
        }
      ).dragSays(backlogItem('FLT-529'), to, at);
    expect(el.querySelector('app-backlog-group')).toBeNull();
    expect(says(15, { whole: false })).toBe('Into this sprint');
    expect(says('backlog', { whole: false, above: 'FLT-530' })).toBe('After FLT-530');
    expect(says('backlog', { whole: false, below: 'FLT-530' })).toBe('Before FLT-530');
  });

  describe('Undo after a drag', () => {
    const MOVE_ID = '019a0000-0000-7000-8000-00000000b001';
    const UNDO_ROUTE = 'POST /projects/FLT/undo';
    const NAMED = ok({ issues: [], move: MOVE_ID });
    const UNDONE = ok({
      key: 'FLT-530',
      status: FLEET.statuses[0],
      resolution: null,
      sprint: null,
      parent: null,
      lastChange: null,
      version: 2,
    });
    const toast = () => TestBed.inject(ToastService).current();
    const undo = async (fixture: { whenStable(): Promise<unknown> }) => {
      toast()?.action?.run();
      await fixture.whenStable();
    };
    const undos = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
      server.calls
        .filter((call) => `${call.method} ${call.path}` === UNDO_ROUTE)
        .map((c) => c.body);
    const handleOf = (row: HTMLElement | null) =>
      row?.querySelector<HTMLElement>('app-backlog-handle button');

    it('offers Undo after a reorder, puts the row back with only the drag’s own move, and says where', async () => {
      const { fixture, drop, keys, server, row } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
      });
      await drop('FLT-530', 'backlog', 0, 1);
      expect(keys('Backlog')).toEqual(['FLT-530', 'FLT-529']);
      expect(toast()).toMatchObject({
        text: 'Moved FLT-530 above FLT-529.',
        tone: 'done',
        action: { label: 'Undo' },
      });
      await undo(fixture);
      expect(undos(server)).toEqual([{ key: 'FLT-530', move: MOVE_ID }]);
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(toast()).toMatchObject({ text: 'Moved FLT-530 back below FLT-529.', tone: 'done' });
      expect(toast()?.action).toBeUndefined();
      await vi.waitFor(() => expect(document.activeElement).toBe(handleOf(row('FLT-530'))));
      // Once only.
      await undo(fixture);
      expect(undos(server)).toHaveLength(1);
    });

    it('puts a row dragged into a sprint back in the backlog, and one dragged out of a sprint back in it', async () => {
      const into = await render({ 'POST /projects/FLT/order': NAMED, [UNDO_ROUTE]: UNDONE });
      await into.drop('FLT-529', 15, 0, 0);
      expect(into.keys('Sprint 15')).toEqual(['FLT-529']);
      await undo(into.fixture);
      expect(into.keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(into.keys('Sprint 15')).toEqual([]);
      expect(toast()?.text).toBe('Moved FLT-529 back to the backlog.');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const out = await render({
        'GET /projects/FLT/issues?sprint=15&limit=100': page([
          backlogItem('FLT-540'),
          backlogItem('FLT-541'),
        ]),
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
      });
      await out.drop('FLT-541', 'backlog', 0, 1);
      expect(out.keys('Backlog')).toEqual(['FLT-541', 'FLT-529', 'FLT-530']);
      await undo(out.fixture);
      expect(out.keys('Sprint 15')).toEqual(['FLT-540', 'FLT-541']);
      expect(out.keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(toast()?.text).toBe('Moved FLT-541 back to Sprint 15.');
    });

    it('takes Undo back on a keyboard move, which the announcer says', async () => {
      const { fixture, drop, press, server } = await render({
        'POST /projects/FLT/order': [NAMED, PLACED],
      });
      await drop('FLT-530', 'backlog', 0, 1);
      const offered = toast()?.action;
      await press('FLT-530', 'ArrowDown');
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-530 below FLT-529.'));
      expect(toast()?.action).toBeUndefined();
      offered?.run();
      await fixture.whenStable();
      expect(undos(server)).toHaveLength(0);
    });

    it('takes Undo back when the drag’s answer says it wrote nothing', async () => {
      const { drop, fixture } = await render({ 'POST /projects/FLT/order': PLACED });
      await drop('FLT-530', 'backlog', 0, 1);
      await fixture.whenStable();
      expect(toast()).toMatchObject({ text: 'Moved FLT-530 above FLT-529.' });
      expect(toast()?.action).toBeUndefined();
    });

    it('says an Undo the server refuses and reads the backlog again, with focus on the row', async () => {
      const { fixture, drop, keys, row } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: {
          status: 409,
          body: { statusCode: 409, code: 'place_changed', message: 'x' },
        },
        [BACKLOG]: [
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
          page([backlogItem('FLT-530'), backlogItem('FLT-529')]),
        ],
      });
      await drop('FLT-530', 'backlog', 0, 1);
      await undo(fixture);
      expect(toast()).toMatchObject({
        text: 'FLT-530 was not put back: the order around its old place changed meanwhile. The backlog was loaded again.',
        tone: 'failure',
      });
      expect(keys('Backlog')).toEqual(['FLT-530', 'FLT-529']);
      await vi.waitFor(() => expect(document.activeElement).toBe(handleOf(row('FLT-530'))));
    });

    it('says the epic an Undo could not put the row back in is gone, in the server’s words', async () => {
      const { fixture, drop } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: {
          status: 409,
          body: {
            statusCode: 409,
            code: 'epic_gone',
            message: 'FLT-180 was deleted or is no longer an epic.',
          },
        },
      });
      await drop('FLT-530', 'backlog', 0, 1);
      await undo(fixture);
      expect(toast()).toMatchObject({
        text: 'FLT-530 was not put back: FLT-180 was deleted or is no longer an epic. The backlog was loaded again.',
        tone: 'failure',
      });
    });

    it('puts a row dropped on the folded active sprint back in its place in the backlog', async () => {
      const { fixture, drop, keys, server, row } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
      });
      await drop('FLT-529', 14, 0, 0);
      expect(keys('Backlog')).toEqual(['FLT-530']);
      expect(toast()).toMatchObject({
        text: 'Moved FLT-529 to Sprint 14.',
        action: { label: 'Undo' },
      });
      await undo(fixture);
      expect(undos(server)).toEqual([{ key: 'FLT-529', move: MOVE_ID }]);
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(toast()?.text).toBe('Moved FLT-529 back to the backlog.');
      await vi.waitFor(() => expect(document.activeElement).toBe(handleOf(row('FLT-529'))));
    });

    it('reads the lists again after an Undo out of the folded sprint when no list shows the row any more', async () => {
      const { fixture, drop, keys, server, row } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
        [BACKLOG]: [
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
          page([backlogItem('FLT-529')]),
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        ],
      });
      await drop('FLT-530', 14, 0, 1);
      // Read again meanwhile: the folded sprint shows no row, so no list holds it now.
      await fixture.debugElement.injector.get(BacklogStore).refresh();
      await fixture.whenStable();
      expect(toast()?.action?.label).toBe('Undo');
      await undo(fixture);
      expect(undos(server)).toEqual([{ key: 'FLT-530', move: MOVE_ID }]);
      await vi.waitFor(() => expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']));
      expect(server.calls.filter((call) => `${call.method} ${call.path}` === BACKLOG)).toHaveLength(
        3,
      );
      await vi.waitFor(() => expect(document.activeElement).toBe(handleOf(row('FLT-530'))));
    });

    it('takes Undo back when a read no longer shows the row where the drag put it', async () => {
      const { fixture, drop, server } = await render({
        'POST /projects/FLT/order': NAMED,
        [BACKLOG]: [
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
        ],
      });
      await drop('FLT-530', 15, 0, 1);
      const offered = toast()?.action;
      expect(offered?.label).toBe('Undo');
      // Read again (somebody moved it back meanwhile): the server would refuse the Undo.
      await fixture.debugElement.injector.get(BacklogStore).refresh();
      await fixture.whenStable();
      expect(toast()).toMatchObject({
        text: 'FLT-530 changed meanwhile: it can no longer be put back.',
      });
      expect(toast()?.action).toBeUndefined();
      offered?.run();
      await fixture.whenStable();
      expect(undos(server)).toHaveLength(0);
    });

    it('offers the same Undo again when it was not saved', async () => {
      const { fixture, drop, keys, server } = await render({
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: [
          { status: 500, body: { statusCode: 500, code: 'internal', message: 'x' } },
          UNDONE,
        ],
      });
      await drop('FLT-530', 'backlog', 0, 1);
      await undo(fixture);
      expect(toast()).toMatchObject({
        text: 'FLT-530 was not put back. Your move was not saved. Try again.',
        action: { label: 'Undo' },
      });
      expect(keys('Backlog')).toEqual(['FLT-530', 'FLT-529']);
      await undo(fixture);
      expect(undos(server)).toHaveLength(2);
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    });
  });

  it('slides the rows of the lists a move touches under the reorder motion, and none under reduced motion', async () => {
    const seen: string[][] = [];
    Object.assign(document, {
      startViewTransition: ({ update, types }: { update: () => void; types: string[] }) => {
        seen.push([...types, ...reordering()]);
        update();
        return { finished: Promise.resolve() };
      },
    });
    vi.stubGlobal('ViewTransition', TYPED);
    try {
      const { fixture, press, row } = await render({
        'POST /projects/FLT/order': [PLACED, PLACED],
      });
      await press('FLT-530', 'ArrowUp');
      await fixture.whenStable();
      expect(seen).toEqual([['reorder', 'backlog']]);
      expect(row('FLT-530')?.style.viewTransitionName).toBe('');
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('reduce'),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      await press('FLT-530', 'ArrowDown');
      await fixture.whenStable();
      expect(seen).toHaveLength(1);
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      vi.unstubAllGlobals();
    }
  });

  it('tells a person who may plan how to move an issue, in a visually hidden sentence at the top of the backlog', async () => {
    const { el, text } = await render();
    const hidden = el.querySelector('.lead .keys');
    expect(text(hidden)).toBe(
      'Move an issue with Alt and the arrow keys, or with its Move button.',
    );
  });

  it('shows no handle, no Move to and no keyboard sentence to a Viewer or in an archived project, and Alt+Arrow moves nothing', async () => {
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const { el, press, posts } = await render({ 'GET /projects/FLT': ok(project) });
      expect(el.querySelector('app-backlog-handle')).toBeNull();
      expect(el.querySelector('.lead .keys')).toBeNull();
      await press('FLT-530', 'ArrowUp');
      expect(posts()).toEqual([]);
    }
  });

  describe('the sprint pane', () => {
    afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());
    const none = {
      'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] } satisfies SprintList),
    };
    const button = (root: ParentNode, name: string) =>
      [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (each) => (each.getAttribute('aria-label') ?? each.textContent?.trim()) === name,
      );
    const dialog = () =>
      document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');

    it('plans a sprint from the empty pane and shows its card', async () => {
      const planned: SprintList = {
        ...SPRINTS,
        sprints: [
          { ...(SPRINTS.sprints[1] as SprintList['sprints'][number]), number: 1, name: 'Sprint 1' },
        ],
      };
      const { fixture, el, text, server } = await render({
        ...none,
        'POST /projects/FLT/sprints': { status: 201, body: planned },
        'GET /projects/FLT/issues?sprint=1&limit=100': page([]),
      });
      expect(text(el.querySelector('.no-sprint'))).toBe(
        'No sprint planned Plan a sprint to choose what the team works on next. Plan a sprint',
      );
      button(el, 'Plan a sprint')?.click();
      await fixture.whenStable();
      expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe('Plan a sprint');
      button(dialog() as HTMLElement, 'Plan sprint')?.click();
      await fixture.whenStable();
      expect(
        server.calls.find((call) => call.path === '/projects/FLT/sprints' && call.method === 'POST')
          ?.body,
      ).toEqual({
        startDate: '2026-11-23',
        weeks: 2,
      });
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Sprint 1']);
      expect(el.querySelector('.no-sprint')).toBeNull();
      // Said, so a screen reader hears what a sighted person sees.
      await vi.waitFor(() => expect(announced()).toBe('Sprint 1 is planned.'));
    });

    it("closes the sprint dialog with the server's sentence when the project turned sprints off meanwhile (sprints switch review M3)", async () => {
      const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
      const { fixture, el } = await render({
        ...none,
        'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, sprints: false })],
        'POST /projects/FLT/sprints': {
          status: 409,
          body: { statusCode: 409, code: 'sprints_off', message: said },
        },
      });
      button(el, 'Plan a sprint')?.click();
      await fixture.whenStable();
      button(dialog() as HTMLElement, 'Plan sprint')?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      expect(TestBed.inject(ToastService).message()).toBe(said);
      await vi.waitFor(() => expect(el.querySelector('.no-sprint, #wl-sprints-pane')).toBeNull());
    });

    it('offers Plan next sprint under the cards, and says why it is gone at ten open sprints', async () => {
      const { el } = await render();
      expect(button(el, 'Plan next sprint')).toBeDefined();
      expect(el.querySelector('.ten')).toBeNull();
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const base = SPRINTS.sprints[1] as SprintList['sprints'][number];
      const ten = Array.from({ length: 10 }, (_, i) => ({
        ...base,
        number: 15 + i,
        name: `Sprint ${15 + i}`,
      }));
      const routes: Record<string, Reply> = {
        'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: ten }),
      };
      for (const sprint of ten)
        routes[`GET /projects/FLT/issues?sprint=${sprint.number}&limit=100`] = page([]);
      const full = await render(routes);
      expect(button(full.el, 'Plan next sprint')).toBeUndefined();
      expect(full.text(full.el.querySelector('.ten'))).toBe(
        'Ten sprints are planned. Plan more when one ends.',
      );
    });

    it('ends the running sprint after the confirm, focus on Cancel first, and shows where its issues went', async () => {
      const ended: SprintList = {
        today: '2026-11-21',
        sprints: [
          {
            ...(SPRINTS.sprints[1] as SprintList['sprints'][number]),
            state: 'active',
            startDate: '2026-11-21',
          },
        ],
        lastEnded: { number: 14, name: 'Sprint 14', endDate: '2026-11-21' },
      };
      const { fixture, el, text, keys } = await render({
        'POST /projects/FLT/sprints/14/end': ok(ended),
        'GET /projects/FLT/issues?sprint=15&limit=100': [page([]), page([backlogItem('FLT-501')])],
      });
      button(el, 'More for Sprint 14')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'End sprint now')
        ?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe('End Sprint 14 now?');
      expect(dialog()?.textContent).toContain(
        'Unfinished issues move to Sprint 15, and Sprint 15 begins today.',
      );
      expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
      button(dialog() as HTMLElement, 'End sprint')?.click();
      await fixture.whenStable();
      await vi.waitFor(() =>
        expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Sprint 15']),
      );
      // Sprint 15 runs now: folded, its rows on the board.
      expect(keys('Sprint 15')).toEqual([]);
      expect(text(el.querySelector('app-sprint-card a'))).toBe('Open board');
      expect(text(el.querySelector('.ended'))).toBe('Sprint 14 ended on Sat 21 Nov.');
      // Its card and its More went with it: focus goes to the Sprints heading, and the notice is said.
      await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprints-pane'));
      await vi.waitFor(() => expect(announced()).toBe('Sprint 14 ended on Sat 21 Nov.'));
    });

    it('keeps the confirm open and busy while the end is on its way, and sends one end however often it is asked', async () => {
      const answer = gate();
      const { fixture, el } = await render(
        { 'POST /projects/FLT/sprints/14/end': ok(SPRINTS) },
        { held: { 'POST /projects/FLT/sprints/14/end': answer.promise } },
      );
      const page = fixture.componentInstance as unknown as {
        endSprint(sprint: SprintList['sprints'][number]): Promise<void>;
      };
      button(el, 'More for Sprint 14')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'End sprint now')
        ?.click();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      button(dialog() as HTMLElement, 'End sprint')?.click();
      await vi.waitFor(() =>
        expect(button(dialog() as HTMLElement, 'End sprint')?.getAttribute('aria-busy')).toBe(
          'true',
        ),
      );
      await page.endSprint(SPRINTS.sprints[0] as SprintList['sprints'][number]);
      // Counted as sent, before the held answer lets them reach the fake server.
      const ends = () =>
        vi.mocked(fetch).mock.calls.filter(([input]) => String(input).endsWith('/end'));
      expect(ends()).toHaveLength(1);
      answer.open();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      expect(ends()).toHaveLength(1);
    });

    it('says the unfinished issues go back to the backlog when no sprint follows, and does nothing when the confirm is cancelled', async () => {
      const { fixture, el, server } = await render({
        'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [SPRINTS.sprints[0]] }),
      });
      button(el, 'More for Sprint 14')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'End sprint now')
        ?.click();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      expect(dialog()?.textContent).toContain('Unfinished issues go back to the backlog.');
      button(dialog() as HTMLElement, 'Cancel')?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      expect(server.calls.filter((call) => call.method === 'POST')).toEqual([]);
    });

    it("says the server's sentence when the project turned sprints off meanwhile, with focus on the page's heading once the sprints are gone (sprints switch review M3)", async () => {
      const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
      const { fixture, el } = await render({
        'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, sprints: false })],
        'POST /projects/FLT/sprints/14/end': {
          status: 409,
          body: { statusCode: 409, code: 'sprints_off', message: said },
        },
      });
      button(el, 'More for Sprint 14')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'End sprint now')
        ?.click();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      button(dialog() as HTMLElement, 'End sprint')?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(TestBed.inject(ToastService).message()).toBe(said));
      await vi.waitFor(() => expect(el.querySelector('#wl-sprints-pane')).toBeNull());
      await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    });

    it('says the sprint is no longer running when an early end is refused', async () => {
      const { fixture, el } = await render({
        'POST /projects/FLT/sprints/14/end': {
          status: 409,
          body: { statusCode: 409, code: 'sprint_not_active', message: 'x' },
        },
      });
      button(el, 'More for Sprint 14')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'End sprint now')
        ?.click();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      button(dialog() as HTMLElement, 'End sprint')?.click();
      await fixture.whenStable();
      await vi.waitFor(() =>
        expect(TestBed.inject(ToastService).message()).toBe(
          'This sprint is no longer running. The sprints were loaded again.',
        ),
      );
    });

    describe('in the command menu', () => {
      const offered = (id: 'plan-sprint' | 'end-sprint') =>
        TestBed.inject(CommandRegistry)
          .page()?.()
          .verbs.find((verb) => verb.id === id);
      /** End the sprint's confirm as the page gives it: the step, its way back and its end. */
      const confirm = () => {
        const step = offered('end-sprint')?.step?.();
        const [keep, end] = step?.groups[0]?.options ?? [];
        return { step, keep, end };
      };
      const ENDED: SprintList = {
        today: '2026-11-21',
        sprints: [
          {
            ...(SPRINTS.sprints[1] as SprintList['sprints'][number]),
            state: 'active',
            startDate: '2026-11-21',
          },
        ],
        lastEnded: { number: 14, name: 'Sprint 14', endDate: '2026-11-21' },
      };

      it('offers Plan a sprint or Plan next sprint, with the words of the button the page shows, and none at ten open sprints, for a Viewer or in an archived project', async () => {
        await render();
        expect(offered('plan-sprint')).toMatchObject({
          label: 'Plan next sprint',
          icon: 'sprint',
          synonyms: ['plan a sprint', 'plan next sprint', 'new sprint', 'sprint'],
        });
        expect(offered('plan-sprint')?.step).toBeUndefined();
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        await render(none);
        expect(offered('plan-sprint')?.label).toBe('Plan a sprint');
        const base = SPRINTS.sprints[1] as SprintList['sprints'][number];
        const ten = Array.from({ length: 10 }, (_, i) => ({ ...base, number: 15 + i }));
        const full: Record<string, Reply> = {
          'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: ten }),
        };
        for (const sprint of ten)
          full[`GET /projects/FLT/issues?sprint=${sprint.number}&limit=100`] = page([]);
        for (const routes of [
          full,
          { 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' as const }) },
          { 'GET /projects/FLT': ok({ ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' }) },
        ]) {
          vi.restoreAllMocks();
          TestBed.resetTestingModule();
          await render(routes);
          expect(offered('plan-sprint')).toBeUndefined();
        }
      });

      it('opens the sprint dialog from the menu, where the first Enter plans nothing and the Plan sprint button plans', async () => {
        const { fixture, posts } = await render({
          'POST /projects/FLT/sprints': { status: 201, body: SPRINTS },
        });
        offered('plan-sprint')?.open?.({ title: null, returnTo: null });
        await vi.waitFor(() => expect(dialog()).not.toBeNull());
        const name = dialog()?.querySelector<HTMLInputElement>('input[name="name"]');
        const enter = new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        });
        name?.dispatchEvent(enter);
        // jsdom submits no form on Enter: the browser's implicit submission is played when nothing prevented it.
        if (!enter.defaultPrevented) dialog()?.querySelector('form')?.requestSubmit();
        await fixture.whenStable();
        expect([enter.defaultPrevented, posts(), dialog() !== null]).toEqual([true, [], true]);
        button(dialog() as HTMLElement, 'Plan sprint')?.click();
        await vi.waitFor(() => expect(dialog()).toBeNull());
        expect(posts().map((call) => call.path)).toEqual(['/projects/FLT/sprints']);
      });

      it('offers End the sprint typed only, with its days, as a confirm that keeps it running first and ends it only from its own option', async () => {
        await render();
        expect(offered('end-sprint')).toMatchObject({
          label: 'End Sprint 14 now…',
          icon: 'sprint',
          daysLeft: 4,
          typedOnly: {
            phrases: [
              'End Sprint 14 now',
              'end the sprint',
              'end sprint',
              'finish sprint',
              'complete sprint',
              'close sprint',
            ],
          },
        });
        expect(offered('end-sprint')?.open).toBeUndefined();
        const { step, keep, end } = confirm();
        expect(step).toMatchObject({
          crumb: 'End Sprint 14 now?',
          placeholder: 'Confirm',
          scope: 'Sprint 14 ends on Thu 26 Nov',
          note: 'Unfinished issues move to Sprint 15, and Sprint 15 begins today.',
          preselect: 'keep',
          nothingSelected: 'Choose Keep it running or End Sprint 14 now.',
        });
        expect(step?.groups.flatMap((group) => group.options)).toHaveLength(2);
        expect(keep).toMatchObject({ id: 'keep', label: 'Keep it running', back: true });
        expect(keep?.commit).toBeUndefined();
        expect(end).toMatchObject({
          id: 'end',
          label: 'End Sprint 14 now',
          waits: true,
          busy: 'Ending the sprint…',
        });
        // The page says its own sentence when the sprint ended; the menu adds none.
        expect(end?.said).toBeUndefined();
      });

      it('says Last day on the sprint’s last day, and the backlog in the note when no sprint follows', async () => {
        await render({
          'GET /projects/FLT/sprints': ok({
            ...SPRINTS,
            today: '2026-11-26',
            sprints: [SPRINTS.sprints[0]],
          }),
        });
        expect(offered('end-sprint')).toMatchObject({ meta: 'Last day' });
        expect(offered('end-sprint')?.daysLeft).toBeUndefined();
        expect(confirm().step?.note).toBe('Unfinished issues go back to the backlog.');
      });

      it('offers no End the sprint without a running sprint, to a Viewer or in an archived project', async () => {
        for (const routes of [
          { 'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [SPRINTS.sprints[1]] }) },
          { 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' as const }) },
          { 'GET /projects/FLT': ok({ ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' }) },
        ]) {
          vi.restoreAllMocks();
          TestBed.resetTestingModule();
          await render(routes);
          expect(offered('end-sprint')).toBeUndefined();
        }
      });

      it('ends the sprint from the confirm’s end: true, one end sent, focus on the sprints’ heading and the page’s sentence', async () => {
        const { fixture, el, text } = await render({
          'POST /projects/FLT/sprints/14/end': ok(ENDED),
          'GET /projects/FLT/issues?sprint=15&limit=100': page([]),
        });
        const { end } = confirm();
        const saved = await end?.commit?.();
        await fixture.whenStable();
        expect(saved).toBe(true);
        expect(
          vi.mocked(fetch).mock.calls.filter(([input]) => String(input).endsWith('/end')),
        ).toHaveLength(1);
        expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Sprint 15']);
        await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprints-pane'));
        await vi.waitFor(() => expect(announced()).toBe('Sprint 14 ended on Sat 21 Nov.'));
      });

      it('answers false for each refused end, with the page’s own toast and focus on the sprints’ heading', async () => {
        const refusals: [Reply, string][] = [
          [
            { status: 409, body: { statusCode: 409, code: 'sprint_not_active', message: 'x' } },
            'This sprint is no longer running. The sprints were loaded again.',
          ],
          [
            { status: 409, body: { statusCode: 409, code: 'version_conflict', message: 'x' } },
            'The backlog changed meanwhile. It was loaded again.',
          ],
          [
            { status: 403, body: { statusCode: 403, code: 'forbidden', message: 'x' } },
            'You can no longer plan in this project.',
          ],
          ['offline', 'Your change was not saved. Try again.'],
        ];
        for (const [reply, sentence] of refusals) {
          vi.restoreAllMocks();
          TestBed.resetTestingModule();
          const { fixture } = await render({ 'POST /projects/FLT/sprints/14/end': reply });
          const saved = await confirm().end?.commit?.();
          await fixture.whenStable();
          expect([saved, TestBed.inject(ToastService).message()]).toEqual([false, sentence]);
          await vi.waitFor(() => expect(document.activeElement?.id).toBe('wl-sprints-pane'));
          (document.activeElement as HTMLElement | null)?.blur();
        }
      });
    });

    it('shows for seven days that a sprint ended', async () => {
      const recent = await render({
        'GET /projects/FLT/sprints': ok({
          ...SPRINTS,
          lastEnded: { number: 13, name: 'Sprint 13', endDate: '2026-11-14' },
        }),
      });
      expect(recent.text(recent.el.querySelector('.ended'))).toBe('Sprint 13 ended on Sat 14 Nov.');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const old = await render({
        'GET /projects/FLT/sprints': ok({
          ...SPRINTS,
          lastEnded: { number: 13, name: 'Sprint 13', endDate: '2026-11-13' },
        }),
      });
      expect(old.el.querySelector('.ended')).toBeNull();
    });

    it('reloads the sprints and says so in the dialog when an edit meets a newer version', async () => {
      const { fixture, el, server } = await render({
        'PATCH /projects/FLT/sprints/15': {
          status: 409,
          body: { statusCode: 409, code: 'version_conflict', message: 'x', version: 2 },
        },
      });
      button(el, 'Edit Sprint 15')?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(dialog()).not.toBeNull());
      const goal = [...(dialog()?.querySelectorAll('textarea') ?? [])][0] as HTMLTextAreaElement;
      goal.value = 'A new goal';
      goal.dispatchEvent(new Event('input'));
      button(dialog() as HTMLElement, 'Save')?.click();
      await fixture.whenStable();
      await vi.waitFor(() =>
        expect(dialog()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
          'This sprint changed while you were editing. Your change was not saved.',
        ),
      );
      expect(goal.value).toBe('A new goal');
      expect(server.calls.filter((call) => call.path === '/projects/FLT/sprints').length).toBe(2);
    });

    it('shows no Plan, Edit or More to a Viewer, nor in an archived project', async () => {
      for (const project of [
        { ...FLEET, role: 'Viewer' as const },
        { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
      ]) {
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const { el } = await render({ 'GET /projects/FLT': ok(project) });
        expect(button(el, 'Plan next sprint')).toBeUndefined();
        expect(button(el, 'More for Sprint 14')).toBeUndefined();
        expect(button(el, 'Edit Sprint 15')).toBeUndefined();
        expect(el.querySelector('.drop')).toBeNull();
      }
    });
  });
});

// Epics plan Tasks 3.2 and 3.3: the view switch and its memory, the leads and the heading, the groups with their folds.
describe('BacklogPage, grouped by epic', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const EPICS_PAGE = 'GET /projects/FLT/epics?limit=20';
  const group = (epic: string, limit = 20) =>
    `GET /projects/FLT/issues?sprint=backlog&epic=${epic}&limit=${limit}`;
  const inEpic = (epic: typeof OFFLINE, ...keys: string[]) =>
    keys.map((key) => backlogItem(key, { parent: epic }));
  const GROUPED: Record<string, Reply | readonly Reply[]> = {
    [EPICS_PAGE]: ok(EPICS),
    [group('FLT-180')]: page(inEpic(OFFLINE, 'FLT-1', 'FLT-2')),
    [group('FLT-212')]: page(inEpic(HANDOVER, 'FLT-3')),
    [group('none', 50)]: page([backlogItem('FLT-6')]),
  };
  const folds = (el: HTMLElement) =>
    [...el.querySelectorAll('app-backlog-group h3 button.fold')].map((button) =>
      button.querySelector('.name')?.textContent?.trim(),
    );
  const switchOf = (el: HTMLElement) => [
    ...el.querySelectorAll<HTMLButtonElement>('[aria-label="Backlog view"] button'),
  ];
  const pressed = (el: HTMLElement) =>
    switchOf(el)
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map((button) => button.textContent?.trim());

  it('opens grouped by epic: the switch beside New issue, the lead, the heading, the groups in the epics\' order and "No epic" last', async () => {
    const { el, text, keys } = await render(GROUPED);
    expect(switchOf(el).map((button) => text(button))).toEqual(['Grouped by epic', 'One list']);
    expect(pressed(el)).toEqual(['Grouped by epic']);
    // Beside New issue, in the header's actions.
    expect(
      el.querySelector('app-page-header [aria-label="Backlog view"] + app-new-issue-button'),
    ).not.toBeNull();
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'By epic, in the epics’ order; inside each, your order. The top is not always what is next.',
    );
    expect(text(el.querySelector('#wl-backlog-pane'))).toBe('Not in a sprint, by epic');
    expect(folds(el)).toEqual([
      'Driver app works offline in tunnels and car parks',
      'Depot handover',
      'No epic',
    ]);
    const lists = [...el.querySelectorAll('app-backlog-group ul')].map((ul) =>
      [...ul.querySelectorAll('li[data-key]')].map((li) => li.getAttribute('data-key')),
    );
    expect(lists).toEqual([['FLT-1', 'FLT-2'], ['FLT-3'], ['FLT-6']]);
    // The keyboard's way and Skip to sprints stay, once, above the groups.
    expect(el.querySelectorAll('a.skip')).toHaveLength(1);
    expect(keys('Backlog')).toEqual([]);
  });

  // Minors round 5, review I2: the grouped view opens an epic from its group's head, which no row says, so the epic's skeleton knew nothing of it and its body moved (−36 at 1440, +34 at 390). The epics answer says its title, colour, status and counts; the type is the project's first of epic level.
  it("notes each group head's epic for its skeleton, with its counts", async () => {
    await render(GROUPED);
    expect(TestBed.inject(IssueHints).of('FLT-212')).toMatchObject({
      title: 'Depot handover',
      status: { name: 'In progress' },
      type: { name: 'Epic' },
      epicColor: 'moss',
      children: { todo: 2, inProgress: 1, done: 0 },
      epic: null,
      may: true,
    });
  });

  it('switches to One list and back without the loading state, and remembers the choice in this browser', async () => {
    const { el, text, fixture, keys } = await render(GROUPED);
    switchOf(el)[1]?.click();
    fixture.detectChanges();
    expect(pressed(el)).toEqual(['One list']);
    expect(el.querySelector('app-page-state[kind="loading"]')).toBeNull();
    await fixture.whenStable();
    expect(localStorage.getItem('wilco:backlog:view')).toBe('one');
    expect(text(el.querySelector('#wl-backlog-pane'))).toBe('Backlog');
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'Your order: the first issue is worked on next; epics set the order of the groups.',
    );
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    expect(el.querySelector('app-backlog-group')).toBeNull();
    switchOf(el)[0]?.click();
    await fixture.whenStable();
    expect(localStorage.getItem('wilco:backlog:view')).toBe('grouped');
    expect(folds(el)).toHaveLength(3);
  });

  it("has no switch in a project with no epic-level type: One list with today's lead", async () => {
    const plain = { ...FLEET, types: FLEET.types.filter((each) => each.level === 'standard') };
    const { el, text, keys } = await render({ ...GROUPED, 'GET /projects/FLT': ok(plain) });
    expect(switchOf(el)).toEqual([]);
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'Your order: what is on top is worked on next.',
    );
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
  });

  it('shows no lead and keeps the pane’s heading out of sight until the project’s types are known, so none is replaced by another', async () => {
    const plain = { ...FLEET, types: FLEET.types.filter((each) => each.level === 'standard') };
    const project = gate();
    const { el, text, fixture } = await render(
      { ...GROUPED, 'GET /projects/FLT': ok(plain) },
      { held: { 'GET /projects/FLT': project.promise }, settle: false },
    );
    fixture.detectChanges();
    expect(el.querySelector('app-page-header .wl-lead p')).toBeNull();
    expect(el.querySelector<HTMLElement>('#wl-backlog-pane')?.style.visibility).toBe('hidden');
    project.open();
    await fixture.whenStable();
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'Your order: what is on top is worked on next.',
    );
    expect(el.querySelector<HTMLElement>('#wl-backlog-pane')?.style.visibility).toBe('');
    expect(text(el.querySelector('#wl-backlog-pane'))).toBe('Backlog');
  });

  it('says "No epics yet" in the lead and shows the one "No epic" group when the project has none', async () => {
    const { el, text } = await render({
      ...GROUPED,
      [EPICS_PAGE]: ok({ items: [], nextCursor: null }),
    });
    expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
      'No epics yet. New issue with the type Epic makes one.',
    );
    expect(folds(el)).toEqual(['No epic']);
    expect(switchOf(el)).toHaveLength(2);
  });

  it('shows One list with "The epics did not load." when the epics fail, the switch disabled until Try again loads them', async () => {
    const { el, text, fixture, keys } = await render({
      ...GROUPED,
      [EPICS_PAGE]: ['offline', ok(EPICS)],
    });
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
    expect(text(el.querySelector('.epics-failed p'))).toBe('The epics did not load.');
    expect(switchOf(el).every((button) => button.disabled)).toBe(true);
    el.querySelector<HTMLButtonElement>('.epics-failed button')?.click();
    await fixture.whenStable();
    expect(el.querySelector('.epics-failed')).toBeNull();
    expect(switchOf(el).some((button) => button.disabled)).toBe(false);
    expect(folds(el)).toHaveLength(3);
  });

  it('folds a group: its rows leave, the fold is remembered for the project, and a reload reads nothing for it until it opens', async () => {
    const { el, fixture, server } = await render(GROUPED);
    const fold = () => el.querySelector<HTMLButtonElement>('app-backlog-group button.fold');
    fold()?.click();
    await fixture.whenStable();
    expect(fold()?.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('li[data-key="FLT-1"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem('wilco:backlog:FLT:closed') ?? '[]')).toEqual([
      'FLT-180',
    ]);
    fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const again = await render(GROUPED);
    const paths = again.server.calls.map((call) => `${call.method} ${call.path}`);
    expect(paths).not.toContain(group('FLT-180'));
    expect(again.el.querySelector('li[data-key="FLT-1"]')).toBeNull();
    again.el.querySelector<HTMLButtonElement>('app-backlog-group button.fold')?.click();
    await again.fixture.whenStable();
    expect(again.server.calls.map((call) => `${call.method} ${call.path}`)).toContain(
      group('FLT-180'),
    );
    expect(again.el.querySelector('li[data-key="FLT-1"]')).not.toBeNull();
    expect(localStorage.getItem('wilco:backlog:FLT:closed')).toBe('[]');
    void server;
  });

  it('offers "Show more epics" before "No epic" while the epics have another page', async () => {
    const third = { ...EPICS.items[0]!, key: 'FLT-240', title: 'Stop sheet redesign' };
    const { el, fixture, text } = await render({
      ...GROUPED,
      [EPICS_PAGE]: ok({ ...EPICS, nextCursor: 'c1' }),
      'GET /projects/FLT/epics?limit=20&cursor=c1': ok({ items: [third], nextCursor: null }),
      [group('FLT-240')]: page([]),
    });
    const more = [...el.querySelectorAll('button')].find((b) => text(b) === 'Show more epics');
    expect(more?.closest('.groups')?.lastElementChild?.matches('app-backlog-group')).toBe(true);
    more?.click();
    await fixture.whenStable();
    expect(folds(el)).toEqual([
      'Driver app works offline in tunnels and car parks',
      'Depot handover',
      'Stop sheet redesign',
      'No epic',
    ]);
    expect([...el.querySelectorAll('button')].some((b) => text(b) === 'Show more epics')).toBe(
      false,
    );
  });

  it('keeps focus on a row moved with Alt+Arrow inside its group', async () => {
    const { press, row } = await render({
      ...GROUPED,
      'POST /projects/FLT/order': PLACED,
    });
    await press('FLT-2', 'ArrowUp');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(row('FLT-2')?.querySelector('a.wl-row-link')),
    );
    expect(row('FLT-2')?.nextElementSibling?.getAttribute('data-key')).toBe('FLT-1');
  });

  describe('moves (epics design, "Moves, one rule")', () => {
    const MOVE_ID = '019a0000-0000-7000-8000-00000000b001';
    const NAMED = ok({ issues: [], move: MOVE_ID });
    const UNDO_ROUTE = 'POST /projects/FLT/undo';
    const UNDONE = ok({
      key: 'FLT-1',
      status: FLEET.statuses[0],
      resolution: null,
      sprint: null,
      parent: OFFLINE,
      lastChange: null,
      version: 2,
    });
    const toast = () => TestBed.inject(ToastService).current();
    const rowsOf = (el: HTMLElement) =>
      [...el.querySelectorAll('app-backlog-group ul')].map((ul) =>
        [...ul.querySelectorAll('li[data-key]')].map((li) => li.getAttribute('data-key')),
      );
    const orders = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
      server.calls
        .filter((call) => `${call.method} ${call.path}` === 'POST /projects/FLT/order')
        .map((call) => call.body);
    const reads = (server: { calls: { method: string; path: string }[] }, path: string) =>
      server.calls.filter((call) => `${call.method} ${call.path}` === path).length;
    /** A drop as the page's drag tells it: between rows (`above`/`below` the preview's neighbours) or on a group's head (`whole`). */
    const dropOn = async (
      fixture: { componentInstance: unknown; whenStable(): Promise<unknown> },
      key: string,
      to: ListId,
      at: { above?: string; below?: string; whole?: true; index?: number },
    ) => {
      (
        fixture.componentInstance as { dropped(drop: DragDrop<IssueListItem, ListId>): void }
      ).dropped({
        card: backlogItem(key),
        to,
        index: at.index ?? 0,
        within: false,
        previousIndex: 0,
        outside: false,
        ...at,
      });
      await fixture.whenStable();
    };
    const fold = (el: HTMLElement, i: number) =>
      el.querySelectorAll<HTMLButtonElement>('app-backlog-group button.fold')[i];

    it('joins another group between two rows: parent and place in one request, the toast says where, with Undo', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
      });
      await dropOn(fixture, 'FLT-1', 'epic:FLT-212', { below: 'FLT-3' });
      expect(orders(server)).toEqual([
        { keys: ['FLT-1'], sprint: null, before: 'FLT-3', parent: 'FLT-212' },
      ]);
      expect(rowsOf(el)).toEqual([['FLT-2'], ['FLT-1', 'FLT-3'], ['FLT-6']]);
      expect(toast()).toMatchObject({
        text: 'FLT-1 joined Depot handover, above FLT-3.',
        tone: 'done',
        action: { label: 'Undo' },
      });
      toast()?.action?.run();
      await fixture.whenStable();
      expect(server.calls.filter((call) => call.path === '/projects/FLT/undo')).toHaveLength(1);
      expect(rowsOf(el)).toEqual([['FLT-1', 'FLT-2'], ['FLT-3'], ['FLT-6']]);
    });

    it('joins a group dropped on its head keeping its place: parent only, the group read back, the toast says so', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        [group('FLT-212', 2)]: page([
          backlogItem('FLT-1', { parent: HANDOVER }),
          backlogItem('FLT-3', { parent: HANDOVER }),
        ]),
      });
      await dropOn(fixture, 'FLT-1', 'epic:FLT-212', { whole: true });
      expect(orders(server)).toEqual([{ keys: ['FLT-1'], sprint: null, parent: 'FLT-212' }]);
      expect(reads(server, group('FLT-212', 2))).toBe(1);
      expect(rowsOf(el)).toEqual([['FLT-2'], ['FLT-1', 'FLT-3'], ['FLT-6']]);
      expect(toast()).toMatchObject({
        text: 'FLT-1 joined Depot handover, at its place in your order.',
        action: { label: 'Undo' },
      });
    });

    it('joins a closed group by a drop on it without showing the row, and its Undo still puts it back', async () => {
      localStorage.setItem('wilco:backlog:FLT:closed', JSON.stringify(['FLT-212']));
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        [UNDO_ROUTE]: UNDONE,
      });
      await dropOn(fixture, 'FLT-1', 'epic:FLT-212', { whole: true });
      expect(orders(server)).toEqual([{ keys: ['FLT-1'], sprint: null, parent: 'FLT-212' }]);
      expect(el.querySelector('li[data-key="FLT-1"]')).toBeNull();
      expect(toast()?.action?.label).toBe('Undo');
      toast()?.action?.run();
      await fixture.whenStable();
      expect(server.calls.filter((call) => call.path === '/projects/FLT/undo')).toHaveLength(1);
      expect(rowsOf(el)[0]).toEqual(['FLT-1', 'FLT-2']);
    });

    it('leaves its epic into "No epic", and a drop on its own group’s head sends nothing', async () => {
      const { fixture, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
      });
      await dropOn(fixture, 'FLT-2', 'epic:FLT-180', { whole: true });
      expect(orders(server)).toEqual([]);
      await dropOn(fixture, 'FLT-2', NO_EPIC, { above: 'FLT-6', index: 1 });
      expect(orders(server)).toEqual([
        { keys: ['FLT-2'], sprint: null, after: 'FLT-6', parent: null },
      ]);
      expect(toast()).toMatchObject({ text: 'FLT-2 left its epic.', action: { label: 'Undo' } });
    });

    it('takes a sprint’s row back on its own epic’s head keeping its place, with no parent sent', async () => {
      const { fixture, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        'GET /projects/FLT/issues?sprint=15&limit=100': page([
          backlogItem('FLT-9', { parent: OFFLINE }),
        ]),
        [group('FLT-180', 3)]: page(inEpic(OFFLINE, 'FLT-1', 'FLT-9', 'FLT-2')),
      });
      await dropOn(fixture, 'FLT-9', 'epic:FLT-180', { whole: true });
      expect(orders(server)).toEqual([{ keys: ['FLT-9'], sprint: null }]);
      expect(reads(server, group('FLT-180', 3))).toBe(1);
    });

    it('forgets a group closed after its rows came when a row joins it, so opening it reads it again', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        [group('FLT-212')]: [
          page(inEpic(HANDOVER, 'FLT-3')),
          page([
            backlogItem('FLT-1', { parent: HANDOVER }),
            backlogItem('FLT-3', { parent: HANDOVER }),
          ]),
        ],
      });
      fold(el, 1)?.click();
      await fixture.whenStable();
      await dropOn(fixture, 'FLT-1', 'epic:FLT-212', { whole: true });
      expect(orders(server)).toEqual([{ keys: ['FLT-1'], sprint: null, parent: 'FLT-212' }]);
      fold(el, 1)?.click();
      await fixture.whenStable();
      expect(reads(server, group('FLT-212'))).toBe(2);
      expect(rowsOf(el)[1]).toEqual(['FLT-1', 'FLT-3']);
    });

    it('takes an epic planned into a sprint back to the backlog on a group’s head without making it join an epic', async () => {
      const epic = FLEET.types.find((each) => each.level === 'epic')!;
      const { fixture, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        'GET /projects/FLT/issues?sprint=15&limit=100': page([
          backlogItem('FLT-240', { type: epic, epicColor: 'indigo' }),
        ]),
      });
      await dropOn(fixture, 'FLT-240', 'epic:FLT-212', { whole: true });
      await dropOn(fixture, 'FLT-240', 'epic:FLT-212', { below: 'FLT-3' });
      expect(orders(server)[0]).toEqual({ keys: ['FLT-240'], sprint: null });
      expect(toast()?.text).toBe('Moved FLT-240 to the backlog.');
    });

    it('says the last epic shown has more after it, rather than the bottom, while more epics are to come', async () => {
      const { fixture, el } = await render({
        ...GROUPED,
        [EPICS_PAGE]: ok({ ...EPICS, nextCursor: 'c1' }),
      });
      fold(el, 1)?.focus();
      fold(el, 1)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
      );
      await fixture.whenStable();
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-212 is the last epic shown. Show more epics shows the ones after it.',
        ),
      );
    });

    it('stops Alt+Arrow at a group’s edge with its sentence, sending nothing', async () => {
      const { press, posts } = await render(GROUPED);
      await press('FLT-1', 'ArrowUp');
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-1 is already at the top of Driver app works offline in tunnels and car parks. Move to sends it to another epic.',
        ),
      );
      await press('FLT-2', 'ArrowDown');
      await vi.waitFor(() =>
        expect(announced()).toBe(
          'FLT-2 is already at the bottom of Driver app works offline in tunnels and car parks. Move to sends it to another epic.',
        ),
      );
      expect(posts()).toEqual([]);
    });

    it('offers the sprints, then the other epics and "No epic" in Move to; into an epic keeps the place, with a toast and Undo', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': NAMED,
        [group('FLT-212', 2)]: page(inEpic(HANDOVER, 'FLT-3', 'FLT-2')),
      });
      el.querySelector<HTMLButtonElement>(
        'li[data-key="FLT-2"] app-backlog-handle button',
      )?.click();
      await fixture.whenStable();
      const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        'Move up',
        'To the top',
        'Sprint 14 · active',
        'Sprint 15',
        'Depot handover FLT-212',
        'No epic',
      ]);
      expect(
        document.querySelector('[role="menu"]')?.closest('.wl-menu-panel')?.textContent,
      ).toContain(
        'Into an epic keeps its place in your order. Alt+Arrow moves it inside its group.',
      );
      items[4]?.click();
      await fixture.whenStable();
      expect(orders(server)).toEqual([{ keys: ['FLT-2'], sprint: null, parent: 'FLT-212' }]);
      expect(rowsOf(el)).toEqual([['FLT-1'], ['FLT-3', 'FLT-2'], ['FLT-6']]);
      expect(toast()).toMatchObject({
        text: 'FLT-2 joined Depot handover, at its place in your order.',
        action: { label: 'Undo' },
      });
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(
          el.querySelector('li[data-key="FLT-2"] app-backlog-handle button'),
        ),
      );
      document.querySelector('.cdk-overlay-container')?.replaceChildren();
    });

    it('moves an epic’s group with Alt+Arrow on its fold: the epic before the previous one, focus kept, said', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': PLACED,
      });
      fold(el, 1)?.focus();
      fold(el, 1)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
      );
      await fixture.whenStable();
      expect(orders(server)).toEqual([{ keys: ['FLT-212'], before: 'FLT-180' }]);
      expect(folds(el)).toEqual([
        'Depot handover',
        'Driver app works offline in tunnels and car parks',
        'No epic',
      ]);
      await vi.waitFor(() => expect(document.activeElement).toBe(fold(el, 0)));
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-212 above FLT-180.'));
      // The first epic stays first, and "No epic" never moves.
      fold(el, 0)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
      );
      fold(el, 2)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
      );
      await fixture.whenStable();
      expect(orders(server)).toHaveLength(1);
      await vi.waitFor(() => expect(announced()).toBe('FLT-212 is already at the top.'));
    });

    it('closes the pane before moving an epic’s group with Alt+Arrow, as a row’s move does (review 5, point 4)', async () => {
      const { fixture, el, server, router } = await render(
        { ...GROUPED, 'POST /projects/FLT/order': PLACED },
        { url: '/?peek=FLT-3' },
      );
      fold(el, 1)?.focus();
      fold(el, 1)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
      );
      await fixture.whenStable();
      await vi.waitFor(() => expect(orders(server)).toHaveLength(1));
      expect(new URL(router.url, 'http://x').searchParams.get('peek')).toBeNull();
    });

    it('moves an epic’s group dropped between heads, after the last epic', async () => {
      const { fixture, el, server } = await render({
        ...GROUPED,
        'POST /projects/FLT/order': PLACED,
      });
      await (
        fixture.componentInstance as unknown as {
          moveEpic(key: string, place: { before?: string; after?: string }): Promise<unknown>;
        }
      ).moveEpic('FLT-180', { after: 'FLT-212' });
      await fixture.whenStable();
      expect(orders(server)).toEqual([{ keys: ['FLT-180'], after: 'FLT-212' }]);
      expect(folds(el)[0]).toBe('Depot handover');
    });

    it('keeps focus on an epic’s fold when its move is refused and the page is read again', async () => {
      const answer = gate();
      const { fixture, el } = await render(
        {
          ...GROUPED,
          'POST /projects/FLT/order': {
            status: 409,
            body: { statusCode: 409, code: 'place_changed', message: 'x' },
          },
        },
        { held: { 'POST /projects/FLT/order': answer.promise } },
      );
      fold(el, 0)?.focus();
      const moving = (
        fixture.componentInstance as unknown as {
          moveEpic(key: string, place: { before?: string; after?: string }): Promise<unknown>;
        }
      ).moveEpic('FLT-180', { after: 'FLT-212' });
      // Shown at once, focus on its fold there, while the answer is on its way.
      await vi.waitFor(() => expect(document.activeElement).toBe(fold(el, 1)));
      answer.open();
      await moving;
      // The read put the group back in its place, a move in the DOM, which drops a browser's focus (jsdom keeps it, so it is dropped here).
      (document.activeElement as HTMLElement | null)?.blur();
      await fixture.whenStable();
      expect(folds(el)[0]).toBe('Driver app works offline in tunnels and car parks');
      await vi.waitFor(() => expect(document.activeElement).toBe(fold(el, 0)));
    });

    it('puts focus on a failed group’s fold once its Try again brings its rows', async () => {
      const { fixture, el, text } = await render({
        ...GROUPED,
        [group('FLT-212')]: ['offline', page(inEpic(HANDOVER, 'FLT-3'))],
      });
      const again = [...el.querySelectorAll<HTMLButtonElement>('app-backlog-group button')].find(
        (button) => text(button) === 'Try again',
      );
      again?.focus();
      again?.click();
      await fixture.whenStable();
      expect(el.querySelector('li[data-key="FLT-3"]')).not.toBeNull();
      await vi.waitFor(() => expect(document.activeElement).toBe(fold(el, 1)));
    });

    it('puts focus on the first row a group\'s last "Show more" brought, its button gone', async () => {
      const { fixture, el, text } = await render({
        ...GROUPED,
        [group('FLT-180')]: page(inEpic(OFFLINE, 'FLT-1', 'FLT-2'), 'g1'),
        [`${group('FLT-180', 50)}&cursor=g1`]: page(inEpic(OFFLINE, 'FLT-4', 'FLT-5')),
      });
      const more = [...el.querySelectorAll<HTMLButtonElement>('app-backlog-group button')].find(
        (button) => text(button) === 'Show more',
      );
      more?.focus();
      more?.click();
      await fixture.whenStable();
      expect(more?.isConnected).toBe(false);
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(el.querySelector('li[data-key="FLT-4"] a')),
      );
    });

    it('puts focus on the first epic "Show more epics" brought', async () => {
      const third = { ...EPICS.items[0]!, key: 'FLT-240', title: 'Stop sheet redesign' };
      const { fixture, el, text } = await render({
        ...GROUPED,
        [EPICS_PAGE]: ok({ ...EPICS, nextCursor: 'c1' }),
        'GET /projects/FLT/epics?limit=20&cursor=c1': ok({ items: [third], nextCursor: null }),
        [group('FLT-240')]: page([]),
      });
      const more = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => text(button) === 'Show more epics',
      );
      more?.focus();
      more?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(fold(el, 2)));
    });
  });

  // Minors round 2, line 273: Back keeps the backlog's place as the issue list's (list-spot.ts).
  it('on Back draws a group’s Show more page and the next epics again, keeps a closed fold closed, focuses the row that was opened and puts the scroll back', async () => {
    const STOP = { ...OFFLINE, key: 'FLT-240', title: 'Stop sheet redesign' };
    const MORE_ROWS = `${group('FLT-180', 50)}&cursor=g1`;
    const MORE_EPICS = 'GET /projects/FLT/epics?limit=20&cursor=c1';
    const { fixture, el, text, router, server } = await render({
      ...GROUPED,
      [EPICS_PAGE]: ok({ ...EPICS, nextCursor: 'c1' }),
      [MORE_EPICS]: ok({ items: [{ ...EPICS.items[0]!, ...STOP }], nextCursor: null }),
      [group('FLT-180')]: page(inEpic(OFFLINE, 'FLT-1', 'FLT-2'), 'g1'),
      [MORE_ROWS]: page(inEpic(OFFLINE, 'FLT-4', 'FLT-5')),
      [group('FLT-240')]: page(inEpic(STOP, 'FLT-8')),
    });
    const button = (name: string, within = '') =>
      [...el.querySelectorAll<HTMLButtonElement>(`${within} button`.trim())].find(
        (each) => text(each) === name,
      );
    button('Show more', 'app-backlog-group')?.click();
    await fixture.whenStable();
    button('Show more epics')?.click();
    await fixture.whenStable();
    el.querySelectorAll<HTMLButtonElement>('app-backlog-group button.fold')[1]?.click();
    await fixture.whenStable();
    expect(el.querySelector('li[data-key="FLT-3"]')).toBeNull();
    el.querySelector<HTMLElement>('li[data-key="FLT-8"] a')?.focus();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 900 });
    await router.navigateByUrl('/issues/FLT-8');
    fixture.destroy();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });

    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    vi.spyOn(router, 'currentNavigation').mockReturnValue({
      trigger: 'popstate',
      extractedUrl: router.parseUrl('/'),
      finalUrl: router.parseUrl('/'),
    } as Navigation);
    const again = TestBed.createComponent(BacklogPage);
    await again.whenStable();
    const back = again.nativeElement as HTMLElement;
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(back.querySelector('li[data-key="FLT-8"] a')),
    );
    expect(scrolled).toHaveBeenCalledWith(0, 900);
    const sent = (path: string) => server.calls.filter((call) => `GET ${call.path}` === path);
    expect([sent(MORE_ROWS).length, sent(MORE_EPICS).length]).toEqual([2, 2]);
    // The closed fold sends nothing and draws no row.
    expect(sent(group('FLT-212'))).toHaveLength(1);
    expect(back.querySelector('li[data-key="FLT-3"]')).toBeNull();
    expect(back.querySelector('li[data-key="FLT-5"]')).not.toBeNull();
    again.destroy();
  });

  describe('on Back, what is read again (review I1, I2)', () => {
    const STOP = { ...OFFLINE, key: 'FLT-240', title: 'Stop sheet redesign' };
    const YARD = { ...OFFLINE, key: 'FLT-250', title: 'Yard gate' };
    const GATE = { ...OFFLINE, key: 'FLT-260', title: 'Gate log' };
    const MORE_ROWS = `${group('FLT-180', 50)}&cursor=g1`;
    const MORE_1 = 'GET /projects/FLT/epics?limit=20&cursor=c1';
    const MORE_2 = 'GET /projects/FLT/epics?limit=20&cursor=c2';
    const MORE_3 = 'GET /projects/FLT/epics?limit=20&cursor=c3';
    const epicOf = (epic: typeof OFFLINE) => ({ ...EPICS.items[0]!, ...epic });

    /** The person's Show more of Offline mode's rows and Show more epics, then `key` opened from its row, and Back. */
    async function backFrom(key: string, routes: Record<string, Reply | readonly Reply[]>) {
      const { fixture, el, text, router, server } = await render({
        ...GROUPED,
        [EPICS_PAGE]: ok({ ...EPICS, nextCursor: 'c1' }),
        [group('FLT-180')]: page(inEpic(OFFLINE, 'FLT-1', 'FLT-2'), 'g1'),
        [MORE_ROWS]: page(inEpic(OFFLINE, 'FLT-4', 'FLT-5')),
        ...routes,
      });
      const button = (name: string, within = '') =>
        [...el.querySelectorAll<HTMLButtonElement>(`${within} button`.trim())].find(
          (each) => text(each) === name,
        );
      button('Show more', 'app-backlog-group')?.click();
      await fixture.whenStable();
      button('Show more epics')?.click();
      await fixture.whenStable();
      el.querySelector<HTMLElement>(`li[data-key="${key}"] a`)?.focus();
      expect(document.activeElement?.closest('li')?.getAttribute('data-key')).toBe(key);
      await router.navigateByUrl(`/issues/${key}`);
      fixture.destroy();
      const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
      vi.spyOn(router, 'currentNavigation').mockReturnValue({
        trigger: 'popstate',
        extractedUrl: router.parseUrl('/'),
        finalUrl: router.parseUrl('/'),
      } as Navigation);
      const again = TestBed.createComponent(BacklogPage);
      await again.whenStable();
      await vi.waitFor(() => expect(scrolled).toHaveBeenCalled());
      const sent = (path: string) => server.calls.filter((call) => `GET ${call.path}` === path);
      return { again, sent };
    }

    it('reads no page of the epics or of the groups below a row in the first group', async () => {
      const { again, sent } = await backFrom('FLT-1', {
        [MORE_1]: ok({ items: [epicOf(STOP)], nextCursor: null }),
        [group('FLT-240')]: page(inEpic(STOP, 'FLT-8')),
      });
      // The person's pages only: Back reads none of them again.
      expect([sent(MORE_ROWS).length, sent(MORE_1).length]).toEqual([1, 1]);
      expect(sent(group('FLT-240'))).toHaveLength(1);
      const back = again.nativeElement as HTMLElement;
      expect(document.activeElement).toBe(back.querySelector('li[data-key="FLT-1"] a'));
      again.destroy();
    });

    it('reads no more epics pages than the person had when the row’s epic has left the epics, and gives the heading focus', async () => {
      const { again, sent } = await backFrom('FLT-8', {
        // The person's Show more epics brings Stop sheet; on Back that epic is gone (its last open issue closed).
        [MORE_1]: [
          ok({ items: [epicOf(STOP)], nextCursor: 'c2' }),
          ok({ items: [epicOf(YARD)], nextCursor: 'c2' }),
        ],
        [MORE_2]: ok({ items: [epicOf(GATE)], nextCursor: 'c3' }),
        [MORE_3]: ok({ items: [], nextCursor: null }),
        [group('FLT-240')]: page(inEpic(STOP, 'FLT-8')),
        [group('FLT-250')]: page([]),
        [group('FLT-260')]: page([]),
      });
      expect([sent(MORE_1).length, sent(MORE_2).length, sent(MORE_3).length]).toEqual([2, 0, 0]);
      // Offline mode's page stands above where the group stood: it is read again.
      expect(sent(MORE_ROWS)).toHaveLength(2);
      expect(document.activeElement?.tagName).toBe('H1');
      again.destroy();
    });
  });
});

describe('BacklogPage, under a filter (filters design)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });
  const toast = () => TestBed.inject(ToastService).current();
  const one = () => localStorage.setItem('wilco:backlog:view', 'one');
  const MINE = 'GET /projects/FLT/issues?sprint=backlog&assignee=me';
  const MINE_15 = 'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100';
  const FILTERED: Record<string, Reply | readonly Reply[]> = {
    [MINE]: page([backlogItem('FLT-529'), backlogItem('FLT-531')]),
    [MINE_15]: page([backlogItem('FLT-512'), backlogItem('FLT-514')]),
  };
  const gets = (server: { calls: { method: string; path: string }[] }) =>
    server.calls.filter((call) => call.method === 'GET').map((call) => call.path);
  const line = (el: HTMLElement) => el.querySelector('app-backlog-filters');
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const button = (el: Element, name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((each) => words(each) === name);

  describe('the address and the bar', () => {
    it('puts the board’s bar on the header’s filter line: the field, then Epic, Type, Assignee, Priority and Label, no Status, no Sprint', async () => {
      one();
      const { el } = await render();
      const bar = el.querySelector('app-page-header .filters > app-filter-bar');
      expect(bar).not.toBeNull();
      expect(bar?.querySelector('app-search-field')).not.toBeNull();
      const pills = words(bar);
      expect(pills).toMatch(/Epic.*Type.*Assignee.*Priority.*Label/);
      expect(pills).not.toMatch(/Status|Sprint/);
      // Nothing filtered: no Showing line.
      expect(line(el)).toBeNull();
    });

    it('has no Epic pill in a project with no epic-level type', async () => {
      one();
      const plain = { ...FLEET, types: FLEET.types.filter((each) => each.level === 'standard') };
      const { el } = await render({ 'GET /projects/FLT': ok(plain) });
      expect(words(el.querySelector('app-filter-bar'))).not.toMatch(/Epic/);
    });

    it('reads every list with the address’s filter, without status and sprint, and drops them on the next write', async () => {
      one();
      const { server, router, fixture } = await render(FILTERED, {
        url: '/?assignee=me&status=Done&sprint=15',
      });
      expect(gets(server)).toContain('/projects/FLT/issues?sprint=backlog&assignee=me');
      expect(gets(server)).toContain('/projects/FLT/issues?sprint=15&assignee=me&limit=100');
      expect(gets(server).join(' ')).not.toMatch(/status=|sprint=15&sprint/);
      const view = fixture.componentInstance as unknown as {
        change(change: { filters: unknown; push: boolean }): void;
      };
      view.change({
        filters: { ...NO_FILTERS, type: ['Bug'], assignee: ['me'] },
        push: true,
      });
      await fixture.whenStable();
      expect(router.url).toBe('/?type=Bug&assignee=me');
    });

    it('reads the lists again on a filter change, keeping the rows of the last answer until the new one comes, and never loads the page again', async () => {
      one();
      const answer = gate();
      const { go, keys, el, fixture } = await render(FILTERED, {
        held: { [`${MINE}`]: answer.promise },
      });
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      const going = go('/?assignee=me');
      await vi.waitFor(() =>
        expect(fixture.debugElement.injector.get(BacklogStore).refreshing()).toBe(true),
      );
      fixture.detectChanges();
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(el.querySelector('app-page-state')).toBeNull();
      // The Showing line comes at once, as the board's: the last answer's sentence, no Clear filters yet, then "Updating…" once the wait lasts.
      expect(words(line(el)?.querySelector('app-result-summary'))).toBe('Showing all issues.');
      expect(button(line(el) as Element, 'Clear filters')).toBeUndefined();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(words(line(el)?.querySelector('app-result-summary'))).toBe('Updating…');
      });
      answer.open();
      await going;
      await fixture.whenStable();
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-531']);
      expect(keys('Sprint 15')).toEqual(['FLT-512', 'FLT-514']);
      expect(line(el)).not.toBeNull();
      // Its first sentence is said once, as every answered change is.
      await vi.waitFor(() => expect(announced()).toBe('Showing issues assigned to you.'));
    });

    it('puts focus on the page’s heading when a filter change (Back, Forward) took away the focused row, never on the body', async () => {
      one();
      const { go, row, el } = await render({
        ...FILTERED,
        'GET /projects/FLT/issues?sprint=backlog&type=Bug': page([backlogItem('FLT-531')]),
        'GET /projects/FLT/issues?sprint=15&type=Bug&limit=100': page([]),
      });
      row('FLT-530')?.querySelector<HTMLElement>('a')?.focus();
      expect(document.activeElement?.closest('li')?.getAttribute('data-key')).toBe('FLT-530');
      await go('/?type=Bug');
      expect(row('FLT-530')).toBeNull();
      await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    });

    it('keeps the address across the view switch, which reads with the filter', async () => {
      const { el, server, router, fixture } = await render(
        {
          ...FILTERED,
          'GET /projects/FLT/epics?limit=20': ok(EPICS),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&assignee=me&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&assignee=me&limit=20': page([]),
          'GET /projects/FLT/issues?sprint=backlog&epic=none&assignee=me&limit=50': page([]),
        },
        { url: '/?assignee=me' },
      );
      const switches = [
        ...el.querySelectorAll<HTMLButtonElement>('[aria-label="Backlog view"] button'),
      ];
      switches[1]?.click();
      await fixture.whenStable();
      expect(router.url).toBe('/?assignee=me');
      expect(gets(server).at(-1)).toBe('/projects/FLT/issues?sprint=15&assignee=me&limit=100');
      expect(gets(server)).toContain('/projects/FLT/issues?sprint=backlog&assignee=me');
    });

    it('asks the store’s choices for the people, the labels and the epics the menus want', async () => {
      one();
      const { fixture, server } = await render({
        'GET /projects/FLT/people?holders=1': ok([]),
        'GET /projects/FLT/labels': ok([]),
        'GET /projects/FLT/epics?limit=100': ok({ items: [], nextCursor: null }),
      });
      const view = fixture.componentInstance as unknown as { want(what: string): void };
      view.want('people');
      view.want('labels');
      view.want('epics');
      await fixture.whenStable();
      expect(gets(server)).toEqual(
        expect.arrayContaining([
          '/projects/FLT/people?holders=1',
          '/projects/FLT/labels',
          '/projects/FLT/epics?limit=100',
        ]),
      );
    });
  });

  describe('the Showing line', () => {
    it('shows under the header while filtered, says what is shown, and Clear filters reads without the filter and puts focus in the field', async () => {
      one();
      const { el, router, fixture } = await render(FILTERED, { url: '/?assignee=me' });
      const shown = line(el);
      expect(shown).not.toBeNull();
      // Under the header, above the panes.
      expect(el.querySelector('app-page-header ~ app-backlog-filters ~ .panes')).not.toBeNull();
      expect(words(shown?.querySelector('app-result-summary'))).toBe(
        'Showing issues assigned to you.',
      );
      button(shown as Element, 'Clear filters')?.click();
      await fixture.whenStable();
      expect(router.url).toBe('/');
      await vi.waitFor(() => expect(line(el)).toBeNull());
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(el.querySelector('app-filter-bar input')),
      );
    });

    it('says a failed change with the last answer’s rows and sentence, and Try again reads the address’s filter', async () => {
      one();
      const { el, go, keys, fixture, server } = await render({
        [MINE]: [
          { status: 500, body: { statusCode: 500, code: 'internal', message: 'x' } },
          page([backlogItem('FLT-531')]),
        ],
        [MINE_15]: page([]),
      });
      await go('/?assignee=me');
      await vi.waitFor(() =>
        expect(words(line(el)?.querySelector('[role="alert"]'))).toBe(
          'The backlog could not be updated.',
        ),
      );
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-530']);
      expect(words(line(el)?.querySelector('app-result-summary'))).toBe('Showing all issues.');
      button(line(el) as Element, 'Try again')?.click();
      await fixture.whenStable();
      expect(gets(server).filter((path) => path === MINE.slice(4))).toHaveLength(2);
      await vi.waitFor(() => expect(keys('Backlog')).toEqual(['FLT-531']));
      expect(line(el)?.querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('the panes under a filter', () => {
    it('says "Nothing matches these filters." in One list and an empty planned sprint, in place of Nothing waiting and the drop sentence', async () => {
      one();
      const { el, text } = await render(
        { [MINE]: page([]), [MINE_15]: page([]) },
        { url: '/?assignee=me' },
      );
      const backlog = el.querySelector('app-backlog-list#backlog');
      expect(text(backlog?.querySelector('.drop'))).toBe('Nothing matches these filters.');
      expect(el.textContent).not.toContain('Nothing waiting.');
      const sprint = el.querySelectorAll('app-sprint-card')[1];
      expect(text(sprint?.querySelector('.drop'))).toBe('Nothing matches these filters.');
      expect(el.textContent).not.toContain('Drop issues here');
    });

    it('says it to a Viewer as well, who moves nothing', async () => {
      one();
      const { el, text } = await render(
        {
          'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
          [MINE]: page([]),
          [MINE_15]: page([]),
        },
        { url: '/?assignee=me' },
      );
      expect([...el.querySelectorAll('.drop')].map((each) => text(each))).toEqual([
        'Nothing matches these filters.',
        'Nothing matches these filters.',
      ]);
      expect(el.querySelector('app-backlog-handle')).toBeNull();
    });

    it('carries exactly the board’s keys of the address on the folded active sprint’s Open board', async () => {
      one();
      const { el, text } = await render(
        {
          'GET /projects/FLT/issues?sprint=backlog&text=map&type=Bug&assignee=me&label=depot': page(
            [],
          ),
          'GET /projects/FLT/issues?sprint=15&text=map&type=Bug&assignee=me&label=depot&limit=100':
            page([]),
        },
        { url: '/?text=map&type=Bug&assignee=me&label=depot&status=Done' },
      );
      const open = [...el.querySelectorAll('a')].find((a) => text(a) === 'Open board');
      expect(open?.getAttribute('href')).toBe(
        '/projects/FLT/board?scope=sprint&text=map&type=Bug&assignee=me&label=depot',
      );
    });
  });

  describe('grouped by epic', () => {
    const groupOf = (epic: string, filter: string, limit = 20) =>
      `GET /projects/FLT/issues?sprint=backlog&epic=${epic}${filter}&limit=${limit}`;
    const folds = (el: HTMLElement) =>
      [...el.querySelectorAll('app-backlog-group h3 button.fold .name')].map((each) =>
        each.textContent?.trim(),
      );

    it('shows only the Epic filter’s groups, with no "No epic", and draws one epic’s tag with Show all and Open the epic', async () => {
      const { el, server } = await render(
        {
          'GET /projects/FLT/epics?limit=20&epic=FLT-180': ok({
            items: [EPICS.items[0]],
            nextCursor: null,
          }),
          [groupOf('FLT-180', '')]: page([backlogItem('FLT-1', { parent: OFFLINE })]),
          'GET /projects/FLT/issues?sprint=15&epic=FLT-180&limit=100': page([]),
        },
        { url: '/?epic=FLT-180' },
      );
      expect(folds(el)).toEqual(['Driver app works offline in tunnels and car parks']);
      expect(gets(server).join(' ')).not.toContain('epic=none');
      const shown = line(el);
      expect(words(shown?.querySelector('app-epic-shown'))).toMatch(/^Showing the issues of /);
      expect(button(shown as Element, 'Show all')).toBeTruthy();
      expect(
        [...(shown?.querySelectorAll('a') ?? [])]
          .find((a) => words(a) === 'Open the epic')
          ?.getAttribute('href'),
      ).toBe('/issues/FLT-180');
      expect(el.querySelector('app-backlog-group .drop')).toBeNull();
    });

    it('says the filter sentence once under the heading when the Epic filter leaves no group, and keeps the grouped lead', async () => {
      const { el, text } = await render(
        {
          'GET /projects/FLT/epics?limit=20&epic=FLT-188': ok({ items: [], nextCursor: null }),
          'GET /projects/FLT/issues?sprint=15&epic=FLT-188&limit=100': page([]),
        },
        { url: '/?epic=FLT-188' },
      );
      expect(el.querySelector('app-backlog-group')).toBeNull();
      expect(text(el.querySelector('.pane .epics-failed'))).toBe('Nothing matches these filters.');
      expect(text(el.querySelector('app-page-header .wl-lead p'))).toBe(
        'By epic, in the epics’ order; inside each, your order. The top is not always what is next.',
      );
      expect(button(line(el) as Element, 'Clear filters')).toBeTruthy();
    });

    it('says once that epics head the groups when Type holds only epic-level types, reads no group rows, and Show One list presses the switch', async () => {
      const { el, text, server, fixture } = await render(
        {
          'GET /projects/FLT/epics?limit=20': ok(EPICS),
          'GET /projects/FLT/issues?sprint=15&type=Epic&limit=100': page([]),
          'GET /projects/FLT/issues?sprint=backlog&type=Epic': page([
            backlogItem('FLT-180', {
              title: OFFLINE.title,
              type: { ...FLEET.types[0]!, name: 'Epic', level: 'epic' },
            }),
          ]),
        },
        { url: '/?type=Epic' },
      );
      const said = el.querySelector('.pane .epics-failed');
      expect(text(said?.querySelector('p'))).toBe(
        'Epics head the groups and are never rows of them. One list shows them as rows.',
      );
      expect(folds(el)).toEqual([
        'Driver app works offline in tunnels and car parks',
        'Depot handover',
        'No epic',
      ]);
      expect(el.querySelector('app-backlog-group .drop')).toBeNull();
      expect(gets(server).filter((path) => path.includes('sprint=backlog&epic='))).toEqual([]);
      button(said as Element, 'Show One list')?.click();
      await fixture.whenStable();
      expect(localStorage.getItem('wilco:backlog:view')).toBe('one');
      await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('One list'));
    });

    // Polish 2, point 6: a run of filtered-empty groups folds to their heads, with the sentence once under the run (it was one sentence in each group).
    const FILTERED_RUN = {
      'GET /projects/FLT/epics?limit=20': ok(EPICS),
      [groupOf('FLT-180', '&assignee=me')]: page([backlogItem('FLT-1', { parent: OFFLINE })]),
      [groupOf('FLT-212', '&assignee=me')]: page([]),
      [groupOf('none', '&assignee=me', 50)]: page([]),
      [MINE_15]: page([]),
      [groupOf('FLT-180', '')]: page([backlogItem('FLT-1', { parent: OFFLINE })]),
      [groupOf('FLT-212', '')]: page([]),
      [groupOf('none', '', 50)]: page([]),
    };
    const expanded = (el: HTMLElement) =>
      [...el.querySelectorAll('app-backlog-group h3 button.fold')].map((each) =>
        each.getAttribute('aria-expanded'),
      );
    const fold = (el: HTMLElement, group: string) =>
      el.querySelector<HTMLButtonElement>(`app-backlog-group[data-group="${group}"] button.fold`)!;
    /** The quiet lines between and after the groups, each with the group it stands under. */
    const runs = (el: HTMLElement) =>
      [...el.querySelectorAll('.groups > .run')].map((line) => [
        line.previousElementSibling?.getAttribute('data-group'),
        line.textContent?.trim(),
      ]);

    it('folds a run of filtered-empty groups, each keeping its head and share on one line, and says the filter sentence once under the run', async () => {
      const { el } = await render(FILTERED_RUN, { url: '/?assignee=me' });
      const handover = el.querySelector('app-backlog-group[data-group="epic:FLT-212"]');
      expect([
        folds(el),
        expanded(el),
        runs(el),
        el.querySelectorAll('app-backlog-group .drop').length,
        !!handover?.querySelector('.share .bar'),
        !!handover?.querySelector('.key'),
      ]).toEqual([
        ['Driver app works offline in tunnels and car parks', 'Depot handover', 'No epic'],
        ['true', 'false', 'false'],
        [['epic:none', 'Nothing matches these filters.']],
        0,
        true,
        true,
      ]);
    });

    it('unfolds a group of the run on its fold and folds it again, leaving the person’s own folds as they were; with the filter cleared each group is as it was', async () => {
      const { el, fixture, go, text } = await render(FILTERED_RUN, { url: '/?assignee=me' });
      fold(el, 'epic:FLT-212').click();
      await fixture.whenStable();
      const handover = el.querySelector('app-backlog-group[data-group="epic:FLT-212"]');
      expect([expanded(el), text(handover?.querySelector('.drop')), runs(el)]).toEqual([
        ['true', 'true', 'false'],
        'Nothing matches these filters.',
        [['epic:none', 'Nothing matches these filters.']],
      ]);
      fold(el, 'epic:FLT-212').click();
      await fixture.whenStable();
      expect([expanded(el), runs(el)]).toEqual([
        ['true', 'false', 'false'],
        [['epic:none', 'Nothing matches these filters.']],
      ]);
      expect(localStorage.getItem('wilco:backlog:FLT:closed') ?? '[]').toBe('[]');
      await go('/');
      expect([expanded(el), runs(el)]).toEqual([['true', 'true', 'true'], []]);
    });

    it('keeps a group the person folded out of the run (its rows unread), and gives it back folded with the filter cleared', async () => {
      localStorage.setItem('wilco:backlog:FLT:closed', JSON.stringify(['none']));
      const { el, go } = await render(FILTERED_RUN, { url: '/?assignee=me' });
      expect([expanded(el), runs(el)]).toEqual([
        ['true', 'false', 'false'],
        [['epic:FLT-212', 'Nothing matches these filters.']],
      ]);
      await go('/');
      expect([expanded(el), runs(el)]).toEqual([['true', 'true', 'false'], []]);
      localStorage.removeItem('wilco:backlog:FLT:closed');
    });

    it('with no filter, draws an empty group open with its own sentence, as before', async () => {
      const { el, text } = await render(FILTERED_RUN);
      expect([
        expanded(el),
        runs(el),
        text(el.querySelector('app-backlog-group[data-group="epic:FLT-212"] .drop')),
      ]).toEqual([['true', 'true', 'true'], [], 'Everything open of this epic is in a sprint.']);
    });
  });

  describe('moves under a filter (the gesture table)', () => {
    const NAMED = ok({ issues: [], move: '019a0000-0000-7000-8000-00000000b001' });
    const orders = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
      server.calls.filter((call) => call.path === '/projects/FLT/order').map((call) => call.body);

    it('a drag between two shown rows of its list: after the shown row above, the toast as today', async () => {
      one();
      const { drop, server } = await render(
        { ...FILTERED, 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await drop('FLT-529', 'backlog', 1, 0, false, { whole: false, above: 'FLT-531' });
      expect(orders(server)).toEqual([{ keys: ['FLT-529'], sprint: null, after: 'FLT-531' }]);
      expect(toast()?.text).toBe('Moved FLT-529 below FLT-531.');
    });

    it('a drag into a planned sprint between two shown rows names its anchor; into one showing no open row it goes to the sprint’s bottom', async () => {
      one();
      const into = await render(
        { ...FILTERED, 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await into.drop('FLT-529', 15, 1, 0, false, {
        whole: false,
        above: 'FLT-512',
        below: 'FLT-514',
      });
      expect(orders(into.server)).toEqual([{ keys: ['FLT-529'], sprint: 15, after: 'FLT-512' }]);
      expect(toast()?.text).toBe('Moved FLT-529 to Sprint 15, below FLT-512.');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const empty = await render(
        { ...FILTERED, [MINE_15]: page([]), 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await empty.drop('FLT-529', 15, 0, 0, false, { whole: false });
      expect(orders(empty.server)).toEqual([{ keys: ['FLT-529'], sprint: 15, at: 'bottom' }]);
      expect(toast()?.text).toBe('Moved FLT-529 to Sprint 15, at its bottom.');
    });

    it('a drag onto the folded active sprint goes to its bottom and says what it says today', async () => {
      one();
      const { drop, server } = await render(
        { ...FILTERED, 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await drop('FLT-529', 14, 0, 0, false, { whole: false });
      expect(orders(server)).toEqual([{ keys: ['FLT-529'], sprint: 14, at: 'bottom' }]);
      expect(toast()).toMatchObject({
        text: 'Moved FLT-529 to Sprint 14.',
        action: { label: 'Undo' },
      });
    });

    it('a sprint’s row into One list: anchored and named; into One list showing no open row, at its top', async () => {
      one();
      const back = await render(
        { ...FILTERED, 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await back.drop('FLT-512', 'backlog', 1, 0, false, {
        whole: false,
        above: 'FLT-529',
        below: 'FLT-531',
      });
      expect(orders(back.server)).toEqual([{ keys: ['FLT-512'], sprint: null, after: 'FLT-529' }]);
      expect(toast()?.text).toBe('Moved FLT-512 to the backlog, below FLT-529.');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const empty = await render(
        { ...FILTERED, [MINE]: page([]), 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      await empty.drop('FLT-512', 'backlog', 0, 0, false, { whole: false });
      expect(orders(empty.server)).toEqual([{ keys: ['FLT-512'], sprint: null, at: 'top' }]);
      expect(toast()?.text).toBe('Moved FLT-512 to the backlog, at its top.');
    });

    it('Move to into a sprint says what it says today, and To the top is sent for the first row shown', async () => {
      one();
      const { fixture, server, row } = await render(
        { ...FILTERED, 'POST /projects/FLT/order': NAMED },
        { url: '/?assignee=me' },
      );
      row('FLT-529')?.querySelector<HTMLButtonElement>('app-backlog-handle button')?.click();
      await fixture.whenStable();
      const items = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')];
      items.find((item) => words(item) === 'To the top')?.click();
      await fixture.whenStable();
      expect(orders(server)).toEqual([{ keys: ['FLT-529'], sprint: null, at: 'top' }]);
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-529 to the top.'));
      row('FLT-531')?.querySelector<HTMLButtonElement>('app-backlog-handle button')?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')]
        .find((item) => words(item) === 'Sprint 15')
        ?.click();
      await fixture.whenStable();
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-531 to Sprint 15.'));
    });

    it('Undo of a move from the first row shown names the shown row below it', async () => {
      one();
      const { fixture, drop } = await render(
        {
          ...FILTERED,
          'POST /projects/FLT/order': NAMED,
          'POST /projects/FLT/undo': ok({
            key: 'FLT-529',
            status: FLEET.statuses[0],
            resolution: null,
            sprint: null,
            parent: null,
            lastChange: null,
            version: 2,
          }),
        },
        { url: '/?assignee=me' },
      );
      await drop('FLT-529', 'backlog', 1, 0, false, { whole: false, above: 'FLT-531' });
      toast()?.action?.run();
      await fixture.whenStable();
      expect(toast()?.text).toBe('Moved FLT-529 back above FLT-531.');
    });

    it('a filter change takes the toast and its Undo with it and says nothing; a move made before the new answer loses its Undo when it comes', async () => {
      one();
      const answer = gate();
      const { drop, go, fixture } = await render(
        {
          ...FILTERED,
          'GET /projects/FLT/issues?sprint=backlog&type=Bug': page([backlogItem('FLT-529')]),
          'GET /projects/FLT/issues?sprint=15&type=Bug&limit=100': page([]),
          'POST /projects/FLT/order': NAMED,
        },
        {
          url: '/?assignee=me',
          held: { 'GET /projects/FLT/issues?sprint=backlog&type=Bug': answer.promise },
        },
      );
      await drop('FLT-529', 'backlog', 1, 0, false, { whole: false, above: 'FLT-531' });
      expect(toast()?.action?.label).toBe('Undo');
      const going = go('/?type=Bug');
      await vi.waitFor(() => expect(toast()).toBeNull());
      // A move between the change and its answer (the page waits on the filtered read, so no whenStable): its toast stands until the answer.
      (
        fixture.componentInstance as unknown as {
          dropped(drop: DragDrop<IssueListItem, ListId>): void;
        }
      ).dropped({
        card: backlogItem('FLT-531'),
        to: 'backlog',
        index: 0,
        within: true,
        previousIndex: 1,
        outside: false,
        whole: false,
        below: 'FLT-529',
      });
      expect(toast()).toMatchObject({
        text: 'Moved FLT-531 above FLT-529.',
        action: { label: 'Undo' },
      });
      answer.open();
      await going;
      await fixture.whenStable();
      await vi.waitFor(() => expect(toast()?.action).toBeUndefined());
      expect(toast()?.text).toBe('Moved FLT-531 above FLT-529.');
      expect(toast()?.text).not.toContain('changed meanwhile');
    });

    it('lists of another filter take an answered move’s standing Undo back without a word, whether they show its row or hide it', async () => {
      // The toast still stands here (no navigation dismissed it): only the answer of another filter takes its Undo.
      for (const backlog of [
        [backlogItem('FLT-531'), backlogItem('FLT-529')],
        [backlogItem('FLT-531')],
      ]) {
        one();
        const { fixture } = await render(
          {
            ...FILTERED,
            'GET /projects/FLT/issues?sprint=backlog&type=Bug': page(backlog),
            'GET /projects/FLT/issues?sprint=15&type=Bug&limit=100': page([]),
            'POST /projects/FLT/order': NAMED,
          },
          { url: '/?assignee=me' },
        );
        const view = fixture.componentInstance as unknown as {
          dropped(drop: DragDrop<IssueListItem, ListId>): void;
        };
        view.dropped({
          card: backlogItem('FLT-529'),
          to: 'backlog',
          index: 1,
          within: true,
          previousIndex: 0,
          outside: false,
          whole: false,
          above: 'FLT-531',
        });
        await fixture.whenStable();
        expect(toast()).toMatchObject({
          text: 'Moved FLT-529 below FLT-531.',
          action: { label: 'Undo' },
        });
        await fixture.debugElement.injector
          .get(BacklogStore)
          .filter({ ...NO_FILTERS, type: ['Bug'] });
        await fixture.whenStable();
        expect(toast()?.action).toBeUndefined();
        expect(toast()?.text).toBe('Moved FLT-529 below FLT-531.');
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
      }
    });

    it('says under the lifted row the anchor its drop uses: into a planned sprint by name, within it, and back to the backlog', async () => {
      one();
      const { fixture } = await render(FILTERED, { url: '/?assignee=me' });
      const says = (key: string, to: ListId, at: DropAt) =>
        (
          fixture.componentInstance as unknown as {
            dragSays(card: IssueListItem, to: ListId, at: DropAt): string | null;
          }
        ).dragSays(backlogItem(key), to, at);
      expect(says('FLT-529', 15, { whole: false, above: 'FLT-512' })).toBe(
        'Into Sprint 15, after FLT-512',
      );
      expect(says('FLT-529', 15, { whole: false, below: 'FLT-512' })).toBe(
        'Into Sprint 15, before FLT-512',
      );
      expect(says('FLT-529', 15, { whole: false })).toBe('Into Sprint 15, at its bottom');
      // The folded active sprint has no name to say: its bottom, as today.
      expect(says('FLT-529', 14, { whole: true })).toBe('Into this sprint');
      expect(says('FLT-514', 15, { whole: false, above: 'FLT-512' })).toBe('After FLT-512');
      expect(says('FLT-512', 'backlog', { whole: false, above: 'FLT-529' })).toBe(
        'To the backlog, after FLT-529',
      );
      expect(says('FLT-512', 'backlog', { whole: false })).toBe('To the backlog, at its top');
      expect(says('FLT-531', 'backlog', { whole: false, above: 'FLT-529' })).toBe('After FLT-529');
    });

    describe('grouped', () => {
      const GROUPED_MINE: Record<string, Reply | readonly Reply[]> = {
        'GET /projects/FLT/epics?limit=20': ok(EPICS),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&assignee=me&limit=20': page([
          backlogItem('FLT-1', { parent: OFFLINE }),
          backlogItem('FLT-2', { parent: OFFLINE }),
        ]),
        'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&assignee=me&limit=20': page([]),
        'GET /projects/FLT/issues?sprint=backlog&epic=none&assignee=me&limit=50': page([
          backlogItem('FLT-6'),
          backlogItem('FLT-8'),
        ]),
        [MINE_15]: page([]),
        'POST /projects/FLT/order': NAMED,
      };

      it('a drop into "No epic" between two shown rows names the row below; on its head it keeps its place', async () => {
        const { drop, server, fixture } = await render(GROUPED_MINE, { url: '/?assignee=me' });
        const says = (to: ListId, at: DropAt) =>
          (
            fixture.componentInstance as unknown as {
              dragSays(card: IssueListItem, to: ListId, at: DropAt): string | null;
            }
          ).dragSays(backlogItem('FLT-1', { parent: OFFLINE }), to, at);
        expect(says(NO_EPIC, { whole: false, above: 'FLT-6', below: 'FLT-8' })).toBe(
          'Leaves its epic, above FLT-8',
        );
        expect(says(NO_EPIC, { whole: true })).toBe('Leaves its epic, keeps its place');
        await drop('FLT-1', NO_EPIC, 1, 0, false, { whole: false, above: 'FLT-6', below: 'FLT-8' });
        expect(orders(server)).toEqual([
          { keys: ['FLT-1'], sprint: null, before: 'FLT-8', parent: null },
        ]);
        expect(toast()?.text).toBe('FLT-1 left its epic, above FLT-8.');
      });

      it('a drop on a filtered-empty group’s head joins keeping its place', async () => {
        const { drop, server } = await render(
          {
            ...GROUPED_MINE,
            'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&assignee=me&limit=1': page([]),
          },
          { url: '/?assignee=me' },
        );
        await drop('FLT-1', 'epic:FLT-212', 0, 0, false, { whole: true });
        expect(orders(server)).toEqual([{ keys: ['FLT-1'], sprint: null, parent: 'FLT-212' }]);
        expect(toast()?.text).toBe('FLT-1 joined Depot handover, at its place in your order.');
      });

      it('a drop between two shown rows of another epic’s group joins above the shown row below', async () => {
        const { drop, server } = await render(
          {
            ...GROUPED_MINE,
            'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&assignee=me&limit=20': page([
              backlogItem('FLT-3', { parent: HANDOVER }),
              backlogItem('FLT-4', { parent: HANDOVER }),
            ]),
          },
          { url: '/?assignee=me' },
        );
        await drop('FLT-1', 'epic:FLT-212', 1, 0, false, {
          whole: false,
          above: 'FLT-3',
          below: 'FLT-4',
        });
        expect(orders(server)).toEqual([
          { keys: ['FLT-1'], sprint: null, before: 'FLT-4', parent: 'FLT-212' },
        ]);
        expect(toast()?.text).toBe('FLT-1 joined Depot handover, above FLT-4.');
      });

      it('a sprint’s row into its own group showing no row keeps its place, and says so', async () => {
        const { drop, server } = await render(
          {
            ...GROUPED_MINE,
            [MINE_15]: page([backlogItem('FLT-9', { parent: HANDOVER })]),
            'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&assignee=me&limit=1': page([]),
          },
          { url: '/?assignee=me' },
        );
        await drop('FLT-9', 'epic:FLT-212', 0, 0, false, { whole: false });
        expect(orders(server)).toEqual([{ keys: ['FLT-9'], sprint: null }]);
        expect(toast()?.text).toBe('Moved FLT-9 to the backlog, at its place in your order.');
      });

      it('Undo of a group’s only row shown, dragged into a sprint, names the group it went back to', async () => {
        const { drop, fixture } = await render(
          {
            ...GROUPED_MINE,
            'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&assignee=me&limit=20': page([
              backlogItem('FLT-1', { parent: OFFLINE }),
            ]),
            'POST /projects/FLT/undo': ok({
              key: 'FLT-1',
              status: FLEET.statuses[0],
              resolution: null,
              sprint: null,
              parent: OFFLINE,
              lastChange: null,
              version: 2,
            }),
          },
          { url: '/?assignee=me' },
        );
        await drop('FLT-1', 15, 0, 0, false, { whole: false });
        expect(toast()?.text).toBe('Moved FLT-1 to Sprint 15, at its bottom.');
        toast()?.action?.run();
        await fixture.whenStable();
        expect(toast()?.text).toBe(
          'Moved FLT-1 back to Driver app works offline in tunnels and car parks.',
        );
      });

      it('offers only the groups shown in Move to under an Epic filter', async () => {
        const { fixture, row } = await render(
          {
            'GET /projects/FLT/epics?limit=20&epic=FLT-180': ok({
              items: [EPICS.items[0]],
              nextCursor: null,
            }),
            'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([
              backlogItem('FLT-1', { parent: OFFLINE }),
            ]),
            'GET /projects/FLT/issues?sprint=15&epic=FLT-180&limit=100': page([]),
          },
          { url: '/?epic=FLT-180' },
        );
        row('FLT-1')?.querySelector<HTMLButtonElement>('app-backlog-handle button')?.click();
        await fixture.whenStable();
        const items = [
          ...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
        ].map((item) => words(item));
        expect(items).toEqual(['Sprint 14 · active', 'Sprint 15']);
      });
    });

    it('a created issue the filter hides is named in the issue list’s toast, and no row is added', async () => {
      one();
      const created = fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000999',
        key: 'FLT-284',
        title: 'Dark map style',
      });
      const { add, keys } = await render(
        { ...FILTERED, 'POST /projects/FLT/issues': { status: 201, body: created } },
        { url: '/?assignee=me' },
      );
      await add('Dark map style');
      expect(toast()).toEqual({
        text: 'Created FLT-284. It is hidden by your filters.',
        tone: 'done',
        link: ['/issues', 'FLT-284'],
      });
      expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-531']);
    });

    it('a created issue placed into the folded active sprint is hidden only when the filter hides it, never because the sprint shows no row', async () => {
      one();
      const mine = fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000998',
        key: 'FLT-291',
        title: 'Route stability probe',
        assignee: { id: ANNA.user.id, name: 'Anna K.', image: null },
      });
      const { fixture } = await render(
        { ...FILTERED, 'POST /projects/FLT/issues': { status: 201, body: mine } },
        { url: '/?assignee=me' },
      );
      const page = fixture.componentInstance as unknown as {
        submit(body: { title: string }): Promise<unknown>;
        created(outcome: {
          key: string;
          sprint: number | null;
          sprintFailed: string | null;
        }): Promise<void>;
      };
      // The dialog creates, places the issue into the sprint, then tells the page.
      await page.submit({ title: 'Route stability probe' });
      await page.created({ key: 'FLT-291', sprint: 14, sprintFailed: null });
      expect(toast()?.text).toBe('Created FLT-291.');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const theirs = fleetIssue({ key: 'FLT-292', title: 'Route stability probe' });
      const hides = await render(
        { ...FILTERED, 'POST /projects/FLT/issues': { status: 201, body: theirs } },
        { url: '/?assignee=me' },
      );
      const other = hides.fixture.componentInstance as unknown as typeof page;
      await other.submit({ title: 'Route stability probe' });
      await other.created({ key: 'FLT-292', sprint: 14, sprintFailed: null });
      expect(toast()?.text).toBe('Created FLT-292. It is hidden by your filters.');
    });

    // Files D review minor 11: in-app Back while the backlog read itself again after a create into a sprint dropped the toast.
    it('says “Created …” when the page went while it read itself again after a create into a sprint', async () => {
      const { fixture } = await render(FILTERED, { url: '/?assignee=me' });
      const page = fixture.componentInstance as unknown as {
        created(outcome: NewIssueCreated): Promise<void>;
      };
      let answer!: () => void;
      const read = new Promise<void>((done) => (answer = done));
      const store = fixture.debugElement.injector.get(BacklogStore);
      vi.spyOn(store, 'refresh').mockReturnValue(read);
      const said = page.created({
        key: 'FLT-293',
        sprint: 14,
        sprintFailed: null,
        another: false,
        notAdded: 0,
      });
      fixture.destroy();
      answer();
      await said;
      expect([toast()?.text, toast()?.link]).toEqual(['Created FLT-293.', ['/issues', 'FLT-293']]);
    });
  });
});

// Issue preview plan, task 4a.1: the backlog opens the pane, and any pick-up closes it.
describe('BacklogPage with the issue preview', () => {
  beforeEach(() => localStorage.setItem('wilco:backlog:view', 'one'));
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });
  const SPRINT_15 = {
    'GET /projects/FLT/issues?sprint=15&limit=100': page([
      backlogItem('FLT-540'),
      backlogItem('FLT-541'),
    ]),
    'POST /projects/FLT/order': PLACED,
  };
  const toast = () => TestBed.inject(ToastService).current();
  const MOVE = '019a0000-0000-7000-8000-00000000b001';
  const link = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLAnchorElement>(`a[data-peek="${key}"]`)!;
  const click = (target: Element) =>
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  const key = (target: Element, letter: string) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: letter, bubbles: true, cancelable: true }),
    );
  interface Previewing {
    paneKey(): string | null;
    dragHooks(): { lifted(card: IssueListItem): void };
    dropped(drop: DragDrop<IssueListItem, ListId>): void;
    patch(issue: unknown): void;
    closedPane(changed: boolean): Promise<void>;
    change(change: { filters: unknown; push: boolean }): void;
  }

  it('opens the pane on a plain click on a row of the backlog or a sprint, marks the previewed row, and keeps peek in a filter change', async () => {
    const { fixture, el, router, row } = await render(SPRINT_15);
    click(link(el, 'FLT-529'));
    await fixture.whenStable();
    const opened = router.url;
    click(link(el, 'FLT-540'));
    await fixture.whenStable();
    const walked = [
      router.url,
      row('FLT-540')?.classList.contains('open'),
      link(el, 'FLT-540').getAttribute('aria-current'),
      row('FLT-529')?.classList.contains('open'),
    ];
    (fixture.componentInstance as unknown as Previewing).change({
      filters: { ...NO_FILTERS, assignee: ['me'] },
      push: true,
    });
    await fixture.whenStable();
    expect([opened, walked, router.url]).toEqual([
      '/?peek=FLT-529',
      ['/?peek=FLT-540', true, 'true', false],
      '/?assignee=me&peek=FLT-540',
    ]);
  });

  // For you plan, tasks 5.2 and 5.3: the foot line on the rows, N and Next for you.
  it('says what needs the person under a row’s title, and goes there with N in the page’s order, in the pane when it is open, then says nothing else does', async () => {
    const { fixture, el, router } = await render({
      ...SPRINT_15,
      'GET /me/for-you?project=FLT': ok({
        readAt: '2026-11-30T09:00:00.000Z',
        look: null,
        needs: ['FLT-541', 'FLT-529', 'FLT-999'].map((key) =>
          fyItem(key, key, [fyAct('mentioned', FY_PIOTR, '2026-11-27T08:15:00.000Z')]),
        ),
        follow: [],
        older: { needs: false, follow: false },
      }),
      // The pane draws each issue with a link to FLT-999, which needs the person but no list here draws: the pane's own links are not the page's order.
      ...Object.fromEntries(
        ['FLT-541', 'FLT-529'].flatMap((each, n) => [
          [
            `GET /issues/${each}`,
            ok(fleetIssue({ id: `019aa0c0-0000-7000-8000-00000000052${n}`, key: each })),
          ],
          [`GET /issues/${each}/activity`, ok({ items: [], nextCursor: null })],
          [`GET /issues/${each}/links`, ok({ items: [issueLink('FLT-999', 'relates')] })],
        ]),
      ),
    });
    const order = [...el.querySelectorAll<HTMLElement>('a[data-peek]')]
      .map((each) => each.dataset['peek'] ?? '')
      .filter((each) => each === 'FLT-529' || each === 'FLT-541');
    const [first = '', second = ''] = order;
    expect(
      link(el, 'FLT-529').closest('li')?.querySelector('app-foot-line')?.textContent,
    ).toContain('Mentioned you');
    expect(link(el, 'FLT-530').closest('li')?.querySelector('app-foot-line')).toBeNull();
    // A field keeps its letters (WCAG 2.2 SC 2.1.4): N typed there moves nothing and says nothing.
    const typing = el.appendChild(document.createElement('input'));
    typing.focus();
    typing.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    await fixture.whenStable();
    expect([document.activeElement === typing, TestBed.inject(ToastService).current()]).toEqual([
      true,
      null,
    ]);
    typing.remove();
    key(document.body, 'n');
    expect(document.activeElement).toBe(link(el, first));
    // With the pane open on the first, N opens the second in it.
    click(link(el, first));
    await fixture.whenStable();
    const tick = fakeClock(fixture);
    key(link(el, first), 'n');
    await tick(0);
    expect(router.url).toBe(`/?peek=${second}`);
    key(link(el, second), 'n');
    await tick(0);
    expect([router.url, toast()?.text, toast()?.link]).toEqual([
      `/?peek=${second}`,
      'Nothing else needs you here.',
      ['/for-you'],
    ]);
    const verb = TestBed.inject(CommandRegistry)
      .page()?.()
      .verbs.find((each) => each.id === 'next-for-you');
    expect([verb?.label, verb?.keys]).toEqual(['Next for you', 'N']);
  });

  it('walks with J and K within the list the issue is in, and says the edge by the list’s name', async () => {
    const { fixture, el, router } = await render(SPRINT_15, { url: '/?peek=FLT-529' });
    const tick = fakeClock(fixture);
    link(el, 'FLT-529').focus();
    key(link(el, 'FLT-529'), 'j');
    await tick(0);
    const walked = [router.url, document.activeElement === link(el, 'FLT-530')];
    key(link(el, 'FLT-530'), 'j');
    await tick(100);
    expect([walked, announced()]).toEqual([
      ['/?peek=FLT-530', true],
      'FLT-530 is the last issue in the backlog.',
    ]);
  });

  it('says the edge of a sprint by its name', async () => {
    const { fixture, el, router } = await render(SPRINT_15, { url: '/?peek=FLT-541' });
    const tick = fakeClock(fixture);
    link(el, 'FLT-541').focus();
    key(link(el, 'FLT-541'), 'k');
    await tick(0);
    const walked = router.url;
    key(link(el, 'FLT-540'), 'k');
    await tick(100);
    expect([walked, announced()]).toEqual([
      '/?peek=FLT-540',
      'FLT-540 is the first issue in Sprint 15.',
    ]);
  });

  it('closes the pane at once on a row’s pick-up, and the drop’s toast with Undo waits for the close’s navigation (design calls 43, 44)', async () => {
    const { fixture, router } = await render(
      { ...SPRINT_15, 'POST /projects/FLT/order': ok({ issues: [], move: MOVE }) },
      { url: '/?peek=FLT-529' },
    );
    const view = fixture.componentInstance as unknown as Previewing;
    view.dragHooks().lifted(backlogItem('FLT-529'));
    const lifted = [view.paneKey(), router.url];
    view.dropped({
      card: backlogItem('FLT-529'),
      to: 15,
      index: 0,
      within: false,
      previousIndex: 0,
      outside: false,
    });
    const beforeClose = toast();
    await fixture.whenStable();
    expect([lifted, beforeClose, router.url, toast()?.text, toast()?.action?.label]).toEqual([
      [null, '/?peek=FLT-529'],
      null,
      '/',
      'Moved FLT-529 to Sprint 15.',
      'Undo',
    ]);
  });

  it('closes the pane before a keyboard move (Alt+Arrow), which then moves as before', async () => {
    const { router, press, posts } = await render(SPRINT_15, { url: '/?peek=FLT-529' });
    await press('FLT-530', 'ArrowUp');
    expect([router.url, posts().map((call) => call.path)]).toEqual(['/', ['/projects/FLT/order']]);
  });

  it('patches a row from the pane’s change, and reads the lists again when a pane that changed something closes', async () => {
    const { fixture, server, row, text, router } = await render(SPRINT_15, {
      url: '/?peek=FLT-529',
    });
    const view = fixture.componentInstance as unknown as Previewing;
    view.patch(
      fleetIssue({
        id: backlogItem('FLT-529').id,
        key: 'FLT-529',
        title: 'Sync stalls after a clock change',
      }),
    );
    fixture.detectChanges();
    const patched = text(row('FLT-529'));
    const reads = () => server.calls.filter((call) => call.path === BACKLOG.slice(4)).length;
    const before = reads();
    await view.closedPane(false);
    // A pane opened again meanwhile reads when it closes, not now.
    await view.closedPane(true);
    const unchanged = reads();
    await router.navigateByUrl('/');
    await view.closedPane(true);
    await fixture.whenStable();
    expect([patched?.includes('Sync stalls after a clock change'), unchanged, reads()]).toEqual([
      true,
      before,
      before + 1,
    ]);
  });

  // Review of 4a: as on the issue list, the read after a close keeps focus on the row, or takes it to the heading when the row went to another list; never the body.
  it('keeps focus on the origin row through the read after a close, and takes it to the heading when the row went to another sprint', async () => {
    const { fixture, el, router, keys } = await render(
      {
        ...SPRINT_15,
        [BACKLOG]: [
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
          page([backlogItem('FLT-529'), backlogItem('FLT-530')]),
          page([backlogItem('FLT-530')]),
        ],
        'GET /projects/FLT/issues?sprint=15&limit=100': [
          page([backlogItem('FLT-540'), backlogItem('FLT-541')]),
          page([backlogItem('FLT-540'), backlogItem('FLT-541')]),
          page([backlogItem('FLT-529'), backlogItem('FLT-540'), backlogItem('FLT-541')]),
        ],
      },
      { url: '/?peek=FLT-529' },
    );
    const view = fixture.componentInstance as unknown as Previewing;
    await router.navigateByUrl('/');
    (document.activeElement as HTMLElement | null)?.blur();
    await view.closedPane(true);
    await fixture.whenStable();
    const kept = document.activeElement === link(el, 'FLT-529');
    await router.navigateByUrl('/?peek=FLT-529');
    await fixture.whenStable();
    await router.navigateByUrl('/');
    (document.activeElement as HTMLElement | null)?.blur();
    await view.closedPane(true);
    await fixture.whenStable();
    expect([kept, keys('Sprint 15'), document.activeElement?.tagName]).toEqual([
      true,
      ['FLT-529', 'FLT-540', 'FLT-541'],
      'H1',
    ]);
  });
});

// A project with sprints switched off (sprints switch design, "Off means sprints show nowhere"): Depot floor's backlog as Fleet's, without sprints. The API answers no sprint and lists every open issue under `sprint=backlog`, those of a hidden planned sprint too.
describe('BacklogPage, sprints off', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });
  const OFF: Record<string, Reply | readonly Reply[]> = {
    'GET /projects/FLT': ok({ ...FLEET, sprints: false }),
    'GET /projects/FLT/sprints': ok({
      today: '2026-11-21',
      sprints: [],
      lastEnded: null,
      ended: [],
    }),
    [BACKLOG]: page([
      backlogItem('FLT-529', { title: 'Sync stalls when the device clock changes' }),
      // In Sprint 15 before the switch: listed with the rest.
      backlogItem('FLT-540', { title: 'Gate 3 camera' }),
    ]),
  };

  it('draws one pane, no Sprints column and no sprint words, listing every open issue', async () => {
    localStorage.setItem('wilco:backlog:view', 'one');
    const { el, text, keys, server } = await render(OFF);
    expect([...el.querySelectorAll('h2')].map(text)).toEqual(['Backlog']);
    expect(el.querySelectorAll('section.pane')).toHaveLength(1);
    expect(el.querySelector('.panes')?.classList.contains('alone')).toBe(true);
    expect(el.querySelector('app-sprint-card, .no-sprint, #wl-sprints-pane, a.skip')).toBeNull();
    expect(keys('Backlog')).toEqual(['FLT-529', 'FLT-540']);
    expect(server.calls.map((call) => call.path).filter((path) => /sprint=\d/.test(path))).toEqual(
      [],
    );
    expect(text(el)).not.toMatch(/sprint/i);
  });

  it('heads the grouped view "By epic", never "Not in a sprint"', async () => {
    localStorage.setItem('wilco:backlog:view', 'grouped');
    const { el, text } = await render({
      ...OFF,
      'GET /projects/FLT/epics?limit=20': ok(EPICS),
      'GET /projects/FLT/issues?sprint=backlog&epic=FLT-180&limit=20': page([
        backlogItem('FLT-1', { parent: OFFLINE }),
      ]),
      'GET /projects/FLT/issues?sprint=backlog&epic=FLT-212&limit=20': page([]),
      'GET /projects/FLT/issues?sprint=backlog&epic=none&limit=50': page([backlogItem('FLT-6')]),
    });
    expect(text(el.querySelector('#wl-backlog-pane'))).toBe('By epic');
    expect(text(el)).not.toMatch(/sprint/i);
  });

  it('offers no sprint verb in the command menu', async () => {
    localStorage.setItem('wilco:backlog:view', 'one');
    await render(OFF);
    const verbs = TestBed.inject(CommandRegistry).page()?.().verbs ?? [];
    expect(verbs.map((verb) => verb.id).filter((id) => /sprint/.test(id))).toEqual([]);
  });
});

describe('BacklogPage, on the Ideas board', () => {
  afterEach(() => vi.restoreAllMocks());

  it('leads to the organisation’s list under its own key in place of its own address, before asking for anything (Ideas per project design, "Workspace › Ideas")', async () => {
    const server = fakeServer({});
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: SessionClient,
          useValue: {
            me: () =>
              Promise.resolve({
                ...ANNA,
                ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
              }),
          },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/projects/IDEA/backlog');
    const fixture = TestBed.createComponent(BacklogPage);
    setRoute('params', { key: 'IDEA' });
    await fixture.whenStable();
    expect([router.url, server.calls.map((call) => call.path)]).toEqual([
      '/projects/IDEA/ideas',
      [],
    ]);
  });

  it('leads a project’s own Ideas’ backlog to its project’s Ideas, before asking for anything (Ideas per project design)', async () => {
    const server = fakeServer({});
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: SessionClient,
          useValue: {
            me: () =>
              Promise.resolve({
                ...ANNA,
                ideasBoards: [
                  {
                    key: 'DSPI',
                    parentKey: 'DSP',
                    name: 'Dispatch',
                    onBoard: true,
                    archived: false,
                  },
                ],
              }),
          },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/projects/DSPI/backlog');
    const fixture = TestBed.createComponent(BacklogPage);
    setRoute('params', { key: 'DSPI' });
    await fixture.whenStable();
    expect([router.url, server.calls.map((call) => call.path)]).toEqual([
      '/projects/DSP/ideas',
      [],
    ]);
  });
});

describe('BacklogPage, a saved view open', () => {
  const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
  const BUGS = {
    id: '019aa0c0-0000-7000-8000-000000000203',
    page: 'backlog',
    name: 'Bugs not planned',
    query: 'assignee=me',
    position: 0,
    version: 1,
    createdBy: maja,
    updatedBy: maja,
    updatedAt: '2026-11-27T09:00:00.000Z',
  };
  const MINE: Record<string, Reply | readonly Reply[]> = {
    'GET /projects/FLT/views': ok([BUGS]),
    'GET /projects/FLT/issues?sprint=backlog&assignee=me': page([backlogItem('FLT-529')]),
    'GET /projects/FLT/issues?sprint=15&assignee=me&limit=100': page([]),
    'GET /projects/FLT/issues?sprint=14&assignee=me&limit=100': page([]),
  };
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('names the view as the heading after its page, in the title row, and puts its part under the Showing line', async () => {
    localStorage.setItem('wilco:backlog:view', 'one');
    const { el } = await render(MINE, { url: `/?assignee=me&view=${BUGS.id}` });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Bugs not planned');
    expect(words(el.querySelector('app-page-header .row'))).toMatch(/^Backlog›Bugs not planned/);
    expect(el.querySelector('[appTitleCrumb] a')?.getAttribute('href')).toBe(
      '/projects/FLT/backlog',
    );
    expect(el.querySelector('app-backlog-filters app-view-line')).not.toBeNull();
    // The grouping and the folds stay the person's, in the browser.
    expect(localStorage.getItem('wilco:backlog:view')).toBe('one');
  });

  it('carries the view through a filter change, says it changed, and Clear filters leaves it', async () => {
    localStorage.setItem('wilco:backlog:view', 'one');
    const { el, fixture, router } = await render(
      {
        ...MINE,
        'GET /projects/FLT/issues?sprint=backlog&type=Bug&assignee=me': page([]),
        'GET /projects/FLT/issues?sprint=15&type=Bug&assignee=me&limit=100': page([]),
        'GET /projects/FLT/issues?sprint=14&type=Bug&assignee=me&limit=100': page([]),
      },
      { url: `/?assignee=me&view=${BUGS.id}` },
    );
    const page$ = fixture.componentInstance as unknown as {
      change(change: { filters: unknown; push: boolean }): void;
      clear(): Promise<void>;
    };
    page$.change({ filters: { ...NO_FILTERS, type: ['Bug'], assignee: ['me'] }, push: true });
    await fixture.whenStable();
    expect(router.url).toBe(`/?type=Bug&assignee=me&view=${BUGS.id}`);
    expect(words(el.querySelector('app-view-line'))).toBe(
      'Bugs not planned changed, for you until it is saved. Save for everyone Save as a new view Reset',
    );
    await page$.clear();
    await fixture.whenStable();
    expect(router.url).toBe('/');
  });

  it('offers Save as a view on a filtered backlog with no view, and changes nothing else', async () => {
    localStorage.setItem('wilco:backlog:view', 'one');
    const { el } = await render(MINE, { url: '/?assignee=me' });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Backlog');
    expect(el.querySelector('[appTitleCrumb]')).toBeNull();
    expect(words(el.querySelector('app-view-line'))).toBe('Save as a viewV');
  });
});
