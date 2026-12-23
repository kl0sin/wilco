import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { IdeasBoard, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { SessionClient } from '../session/session.client';
import { FakeLive, fakeLive } from '../live/testing';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { CommandRegistry } from '../commands/command-registry';
import { fleetIssue } from '../issues/testing';
import { ToastService } from '../toasts/toast.service';
import { fakeClock } from '../ui/atoms/testing';
import { IdeaOpen } from './idea-open';
import { ProjectsStore } from '../projects/projects.store';
import { IdeasPage } from './ideas-page';
import { IDEAS, IDEA_FIELDS, idea, ideasBoard } from './testing';

const MISSING: Reply = {
  status: 404,
  body: { statusCode: 404, code: 'ideas_board_not_found', message: 'Ideas board not found' },
};
const board = (overrides: Partial<IdeasBoard> = {}): Reply => ({
  status: 200,
  body: ideasBoard(overrides),
});
/** The session names the board and whether the person is on it, so the page knows before the read answers. */
const ON_BOARD: Me = { ...ANNA, ideasBoard: { key: 'IDEA', onBoard: true, archived: false } };
const READER: Me = { ...PIOTR, ideasBoard: { key: 'IDEA', onBoard: false, archived: false } };
const PROJECT = {
  id: '019aa0c0-0000-7000-8000-000000000120',
  key: 'IDEA',
  name: 'Ideas',
  description: null,
  visibility: 'organisation_read',
  kind: 'ideas',
  archivedAt: null,
  sprints: false,
};

/** The calls but the foot lines' read, which each board read sends beside it (For you plan, task 5.1). */
const reads = (server: ReturnType<typeof fakeServer>) =>
  server.calls.filter((call) => !call.path.startsWith('/me/for-you'));

async function render(
  ideas: Reply | readonly Reply[],
  {
    me = (): Me => ON_BOARD,
    more = {} as Record<string, Reply | readonly Reply[]>,
    url = '/',
    /** Holds the first read of the board until it resolves; the page is then not waited for. */
    first = null as Promise<void> | null,
  } = {},
) {
  const server = fakeServer({ 'GET /ideas': ideas, ...more });
  let boardReads = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (first && url.endsWith('/ideas') && boardReads++ === 0) await first;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(me()), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(IdeasPage);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  if (first) fixture.detectChanges();
  else await fixture.whenStable();
  const words = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  return { fixture, el, words, server };
}

describe('IdeasPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
  });

  it('is the board’s own page, its chunk marked by its host class, with the header’s heading and lead', async () => {
    const { el, words } = await render(board());
    expect([
      el.classList.contains('wl-ideas-page'),
      words('h1'),
      words('app-page-header p'),
    ]).toEqual([true, 'Ideas', 'What the business asked for, and how far each thing has come.']);
  });

  it('reads the board again, quietly, when a nudge names its Ideas project, and keeps it when that read fails (live updates design)', async () => {
    const { el, server, words } = await render([board(), { status: 500, body: {} }]);
    const own = ideasBoard().project.key;
    const reads = () => server.calls.filter((call) => call.path === '/ideas').length;
    await fakeLive().tell({ project: 'DSP', keys: ['DSP-1'] });
    expect(reads()).toBe(1);
    await fakeLive().tell({ project: own, keys: [`${own}-3`] });
    expect(reads()).toBe(2);
    expect(words('h1')).toBe('Ideas');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('reads the board again once its first read has answered, when a nudge came while it was on its way (review 2026-12-12)', async () => {
    let open = () => undefined as void;
    const first = new Promise<void>((resolve) => (open = resolve));
    const { fixture, server } = await render([board(), board()], { first });
    const own = ideasBoard().project.key;
    const told = fakeLive().tell({ project: own, keys: [`${own}-3`] });
    open();
    await told;
    await fixture.whenStable();
    expect(server.calls.filter((call) => call.path === '/ideas')).toHaveLength(2);
  });

  it('watches its project once across reads, so a nudge owed during a read is not dropped by watching anew (night CI 2026-12-11)', async () => {
    const watch = vi.spyOn(FakeLive.prototype, 'watch');
    const { fixture } = await render([board(), board()]);
    const own = ideasBoard().project.key;
    await fakeLive().tell({ project: own, keys: [`${own}-3`] });
    await fixture.whenStable();
    expect(watch).toHaveBeenCalledTimes(1);
  });

  /** The page while `GET /ideas` is on its way, for the person the session names; `answer` lets the read through. */
  async function held(me: Me) {
    let answer: (response: Response) => void = () => undefined;
    // The foot lines' read beside the board's (For you plan, task 5.1) answers at once; the board's is held.
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
      String(input instanceof Request ? input.url : input).includes('/me/for-you')
        ? Promise.resolve(new Response(null, { status: 404 }))
        : new Promise<Response>((resolve) => (answer = resolve)),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: SessionClient,
          useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(IdeasPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      answer: (body: unknown, status = 200) =>
        answer(new Response(JSON.stringify(body), { status })),
    };
  }

  it('draws the header, the adder and six skeleton rows in the list’s card at once for a person on the board, hidden from screen readers, and says it is loading; the rows take the same card', async () => {
    const { el, fixture, answer } = await held(ON_BOARD);
    const skeleton = el.querySelector('.list app-idea-list .skeleton');
    expect([
      el.querySelector('h1')?.textContent?.trim(),
      el.querySelector('.list')?.firstElementChild?.tagName.toLowerCase(),
      el.querySelector('app-page-header button[actions]') !== null,
      skeleton?.getAttribute('aria-hidden'),
      skeleton?.querySelectorAll('li').length,
      el.querySelector('[role="status"]')?.textContent?.trim(),
    ]).toEqual(['Ideas', 'app-idea-adder', true, 'true', 6, 'Loading the ideas…']);
    const card = el.querySelector('.list');
    answer(ideasBoard());
    await fixture.whenStable();
    // Shipped and Not doing start closed (task 2.5): the eighteen open ideas.
    expect([el.querySelector('.list'), el.querySelectorAll('.list li[data-key]').length]).toEqual([
      card,
      18,
    ]);
  });

  it('offers a reader the session says is not on the board nothing to add while the read is on its way: no adder, no New idea, no verb, C left alone, and the reader’s line already there', async () => {
    const { el, fixture, answer } = await held(READER);
    const press = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    document.body.dispatchEvent(press);
    const drawn = () => [
      el.querySelector('app-idea-adder'),
      el.querySelector('app-page-header button[actions]'),
      TestBed.inject(CommandRegistry)
        .page()?.()
        .verbs.map((verb) => verb.id),
      el.querySelector('.reader')?.textContent?.trim(),
      el.querySelector('.list app-idea-list .skeleton') !== null,
    ];
    expect([...drawn(), press.defaultPrevented]).toEqual([
      null,
      null,
      [],
      'You can read everything here; anyone on the board can add you to change it.',
      true,
      false,
    ]);
    answer(ideasBoard({ you: { onBoard: false, admin: false } }));
    await fixture.whenStable();
    // Nothing to add once the board is there either; Next for you (For you plan, task 5.3) comes with the list.
    expect(drawn()).toEqual([
      null,
      null,
      ['next-for-you'],
      'You can read everything here; anyone on the board can add you to change it.',
      false,
    ]);
  });

  it('draws “No Ideas board yet” at once, with no skeleton, when the session names no board', async () => {
    const { el } = await held(PIOTR);
    expect([
      el.querySelector('app-empty-state h2')?.textContent?.trim(),
      el.querySelector('.list'),
      el.querySelector('app-page-header button[actions]'),
    ]).toEqual(['No Ideas board yet', null, null]);
  });

  it('draws the archived board at once, with no skeleton and nothing to add, when the session says it is archived', async () => {
    const { el } = await held({
      ...PIOTR,
      ideasBoard: { key: 'IDEA', onBoard: true, archived: true },
    });
    expect([
      el.querySelector('app-empty-state h2')?.textContent?.trim(),
      el.querySelector('.list'),
      el.querySelector('app-page-header button[actions]'),
      TestBed.inject(CommandRegistry).page()?.().verbs,
    ]).toEqual(['The Ideas board is archived.', null, null, []]);
  });

  it('lists the board’s ideas in its one card, in the answer’s order, with no line for a person on the board', async () => {
    const { el } = await render(board());
    const keys = [...el.querySelectorAll('.list li[data-key]')].map((li) =>
      li.getAttribute('data-key'),
    );
    expect([keys.slice(0, 3), el.querySelector('.reader'), el.querySelector('.truncated')]).toEqual(
      [['IDEA-3', 'IDEA-7', 'IDEA-9'], null, null],
    );
  });

  it('tells a reader not on the board that anyone on it can add them', async () => {
    const { words } = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => READER,
    });
    expect(words('.reader')).toBe(
      'You can read everything here; anyone on the board can add you to change it.',
    );
  });

  it('offers its Admins the board’s Settings, quietly, and nobody else; the organisation’s Owners and Admins from the start', async () => {
    const admin = await render(board({ you: { onBoard: true, admin: true } }));
    const link = admin.el.querySelector('app-page-header .links a');
    expect([link?.textContent?.trim(), link?.getAttribute('href')]).toEqual([
      'Settings',
      '/projects/IDEA/settings',
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const member = await render(board(), {
      me: () => ({ ...PIOTR, ideasBoard: ON_BOARD.ideasBoard }),
    });
    expect(
      [...member.el.querySelectorAll('app-page-header .links a')].map((each) =>
        each.textContent?.trim(),
      ),
    ).toEqual(['Members']);
  });

  it('leads everyone on the board to its Members page, where they add people, and nobody off it', async () => {
    const member = await render(board(), {
      me: () => ({ ...PIOTR, ideasBoard: ON_BOARD.ideasBoard }),
    });
    const link = [...member.el.querySelectorAll('app-page-header .links a')].find(
      (each) => each.textContent?.trim() === 'Members',
    );
    expect(link?.getAttribute('href')).toBe('/projects/IDEA/members');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const reader = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => ({ ...PIOTR, ideasBoard: { key: 'IDEA', onBoard: false, archived: false } }),
    });
    expect(reader.el.querySelector('app-page-header .links a')).toBeNull();
  });

  it('with no board, offers an Owner “Start the Ideas board”, which makes it from the template and opens it, focus on the page’s heading', async () => {
    let me: Me = ANNA;
    const { el, fixture, server } = await render([MISSING, board({ items: [] })], {
      me: () => me,
      more: { 'POST /projects': { status: 201, body: PROJECT } },
    });
    const empty = el.querySelector('app-empty-state');
    expect([
      empty?.querySelector('h2')?.textContent?.trim(),
      empty?.querySelector('.wl-lead')?.textContent?.trim(),
      empty?.querySelector('button')?.textContent?.trim(),
    ]).toEqual([
      'No Ideas board yet',
      'It is where the business puts ideas and follows them to delivery.',
      'Start the Ideas board',
    ]);
    me = ON_BOARD;
    empty?.querySelector('button')?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect([
      reads(server).map((call) => `${call.method} ${call.path}`),
      el.querySelector('app-empty-state'),
      el.querySelector('.list .none')?.textContent?.trim(),
    ]).toEqual([
      ['GET /ideas', 'POST /projects', 'GET /ideas'],
      null,
      'No ideas yet. Put the first one in above: what, then why.',
    ]);
  });

  it('keeps the start offered and says why when the server refuses it', async () => {
    const { el, fixture } = await render(MISSING, {
      me: () => ANNA,
      more: {
        'POST /projects': {
          status: 409,
          body: { statusCode: 409, code: 'ideas_board_exists', message: 'exists' },
        },
      },
    });
    el.querySelector<HTMLButtonElement>('app-empty-state button')?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('app-empty-state button')?.textContent?.trim(),
      el.querySelector('app-empty-state [role="alert"]')?.textContent?.trim(),
    ]).toEqual([
      'Start the Ideas board',
      'There is an Ideas board already. Reload the page to open it.',
    ]);
  });

  it('says how to start the board when another project holds the key IDEA, which cannot change', async () => {
    const { el, fixture } = await render(MISSING, {
      me: () => ANNA,
      more: {
        'POST /projects': {
          status: 409,
          body: { statusCode: 409, code: 'project_key_taken', message: 'taken' },
        },
      },
    });
    el.querySelector<HTMLButtonElement>('app-empty-state button')?.click();
    await fixture.whenStable();
    expect(el.querySelector('app-empty-state [role="alert"]')?.textContent?.trim()).toBe(
      'Another project already uses the key IDEA. Start the board from New project with the Ideas template and another key.',
    );
  });

  it('with no board, tells a Member that an Admin of the organisation starts it, with no button', async () => {
    const { el } = await render(MISSING, { me: () => PIOTR });
    expect([
      el.querySelector('app-empty-state h2')?.textContent?.trim(),
      el.querySelector('app-empty-state .action')?.textContent?.trim(),
      el.querySelector('app-empty-state button'),
    ]).toEqual(['No Ideas board yet', 'An Admin of the organisation starts it.', null]);
  });

  it('says an archived board is archived: its Admins get its Settings, everyone else who can unarchive it', async () => {
    const archived = { key: 'IDEA', name: 'Ideas', archived: true };
    const admin = await render(board({ project: archived, you: { onBoard: true, admin: true } }));
    const link = admin.el.querySelector('app-empty-state .action a');
    expect([
      admin.el.querySelector('app-empty-state h2')?.textContent?.trim(),
      link?.textContent?.trim(),
      link?.getAttribute('href'),
      admin.el.querySelector('.list'),
    ]).toEqual([
      'The Ideas board is archived.',
      'Open its settings',
      '/projects/IDEA/settings',
      null,
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const member = await render(board({ project: archived }), {
      me: () => ({ ...PIOTR, ideasBoard: { key: 'IDEA', onBoard: true, archived: true } }),
    });
    expect(member.el.querySelector('app-empty-state .action')?.textContent?.trim()).toBe(
      'An Admin of Ideas can unarchive it.',
    );
  });

  it('says an empty board has no ideas yet, inside the list’s card, and to a person on the board where to put the first one', async () => {
    const { words } = await render(board({ items: [] }));
    expect(words('.list .none')).toBe('No ideas yet. Put the first one in above: what, then why.');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const reader = await render(board({ items: [], you: { onBoard: false, admin: false } }), {
      me: () => READER,
    });
    expect(reader.words('.list .none')).toBe('No ideas yet.');
  });

  it('gives a person on the board the adder as the card’s first line and New idea with its key cap C, which, like C and the command menu’s New idea, puts focus in it', async () => {
    const { el, fixture } = await render(board());
    const field = el.querySelector<HTMLInputElement>('.list > app-idea-adder input');
    const button = el.querySelector<HTMLButtonElement>('app-page-header button[actions]');
    expect([
      el.querySelector('.list')?.firstElementChild?.tagName.toLowerCase(),
      button?.textContent?.replace(/\s+/g, ' ').trim(),
      button?.getAttribute('aria-keyshortcuts'),
    ]).toEqual(['app-idea-adder', 'New ideaC', 'C']);
    button?.click();
    expect(document.activeElement).toBe(field);
    field?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    expect(document.activeElement).toBe(field);
    field?.blur();
    const verb = TestBed.inject(CommandRegistry)
      .page()?.()
      .verbs.find((each) => each.id === 'new-idea');
    expect([verb?.label, verb?.keys]).toEqual(['New idea', 'C']);
    verb?.open?.({ title: null, returnTo: null });
    await fixture.whenStable();
    expect(document.activeElement).toBe(field);
  });

  it('leaves C to a preview’s frame: with focus inside one, the adder takes nothing (review 5, point 2)', async () => {
    const { fixture } = await render(board());
    const frame = document.body.appendChild(document.createElement('section'));
    frame.setAttribute('data-key-holder', '');
    const inside = frame.appendChild(document.createElement('button'));
    inside.focus();
    inside.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    const at = document.activeElement;
    frame.remove();
    expect(at).toBe(inside);
  });

  it('gives a reader not on the board no adder, no New idea and no C', async () => {
    const { el } = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => READER,
    });
    const press = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    document.body.dispatchEvent(press);
    expect([
      el.querySelector('app-idea-adder'),
      el.querySelector('app-page-header button[actions]'),
      TestBed.inject(CommandRegistry)
        .page()?.()
        .verbs.map((verb) => verb.id),
      press.defaultPrevented,
    ]).toEqual([null, null, ['next-for-you'], false]);
  });

  it('puts an idea in with two sentences and Enter: sent to the board, then read back; the new row in Not placed and “Just put in” linking to it through openIdea', async () => {
    const added = idea(40, 'Weekly delivery summary for each customer', 'Customers ask for it.', {
      stage: 'triage',
      owner: null,
      raised: 'anna',
      created: '11-27',
    });
    const { el, fixture, server } = await render([board(), board({ items: [...IDEAS, added] })], {
      more: {
        'POST /projects/IDEA/issues': {
          status: 201,
          body: fleetIssue({ key: 'IDEA-40', title: 'Weekly delivery summary for each customer' }),
        },
      },
    });
    const opened = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockReturnValue(false);
    const field = el.querySelector<HTMLInputElement>('app-idea-adder input')!;
    field.focus();
    field.value = 'Weekly delivery summary for each customer. Customers ask for it.';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('.just')).not.toBeNull());
    await fixture.whenStable();
    const row = el.querySelector('li[data-key="IDEA-40"]');
    expect([
      reads(server).map((call) => `${call.method} ${call.path}`),
      reads(server)[1]?.body,
      el.querySelector('.just')?.textContent?.replace(/\s+/g, ' ').trim(),
      row?.closest('section')?.querySelector('.gname')?.textContent,
      row?.classList.contains('wl-fade-in'),
      field.value,
      document.activeElement === field,
    ]).toEqual([
      ['GET /ideas', 'POST /projects/IDEA/issues', 'GET /ideas'],
      {
        title: 'Weekly delivery summary for each customer',
        description: 'Customers ask for it.',
      },
      'Just put in: Weekly delivery summary for each customer, under Not placed.',
      'Not placed',
      true,
      '',
      true,
    ]);
    el.querySelector<HTMLAnchorElement>('.just a')?.click();
    expect(opened).toHaveBeenCalledWith('IDEA-40', 'added');
    // A plain click (the browser counts it) asks openIdea with the gesture, the adder as its opener (issue preview plan 4b.2).
    el.querySelector<HTMLAnchorElement>('.just a')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
    );
    expect(opened).toHaveBeenLastCalledWith('IDEA-40', 'added', 'click');
  });

  it('keeps the text and says why when the board refuses an idea', async () => {
    const { el } = await render(board(), {
      more: {
        'POST /projects/IDEA/issues': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
        },
      },
    });
    const field = el.querySelector<HTMLInputElement>('app-idea-adder input')!;
    field.value = 'Returns at the door';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() =>
      expect(el.querySelector('app-idea-adder [role="alert"]')?.textContent?.trim()).toBe(
        'Only people on the board put ideas in. Anyone on it can add you.',
      ),
    );
    expect(field.value).toBe('Returns at the door');
  });

  it('says a failed read in the card with Try again focused, and Try again draws the board', async () => {
    const { el, fixture, server } = await render(['offline', board()]);
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Try again'));
    expect(el.querySelector('.list [role="alert"]')?.textContent?.trim()).toBe(
      'The ideas did not load.',
    );
    (document.activeElement as HTMLButtonElement).click();
    await fixture.whenStable();
    expect([reads(server).length, el.querySelectorAll('.list li[data-key]').length]).toEqual([
      2, 18,
    ]);
  });

  it('says when the board holds more open ideas than it shows, with a way to the plain list', async () => {
    const { el } = await render(board({ truncated: true }));
    const line = el.querySelector('.truncated');
    expect([
      line?.textContent?.replace(/\s+/g, ' ').trim(),
      line?.querySelector('a')?.getAttribute('href'),
    ]).toEqual([
      'This list holds the first open ideas in our order. Every idea is in the plain list.',
      '/projects/IDEA/issues',
    ]);
  });
});

