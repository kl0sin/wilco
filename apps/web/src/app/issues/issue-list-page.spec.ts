import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { CommandRegistry } from '../commands/command-registry';
import { ToastService } from '../toasts/toast.service';
import type { NewIssueCreated } from './new-issue';
import { ForYouClient } from '../session/for-you.client';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { fakeLive } from '../live/testing';
import { ANNA } from '../session/testing';
import { list as tokenList, token as liveToken } from '../connect/testing';
import { fakeClock } from '../ui/atoms/testing';
import { IssueListPage } from './issue-list-page';
import {
  FLEET,
  createInDialog,
  dialogClosed,
  fleetIssue,
  listItem,
  newIssueDialog,
  NEW_ISSUE_VERB,
  offeredNewIssue,
  SPRINTS,
  status,
  type,
} from './testing';
import { setRoute } from '../../route-testing';

const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const loop = listItem(
  fleetIssue({ priority: 'high', size: 'M', assignee: PIOTR_REF, status: status('In progress') }),
);
const token = listItem(
  fleetIssue({
    id: '019aa0c0-0000-7000-8000-000000000501',
    key: 'FLT-450',
    title: 'Token expiry on a cold start',
    status: status('Done'),
  }),
);
const crew = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000502',
  key: 'FLT-451',
  title: 'Crew switcher in the header',
  type: type('Task'),
});
const page = (items: IssueListItem[], nextCursor: string | null = null): Reply => ({
  status: 200,
  body: { items, nextCursor },
});

