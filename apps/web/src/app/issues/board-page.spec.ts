import { Clipboard } from '@angular/cdk/clipboard';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  Board,
  BoardCard,
  BoardMoved,
  PersonRef,
  ProjectDetail,
  Status,
  Via,
} from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { fakeLive } from '../live/testing';
import { ANNA } from '../session/testing';
import { runningTransition } from '../ui/atoms/testing';
import { ToastService } from '../toasts/toast.service';
import type { NewIssueCreated } from './new-issue';
import { reordering } from '../ui/atoms/reorder-motion';
import { NOW } from '../ui/format/now';
import { previewDialog } from '../commands/preview-ref';
import { PreviewGesture } from '../commands/preview-gesture';
import { BoardPage, LEAVE_MS } from './board-page';
import { BoardStore } from './board.store';
import { walkLanes } from './board';
import type { BoardDrop } from './board-drag';
import {
  BOARD,
  boardCard,
  FLEET,
  fleetIssue,
  NEW_ISSUE_VERB,
  offeredNewIssue,
  PEOPLE,
  status,
} from './testing';
import { setRoute } from '../../route-testing';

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
const MOVE = 'POST /projects/FLT/board/move';
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
const refused = (code: number, word: string): Reply => ({
  status: code,
  body: { statusCode: code, code: word, message: word },
});
const moved = (key: string, name: string, extra: Partial<BoardMoved> = {}): Reply =>
  ok({
    key,
    status: status(name),
    resolution: null,
    lastChange: {
      kind: 'transitioned',
      field: 'status',
      newDisplay: name,
      actor: PEOPLE.anna,
      via: 'web',
      clientName: null,
      at: '2026-11-23T09:30:00.000Z',
    },
    version: 2,
    move: null,
    ...extra,
  } satisfies BoardMoved);
