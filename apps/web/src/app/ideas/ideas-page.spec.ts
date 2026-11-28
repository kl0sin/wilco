import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdeasBoard, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { CommandRegistry } from '../commands/command-registry';
import { fleetIssue } from '../issues/testing';
import { IdeaOpen } from './idea-open';
import { IdeasPage } from './ideas-page';
import { IDEAS, idea, ideasBoard } from './testing';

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
};

async function render(
  ideas: Reply | readonly Reply[],
  { me = (): Me => ON_BOARD, more = {} as Record<string, Reply | readonly Reply[]> } = {},
) {
  const server = fakeServer({ 'GET /ideas': ideas, ...more });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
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
  const fixture = TestBed.createComponent(IdeasPage);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await fixture.whenStable();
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

  /** The page while `GET /ideas` is on its way, for the person the session names; `answer` lets the read through. */
  async function held(me: Me) {
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (answer = resolve)),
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
      TestBed.inject(CommandRegistry).page()?.().verbs,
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
    expect(drawn()).toEqual([
      null,
      null,
      [],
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
    const link = admin.el.querySelector('app-page-header a[actions]');
    expect([link?.textContent?.trim(), link?.getAttribute('href')]).toEqual([
      'Settings',
      '/projects/IDEA/settings',
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const member = await render(board(), {
      me: () => ({ ...PIOTR, ideasBoard: ON_BOARD.ideasBoard }),
    });
    expect(member.el.querySelector('app-page-header a[actions]')).toBeNull();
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
      server.calls.map((call) => `${call.method} ${call.path}`),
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

  it('gives a reader not on the board no adder, no New idea and no C', async () => {
    const { el } = await render(board({ you: { onBoard: false, admin: false } }), {
      me: () => READER,
    });
    const press = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    document.body.dispatchEvent(press);
    expect([
      el.querySelector('app-idea-adder'),
      el.querySelector('app-page-header button[actions]'),
      TestBed.inject(CommandRegistry).page()?.().verbs,
      press.defaultPrevented,
    ]).toEqual([null, null, [], false]);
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
    const opened = vi.spyOn(TestBed.inject(IdeaOpen), 'openIdea').mockResolvedValue(true);
    const field = el.querySelector<HTMLInputElement>('app-idea-adder input')!;
    field.focus();
    field.value = 'Weekly delivery summary for each customer. Customers ask for it.';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('.just')).not.toBeNull());
    await fixture.whenStable();
    const row = el.querySelector('li[data-key="IDEA-40"]');
    expect([
      server.calls.map((call) => `${call.method} ${call.path}`),
      server.calls[1]?.body,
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
    expect([server.calls.length, el.querySelectorAll('.list li[data-key]').length]).toEqual([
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
      '/projects/IDEA',
    ]);
  });
});