const TWO = { ...FLEET, id: '019aa0c0-0000-7000-8000-000000000110', key: 'TWO', name: 'Two' };
const ferry = listItem(
  fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000601', key: 'TWO-7', title: 'Ferry times' }),
);
const dock = listItem(
  fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000602', key: 'TWO-8', title: 'Dock lights' }),
);
const twoRoutes = {
  'GET /projects/TWO': { status: 200, body: TWO },
  'GET /projects/TWO/issues': page([ferry], 'c3t'),
  'GET /projects/TWO/issues?cursor=c3t': page([dock]),
};

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  {
    held = {},
    settle = true,
    url,
  }: { held?: Record<string, Promise<void>>; settle?: boolean; url?: string } = {},
) {
  const server = fakeServer({ 'GET /projects/FLT': { status: 200, body: FLEET }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  if (url !== undefined) await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(IssueListPage);
  setRoute('params', { key: 'FLT' });
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  /** The page's New issue button: null where the person may not create issues. */
  const field = () => el.querySelector<HTMLButtonElement>('app-new-issue-button button');
  /** The open dialog's Title; null once it closed. */
  const title = () =>
    document.querySelector<HTMLTextAreaElement>('app-new-issue-dialog textarea.title');
  /** Each row's text as a screen reader meets it: what is aria-hidden (the key column's sizer, a face its sentence names) left out. */
  const rows = () =>
    [...el.querySelectorAll('ul[aria-label="Issues"] > li')].map((row) => {
      const copy = row.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
      return copy.textContent?.replace(/\s+/g, ' ').trim();
    });
  const press = async (text: string) => createInDialog(await newIssueDialog(fixture), text);
  /** Creates through the dialog and waits for the answer and, when it created, the dialog's fall. */
  const add = async (text: string) => {
    await press(text);
    await fixture.whenStable();
    if (!document.querySelector('app-new-issue-dialog .closing')) return;
    await dialogClosed();
    await fixture.whenStable();
  };
  const said = () => TestBed.inject(ToastService).message();
  const more = () =>
    [...el.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Show more');
  /** Switches to TWO and waits until it shows, while other answers may still be held. */
  const toTwo = async () => {
    setRoute('params', { key: 'TWO' });
    await vi.waitFor(() => expect(el.textContent).toContain('TWO-7'));
  };
  const posts = () =>
    server.calls
      .filter((call) => call.method === 'POST')
      .map((call) => call.body as { id: string; title: string });
  const issueGets = () =>
    server.calls
      .filter((call) => call.method === 'GET' && call.path.startsWith('/projects/FLT/issues'))
      .map((call) => call.path);
  return { fixture, el, field, title, rows, press, add, said, more, toTwo, posts, issueGets };
}

describe('IssueListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reads the rows again when a nudge names the project, and a new issue appears without a reload or a word (live updates design)', async () => {
    const { fixture, el, issueGets } = await render({
      'GET /projects/FLT/issues': [page([loop]), page([listItem(crew), loop])],
    });
    await fakeLive().tell({ project: 'TWO', keys: ['TWO-7'] });
    expect(issueGets()).toHaveLength(1);
    await fakeLive().tell({ project: 'FLT', keys: ['FLT-451'] });
    await fixture.whenStable();
    expect(issueGets()).toHaveLength(2);
    expect(
      [...el.querySelectorAll('li[data-key]')].map((row) => row.getAttribute('data-key')),
    ).toEqual(['FLT-451', loop.key]);
    expect(TestBed.inject(ToastService).message()).toBeNull();
  });

  it('says in the created toast how many of the dialog’s files were not added', async () => {
    const { fixture } = await render({});
    await (
      fixture.componentInstance as unknown as {
        created(outcome: NewIssueCreated): Promise<void> | void;
      }
    ).created({ key: 'FLT-7', sprint: null, sprintFailed: null, another: false, notAdded: 2 });
    expect(TestBed.inject(ToastService).current()?.text).toBe(
      'Created FLT-7. 2 files were not added.',
    );
  });

  it('shows one row per issue with its type, key, title, status, priority, size and assignee', async () => {
    const { el, rows } = await render({ 'GET /projects/FLT/issues': page([loop, token]) });
    // The view's name, not the project's: the sidebar names the project (design 2026-11-23, rule 4).
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Issues');
    expect(rows()).toEqual([
      'FLT-449 Sign-in loop with single sign-on In progress M Assigned to Piotr',
      'FLT-450 Token expiry on a cold start Done',
    ]);
    const [first, second] = [...el.querySelectorAll('ul[aria-label="Issues"] > li')];
    expect(first?.querySelector('a')?.getAttribute('href')).toBe('/issues/FLT-449');
    expect(
      ['[aria-label="Bug"]', '[aria-label="High priority"]', 'app-face[aria-label="Piotr"]'].map(
        (selector) => first?.querySelector(selector) !== null,
      ),
    ).toEqual([true, true, true]);
    // Every priority has its glyph in a row now (wave C list frames 01 and 02), Medium included.
    expect(second?.querySelector('[aria-label="Medium priority"]')).not.toBeNull();
  });
  it('stands the first issue on the stage: the tile, the words, New issue in ink with C, the prompt to copy and the way to add people', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT/issues': page([]),
      'GET /tokens': tokenList(liveToken('01')),
    });
    const empty = el.querySelector('app-empty-state');
    const words = (node: Element | null | undefined) =>
      node?.textContent?.replace(/\s+/g, ' ').trim();
    expect([
      empty?.hasAttribute('data-fill'),
      empty?.querySelectorAll('app-beacon-backdrop circle.pulse').length,
      empty?.querySelector('app-project-tile') !== null,
      words(empty?.querySelector('h2')),
      words(empty?.querySelector('.wl-lead')),
      [...(empty?.querySelectorAll('.go > *') ?? [])].map(words),
      empty?.querySelector('.go button')?.className.includes('ink'),
      words(empty?.querySelector('.also')),
      words(empty?.querySelector('app-ask-row .q')),
      empty?.querySelector('.link a')?.getAttribute('href'),
      el.querySelector('ul[aria-label="Issues"]'),
    ]).toEqual([
      true,
      6,
      true,
      'Start with the first issue',
      'Write down the first bug or task for Fleet. Everyone in the project sees it here.',
      ['New issue', 'or press C anywhere'],
      true,
      'Or ask your assistant',
      '“Plan the first issues of Fleet with me”',
      '/projects/FLT/members',
      null,
    ]);
    // The stage's New issue is the header's: it opens the one dialog, and Escape gives focus back to the stage's button.
    const stageNew = empty?.querySelector<HTMLButtonElement>('.go button');
    stageNew?.click();
    const dialog = await newIssueDialog(fixture);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await dialogClosed();
    expect(document.activeElement).toBe(stageNew);
  });
  it('offers to connect an assistant on the stage when none is connected (a revoked one is not)', async () => {
    const { el } = await render({
      'GET /projects/FLT/issues': page([]),
      'GET /tokens': tokenList(liveToken('01', { revokedAt: '2026-11-19T11:00:00.000Z' })),
    });
    // The prompt stays in the same cell, hidden, so the place keeps the taller way's height.
    expect([
      [...el.querySelectorAll('app-start-ways .way:not(.off) > *')].map((node) =>
        node.textContent?.trim(),
      ),
      el.querySelector('app-start-ways .way.off app-ask-row') !== null,
    ]).toEqual([['Work from your assistant', 'Connect your assistant'], true]);
  });
  it('keeps no place for the assistant on the stage when its list cannot be read', async () => {
    const { el } = await render({
      'GET /projects/FLT/issues': page([]),
      'GET /tokens': { status: 500, body: '' },
    });
    expect([
      el.querySelector('app-start-ways .go') !== null,
      el.querySelector('app-start-ways .assist'),
    ]).toEqual([true, null]);
  });
  it("keeps one header, the view's name, while loading, failed and ready, with no project tile", async () => {
    const late = gate();
    const { el, fixture } = await render(
      { 'GET /projects/FLT/issues': [{ status: 500, body: '' }, page([loop])] },
      { held: { 'GET /projects/FLT': late.promise }, settle: false },
    );
    const h1 = el.querySelector('app-page-header h1');
    expect([h1?.textContent?.trim(), el.querySelectorAll('h1').length]).toEqual(['Issues', 1]);
    expect(el.querySelector('app-page-state .wl-list')?.getAttribute('aria-hidden')).toBe('true');
    late.open();
    await fixture.whenStable();
    expect([
      el.querySelector('app-page-header h1') === h1,
      el.querySelectorAll('h1').length,
    ]).toEqual([true, 1]);
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again')?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('app-page-header h1') === h1,
      h1?.textContent?.trim(),
      el.querySelector('app-project-tile'),
      el.querySelector('app-page-header [filters] app-filter-bar') !== null,
    ]).toEqual([true, 'Issues', null, true]);
  });
  it('puts focus on the first row that arrived when Show more goes away while it had focus', async () => {
    const { el, fixture, more } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': page([token]),
    });
    more()?.focus();
    more()?.click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        el.querySelector('ul[aria-label="Issues"] > li:nth-child(2) a'),
      ),
    );
  });
  it('offers the next page', async () => {
    const { el, fixture, rows } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': page([token]),
    });
    const more = () =>
      [...el.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Show more',
      );
    more()?.click();
    await fixture.whenStable();
    expect([rows().length, more()]).toEqual([2, undefined]);
  });
  it('asks for the next page once, however often "Show more" is pressed', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': page([token]),
    });
    const more = [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Show more',
    );
    more?.click();
    more?.click();
    await fixture.whenStable();
    const fetches = vi.mocked(globalThis.fetch).mock.calls.map(([url]) => String(url));
    expect(fetches.filter((url) => url.endsWith('?cursor=b2s'))).toHaveLength(1);
  });
  it('adds an issue with Enter and shows it at once, in front of the done ones', async () => {
    const { el, title, rows, add, posts } = await render({
      'GET /projects/FLT/issues': page([loop, token]),
      'POST /projects/FLT/issues': { status: 201, body: crew },
    });
    await add('Crew switcher in the header');
    expect(posts()).toEqual([
      expect.objectContaining({
        id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/),
        title: 'Crew switcher in the header',
      }),
    ]);
    expect(rows()).toEqual([
      'FLT-449 Sign-in loop with single sign-on In progress M Assigned to Piotr',
      'FLT-451 Crew switcher in the header To do',
      'FLT-450 Token expiry on a cold start Done',
    ]);
    expect([title(), TestBed.inject(ToastService).current()]).toEqual([
      null,
      { text: 'Created FLT-451.', tone: 'done', link: ['/issues', 'FLT-451'] },
    ]);
    expect(el.querySelector('h1')).not.toBeNull();
  });
  it('sends one create when Enter is pressed again while the first is on its way', async () => {
    const { fixture, posts } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': { status: 201, body: crew },
    });
    const dialog = await newIssueDialog(fixture);
    createInDialog(dialog, 'Crew switcher in the header');
    createInDialog(dialog, 'Crew switcher in the header');
    await fixture.whenStable();
    expect(posts()).toHaveLength(1);
  });
  it('sends the same id again when the first try failed, and keeps the title', async () => {
    const { title, add, posts } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': ['offline', { status: 201, body: crew }],
    });
    await add('Crew switcher in the header');
    expect([
      document.querySelector('app-new-issue-dialog [role="alert"]')?.textContent?.trim(),
      title()?.value,
    ]).toEqual(['The issue was not created. Try again.', 'Crew switcher in the header']);
    await add('Crew switcher in the header');
    await add('Keyboard shortcuts on the board');
    const [first, second, third] = posts();
    expect(second?.id).toBe(first?.id);
    expect(third?.id).not.toBe(first?.id);
  });
  it.each([
    [page([]), 'Write down the first bug or task for Fleet.'],
    [{ status: 500, body: '' }, 'The issues could not be loaded.'],
  ] as const)('says when there is nothing to show', async (reply, sentence) => {
    expect((await render({ 'GET /projects/FLT/issues': reply })).el.textContent).toContain(
      sentence,
    );
  });
  it('says when the project is not there', async () => {
    const notFound = {
      status: 404,
      body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
    };
    const { el } = await render({
      'GET /projects/FLT': notFound,
      'GET /projects/FLT/issues': notFound,
    });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
  });
  it('shows the new project, not a late answer for the one it left', async () => {
    const late = gate();
    const { fixture, rows, toTwo } = await render(twoRoutes, {
      held: { 'GET /projects/FLT/issues': late.promise },
      settle: false,
    });
    await toTwo();
    late.open();
    await fixture.whenStable();
    expect(rows()).toEqual(['TWO-7 Ferry times To do']);
  });
  it('leaves a late next page of the old project out, and lets the new one page on', async () => {
    const late = gate();
    const { fixture, rows, more, toTwo } = await render(
      {
        'GET /projects/FLT/issues': page([loop], 'b2s'),
        'GET /projects/FLT/issues?cursor=b2s': page([token]),
        ...twoRoutes,
      },
      { held: { 'GET /projects/FLT/issues?cursor=b2s': late.promise } },
    );
    more()?.click();
    await toTwo();
    more()?.click();
    late.open();
    await fixture.whenStable();
    expect(rows()).toEqual(['TWO-7 Ferry times To do', 'TWO-8 Dock lights To do']);
  });
  it('keeps an add that answers after the switch out of the new project', async () => {
    const late = gate();
    const { fixture, rows, press, toTwo } = await render(
      {
        'GET /projects/FLT/issues': page([]),
        'POST /projects/FLT/issues': { status: 201, body: crew },
        ...twoRoutes,
        'GET /projects/TWO/issues': page([ferry]),
      },
      { held: { 'POST /projects/FLT/issues': late.promise } },
    );
    await press('Crew switcher in the header');
    await toTwo();
    late.open();
    await fixture.whenStable();
    expect(rows()).toEqual(['TWO-7 Ferry times To do']);
  });
  // What the page said about the last project leaves with the navigation: the toast service clears every toast on a completed navigation (toasts.spec.ts).
  it('sends a new id in another project, even for the title that failed', async () => {
    const { fixture, add, posts } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': 'offline',
      ...twoRoutes,
      'POST /projects/TWO/issues': 'offline',
    });
    await add('Keyboard shortcuts on the board');
    setRoute('params', { key: 'TWO' });
    await fixture.whenStable();
    await add('Keyboard shortcuts on the board');
    const [failed, again] = posts();
    expect(again?.id).not.toBe(failed?.id);
  });
  it('does not insert a new issue that belongs on a page not loaded yet', async () => {
    const { rows, add, said } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'POST /projects/FLT/issues': { status: 201, body: crew },
    });
    await add('Crew switcher in the header');
    expect([rows(), said()]).toEqual([
      ['FLT-449 Sign-in loop with single sign-on In progress M Assigned to Piotr'],
      'Created FLT-451.',
    ]);
  });
  it('does not show an issue twice when a repeated create answers with one already listed', async () => {
    const { rows, add } = await render({
      'GET /projects/FLT/issues': page([listItem(crew), token]),
      'POST /projects/FLT/issues': { status: 200, body: crew },
    });
    await add('Crew switcher in the header');
    expect(rows()).toEqual([
      'FLT-451 Crew switcher in the header To do',
      'FLT-450 Token expiry on a cold start Done',
    ]);
  });
  it('takes the error away once the retry worked', async () => {
    const { add, said } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': ['offline', { status: 201, body: crew }],
    });
    await add('Crew switcher in the header');
    await add('Crew switcher in the header');
    expect([document.querySelector('app-new-issue-dialog'), said()]).toEqual([
      null,
      'Created FLT-451.',
    ]);
  });
  it('does not invite a retry that cannot work', async () => {
    const { add } = await render({
      'GET /projects/FLT/issues': page([]),
      'POST /projects/FLT/issues': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
    });
    await add('Crew switcher in the header');
    expect(TestBed.inject(ToastService).message()).toBe(
      'Only people with access can add issues here.',
    );
  });
  it("offers New issue by the project's role, not the session's rules", async () => {
    // Anna's session rules allow creating issues; her role in this project does not.
    const { el, field } = await render({
      'GET /projects/FLT': { status: 200, body: { ...FLEET, role: 'Viewer' } },
      'GET /projects/FLT/issues': page([]),
    });
    // The lead of list frame 05 says who can add (the plan's "No issues yet." alone was redrawn).
    expect([
      field(),
      el.querySelector('app-empty-state h2')?.textContent?.trim(),
      el.querySelector('app-empty-state p')?.textContent?.trim(),
      el.querySelector('app-start-ways'),
      el.querySelectorAll('app-empty-state circle.pulse').length,
    ]).toEqual([
      null,
      'Nothing here yet',
      'Ask a project Admin or Member to add the first issue.',
      null,
      0,
    ]);
  });
  it('offers the command menu New issue with C while its button shows, opening the dialog with the typed title; none for a Viewer or in an archived project', async () => {
    const member = await render({ 'GET /projects/FLT/issues': page([loop]) });
    expect(offeredNewIssue()).toMatchObject(NEW_ISSUE_VERB);
    offeredNewIssue()?.open?.({ title: 'Gate log', returnTo: null });
    await vi.waitFor(() => expect(member.title()?.value).toBe('Gate log'));
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: ARCHIVED },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      await render({
        'GET /projects/FLT': { status: 200, body: project },
        'GET /projects/FLT/issues': page([loop]),
      });
      expect(offeredNewIssue()).toBeUndefined();
    }
  });
  it("takes the command menu's New issue request for its project once loaded, and opens the dialog with its title", async () => {
    const project = gate();
    const { fixture, title, posts } = await render(
      { 'GET /projects/FLT/issues': page([loop]) },
      { held: { 'GET /projects/FLT': project.promise }, settle: false },
    );
    const registry = TestBed.inject(CommandRegistry);
    registry.newIssueRequest.set({ projectKey: 'FLT', title: 'Gate log' });
    await new Promise((done) => setTimeout(done, 20));
    expect(registry.newIssueRequest()).not.toBeNull();
    project.open();
    await vi.waitFor(() => expect(title()?.value).toBe('Gate log'));
    expect(registry.newIssueRequest()).toBeNull();
    // The menu's Enter is held in the dialog it opened.
    title()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(posts()).toEqual([]);
  });

  // Minors round 5 m2: Issues hands its keys to the early C (`earlyNewIssue`), as Backlog and Board do.
  it('opens New issue for a C pressed while the project is still read, once its button is drawn', async () => {
    const project = gate();
    const { title } = await render(
      { 'GET /projects/FLT/issues': page([loop]) },
      { held: { 'GET /projects/FLT': project.promise }, settle: false },
    );
    const c = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    document.body.dispatchEvent(c);
    project.open();
    await vi.waitFor(() => expect(title()).not.toBeNull());
    expect(c.defaultPrevented).toBe(true);
  });

  it("leaves another project's request alone, and drops its own with no dialog for a Viewer", async () => {
    const { fixture } = await render({ 'GET /projects/FLT/issues': page([loop]) });
    const other = { projectKey: 'TWO', title: null };
    TestBed.inject(CommandRegistry).newIssueRequest.set(other);
    await fixture.whenStable();
    expect(TestBed.inject(CommandRegistry).newIssueRequest()).toBe(other);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const project = gate();
    const viewer = await render(
      {
        'GET /projects/FLT': { status: 200, body: { ...FLEET, role: 'Viewer' } },
        'GET /projects/FLT/issues': page([loop]),
      },
      { held: { 'GET /projects/FLT': project.promise }, settle: false },
    );
    const registry = TestBed.inject(CommandRegistry);
    registry.newIssueRequest.set({ projectKey: 'FLT', title: 'Gate log' });
    project.open();
    await viewer.fixture.whenStable();
    await new Promise((done) => setTimeout(done, 50));
    expect([registry.newIssueRequest(), viewer.title()]).toEqual([null, null]);
  });

  it('says a private project is private, and who sees it', async () => {
    const { el } = await render({ 'GET /projects/FLT/issues': page([]) });
    const lead = () =>
      el.querySelector('app-page-header .wl-lead')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(lead()).toBe('');
    TestBed.resetTestingModule();
    const secret = await render({
      'GET /projects/FLT': { status: 200, body: { ...FLEET, visibility: 'private' } },
      'GET /projects/FLT/issues': page([]),
    });
    expect(
      secret.el.querySelector('app-page-header .wl-lead')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Private. Visible to its members and to organisation Owners and Admins.');
  });
  it('closes the dialog and removes New issue after a 403 forbidden', async () => {
    const { el, add, field, fixture } = await render({
      'GET /projects/FLT': [
        { status: 200, body: FLEET },
        { status: 200, body: { ...FLEET, role: 'Viewer' } },
      ],
      'GET /projects/FLT/issues': page([loop]),
      'POST /projects/FLT/issues': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
    });
    field()?.focus();
    await add('Crew switcher in the header');
    await fixture.whenStable();
    // The page reads its project again before the dialog goes.
    await vi.waitFor(() =>
      expect([
        field(),
        TestBed.inject(ToastService).message(),
        document.activeElement,
        el.querySelectorAll('ul[aria-label="Issues"] > li').length,
      ]).toEqual([null, 'Only people with access can add issues here.', el.querySelector('h1'), 1]),
    );
  });
  const ARCHIVED = '2026-11-13T10:00:00.000Z';
  it('shows "Fleet is archived. It is read-only." and no New issue for an archived project', async () => {
    const { el, field } = await render({
      'GET /projects/FLT': {
        status: 200,
        body: { ...FLEET, role: 'Member', archivedAt: ARCHIVED },
      },
      'GET /projects/FLT/issues': page([loop]),
    });
    const banner = el.querySelector('app-banner [role="status"]');
    expect(banner?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Fleet is archived. It is read-only.',
    );
    // A Member reads the sentence alone; the page header comes after the banner.
    expect([field(), banner?.querySelector('a')]).toEqual([null, null]);
    expect(banner?.compareDocumentPosition(el.querySelector('h1')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
  it('links "Unarchive in settings" to the settings for an Admin', async () => {
    const { el, field } = await render({
      'GET /projects/FLT': { status: 200, body: { ...FLEET, archivedAt: ARCHIVED } },
      'GET /projects/FLT/issues': page([loop]),
    });
    const link = el.querySelector('app-banner a');
    expect([link?.textContent?.trim(), link?.getAttribute('href'), field()]).toEqual([
      'Unarchive in settings',
      '/projects/FLT/settings',
      null,
    ]);
  });
  it('reads the project again and says so when an add lost the race with archiving', async () => {
    const { el, add, field, fixture } = await render({
      'GET /projects/FLT': [
        { status: 200, body: FLEET },
        { status: 200, body: { ...FLEET, archivedAt: ARCHIVED } },
      ],
      'GET /projects/FLT/issues': page([loop]),
      'POST /projects/FLT/issues': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'This project is archived.' },
      },
    });
    field()?.focus();
    await add('Crew switcher in the header');
    await fixture.whenStable();
    // The page reads its project again before the dialog goes.
    await vi.waitFor(() =>
      expect([
        field(),
        TestBed.inject(ToastService).message(),
        !!el.querySelector('app-banner'),
        document.activeElement,
      ]).toEqual([null, 'This project is archived.', true, el.querySelector('h1')]),
    );
  });
  // Members and Settings moved from this header to the sidebar's project views, for every role (project-nav.spec.ts).
  it('says when the next page could not be loaded', async () => {
    const { fixture, more } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': { status: 500, body: '' },
    });
    more()?.click();
    await fixture.whenStable();
    expect(TestBed.inject(ToastService).message()).toBe(
      'More issues could not be loaded. Try again.',
    );
  });
  it('takes the error of "Show more" away once a retry worked', async () => {
    const { fixture, rows, more } = await render({
      'GET /projects/FLT/issues': page([loop], 'b2s'),
      'GET /projects/FLT/issues?cursor=b2s': [{ status: 500, body: '' }, page([token])],
    });
    more()?.click();
    await fixture.whenStable();
    more()?.click();
    await fixture.whenStable();
    expect([rows().length, TestBed.inject(ToastService).message()]).toEqual([2, null]);
  });
  it('has a heading and announces that it is loading', async () => {
    const late = gate();
    const { el, fixture } = await render(
      { 'GET /projects/FLT/issues': page([]) },
      { held: { 'GET /projects/FLT': late.promise }, settle: false },
    );
    expect([
      el.querySelector('h1')?.textContent?.trim(),
      el.querySelector('[role="status"]')?.textContent?.trim(),
    ]).toEqual(['Issues', 'Loading issues…']);
    late.open();
    await fixture.whenStable();
  });
  it('has a heading when the issues could not be loaded, and asks again on Try again', async () => {
    const { el, fixture, rows } = await render({
      'GET /projects/FLT/issues': [{ status: 500, body: '' }, page([listItem(fleetIssue())])],
    });
    expect([
      el.querySelector('h1')?.textContent?.trim(),
      el.querySelector('[role="alert"]')?.textContent?.trim(),
    ]).toEqual(['Issues', 'The issues could not be loaded.']);
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again')?.click();
    await fixture.whenStable();
    expect([el.querySelector('h1')?.textContent?.trim(), rows().length]).toEqual(['Issues', 1]);
  });
  it('keeps the failed state and focus on Try again while a retry runs, says a second failure again, and puts focus on the heading once it worked', async () => {
    const { el, fixture, rows } = await render({
      'GET /projects/FLT/issues': [
        { status: 500, body: '' },
        { status: 500, body: '' },
        page([listItem(fleetIssue())]),
      ],
    });
    const first = el.querySelector('[role="alert"]');
    const retry = el.querySelector('button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    retry.click();
    await fixture.whenStable();
    const second = el.querySelector('[role="alert"]');
    expect([
      second?.textContent?.trim(),
      second === first,
      el.querySelector('[role="status"]'),
      retry.isConnected,
      document.activeElement,
    ]).toEqual(['The issues could not be loaded.', false, null, true, retry]);
    retry.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect([el.querySelector('h1')?.textContent?.trim(), rows().length]).toEqual(['Issues', 1]);
  });
  it('fades the rows in only when the skeleton came into sight, and not again for the next project', async () => {
    const faded: (boolean | undefined)[] = [];
    const list = (el: HTMLElement) =>
      el.querySelector('ul[aria-label="Issues"]')?.classList.contains('wl-stagger');
    for (const animation of [null, 'wl-shimmer', 'wl-fade-in']) {
      TestBed.resetTestingModule();
      const late = gate();
      const { el, fixture, toTwo } = await render(
        { 'GET /projects/FLT/issues': page([loop]), ...twoRoutes },
        { held: { 'GET /projects/FLT/issues': late.promise }, settle: false },
      );
      // The skeleton's blocks start their delayed fade once --delay-busy has passed; the shimmer runs from the start.
      if (animation)
        el.querySelector('app-page-state .wl-skeleton')?.dispatchEvent(
          Object.assign(new Event('animationstart', { bubbles: true }), {
            animationName: animation,
          }),
        );
      late.open();
      await fixture.whenStable();
      faded.push(list(el));
      if (animation === 'wl-fade-in') {
        // Another project that answers at once arrives with the page, without a fade.
        await toTwo();
        await fixture.whenStable();
        faded.push(list(el));
      }
      vi.restoreAllMocks();
    }
    expect(faded).toEqual([false, false, true, false]);
  });
  // The quick-add's width rule, its live region and the waiting project tile left with them: the header is the view's name and New issue (design 2026-11-23).
});

