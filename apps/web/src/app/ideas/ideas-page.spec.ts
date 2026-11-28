import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdeasBoard, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { IdeasPage } from './ideas-page';
import { ideasBoard } from './testing';

const MISSING: Reply = {
  status: 404,
  body: { statusCode: 404, code: 'ideas_board_not_found', message: 'Ideas board not found' },
};
const board = (overrides: Partial<IdeasBoard> = {}): Reply => ({
  status: 200,
  body: ideasBoard(overrides),
});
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
  { me = (): Me => ANNA, more = {} as Record<string, Reply | readonly Reply[]> } = {},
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

  it('draws the header and six skeleton rows in the list’s card at once, hidden from screen readers, and says it is loading; the rows take the same card', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(IdeasPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const skeleton = el.querySelector('.list app-idea-list .skeleton');
    expect([
      el.querySelector('h1')?.textContent?.trim(),
      skeleton?.getAttribute('aria-hidden'),
      skeleton?.querySelectorAll('li').length,
      el.querySelector('[role="status"]')?.textContent?.trim(),
    ]).toEqual(['Ideas', 'true', 6, 'Loading the ideas…']);
    const card = el.querySelector('.list');
    answer(new Response(JSON.stringify(ideasBoard()), { status: 200 }));
    await fixture.whenStable();
    expect([el.querySelector('.list'), el.querySelectorAll('.list li[data-key]').length]).toEqual([
      card,
      21,
    ]);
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
      me: () => PIOTR,
    });
    expect(words('.reader')).toBe(
      'You can read everything here; anyone on the board can add you to change it.',
    );
  });

  it('offers its Admins the board’s Settings, quietly, and nobody else; the organisation’s Owners and Admins from the start', async () => {
    const admin = await render(board({ you: { onBoard: true, admin: true } }));
    const link = admin.el.querySelector('app-page-header [actions]');
    expect([link?.textContent?.trim(), link?.getAttribute('href')]).toEqual([
      'Settings',
      '/projects/IDEA/settings',
    ]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const member = await render(board(), { me: () => PIOTR });
    expect(member.el.querySelector('app-page-header [actions]')).toBeNull();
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
    me = { ...ANNA, ideasBoard: { key: 'IDEA' } };
    empty?.querySelector('button')?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect([
      server.calls.map((call) => `${call.method} ${call.path}`),
      el.querySelector('app-empty-state'),
      el.querySelector('.list .none')?.textContent?.trim(),
    ]).toEqual([['GET /ideas', 'POST /projects', 'GET /ideas'], null, 'No ideas yet.']);
  });

  it('keeps the start offered and says why when the server refuses it', async () => {
    const { el, fixture } = await render(MISSING, {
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
    const member = await render(board({ project: archived }), { me: () => PIOTR });
    expect(member.el.querySelector('app-empty-state .action')?.textContent?.trim()).toBe(
      'An Admin of Ideas can unarchive it.',
    );
  });

  it('says an empty board has no ideas yet, inside the list’s card', async () => {
    const { words } = await render(board({ items: [] }));
    expect(words('.list .none')).toBe('No ideas yet.');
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
      2, 21,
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