describe('IdeasPage: filters and the Showing line', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
  });
  const keys = (el: HTMLElement) =>
    [...el.querySelectorAll('.list li[data-key]')].map((li) => li.getAttribute('data-key'));
  const groups = (el: HTMLElement) =>
    [...el.querySelectorAll('.list section[data-group]')].map((group) =>
      group.querySelector('.gname')?.textContent?.trim(),
    );

  it('draws the filter bar under the header and says “Showing all ideas.” with the page, before the board answers', async () => {
    const { el, words } = await render([]);
    expect([
      !!el.querySelector('app-page-header app-ideas-filter-bar'),
      words('.summary app-result-summary'),
      el.querySelector('.summary button'),
    ]).toEqual([true, 'Showing all ideas.', null]);
  });

  it('filters the ideas of the address in the browser, sending nothing, an empty group not drawn', async () => {
    const { el, words, server } = await render(board(), { url: '/?health=at_risk' });
    expect([
      keys(el),
      groups(el),
      words('.summary app-result-summary'),
      words('.summary button'),
      reads(server).map((call) => `${call.method} ${call.path}`),
    ]).toEqual([
      ['IDEA-7', 'IDEA-18', 'IDEA-30'],
      ['Now', 'Next', 'Later'],
      'Showing ideas that are at risk.',
      'Clear filters',
      ['GET /ideas'],
    ]);
  });

  it('writes a filter picked in the bar to the address, a pick after opening a history entry', async () => {
    const { el, fixture } = await render(board());
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    el.querySelector<HTMLButtonElement>('app-filter-pill[data-filter="health"] button')!.click();
    await fixture.whenStable();
    document
      .querySelectorAll<HTMLElement>('.cdk-overlay-container [role="menuitemcheckbox"]')[1]!
      .click();
    await fixture.whenStable();
    expect(navigate.mock.calls[0]![1]).toMatchObject({
      queryParams: { health: ['at_risk'], owner: null, text: null },
      queryParamsHandling: 'merge',
      replaceUrl: false,
    });
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  it('sends nothing when a filter is picked in the bar, on the list and in Briefing: the one read is filtered in the browser', async () => {
    for (const url of ['/', '/?tab=brief']) {
      const { el, fixture, server } = await render(board(), { url });
      el.querySelector<HTMLButtonElement>('app-filter-pill[data-filter="health"] button')!.click();
      await fixture.whenStable();
      document
        .querySelectorAll<HTMLElement>('.cdk-overlay-container [role="menuitemcheckbox"]')[1]!
        .click();
      await fixture.whenStable();
      await vi.waitFor(() =>
        expect(TestBed.inject(Router).url).toBe(
          url === '/' ? '/?health=at_risk' : '/?tab=brief&health=at_risk',
        ),
      );
      await fixture.whenStable();
      expect(reads(server).map((call) => `${call.method} ${call.path}`)).toEqual(['GET /ideas']);
      document.querySelector('.cdk-overlay-container')?.replaceChildren();
      fixture.destroy();
      document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
      TestBed.resetTestingModule();
    }
  });

  it('says when nothing matches, with Clear filters, which takes every filter away and puts focus in the find field', async () => {
    const { el, words, fixture } = await render(board(), {
      url: '/?health=off_track&owner=none',
    });
    expect([keys(el), words('.list .none')]).toEqual([
      [],
      'No idea matches these filters. Clear filters',
    ]);
    el.querySelector<HTMLButtonElement>('.list .none button')!.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect([keys(el).length, words('.summary app-result-summary')]).toEqual([
      18,
      'Showing all ideas.',
    ]);
    expect(document.activeElement).toBe(el.querySelector('app-ideas-filter-bar input'));
  });
});