/** Fleet with To do refused from Reopened (board-c-moves frames 01 and 10). */
const NARROW: ProjectDetail = {
  ...FLEET,
  transitions: FLEET.transitions
    .filter((t) => t.toStatusId !== status('To do').id)
    .concat(
      FLEET.statuses
        .filter((s) => s.name !== 'Reopened' && s.name !== 'To do')
        .map((s, i) => ({
          id: `00000000-0000-7000-8000-0000000009${String(i).padStart(2, '0')}`,
          name: 'To do',
          fromStatusId: s.id,
          toStatusId: status('To do').id,
        })),
    ),
};

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** `narrow`: the window is under 600 px (the one-column board); `split`: under 900 px (no drag); `reduce`: reduced motion. */
function media({
  narrow = false,
  split = narrow,
  reduce = false,
}: { narrow?: boolean; split?: boolean; reduce?: boolean } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches:
      (narrow && query.includes('600px')) ||
      (split && query.includes('900px')) ||
      (reduce && query.includes('reduce')),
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
  setRoute('params', { key: 'FLT' });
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

  it('loads the board of the route’s key and shows the sprint header: the title, then the sprint’s name, meter, days left and goal on one line', async () => {
    const { el, boardGets } = await render();
    expect(boardGets()).toEqual(['/projects/FLT/board']);
    expect([...el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
    expect(words(el.querySelector('app-page-header .lead .sprint'))).toBe('Sprint 14');
    expect(
      el.querySelector('app-page-header nav[actions][aria-label="Board scope"]'),
    ).not.toBeNull();
    expect(el.querySelector('app-page-header .filters app-filter-bar')).not.toBeNull();
    expect(words(el.querySelector('.goal'))).toBe(BOARD.sprint?.goal);
    expect(el.querySelector('app-sprint-meter')).not.toBeNull();
    expect(words(el.querySelector('.days'))).toBe('4 working days left');
  });

  it('takes the strip and the open Done column back to their top when the board’s own address is followed again (the sidebar’s Board link: the router skips it)', async () => {
    const { el, router, fixture } = await render({}, { url: '/projects/FLT/board' });
    const scrolled = [el.querySelector('.strip'), el.querySelector('app-board-done-panel')].map(
      (scroller) => {
        Object.defineProperty(scroller, 'scrollTop', { value: 480, writable: true });
        return scroller as HTMLElement;
      },
    );
    await router.navigateByUrl('/projects/FLT/board');
    await fixture.whenStable();
    expect(scrolled.map((scroller) => scroller.scrollTop)).toEqual([0, 0]);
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

  describe('the lane switcher while the strip holds one lane (the owner, 2026-12-24)', () => {
    /** The strip `width` px wide inside its scroll bar, the page 1000 (jsdom lays nothing out). */
    let width = 0;
    beforeEach(() =>
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('strip') ? width : 1000;
        },
      }),
    );
    afterEach(() => delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth);
    const OPEN = ['To do', 'Reopened', 'In progress', 'Code review', 'Ready for QA', 'In QA'];
    const lanes = (el: HTMLElement) => [
      ...el.querySelectorAll<HTMLButtonElement>('app-board-lane-switch nav button'),
    ];
    const current = (el: HTMLElement) =>
      lanes(el).flatMap((lane) =>
        lane.getAttribute('aria-current') === 'true' ? [words(lane)] : [],
      );

    it('names the open lanes above the strip, before it in the focus order, the first in view, while the strip is narrower than two lanes (616 px), and the strip rests on whole lanes; from 616 neither', async () => {
      width = 615;
      const { el } = await render();
      const nav = el.querySelector('app-board-lane-switch nav');
      const strip = el.querySelector('.strip')!;
      const one = {
        label: nav?.getAttribute('aria-label'),
        lanes: lanes(el).map(words),
        glyphs: lanes(el).filter((lane) => lane.querySelector('app-status-glyph')).length,
        current: current(el),
        before: !!(nav!.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING),
        snaps: strip.classList.contains('one-lane'),
      };
      TestBed.resetTestingModule();
      width = 616;
      const two = await render();
      expect([
        one,
        two.el.querySelector('app-board-lane-switch'),
        two.el.querySelector('.one-lane'),
      ]).toEqual([
        { label: 'Lanes', lanes: OPEN, glyphs: 6, current: ['To do'], before: true, snaps: true },
        null,
        null,
      ]);
    });

    it('brings the pressed lane to the strip’s start, smoothly, at once under reduced motion, and marks the lane the strip shows as it scrolls', async () => {
      width = 480;
      const { el, fixture } = await render();
      const strip = el.querySelector<HTMLElement>('.strip')!;
      el.querySelectorAll<HTMLElement>('app-board-column').forEach((lane, i) =>
        Object.defineProperty(lane, 'offsetLeft', { value: 4 + i * 488 }),
      );
      const scrollTo = vi.fn();
      strip.scrollTo = scrollTo;
      lanes(el)[2]!.click();
      media({ reduce: true });
      lanes(el)[5]!.click();
      Object.defineProperty(strip, 'scrollLeft', { value: 976, configurable: true });
      strip.dispatchEvent(new Event('scroll'));
      await fixture.whenStable();
      expect([scrollTo.mock.calls, current(el)]).toEqual([
        [[{ left: 976, behavior: 'smooth' }], [{ left: 2440, behavior: 'instant' }]],
        ['In progress'],
      ]);
    });

    it('shows nothing on a board of one open lane, which has none to switch to (minors round 6, review minor 1)', async () => {
      width = 480;
      const one = {
        ...FLEET,
        statuses: FLEET.statuses.filter((s) => s.category === 'done' || s.name === 'To do'),
      } satisfies ProjectDetail;
      const { el } = await render({ 'GET /projects/FLT': ok(one) });
      expect([
        el.querySelectorAll('app-board-column').length,
        el.querySelector('app-board-lane-switch'),
        el.querySelector('.one-lane'),
      ]).toEqual([1, null, null]);
    });

    it('shows nothing below 600 px, where the Column select picks the column', async () => {
      width = 480;
      media({ narrow: true });
      const { el } = await render();
      expect([
        el.querySelector('app-form-field'),
        el.querySelector('app-board-lane-switch'),
      ]).toEqual([expect.anything(), null]);
    });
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

  it('switches the scope through the URL', async () => {
    const open = { ...BOARD, scope: 'open' } satisfies Board;
    const { el, go, boardGets } = await render({
      [`${BOARD_GET}?scope=open&${SINCE}`]: ok(open),
    });
    const nav = el.querySelector('nav[aria-label="Board scope"]') as HTMLElement;
    const links = () => [...nav.querySelectorAll('a')];
    expect(links().map(words)).toEqual(['Sprint', 'All open']);
    expect(links().map((a) => a.getAttribute('aria-current'))).toEqual(['page', null]);
    expect(nav.querySelector('[role="tab"]')).toBeNull();
    expect(links()[1]?.getAttribute('href')).toBe('/?scope=open');
    await go('/?scope=open');
    expect(boardGets().at(-1)).toBe(`/projects/FLT/board?scope=open&${SINCE}`);
    expect([...el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
    expect(words(el.querySelector('app-page-header .lead'))).toBe('Every open issue');
    expect(el.querySelector('.goal')).toBeNull();
    expect(el.querySelector('app-sprint-meter')).toBeNull();
    expect(links().map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
  });

  it('draws no scope switch for a project that runs no sprints (a kanban project, or one with sprints off), and keeps the rest of the header', async () => {
    const { el } = await render({
      [BOARD_GET]: ok({ ...BOARD, scope: 'open', sprint: null, runsSprints: false }),
    });
    expect(el.querySelector('nav[aria-label="Board scope"]')).toBeNull();
    expect(el.querySelector('app-page-header')?.textContent).not.toMatch(/sprint/i);
    expect([...el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
    expect(words(el.querySelector('app-page-header .lead'))).toBe('Every open issue');
    expect(el.querySelector('app-page-header app-new-issue-button')).not.toBeNull();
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
    const stage = member.el.querySelector('app-empty-state');
    expect([
      stage?.hasAttribute('data-fill'),
      stage?.querySelectorAll('circle.pulse').length,
      words(stage?.querySelector('h2')),
      words(stage?.querySelector('.wl-lead')),
      [...(stage?.querySelectorAll('.go > *') ?? [])].map(words),
      stage?.querySelector('.link a')?.getAttribute('href'),
    ]).toEqual([
      true,
      6,
      'The board fills as work starts',
      'Open issues of Fleet show here as cards, one column for each status.',
      ['New issue', 'or press C anywhere'],
      '/projects/FLT/backlog',
    ]);
    // No filter line over a board with no card (as Issues' first use): no filters, no changed filter, no since-line.
    expect([
      member.el.querySelector('app-board-column'),
      member.el.querySelector('app-page-header [filters]'),
    ]).toEqual([null, null]);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const viewer = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' } satisfies ProjectDetail),
      [BOARD_GET]: ok(empty),
    });
    expect(
      [...viewer.el.querySelectorAll('app-empty-state h2, app-empty-state p')].map(words),
    ).toEqual(['No open issues', 'Cards show here once Fleet has open issues.']);
    expect(viewer.el.querySelector('app-page-header [filters]')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const filtered = await render(
      { [`${BOARD_GET}?priority=high`]: ok({ ...BOARD, cards: [], done: [] }) },
      { url: '/?priority=high' },
    );
    expect(words(filtered.el.querySelector('app-empty-state'))).toContain(
      'No card matches these filters.',
    );
    // Filters asked for keep their line, so one can be taken off there.
    expect(filtered.el.querySelector('app-page-header [filters] app-filter-bar')).not.toBeNull();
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

  it('sends the filters of the URL without status and sprint, and offers no Status or Sprint pill', async () => {
    const { el, boardGets } = await render(
      { [`${BOARD_GET}?assignee=me`]: ok(BOARD) },
      { url: '/?status=Done&assignee=me&sprint=14' },
    );
    expect(boardGets()[0]).toBe('/projects/FLT/board?assignee=me');
    const pills = [...el.querySelectorAll('app-filter-bar button[aria-haspopup]')].map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(pills).not.toContain('Status');
    expect(pills).not.toContain('Sprint');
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

  it('draws the skeleton as the board will stand: a column for each open lane once the project answered, and Done as its rail when the person folded it (minors round 2)', async () => {
    localStorage.setItem('wilco.board-done', 'folded');
    // A first visit in this browser (the boards drawn before this spec keep their lanes).
    for (const name of Object.keys(localStorage))
      if (name.startsWith('wilco.board-lanes:')) localStorage.removeItem(name);
    const held = gate();
    const { el, fixture } = await render(
      {},
      { held: { [BOARD_GET]: held.promise }, settle: false },
    );
    const open = FLEET.statuses.filter((each) => each.category !== 'done').length;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelectorAll('app-board-skeleton .column')).toHaveLength(open);
    });
    const done = ['.rail', '.panel', '.since'].map(
      (part) => !!el.querySelector(`app-board-skeleton ${part}`),
    );
    held.open();
    await fixture.whenStable();
    localStorage.removeItem('wilco.board-done');
    // A first visit: no since-line to hold room for.
    expect(done).toEqual([true, false, false]);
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
    expect([...failed.el.querySelectorAll('h1')].map(words)).toEqual(['Board']);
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

  it('shows no handle, no Move to and no copy line to a Viewer, and the same read-only board in an archived project, where Alt+Arrow moves nothing', async () => {
    for (const project of [
      { ...FLEET, role: 'Viewer' },
      { ...FLEET, archivedAt: '2026-11-22T10:00:00.000Z' },
    ] satisfies ProjectDetail[]) {
      const { el, fixture, server } = await render({ 'GET /projects/FLT': ok(project) });
      expect(el.querySelectorAll('app-board-card').length).toBeGreaterThan(0);
      expect(el.querySelector('app-board-handle')).toBeNull();
      // J's Next changed is no move: a Viewer has it too.
      expect(el.querySelector('[aria-keyshortcuts]:not([aria-keyshortcuts="J"])')).toBeNull();
      expect(el.textContent).not.toContain('Copy line for assistant');
      expect(el.textContent).not.toContain('Alt (Option on a Mac)');
      const link = el.querySelector<HTMLElement>('li[data-key="FLT-449"] a');
      link?.focus();
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      link?.dispatchEvent(event);
      await fixture.whenStable();
      expect(event.defaultPrevented).toBe(false);
      expect(
        server.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/move')),
      ).toEqual([]);
      if (project.archivedAt)
        expect(words(el.querySelector('app-banner'))).toContain(
          'Fleet is archived. It is read-only.',
        );
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  it('offers the command menu New issue with C while its button shows, opening the dialog with the typed title; none for a Viewer or in an archived project', async () => {
    const { fixture } = await render();
    expect(offeredNewIssue()).toMatchObject(NEW_ISSUE_VERB);
    offeredNewIssue()?.open?.({ title: 'Gate log', returnTo: null });
    await vi.waitFor(() =>
      expect(
        document.querySelector<HTMLTextAreaElement>('app-new-issue-dialog textarea.title')?.value,
      ).toBe('Gate log'),
    );
    fixture.destroy();
    for (const project of [
      { ...FLEET, role: 'Viewer' as const },
      { ...FLEET, archivedAt: '2026-11-22T10:00:00.000Z' },
    ]) {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      await render({ 'GET /projects/FLT': ok(project satisfies ProjectDetail) });
      expect(offeredNewIssue()).toBeUndefined();
    }
  });

  // Minors round 5 m2: the board hands its keys to the early C (`earlyNewIssue`), as Issues and Backlog do.
  it('opens New issue for a C pressed while the project is still read, once its button is drawn', async () => {
    const project = gate();
    await render({}, { held: { 'GET /projects/FLT': project.promise }, settle: false });
    const c = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    document.body.dispatchEvent(c);
    project.open();
    await vi.waitFor(() => expect(document.querySelector('app-new-issue-dialog')).not.toBeNull());
    expect(c.defaultPrevented).toBe(true);
  });

  it('gives a Member the Move to handle on cards and panel rows, with the keyboard sentence', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('app-board-card app-board-handle')).toHaveLength(BOARD.cards.length);
    expect(el.querySelectorAll('app-board-done-panel app-board-handle')).toHaveLength(
      BOARD.done.length,
    );
    const hint = el.querySelector('#wl-board-keys');
    expect(words(hint)).toBe(
      'Move a card with Alt (Option on a Mac) and the arrow keys, or with its Move button.',
    );
    expect(hint?.classList.contains('tw:sr-only')).toBe(true);
    const handle = el.querySelector('li[data-key="FLT-449"] app-board-handle button');
    expect(handle?.getAttribute('aria-describedby')).toBe('wl-board-keys');
    expect(handle?.getAttribute('aria-label')).toBe('Move FLT-449');
  });

  it('reads the board again on a live catch-up (a return to the tab), quietly, keeping the visit and the board on screen', async () => {
    const held = gate();
    const { el, fixture, boardGets } = await render(
      {},
      { held: { [`GET /projects/FLT/board?${SINCE}`]: held.promise } },
    );
    void fakeLive().tell();
    fixture.detectChanges();
    expect(el.querySelectorAll('app-board-column').length).toBe(6);
    expect(el.querySelector('[role="status"]')).toBeNull();
    held.open();
    await fixture.whenStable();
    expect(boardGets()).toEqual(['/projects/FLT/board', `/projects/FLT/board?${SINCE}`]);
  });

  it('reads the board on a nudge and tags a card someone else changed just now, not the person’s own, and not on a catch-up', async () => {
    const [theirs, mine] = BOARD.cards as [BoardCard, BoardCard];
    const change = (
      actor: PersonRef,
      at: string,
      via: Via = 'web',
      clientName: string | null = null,
    ) => ({
      kind: 'transitioned',
      field: 'status',
      newDisplay: 'In progress',
      actor,
      via,
      clientName,
      at,
    });
    const changed: Board = {
      ...BOARD,
      cards: BOARD.cards.map((card) =>
        card.key === theirs.key
          ? {
              ...card,
              lastChange: change(PEOPLE.piotr, '2026-11-23T09:05:00.000Z', 'mcp', 'Claude Code'),
            }
          : card.key === mine.key
            ? { ...card, lastChange: change(PEOPLE.anna, '2026-11-23T09:06:00.000Z') }
            : card,
      ),
    };
    const { el, fixture, boardGets } = await render({ [`${BOARD_GET}?${SINCE}`]: ok(changed) });
    await fakeLive().tell({ project: 'DPF', keys: ['DPF-1'] });
    expect(boardGets()).toHaveLength(1);
    await fakeLive().tell({ project: 'FLT', keys: [theirs.key] });
    await fixture.whenStable();
    expect(boardGets()).toHaveLength(2);
    const card = (key: string) => el.querySelector(`li[data-key="${key}"]`);
    expect(words(card(theirs.key)?.querySelector('app-who-tag'))).toBe('Piotr · Claude Code');
    expect(card(theirs.key)?.querySelector('app-who-tag')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(words(card(theirs.key)?.querySelector('.foot .last'))).toContain('Piotr · Claude Code');
    expect(card(mine.key)?.querySelector('app-who-tag')).toBeNull();
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it('reads once the first load has answered when a nudge came while it was on its way, and tags nothing that load showed (review 2026-12-12)', async () => {
    const [theirs] = BOARD.cards as [BoardCard];
    const changed: Board = {
      ...BOARD,
      cards: BOARD.cards.map((card) =>
        card.key === theirs.key
          ? {
              ...card,
              lastChange: {
                kind: 'transitioned',
                field: 'status',
                newDisplay: 'In progress',
                actor: PEOPLE.piotr,
                via: 'web',
                clientName: null,
                at: '2026-11-23T09:05:00.000Z',
              },
            }
          : card,
      ),
    };
    const first = gate();
    const { el, fixture, boardGets } = await render(
      { [BOARD_GET]: ok(changed), [`${BOARD_GET}?${SINCE}`]: ok(changed) },
      { held: { [BOARD_GET]: first.promise }, settle: false },
    );
    const told = fakeLive().tell({ project: 'FLT', keys: [theirs.key] });
    first.open();
    await told;
    await fixture.whenStable();
    expect(boardGets()).toEqual(['/projects/FLT/board', `/projects/FLT/board?${SINCE}`]);
    expect(el.querySelector('app-who-tag')).toBeNull();
  });

  it('tags nothing on release when a loud reload and a nudge met while the board was held and the board did not change', async () => {
    const [theirs] = BOARD.cards as [BoardCard];
    const changed: Board = {
      ...BOARD,
      cards: BOARD.cards.map((card) =>
        card.key === theirs.key
          ? {
              ...card,
              lastChange: {
                kind: 'transitioned',
                field: 'status',
                newDisplay: 'In progress',
                actor: PEOPLE.piotr,
                via: 'web',
                clientName: null,
                at: '2026-11-23T09:05:00.000Z',
              },
            }
          : card,
      ),
    };
    const { el, fixture, boardGets } = await render({
      [BOARD_GET]: ok(changed),
      [`${BOARD_GET}?${SINCE}`]: ok(changed),
    });
    const store = fixture.debugElement.injector.get(BoardStore);
    const release = store.hold();
    const reloaded = store.reload();
    const told = fakeLive().tell({ project: 'FLT', keys: [theirs.key] });
    release();
    await Promise.all([reloaded, told]);
    await fixture.whenStable();
    expect(boardGets()).toEqual(['/projects/FLT/board', `/projects/FLT/board?${SINCE}`]);
    expect(el.querySelector('app-who-tag')).toBeNull();
  });

  /** The move's answer (`moved` below is the narrow board's read). */
  const answered = moved;
  describe('the open Done column’s width (the owner, 2026-12-13)', () => {
    /** A board `width` px wide, measured as the page's observer measures it (jsdom lays nothing out). */
    function wide(width: number) {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly changed: () => void) {}
          observe() {
            this.changed();
          }
          disconnect() {
            return undefined;
          }
        },
      );
    }
    const key = `wilco.board-done-width:${ANNA.user.id}`;
    afterEach(() => localStorage.clear());

    // Six lanes beside 320 need 2356 px, beside 560 2596: at 2400 the width decides.
    it('decides the fold by the width the person gave it: without a choice, open only where every lane fits beside that width', async () => {
      wide(2400);
      const open = await render();
      const at320 = open.el.querySelector('app-board-done-panel') !== null;
      TestBed.resetTestingModule();
      localStorage.setItem(key, '560');
      const { el } = await render();
      expect([at320, el.querySelector('app-board-done-panel'), el.querySelector('.rail')]).toEqual([
        true,
        null,
        expect.anything(),
      ]);
    });

    it('widens by its grip within 320 and the most a lane and a half beside it leave, kept for the person, and a widened column is chosen open so it never folds under the pointer', async () => {
      wide(2400);
      const { el, fixture } = await render();
      const grip = () => el.querySelector<HTMLElement>('[role="separator"]')!;
      const rail = el.querySelector<HTMLElement>('app-board-done-rail')!;
      const press = async (name: string) => {
        grip().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
        await fixture.whenStable();
      };
      const now = () => [
        grip().getAttribute('aria-valuenow'),
        rail.style.getPropertyValue('--board-done-panel'),
      ];
      const at = [
        grip().getAttribute('aria-label'),
        grip().getAttribute('aria-valuemin'),
        grip().getAttribute('aria-valuemax'),
        ...now(),
      ];
      await press('ArrowLeft');
      const wider = now();
      await press('End');
      expect([at, wider, now(), el.querySelector('app-board-done-panel') !== null]).toEqual([
        ['Width of the Done column', '320', '560', '320', '320px'],
        ['336', '336px'],
        ['560', '560px'],
        true,
      ]);
      expect([localStorage.getItem(key), localStorage.getItem('wilco.board-done')]).toEqual([
        '560',
        'open',
      ]);
    });

    it('has no grip where the board leaves no room to widen it', async () => {
      // 871 px: a lane and a half beside 320 is all the board holds, so the column opened by the person is open at its least.
      localStorage.setItem('wilco.board-done', 'open');
      wide(871);
      const { el } = await render();
      expect([
        el.querySelector('app-board-done-panel') !== null,
        el.querySelector('[role="separator"]'),
      ]).toEqual([true, null]);
    });
  });

  describe('below 600 px, a card someone else moves out of the column on screen (next-020 set 3, option A)', () => {
    /** Anna's board with `moves` written by `actor`: each card key to the status named, at 09:05 (or `at`). FLT-501 stands in To do between FLT-527 and FLT-508. */
    const movedBy = (
      actor: PersonRef,
      moves: Record<string, string> = { 'FLT-501': 'In progress' },
      at = '2026-11-23T09:05:00.000Z',
    ): Board => ({
      ...BOARD,
      cards: BOARD.cards.map((card) => {
        const to = moves[card.key];
        return to
          ? {
              ...card,
              status: status(to),
              lastChange: {
                kind: 'transitioned',
                field: 'status',
                newDisplay: to,
                actor,
                via: 'web',
                clientName: null,
                at,
              },
            }
          : card;
      }),
    });
    const keys = (el: HTMLElement) =>
      [...el.querySelectorAll<HTMLElement>('app-board-column li[data-key]')].map(
        (li) => li.dataset['key'],
      );
    /** Renders Anna's narrow board and tells it Piotr (or `actor`) moved FLT-501, on fake timers: the pause is the spec's to run. */
    async function moved({ reduce = false, actor = PEOPLE.piotr, catchUp = false } = {}) {
      media({ narrow: true, reduce });
      const shown = await render({ [`${BOARD_GET}?${SINCE}`]: ok(movedBy(actor)) });
      expect(keys(shown.el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
      shown.el.querySelector<HTMLElement>('li[data-key="FLT-501"] a')?.focus();
      vi.useFakeTimers();
      const told = fakeLive().tell(catchUp ? {} : { project: 'FLT', keys: ['FLT-501'] });
      await vi.advanceTimersByTimeAsync(50);
      await told;
      await vi.advanceTimersByTimeAsync(50);
      return shown;
    }
    let slid = vi.fn();
    beforeEach(() => {
      slid = vi.fn(() => ({ finished: Promise.resolve(), cancel: () => undefined }));
      (HTMLElement.prototype as { animate?: unknown }).animate = slid;
    });
    afterEach(() => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    });

    it('stays in its place with their tag and its new last change, then slides out, and focus on it goes to the card that takes its place', async () => {
      const { el } = await moved();
      const leaving = el.querySelector('li[data-key="FLT-501"]');
      expect(keys(el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
      expect(words(leaving?.querySelector('app-who-tag'))).toBe('Piotr');
      expect(words(leaving?.querySelector('.foot .last'))).toContain(
        'Piotr moved this to In progress',
      );
      expect(document.activeElement).toBe(leaving?.querySelector('a'));
      // Nothing is said beyond what the board already says.
      expect(el.querySelector('[role="status"]')).toBeNull();
      await vi.advanceTimersByTimeAsync(LEAVE_MS - 200);
      expect(keys(el)).toContain('FLT-501');
      expect(slid).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      expect(slid).toHaveBeenCalledWith(
        [
          { transform: 'none', opacity: 1 },
          { transform: 'translateX(60%)', opacity: 0 },
        ],
        expect.objectContaining({ fill: 'forwards' }),
      );
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
      expect(document.activeElement).toBe(el.querySelector('li[data-key="FLT-508"] a'));
    });

    it('leaves together with another card moved in the same read, each saying its own line', async () => {
      media({ narrow: true });
      const { el } = await render({
        [`${BOARD_GET}?${SINCE}`]: ok(
          movedBy(PEOPLE.piotr, { 'FLT-501': 'In progress', 'FLT-508': 'Code review' }),
        ),
      });
      vi.useFakeTimers();
      const told = fakeLive().tell({ project: 'FLT', keys: ['FLT-501', 'FLT-508'] });
      await vi.advanceTimersByTimeAsync(50);
      await told;
      await vi.advanceTimersByTimeAsync(50);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
      expect(words(el.querySelector('li[data-key="FLT-501"] .foot .last'))).toContain(
        'Piotr moved this to In progress',
      );
      expect(words(el.querySelector('li[data-key="FLT-508"] .foot .last'))).toContain(
        'Piotr moved this to Code review',
      );
      await vi.advanceTimersByTimeAsync(LEAVE_MS + 100);
      expect(keys(el)).toEqual(['FLT-527']);
      expect(slid).toHaveBeenCalledTimes(2);
    });

    it('stays, as any card, when a later read puts it back in the column during the pause', async () => {
      media({ narrow: true });
      const back = movedBy(PEOPLE.piotr, { 'FLT-501': 'To do' }, '2026-11-23T09:06:00.000Z');
      const { el } = await render({
        [`${BOARD_GET}?${SINCE}`]: [ok(movedBy(PEOPLE.piotr)), ok(back)],
      });
      vi.useFakeTimers();
      for (let read = 0; read < 2; read++) {
        const told = fakeLive().tell({ project: 'FLT', keys: ['FLT-501'] });
        await vi.advanceTimersByTimeAsync(50);
        await told;
        await vi.advanceTimersByTimeAsync(50);
      }
      await vi.advanceTimersByTimeAsync(LEAVE_MS + 100);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
      expect(slid).not.toHaveBeenCalled();
    });

    it('is simply gone after the same pause under reduced motion', async () => {
      const { el } = await moved({ reduce: true });
      expect(keys(el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
      await vi.advanceTimersByTimeAsync(LEAVE_MS + 100);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
      expect(slid).not.toHaveBeenCalled();
    });

    it('leaves at once when the move is the person’s own', async () => {
      const { el } = await moved({ actor: PEOPLE.anna });
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
    });

    it('leaves at once when the move comes with a catch-up', async () => {
      const { el } = await moved({ catchUp: true });
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
    });

    it('leaves at once on Alt and an arrow, and moves nothing', async () => {
      const { el } = await moved();
      el.querySelector('li[data-key="FLT-501"] a')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
      );
      await vi.advanceTimersByTimeAsync(100);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
      expect(
        vi.mocked(fetch).mock.calls.filter(([input]) => String(input).includes('/board/move')),
      ).toEqual([]);
    });

    it('leaves at once on a press on its Move to, which opens nothing', async () => {
      const { el } = await moved();
      el.querySelector<HTMLButtonElement>(
        'li[data-key="FLT-501"] app-board-handle button',
      )?.click();
      await vi.advanceTimersByTimeAsync(100);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('waits for a pressed pointer to be let go', async () => {
      const { el } = await moved();
      el.querySelector('li[data-key="FLT-527"]')?.dispatchEvent(
        new Event('pointerdown', { bubbles: true }),
      );
      await vi.advanceTimersByTimeAsync(LEAVE_MS + 500);
      expect(keys(el)).toContain('FLT-501');
      window.dispatchEvent(new Event('pointerup'));
      await vi.advanceTimersByTimeAsync(300);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
    });

    /** Renders Anna's narrow board, then tells it of one read per answer, `apart` ms after the last. */
    async function reads(answers: readonly Board[], apart = 0) {
      media({ narrow: true });
      const shown = await render({ [`${BOARD_GET}?${SINCE}`]: answers.map(ok) });
      vi.useFakeTimers();
      for (const [read] of answers.entries()) {
        if (read) await vi.advanceTimersByTimeAsync(apart);
        const told = fakeLive().tell({ project: 'FLT', keys: ['FLT-501', 'FLT-508'] });
        await vi.advanceTimersByTimeAsync(50);
        await told;
        await vi.advanceTimersByTimeAsync(50);
      }
      return shown;
    }

    it('keeps each leaving card in its place when the card it stood after leaves too', async () => {
      const first = { 'FLT-508': 'Code review' };
      const { el } = await reads([
        movedBy(PEOPLE.piotr, first),
        movedBy(PEOPLE.piotr, { ...first, 'FLT-501': 'In progress' }, '2026-11-23T09:06:00.000Z'),
      ]);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-501', 'FLT-508']);
    });

    it('takes its whole pause again when a later read moves it again', async () => {
      const { el } = await reads(
        [
          movedBy(PEOPLE.piotr),
          movedBy(PEOPLE.piotr, { 'FLT-501': 'Code review' }, '2026-11-23T09:06:00.000Z'),
        ],
        1500,
      );
      expect(words(el.querySelector('li[data-key="FLT-501"] .foot .last'))).toContain(
        'Piotr moved this to Code review',
      );
      await vi.advanceTimersByTimeAsync(LEAVE_MS - 500);
      expect(keys(el)).toContain('FLT-501');
      await vi.advanceTimersByTimeAsync(600);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
    });

    it('leaves focus where the person moved it', async () => {
      const { el } = await moved();
      const kept = el.querySelector<HTMLElement>('li[data-key="FLT-527"] a');
      kept?.focus();
      await vi.advanceTimersByTimeAsync(LEAVE_MS + 100);
      expect(keys(el)).toEqual(['FLT-527', 'FLT-508']);
      expect(document.activeElement).toBe(kept);
    });

    it('never happens at 1440: Alt and an arrow move the card someone else just moved', async () => {
      const { el, server } = await render({
        [`${BOARD_GET}?${SINCE}`]: ok(movedBy(PEOPLE.piotr)),
        [MOVE]: answered('FLT-501', 'To do'),
      });
      const told = fakeLive().tell({ project: 'FLT', keys: ['FLT-501'] });
      await vi.waitFor(() => expect(el.querySelector('app-who-tag')).not.toBeNull());
      await told;
      const link = el.querySelector<HTMLElement>('li[data-key="FLT-501"] a');
      link?.focus();
      link?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }),
      );
      await vi.waitFor(() =>
        expect(
          server.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/move')),
        ).toHaveLength(1),
      );
    });
  });
  it('tags nobody on a catch-up read', async () => {
    const [theirs] = BOARD.cards as [BoardCard];
    const changed: Board = {
      ...BOARD,
      cards: BOARD.cards.map((card) =>
        card.key === theirs.key
          ? {
              ...card,
              lastChange: {
                kind: 'commented',
                field: null,
                newDisplay: null,
                actor: PEOPLE.piotr,
                via: 'web',
                clientName: null,
                at: '2026-11-23T09:05:00.000Z',
              },
            }
          : card,
      ),
    };
    const { el, fixture } = await render({ [`${BOARD_GET}?${SINCE}`]: ok(changed) });
    await fakeLive().tell();
    await fixture.whenStable();
    expect(el.querySelector('app-who-tag')).toBeNull();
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
    ).toContain('Sprint');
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
    expect([...el.querySelectorAll('app-empty-state h2, app-empty-state p')].map(words)).toEqual([
      'No open issues',
      'Cards show here once Fleet has open issues.',
    ]);
  });

  it('draws the sprint meter once in each place of the sprint’s line, after the sprint’s name: beside the title and under it, of which the sheet’s width shows one (board-head.css; flows/board.spec.ts looks at which)', async () => {
    const { el } = await render();
    const meters = [...el.querySelectorAll('app-sprint-meter')];
    expect(
      meters.map((meter) => [
        meter.parentElement?.classList.contains('ctx-beside') ? 'beside' : 'below',
        meter.previousElementSibling?.classList.contains('sprint'),
      ]),
    ).toEqual([
      ['beside', true],
      ['below', true],
    ]);
  });

  describe('labels on cards', () => {
    const [first, second] = BOARD.cards as [BoardCard, BoardCard];
    const LABELLED: Board = {
      ...BOARD,
      cards: [
        { ...first, labels: ['Offline', 'tablet'] },
        { ...second, labels: ['offline'] },
        ...BOARD.cards.slice(2),
      ],
    };
    const chip = (el: HTMLElement, key: string, name: string) =>
      [
        ...el.querySelectorAll<HTMLButtonElement>(
          `li[data-key="${key}"] app-label-chips button.label`,
        ),
      ].find((each) => words(each) === name);
    const title = (el: HTMLElement, key: string) =>
      el.querySelector(`li[data-key="${key}"] a.title`);

    it('filters the board by a pressed label through the URL, rings it, and puts focus on the card’s title', async () => {
      const { el, router, boardGets, fixture } = await render({
        [BOARD_GET]: ok(LABELLED),
        [`${BOARD_GET}?label=Offline&${SINCE}`]: ok({
          ...LABELLED,
          cards: LABELLED.cards.slice(0, 2),
        }),
      });
      chip(el, first.key, 'Offline')?.click();
      await fixture.whenStable();
      await fixture.whenStable();
      expect(router.url).toBe('/?label=Offline');
      expect(boardGets().at(-1)).toBe(`/projects/FLT/board?label=Offline&${SINCE}`);
      expect(words(el.querySelector('app-result-summary'))).toBe(
        'Showing issues labelled Offline.',
      );
      expect(el.querySelectorAll('app-board-card').length).toBe(2);
      expect(chip(el, second.key, 'offline')?.classList).toContain('on');
      expect(chip(el, first.key, 'tablet')?.classList).not.toContain('on');
      expect(document.activeElement).toBe(title(el, first.key));
    });

    it('takes a filtered label out of the URL when it is pressed again', async () => {
      const { el, router, fixture } = await render(
        {
          [`${BOARD_GET}?label=offline`]: ok({ ...LABELLED, cards: LABELLED.cards.slice(0, 2) }),
          [`${BOARD_GET}?${SINCE}`]: ok(LABELLED),
        },
        { url: '/?label=offline' },
      );
      chip(el, second.key, 'offline')?.click();
      await fixture.whenStable();
      await fixture.whenStable();
      expect(router.url).toBe('/');
      expect(document.activeElement).toBe(title(el, second.key));
    });

    it('puts focus on the Label pill when the pressed card leaves the board', async () => {
      const { el, router, fixture } = await render(
        {
          [`${BOARD_GET}?label=tablet`]: ok({ ...LABELLED, cards: [LABELLED.cards[0]!] }),
          [`${BOARD_GET}?label=Offline&label=tablet&${SINCE}`]: ok({
            ...LABELLED,
            cards: [LABELLED.cards[1]!],
          }),
        },
        { url: '/?label=tablet' },
      );
      chip(el, first.key, 'Offline')?.click();
      await fixture.whenStable();
      await fixture.whenStable();
      expect(router.url).toBe('/?label=Offline&label=tablet');
      expect(title(el, first.key)).toBeNull();
      expect(document.activeElement).toBe(
        el.querySelector('app-filter-pill.label-pill button.open'),
      );
    });
  });

  describe('epics on cards', () => {
    const [first, second] = BOARD.cards as [BoardCard, BoardCard];
    const OFFLINE = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const EPICS = {
      items: [
        {
          ...OFFLINE,
          status: status('In progress'),
          children: { todo: 3, inProgress: 2, done: 1 },
        },
      ],
      nextCursor: null,
    };
    const IN_EPIC: Board = {
      ...BOARD,
      cards: [
        { ...first, parent: OFFLINE },
        { ...second, parent: OFFLINE },
        ...BOARD.cards.slice(2),
      ],
    };
    const ONLY: Board = { ...IN_EPIC, cards: IN_EPIC.cards.slice(0, 2) };
    const tag = (el: HTMLElement, key: string) =>
      el.querySelector<HTMLButtonElement>(`li[data-key="${key}"] app-epic-shortcut button`);
    const title = (el: HTMLElement, key: string) =>
      el.querySelector(`li[data-key="${key}"] a.title`);

    it('filters the board by a pressed tag through the URL, rings it, names the epic on the Showing line with Show all and Open the epic, and puts focus on the card’s title', async () => {
      const { el, router, boardGets, fixture, server, button, link } = await render({
        [BOARD_GET]: ok(IN_EPIC),
        'GET /projects/FLT/epics?limit=100': ok(EPICS),
        [`${BOARD_GET}?epic=FLT-180&${SINCE}`]: ok(ONLY),
      });
      expect(tag(el, first.key)?.getAttribute('tabindex')).toBe('-1');
      tag(el, first.key)?.click();
      await fixture.whenStable();
      await fixture.whenStable();
      expect(router.url).toBe('/?epic=FLT-180');
      expect(boardGets().at(-1)).toBe(`/projects/FLT/board?epic=FLT-180&${SINCE}`);
      // The address names an epic: the epics are read for its name.
      expect(server.calls.some((call) => call.path === '/projects/FLT/epics?limit=100')).toBe(true);
      expect(el.querySelectorAll('app-board-card').length).toBe(2);
      expect(tag(el, second.key)?.classList).toContain('on');
      const line = el.querySelector('p.summary');
      expect(words(line?.querySelector('.epic-shown'))).toMatch(/^Showing the issues of /);
      expect(line?.querySelector('app-epic-tag')?.getAttribute('title')).toBe(OFFLINE.title);
      expect(button('Show all')).toBeTruthy();
      expect(link('Open the epic')?.getAttribute('href')).toBe('/issues/FLT-180');
      expect(button('Clear filters')).toBeUndefined();
      expect(document.activeElement).toBe(title(el, first.key));
    });

    const FILTERED = {
      [`${BOARD_GET}?epic=FLT-180`]: ok(ONLY),
      'GET /projects/FLT/epics?limit=100': ok(EPICS),
      [`${BOARD_GET}?${SINCE}`]: ok(IN_EPIC),
    };

    it('takes the epic out of the URL when its tag is pressed again', async () => {
      const { el, router, fixture } = await render(FILTERED, { url: '/?epic=FLT-180' });
      tag(el, second.key)?.click();
      await fixture.whenStable();
      await fixture.whenStable();
      expect(router.url).toBe('/');
      expect(document.activeElement).toBe(title(el, second.key));
    });

    it('takes the epic out of the URL with Show all', async () => {
      const { router, fixture, button } = await render(FILTERED, { url: '/?epic=FLT-180' });
      button('Show all')?.click();
      await fixture.whenStable();
      expect(router.url).toBe('/');
    });

    it('says "Showing issues without an epic." for "No epic", with Clear filters and no Open the epic', async () => {
      const { el, button, link } = await render(
        { [`${BOARD_GET}?epic=none`]: ok({ ...BOARD, cards: BOARD.cards.slice(2) }) },
        { url: '/?epic=none' },
      );
      expect(words(el.querySelector('app-result-summary'))).toBe('Showing issues without an epic.');
      expect(link('Open the epic')).toBeUndefined();
      expect(button('Clear filters')).toBeTruthy();
    });

    it('offers the Epic filter first on the board, before Type', async () => {
      const { el } = await render();
      const pills = [...el.querySelectorAll('app-filter-bar button[aria-haspopup]')].map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(pills.slice(0, 2)).toEqual(['Epic', 'Type']);
    });
  });

  describe('moving cards', () => {
    afterEach(() => {
      document.querySelector('.cdk-overlay-container')?.replaceChildren();
      delete (document as { startViewTransition?: unknown }).startViewTransition;
    });

    /** The page with the board ready, and what a move needs: a key pressed on a card, its menu, the panel, the posts. */
    async function board(routes: Record<string, Reply | readonly Reply[]> = {}, options = {}) {
      const page = await render(routes, options);
      const { el, fixture, server } = page;
      const item = (key: string) => el.querySelector<HTMLElement>(`li[data-key="${key}"]`);
      const handle = (key: string) =>
        item(key)?.querySelector<HTMLButtonElement>('app-board-handle button') ?? null;
      const press = async (key: string, arrow: string) => {
        const target = handle(key) ?? item(key)?.querySelector<HTMLElement>('a');
        target?.focus();
        const event = new KeyboardEvent('keydown', {
          key: arrow,
          altKey: true,
          bubbles: true,
          cancelable: true,
        });
        target?.dispatchEvent(event);
        await fixture.whenStable();
        return event;
      };
      const menu = async (key: string) => {
        handle(key)?.click();
        await fixture.whenStable();
        return [
          ...document.querySelectorAll<HTMLElement>('.cdk-overlay-container [role="menuitem"]'),
        ];
      };
      const pick = async (key: string, name: string) => {
        const items = await menu(key);
        items.find((each) => words(each) === name)?.click();
        await fixture.whenStable();
      };
      const panel = () =>
        document.querySelector<HTMLElement>('.cdk-overlay-container app-move-panel');
      const panelButton = (name: string) =>
        [...(panel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
          (each) => words(each) === name,
        );
      const moves = () =>
        server.calls
          .filter((call) => `${call.method} ${call.path}` === MOVE)
          .map((call) => call.body);
      const columnOf = (key: string) =>
        words(item(key)?.closest('app-board-column, section')?.querySelector('h2'));
      /** The page as the board's drag talks to it (BoardDrag's hooks): jsdom lays nothing out, so the drag's own pointer work is board-drag.spec's. */
      const view = () =>
        fixture.componentInstance as unknown as {
          lifted(card: BoardCard): void;
          dropped(drop: BoardDrop): void;
          landed(): void;
          dragHooks(): { enabled(): boolean; accepts(card: BoardCard, to: Status): boolean };
        };
      const cardOf = (key: string) => {
        const shown = (fixture.componentInstance as unknown as { board(): Board | null }).board();
        return [...(shown?.cards ?? []), ...(shown?.done ?? [])].find(
          (each) => each.key === key,
        ) as BoardCard;
      };
      /** A pick-up of `key`, as the drag tells it: `end` puts it back (Escape, a release outside), as the drag tells that. */
      const drag = (key: string) => {
        const card = cardOf(key);
        view().lifted(card);
        fixture.detectChanges();
        return {
          card,
          end: async () => {
            view().dropped({
              card,
              to: card.status,
              index: 0,
              within: true,
              previousIndex: 0,
              outside: true,
            });
            view().landed();
            await fixture.whenStable();
          },
        };
      };
      const drop = async (key: string, into: string, index: number, over = true) => {
        const card = cardOf(key);
        const lane = item(key)?.parentElement;
        view().lifted(card);
        view().dropped({
          card,
          to: status(into),
          index,
          within: card.status.name === into,
          previousIndex: [...(lane?.children ?? [])].indexOf(item(key) as Element),
          outside: !over,
        });
        view().landed();
        await fixture.whenStable();
      };
      return {
        ...page,
        item,
        handle,
        press,
        menu,
        pick,
        panel,
        panelButton,
        moves,
        columnOf,
        view,
        drag,
        drop,
      };
    }

    it('moves a card with Alt+ArrowRight to the next allowed column and says where', async () => {
      const { press, moves, columnOf, handle } = await board({
        [MOVE]: moved('FLT-449', 'In progress'),
      });
      const event = await press('FLT-449', 'ArrowRight');
      expect(event.defaultPrevented).toBe(true);
      expect(moves()).toEqual([
        {
          key: 'FLT-449',
          fromStatusId: status('Reopened').id,
          toStatusId: status('In progress').id,
        },
      ]);
      expect(columnOf('FLT-449')).toBe('In progress');
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-449 to In progress.'));
      expect(document.activeElement).toBe(handle('FLT-449'));
    });

    it('slides the cards of both columns on a keyboard or menu move, and not under reduced motion', async () => {
      const seen: string[][] = [];
      Object.assign(document, {
        startViewTransition: ({ update, types }: { update: () => void; types: string[] }) => {
          seen.push([...types, ...reordering()]);
          update();
          return { finished: Promise.resolve() };
        },
      });
      vi.stubGlobal('ViewTransition', { prototype: { types: null } });
      const { press, pick, item, fixture } = await board({
        [MOVE]: [moved('FLT-449', 'In progress'), ok({}), moved('FLT-449', 'In progress')],
      });
      await press('FLT-449', 'ArrowRight');
      expect(seen).toEqual([
        ['reorder', `board-${status('Reopened').id}`, `board-${status('In progress').id}`],
      ]);
      await pick('FLT-509', 'Move up');
      await fixture.whenStable();
      expect(seen.at(-1)).toEqual(['reorder', `board-${status('In progress').id}`]);
      expect(item('FLT-509')?.style.viewTransitionName).toBe('');
      media({ reduce: true });
      await press('FLT-449', 'ArrowDown');
      expect(seen).toHaveLength(2);
    });

    it('says when no column in that direction allows the card, naming the one beside it, and at the board’s ends', async () => {
      const { press, moves } = await board({ 'GET /projects/FLT': ok(NARROW) });
      await press('FLT-449', 'ArrowLeft');
      await vi.waitFor(() =>
        expect(announced()).toBe('FLT-449 cannot move to To do from Reopened.'),
      );
      await press('FLT-527', 'ArrowLeft');
      await vi.waitFor(() => expect(announced()).toBe('FLT-527 cannot move further left.'));
      await press('FLT-517', 'ArrowRight');
      await vi.waitFor(() => expect(announced()).toBe('FLT-517 cannot move further right.'));
      expect(moves()).toEqual([]);
    });

    it('moves a card with Alt+ArrowUp within its column, and says when it is already at the top', async () => {
      const { press, moves, item } = await board({
        [MOVE]: moved('FLT-450', 'Reopened'),
      });
      await press('FLT-450', 'ArrowUp');
      expect(moves()).toEqual([
        {
          key: 'FLT-450',
          fromStatusId: status('Reopened').id,
          toStatusId: status('Reopened').id,
          before: 'FLT-449',
        },
      ]);
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-450 above FLT-449.'));
      expect(item('FLT-450')?.nextElementSibling?.getAttribute('data-key')).toBe('FLT-449');
      await press('FLT-450', 'ArrowUp');
      await vi.waitFor(() => expect(announced()).toBe('FLT-450 is already at the top.'));
      expect(moves()).toHaveLength(1);
    });

    it('offers every move of a drag in the Move to menu', async () => {
      const { menu, fixture } = await board();
      const items = await menu('FLT-509');
      expect(items.map(words)).toEqual([
        'To do',
        'Reopened',
        'Code review',
        'Ready for QA',
        'In QA',
        'Done',
        'Closed',
        'Move up',
        'To the top',
        'Back to the backlog',
        'Copy line for assistant',
      ]);
      expect(items[0]?.querySelector('app-status-glyph')).not.toBeNull();
      document.querySelector('.cdk-overlay-container')?.replaceChildren();
      const row = await menu('FLT-516');
      expect(row.map(words)).toEqual([
        'To do',
        'Reopened',
        'In progress',
        'Code review',
        'Ready for QA',
        'In QA',
        'Done',
      ]);
      document.querySelector('.cdk-overlay-container')?.replaceChildren();
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const open = await board(
        { [`${BOARD_GET}?scope=open`]: ok({ ...BOARD, scope: 'open', nextCursor: 'c1' }) },
        { url: '/?scope=open' },
      );
      const kanban = (await open.menu('FLT-449')).map(words);
      expect(kanban).not.toContain('Back to the backlog');
      expect(kanban).not.toContain('To the bottom');
      expect(kanban).toContain('Move down');
      void fixture;
    });

    it('moves a closed card out of the panel with the keyboard and with Move to', async () => {
      const { press, pick, panel, panelButton, moves, columnOf, fixture } = await board({
        [MOVE]: [moved('FLT-516', 'Done'), moved('FLT-517', 'Reopened')],
      });
      await press('FLT-516', 'ArrowLeft');
      expect(moves()[0]).toEqual({
        key: 'FLT-516',
        fromStatusId: status('Closed').id,
        toStatusId: status('Done').id,
      });
      expect(columnOf('FLT-516')).toBe('Done');
      const up = await press('FLT-517', 'ArrowUp');
      expect(up.defaultPrevented).toBe(false);
      expect(moves()).toHaveLength(1);
      await pick('FLT-517', 'Reopened');
      expect(panel()).not.toBeNull();
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(moves()[1]).toEqual({
        key: 'FLT-517',
        fromStatusId: status('Closed').id,
        toStatusId: status('Reopened').id,
      });
      expect(columnOf('FLT-517')).toBe('Reopened');
    });

    it('ends a page’s view transition still running as the move panel opens (openDialog)', async () => {
      const { press, panel } = await board();
      const transition = runningTransition();
      try {
        await press('FLT-503', 'ArrowRight');
        expect(panel()).not.toBeNull();
        expect(transition.skipTransition).toHaveBeenCalledTimes(1);
      } finally {
        transition.end();
      }
    });

    it('opens the move panel for a status with resolutions, and for every status from the menu', async () => {
      const { press, pick, panel, panelButton, moves, item, handle, columnOf, fixture } =
        await board({ [MOVE]: moved('FLT-449', 'In progress') });
      // Alt+ArrowRight on a Done row reaches Closed, which asks for a resolution.
      await press('FLT-503', 'ArrowRight');
      expect(words(panel()?.querySelector('h2'))).toBe('Move FLT-503 to Closed');
      // The board's own dialog keeps the panel's plain id, outside every issue's container (issue preview plan, task 1b.3).
      expect([
        panel()?.querySelector('h2')?.id,
        panel()?.closest('[role="dialog"]')?.getAttribute('aria-labelledby'),
      ]).toEqual(['move-heading', 'move-heading']);
      expect(panel()?.contains(document.activeElement)).toBe(true);
      // The card waits in Closed, hidden from screen readers until it is settled (moves frame 04).
      expect(columnOf('FLT-503')).toBe('Closed');
      expect(item('FLT-503')?.getAttribute('aria-hidden')).toBe('true');
      expect(item('FLT-503')?.querySelector('app-board-handle')).toBeNull();
      panelButton('Cancel')?.click();
      await fixture.whenStable();
      expect(panel()).toBeNull();
      expect(moves()).toEqual([]);
      expect(columnOf('FLT-503')).toBe('Done');
      expect(document.activeElement).toBe(handle('FLT-503'));
      await pick('FLT-449', 'In progress');
      expect(words(panel()?.querySelector('h2'))).toBe('Move FLT-449 to In progress');
      const note = panel()?.querySelector('textarea') as HTMLTextAreaElement;
      note.value = 'Back on it';
      note.dispatchEvent(new Event('input'));
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(moves()).toEqual([
        {
          key: 'FLT-449',
          fromStatusId: status('Reopened').id,
          toStatusId: status('In progress').id,
          note: 'Back on it',
        },
      ]);
      expect(panel()).toBeNull();
      await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-449')));
      expect(columnOf('FLT-449')).toBe('In progress');
    });

    it('sends the resolution chosen in the panel, and asks for one before it moves', async () => {
      const { press, panel, panelButton, moves, fixture } = await board({
        [MOVE]: moved('FLT-503', 'Closed', { resolution: 'Duplicate' }),
      });
      await press('FLT-503', 'ArrowRight');
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(words(panel())).toContain('Choose a resolution.');
      expect(moves()).toEqual([]);
      (panel()?.querySelector('input[value="Duplicate"]') as HTMLInputElement).click();
      await fixture.whenStable();
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(moves()).toEqual([
        {
          key: 'FLT-503',
          fromStatusId: status('Done').id,
          toStatusId: status('Closed').id,
          resolution: 'Duplicate',
        },
      ]);
    });

    it('waits with a reload while the move panel is open or a drag runs', async () => {
      const { press, panel, panelButton, boardGets, fixture, drag } = await board({
        [MOVE]: refused(409, 'status_changed'),
      });
      await press('FLT-503', 'ArrowRight');
      const note = panel()?.querySelector('textarea') as HTMLTextAreaElement;
      note.value = 'Half typed';
      note.dispatchEvent(new Event('input'));
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      void fakeLive().tell();
      await fixture.whenStable();
      expect(boardGets()).toHaveLength(1);
      expect((panel()?.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Half typed');
      panelButton('Cancel')?.click();
      await fixture.whenStable();
      expect(boardGets()).toHaveLength(2);
      const lifted = drag('FLT-527');
      void fakeLive().tell();
      await fixture.whenStable();
      expect(boardGets()).toHaveLength(2);
      await lifted.end();
      expect(boardGets()).toHaveLength(3);
    });

    it('does not let a card into a column the workflow refuses, and says why', async () => {
      const { el, fixture, drag, view } = await board({ 'GET /projects/FLT': ok(NARROW) });
      const lifted = drag('FLT-449');
      const head = (name: string) =>
        [...el.querySelectorAll('h2')].find((h) => words(h)?.startsWith(name));
      expect(words(head('To do'))).toBe('To do The workflow does not go here from Reopened.');
      expect(words(head('In progress'))).toBe('In progress');
      const accepts = view().dragHooks().accepts;
      expect(accepts(lifted.card, status('To do'))).toBe(false);
      expect(accepts(lifted.card, status('In progress'))).toBe(true);
      // Its own column takes it back.
      expect(accepts(lifted.card, status('Reopened'))).toBe(true);
      await lifted.end();
      fixture.detectChanges();
      expect(words(head('To do'))).toBe('To do');
    });

    it('places a drop within a column by the card above the gap once the card itself is left out, and sends nothing for a drop where it was', async () => {
      const { drop, moves, item } = await board({
        [MOVE]: [moved('FLT-527', 'To do'), moved('FLT-508', 'To do')],
      });
      // To do holds FLT-527, FLT-501, FLT-508: FLT-527 dropped at the foot lands after FLT-508.
      await drop('FLT-527', 'To do', 2);
      expect(moves()).toEqual([
        {
          key: 'FLT-527',
          fromStatusId: status('To do').id,
          toStatusId: status('To do').id,
          after: 'FLT-508',
        },
      ]);
      // Now FLT-501, FLT-508, FLT-527: FLT-508 dropped at the top lands before FLT-501.
      await drop('FLT-508', 'To do', 0);
      expect(moves()[1]).toMatchObject({ key: 'FLT-508', before: 'FLT-501' });
      // A drop says where the card went in a toast, heard once (role status), not by the announcer too.
      const toasts = TestBed.inject(ToastService);
      await vi.waitFor(() =>
        expect(toasts.current()).toEqual({ text: 'Moved FLT-508 above FLT-501.', tone: 'done' }),
      );
      // A drop where the card already was: nothing sent, nothing said.
      toasts.dismiss();
      const said = announced();
      const at = [...(item('FLT-501')?.parentElement?.children ?? [])].indexOf(
        item('FLT-501') as Element,
      );
      await drop('FLT-501', 'To do', at);
      expect(moves()).toHaveLength(2);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(announced()).toBe(said);
      expect(toasts.current()).toBeNull();
    });

    it('writes nothing for a release outside every lane, and lets the reloads go', async () => {
      const { drop, moves, boardGets, columnOf, fixture } = await board();
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      await drop('FLT-449', 'Done', 0, false);
      expect(moves()).toEqual([]);
      expect(columnOf('FLT-449')).toBe('Reopened');
      void fakeLive().tell();
      await fixture.whenStable();
      expect(boardGets().length).toBeGreaterThan(1);
    });

    it('focuses the card in its new place after Move in a panel a drop opened', async () => {
      const { drop, panel, panelButton, handle, columnOf, fixture } = await board({
        [MOVE]: moved('FLT-504', 'Closed', { resolution: 'Duplicate' }),
      });
      await drop('FLT-504', 'Closed', 0);
      (panel()?.querySelector('input[value="Duplicate"]') as HTMLInputElement).click();
      await fixture.whenStable();
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(columnOf('FLT-504')).toBe('Closed');
      await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-504')));
    });

    describe('with the Done column folded to its rail', () => {
      beforeEach(() => localStorage.setItem('wilco.board-done', 'folded'));
      afterEach(() => localStorage.clear());

      it('writes a drop on the rail as a drop on the open Done column, and stays folded', async () => {
        const { drop, moves, item, el } = await board({ [MOVE]: moved('FLT-449', 'Done') });
        expect(el.querySelector('app-board-done-panel')).toBeNull();
        await drop('FLT-449', 'Done', 0);
        expect(moves()).toEqual([
          {
            key: 'FLT-449',
            fromStatusId: status('Reopened').id,
            toStatusId: status('Done').id,
          },
        ]);
        expect(item('FLT-449')).toBeNull();
        expect(el.querySelector('.rail')?.getAttribute('aria-expanded')).toBe('false');
        expect(el.querySelector('app-board-done-panel')).toBeNull();
      });

      it('asks for the resolution in the move panel first, and after Move gives the focus to the rail, the card being off screen', async () => {
        const { drop, panel, panelButton, moves, fixture, el } = await board({
          [MOVE]: moved('FLT-504', 'Closed', { resolution: 'Duplicate' }),
        });
        await drop('FLT-504', 'Closed', 0);
        expect(panel()).not.toBeNull();
        expect(moves()).toEqual([]);
        (panel()?.querySelector('input[value="Duplicate"]') as HTMLInputElement).click();
        await fixture.whenStable();
        panelButton('Move')?.click();
        await fixture.whenStable();
        expect(moves()).toEqual([
          expect.objectContaining({
            key: 'FLT-504',
            toStatusId: status('Closed').id,
            resolution: 'Duplicate',
          }),
        ]);
        const rail = el.querySelector<HTMLElement>('.rail');
        expect(rail?.getAttribute('aria-expanded')).toBe('false');
        await vi.waitFor(() => expect(document.activeElement).toBe(rail));
      });
    });

    it('says which other moves a refusal took back with it', async () => {
      const { press, columnOf } = await board({
        [MOVE]: [refused(500, 'internal'), moved('FLT-527', 'Reopened')],
      });
      await Promise.all([press('FLT-449', 'ArrowRight'), press('FLT-527', 'ArrowRight')]);
      await vi.waitFor(() =>
        expect(TestBed.inject(ToastService).message()).toBe(
          'Your move was not saved. Try again. Your move of FLT-527 was undone too.',
        ),
      );
      expect(columnOf('FLT-527')).toBe('To do');
      expect(columnOf('FLT-449')).toBe('Reopened');
    });

    it('puts focus back on the card where it returns after a drop the server refuses', async () => {
      const { drop, handle, columnOf, item, fixture } = await board({
        [MOVE]: refused(500, 'internal'),
      });
      const dropping = drop('FLT-449', 'Code review', 1);
      // The drag focuses the card's link in its new place before the write is answered.
      fixture.detectChanges();
      item('FLT-449')?.querySelector<HTMLElement>('a')?.focus();
      await dropping;
      await vi.waitFor(() => expect(columnOf('FLT-449')).toBe('Reopened'));
      await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-449')));
    });

    it('scrolls the card into view where it is after a rollback', async () => {
      const seen: (string | null)[] = [];
      Element.prototype.scrollIntoView = function (this: Element) {
        seen.push(this.getAttribute('data-key'));
      };
      try {
        const { press } = await board({ [MOVE]: refused(500, 'internal') });
        await press('FLT-449', 'ArrowRight');
        await vi.waitFor(() => expect(seen.at(-1)).toBe('FLT-449'));
      } finally {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      }
    });

    it('sends a drop with the card above the gap as its place, and opens the panel for a drop into Closed', async () => {
      const { drop, moves, columnOf, panel } = await board({
        [MOVE]: moved('FLT-449', 'Code review'),
      });
      await drop('FLT-449', 'Code review', 1);
      expect(moves()).toEqual([
        {
          key: 'FLT-449',
          fromStatusId: status('Reopened').id,
          toStatusId: status('Code review').id,
          after: 'FLT-502',
        },
      ]);
      expect(columnOf('FLT-449')).toBe('Code review');
      await drop('FLT-450', 'Ready for QA', 0);
      expect(moves()[1]).toEqual({
        key: 'FLT-450',
        fromStatusId: status('Reopened').id,
        toStatusId: status('Ready for QA').id,
      });
      await drop('FLT-504', 'Closed', 0);
      expect(words(panel()?.querySelector('h2'))).toBe('Move FLT-504 to Closed');
      expect(moves()).toHaveLength(2);
    });

    describe('Undo after a drop', () => {
      const MOVE_ID = '019a0000-0000-7000-8000-00000000a001';
      const UNDO_ROUTE = 'POST /projects/FLT/undo';
      const toast = () => TestBed.inject(ToastService).current();
      const undo = async (fixture: { whenStable(): Promise<unknown> }) => {
        toast()?.action?.run();
        await fixture.whenStable();
      };
      const back = (key: string, name: string, extra: Record<string, unknown> = {}): Reply =>
        ok({
          key,
          status: status(name),
          resolution: null,
          sprint: null,
          parent: null,
          lastChange: {
            kind: 'transitioned',
            field: 'status',
            newDisplay: name,
            actor: PEOPLE.anna,
            via: 'web',
            clientName: null,
            at: '2026-11-23T09:31:00.000Z',
          },
          version: 3,
          ...extra,
        });
      const named = (key: string, name: string, extra: Partial<BoardMoved> = {}) =>
        moved(key, name, { move: MOVE_ID, ...extra });
      const column = (el: HTMLElement, name: string) =>
        [
          ...([...el.querySelectorAll('app-board-column, section')]
            .find((lane) => words(lane.querySelector('h2')) === name)
            ?.querySelectorAll('li[data-key]') ?? []),
        ].map((li) => (li as HTMLElement).dataset['key']);
      const undos = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
        server.calls
          .filter((call) => `${call.method} ${call.path}` === UNDO_ROUTE)
          .map((c) => c.body);

      it('offers Undo after a drop next to a card in another column, and puts it back where it was with only the drop’s own move', async () => {
        const page = await board({
          [MOVE]: named('FLT-449', 'Code review'),
          [UNDO_ROUTE]: back('FLT-449', 'Reopened'),
        });
        const { drop, moves, handle, fixture, el, server } = page;
        const before = column(el, 'Reopened');
        expect(before).toEqual(['FLT-449', 'FLT-450']);
        await drop('FLT-449', 'Code review', 1);
        expect(toast()).toMatchObject({
          text: 'Moved FLT-449 to Code review.',
          tone: 'done',
          action: { label: 'Undo' },
        });
        await undo(fixture);
        // The drop sends no version any more: the Undo names its request instead.
        expect(moves()).toEqual([
          {
            key: 'FLT-449',
            fromStatusId: status('Reopened').id,
            toStatusId: status('Code review').id,
            after: 'FLT-502',
          },
        ]);
        expect(undos(server)).toEqual([{ key: 'FLT-449', move: MOVE_ID }]);
        expect(column(el, 'Reopened')).toEqual(before);
        expect(column(el, 'Code review')).toEqual(['FLT-502']);
        expect(toast()).toMatchObject({ text: 'Moved FLT-449 back to Reopened.', tone: 'done' });
        expect(toast()?.action).toBeUndefined();
        // The button had focus and went with the offer: focus goes to the card in its old place.
        await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-449')));
        // Once only.
        await undo(fixture);
        expect(undos(server)).toHaveLength(1);
      });

      it('puts a reorder within a column back, and says the card above it or the top', async () => {
        const page = await board({
          [MOVE]: named('FLT-449', 'Reopened'),
          [UNDO_ROUTE]: back('FLT-449', 'Reopened'),
        });
        await page.drop('FLT-449', 'Reopened', 1);
        expect(column(page.el, 'Reopened')).toEqual(['FLT-450', 'FLT-449']);
        expect(toast()?.action?.label).toBe('Undo');
        await undo(page.fixture);
        expect(column(page.el, 'Reopened')).toEqual(['FLT-449', 'FLT-450']);
        expect(toast()?.text).toBe('Moved FLT-449 back to the top.');
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        const second = await board({
          [MOVE]: named('FLT-450', 'Reopened'),
          [UNDO_ROUTE]: back('FLT-450', 'Reopened'),
        });
        await second.drop('FLT-450', 'Reopened', 0);
        await undo(second.fixture);
        expect(toast()?.text).toBe('Moved FLT-450 back below FLT-449.');
        expect(column(second.el, 'Reopened')).toEqual(['FLT-449', 'FLT-450']);
      });

      it('puts a drop through the move panel back, sending only the move: the server restores the resolution', async () => {
        const { drop, panel, panelButton, fixture, server, el } = await board({
          [MOVE]: named('FLT-503', 'Closed', { resolution: 'Duplicate' }),
          [UNDO_ROUTE]: back('FLT-503', 'Done'),
        });
        const before = column(el, 'Done');
        await drop('FLT-503', 'Closed', 0);
        (panel()?.querySelector('input[value="Duplicate"]') as HTMLInputElement).click();
        await fixture.whenStable();
        panelButton('Move')?.click();
        await fixture.whenStable();
        expect(toast()?.action?.label).toBe('Undo');
        await undo(fixture);
        expect(undos(server)).toEqual([{ key: 'FLT-503', move: MOVE_ID }]);
        expect(column(el, 'Done')).toEqual(before);
      });

      it('puts a card out of the panel back among the panel’s rows where it was, with its resolution', async () => {
        const { drop, fixture, el, server } = await board({
          [MOVE]: named('FLT-517', 'Reopened'),
          [UNDO_ROUTE]: back('FLT-517', 'Closed', { resolution: "Won't do" }),
        });
        const before = column(el, 'Closed');
        await drop('FLT-517', 'Reopened', 0);
        await undo(fixture);
        expect(undos(server)).toHaveLength(1);
        expect(column(el, 'Closed')).toEqual(before);
        expect(toast()?.text).toBe('Moved FLT-517 back to Closed.');
      });

      it('puts a card dropped into the panel back among the open cards where it was', async () => {
        const { drop, fixture, el } = await board({
          [MOVE]: named('FLT-449', 'Done'),
          [UNDO_ROUTE]: back('FLT-449', 'Reopened'),
        });
        const before = column(el, 'Reopened');
        await drop('FLT-449', 'Done', 0);
        await undo(fixture);
        expect(column(el, 'Reopened')).toEqual(before);
      });

      it('offers no Undo, and says why, where the workflow does not lead back', async () => {
        const oneWay: ProjectDetail = {
          ...FLEET,
          transitions: FLEET.transitions.filter((t) => t.toStatusId !== status('Reopened').id),
        };
        const { drop } = await board({
          'GET /projects/FLT': ok(oneWay),
          [MOVE]: named('FLT-450', 'Ready for QA'),
        });
        await drop('FLT-450', 'Ready for QA', 0);
        expect(toast()?.text).toBe(
          'Moved FLT-450 to Ready for QA. The workflow does not lead back to Reopened.',
        );
        expect(toast()?.action).toBeUndefined();
      });

      it('takes Undo back when the drop’s answer says it wrote nothing', async () => {
        const { drop, fixture, server } = await board({ [MOVE]: moved('FLT-450', 'Ready for QA') });
        await drop('FLT-450', 'Ready for QA', 0);
        await fixture.whenStable();
        expect(toast()).toMatchObject({ text: 'Moved FLT-450 to Ready for QA.' });
        expect(toast()?.action).toBeUndefined();
        expect(undos(server)).toHaveLength(0);
      });

      it('takes Undo back on the next move, and offers no Undo for a keyboard move', async () => {
        const { drop, press, server, fixture } = await board({
          [MOVE]: [named('FLT-450', 'Ready for QA'), named('FLT-449', 'In progress')],
        });
        await drop('FLT-450', 'Ready for QA', 0);
        const offered = toast()?.action;
        await press('FLT-449', 'ArrowRight');
        expect(toast()).toMatchObject({ text: 'Moved FLT-450 to Ready for QA.' });
        expect(toast()?.action).toBeUndefined();
        offered?.run();
        await fixture.whenStable();
        expect(undos(server)).toHaveLength(0);
      });

      it('takes Undo back when the move panel opens, which the toast stands above', async () => {
        const { drop, press, server, panel, fixture } = await board({
          [MOVE]: named('FLT-450', 'Ready for QA'),
        });
        await drop('FLT-450', 'Ready for QA', 0);
        const offered = toast()?.action;
        await press('FLT-503', 'ArrowRight');
        expect(panel()).not.toBeNull();
        expect(toast()?.action).toBeUndefined();
        offered?.run();
        await fixture.whenStable();
        expect(undos(server)).toHaveLength(0);
      });

      it('says an Undo the server refuses, changes nothing and reads the board again, with focus on the card', async () => {
        const cases: [Reply, string][] = [
          [
            refused(409, 'moved_meanwhile'),
            'FLT-450 was not put back: it was moved meanwhile. The board was loaded again.',
          ],
          [
            refused(409, 'changed_meanwhile'),
            'FLT-450 was not put back: it was edited meanwhile, and Undo never overwrites a change. The board was loaded again.',
          ],
          [
            refused(409, 'place_changed'),
            'FLT-450 was not put back: the order around its old place changed meanwhile. The board was loaded again.',
          ],
          [
            refused(422, 'transition_not_allowed'),
            'FLT-450 was not put back: the workflow no longer leads from Ready for QA back to Reopened. The board was loaded again.',
          ],
          [
            refused(422, 'resolution_required'),
            'FLT-450 was not put back: Reopened now asks for a resolution. The board was loaded again.',
          ],
          [
            {
              status: 409,
              body: { statusCode: 409, code: 'sprint_ended', message: 'Sprint 14 has ended.' },
            },
            'FLT-450 was not put back: Sprint 14 has ended. The board was loaded again.',
          ],
          [
            {
              status: 409,
              body: {
                statusCode: 409,
                code: 'epic_gone',
                message: 'FLT-180 was deleted or is no longer an epic.',
              },
            },
            'FLT-450 was not put back: FLT-180 was deleted or is no longer an epic. The board was loaded again.',
          ],
          [
            refused(404, 'move_not_found'),
            'FLT-450 was not put back: it is no longer there. The board was loaded again.',
          ],
          [
            refused(403, 'forbidden'),
            'FLT-450 was not put back. You can no longer move cards in this project.',
          ],
          [
            refused(409, 'project_archived'),
            'FLT-450 was not put back. This project is archived. Its board is read-only.',
          ],
        ];
        for (const [reply, text] of cases) {
          const { drop, columnOf, boardGets, handle, fixture } = await board({
            [MOVE]: named('FLT-450', 'Ready for QA'),
            [UNDO_ROUTE]: reply,
          });
          await drop('FLT-450', 'Ready for QA', 0);
          await undo(fixture);
          expect(toast()).toMatchObject({ text, tone: 'failure' });
          expect(toast()?.action).toBeUndefined();
          expect(boardGets()).toHaveLength(2);
          // The board as the server has it: here, the read gives the board before the drop.
          expect(columnOf('FLT-450')).toBe('Reopened');
          await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-450')));
          TestBed.resetTestingModule();
          vi.restoreAllMocks();
        }
      });

      it('offers the same Undo again when it was not saved', async () => {
        const lost = await board({
          [MOVE]: named('FLT-450', 'Ready for QA'),
          [UNDO_ROUTE]: [refused(500, 'internal'), back('FLT-450', 'Reopened')],
        });
        await lost.drop('FLT-450', 'Ready for QA', 0);
        await undo(lost.fixture);
        expect(toast()).toMatchObject({
          text: 'FLT-450 was not put back. Your move was not saved. Try again.',
          action: { label: 'Undo' },
        });
        expect(lost.columnOf('FLT-450')).toBe('Ready for QA');
        expect(lost.boardGets()).toHaveLength(1);
        await undo(lost.fixture);
        expect(undos(lost.server)).toEqual([
          { key: 'FLT-450', move: MOVE_ID },
          { key: 'FLT-450', move: MOVE_ID },
        ]);
        expect(lost.columnOf('FLT-450')).toBe('Reopened');
      });

      it('names the drop’s move when Undo is pressed before the drop is answered', async () => {
        const held = gate();
        const { drop, fixture, server, columnOf } = await board(
          {
            [MOVE]: named('FLT-450', 'Ready for QA'),
            [UNDO_ROUTE]: back('FLT-450', 'Reopened'),
          },
          { held: { [MOVE]: held.promise } },
        );
        const dropping = drop('FLT-450', 'Ready for QA', 0);
        toast()?.action?.run();
        fixture.detectChanges();
        expect(columnOf('FLT-450')).toBe('Reopened');
        held.open();
        await dropping;
        await fixture.whenStable();
        expect(undos(server)).toEqual([{ key: 'FLT-450', move: MOVE_ID }]);
        expect(columnOf('FLT-450')).toBe('Reopened');
      });

      it('sends nothing when the board already shows the card elsewhere', async () => {
        const elsewhere = {
          ...BOARD,
          cards: BOARD.cards.map((card) =>
            card.key === 'FLT-450' ? { ...card, status: status('In QA') } : card,
          ),
        } satisfies Board;
        const { drop, server, columnOf, fixture } = await board({
          [MOVE]: named('FLT-450', 'Ready for QA'),
          [`${BOARD_GET}?${SINCE}`]: ok(elsewhere),
        });
        await drop('FLT-450', 'Ready for QA', 0);
        const offered = toast()?.action;
        // The tab came back: the board is read again and shows somebody's move.
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        void fakeLive().tell();
        await fixture.whenStable();
        expect(columnOf('FLT-450')).toBe('In QA');
        expect(toast()).toMatchObject({
          text: 'FLT-450 changed meanwhile: it can no longer be put back.',
        });
        expect(toast()?.action).toBeUndefined();
        offered?.run();
        await fixture.whenStable();
        expect(undos(server)).toHaveLength(0);
      });

      it('takes Undo back when somebody moved the card away and back: its last change is no longer the drop', async () => {
        const again = {
          ...BOARD,
          cards: BOARD.cards.map((card) =>
            card.key === 'FLT-450'
              ? {
                  ...card,
                  status: status('Ready for QA'),
                  lastChange: {
                    kind: 'transitioned',
                    field: 'status',
                    newDisplay: 'Ready for QA',
                    actor: PEOPLE.piotr,
                    via: 'web',
                    clientName: null,
                    at: '2026-11-23T09:40:00.000Z',
                  },
                }
              : card,
          ),
        } satisfies Board;
        const { drop, server, columnOf, fixture } = await board({
          [MOVE]: named('FLT-450', 'Ready for QA'),
          [`${BOARD_GET}?${SINCE}`]: ok(again),
        });
        await drop('FLT-450', 'Ready for QA', 0);
        const offered = toast()?.action;
        expect(offered?.label).toBe('Undo');
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        void fakeLive().tell();
        await fixture.whenStable();
        expect(toast()).toMatchObject({
          text: 'FLT-450 changed meanwhile: it can no longer be put back.',
        });
        expect(toast()?.action).toBeUndefined();
        offered?.run();
        await fixture.whenStable();
        expect(undos(server)).toHaveLength(0);
        expect(columnOf('FLT-450')).toBe('Ready for QA');
      });

      it('says only the refusal when the drop itself is refused or not saved, never that the card changed', async () => {
        for (const reply of [refused(409, 'status_changed'), refused(500, 'internal')]) {
          const { drop, fixture } = await board({ [MOVE]: reply });
          const said = vi.spyOn(TestBed.inject(ToastService), 'show');
          await drop('FLT-450', 'Ready for QA', 0);
          await fixture.whenStable();
          const texts = said.mock.calls.map(([text]) => text);
          expect(texts.at(-1)).toMatch(/meanwhile|not saved/);
          expect(texts.filter((text) => text.includes('can no longer be put back'))).toEqual([]);
          TestBed.resetTestingModule();
          vi.restoreAllMocks();
        }
      });

      it('keeps Undo through a read that shows the card as the drop left it', async () => {
        const same = {
          ...BOARD,
          cards: BOARD.cards.map((card) =>
            card.key === 'FLT-450'
              ? {
                  ...card,
                  status: status('Ready for QA'),
                  lastChange: {
                    kind: 'transitioned',
                    field: 'status',
                    newDisplay: 'Ready for QA',
                    actor: PEOPLE.anna,
                    via: 'web',
                    clientName: null,
                    at: '2026-11-23T09:30:00.000Z',
                  },
                }
              : card,
          ),
        } satisfies Board;
        const { drop, server, columnOf, fixture } = await board({
          [MOVE]: named('FLT-450', 'Ready for QA'),
          [UNDO_ROUTE]: back('FLT-450', 'Reopened'),
          [`${BOARD_GET}?${SINCE}`]: ok(same),
        });
        await drop('FLT-450', 'Ready for QA', 0);
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        void fakeLive().tell();
        await fixture.whenStable();
        expect(toast()?.action?.label).toBe('Undo');
        await undo(fixture);
        expect(undos(server)).toHaveLength(1);
        expect(columnOf('FLT-450')).toBe('Reopened');
      });
    });

    it('rolls back, reloads and says why when a move is refused', async () => {
      const cases: [Reply, string, number][] = [
        [
          refused(409, 'status_changed'),
          'Somebody moved FLT-449 meanwhile. The board was loaded again.',
          2,
        ],
        [
          refused(422, 'transition_not_allowed'),
          'Moving FLT-449 to In progress is not allowed from Reopened. The board was loaded again.',
          2,
        ],
        [refused(422, 'validation_failed'), 'The board changed meanwhile. It was loaded again.', 2],
        [refused(403, 'forbidden'), 'You can no longer move cards in this project.', 2],
        [refused(409, 'project_archived'), 'This project is archived. Its board is read-only.', 2],
        [refused(500, 'internal'), 'Your move was not saved. Try again.', 1],
      ];
      for (const [reply, toast, reads] of cases) {
        const { press, columnOf, boardGets, handle } = await board({ [MOVE]: reply });
        await press('FLT-449', 'ArrowRight');
        expect(TestBed.inject(ToastService).message()).toBe(toast);
        expect(columnOf('FLT-449')).toBe('Reopened');
        expect(boardGets()).toHaveLength(reads);
        await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-449')));
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
      }
    });

    it('keeps focus on the moved card after a move, a rollback and a reload', async () => {
      const elsewhere = {
        ...BOARD,
        cards: BOARD.cards.map((card) =>
          card.key === 'FLT-449' ? { ...card, status: status('In QA') } : card,
        ),
      } satisfies Board;
      const gone = { ...BOARD, cards: BOARD.cards.filter((card) => card.key !== 'FLT-449') };
      const first = await board({
        [MOVE]: refused(409, 'status_changed'),
        [`${BOARD_GET}?${SINCE}`]: ok(elsewhere),
      });
      await first.press('FLT-449', 'ArrowRight');
      expect(first.columnOf('FLT-449')).toBe('In QA');
      await vi.waitFor(() => expect(document.activeElement).toBe(first.handle('FLT-449')));
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const second = await board({
        [MOVE]: refused(409, 'status_changed'),
        [`${BOARD_GET}?${SINCE}`]: ok(gone),
      });
      await second.press('FLT-449', 'ArrowRight');
      expect(second.item('FLT-449')).toBeNull();
      await vi.waitFor(() => expect(words(document.activeElement)).toBe('Reopened'));
      expect(document.activeElement?.tagName).toBe('H2');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      // Refused because the person became a Viewer: the board is read-only now, focus on the card's link (moves frame 18).
      const viewer = await board({
        [MOVE]: refused(403, 'forbidden'),
        'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
      });
      await viewer.press('FLT-449', 'ArrowRight');
      expect(viewer.handle('FLT-449')).toBeNull();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(viewer.item('FLT-449')?.querySelector('a')),
      );
    });

    it('shows the target column first below 600 px', async () => {
      media({ narrow: true });
      const { el, press, pick, panelButton, handle, fixture } = await board({
        [MOVE]: [moved('FLT-527', 'Reopened'), moved('FLT-527', 'Code review')],
      });
      const chosen = () => words(el.querySelector('app-select button'));
      expect(chosen()).toContain('To do');
      await press('FLT-527', 'ArrowRight');
      expect(chosen()).toContain('Reopened');
      await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-527')));
      await pick('FLT-527', 'Code review');
      expect(chosen()).toContain('Code review');
      panelButton('Move')?.click();
      await fixture.whenStable();
      expect(chosen()).toContain('Code review');
      await vi.waitFor(() => expect(document.activeElement).toBe(handle('FLT-527')));
    });

    it('picks nothing up below 900 px, for a reader, or while the move panel is open, and keeps Move to', async () => {
      media({ split: true });
      const split = await board();
      expect(split.view().dragHooks().enabled()).toBe(false);
      expect(split.el.querySelectorAll('app-board-handle').length).toBeGreaterThan(0);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      media();
      const wide = await board();
      expect(wide.view().dragHooks().enabled()).toBe(true);
      expect(wide.el.querySelectorAll('li.movable').length).toBeGreaterThan(0);
      await wide.pick('FLT-449', 'Code review');
      expect(wide.view().dragHooks().enabled()).toBe(false);
    });

    it('announces "To the top" and "To the bottom" with part A’s words', async () => {
      const { pick, moves } = await board({
        [MOVE]: [moved('FLT-508', 'To do'), moved('FLT-527', 'To do')],
      });
      await pick('FLT-508', 'To the top');
      expect(moves()[0]).toMatchObject({ key: 'FLT-508', before: 'FLT-527' });
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-508 to the top.'));
      await pick('FLT-527', 'To the bottom');
      expect(moves()[1]).toMatchObject({ key: 'FLT-527', after: 'FLT-501' });
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-527 to the bottom.'));
    });

    it('moves a card back to the backlog from the Scrum view', async () => {
      const { pick, server, item, fixture } = await board({
        'POST /projects/FLT/order': ok({
          issues: [{ key: 'FLT-449', sprint: null, parent: null }],
        }),
      });
      await pick('FLT-449', 'Back to the backlog');
      await fixture.whenStable();
      expect(
        server.calls.filter((call) => call.path === '/projects/FLT/order').map((call) => call.body),
      ).toEqual([{ keys: ['FLT-449'], sprint: null }]);
      expect(item('FLT-449')).toBeNull();
      await vi.waitFor(() => expect(announced()).toBe('Moved FLT-449 to the backlog.'));
      await vi.waitFor(() => expect(words(document.activeElement)).toBe('Reopened'));
    });

    describe('copy line for assistant', () => {
      const LINE =
        'Start FLT-501 in wilco: call start_issue with key FLT-501, then work from its brief.';
      const clipboard = (answer: boolean) => {
        const copy = vi.fn<(text: string) => boolean>(() => answer);
        TestBed.overrideProvider(Clipboard, { useValue: { copy } });
        return copy;
      };

      it('offers the copy line on open cards of people who may work, last in Move to', async () => {
        const { menu } = await board();
        for (const key of ['FLT-527', 'FLT-449', 'FLT-504']) {
          const items = await menu(key);
          expect(items.map(words).at(-1)).toBe('Copy line for assistant');
          // After a separator of its own.
          expect(items.at(-1)?.previousElementSibling?.getAttribute('role')).toBe('separator');
          document.querySelector('.cdk-overlay-container')?.replaceChildren();
        }
        expect((await menu('FLT-516')).map(words)).not.toContain('Copy line for assistant');
      });

      it('copies the line and says so, and changes nothing', async () => {
        const copy = clipboard(true);
        const toasts = vi.spyOn(ToastService.prototype, 'show');
        const { pick, server } = await board();
        const before = server.calls.length;
        await pick('FLT-501', 'Copy line for assistant');
        expect(copy.mock.calls).toEqual([[LINE]]);
        expect(toasts.mock.calls).toEqual([
          ['Line for FLT-501 copied. Paste it to your assistant.', 'done'],
        ]);
        expect(server.calls.slice(before).filter((call) => call.method !== 'GET')).toEqual([]);
      });

      it('says so when the copy fails', async () => {
        clipboard(false);
        const toasts = vi.spyOn(ToastService.prototype, 'show');
        const { pick } = await board();
        await pick('FLT-501', 'Copy line for assistant');
        expect(toasts.mock.calls).toEqual([
          ['The line could not be copied. Open FLT-501 and copy it there.', 'failure'],
        ]);
      });
    });

    describe('since your last visit', () => {
      const FIRST = { ...BOARD, lastVisit: null } satisfies Board;
      const quiet = (board: Board): Board => ({
        ...board,
        cards: board.cards.map((card) => ({ ...card, changed: false })),
        done: board.done.map((card) => ({ ...card, changed: false })),
      });
      const link = (el: HTMLElement, key: string) =>
        el.querySelector<HTMLElement>(`li[data-key="${key}"] a`);
      const focusedKey = () =>
        document.activeElement?.closest<HTMLElement>('li[data-key]')?.dataset['key'] ?? null;
      /** J pressed where focus is (or on `on`), with a modifier when asked. */
      const j = async (
        fixture: { whenStable: () => Promise<unknown> },
        on?: HTMLElement | null,
        init: KeyboardEventInit = {},
      ) => {
        on?.focus();
        const event = new KeyboardEvent('keydown', {
          key: 'j',
          bubbles: true,
          cancelable: true,
          ...init,
        });
        (document.activeElement ?? document.body).dispatchEvent(event);
        await fixture.whenStable();
        return event;
      };
      let scrolled: ScrollIntoViewOptions[] = [];
      beforeEach(() => {
        scrolled = [];
        Element.prototype.scrollIntoView = function (options?: boolean | ScrollIntoViewOptions) {
          if (typeof options === 'object') scrolled.push(options);
        };
      });
      afterEach(() => {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      });

      it('says when the last visit was, without a number, and nothing on the first visit', async () => {
        const { el } = await board();
        const line = el.querySelector('.since');
        expect(words(line?.querySelector('.said'))).toBe(
          'Changed since your last visit, 4 hours ago.',
        );
        expect(line?.querySelector('time')?.getAttribute('datetime')).toBe(BOARD.lastVisit);
        // The mark leads the line as its legend: the sentence says it, so it is not named twice.
        expect(line?.querySelector('[role="img"]')).toBeNull();
        expect(line?.querySelector('app-changed-mark')?.getAttribute('aria-hidden')).toBe('true');
        const next = [...(line?.querySelectorAll('button') ?? [])].find(
          (b) => b.getAttribute('aria-keyshortcuts') === 'J',
        );
        expect(words(next?.querySelector('.words'))).toBe('Next changed');
        expect(next?.querySelector('app-key-cap')?.getAttribute('aria-hidden')).toBe('true');
        expect(el.querySelectorAll('app-board-card app-changed-mark')).toHaveLength(4);
        expect(line?.textContent).not.toMatch(/\d+ (card|issue)/);
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const first = await board({ [BOARD_GET]: ok(FIRST) });
        expect(first.el.querySelector('.since')).toBeNull();
        expect(first.el.querySelector('app-changed-mark')).toBeNull();
        expect(first.el.textContent).not.toContain('Next changed');
        expect(first.el.textContent).not.toContain('Changed since my last visit');
      });

      it('moves focus to the next changed card with Next changed and with J, wrapping once', async () => {
        const { el, fixture } = await board();
        el.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="J"]')?.click();
        await fixture.whenStable();
        await vi.waitFor(() => expect(document.activeElement).toBe(link(el, 'FLT-508')));
        expect(scrolled.at(-1)).toMatchObject({ behavior: 'smooth' });
        // Column by column, then rank order: To do, Reopened, In progress, Code review.
        const seen: (string | null)[] = [];
        for (let i = 0; i < 3; i++) {
          const event = await j(fixture);
          expect(event.defaultPrevented).toBe(true);
          await vi.waitFor(() => expect(focusedKey()).not.toBe(seen.at(-1) ?? 'FLT-508'));
          seen.push(focusedKey());
        }
        expect(seen).toEqual(['FLT-449', 'FLT-509', 'FLT-502']);
        // Round the board once: back at the first it found, it stays and says so.
        await j(fixture);
        await vi.waitFor(() => expect(announced()).toBe('No more changed cards.'));
        expect(focusedKey()).toBe('FLT-502');
        // The next J starts a new round from where focus is.
        await j(fixture);
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-508'));
      });

      it('goes on from the last card it found when Next changed is pressed again, wherever focus went meanwhile', async () => {
        const { el, fixture } = await board();
        const next = async () => {
          el.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="J"]')?.click();
          await fixture.whenStable();
        };
        await next();
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-508'));
        el.querySelector<HTMLInputElement>('app-filter-bar input')?.focus();
        await next();
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-449'));
        await next();
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-509'));
      });

      it('scrolls the found card into view at once under reduced motion', async () => {
        media({ reduce: true });
        const { el, fixture } = await board();
        await j(fixture, link(el, 'FLT-527'));
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-508'));
        expect(scrolled.at(-1)).toMatchObject({ behavior: 'instant' });
      });

      it('says there is no changed card when none changed, or only the one focused', async () => {
        const none = await board({
          [BOARD_GET]: ok(quiet(BOARD)),
          [`${BOARD_GET}?${SINCE}`]: ok(quiet(BOARD)),
        });
        await j(none.fixture, link(none.el, 'FLT-527'));
        await vi.waitFor(() => expect(announced()).toBe('No more changed cards.'));
        expect(focusedKey()).toBe('FLT-527');
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const lone: Board = {
          ...quiet(BOARD),
          cards: quiet(BOARD).cards.map((card) =>
            card.key === 'FLT-509' ? { ...card, changed: true } : card,
          ),
        };
        const one = await board({ [BOARD_GET]: ok(lone) });
        await j(one.fixture, link(one.el, 'FLT-527'));
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-509'));
        document.getElementById('wl-announcer')?.replaceChildren();
        await j(one.fixture);
        await vi.waitFor(() => expect(announced()).toBe('No more changed cards.'));
        expect(focusedKey()).toBe('FLT-509');
      });

      it('shows the found card’s column first below 600 px', async () => {
        media({ narrow: true });
        const { el, fixture } = await board();
        const chosen = () => words(el.querySelector('app-select button'));
        expect(chosen()).toContain('To do');
        await j(fixture, link(el, 'FLT-508'));
        expect(chosen()).toContain('Reopened');
        await vi.waitFor(() => expect(document.activeElement).toBe(link(el, 'FLT-449')));
      });

      it('answers J only inside the board region, and not on a first visit', async () => {
        const { el, fixture } = await board();
        const field = el.querySelector<HTMLInputElement>('app-filter-bar input');
        const typed = await j(fixture, field);
        expect(typed.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(field);
        for (const modifier of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey'] as const) {
          const held = await j(fixture, link(el, 'FLT-527'), { key: 'J', [modifier]: true });
          expect(held.defaultPrevented).toBe(false);
          expect(focusedKey()).toBe('FLT-527');
        }
        const outside = await j(fixture, el.querySelector<HTMLElement>('nav a'));
        expect(outside.defaultPrevented).toBe(false);
        const on = await j(fixture, link(el, 'FLT-527'));
        expect(on.defaultPrevented).toBe(true);
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-508'));
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const first = await board({ [BOARD_GET]: ok(FIRST) });
        const quietJ = await j(first.fixture, link(first.el, 'FLT-527'));
        expect(quietJ.defaultPrevented).toBe(false);
        expect(focusedKey()).toBe('FLT-527');
      });

      it('shows only changed cards with the changed filter, through the URL', async () => {
        const { el, fixture, router, boardGets, button } = await board({}, { url: '/?changed=1' });
        const keys = () =>
          [...el.querySelectorAll<HTMLElement>('li[data-key]')].map((li) => li.dataset['key']);
        expect(keys()).toEqual(['FLT-508', 'FLT-449', 'FLT-509', 'FLT-502']);
        expect(words(el.querySelector('app-result-summary'))).toBe(
          'Showing issues changed since your last visit.',
        );
        const toggle = el.querySelector<HTMLButtonElement>('app-filter-pill.changed button');
        expect(words(toggle)).toBe('Changed since my last visit');
        expect(toggle?.getAttribute('aria-pressed')).toBe('true');
        // A filter of the cards on screen: the address changes, the board is not read again.
        toggle?.click();
        await fixture.whenStable();
        expect(router.url).toBe('/');
        expect(keys()).toHaveLength(BOARD.cards.length + BOARD.done.length);
        expect(toggle?.getAttribute('aria-pressed')).toBe('false');
        toggle?.click();
        await fixture.whenStable();
        expect(router.url).toBe('/?changed=1');
        expect(boardGets()).toEqual(['/projects/FLT/board']);
        button('Clear filters')?.click();
        await fixture.whenStable();
        expect(router.url).toBe('/');
        expect(boardGets()).toEqual(['/projects/FLT/board']);
      });

      it('says the changed filter with others as matching your filters, and finds nothing when nothing changed', async () => {
        const both = await board(
          { [`${BOARD_GET}?priority=high`]: ok(BOARD) },
          { url: '/?priority=high&changed=1' },
        );
        expect(words(both.el.querySelector('app-result-summary'))).toBe(
          'Showing issues matching your filters.',
        );
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const none = await board({ [BOARD_GET]: ok(quiet(BOARD)) }, { url: '/?changed=1' });
        expect(words(none.el.querySelector('app-empty-state'))).toContain(
          'No card matches these filters.',
        );
        none.button('Clear filters')?.click();
        await none.fixture.whenStable();
        expect(none.router.url).toBe('/');
        expect(none.el.querySelectorAll('li[data-key]').length).toBeGreaterThan(0);
      });

      it('moves among the cards the changed filter shows', async () => {
        const { press, moves, menu } = await board({}, { url: '/?changed=1' });
        await press('FLT-509', 'ArrowUp');
        await vi.waitFor(() => expect(announced()).toBe('FLT-509 is already at the top.'));
        expect(moves()).toEqual([]);
        const items = (await menu('FLT-509')).map((each) => words(each));
        expect(items).not.toContain('Move up');
        expect(items).not.toContain('Move down');
      });

      it('finds a changed row of the done panel, below 600 px with the panel chosen first', async () => {
        const closed: Board = {
          ...BOARD,
          done: BOARD.done.map((card) =>
            card.key === 'FLT-516' ? { ...card, changed: true } : card,
          ),
        };
        const wide = await board({ [BOARD_GET]: ok(closed) });
        await j(wide.fixture, link(wide.el, 'FLT-502'));
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-516'));
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        media({ narrow: true });
        const narrow = await board({ [BOARD_GET]: ok(closed) });
        const chosen = () => words(narrow.el.querySelector('app-select button'));
        // Next changed goes on from the last one found: FLT-508, 449, 509, 502, then the panel.
        const next = () =>
          narrow.el.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="J"]')?.click();
        for (const key of ['FLT-508', 'FLT-449', 'FLT-509', 'FLT-502']) {
          next();
          await narrow.fixture.whenStable();
          await vi.waitFor(() => expect(focusedKey()).toBe(key));
        }
        next();
        await narrow.fixture.whenStable();
        expect(chosen()).toContain('Done and Closed');
        await vi.waitFor(() => expect(focusedKey()).toBe('FLT-516'));
      });

      it('takes no J while the move panel is open or a drag runs', async () => {
        const { el, fixture, pick, drag } = await board();
        await pick('FLT-449', 'Code review');
        const during = await j(fixture, link(el, 'FLT-527'));
        expect(during.defaultPrevented).toBe(false);
        document.querySelector('.cdk-overlay-container')?.replaceChildren();
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const second = await board();
        const lifted = second.drag('FLT-527');
        await second.fixture.whenStable();
        const dragging = await j(second.fixture, link(second.el, 'FLT-527'));
        expect(dragging.defaultPrevented).toBe(false);
        await lifted.end();
        void drag;
      });

      it('places a drop among the cards the changed filter shows', async () => {
        const { drop, moves } = await board(
          { [MOVE]: moved('FLT-449', 'To do') },
          { url: '/?changed=1' },
        );
        // To do shows FLT-508 alone: the drop at its top lands before it, not before FLT-527.
        await drop('FLT-449', 'To do', 0);
        expect(moves()[0]).toMatchObject({ key: 'FLT-449', before: 'FLT-508' });
      });

      it('keeps the changed filter usable on a first visit: pressed, empty, and cleared', async () => {
        const { el, fixture, router, button } = await board(
          { [BOARD_GET]: ok(FIRST) },
          { url: '/?changed=1' },
        );
        const toggle = el.querySelector<HTMLButtonElement>('app-filter-pill.changed button');
        expect(toggle?.getAttribute('aria-pressed')).toBe('true');
        expect(words(el.querySelector('app-empty-state'))).toContain(
          'No card matches these filters.',
        );
        button('Clear filters')?.click();
        await fixture.whenStable();
        expect(router.url).toBe('/');
        expect(el.querySelector('app-filter-pill.changed')).toBeNull();
        expect(el.querySelectorAll('li[data-key]').length).toBeGreaterThan(0);
      });

      it('says a last visit a day or more back by its day', async () => {
        for (const [lastVisit, said] of [
          ['2026-11-22T08:00:00.000Z', 'Changed since your last visit, yesterday.'],
          ['2026-11-12T08:00:00.000Z', 'Changed since your last visit, on 12 Nov.'],
        ] as const) {
          const page = await board({
            [BOARD_GET]: ok({ ...BOARD, lastVisit }),
            [`${BOARD_GET}?since=${encodeURIComponent(lastVisit)}`]: ok({ ...BOARD, lastVisit }),
          });
          expect(words(page.el.querySelector('.since .said'))).toBe(said);
          vi.restoreAllMocks();
          TestBed.resetTestingModule();
        }
      });

      it('says the summary again when the changed filter turns on beside other filters', async () => {
        const two = `${BOARD_GET}?type=Bug&priority=high`;
        const { el, fixture } = await board(
          { [two]: ok(BOARD), [`${two}&${SINCE}`]: ok(BOARD) },
          { url: '/?type=Bug&priority=high' },
        );
        document.getElementById('wl-announcer')?.replaceChildren();
        el.querySelector<HTMLButtonElement>('app-filter-pill.changed button')?.click();
        await fixture.whenStable();
        await vi.waitFor(() => expect(announced()).toBe('Showing issues matching your filters.'));
      });

      describe('with cards on a page not loaded yet', () => {
        const PAGE_2 = `${BOARD_GET}?${SINCE}&cursor=c1`;
        const first = { ...quiet(BOARD), nextCursor: 'c1' } satisfies Board;
        const later = (changed: boolean, nextCursor: string | null = null): Board => ({
          ...quiet(BOARD),
          cards: [boardCard('FLT-600', { changed })],
          done: [],
          nextCursor,
        });

        it('loads the next page when J runs out of changed cards, and says no more only when none is left', async () => {
          const { el, fixture, boardGets } = await board({
            [BOARD_GET]: ok(first),
            [PAGE_2]: ok(later(true)),
          });
          await j(fixture, link(el, 'FLT-527'));
          await vi.waitFor(() => expect(focusedKey()).toBe('FLT-600'));
          expect(boardGets()).toEqual([
            '/projects/FLT/board',
            `/projects/FLT/board?${SINCE}&cursor=c1`,
          ]);
          document.getElementById('wl-announcer')?.replaceChildren();
          await j(fixture);
          await vi.waitFor(() => expect(announced()).toBe('No more changed cards.'));
          expect(focusedKey()).toBe('FLT-600');
        });

        it('says more cards are shown when the page it loaded has no changed card, and goes on with the next press', async () => {
          const PAGE_3 = `${BOARD_GET}?${SINCE}&cursor=c2`;
          const { el, fixture, button } = await board({
            [BOARD_GET]: ok(first),
            [PAGE_2]: ok(later(false, 'c2')),
            [PAGE_3]: ok({ ...later(true), cards: [boardCard('FLT-601', { changed: true })] }),
          });
          void button;
          el.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="J"]')?.click();
          await fixture.whenStable();
          await vi.waitFor(() => expect(announced()).toBe('More cards are shown.'));
          el.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="J"]')?.click();
          await fixture.whenStable();
          await vi.waitFor(() => expect(focusedKey()).toBe('FLT-601'));
        });

        it('says under the changed filter that no card loaded so far changed, with Show more, never that nothing matches', async () => {
          const { el, fixture } = await board(
            { [BOARD_GET]: ok(first), [PAGE_2]: ok(later(true)) },
            { url: '/?changed=1' },
          );
          const empty = el.querySelector('app-empty-state');
          expect(words(empty)).toContain(
            'None of the cards loaded so far changed since your last visit.',
          );
          expect(el.textContent).not.toContain('No card matches these filters.');
          // One Show more, inside the empty state.
          const more = [...el.querySelectorAll<HTMLButtonElement>('button')].filter(
            (b) => words(b) === 'Show more',
          );
          expect(more).toHaveLength(1);
          expect(empty?.contains(more[0] ?? null)).toBe(true);
          more[0]?.click();
          await fixture.whenStable();
          expect(el.querySelector('li[data-key="FLT-600"]')).not.toBeNull();
          expect(el.querySelector('app-empty-state')).toBeNull();
        });
      });

      it('keeps the marks for the whole visit', async () => {
        const after = {
          ...BOARD,
          cards: BOARD.cards.map((card) =>
            card.key === 'FLT-449' ? { ...card, status: status('In progress') } : card,
          ),
        } satisfies Board;
        const { el, fixture, press, boardGets } = await board({
          [MOVE]: moved('FLT-449', 'In progress'),
          [`${BOARD_GET}?${SINCE}`]: ok(after),
        });
        await press('FLT-449', 'ArrowRight');
        expect(
          el.querySelector(
            'li[data-key="FLT-449"].marked, li[data-key="FLT-449"] app-changed-mark',
          ),
        ).not.toBeNull();
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        void fakeLive().tell();
        await fixture.whenStable();
        expect(boardGets().at(-1)).toBe(`/projects/FLT/board?${SINCE}`);
        expect(el.querySelector('li[data-key="FLT-449"] app-changed-mark')).not.toBeNull();
        // Opening a card and coming back is a new entry of the board route: the same visit.
        fixture.destroy();
        const back = TestBed.createComponent(BoardPage);
        setRoute('params', { key: 'FLT' });
        await back.whenStable();
        const again = back.nativeElement as HTMLElement;
        expect(boardGets().at(-1)).toBe(`/projects/FLT/board?${SINCE}`);
        expect(words(again.querySelector('.since .said'))).toBe(
          'Changed since your last visit, 4 hours ago.',
        );
        expect(again.querySelectorAll('app-changed-mark').length).toBeGreaterThan(1);
      });

      it('stamps the visit once and says nothing when the stamp fails', async () => {
        const toasts = vi.spyOn(ToastService.prototype, 'show');
        const { el, server, fixture } = await board({
          'POST /projects/FLT/board/visit': { status: 500 },
        });
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        void fakeLive().tell();
        await fixture.whenStable();
        expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
        expect(toasts).not.toHaveBeenCalled();
        expect(el.querySelector('.since')).not.toBeNull();
      });

      it('shows the board after Try again while the stamp is still on its way', async () => {
        const held = gate();
        const { el, fixture, button } = await board(
          { [BOARD_GET]: [{ status: 500 }, ok(BOARD)] },
          { held: { 'POST /projects/FLT/board/visit': held.promise } },
        );
        button('Try again')?.click();
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(el.querySelectorAll('app-board-column').length).toBe(6);
        });
        held.open();
        await fixture.whenStable();
      });

      it('gives a Viewer and an archived project the line, Next changed and J, and stamps their visit', async () => {
        for (const project of [
          { ...FLEET, role: 'Viewer' },
          { ...FLEET, archivedAt: '2026-11-22T10:00:00.000Z' },
        ] satisfies ProjectDetail[]) {
          const { el, fixture, server } = await board({ 'GET /projects/FLT': ok(project) });
          expect(el.querySelector('.since')).not.toBeNull();
          expect(el.querySelector('[aria-keyshortcuts="J"]')).not.toBeNull();
          await j(fixture, link(el, 'FLT-527'));
          await vi.waitFor(() => expect(focusedKey()).toBe('FLT-508'));
          expect(
            server.calls.filter((call) => call.path === '/projects/FLT/board/visit'),
          ).toHaveLength(1);
          vi.restoreAllMocks();
          TestBed.resetTestingModule();
        }
      });
    });
  });
});

describe('BoardPage, on the Ideas board', () => {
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
    await router.navigateByUrl('/projects/IDEA/board');
    const fixture = TestBed.createComponent(BoardPage);
    setRoute('params', { key: 'IDEA' });
    await fixture.whenStable();
    expect([router.url, server.calls.map((call) => call.path)]).toEqual([
      '/projects/IDEA/ideas',
      [],
    ]);
  });

  it('leads a project’s own Ideas’ board to its project’s Ideas, before asking for anything (Ideas per project design)', async () => {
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
    await router.navigateByUrl('/projects/DSPI/board');
    const fixture = TestBed.createComponent(BoardPage);
    setRoute('params', { key: 'DSPI' });
    await fixture.whenStable();
    expect([router.url, server.calls.map((call) => call.path)]).toEqual([
      '/projects/DSP/ideas',
      [],
    ]);
  });
});

// Issue preview plan, task 3.2: the board's openers, the modal's walk down and across the lanes, its patches.
describe('BoardPage, the issue preview’s modal', () => {
  beforeEach(() => {
    media();
    // The frame's own chunk is IssuePreview's spec's: here the board's half alone.
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
  });
  afterEach(() => {
    previewDialog.set(null);
    document.querySelector('.fake-modal')?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const peekOf = (router: Router) =>
    new URL(router.url, 'http://wilco.test').searchParams.get('peek');
  const click = (target: Element, init: MouseEventInit = {}) =>
    target.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1, ...init }),
    );
  /** A stand-in for the open modal: an overlay pane the preview's ref names, with a dialog element and Activity’s filter (its markup) in it. */
  function modal(): { box: HTMLElement; tabs: HTMLElement } {
    const pane = document.createElement('div');
    pane.className = 'fake-modal';
    pane.innerHTML = `<section class="modal" tabindex="-1" data-key-holder><div class="wl-segmented" role="group" aria-label="Show"><button type="button" aria-pressed="false">Comments</button></div></section>`;
    document.body.append(pane);
    previewDialog.set({ overlayRef: { overlayElement: pane } } as never);
    return { box: pane.querySelector('section')!, tabs: pane.querySelector('button')! };
  }
  const press = (target: Element, key: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const lanes = walkLanes(FLEET, BOARD, true).filter((lane) => lane.keys.length);

  it('previews a card and a done row on a plain click or Alt-click, and leaves Enter and a modified click to the link', async () => {
    const { el, router, fixture } = await render();
    click(el.querySelector('li[data-key="FLT-501"] a.title')!);
    await fixture.whenStable();
    const card = peekOf(router);
    await router.navigateByUrl('/');
    click(el.querySelector('app-board-done-panel li[data-key="FLT-503"] a')!, { altKey: true });
    await fixture.whenStable();
    const row = peekOf(router);
    await router.navigateByUrl('/');
    const modified = !click(el.querySelector('li[data-key="FLT-501"] a.title')!, { metaKey: true });
    click(el.querySelector('li[data-key="FLT-501"] a.title')!, { detail: 0 });
    await fixture.whenStable();
    expect([card, row, modified, router.url]).toEqual([
      'FLT-501',
      'FLT-503',
      false,
      '/issues/FLT-501',
    ]);
  });

  // For you plan, tasks 5.2 and 5.3: the foot line on the cards, N and Next for you.
  const needs = (...keys: string[]): Record<string, Reply> => ({
    'GET /me/for-you?project=FLT': {
      status: 200,
      body: {
        readAt: '2026-11-23T09:00:00.000Z',
        look: null,
        needs: keys.map((key) =>
          fyItem(key, key, [fyAct('mentioned', FY_PIOTR, '2026-11-23T07:52:00.000Z')]),
        ),
        follow: [],
        older: { needs: false, follow: false },
      },
    },
  });
  const focused = () => document.activeElement?.closest('li[data-key]')?.getAttribute('data-key');

  it('says what needs the person at a card’s foot, and goes there with N in the board’s order, then says nothing else does', async () => {
    const [a, b] = [lanes[0]!.keys[0]!, lanes[1]!.keys[0]!];
    const { el, fixture } = await render(needs(b, a));
    const foot = (key: string) => el.querySelector(`li[data-key="${key}"] .last`);
    expect(foot(a)?.tagName.toLowerCase()).toBe('app-foot-line');
    expect(foot(a)?.textContent).toContain('Mentioned you');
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
    press(document.body, 'n');
    await vi.waitFor(() => expect(focused()).toBe(a));
    press(document.activeElement!, 'n');
    await vi.waitFor(() => expect(focused()).toBe(b));
    press(document.activeElement!, 'n');
    await fixture.whenStable();
    expect(TestBed.inject(ToastService).current()).toEqual(
      expect.objectContaining({ text: 'Nothing else needs you here.', link: ['/for-you'] }),
    );
    expect(focused()).toBe(b);
  });

  it('opens the next card that needs the person in the modal with N, focus inside it', async () => {
    const [a, b] = [lanes[0]!.keys[0]!, lanes[1]!.keys[0]!];
    const { router, fixture } = await render(needs(a, b), { url: `/?peek=${a}` });
    const { box } = modal();
    press(box, 'n');
    await fixture.whenStable();
    expect(peekOf(router)).toBe(b);
  });

  it('walks the card’s lane with J and K and crosses the lanes with → and ←, with focus inside the modal', async () => {
    const first = lanes[0]!;
    const { router, fixture } = await render({}, { url: `/?peek=${first.keys[0]}` });
    const { box } = modal();
    press(box, 'j');
    await fixture.whenStable();
    const down = peekOf(router);
    press(box, 'ArrowRight');
    await fixture.whenStable();
    const right = peekOf(router);
    press(box, 'k');
    await fixture.whenStable();
    expect([down, right, peekOf(router)]).toEqual([
      first.keys[1],
      lanes[1]!.keys[Math.min(1, lanes[1]!.keys.length - 1)],
      lanes[1]!.keys[0],
    ]);
  });

  it('says the edges, and leaves the arrows to Activity’s filter, and every key outside the modal, alone', async () => {
    const first = lanes[0]!;
    const { router, fixture } = await render({}, { url: `/?peek=${first.keys[0]}` });
    const { box, tabs } = modal();
    press(box, 'k');
    await vi.waitFor(() =>
      expect(announced()).toBe(`${first.keys[0]} is the first card in ${first.status?.name}.`),
    );
    press(box, 'ArrowLeft');
    await vi.waitFor(() => expect(announced()).toBe('No lane further left.'));
    press(tabs, 'ArrowRight');
    press(document.body, 'j');
    await fixture.whenStable();
    expect(peekOf(router)).toBe(first.keys[0]);
  });

  it('starts no drag while the modal is open', async () => {
    const { fixture } = await render({}, { url: '/?peek=FLT-501' });
    const page = fixture.componentInstance as unknown as {
      dragHooks: () => { enabled: () => boolean };
    };
    expect(page.dragHooks().enabled()).toBe(false);
  });

  it('moves a card whose status the modal changed into its new lane behind the veil', async () => {
    const { el, fixture } = await render({}, { url: '/?peek=FLT-501' });
    const card = BOARD.cards.find((each) => each.key === 'FLT-501')!;
    (fixture.componentInstance as unknown as { patchCard: (issue: unknown) => void }).patchCard(
      fleetIssue({
        id: card.id,
        key: card.key,
        title: card.title,
        status: status('Code review'),
        sprint: { number: 14, name: 'Sprint 14' },
      }),
    );
    await fixture.whenStable();
    expect(
      words(
        el
          .querySelector('li[data-key="FLT-501"]')
          ?.closest('app-board-column')
          ?.querySelector('h2'),
      ),
    ).toBe('Code review');
  });

  it('below 900 px, sends a ?peek to the issue’s page with the board under it', async () => {
    media({ split: true });
    const { router, fixture } = await render({}, { url: '/?peek=FLT-501' });
    await fixture.whenStable();
    expect(router.url).toBe('/issues/FLT-501');
  });

  // Issue preview, review 3.
  interface Inside {
    seed: () => unknown;
    previewWaited: () => boolean;
    closedPreview: (changed: boolean) => Promise<void>;
    previewResized: () => void;
  }
  const inside = (fixture: { componentInstance: unknown }) =>
    fixture.componentInstance as unknown as Inside;

  it('leaves the arrows to the editor’s toolbar, a separator and a radio group in the modal', async () => {
    const first = lanes[0]!;
    const { router, fixture } = await render({}, { url: `/?peek=${first.keys[0]}` });
    const { box } = modal();
    box.insertAdjacentHTML(
      'beforeend',
      `<div role="toolbar"><button type="button">Bold</button></div><div role="separator" tabindex="0"></div><div role="radiogroup"><input type="radio" /></div>`,
    );
    for (const owner of [
      '[role="toolbar"] button',
      '[role="separator"]',
      '[role="radiogroup"] input',
    ])
      press(box.querySelector(owner)!, 'ArrowRight');
    await fixture.whenStable();
    expect(peekOf(router)).toBe(first.keys[0]);
  });

  it('seeds the modal only for a card a gesture opened, never for a pasted address or a reload', async () => {
    const { el, router, fixture } = await render({}, { url: '/?peek=FLT-501' });
    const pasted = inside(fixture).seed();
    await router.navigateByUrl('/');
    click(el.querySelector('li[data-key="FLT-501"] a.title')!);
    await fixture.whenStable();
    expect([pasted, (inside(fixture).seed() as { key?: string } | null)?.key]).toEqual([
      null,
      'FLT-501',
    ]);
  });

  it('reads the board again when the modal closed after a change, focus going to the successor of a card the read took away', async () => {
    const without = { ...BOARD, cards: BOARD.cards.filter((each) => each.key !== 'FLT-501') };
    const { el, router, fixture, boardGets } = await render(
      { [`${BOARD_GET}?${SINCE}`]: ok(without) },
      { url: '/?peek=FLT-501' },
    );
    await router.navigateByUrl('/');
    await fixture.whenStable();
    (document.activeElement as HTMLElement | null)?.blur();
    const before = boardGets().length;
    await inside(fixture).closedPreview(false);
    const unchanged = boardGets().length;
    await inside(fixture).closedPreview(true);
    await fixture.whenStable();
    expect([
      unchanged - before,
      boardGets().length - before,
      document.activeElement === el.querySelector('li[data-key="FLT-508"] a[data-peek]'),
    ]).toEqual([0, 1, true]);
  });

  it('gives focus back to the successor in its lane when the open card left the board', async () => {
    const { el, fixture } = await render({}, { url: '/?peek=FLT-501' });
    const card = BOARD.cards.find((each) => each.key === 'FLT-501')!;
    (fixture.componentInstance as unknown as { patchCard: (issue: unknown) => void }).patchCard(
      fleetIssue({
        id: card.id,
        key: card.key,
        title: card.title,
        status: card.status,
        sprint: null,
      }),
    );
    await fixture.whenStable();
    const origin = (
      fixture.componentInstance as unknown as { origin: () => HTMLElement | null }
    ).origin();
    expect(origin).toBe(el.querySelector('li[data-key="FLT-508"] a[data-peek]'));
  });

  it('closes the modal when the window narrows under 900 px', async () => {
    const { router, fixture } = await render({}, { url: '/?peek=FLT-501' });
    media({ split: true });
    inside(fixture).previewResized();
    await fixture.whenStable();
    expect([peekOf(router), router.url.startsWith('/issues/')]).toEqual([null, false]);
  });

  it('while its chunk is on its way, draws the waiting surface with focus on its Close, Tab kept there; Close gives focus back to the card', async () => {
    const { el, router, fixture } = await render();
    const blocks = await fixture.getDeferBlocks();
    await blocks.at(-1)!.render(DeferBlockState.Loading);
    const card = el.querySelector<HTMLElement>('li[data-key="FLT-501"] a.title')!;
    card.focus();
    click(card);
    await fixture.whenStable();
    const close = el.querySelector<HTMLElement>('.preview-waiting button')!;
    const focused = document.activeElement === close;
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    close.dispatchEvent(tab);
    const waited = inside(fixture).previewWaited();
    const closing = vi.spyOn(fixture.debugElement.injector.get(PreviewGesture), 'close');
    close.click();
    const back = document.activeElement === el.querySelector('li[data-key="FLT-501"] a[data-peek]');
    await router.navigateByUrl('/');
    await fixture.whenStable();
    expect([
      focused,
      tab.defaultPrevented,
      waited,
      closing.mock.calls.length,
      back,
      inside(fixture).previewWaited(),
    ]).toEqual([true, true, true, 1, true, false]);
  });
});

describe('BoardPage, a saved view open', () => {
  const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
  const BUGS = {
    id: '019aa0c0-0000-7000-8000-000000000201',
    page: 'board',
    name: 'Customer bugs',
    query: 'type=Bug',
    position: 0,
    version: 1,
    createdBy: maja,
    updatedBy: maja,
    updatedAt: '2026-11-27T09:00:00.000Z',
  };
  const VIEWED = `${BOARD_GET}?type=Bug&${SINCE}`;
  const at = (board: Board = BOARD, url = `/?type=Bug&view=${BUGS.id}`) =>
    render(
      {
        'GET /projects/FLT/views': ok([BUGS]),
        [`${BOARD_GET}?type=Bug`]: ok(board),
        [VIEWED]: ok(board),
      },
      { url },
    );
  afterEach(() => vi.restoreAllMocks());

  it('names the view as the heading after "Board ›" in the title row', async () => {
    const { el } = await at();
    expect(words(el.querySelector('h1'))).toBe('Customer bugs');
    expect(words(el.querySelector('[appTitleCrumb]'))).toBe('Board›');
    expect(el.querySelector('[appTitleCrumb] a')?.getAttribute('href')).toBe('/projects/FLT/board');
  });

  it('keeps the project’s lanes, and an empty lane says so in words while the view is as saved', async () => {
    const { el } = await at();
    const nones = [...el.querySelectorAll('app-board-column .none')].map(words);
    expect(nones.length).toBeGreaterThan(0);
    expect(nones.every((said) => /^Nothing in .+ in this view\.$/.test(said ?? ''))).toBe(true);
    expect(nones.join()).not.toContain('No cards.');
  });

  it('keeps the lanes and its Showing line when the view empties every lane, never "No card matches these filters."', async () => {
    const { el } = await at({ ...BOARD, cards: [], done: [] });
    expect(el.textContent).not.toContain('No card matches these filters.');
    const nones = [...el.querySelectorAll('app-board-column .none')].map(words);
    expect(nones.length).toBeGreaterThan(0);
    expect(nones.every((said) => /^Nothing in .+ in this view\.$/.test(said ?? ''))).toBe(true);
    expect(el.querySelector('.summary app-view-line')).not.toBeNull();
  });

  it('keeps the view line, changed with Reset, when the changed filters match no card', async () => {
    const none = { ...BOARD, cards: [], done: [] };
    const { el } = await render(
      {
        'GET /projects/FLT/views': ok([BUGS]),
        [`${BOARD_GET}?type=Task`]: ok(none),
        [`${BOARD_GET}?type=Task&${SINCE}`]: ok(none),
      },
      { url: `/?type=Task&view=${BUGS.id}` },
    );
    expect(el.textContent).toContain('No card matches these filters.');
    expect(words(el.querySelector('.summary app-view-line'))).toBe(
      'Customer bugs changed, for you until it is saved. Save for everyone Save as a new view Reset',
    );
  });

  it('gives a Viewer no Save as a view on the board, only Copy the address', async () => {
    const { el } = await render(
      {
        'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' } satisfies ProjectDetail),
        'GET /projects/FLT/views': ok([BUGS]),
        [`${BOARD_GET}?type=Task`]: ok(BOARD),
        [`${BOARD_GET}?type=Task&${SINCE}`]: ok(BOARD),
      },
      { url: '/?type=Task' },
    );
    expect(words(el.querySelector('.summary app-view-line'))).toBe('Copy the address');
  });

  it('adds the whole board to the since-line when changes lie outside the view', async () => {
    const { el } = await at({ ...BOARD, changedOutside: true });
    expect(words(el.querySelector('app-board-since .outside'))).toBe(
      'Some changes are outside this view: the whole board.',
    );
    expect(el.querySelector('app-board-since .outside a')?.getAttribute('href')).toBe(
      '/projects/FLT/board',
    );
  });

  it('changes nothing on a board without a view: "No cards." and the since-line as they were', async () => {
    const { el } = await render({ 'GET /projects/FLT/views': ok([BUGS]) });
    expect(words(el.querySelector('h1'))).toBe('Board');
    expect(el.querySelector('app-board-since .outside')).toBeNull();
    const nones = [...el.querySelectorAll('app-board-column .none')].map(words);
    expect(nones.every((said) => said === 'No cards.')).toBe(true);
  });
});