describe('IssueListPage filters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.getElementById('wl-announcer')?.replaceChildren();
  });
  const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
  const summaryLine = (el: HTMLElement) =>
    el.querySelector('app-result-summary')?.textContent?.trim();
  const button = (el: HTMLElement, name: string) =>
    [...el.querySelectorAll('button')].find((each) => each.textContent?.trim() === name);
  const go = async (fixture: { whenStable(): Promise<unknown> }, url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  };

  it('opens with the filters of a pasted URL, asks once, and rewrites a malformed one with replaceUrl', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    const { issueGets, rows } = await render(
      { 'GET /projects/FLT/issues?status=In%20progress&type=Bug': page([loop]) },
      { url: '/?type=Bug&priority=urgent&status=In%20progress&colour=red&type=bug' },
    );
    expect(rows()).toHaveLength(1);
    expect(issueGets()).toEqual(['/projects/FLT/issues?status=In%20progress&type=Bug']);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0]?.[1]).toMatchObject({
      queryParams: { text: null, status: ['In progress'], type: ['Bug'], priority: null },
      replaceUrl: true,
    });
    expect(TestBed.inject(Router).url).toBe('/?status=In%20progress&type=Bug');
  });

  it('does not reload for an equal canonical filter, and does not rewrite a canonical address', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    const { fixture, issueGets } = await render(
      { 'GET /projects/FLT/issues?type=Bug': page([loop]) },
      { url: '/?type=Bug' },
    );
    await go(fixture, '/?type=Bug&type=bug');
    await go(fixture, '/?colour=red&type=Bug');
    await go(fixture, '/?type=Bug');
    expect(issueGets()).toEqual(['/projects/FLT/issues?type=Bug']);
    // The repeated spelling and the unknown key were rewritten in place; the canonical address was not.
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate.mock.calls.map((call) => call[1]?.replaceUrl)).toEqual([true, true]);
  });

  it('refreshes only the list on a filter change, keeping the project', async () => {
    const { fixture, rows, el } = await render(
      {
        'GET /projects/FLT/issues': page([loop, token]),
        'GET /projects/FLT/issues?status=Done': page([token]),
      },
      {},
    );
    await go(fixture, '/?status=Done');
    expect(rows()).toEqual(['FLT-450 Token expiry on a cold start Done']);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Issues');
  });

  it('says "Nothing matches these filters." with Clear filters, and "No issues yet." without filters', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    const { el, fixture } = await render(
      {
        'GET /projects/FLT/issues?label=legacy-sync': page([]),
        'GET /projects/FLT/issues': page([]),
      },
      { url: '/?label=legacy-sync' },
    );
    expect(el.querySelector('app-empty-state')?.textContent).toContain(
      'Nothing matches these filters.',
    );
    expect(summaryLine(el)).toBe('Showing issues labelled legacy-sync.');
    expect(el.querySelector('app-filter-bar')).not.toBeNull();
    button(el, 'Clear filters')?.click();
    await fixture.whenStable();
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({
      queryParams: { label: null },
      replaceUrl: false,
    });
    expect(el.textContent).toContain('Start with the first issue');
    // An empty project without filters has nothing to filter: no bar, no summary.
    expect([el.querySelector('app-filter-bar'), el.querySelector('app-result-summary')]).toEqual([
      null,
      null,
    ]);
    // The bar went with the answer, and the text field with it: focus goes to the heading, not the body.
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
  });

  it('puts focus in the text field after Clear filters in the empty result, while the answer is on its way and after it', async () => {
    const late = gate();
    const { el, fixture, rows } = await render(
      {
        'GET /projects/FLT/issues?text=zzzz': page([]),
        'GET /projects/FLT/issues': page([loop, token]),
      },
      { url: '/?text=zzzz', held: { 'GET /projects/FLT/issues': late.promise } },
    );
    const clear = el.querySelector<HTMLButtonElement>(
      'app-empty-state button',
    ) as HTMLButtonElement;
    clear.focus();
    clear.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
    fixture.detectChanges();
    const inText = () => document.activeElement?.getAttribute('aria-label');
    await vi.waitFor(() => expect(inText()).toBe('Filter by title or key'));
    late.open();
    await fixture.whenStable();
    expect([rows().length, inText()]).toEqual([2, 'Filter by title or key']);
  });

  it('announces every settled filter change, also when its sentence is the same as before', async () => {
    const { fixture } = await render(
      {
        'GET /projects/FLT/issues?status=Done': page([loop, token]),
        'GET /projects/FLT/issues?status=Done&type=Bug': page([loop]),
        'GET /projects/FLT/issues?text=zz': page([]),
        'GET /projects/FLT/issues?text=zzz': page([]),
      },
      { url: '/?status=Done' },
    );
    const step = async (url: string, sentence: string) => {
      document.getElementById('wl-announcer')?.replaceChildren();
      await go(fixture, url);
      await vi.waitFor(() => expect(announced()).toBe(sentence));
    };
    await step('/?status=Done&type=Bug', 'Showing issues matching your filters.');
    await step('/?text=zz', 'Nothing matches these filters.');
    await step('/?text=zzz', 'Nothing matches these filters.');
  });

  it('announces "Nothing matches these filters." when a refresh empties the list, and the summary once after a refresh, never a total', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT/issues': page([loop, token]),
      [`GET /projects/FLT/issues?assignee=${PIOTR_REF.id}`]: page([loop]),
      'GET /projects/FLT/issues?type=Epic': page([]),
      'GET /projects/FLT/people?holders=1': { status: 200, body: [PIOTR_REF] },
    });
    expect(summaryLine(el)).toBe('Showing all issues.');
    await go(fixture, `/?assignee=${PIOTR_REF.id}`);
    await vi.waitFor(() =>
      expect([summaryLine(el), announced()]).toEqual([
        'Showing issues assigned to Piotr.',
        'Showing issues assigned to Piotr.',
      ]),
    );
    await go(fixture, '/?type=Epic');
    await vi.waitFor(() =>
      expect([summaryLine(el), announced()]).toEqual([
        'Showing issues matching your filters.',
        'Nothing matches these filters.',
      ]),
    );
    expect(el.textContent).not.toMatch(/\d+ issues?/);
  });

  it('says "Updating…" only after --delay-busy, keeps the rows meanwhile and marks the list busy', async () => {
    const late = gate();
    const { el, fixture, rows } = await render(
      {
        'GET /projects/FLT/issues': page([loop, token]),
        'GET /projects/FLT/issues?status=Done': page([token]),
      },
      { held: { 'GET /projects/FLT/issues?status=Done': late.promise } },
    );
    await TestBed.inject(Router).navigateByUrl('/?status=Done');
    fixture.detectChanges();
    const list = () => el.querySelector('ul[aria-label="Issues"]');
    expect([summaryLine(el), rows().length, list()?.getAttribute('aria-busy')]).toEqual([
      'Showing all issues.',
      2,
      'true',
    ]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(summaryLine(el)).toBe('Updating…');
    });
    late.open();
    await fixture.whenStable();
    expect([summaryLine(el), rows().length, list()?.hasAttribute('aria-busy')]).toEqual([
      'Showing issues matching your filters.',
      1,
      false,
    ]);
  });

  it('toasts "The issues could not be updated. Try again." and keeps the filters and the rows, with Try again on the summary line', async () => {
    const { fixture, rows, el } = await render({
      'GET /projects/FLT/issues': page([loop, token]),
      'GET /projects/FLT/issues?status=Done': [{ status: 500, body: '' }, page([token])],
    });
    await go(fixture, '/?status=Done');
    const toasts = TestBed.inject(ToastService);
    expect([toasts.message(), rows().length, TestBed.inject(Router).url]).toEqual([
      'The issues could not be updated. Try again.',
      2,
      '/?status=Done',
    ]);
    const again = button(el, 'Try again') as HTMLButtonElement;
    expect(again.closest('.summary')).not.toBeNull();
    again.focus();
    again.click();
    await fixture.whenStable();
    expect([rows(), button(el, 'Try again'), toasts.message()]).toEqual([
      ['FLT-450 Token expiry on a cold start Done'],
      undefined,
      null,
    ]);
    // Try again left with its answer: focus goes to the heading, as after a page's Try again.
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
  });

  it('shows the rows of the filters the address went back to while another filter was on its way', async () => {
    const late = gate();
    const { fixture, rows } = await render(
      {
        'GET /projects/FLT/issues': page([loop, token]),
        'GET /projects/FLT/issues?status=Done': page([token]),
      },
      { held: { 'GET /projects/FLT/issues?status=Done': late.promise } },
    );
    await TestBed.inject(Router).navigateByUrl('/?status=Done');
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
    late.open();
    await fixture.whenStable();
    expect([rows().length, TestBed.inject(Router).url]).toEqual([2, '/']);
  });

  it('takes Try again away when the address goes back to the filters on screen after a failed update', async () => {
    const { fixture, rows, el } = await render({
      'GET /projects/FLT/issues': page([loop, token]),
      'GET /projects/FLT/issues?status=Done': { status: 500, body: '' },
    });
    await go(fixture, '/?status=Done');
    await go(fixture, '/');
    expect([
      rows().length,
      button(el, 'Try again'),
      TestBed.inject(ToastService).message(),
    ]).toEqual([2, undefined, null]);
  });

  it('says "Added FLT-452. It is hidden by your filters." when the new issue does not match, and leaves it out', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000530',
      key: 'FLT-452',
      title: 'Crew switcher',
      type: type('Task'),
    });
    const { add, said, rows } = await render(
      {
        'GET /projects/FLT/issues?type=Bug': page([loop]),
        'POST /projects/FLT/issues': [
          { status: 201, body: created },
          {
            status: 201,
            body: {
              ...created,
              key: 'FLT-453',
              id: '019aa0c0-0000-7000-8000-000000000531',
              type: type('Bug'),
            },
          },
        ],
      },
      { url: '/?type=Bug' },
    );
    await add('Crew switcher');
    expect([said(), rows().length]).toEqual(['Created FLT-452. It is hidden by your filters.', 1]);
    await add('Crew bug');
    expect([said(), rows().length]).toEqual(['Created FLT-453.', 2]);
  });

  describe('the epic filter', () => {
    const OFFLINE = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const EPICS = {
      status: 200,
      body: {
        items: [
          {
            ...OFFLINE,
            status: status('In progress'),
            children: { todo: 2, inProgress: 1, done: 0 },
          },
        ],
        nextCursor: null,
      },
    };

    it('asks for the epic under its own key after the label and before the sprint, and reads the epics at once to name its pill', async () => {
      const { issueGets, el } = await render(
        {
          'GET /projects/FLT/issues?label=depot&epic=FLT-180&sprint=3': page([loop]),
          'GET /projects/FLT/epics?limit=100': EPICS,
          'GET /projects/FLT/sprints?ended=3': {
            status: 200,
            body: { today: '2026-11-26', sprints: [], lastEnded: null },
          },
        },
        { url: '/?sprint=3&epic=flt-180&label=depot' },
      );
      expect(issueGets()).toEqual(['/projects/FLT/issues?label=depot&epic=FLT-180&sprint=3']);
      expect(TestBed.inject(Router).url).toBe('/?label=depot&epic=FLT-180&sprint=3');
      const pills = [...el.querySelectorAll('button[aria-haspopup]')].map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(pills.indexOf('Epic: Driver app works offline in tunnels and car parks')).toBe(
        pills.findIndex((name) => name?.startsWith('Label')) + 1,
      );
    });

    it('names the epic on the Showing line, and "issues without an epic" for none', async () => {
      const one = await render(
        {
          'GET /projects/FLT/issues?epic=FLT-180': page([loop]),
          'GET /projects/FLT/epics?limit=100': EPICS,
        },
        { url: '/?epic=FLT-180' },
      );
      expect(summaryLine(one.el)).toBe(
        'Showing the issues of Driver app works offline in tunnels and car parks.',
      );
      // One epic alone: the line draws its tag, with Show all and Open the epic, as the board's does.
      const shown = one.el.querySelector('.summary .epic-shown');
      expect([
        shown?.textContent?.trim().startsWith('Showing the issues of '),
        shown?.querySelector('app-epic-tag')?.getAttribute('title'),
        shown?.querySelector('.tw\\:sr-only')?.textContent,
        (one.el.querySelector('.summary app-result-summary') as HTMLElement | null)?.style.display,
        button(one.el, 'Show all') !== undefined,
        one.el.querySelector('.summary a')?.textContent?.trim(),
        one.el.querySelector('.summary a')?.getAttribute('href'),
        button(one.el, 'Clear filters'),
      ]).toEqual([
        true,
        'Driver app works offline in tunnels and car parks',
        'Driver app works offline in tunnels and car parks',
        'none',
        true,
        'Open the epic',
        '/issues/FLT-180',
        undefined,
      ]);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const none = await render(
        { 'GET /projects/FLT/issues?epic=none': page([loop]) },
        { url: '/?epic=none' },
      );
      expect(summaryLine(none.el)).toBe('Showing issues without an epic.');
    });

    it('shows a created issue under an epic filter only when it is in that epic', async () => {
      const created = fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000540',
        key: 'FLT-460',
        title: 'Queue replays in order',
        type: type('Task'),
      });
      const { add, said, rows } = await render(
        {
          'GET /projects/FLT/issues?epic=FLT-180': page([{ ...loop, parent: OFFLINE }]),
          'GET /projects/FLT/epics?limit=100': EPICS,
          'POST /projects/FLT/issues': [
            { status: 201, body: created },
            {
              status: 201,
              body: {
                ...created,
                key: 'FLT-461',
                id: '019aa0c0-0000-7000-8000-000000000541',
                parentId: '019aa0c0-0000-7000-8000-000000000180',
                parent: OFFLINE,
              },
            },
          ],
        },
        { url: '/?epic=FLT-180' },
      );
      await add('Queue replays in order');
      expect([said(), rows().length]).toEqual([
        'Created FLT-460. It is hidden by your filters.',
        1,
      ]);
      await add('Queue replays in order, again');
      expect([said(), rows().length]).toEqual(['Created FLT-461.', 2]);
    });
  });

  it('asks for one sprint last in the request, and reads the open sprints at once to name its pill', async () => {
    const { issueGets, el } = await render(
      {
        'GET /projects/FLT/issues?label=depot&sprint=3': page([loop]),
        'GET /projects/FLT/sprints?ended=3': {
          status: 200,
          body: { today: '2026-11-26', sprints: [], lastEnded: null },
        },
      },
      { url: '/?sprint=14&label=depot&sprint=3' },
    );
    expect(issueGets()).toEqual(['/projects/FLT/issues?label=depot&sprint=3']);
    expect(TestBed.inject(Router).url).toBe('/?label=depot&sprint=3');
    expect(
      [...el.querySelectorAll('button[aria-haspopup]')].map((b) => b.getAttribute('aria-label')),
    ).toContain('Sprint: Sprint 3 (not found)');
  });

  it('keeps only the answer to the last sprint asked: an earlier one that comes last names nothing (minors round 3, fix round)', async () => {
    const ended = (number: number, name: string) => ({
      status: 200,
      body: { ...SPRINTS, lastEnded: null, ended: [{ number, name }] },
    });
    const two = gate();
    const three = gate();
    const { el, fixture } = await render(
      {
        'GET /projects/FLT/issues?sprint=1': page([loop]),
        'GET /projects/FLT/issues?sprint=2': page([loop]),
        'GET /projects/FLT/issues?sprint=3': page([loop]),
        'GET /projects/FLT/sprints?ended=1': ended(1, 'Sprint 1'),
        'GET /projects/FLT/sprints?ended=2': ended(2, 'Yard week'),
        'GET /projects/FLT/sprints?ended=3': ended(3, 'Depot night'),
      },
      {
        url: '/?sprint=1',
        held: {
          'GET /projects/FLT/sprints?ended=2': two.promise,
          'GET /projects/FLT/sprints?ended=3': three.promise,
        },
      },
    );
    const pill = () => {
      fixture.detectChanges();
      return [...el.querySelectorAll('button[aria-haspopup]')]
        .map((b) => b.getAttribute('aria-label'))
        .find((name) => name?.startsWith('Sprint'));
    };
    const sprintGets = () =>
      vi.mocked(globalThis.fetch).mock.calls.filter(([input]) => String(input).includes('/sprints'))
        .length;
    await TestBed.inject(Router).navigateByUrl('/?sprint=2');
    await vi.waitFor(() => expect(sprintGets()).toBe(2));
    await TestBed.inject(Router).navigateByUrl('/?sprint=3');
    await vi.waitFor(() => expect(sprintGets()).toBe(3));
    // Sprint 3's answer first, then sprint 2's.
    three.open();
    await vi.waitFor(() => expect(pill()).toBe('Sprint: Depot night · ended'));
    two.open();
    await fixture.whenStable();
    expect(pill()).toBe('Sprint: Depot night · ended');
  });

  it('asks the sprints with the address’s sprint, to name an ended one; another ended one asks again and reads its number meanwhile; an open one asks nothing more (minors round 3)', async () => {
    const ended = (number: number, name: string) => ({
      status: 200,
      body: { ...SPRINTS, lastEnded: null, ended: [{ number, name }] },
    });
    const late = gate();
    const { el, fixture } = await render(
      {
        'GET /projects/FLT/issues?sprint=1': page([loop]),
        'GET /projects/FLT/issues?sprint=2': page([loop]),
        'GET /projects/FLT/issues?sprint=15': page([loop]),
        'GET /projects/FLT/sprints?ended=1': ended(1, 'Sprint 1'),
        'GET /projects/FLT/sprints?ended=2': ended(2, 'Yard week'),
      },
      { url: '/?sprint=1', held: { 'GET /projects/FLT/sprints?ended=2': late.promise } },
    );
    const pill = () =>
      [...el.querySelectorAll('button[aria-haspopup]')]
        .map((b) => b.getAttribute('aria-label'))
        .find((name) => name?.startsWith('Sprint'));
    const sprintGets = () =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.map(([input]) => String(input))
        .filter((url) => url.includes('/sprints'));
    expect(pill()).toBe('Sprint: Sprint 1 · ended');
    await TestBed.inject(Router).navigateByUrl('/?sprint=2');
    await vi.waitFor(() => expect(sprintGets()).toHaveLength(2));
    fixture.detectChanges();
    expect(pill()).toBe('Sprint: Sprint 2');
    late.open();
    await fixture.whenStable();
    expect(pill()).toBe('Sprint: Yard week · ended');
    await TestBed.inject(Router).navigateByUrl('/?sprint=15');
    await fixture.whenStable();
    expect([pill(), sprintGets()]).toEqual([
      'Sprint: Sprint 15',
      ['/api/v1/projects/FLT/sprints?ended=1', '/api/v1/projects/FLT/sprints?ended=2'],
    ]);
  });

  it('reads the list again after a create under a sprint filter, and says it is hidden only when the answer leaves it out', async () => {
    const created = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000540',
      key: 'FLT-452',
      title: 'Crew switcher',
    });
    const { add, said, rows, issueGets, field } = await render(
      {
        'GET /projects/FLT/issues?sprint=backlog': [
          page([loop]),
          page([listItem(created), loop]),
          page([listItem(created), loop]),
          { status: 500, body: { error: 'internal' } },
        ],
        'POST /projects/FLT/issues': [
          { status: 201, body: created },
          {
            status: 201,
            body: { ...created, key: 'FLT-453', id: '019aa0c0-0000-7000-8000-000000000541' },
          },
          {
            status: 201,
            body: { ...created, key: 'FLT-454', id: '019aa0c0-0000-7000-8000-000000000542' },
          },
        ],
      },
      { url: '/?sprint=backlog' },
    );
    expect(rows()).toHaveLength(1);
    await add('Crew switcher');
    expect([said(), rows().length]).toEqual(['Created FLT-452.', 2]);
    // The dialog gave focus back to New issue; the re-read leaves it there.
    expect(document.activeElement).toBe(field());
    await add('Crew bug');
    expect([said(), rows().length]).toEqual(['Created FLT-453. It is hidden by your filters.', 2]);
    // A re-read that failed cannot tell: the toast says it was created, nothing more.
    await add('Crew radio');
    expect([said(), rows().length]).toEqual(['Created FLT-454.', 2]);
    expect(issueGets()).toEqual(Array(4).fill('/projects/FLT/issues?sprint=backlog'));
  });

  it('pushes Clear filters from the summary line and puts focus in the text field', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    const { el, fixture } = await render(
      {
        'GET /projects/FLT/issues?type=Bug': page([loop]),
        'GET /projects/FLT/issues': page([loop, token]),
      },
      { url: '/?type=Bug' },
    );
    const clear = button(el, 'Clear filters') as HTMLButtonElement;
    expect(clear.closest('app-empty-state')).toBeNull();
    clear.focus();
    clear.click();
    await fixture.whenStable();
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({ replaceUrl: false });
    expect(TestBed.inject(Router).url).toBe('/');
    expect(button(el, 'Clear filters')).toBeUndefined();
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Filter by title or key'),
    );
  });

  it('loads the new project with the filters when the key changes, once', async () => {
    const { fixture, issueGets } = await render(
      {
        'GET /projects/FLT/issues?type=Bug': page([loop]),
        'GET /projects/TWO': { status: 200, body: TWO },
        'GET /projects/TWO/issues?type=Bug': page([ferry]),
      },
      { url: '/?type=Bug' },
    );
    setRoute('params', { key: 'TWO' });
    await fixture.whenStable();
    expect(issueGets()).toEqual(['/projects/FLT/issues?type=Bug']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('TWO-7');
  });
});