describe('IdeasPage: Briefing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
  });
  const tabs = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLButtonElement>('app-page-header [role="tab"]')].map((tab) => [
      tab.textContent?.trim(),
      tab.getAttribute('aria-selected'),
    ]);
  const briefKeys = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLElement>('app-briefing [data-key]')].map(
      (item) => item.dataset['key'],
    );
  /** Briefing is deferred inside the route: its chunk comes in, then it draws. */
  const briefing = async (fixture: { whenStable(): Promise<unknown> }, el: HTMLElement) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector('app-briefing section')).not.toBeNull();
    });

  it('puts List | Briefing in the header as tabs, List chosen, the list in its panel', async () => {
    const { el } = await render(board());
    expect(tabs(el)).toEqual([
      ['List', 'true'],
      ['Briefing', 'false'],
    ]);
    const list = el.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
    expect(list.querySelector('.list li[data-key]')).not.toBeNull();
    expect(el.querySelector('app-briefing')).toBeNull();
  });

  it('switches to Briefing by its address key, writing tab=brief and sending nothing: the same read', async () => {
    const { el, fixture, server } = await render(board());
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    el.querySelectorAll<HTMLButtonElement>('app-page-header [role="tab"]')[1]!.click();
    await fixture.whenStable();
    expect(navigate.mock.calls[0]![1]).toMatchObject({
      queryParams: { tab: 'brief' },
      queryParamsHandling: 'merge',
    });
    await briefing(fixture, el);
    expect(tabs(el)).toEqual([
      ['List', 'false'],
      ['Briefing', 'true'],
    ]);
    expect(el.querySelector('.list')).toBeNull();
    expect(reads(server).map((call) => `${call.method} ${call.path}`)).toEqual(['GET /ideas']);
  });

  it('reads the same filters as the list: the address’s, through the same read', async () => {
    const { el, fixture, words } = await render(board(), { url: '/?tab=brief&health=at_risk' });
    await briefing(fixture, el);
    expect(briefKeys(el).sort()).toEqual(['IDEA-18', 'IDEA-30', 'IDEA-7']);
    expect(words('.summary app-result-summary')).toBe('Showing ideas that are at risk.');
    expect(el.querySelector('app-page-header app-ideas-filter-bar')).not.toBeNull();
  });

  it('says when nothing matches in Briefing too, with Clear filters', async () => {
    const { fixture, words } = await render(board(), {
      url: '/?tab=brief&health=off_track&owner=none',
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(words('app-briefing .none')).toBe('No idea matches these filters. Clear filters');
    });
  });

  it('opens a title through openIdea', async () => {
    const { el, fixture } = await render(board(), { url: '/?tab=brief' });
    const open = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockReturnValue(false);
    await briefing(fixture, el);
    el.querySelector<HTMLAnchorElement>('app-briefing [data-key="IDEA-3"] h4 a')!.click();
    expect(open).toHaveBeenCalledWith('IDEA-3', 'briefing');
  });

  it('gives a person on the board the adder at its foot, which New idea focuses', async () => {
    const { el, fixture } = await render(board(), { url: '/?tab=brief' });
    await briefing(fixture, el);
    const field = el.querySelector<HTMLInputElement>('app-briefing app-idea-adder input')!;
    expect(field).not.toBeNull();
    el.querySelector<HTMLButtonElement>('button.new')!.click();
    expect(document.activeElement).toBe(field);
  });

  it('gives a reader not on the board no adder in Briefing', async () => {
    const reader = await render(board({ you: { onBoard: false, admin: false } }), {
      url: '/?tab=brief',
      me: () => READER,
    });
    await briefing(reader.fixture, reader.el);
    expect(reader.el.querySelector('app-idea-adder')).toBeNull();
  });

  it('takes “The rest of Later is in the list” back to the list with Later open, focus on its head', async () => {
    const extra = [50, 51, 52].map((n) =>
      idea(n, `Later idea ${n}`, 'A pitch.', {
        stage: 'triage',
        horizon: 'Later',
        owner: null,
        raised: 'olek',
        created: '01-05',
      }),
    );
    const later = IDEA_FIELDS.horizon.options[2]!.id;
    localStorage.setItem('wilco:ideas:closed', JSON.stringify([later]));
    try {
      const { el, fixture } = await render(board({ items: [...IDEAS, ...extra] }), {
        url: '/?tab=brief',
      });
      await briefing(fixture, el);
      el.querySelector<HTMLAnchorElement>('app-briefing a.rest')!.click();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        const head = el.querySelector<HTMLButtonElement>(`section[data-group="${later}"] .fold`);
        expect(head?.getAttribute('aria-expanded')).toBe('true');
        expect(document.activeElement).toBe(head);
      });
      expect(TestBed.inject(Router).url).toBe('/');
    } finally {
      localStorage.removeItem('wilco:ideas:closed');
    }
  });
});

