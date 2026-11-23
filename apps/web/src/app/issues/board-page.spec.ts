import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Board, ProjectDetail } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { BoardPage } from './board-page';
import { BOARD, boardCard, FLEET, status } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const BOARD_GET = 'GET /projects/FLT/board';
const SINCE = `since=${encodeURIComponent(BOARD.lastVisit ?? '')}`;
const READY: Record<string, Reply | readonly Reply[]> = {
  'GET /projects/FLT': ok(FLEET),
  [BOARD_GET]: ok(BOARD),
  [`${BOARD_GET}?${SINCE}`]: ok(BOARD),
  'POST /projects/FLT/board/visit': { status: 204 },
};
const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** `narrow`: the window is under 600 px (the one-column board). */
function media({ narrow = false } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow && query.includes('600px'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  {
    url = '/',
    held = {},
    settle = true,
  }: { url?: string; held?: Record<string, Promise<void>>; settle?: boolean } = {},
) {
  const server = fakeServer({ ...READY, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const address =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    await held[`${(init?.method ?? 'GET').toUpperCase()} ${address.replace('/api/v1', '')}`];
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: NOW, useValue: () => new Date('2026-11-23T09:00:00.000Z') },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(BoardPage);
  fixture.componentRef.setInput('key', 'FLT');
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const boardGets = () =>
    server.calls
      .filter((call) => call.method === 'GET' && call.path.startsWith('/projects/FLT/board'))
      .map((call) => call.path);
  const go = async (to: string) => {
    await router.navigateByUrl(to);
    await fixture.whenStable();
  };
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => words(b) === name);
  const link = (name: string) =>
    [...el.querySelectorAll<HTMLAnchorElement>('a')].find((a) => words(a) === name);
  return { fixture, el, server, router, boardGets, go, button, link };
}

describe('BoardPage', () => {
  beforeEach(() => media());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads the board of the route’s key and shows the sprint header', async () => {
    const { el, boardGets } = await render();
    expect(boardGets()).toEqual(['/projects/FLT/board']);
    expect([...el.querySelectorAll('h1')].map(words)).toEqual(['Sprint 14']);
    expect(words(el.querySelector('.goal'))).toBe(BOARD.sprint?.goal);
    expect(el.querySelector('app-sprint-meter')).not.toBeNull();
    expect(words(el.querySelector('.days'))).toBe('4 working days left');
  });

  it('shows one column per open status in order and the done statuses in the panel, with no counts', async () => {
    const { el } = await render();
    const columns = [...el.querySelectorAll('app-board-column h2')].map(words);
    expect(columns).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
    ]);
    expect([...el.querySelectorAll('app-board-done-panel h2')].map(words)).toEqual([
      'Done',
      'Closed',
    ]);
    for (const head of el.querySelectorAll('h2')) expect(words(head)).not.toMatch(/\d/);
    const todo = el.querySelectorAll('app-board-column')[0];
    expect(
      [...(todo?.querySelectorAll('li') ?? [])].map((li) => li.getAttribute('data-key')),
    ).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
    // Ready for QA has no cards in Sprint 14.
    expect(words(el.querySelectorAll('app-board-column')[4]?.querySelector('.none'))).toBe(
      'No cards.',
    );
  });

  it('switches the scope through the URL', async () => {
    const open = { ...BOARD, scope: 'open' } satisfies Board;
    const { el, go, boardGets } = await render({
      [`${BOARD_GET}?scope=open&${SINCE}`]: ok(open),
    });
    const nav = el.querySelector('nav[aria-label="Board scope"]') as HTMLElement;
    const links = () => [...nav.querySelectorAll('a')];
    expect(links().map(words)).toEqual(['Sprint 14', 'All open']);
    expect(links().map((a) => a.getAttribute('aria-current'))).toEqual(['page', null]);
    expect(nav.querySelector('[role="tab"]')).toBeNull();
    expect(links()[1]?.getAttribute('href')).toBe('/?scope=open');
    await go('/?scope=open');
    expect(boardGets().at(-1)).toBe(`/projects/FLT/board?scope=open&${SINCE}`);
    expect([...el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
    expect(el.querySelector('.goal')).toBeNull();
    expect(el.querySelector('app-sprint-meter')).toBeNull();
    expect(links().map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
  });

  it('names the first scope link "Sprint" when no sprint runs', async () => {
    const { el } = await render({ [BOARD_GET]: ok({ ...BOARD, scope: 'open', sprint: null }) });
    expect([...el.querySelectorAll('nav[aria-label="Board scope"] a')].map(words)).toEqual([
      'Sprint',
      'All open',
    ]);
  });

  it('says which sprint begins next, or that none runs, and offers the backlog and all open issues', async () => {
    const none = { ...BOARD, sprint: null, cards: [], done: [] } satisfies Board;
    const next = {
      ...none,
      nextSprint: { number: 15, name: 'Sprint 15', startDate: '2026-11-27' },
    } satisfies Board;
    const planned = await render({ [BOARD_GET]: ok(next) });
    expect(words(planned.el.querySelector('.no-sprint .alone'))).toBe(
      'Sprint 15 begins on Fri 27 Nov.',
    );
    expect(planned.link('Plan in the backlog')?.getAttribute('href')).toBe('/projects/FLT/backlog');
    expect(planned.el.querySelector('app-board-column')).toBeNull();
    expect(planned.el.querySelector('app-filter-bar')).toBeNull();
    expect([...planned.el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
    planned.link('Show all open issues')?.click();
    await planned.fixture.whenStable();
    expect(planned.router.url).toBe('/?scope=open');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const idle = await render({ [BOARD_GET]: ok(none) });
    expect(words(idle.el.querySelector('.no-sprint .alone'))).toBe('No sprint is running.');
  });

  it('shows the empty board, and the empty result of filters', async () => {
    const empty = { ...BOARD, scope: 'open', sprint: null, cards: [], done: [] } satisfies Board;
    const member = await render({ [BOARD_GET]: ok(empty) });
    expect(words(member.el.querySelector('app-empty-state'))).toContain(
      'No open issues. Add issues from the issue list or the backlog.',
    );
    expect(member.el.querySelector('app-board-column')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const viewer = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' } satisfies ProjectDetail),
      [BOARD_GET]: ok(empty),
    });
    expect(words(viewer.el.querySelector('app-empty-state'))).toBe('No open issues.');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const filtered = await render(
      { [`${BOARD_GET}?priority=high`]: ok({ ...BOARD, cards: [], done: [] }) },
      { url: '/?priority=high' },
    );
    expect(words(filtered.el.querySelector('app-empty-state'))).toContain(
      'No card matches these filters.',
    );
    filtered.button('Clear filters')?.click();
    await filtered.fixture.whenStable();
    expect(filtered.router.url).toBe('/');
  });

  it('keeps the scope when the filters are cleared', async () => {
    const { button, router, fixture } = await render(
      {
        [`${BOARD_GET}?scope=sprint&priority=high`]: ok({ ...BOARD, cards: [], done: [] }),
      },
      { url: '/?scope=sprint&priority=high' },
    );
    button('Clear filters')?.click();
    await fixture.whenStable();
    expect(router.url).toBe('/?scope=sprint');
  });

  it('sends the filters of the URL without status, and offers no Status pill', async () => {
    const { el, boardGets } = await render(
      { [`${BOARD_GET}?assignee=me`]: ok(BOARD) },
      { url: '/?status=Done&assignee=me' },
    );
    expect(boardGets()[0]).toBe('/projects/FLT/board?assignee=me');
    const pills = [...el.querySelectorAll('app-filter-bar button[aria-haspopup]')].map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(pills).not.toContain('Status');
    expect(pills).toContain('Type');
  });

  it('shows "Show more" once under the header when there are more cards, without a number', async () => {
    const more = `${BOARD_GET}?${SINCE}&cursor=c1`;
    const held = gate();
    const { el, button, fixture, boardGets } = await render(
      {
        [BOARD_GET]: ok({ ...BOARD, nextCursor: 'c1' }),
        [more]: [
          'offline',
          ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
        ],
      },
      { held: { [`GET /projects/FLT/board?${SINCE}&cursor=c1`]: held.promise } },
    );
    held.open();
    expect(words(el.querySelector('.more'))).toBe('Some cards are not shown yet. Show more');
    expect(el.querySelectorAll('.more')).toHaveLength(1);
    button('Show more')?.click();
    await fixture.whenStable();
    expect(words(el.querySelector('.more [role="alert"]'))).toBe('More cards could not be loaded.');
    button('Try again')?.click();
    await fixture.whenStable();
    expect(boardGets().filter((path) => path.endsWith('cursor=c1'))).toHaveLength(2);
    expect(el.querySelector('.more')).toBeNull();
    expect(el.querySelector('li[data-key="FLT-600"]')).not.toBeNull();
  });

  it('shows the loading, failed and missing states', async () => {
    const held = gate();
    const loading = await render({}, { held: { [BOARD_GET]: held.promise }, settle: false });
    expect(words(loading.el.querySelector('[role="status"]'))).toBe('Loading the board…');
    expect(loading.el.querySelector('app-board-column')).toBeNull();
    held.open();
    await loading.fixture.whenStable();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const failed = await render({ [BOARD_GET]: [{ status: 500 }, ok(BOARD)] });
    expect(words(failed.el.querySelector('[role="alert"]'))).toBe(
      'The board could not be loaded. Check your connection and try again.',
    );
    failed.button('Try again')?.click();
    await failed.fixture.whenStable();
    expect([...failed.el.querySelectorAll('h1')].map(words)).toEqual(['Sprint 14']);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const missing = await render({
      'GET /projects/FLT': {
        status: 404,
        body: { statusCode: 404, code: 'project_not_found', message: 'x' },
      },
    });
    expect(words(missing.el.querySelector('h1'))).toBe('Project not found');
    expect(missing.link('All projects')?.getAttribute('href')).toBe('/');
  });

  it('shows no handle, no Move to and no copy line to a Viewer, nor yet to a Member, and the same read-only board in an archived project', async () => {
    for (const project of [
      { ...FLEET, role: 'Viewer' },
      FLEET,
      { ...FLEET, archivedAt: '2026-11-22T10:00:00.000Z' },
    ] satisfies ProjectDetail[]) {
      const { el } = await render({ 'GET /projects/FLT': ok(project) });
      expect(el.querySelectorAll('app-board-card').length).toBeGreaterThan(0);
      expect(el.querySelector('app-board-handle')).toBeNull();
      expect(el.querySelector('[aria-keyshortcuts]')).toBeNull();
      expect(el.textContent).not.toContain('Copy line for assistant');
      expect(el.textContent).not.toContain('Alt (Option on a Mac)');
      if (project.archivedAt)
        expect(words(el.querySelector('app-banner'))).toContain(
          'Fleet is archived. It is read-only.',
        );
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  it('loads the board again when the tab becomes visible, keeping the visit and the board on screen', async () => {
    const held = gate();
    const { el, fixture, boardGets } = await render(
      {},
      { held: { [`GET /projects/FLT/board?${SINCE}`]: held.promise } },
    );
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(el.querySelectorAll('app-board-column').length).toBe(6);
    expect(el.querySelector('[role="status"]')).toBeNull();
    held.open();
    await fixture.whenStable();
    expect(boardGets()).toEqual(['/projects/FLT/board', `/projects/FLT/board?${SINCE}`]);
  });

  it('fades the board in after the skeleton, and not when it came at once', async () => {
    const quick = await render();
    expect(quick.el.querySelector('.board')?.classList.contains('wl-fade-in')).toBe(false);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const held = gate();
    const late = await render({}, { held: { [BOARD_GET]: held.promise }, settle: false });
    late.el.querySelector('.wl-skeleton')?.dispatchEvent(
      Object.assign(new Event('animationstart', { bubbles: true }), {
        animationName: 'wl-fade-in',
      }),
    );
    held.open();
    await late.fixture.whenStable();
    expect(late.el.querySelector('.board')?.classList.contains('wl-fade-in')).toBe(true);
  });

  it('shows one column at a time below 600 px, chosen with the Column select', async () => {
    media({ narrow: true });
    const { el, fixture } = await render();
    const select = el.querySelector('app-select') as HTMLElement;
    expect(words(el.querySelector('app-form-field label'))).toBe('Column');
    expect(el.querySelectorAll('app-board-column')).toHaveLength(1);
    expect(el.querySelector('app-board-done-panel')).toBeNull();
    (select.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options.map((option) => words(option.querySelector('.tw\\:sr-only')))).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done and Closed',
    ]);
    (options.at(-1) as HTMLElement).click();
    await fixture.whenStable();
    expect(el.querySelector('app-board-column')).toBeNull();
    expect(el.querySelector('app-board-done-panel')).not.toBeNull();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    // A project of the simple template names its panel by its one done status.
    const simple = {
      ...FLEET,
      statuses: FLEET.statuses.filter((s) => s.name !== 'Closed'),
    } satisfies ProjectDetail;
    const one = await render({ 'GET /projects/FLT': ok(simple) });
    (one.el.querySelector('app-select button') as HTMLButtonElement).click();
    await one.fixture.whenStable();
    expect(
      words(
        [...document.querySelectorAll('[role="option"]')].at(-1)?.querySelector('.tw\\:sr-only'),
      ),
    ).toBe('Done');
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  it('draws a card of a status that comes later in the workflow in that status’s column', async () => {
    const { el } = await render({
      [BOARD_GET]: ok({
        ...BOARD,
        cards: [...BOARD.cards, boardCard('FLT-700', { status: status('In QA') })],
      }),
    });
    expect(
      el.querySelectorAll('app-board-column')[5]?.querySelector('li[data-key="FLT-700"]'),
    ).not.toBeNull();
  });

  it('keeps focus on Show more while it is busy, fails and is tried again, and gives it to the first new card after the last page', async () => {
    const more = `${BOARD_GET}?${SINCE}&cursor=c1`;
    const { el, fixture } = await render({
      [BOARD_GET]: ok({ ...BOARD, nextCursor: 'c1' }),
      [more]: [
        'offline',
        ok({ ...BOARD, cards: [boardCard('FLT-600')], done: [], nextCursor: null }),
      ],
    });
    const control = el.querySelector<HTMLButtonElement>('.more button');
    control?.focus();
    control?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(control);
    expect(words(control)).toBe('Try again');
    expect(control?.hasAttribute('aria-busy')).toBe(false);
    control?.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect(el.querySelector('.more')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('li[data-key="FLT-600"] a'));
  });

  it('says when a filter change could not be loaded, keeps the cards and what they show, and tries again', async () => {
    const high = `${BOARD_GET}?priority=high&${SINCE}`;
    const { el, go, button, fixture } = await render({
      [high]: ['offline', ok({ ...BOARD, cards: [BOARD.cards[0]!] })],
    });
    await go('/?priority=high');
    expect(words(el.querySelector('.summary [role="alert"]'))).toBe(
      'The board could not be updated.',
    );
    expect(words(el.querySelector('app-result-summary'))).toBe('Showing all issues.');
    expect(el.querySelectorAll('app-board-card').length).toBe(BOARD.cards.length);
    button('Try again')?.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect(el.querySelector('.summary [role="alert"]')).toBeNull();
    expect(words(el.querySelector('app-result-summary'))).toBe(
      'Showing issues matching your filters.',
    );
    expect(el.querySelectorAll('app-board-card').length).toBe(1);
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('says a scope change that could not be loaded on its own line, with Try again', async () => {
    const { el, go } = await render({ [`${BOARD_GET}?scope=open&${SINCE}`]: 'offline' });
    await go('/?scope=open');
    expect(words(el.querySelector('.summary [role="alert"]'))).toBe(
      'The board could not be updated.',
    );
    expect(
      el.querySelector('nav[aria-label="Board scope"] a[aria-current]')?.textContent,
    ).toContain('Sprint 14');
  });

  it('says on the no-sprint state too that the board for all open issues could not be loaded', async () => {
    const none = { ...BOARD, sprint: null, cards: [], done: [] } satisfies Board;
    const { link, el, fixture, button } = await render({
      [BOARD_GET]: ok(none),
      [`${BOARD_GET}?scope=open&${SINCE}`]: 'offline',
    });
    link('Show all open issues')?.click();
    await fixture.whenStable();
    expect(words(el.querySelector('.summary [role="alert"]'))).toBe(
      'The board could not be updated.',
    );
    expect(button('Try again')).toBeDefined();
  });

  it('puts focus on the heading when Show all open issues takes the no-sprint state away', async () => {
    const none = { ...BOARD, sprint: null, cards: [], done: [] } satisfies Board;
    const { link, el, fixture } = await render({
      [BOARD_GET]: ok(none),
      [`${BOARD_GET}?scope=open&${SINCE}`]: ok({ ...BOARD, scope: 'open' }),
    });
    link('Show all open issues')?.focus();
    link('Show all open issues')?.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect(el.querySelector('app-board-column')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });

  it('says "Last day" on the sprint’s last working day, as the sprint card does', async () => {
    const { el } = await render({ [BOARD_GET]: ok({ ...BOARD, today: '2026-11-26' }) });
    expect(words(el.querySelector('.days'))).toBe('Last day');
  });

  it('offers no way to add issues on the empty board of an archived project', async () => {
    const empty = { ...BOARD, scope: 'open', sprint: null, cards: [], done: [] } satisfies Board;
    const { el } = await render({
      'GET /projects/FLT': ok({
        ...FLEET,
        archivedAt: '2026-11-20T10:00:00.000Z',
      } satisfies ProjectDetail),
      [BOARD_GET]: ok(empty),
    });
    expect(words(el.querySelector('app-empty-state'))).toBe('No open issues.');
  });

  it('shows the sprint meter once to every reader, after the goal in the header', async () => {
    const { el } = await render();
    const meters = [...el.querySelectorAll('app-sprint-meter')];
    expect(meters).toHaveLength(2);
    // One for wide windows beside the heading, one under the goal below the split: CSS shows one.
    expect(el.querySelector('.meter-wide app-sprint-meter')).not.toBeNull();
    expect(el.querySelector('.lead .meter-narrow app-sprint-meter')).not.toBeNull();
  });
});