// Issue preview plan, task 2a.5: the issue list opens the pane.
describe('IssueListPage with the issue preview', () => {
  afterEach(() => vi.restoreAllMocks());
  const ROWS = { 'GET /projects/FLT/issues': page([loop, token]) };
  const url = () => TestBed.inject(Router).url;
  const key = (target: Element, letter: string) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: letter, bubbles: true, cancelable: true }),
    );

  it('marks each row as an opener and the previewed one as current, in the list’s fill', async () => {
    const { el } = await render(ROWS, { url: '/?peek=FLT-449' });
    const links = [...el.querySelectorAll<HTMLAnchorElement>('ul[aria-label="Issues"] a.link')];
    expect([
      links.map((link) => link.dataset['peek']),
      links.map((link) => link.getAttribute('aria-current')),
      [...el.querySelectorAll('ul[aria-label="Issues"] > li')].map((row) =>
        row.classList.contains('open'),
      ),
    ]).toEqual([
      ['FLT-449', 'FLT-450'],
      ['true', null],
      [true, false],
    ]);
  });

  it('keeps peek in a canonical address and in a filter change, and reads the list again only for the filter', async () => {
    const { fixture, issueGets } = await render(
      { ...ROWS, 'GET /projects/FLT/issues?status=Done': page([token]) },
      { url: '/?peek=FLT-449' },
    );
    expect([url(), issueGets()]).toEqual(['/?peek=FLT-449', ['/projects/FLT/issues']]);
    await TestBed.inject(Router).navigateByUrl('/?peek=FLT-450');
    await fixture.whenStable();
    expect(issueGets()).toEqual(['/projects/FLT/issues']);
    await (
      fixture.componentInstance as unknown as {
        change(change: { filters: unknown; push: boolean }): void;
      }
    ).change({
      filters: { ...(await import('./filters')).NO_FILTERS, status: ['Done'] },
      push: true,
    });
    await fixture.whenStable();
    expect([url(), issueGets()]).toEqual([
      '/?status=Done&peek=FLT-450',
      ['/projects/FLT/issues', '/projects/FLT/issues?status=Done'],
    ]);
  });

  it('gives the preview no seed on a reload, and the row’s seed on a walk (design call 34)', async () => {
    const { fixture, el } = await render(ROWS, { url: '/?peek=FLT-449' });
    const tick = fakeClock(fixture);
    const seed = () =>
      (fixture.componentInstance as unknown as { seed(): { key: string } | null }).seed()?.key ??
      null;
    const reloaded = seed();
    const row = el.querySelector<HTMLAnchorElement>('a[data-peek="FLT-449"]')!;
    row.focus();
    key(row, 'j');
    await tick(0);
    expect([reloaded, seed()]).toEqual([null, 'FLT-450']);
  });

  it('walks with J and K from a row, the order as drawn, and says the edge', async () => {
    const { fixture, el } = await render(ROWS, { url: '/?peek=FLT-449' });
    const tick = fakeClock(fixture);
    const row = (k: string) => el.querySelector<HTMLAnchorElement>(`a[data-peek="${k}"]`)!;
    row('FLT-449').focus();
    key(row('FLT-449'), 'j');
    await tick(0);
    expect([url(), document.activeElement === row('FLT-450')]).toEqual(['/?peek=FLT-450', true]);
    key(row('FLT-450'), 'j');
    await tick(100);
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'FLT-450 is the last issue here.',
    );
    key(row('FLT-450'), 'k');
    await tick(0);
    expect(url()).toBe('/?peek=FLT-449');
  });

  it('patches a row from the issue the preview’s save answered', async () => {
    const { fixture, rows } = await render(ROWS, { url: '/?peek=FLT-449' });
    (fixture.componentInstance as unknown as { patch(issue: unknown): void }).patch(
      fleetIssue({
        title: 'Sign-in loop on tablets',
        status: status('In progress'),
        priority: 'high',
        size: 'M',
        assignee: PIOTR_REF,
      }),
    );
    fixture.detectChanges();
    expect(rows()[0]).toBe('FLT-449 Sign-in loop on tablets In progress M Assigned to Piotr');
  });

  it('walks on with J from the last loaded row by loading the next page first', async () => {
    const { fixture, el } = await render(
      {
        'GET /projects/FLT/issues': page([loop], 'c2'),
        'GET /projects/FLT/issues?cursor=c2': page([token]),
      },
      { url: '/?peek=FLT-449' },
    );
    const tick = fakeClock(fixture);
    const row = el.querySelector<HTMLAnchorElement>('a[data-peek="FLT-449"]')!;
    row.focus();
    key(row, 'j');
    await tick(0);
    await fixture.whenStable();
    await tick(0);
    expect([url(), !!el.querySelector('a[data-peek="FLT-450"]')]).toEqual(['/?peek=FLT-450', true]);
  });
});