// For you plan, tasks 5.2 and 5.3: the foot lines on the rows, N and Next for you.
describe('IdeasPage: what needs the person, and N', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
  });
  const NEEDS: Reply = {
    status: 200,
    body: {
      readAt: '2026-11-30T09:00:00.000Z',
      look: null,
      needs: [
        fyItem('IDEA-9', 'Nine', [fyAct('assigned_you', FY_PIOTR, '2026-11-27T08:15:00.000Z')]),
        fyItem('IDEA-3', 'Three', [
          fyAct('health', FY_PIOTR, '2026-11-27T08:15:00.000Z', { health: 'at_risk' }),
        ]),
      ],
      follow: [],
      older: { needs: false, follow: false },
    },
  };
  const press = () =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
    );
  const title = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLElement>(`li[data-key="${key}"] a.title`);

  it('says on an idea’s row what needs the person, read by the board’s own key', async () => {
    const { el, server } = await render(board(), {
      more: { 'GET /me/for-you?project=IDEA': NEEDS },
    });
    expect(server.calls.map((call) => call.path)).toContain('/me/for-you?project=IDEA');
    expect(
      el.querySelector('li[data-key="IDEA-3"] .foot')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toMatch(/^Set it to At risk · Piotr · /);
    expect(el.querySelector('li[data-key="IDEA-7"] .foot')).toBeNull();
  });

  it('goes with N to the next idea that needs the person in the list’s order, then says nothing else does, focus kept', async () => {
    const { el, fixture } = await render(board(), {
      more: { 'GET /me/for-you?project=IDEA': NEEDS },
    });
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
    expect(document.activeElement).toBe(title(el, 'IDEA-3'));
    press();
    expect(document.activeElement).toBe(title(el, 'IDEA-9'));
    press();
    await fixture.whenStable();
    expect(TestBed.inject(ToastService).current()).toEqual(
      expect.objectContaining({ text: 'Nothing else needs you here.', link: ['/for-you'] }),
    );
    expect(document.activeElement).toBe(title(el, 'IDEA-9'));
    const verb = TestBed.inject(CommandRegistry)
      .page()?.()
      .verbs.find((each) => each.id === 'next-for-you');
    expect([verb?.label, verb?.keys]).toEqual(['Next for you', 'N']);
  });
});

describe('IdeasPage: our order and the keyboard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
    document.getElementById('wl-announcer')?.remove();
  });
  const ORDERED: Reply = { status: 200, body: { issues: [], move: null } };
  const title = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLElement>(`li[data-key="${key}"] a.title`)!;
  const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const said = () => document.getElementById('wl-announcer')?.textContent ?? '';
  const nowKeys = (el: HTMLElement) =>
    [...el.querySelectorAll('section[data-group] li[data-key]')]
      .slice(0, 3)
      .map((li) => li.getAttribute('data-key'));

  it('moves an idea in our order with Alt+↓ on its title, after its neighbour: sent, announced, focus kept on its title', async () => {
    const { el, fixture, server } = await render(board(), {
      more: { 'POST /projects/IDEA/order': ORDERED },
    });
    title(el, 'IDEA-3').focus();
    press(title(el, 'IDEA-3'), 'ArrowDown', { altKey: true });
    await fixture.whenStable();
    await fixture.whenStable();
    expect(nowKeys(el)).toEqual(['IDEA-7', 'IDEA-3', 'IDEA-9']);
    expect(server.calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { keys: ['IDEA-3'], after: 'IDEA-7' },
    ]);
    await vi.waitFor(() => expect(said()).toBe('Moved IDEA-3 below IDEA-7.'));
    expect(document.activeElement).toBe(title(el, 'IDEA-3'));
  });

  it('says the move and nothing after it: the Showing line is said again only when the filters change', async () => {
    const { el, fixture } = await render(board(), {
      more: { 'POST /projects/IDEA/order': ORDERED },
    });
    const pass = fakeClock(fixture);
    press(title(el, 'IDEA-3'), 'ArrowDown', { altKey: true });
    await pass(2000);
    expect(said()).toBe('Moved IDEA-3 below IDEA-7.');
  });

  it('moves two places for Alt+↓ pressed twice at once, each move from where the one before left the row', async () => {
    const { el, fixture, server } = await render(board(), {
      more: { 'POST /projects/IDEA/order': [ORDERED, ORDERED] },
    });
    title(el, 'IDEA-3').focus();
    press(title(el, 'IDEA-3'), 'ArrowDown', { altKey: true });
    press(document.activeElement as HTMLElement, 'ArrowDown', { altKey: true });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(
        server.calls.filter((call) => call.method === 'POST').map((call) => call.body),
      ).toEqual([
        { keys: ['IDEA-3'], after: 'IDEA-7' },
        { keys: ['IDEA-3'], after: 'IDEA-9' },
      ]);
    });
    expect(nowKeys(el)).toEqual(['IDEA-7', 'IDEA-9', 'IDEA-3']);
    expect(document.activeElement).toBe(title(el, 'IDEA-3'));
  });

  it('moves up with Alt+↑ before its neighbour; at its group’s top it sends nothing and says so', async () => {
    const { el, fixture, server } = await render(board(), {
      more: { 'POST /projects/IDEA/order': ORDERED },
    });
    press(title(el, 'IDEA-3'), 'ArrowUp', { altKey: true });
    await fixture.whenStable();
    await vi.waitFor(() => expect(said()).toBe('IDEA-3 is already at the top of Now.'));
    press(title(el, 'IDEA-7'), 'ArrowUp', { altKey: true });
    await fixture.whenStable();
    await fixture.whenStable();
    expect(server.calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { keys: ['IDEA-7'], before: 'IDEA-3' },
    ]);
  });

  it('offers no move by hand under another sort', async () => {
    const { el, fixture, server } = await render(
      board({ view: { ...ideasBoard().view, sort: 'title' } }),
    );
    const first = el.querySelector<HTMLElement>('section[data-group] a.title')!;
    // A move is queued behind the reorder motion: the queue and the motion run out before nothing sent is believed.
    const pass = fakeClock(fixture);
    press(first, 'ArrowDown', { altKey: true });
    await pass(2000);
    expect([server.calls.filter((call) => call.method === 'POST'), said()]).toEqual([[], '']);
  });

  it('offers no move by hand to a reader not on the board', async () => {
    const reader = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => READER,
    });
    press(title(reader.el, 'IDEA-3'), 'ArrowDown', { altKey: true });
    await reader.fixture.whenStable();
    expect(reader.server.calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('puts the row back and says so when the move is refused, focus on its title', async () => {
    const { el, fixture } = await render(board(), {
      more: {
        'POST /projects/IDEA/order': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'No.' },
        },
      },
    });
    title(el, 'IDEA-3').focus();
    press(title(el, 'IDEA-3'), 'ArrowDown', { altKey: true });
    await fixture.whenStable();
    await fixture.whenStable();
    await fixture.whenStable();
    expect(nowKeys(el)).toEqual(['IDEA-3', 'IDEA-7', 'IDEA-9']);
    expect(TestBed.inject(ToastService).message()).toBe(
      'IDEA-3 was not moved: you can no longer change ideas here. The board shows its order now.',
    );
    expect(document.activeElement).toBe(title(el, 'IDEA-3'));
  });

  it('makes each row one tab stop, its title; ← and → walk the row’s controls, ↑ and ↓ the same control across rows and group heads', async () => {
    const { el } = await render(board());
    const row = el.querySelector<HTMLElement>('li[data-key="IDEA-3"]')!;
    const tabbable = [...row.querySelectorAll<HTMLElement>('a, button')].filter(
      (each) => each.tabIndex >= 0 && !each.closest('app-update-composer'),
    );
    expect(tabbable).toEqual([title(el, 'IDEA-3')]);
    const at = () => {
      const focused = document.activeElement as HTMLElement;
      const key = focused.closest('li[data-key]')?.getAttribute('data-key');
      const what = focused.matches('a.title')
        ? 'title'
        : focused.matches('button.update')
          ? 'update'
          : focused.matches('button.health')
            ? 'health'
            : (focused.closest('[data-slot]')?.getAttribute('data-slot') ?? focused.tagName);
      return `${key} ${what}`;
    };
    title(el, 'IDEA-3').focus();
    const walk: string[] = [];
    for (const key of [
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
    ]) {
      press(document.activeElement as HTMLElement, key);
      walk.push(at());
    }
    expect(walk).toEqual([
      'IDEA-3 owner',
      `IDEA-3 ${IDEA_FIELDS.impact.id}`,
      `IDEA-3 ${IDEA_FIELDS.effort.id}`,
      'IDEA-3 health',
      'IDEA-3 update',
      'IDEA-3 update',
      'IDEA-3 update',
    ]);
    press(document.activeElement as HTMLElement, 'ArrowDown');
    expect(at()).toBe('IDEA-7 update');
    press(document.activeElement as HTMLElement, 'ArrowLeft');
    expect(at()).toBe('IDEA-7 health');
    title(el, 'IDEA-15').focus();
    press(title(el, 'IDEA-15'), 'ArrowDown');
    expect(at()).toBe('IDEA-18 title');
    press(document.activeElement as HTMLElement, 'ArrowUp');
    expect(at()).toBe('IDEA-15 title');
  });
});