describe('IssueListPage, a saved view open', () => {
  const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
  const TABLET = {
    id: '019aa0c0-0000-7000-8000-000000000202',
    page: 'issues',
    name: 'Tablet work',
    query: 'type=Bug',
    position: 0,
    version: 1,
    createdBy: maja,
    updatedBy: maja,
    updatedAt: '2026-11-27T09:00:00.000Z',
  };
  const views = { 'GET /projects/FLT/views': { status: 200, body: [TABLET] } };
  const heading = (el: HTMLElement) =>
    el.querySelector('app-page-header .row')?.textContent?.replace(/\s+/g, ' ').trim();
  afterEach(() => vi.restoreAllMocks());

  it('names the view as the heading after its page, a link to the page with no filters', async () => {
    const { el } = await render(
      { ...views, 'GET /projects/FLT/issues?type=Bug': page([loop]) },
      { url: `/?type=Bug&view=${TABLET.id}` },
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Tablet work');
    expect(heading(el)).toMatch(/^Issues›Tablet work/);
    expect(el.querySelector('[appTitleCrumb] a')?.getAttribute('href')).toBe(
      '/projects/FLT/issues',
    );
    expect(el.querySelector('app-page-header .crumb')?.children.length).toBe(0);
  });

  it('keeps the view in the address when a filter changes, and then says it changed', async () => {
    const { el, fixture } = await render(
      {
        ...views,
        'GET /projects/FLT/issues?type=Bug': page([loop]),
        'GET /projects/FLT/issues?type=Bug&type=Task': page([loop]),
      },
      { url: `/?type=Bug&view=${TABLET.id}` },
    );
    await TestBed.inject(Router).navigateByUrl(`/?type=Bug&type=Task&view=${TABLET.id}`);
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain(`view=${TABLET.id}`);
    expect(el.querySelector('app-view-line')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Tablet work changed, for you until it is saved. Save for everyone Save as a new view Reset',
    );
  });

  describe('in a project with sprints off (sprints switch design)', () => {
    const OFF = { status: 200, body: { ...FLEET, sprints: false } };
    const line = (el: HTMLElement) =>
      el.querySelector('app-view-line')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const button = (el: HTMLElement, name: string) =>
      [...el.querySelectorAll('button')].find((each) => each.textContent?.trim() === name);

    it('ignores a sprint in the address: asks for every issue, done ones too, and says no filter is on', async () => {
      const { el, fixture, rows, issueGets } = await render(
        {
          'GET /projects/FLT': OFF,
          'GET /projects/FLT/views': { status: 200, body: [] },
          'GET /projects/FLT/issues?sprint=backlog': page([loop]),
          'GET /projects/FLT/issues': page([loop, token]),
        },
        { url: '/?sprint=backlog' },
      );
      await vi.waitFor(() => expect(rows().length).toBe(2));
      await fixture.whenStable();
      // Asked beside the project, then once more without the sprint, and no third time when the page's filters drop it too (review I1, minor 6).
      expect(issueGets()).toEqual(['/projects/FLT/issues?sprint=backlog', '/projects/FLT/issues']);
      expect(el.querySelector('app-result-summary')?.textContent?.trim()).toBe(
        'Showing all issues.',
      );
      expect(button(el, 'Clear filters')).toBeUndefined();
      expect(line(el)).not.toContain('Save as a view');
    });

    it('opens a view saved with a sprint as unchanged, asking without the sprint', async () => {
      const OLD = { ...TABLET, query: 'type=Bug&sprint=2' };
      const { el, issueGets } = await render(
        {
          'GET /projects/FLT': OFF,
          'GET /projects/FLT/views': { status: 200, body: [OLD] },
          'GET /projects/FLT/issues?type=Bug&sprint=2': page([]),
          'GET /projects/FLT/issues?type=Bug': page([loop]),
        },
        { url: `/?type=Bug&sprint=2&view=${TABLET.id}` },
      );
      await vi.waitFor(() => expect(issueGets().at(-1)).toBe('/projects/FLT/issues?type=Bug'));
      await vi.waitFor(() => expect(el.textContent).toContain(loop.key));
      expect(el.querySelector('h1')?.textContent?.trim()).toBe('Tablet work');
      expect(line(el)).not.toContain('changed');
    });
  });

  it('reads as the page with the address kept when the view was removed, and says so', async () => {
    const { el } = await render(
      {
        'GET /projects/FLT/views': { status: 200, body: [] },
        'GET /projects/FLT/issues?type=Bug': page([loop]),
      },
      { url: `/?type=Bug&view=${TABLET.id}` },
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Issues');
    expect(el.querySelector('[appTitleCrumb]')).toBeNull();
    expect(TestBed.inject(Router).url).toContain(`view=${TABLET.id}`);
    expect(el.querySelector('app-view-line')?.textContent).toContain('This view was removed.');
  });

  it('says in a whole sentence that a saved label no longer exists, with no Drop when nothing would remain', async () => {
    const OLD = { ...TABLET, query: 'label=old-android' };
    const { el } = await render(
      {
        'GET /projects/FLT/views': { status: 200, body: [OLD] },
        'GET /projects/FLT/issues?label=old-android': page([loop]),
        'GET /projects/FLT/labels': { status: 200, body: ['tablet'] },
      },
      { url: `/?label=old-android&view=${TABLET.id}` },
    );
    await vi.waitFor(() =>
      expect(el.querySelector('app-result-summary')?.textContent?.trim()).toBe(
        'Showing issues labelled old-android, which no longer exists.',
      ),
    );
    // Its only value is gone: dropping it would leave an empty view, which the API refuses.
    expect(el.querySelector('app-view-line')?.textContent?.trim()).toBe('');
  });

  it('offers no view on the Ideas board’s plain list: its views are the Ideas list’s', async () => {
    const { el } = await render(
      {
        'GET /projects/FLT': { status: 200, body: { ...FLEET, kind: 'ideas' } },
        'GET /projects/FLT/issues?type=Bug': page([loop]),
      },
      { url: '/?type=Bug' },
    );
    expect(el.querySelector('app-view-line')).toBeNull();
  });

  it('changes nothing on a page with no view but the one act with filters on', async () => {
    const { el } = await render(
      { ...views, 'GET /projects/FLT/issues?type=Bug': page([loop]) },
      { url: '/?type=Bug' },
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Issues');
    expect(el.querySelector('app-view-line')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Save as a viewV',
    );
  });
});

// For you plan, tasks 5.2 and 5.3: the foot lines on the rows, N and Next for you.
describe('IssueListPage: what needs the person, and N', () => {
  afterEach(() => vi.restoreAllMocks());
  const ROWS = {
    'GET /projects/FLT/issues': page([loop, token, listItem(crew)]),
    'GET /me/for-you?project=FLT': {
      status: 200,
      body: {
        readAt: '2026-11-30T09:00:00.000Z',
        look: null,
        needs: [
          fyItem('FLT-451', 'Crew', [fyAct('assigned_you', FY_PIOTR, '2026-11-27T08:15:00.000Z')]),
          fyItem('FLT-449', 'Loop', [fyAct('mentioned', FY_PIOTR, '2026-11-27T08:15:00.000Z')]),
        ],
        follow: [],
        older: { needs: false, follow: false },
      },
    },
  } satisfies Record<string, Reply>;
  const press = (target: Element = document.body) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
    );
  const row = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLAnchorElement>(`a[data-peek="${key}"]`)!;

  it('says what needs the person under the title of its rows only', async () => {
    const { el } = await render(ROWS);
    const foot = (key: string) =>
      row(el, key)
        .closest('li')
        ?.querySelector('app-foot-line')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? null;
    expect([foot('FLT-449'), foot('FLT-450'), foot('FLT-451')]).toEqual([
      expect.stringMatching(/^Mentioned you · Piotr · /),
      null,
      expect.stringMatching(/^Assigned it to you · Piotr · /),
    ]);
  });

  it('goes with N to the next row that needs the person in the list’s order, then says nothing else does, focus kept', async () => {
    const { el, fixture, said } = await render(ROWS);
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
    press();
    expect(document.activeElement).toBe(row(el, 'FLT-449'));
    press(row(el, 'FLT-449'));
    expect(document.activeElement).toBe(row(el, 'FLT-451'));
    press(row(el, 'FLT-451'));
    await fixture.whenStable();
    expect([said(), TestBed.inject(ToastService).current()?.link]).toEqual([
      'Nothing else needs you here.',
      ['/for-you'],
    ]);
    expect(document.activeElement).toBe(row(el, 'FLT-451'));
    const verb = TestBed.inject(CommandRegistry)
      .page()?.()
      .verbs.find((each) => each.id === 'next-for-you');
    expect([verb?.label, verb?.keys]).toEqual(['Next for you', 'N']);
  });

  it('opens the next one in the pane when the pane is open', async () => {
    const { el, fixture } = await render(ROWS, { url: '/?peek=FLT-449' });
    const tick = fakeClock(fixture);
    row(el, 'FLT-449').focus();
    press(row(el, 'FLT-449'));
    await tick(0);
    expect(TestBed.inject(Router).url).toBe('/?peek=FLT-451');
  });

  it('takes the issue N leaves as opened even when the pane had not drawn it yet', async () => {
    const { el, fixture } = await render(ROWS, { url: '/?peek=FLT-449' });
    const seen = vi.spyOn(TestBed.inject(ForYouClient), 'seen');
    const tick = fakeClock(fixture);
    // The server here has no FLT-449, so the pane never draws it.
    expect(seen).not.toHaveBeenCalledWith('FLT-449');
    const foot = () =>
      row(el, 'FLT-449').closest('li')?.querySelector('app-foot-line')?.textContent ?? '';
    expect(foot()).toContain('Mentioned you');
    row(el, 'FLT-449').focus();
    press(row(el, 'FLT-449'));
    await tick(0);
    expect(seen).toHaveBeenCalledWith('FLT-449');
    expect(foot()).not.toContain('Mentioned you');
  });
});