describe('IdeasPage, a saved view open (views design, delivery B)', () => {
  const olek = { id: '019aa0c0-0000-7000-8000-0000000000a7', name: 'Olek B.', image: null };
  const area = (label: string) => IDEA_FIELDS.area.options.find((each) => each.label === label)!.id;
  const SALES = {
    id: '019aa0c0-0000-7000-8000-000000000204',
    page: 'ideas',
    name: 'Sales',
    query: `f-${IDEA_FIELDS.area.id}=${area('Billing')}`,
    position: 0,
    version: 1,
    createdBy: olek,
    updatedBy: olek,
    updatedAt: '2026-11-27T09:00:00.000Z',
  };
  const VIEWS = { 'GET /projects/IDEA/views': { status: 200, body: [SALES] } };
  const at = `/?f-${IDEA_FIELDS.area.id}=${area('Billing')}&view=${SALES.id}`;
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-ideas-page').forEach((page) => page.remove());
  });

  it('names the view after "Ideas ›" in the title row, its part on the Showing line beside the person’s own display', async () => {
    const { el, words } = await render(board(), { more: VIEWS, url: at });
    expect(words('h1')).toBe('Sales');
    expect(words('app-page-header .row')).toMatch(/^Ideas›Sales/);
    expect(el.querySelector('[appTitleCrumb] a')?.getAttribute('href')).toBe('/ideas');
    expect(el.querySelector('app-ideas-showing app-view-line')).not.toBeNull();
  });

  it('never saves Briefing’s tab or the text: a tab and a find leave the view as saved', async () => {
    const { fixture, words } = await render(board(), {
      more: VIEWS,
      url: `${at}&tab=brief&text=tablet`,
    });
    await fixture.whenStable();
    expect(words('app-view-line')).toBe('');
  });

  it('says the view changed once a filter changes, and offers its acts only to people on the board', async () => {
    const changed = `/?f-${IDEA_FIELDS.area.id}=${area('Planning')}&view=${SALES.id}`;
    const on = await render(board(), { more: VIEWS, url: changed });
    expect(on.words('app-view-line')).toBe(
      'Sales changed, for you until it is saved. Save for everyone Save as a new view Reset',
    );
    on.fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const reader = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => READER,
      more: VIEWS,
      url: changed,
    });
    expect(reader.words('app-view-line')).toBe('Sales changed, for you only. Reset');
  });

  it('keeps an option the board no longer has and says so in a whole sentence, with Drop for people on the board', async () => {
    // With a value that is still there, so Drop leaves something to keep (a view keeps at least one value).
    const gone = {
      ...SALES,
      query: `health=at_risk&f-${IDEA_FIELDS.area.id}=019aa0c0-0000-7000-8000-000000000999`,
    };
    const { words } = await render(board(), {
      more: { 'GET /projects/IDEA/views': { status: 200, body: [gone] } },
      url: `/?${gone.query}&view=${SALES.id}`,
    });
    expect(words('app-result-summary')).toBe(
      'Showing ideas matching your filters. Some of them name something that no longer exists.',
    );
    expect(words('app-view-line')).toBe('Drop what no longer exists');
    expect(words(`app-filter-pill[data-filter="f-${IDEA_FIELDS.area.id}"]`)).toBe(
      'Area: Unknown option (not found)',
    );
  });

  it('Clear filters leaves the view', async () => {
    const { fixture, el } = await render(board(), { more: VIEWS, url: at });
    [...el.querySelectorAll('button')]
      .find((each) => each.textContent?.trim() === 'Clear filters')!
      .click();
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});

// A project's own Ideas (Ideas per project design, "The page"; plan task 2.3): the same page, keyed by the project, differing in the name, the lead and the crumbs. Dispatch (DSP) has its Ideas, DSPI; Depot floor (DPF) has none.
describe('IdeasPage: a project’s own Ideas', () => {
  const DSPI = { key: 'DSPI', parentKey: 'DSP', name: 'Dispatch', onBoard: true, archived: false };
  const listed = (key: string, name: string, role: string) => ({
    id: `019aa0c0-0000-7000-8000-0000000001${key === 'DSP' ? '30' : '40'}`,
    key,
    name,
    description: null,
    visibility: 'organisation',
    kind: 'delivery',
    archivedAt: null,
    sprints: true,
    role,
    assignedToMe: 0,
    activity: Array<number>(14).fill(0),
    lastChangeAt: null,
    recentActors: [],
  });
  const NOT_FOUND: Reply = {
    status: 404,
    body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' },
  };
  async function open(
    url: string,
    routes: Record<string, Reply | readonly Reply[]>,
    me: Me = { ...ON_BOARD, ideasBoards: [DSPI] },
    role = 'Admin',
  ) {
    const server = fakeServer({
      'GET /projects': {
        status: 200,
        body: [listed('DSP', 'Dispatch', role), listed('DPF', 'Depot floor', role)],
      },
      ...routes,
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'projects/:key/ideas', component: IdeasPage }]),
        {
          provide: SessionClient,
          useValue: { me: () => Promise.resolve(me), signOut: () => Promise.resolve(true) },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    await TestBed.inject(ProjectsStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const words = (selector: string) =>
      el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    return { harness, el, words, server };
  }
  afterEach(() => vi.restoreAllMocks());

  it('reads the project’s Ideas by their key and leads with the project’s name; everything else as the organisation’s', async () => {
    const { el, words, server } = await open('/projects/DSP/ideas', {
      'GET /projects/DSPI/ideas': board({
        project: { key: 'DSPI', name: 'Dispatch', archived: false },
      }),
    });
    expect([
      words('h1'),
      words('app-page-header p'),
      el.querySelector('app-idea-adder') !== null,
      el.querySelectorAll('li[data-key]').length > 0,
    ]).toEqual(['Ideas', 'What Dispatch is weighing, before it becomes work.', true, true]);
    expect(server.calls.some((call) => call.path === '/ideas')).toBe(false);
    // Its people are the project's; its stages and fields its own Settings'.
    const links = [...el.querySelectorAll('.links a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/projects/DSPI/settings', '/projects/DSP/members']);
  });

  it('is the organisation’s list under its own key, as at /ideas, where Workspace › Ideas sends it (Ideas per project design, "Workspace › Ideas")', async () => {
    const IDEA = { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false };
    const { el, words, server } = await open(
      '/projects/IDEA/ideas',
      { 'GET /ideas': board() },
      { ...ON_BOARD, ideasBoards: [IDEA, DSPI] },
    );
    expect([
      words('h1'),
      words('app-page-header p'),
      el.querySelector('app-idea-adder') !== null,
      el.querySelectorAll('li[data-key]').length > 0,
    ]).toEqual([
      'Ideas',
      'What the business asked for, and how far each thing has come.',
      true,
      true,
    ]);
    expect(server.calls.some((call) => call.path.startsWith('/projects/IDEA/ideas'))).toBe(false);
    const links = [...el.querySelectorAll('.links a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/projects/IDEA/settings', '/projects/IDEA/members']);
  });

  it('leads a saved view’s crumb back to the list under its own key, where /ideas would be the places', async () => {
    const IDEA = { key: 'IDEA', parentKey: null, name: 'Ideas', onBoard: true, archived: false };
    const view = {
      id: '019aa0c0-0000-7000-8000-000000000205',
      page: 'ideas',
      name: 'At risk',
      query: 'health=at_risk',
      position: 0,
      version: 1,
      createdBy: { id: ANNA.user.id, name: 'Anna K.', image: null },
      updatedBy: { id: ANNA.user.id, name: 'Anna K.', image: null },
      updatedAt: '2026-11-27T09:00:00.000Z',
    };
    const { el } = await open(
      `/projects/IDEA/ideas?health=at_risk&view=${view.id}`,
      { 'GET /ideas': board(), 'GET /projects/IDEA/views': { status: 200, body: [view] } },
      { ...ON_BOARD, ideasBoards: [IDEA, DSPI] },
    );
    expect(el.querySelector('[appTitleCrumb] a')?.getAttribute('href')).toBe(
      '/projects/IDEA/ideas',
    );
  });

  it('offers a project Admin the start when the project has no Ideas, and anyone else the sentence alone', async () => {
    const admin = await open('/projects/DPF/ideas', { 'GET /projects/DPF/ideas': MISSING });
    // A heading like the other first-use stages, and the lead the Ideas board's own stage says.
    expect([
      admin.words('app-empty-state h2'),
      admin.words('app-empty-state p'),
      admin.words('app-empty-state button'),
      admin.words('app-page-header p'),
    ]).toEqual([
      'Depot floor has no Ideas yet',
      'It is where the business puts ideas and follows them to delivery.',
      'Start Ideas for Depot floor',
      'What Depot floor is weighing, before it becomes work.',
    ]);
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const member = await open(
      '/projects/DPF/ideas',
      { 'GET /projects/DPF/ideas': MISSING },
      { ...READER, ideasBoards: [] },
      'Member',
    );
    expect([
      member.words('app-empty-state h2'),
      member.el.querySelector('app-empty-state button'),
    ]).toEqual(['Depot floor has no Ideas yet', null]);
  });

  it('is the app’s “Project not found” for a project the person cannot read, naming nothing of it', async () => {
    const { el, words } = await open('/projects/SEC/ideas', {
      'GET /projects/SEC/ideas': NOT_FOUND,
    });
    expect([words('h1'), el.querySelector('app-page-header'), words('app-page-state a')]).toEqual([
      'Project not found',
      null,
      'All projects',
    ]);
    expect(el.textContent).not.toContain('SEC');
  });

  /** The page with the read of `hold` on its way, and the project list too unless `known`: what is drawn before the answers land; `release` lets them through. */
  async function pending(url: string, hold: string, reply: Reply, known: boolean) {
    const server = fakeServer({
      'GET /projects': { status: 200, body: [listed('DPF', 'Depot floor', 'Admin')] },
      [`GET ${hold}`]: reply,
    });
    const waiting: (() => void)[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const address =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return address.endsWith(hold) || (!known && address.endsWith('/projects'))
        ? new Promise((resolve) => waiting.push(() => resolve(server.fetch(input, init))))
        : server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'projects/:key/ideas', component: IdeasPage }]),
        {
          provide: SessionClient,
          useValue: {
            me: () => Promise.resolve({ ...ON_BOARD, ideasBoards: [DSPI] }),
            signOut: () => Promise.resolve(true),
          },
        },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const projects = TestBed.inject(ProjectsStore).load();
    if (known) await projects;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.fixture.detectChanges();
    const el = harness.fixture.nativeElement as HTMLElement;
    const drawn = () => [
      el.querySelector('app-ideas-showing') !== null,
      el.querySelector('.list') !== null,
      el.textContent?.includes('Loading the ideas') ?? false,
      el.querySelector('app-page-header .lead-room') !== null,
    ];
    return {
      el,
      drawn,
      release: async () => {
        waiting.splice(0).forEach((go) => go());
        await harness.fixture.whenStable();
      },
    };
  }

  it('draws nothing under the header while a missing key’s read is on its way, the lead’s line kept, then “Project not found” (review of delivery 2, finding 1)', async () => {
    const { el, drawn, release } = await pending(
      '/projects/NOPE/ideas',
      '/projects/NOPE/ideas',
      NOT_FOUND,
      true,
    );
    expect(drawn()).toEqual([false, false, false, true]);
    await release();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
  });

  it('draws nothing under the header for an Admin’s project without Ideas while its project and read are on their way, then the start (review of delivery 2, finding 1)', async () => {
    const { el, drawn, release } = await pending(
      '/projects/DPF/ideas',
      '/projects/DPF/ideas',
      MISSING,
      false,
    );
    expect(drawn()).toEqual([false, false, false, true]);
    await release();
    expect(drawn()).toEqual([false, false, false, false]);
    expect([
      el.querySelector('app-page-header p')?.textContent?.trim(),
      el.querySelector('app-empty-state button')?.textContent?.trim(),
    ]).toEqual([
      'What Depot floor is weighing, before it becomes work.',
      'Start Ideas for Depot floor',
    ]);
  });

  it('offers no plain list on a project’s Ideas, whose own key leads back here (review of delivery 2, finding 4)', async () => {
    const { el, words } = await open('/projects/DSP/ideas', {
      'GET /projects/DSPI/ideas': board({
        project: { key: 'DSPI', name: 'Dispatch', archived: false },
        truncated: true,
      }),
    });
    expect([words('.truncated'), el.querySelector('.truncated a')]).toEqual([
      'This list holds the first open ideas in our order.',
      null,
    ]);
  });
});
