import { Component, DestroyRef, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { CommandRegistry, type CommandVerb, type PageCommands } from '../commands/command-registry';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { rememberIssue } from '../commands/recent-issues';
import { fleetIssue, listItem } from '../issues/testing';
import { ThemeService } from '../theme/theme.service';
import { ToastService } from '../toasts/toast.service';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { fakeClock, runningTransition } from '../ui/atoms/testing';
import { SAY_OPENED_MS, open, placeholderName, type CommandMenuHandle } from './command-menu';
import { DEPOT, DISPATCH, projectItem } from './testing';

@Component({ template: '' })
class Blank {}

/** The page behind the menu: the button that opened it, and the sidebar's field, an opener of its own. */
@Component({
  template: `<button type="button" id="opener" i18n>Open</button
    ><button type="button" id="field" data-command-opener i18n>Search or jump to</button>`,
})
class Page {}

/** Anna K. when she may define custom fields too. */
const FIELDS: Me = {
  ...ANNA,
  rules: [...ANNA.rules, { action: 'defineFields', subject: 'Organisation' }],
};

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const field = () => document.querySelector<HTMLInputElement>('[role="dialog"] [role="combobox"]');
/** The words of an element, each drawn part apart, leaving out what is hidden from screen readers unless `all`. */
function words(node: Element | null | undefined, all = false): string {
  if (!node) return '';
  const parts: string[] = [];
  const walk = (at: Node) => {
    if (at instanceof Element && !all && at.getAttribute('aria-hidden') === 'true') return;
    // A label or a key is one piece, its matched letters in elements of their own included.
    if (at instanceof Element && at.matches('app-issue-key')) {
      parts.push(at.textContent?.replace(/\s+/g, '') ?? '');
      return;
    }
    if (at instanceof Element && at.matches('.label, .meta')) {
      parts.push(at.textContent?.replace(/\s+/g, ' ').trim() ?? '');
      return;
    }
    if (at.nodeType === Node.TEXT_NODE) parts.push(at.textContent?.trim() ?? '');
    at.childNodes.forEach(walk);
  };
  walk(node);
  return parts.filter(Boolean).join(' ');
}
/** The words of each option, as heard, and which one is selected. */
const options = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="option"]')].map((option) =>
    option.getAttribute('aria-selected') === 'true' ? `> ${words(option)}` : words(option),
  );
const selected = () =>
  options()
    .find((words) => words.startsWith('> '))
    ?.slice(2) ?? null;

function verb(id: CommandVerb['id'], label: string, more: Partial<CommandVerb> = {}): CommandVerb {
  return { id, label, synonyms: [], icon: 'plus', ...more };
}

/** An issue as the search answers it, of Dispatch unless its key says otherwise. */
function hit(key: string, title: string) {
  const project = key.startsWith('DPF-')
    ? { key: 'DPF', name: 'Depot floor' }
    : { key: 'DSP', name: 'Dispatch' };
  return { ...listItem(fleetIssue({ key, projectKey: project.key, title })), project };
}
const found = (...items: ReturnType<typeof hit>[]): Reply => ({ status: 200, body: { items } });
/** The search and the lookup answer through `issues(path)`; by default the search finds nothing and a key does not exist. */
type Issues = (path: string) => Reply | Promise<Reply>;
const NOTHING: Issues = (path) =>
  path.startsWith('/issues?') ? found() : { status: 404, body: { code: 'not_found' } };

async function at(
  url: string,
  options: {
    me?: Me;
    page?: PageCommands;
    projects?: readonly unknown[];
    issues?: Issues;
    signOut?: () => Promise<boolean>;
    /** Dispatch's people, for Issues assigned to…. */
    people?: Reply;
    /** The guide's index, for the Help group. */
    help?: unknown;
  } = {},
) {
  const server = fakeServer({
    'GET /projects': { status: 200, body: options.projects ?? [DISPATCH, DEPOT] },
    ...(options.help ? { 'GET /help': { status: 200, body: options.help } } : {}),
    ...(options.people ? { 'GET /projects/DSP/people?holders=1': options.people } : {}),
  });
  /** The issue paths asked, in order. */
  const asked: string[] = [];
  const issues = options.issues ?? NOTHING;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).replace('/api/v1', '');
    if (!path.startsWith('/issues')) return server.fetch(input, init);
    asked.push(path);
    const reply = await issues(path);
    if (reply === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(reply.body ?? null), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'stay', component: Blank, canDeactivate: [() => false] },
        { path: '**', component: Blank },
      ]),
      {
        provide: SessionClient,
        useValue: {
          me: () => Promise.resolve(options.me ?? ANNA),
          signOut: options.signOut ?? (() => Promise.resolve(false)),
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const page = signal<PageCommands>(options.page ?? { verbs: [] });
  TestBed.inject(CommandRegistry).provide(page, TestBed.inject(DestroyRef));
  const fixture = TestBed.createComponent(Page);
  await fixture.whenStable();
  const opener = document.getElementById('opener') as HTMLButtonElement;
  opener.focus();
  let elapse: ((ms: number) => Promise<void>) | undefined;
  // Under a faked clock whenStable() would wait on a timer that never runs: render and run what is due now instead.
  const settle = () => (elapse ? elapse(0) : fixture.whenStable());
  /** Fakes the clock from here on (press, type and settle follow it) and answers the step that lets the product's time pass. */
  const clock = () => (elapse = fakeClock(fixture));
  let handle: CommandMenuHandle = open(TestBed.inject(Injector), opener);
  await settle();
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    field()?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
    await settle();
  };
  const type = async (text: string) => {
    const input = field();
    if (!input) throw new Error('the menu is not open');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const reopen = async () => {
    opener.focus();
    handle = open(TestBed.inject(Injector), opener);
    await settle();
  };
  /** Past the search's debounce, and its answers in. */
  const searched = async () => {
    await new Promise((resolve) => setTimeout(resolve, 160));
    await settle();
    await settle();
  };
  return {
    router,
    page,
    opener,
    settle,
    press,
    type,
    searched,
    asked,
    reopen,
    clock,
    handle: () => handle,
  };
}

describe('CommandMenu', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('opens as a modal dialog over the veil, focus in the field, the announcer owned', async () => {
    await at('/projects/DSP/board');
    const box = dialog();
    expect([
      box?.getAttribute('aria-modal'),
      box?.getAttribute('aria-label'),
      document.activeElement === field(),
      document.querySelector('.cdk-overlay-backdrop')?.classList.contains('wl-veil'),
      document.querySelector('app-command-menu')?.getAttribute('aria-owns'),
      document.querySelector('.cdk-overlay-pane')?.classList.contains('wl-command-pane'),
    ]).toEqual(['true', 'Search or jump to', true, true, 'wl-announcer', true]);
  });

  it('ends a page’s view transition still running as it opens (openDialog)', async () => {
    const { handle, reopen, settle } = await at('/projects/DSP/board');
    handle().close();
    await handle().closed;
    await settle();
    const transition = runningTransition();
    try {
      await reopen();
      expect(dialog()).not.toBeNull();
      expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    } finally {
      transition.end();
    }
  });

  it('lists the board’s empty list, row 1 selected, the page shown marked Current', async () => {
    await at('/projects/DSP/board');
    expect(options()).toEqual([
      '> Issues',
      'Backlog',
      'Board Current',
      'Releases',
      'Members',
      'Settings',
      'Depot floor DPF',
      'Switch to the dark theme',
      'Connect your assistant',
    ]);
    const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
      label.textContent?.trim(),
    );
    expect(labels).toEqual(['Dispatch', 'Other projects', 'General']);
  });

  it('treats the organisation’s list under its own key as no project’s, as at /ideas (Ideas per project design, "Workspace › Ideas")', async () => {
    const ideas = { key: 'IDEA', onBoard: true, archived: false };
    await at('/projects/IDEA/ideas', {
      me: {
        ...ANNA,
        ideasBoard: ideas,
        ideasBoards: [{ ...ideas, parentKey: null, name: 'Ideas' }],
      },
      projects: [DISPATCH, DEPOT, projectItem({ key: 'IDEA', name: 'Ideas', kind: 'ideas' })],
    });
    expect(field()?.placeholder).toBe('Search or jump to');
    expect(options()).toContain('All ideas Current');
    expect(options()).not.toContain('Board');
  });

  it('cuts a project name over 28 characters in the placeholder with an ellipsis, as the field cannot', async () => {
    const long = 'Northbound regional parcel consolidation and returns processing';
    await at('/projects/DSP/board', { projects: [{ ...DISPATCH, name: long }, DEPOT] });
    expect(field()?.placeholder).toBe('Search Northbound regional parcel…, or jump anywhere');
    expect(placeholderName('x'.repeat(28))).toBe('x'.repeat(28));
  });

  it('puts the project in the placeholder, and not without a project or under 640 px', async () => {
    const { reopen, handle } = await at('/projects/DSP/board');
    expect(field()?.placeholder).toBe('Search Dispatch, or jump anywhere');
    handle().close();
    vi.stubGlobal(
      'matchMedia',
      (query: string) => ({ matches: query === '(width < 640px)' }) as MediaQueryList,
    );
    await reopen();
    expect(field()?.placeholder).toBe('Search or jump to');
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    await at('/people');
    expect([field()?.placeholder, field()?.getAttribute('aria-label')]).toEqual([
      'Search or jump to',
      'Search or jump to',
    ]);
  });

  it('moves with the arrows, wrapping, and says which way Enter and Escape go', async () => {
    const { press, type, searched } = await at('/projects/DSP/board');
    const foot = () =>
      words(document.querySelector('[role="dialog"] .foot'), true).replace(/ Issues in.*$/, '');
    expect(foot()).toBe('↑ ↓ move ↵ open Esc close');
    await press('ArrowUp');
    expect(selected()).toBe('Connect your assistant');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(selected()).toBe('Board Current');
    expect(foot()).toBe('↑ ↓ move ↵ close Esc close');
    await type('dark');
    // A General row waits for the search.
    expect(foot()).toBe('↑ ↓ move Esc clear');
    await searched();
    expect(foot()).toBe('↑ ↓ move ↵ run Esc clear');
  });

  it('clears the text on Escape, then closes and gives focus back to the opener', async () => {
    const { press, type, opener, settle } = await at('/projects/DSP/board');
    await type('bac');
    expect(options()).toEqual(['> Backlog', 'Backlog in Depot floor']);
    // The field is empty at once, before any render: a key typed right after Escape starts new text.
    field()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(field()?.value).toBe('');
    await settle();
    expect([dialog() !== null, field()?.value, selected()]).toEqual([true, '', 'Issues']);
    await press('Escape');
    expect([dialog(), document.activeElement]).toEqual([null, opener]);
  });

  it('closes on Escape from Close too, and on a click on the veil, never on the press alone', async () => {
    const { reopen, opener } = await at('/projects/DSP/board');
    const close = document.querySelector<HTMLButtonElement>('[role="dialog"] button.close');
    close?.focus();
    close?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect([dialog(), document.activeElement]).toEqual([null, opener]);
    await reopen();
    const host = document.querySelector<HTMLElement>('app-command-menu');
    // The rest of the press (mouseup, the click, a touch's compatibility click) must land on the veil, not on the page behind it.
    host?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(dialog()).not.toBeNull();
    host?.click();
    expect([dialog(), document.activeElement]).toEqual([null, opener]);
  });

  it('stays open when a press starts in the card and ends on the veil, as a drag out of the field does', async () => {
    await at('/projects/DSP/board');
    field()?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.querySelector<HTMLElement>('app-command-menu')?.click();
    expect(dialog()).not.toBeNull();
  });

  it('keeps the menu and its text on an Escape that ends a composition', async () => {
    const { press, type } = await at('/projects/DSP/board');
    await type('bac');
    await press('Escape', { isComposing: true });
    expect([dialog() !== null, field()?.value]).toEqual([true, 'bac']);
  });

  it('labels the projects group Projects when it holds the current project’s own row', async () => {
    const { type } = await at('/projects/DSP/board');
    await type('disp');
    const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
      label.textContent?.trim(),
    );
    expect(labels).toEqual(['Projects']);
  });

  // Help (help prototype, recommendation 3): the guide's pages in their own group, last, three at most, then a row that searches the whole guide; nothing from the guide when it has no page for the words.
  it('lists the guide’s pages last, three at most, with the word that matched, then Search help, which a miss keeps', async () => {
    const page = (path: string, title: string, also: string[]) => ({
      path,
      category: path.split('/')[0],
      title,
      summary: 'What it does.',
      for: 'Everyone who signs in to wilco.',
      also,
      headings: [],
    });
    const help = {
      pages: [
        page('plan/plan-and-ship-a-release', 'Plan and ship a release', ['milestone']),
        page('plan/plan-a-sprint', 'Plan a sprint', ['milestone sprint']),
        page('plan/order-the-backlog', 'Order the backlog', ['milestone order']),
        page('views/save-a-view', 'Save a view', ['milestone view']),
      ],
      images: {},
    };
    const { type, router, searched, settle } = await at('/projects/DSP/board', { help });
    await type('milestone');
    await searched();
    const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
      label.textContent?.trim(),
    );
    expect(labels.at(-1)).toBe('Help');
    const rows = [...(document.querySelectorAll('[role="dialog"] [role="group"]') ?? [])]
      .at(-1)
      ?.querySelectorAll('[role="option"]');
    expect([...(rows ?? [])].map((row) => words(row))).toEqual([
      // A tie keeps the guide's category order: Views before Plan; the fourth page is left out.
      'Save a view Views · “milestone view”',
      'Plan and ship a release Plan · “milestone”',
      'Plan a sprint Plan · “milestone sprint”',
      'Search help for “milestone”',
    ]);
    // Words no page answers still get the search, whose page offers the line for an assistant; the menu still says nothing matched.
    await type('zzqx');
    await searched();
    expect(options().map((option) => option.replace(/^> /, ''))).toContain(
      'Search help for “zzqx”',
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Nothing matches');
    await type('milestone');
    await searched();
    [...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="option"]')]
      .find((row) => words(row).includes('Search help for'))
      ?.click();
    await settle();
    expect(router.url).toBe('/help?q=milestone');
  });

  it('answers a question the guide has a page for with that page first, New issue after the Help group', async () => {
    const help = {
      pages: [
        {
          path: 'plan/plan-and-ship-a-release',
          category: 'plan',
          title: 'Plan and ship a release',
          summary: 'Ship it.',
          for: 'Everyone.',
          also: [],
          headings: [],
        },
      ],
      images: {},
    };
    const { type, searched } = await at('/projects/DSP/board', {
      help,
      page: { verbs: [verb('new-issue', 'New issue', { open: vi.fn() })] },
    });
    await type('how do I ship');
    await searched();
    const shown = options();
    expect(selected()).toMatch(/^Plan and ship a release/);
    expect(shown.findIndex((option) => option.includes('New issue'))).toBe(shown.length - 1);
  });

  it('jumps with Enter: closes without giving focus back, then navigates', async () => {
    const { press, type, router, opener } = await at('/projects/DSP/board');
    await type('bac');
    await press('Enter');
    expect([router.url, dialog(), document.activeElement === opener]).toEqual([
      '/projects/DSP/backlog',
      null,
      false,
    ]);
  });

  it('opens another project’s same view by its key', async () => {
    const { press, type, router } = await at('/projects/DSP/board');
    await type('dpf');
    expect(selected()).toBe('Depot floor DPF');
    await press('Enter');
    expect(router.url).toBe('/projects/DPF/board');
  });

  it('does nothing on a held Enter', async () => {
    const { press, type, router } = await at('/projects/DSP/board');
    await type('bac');
    await press('Enter', { repeat: true });
    expect([router.url, dialog() !== null]).toEqual(['/projects/DSP/board', true]);
  });

  it('does nothing on a modified Enter: Mod+Enter is the dialog’s create, never the menu’s', async () => {
    const { press, type, router } = await at('/projects/DSP/board');
    await type('bac');
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }])
      await press('Enter', init);
    expect([router.url, dialog() !== null]).toEqual(['/projects/DSP/board', true]);
  });

  it('only closes on a row marked Current, focus back on the opener, without asking the router', async () => {
    const { press, type, router, opener } = await at('/projects/DSP/board');
    const navigate = vi.spyOn(router, 'navigateByUrl');
    await type('board');
    expect(selected()).toBe('Board Current');
    await press('Enter');
    expect([dialog(), document.activeElement, navigate.mock.calls.length]).toEqual([
      null,
      opener,
      0,
    ]);
  });

  it('gives focus back to the opener when the jump is cancelled', async () => {
    const { press, type, searched, router, opener } = await at('/stay');
    await type('people');
    await searched();
    await press('Enter');
    await new Promise((resolve) => setTimeout(resolve));
    expect([router.url, dialog(), document.activeElement]).toEqual(['/stay', null, opener]);
  });

  it('gives focus to the first opener in the page when the one that opened it is gone', async () => {
    const { press, opener } = await at('/projects/DSP/board');
    opener.remove();
    await press('Escape');
    expect(document.activeElement?.id).toBe('field');
  });

  it('closes on a navigation from elsewhere, without giving focus back', async () => {
    const { router, opener, settle } = await at('/projects/DSP/board');
    await router.navigateByUrl('/people');
    await settle();
    expect([dialog(), document.activeElement === opener]).toEqual([null, false]);
  });

  it('runs a row on a click, and a press in the card keeps focus in the field', async () => {
    const { router, settle } = await at('/projects/DSP/board');
    const row = [...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="option"]')].find(
      (option) => option.textContent?.includes('Members'),
    );
    const press = new Event('pointerdown', { bubbles: true, cancelable: true });
    row?.dispatchEvent(press);
    expect([press.defaultPrevented, dialog() !== null]).toEqual([true, true]);
    row?.click();
    await settle();
    expect(router.url).toBe('/projects/DSP/members');
  });

  it('switches the theme from its row, after closing', async () => {
    const { press, type, searched, opener } = await at('/projects/DSP/board');
    TestBed.inject(ThemeService).set('light');
    await type('dark');
    await searched();
    await press('Enter');
    expect([dialog(), document.activeElement, TestBed.inject(ThemeService).resolved()]).toEqual([
      null,
      opener,
      'dark',
    ]);
  });

  it('offers New project and Custom fields only by their rules', async () => {
    const { type, searched } = await at('/projects/DSP/board');
    await type('new pro');
    await searched();
    expect(options()).toEqual(['> New project']);
    await type('custom');
    expect(options()).toEqual([]);
    TestBed.resetTestingModule();
    const again = await at('/projects/DSP/board', { me: FIELDS });
    await again.type('custom');
    await again.searched();
    expect(options()).toEqual(['> Custom fields']);
  });

  it('draws the page’s verbs in the fixed order whatever order they come in', async () => {
    await at('/issues/DSP-14', {
      page: {
        subject: { key: 'DSP-14', title: 'Arrival window shows in the wrong time zone' },
        verbs: [
          verb('plan-sprint', 'Plan a sprint'),
          verb('move', 'Move DSP-14 to…', {
            step: () => ({
              crumb: '',
              placeholder: '',
              scope: '',
              groups: [],
              preselect: null,
              nothingSelected: '',
            }),
          }),
          verb('new-issue', 'New issue', { keys: 'C' }),
        ],
      },
    });
    expect(options().slice(0, 4)).toEqual([
      '> Move DSP-14 to…',
      'New issue (C on this page)',
      'Plan a sprint',
      'Issues',
    ]);
  });

  it('closes, then opens a verb’s dialog with the opener to give focus back to', async () => {
    const opened = vi.fn();
    const { press, opener } = await at('/projects/DSP/board', {
      page: { verbs: [verb('new-issue', 'New issue', { open: opened })] },
    });
    await press('Enter');
    await new Promise((resolve) => setTimeout(resolve));
    expect(dialog()).toBeNull();
    expect(opened.mock.calls).toEqual([[{ title: null, returnTo: opener }]]);
    expect(document.activeElement === opener).toBe(false);
  });

  it('offers its own New issue as row 1 on Members, which asks the Issues page for the dialog and goes there without giving focus back', async () => {
    const { press, router, opener } = await at('/projects/DSP/members');
    expect(options().slice(0, 2)).toEqual(['> New issue', 'Issues']);
    await press('Enter');
    expect([
      router.url,
      dialog(),
      document.activeElement === opener,
      TestBed.inject(CommandRegistry).newIssueRequest(),
    ]).toEqual(['/projects/DSP/issues', null, false, { projectKey: 'DSP', title: null }]);
  });

  it('offers no New issue of its own to a Viewer, nor while the project list could not be read', async () => {
    const viewer = await at('/issues/DSP-14', { projects: [{ ...DISPATCH, role: 'Viewer' }] });
    expect(selected()).toBe('Issues');
    expect(options()).not.toContain('New issue');
    viewer.handle().close();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const failed = fakeServer({ 'GET /projects': { status: 500, body: {} } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(failed.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    await TestBed.inject(Router).navigateByUrl('/projects/DSP/settings');
    open(TestBed.inject(Injector), null);
    await vi.waitFor(() => expect(selected()).toBe('Issues'));
    expect(options()).not.toContain('New issue');
  });

  it('keeps the selection on its row when the page’s commands change, and follows the rule when it goes', async () => {
    const { page, press, settle } = await at('/projects/DSP/backlog', {
      page: { verbs: [verb('new-issue', 'New issue')] },
    });
    await press('ArrowDown');
    expect(selected()).toBe('Issues');
    page.set({ verbs: [verb('new-issue', 'New issue'), verb('plan-sprint', 'Plan a sprint')] });
    await settle();
    expect(selected()).toBe('Issues');
    // The highlight was moved: a selected row that goes selects nothing.
    page.set({ verbs: [verb('plan-sprint', 'Plan a sprint')] });
    await settle();
    await press('ArrowDown');
    expect(selected()).toBe('Backlog Current');
    page.set({ verbs: [] });
    await settle();
    expect(selected()).toBe('Backlog Current');
  });

  it('selects row 1 again when the selected row goes and the highlight was not moved', async () => {
    const { page, settle } = await at('/projects/DSP/backlog', {
      page: { verbs: [verb('new-issue', 'New issue')] },
    });
    expect(selected()).toBe('New issue');
    page.set({ verbs: [] });
    await settle();
    expect(selected()).toBe('Issues');
  });

  it('selects nothing when the moved highlight’s row goes', async () => {
    const { page, press, settle } = await at('/projects/DSP/backlog', {
      page: { verbs: [verb('new-issue', 'New issue'), verb('plan-sprint', 'Plan a sprint')] },
    });
    await press('ArrowDown');
    expect(selected()).toBe('Plan a sprint');
    page.set({ verbs: [verb('new-issue', 'New issue')] });
    await settle();
    expect(selected()).toBeNull();
  });

  it('counts the results for the live region, and says the count once the list has settled', async () => {
    const { type, searched } = await at('/projects/DSP/board');
    const count = () => document.querySelector('app-command-menu > [hidden]')?.textContent?.trim();
    expect(count()).toBe('9 results');
    await type('conn');
    expect(count()).toBe('1 result');
    await searched();
    await vi.waitFor(() =>
      expect(document.getElementById('wl-announcer')?.textContent).toBe('1 result'),
    );
    // A miss says its sentence in place of the count, once the search answered.
    await type('zzqx');
    expect(count()).toBe('No results');
    await searched();
    await vi.waitFor(() =>
      expect(document.getElementById('wl-announcer')?.textContent).toBe('Nothing matches zzqx.'),
    );
    // A missing key says its whole sentence.
    await type('dpf-99');
    await searched();
    await vi.waitFor(() =>
      expect(document.getElementById('wl-announcer')?.textContent).toBe(
        'No DPF-99. It does not exist, or you cannot see it.',
      ),
    );
  });

  it('says that nothing matches a query with no row, and nothing while rows match', async () => {
    const { type, searched } = await at('/projects/DSP/board');
    const message = () => words(document.querySelector('[role="dialog"] .message')) || '';
    expect(message()).toBe('');
    await type('  zzqx ');
    // Not before the search answered, which might find a title: the wait is said instead, fading in after --delay-busy.
    expect(message()).toBe('Searching every project…');
    expect(document.querySelector('[role="dialog"] .message')?.classList).toContain('later');
    await searched();
    expect(message()).toBe(
      'Nothing matches “zzqx” Issue titles and keys are searched in every project you can see.',
    );
    await type('bac');
    expect(message()).toBe('');
    // One character cannot be searched: the miss shows at once, and says what would search.
    await type('q');
    expect(message()).toBe(
      'Nothing matches “q” Type 2 or more characters to search issue titles and keys.',
    );
  });

  describe('issues', () => {
    /** A reply the spec lets through when it chooses. */
    function held() {
      let release: (reply: Reply) => void = () => undefined;
      const reply = new Promise<Reply>((resolve) => (release = resolve));
      return { reply, release };
    }
    const DOCK = 'Dock doors stay locked after the night shift';
    /** Types without waiting for requests a spec holds. */
    const typeNow = async (text: string) => {
      const input = field();
      if (!input) throw new Error('the menu is not open');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await new Promise((resolve) => setTimeout(resolve, 20));
    };

    it('sends one lookup and one search after the last keystroke of a key typed fast, upper-cased, across every project', async () => {
      const { type, searched, asked } = await at('/projects/DSP/board');
      for (const typed of ['d', 'dp', 'dpf', 'dpf-', 'dpf-1', 'dpf-11']) await type(typed);
      expect(asked).toEqual([]);
      await searched();
      expect([...asked].sort()).toEqual(['/issues/DPF-11', '/issues?text=dpf-11&limit=20']);
    });

    it('opens a whole key on a fast Enter, before any answer', async () => {
      const { press, type, router, asked } = await at('/projects/DSP/board');
      await type('dpf-11');
      expect(selected()).toBe('DPF-11 Looking up this key…');
      await press('Enter');
      expect([router.url, dialog(), asked]).toEqual(['/issues/DPF-11', null, []]);
    });

    it('turns the lookup row into the issue’s row in place, keeping it selected, with its project at the end', async () => {
      const lookup = held();
      const issue = fleetIssue({ key: 'DPF-11', projectKey: 'DPF', title: DOCK });
      const { type, searched } = await at('/projects/DSP/board', {
        issues: (path) =>
          path === '/issues/DPF-11' ? lookup.reply : found(hit('DPF-110', 'Dock ramp lights')),
      });
      await type('dpf-11');
      await vi.waitFor(() =>
        expect(options()).toEqual([
          '> DPF-11 Looking up this key…',
          'DPF-110 Dock ramp lights Depot floor',
        ]),
      );
      lookup.release({ status: 200, body: issue });
      await searched();
      expect(options()).toEqual([
        `> DPF-11 ${DOCK} Depot floor`,
        'DPF-110 Dock ramp lights Depot floor',
      ]);
      const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
        label.textContent?.trim(),
      );
      expect(labels).toEqual(['Issues']);
    });

    it('says a missing key, with nothing selected and Enter doing nothing, and offers no New issue for it', async () => {
      const { type, searched, press, router } = await at('/projects/DSP/board', {
        page: { verbs: [verb('new-issue', 'New issue', { open: vi.fn() })] },
      });
      await type('dpf-99');
      await searched();
      expect(words(document.querySelector('[role="dialog"] .message'))).toBe(
        'No DPF-99 It does not exist, or you cannot see it.',
      );
      expect(document.querySelector('[role="dialog"] .message-text')?.textContent).toBe(
        'No DPF-99',
      );
      expect(options()).toEqual([]);
      await press('Enter');
      expect([router.url, dialog() !== null]).toEqual(['/projects/DSP/board', true]);
    });

    it('keeps the row of a key whose lookup failed on the network, to open it', async () => {
      const { type, searched } = await at('/projects/DSP/board', {
        issues: (path) => (path.startsWith('/issues?') ? found() : 'offline'),
      });
      await type('dpf-11');
      await searched();
      expect(options()).toEqual(['> Open DPF-11']);
    });

    it('keeps the rows shown and the selection in place when late rows land, and selects nothing away from the project meanwhile', async () => {
      rememberIssue(ANNA.user.id, {
        key: 'DPF-7',
        title: DOCK,
        status: { name: 'To do', color: 'st-todo', category: 'todo' },
      });
      const search = held();
      const { type, searched, press } = await at('/projects/DSP/board', {
        issues: () => search.reply,
      });
      await type('dock');
      // The recent issue is a row at once, and may be selected while the search runs.
      expect(options()).toEqual([`> DPF-7 ${DOCK} Depot floor`]);
      search.release(found(hit('DSP-31', 'Dock schedule for the early shift'), hit('DPF-7', DOCK)));
      await searched();
      expect(options()).toEqual([
        `> DPF-7 ${DOCK} Depot floor`,
        'DSP-31 Dock schedule for the early shift',
      ]);
      // Typing on: "dep" matches only another project while its search runs.
      await type('dep');
      expect(selected()).toBeNull();
      await press('Enter');
      expect(dialog()).not.toBeNull();
    });

    it('says “Still searching” on an Enter with nothing selected while the search runs', async () => {
      const search = held();
      await at('/projects/DSP/board', { issues: () => search.reply });
      await typeNow('dark');
      field()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() =>
        expect([dialog() !== null, document.getElementById('wl-announcer')?.textContent]).toEqual([
          true,
          'Still searching',
        ]),
      );
    });

    it('keeps the list at its height while the search runs, and lets it take its own once the answer lands', async () => {
      const search = held();
      const { type, searched } = await at('/projects/DSP/board', { issues: () => search.reply });
      const list = () => document.querySelector<HTMLElement>('[role="dialog"] [role="listbox"]');
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(280);
      await type('zzqx');
      expect([list()?.style.getPropertyValue('--list-min'), list()?.hidden]).toEqual([
        '280px',
        false,
      ]);
      expect(list()?.getAttribute('aria-busy')).toBe('true');
      search.release(found());
      await searched();
      expect([list()?.style.getPropertyValue('--list-min'), list()?.hidden]).toEqual(['0px', true]);
    });

    it('keeps the message of a miss in that height too, so the card does not shrink while the next search runs', async () => {
      const search = held();
      const { type, searched } = await at('/projects/DSP/board', {
        issues: (path) => (path.includes('text=zzqx&') ? found() : search.reply),
      });
      const list = () => document.querySelector<HTMLElement>('[role="dialog"] [role="listbox"]');
      await type('zzqx');
      await searched();
      expect(words(document.querySelector('[role="dialog"] .message'))).toMatch(/^Nothing matches/);
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
      await type('zzqxa');
      expect(list()?.style.getPropertyValue('--list-min')).toBe('200px');
      search.release(found());
      await searched();
    });

    it('drops an answer for an older query', async () => {
      const first = held();
      const { searched, asked } = await at('/projects/DSP/board', {
        issues: (path) => (path.includes('text=do&') ? first.reply : found()),
      });
      // Past the debounce without waiting for the request the spec holds (`whenStable` would).
      const sent = (text: string) =>
        vi.waitFor(() => expect(asked).toContain(`/issues?text=${text}&limit=20`));
      await typeNow('do');
      await sent('do');
      // "dock" answers with nothing, then the late answer for "do" lands with a row that would match "dock".
      await typeNow('dock');
      await sent('dock');
      first.release(found(hit('DSP-31', 'Dock schedule for the early shift')));
      await searched();
      expect(options()).toEqual([]);
    });

    it('says a failed search when nothing is shown, and offers nothing to create', async () => {
      const { type, searched } = await at('/projects/DSP/board', {
        page: { verbs: [verb('new-issue', 'New issue', { open: vi.fn() })] },
        issues: () => ({ status: 500, body: {} }),
      });
      await type('zzqx');
      await searched();
      expect([words(document.querySelector('[role="dialog"] .message')), options()]).toEqual([
        'Titles could not be searched. Keys still open issues.',
        [],
      ]);
    });

    it('names the group after the current project while all its issues are the project’s, and ends it with All matches when the answer is full', async () => {
      const many = Array.from({ length: 20 }, (_, n) => hit(`DSP-${n + 1}`, `Dock ${n + 1}`));
      const { type, searched, settle, press, router, opener } = await at('/projects/DSP/issues', {
        issues: () => found(...many),
      });
      await type('dock');
      await searched();
      const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
        label.textContent?.trim(),
      );
      expect(labels[0]).toBe('Issues in Dispatch');
      expect(options().filter((option) => /^(> )?DSP-/.test(option)).length).toBe(7);
      expect(options().at(-1)).toBe('All matches in Dispatch');
      await press('ArrowUp');
      await press('Enter');
      // From Issues of the same project only the query changes: a plain close.
      await settle();
      expect([router.url, dialog(), document.activeElement]).toEqual([
        '/projects/DSP/issues?text=dock',
        null,
        opener,
      ]);
    });

    it('offers All matches when a match of the current project is left out of the 7, the answer not full', async () => {
      for (const n of [1, 2, 3])
        rememberIssue(ANNA.user.id, {
          key: `DPF-${n}`,
          title: `Dock ${n}`,
          status: { name: 'To do', color: 'st-todo', category: 'todo' },
        });
      const dsp = Array.from({ length: 5 }, (_, n) => hit(`DSP-${n + 1}`, `Dock ${n + 10}`));
      const { type, searched } = await at('/projects/DSP/board', { issues: () => found(...dsp) });
      await type('dock');
      await searched();
      // The three recent issues were shown first and keep their places: four of Dispatch's five fit.
      expect(options().filter((option) => /^(> )?DSP-/.test(option))).toHaveLength(4);
      expect(options().at(-1)).toBe('All matches in Dispatch');
    });

    it('offers New issue “…” on a miss, selected where the page opens its dialog in place, with the words as typed', async () => {
      const opened = vi.fn();
      const { type, searched, press, opener } = await at('/projects/DSP/board', {
        page: { verbs: [verb('new-issue', 'New issue', { open: opened })] },
      });
      await type('Zzqx  the depot');
      expect(options()).toEqual([]);
      await searched();
      expect(options()).toEqual(['> New issue “Zzqx the depot”']);
      expect(words(document.querySelector('[role="dialog"] .message'))).toMatch(
        /^Nothing matches “Zzqx the depot”/,
      );
      await press('Enter');
      await new Promise((resolve) => setTimeout(resolve));
      expect(opened.mock.calls).toEqual([[{ title: 'Zzqx the depot', returnTo: opener }]]);
    });

    it('shows at most 40 of the words and sends up to 100', async () => {
      const opened = vi.fn();
      const { type, searched, press } = await at('/projects/DSP/board', {
        page: { verbs: [verb('new-issue', 'New issue', { open: opened })] },
      });
      const long = `Zzqx ${'dock '.repeat(30)}`.trim();
      await type(long);
      await searched();
      expect(options()).toEqual([`> New issue “${long.slice(0, 40).trimEnd()}…”`]);
      await press('Enter');
      await new Promise((resolve) => setTimeout(resolve));
      expect(opened.mock.calls[0]?.[0].title).toBe(long.slice(0, 100));
    });

    it('offers it unselected on Members, opening Issues with the title, and never to a Viewer or without a project', async () => {
      const { type, searched, press, router } = await at('/projects/DSP/members');
      await type('zzqx');
      await searched();
      expect(options()).toEqual(['New issue “zzqx” Opens Issues in Dispatch']);
      expect(words(document.querySelector('[role="dialog"] .message'))).toMatch(
        /^Nothing matches “zzqx”/,
      );
      await press('Enter');
      expect(dialog()).not.toBeNull();
      await press('ArrowDown');
      await press('Enter');
      expect([router.url, TestBed.inject(CommandRegistry).newIssueRequest()]).toEqual([
        '/projects/DSP/issues',
        { projectKey: 'DSP', title: 'zzqx' },
      ]);
      for (const where of [
        { url: '/projects/DSP/members', projects: [{ ...DISPATCH, role: 'Viewer' }, DEPOT] },
        {
          url: '/projects/DSP/members',
          projects: [{ ...DISPATCH, archivedAt: '2026-11-01T00:00:00.000Z' }, DEPOT],
        },
        { url: '/people', projects: [DISPATCH, DEPOT] },
      ]) {
        vi.restoreAllMocks();
        TestBed.resetTestingModule();
        const again = await at(where.url, { projects: where.projects });
        await again.type('zzqx');
        await again.searched();
        expect(options()).toEqual([]);
      }
    });

    it('lists recent issues in the empty list, without the issue on screen', async () => {
      for (const [key, title] of [
        ['DSP-14', 'Arrival window shows in the wrong time zone'],
        ['DPF-7', DOCK],
      ] as const)
        rememberIssue(ANNA.user.id, {
          key,
          title,
          status: { name: 'To do', color: 'st-todo', category: 'todo' },
        });
      await at('/issues/DSP-7');
      const labels = [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
        label.textContent?.trim(),
      );
      expect(labels).toContain('Recent');
      expect(options()).toContain(`DPF-7 ${DOCK} Depot floor`);
      expect(options()).toContain('DSP-14 Arrival window shows in the wrong time zone');
    });
  });

  describe('steps', () => {
    const ISSUE = { key: 'DSP-14', title: 'Arrival window shows in the wrong time zone' };
    const crumbs = () =>
      [...document.querySelectorAll('[role="dialog"] .crumbs > span')].map((crumb) =>
        crumb.textContent?.trim(),
      );
    const message = () => words(document.querySelector('[role="dialog"] .message'));
    const scope = () => document.querySelector('[role="dialog"] .scope')?.textContent?.trim();
    const said = () => document.getElementById('wl-announcer')?.textContent ?? '';
    const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const saved = () => vi.fn(() => Promise.resolve(true));

    /** The issue page's Move: Ready for QA forward (preselected), Done asking for a resolution, the rest locked. */
    function move(commit = saved(), locked = ['To do']) {
      return verb('move', 'Move DSP-14 to…', {
        value: { kind: 'status', name: 'Code review', color: 'st-review' },
        step: () => ({
          crumb: 'Move DSP-14 to',
          placeholder: 'Pick a status',
          scope: 'Now Code review',
          groups: [
            {
              label: 'From Code review, the workflow allows',
              options: [
                {
                  id: 'ready',
                  label: 'Ready for QA',
                  sub: 'Send to QA',
                  glyph: { kind: 'status', name: 'Ready for QA', color: 'st-readyqa' },
                  commit,
                  said: 'Moved DSP-14 to Ready for QA.',
                },
                {
                  id: 'done',
                  label: 'Done',
                  meta: 'Asks for a resolution',
                  glyph: { kind: 'status', name: 'Done', color: 'st-done' },
                  next: () => ({
                    crumb: 'Done',
                    placeholder: 'Pick a resolution',
                    scope: 'Done asks how it ended',
                    groups: [
                      {
                        label: 'Resolutions of Done',
                        options: [
                          { id: 'fixed', label: 'Fixed', commit },
                          { id: 'wontfix', label: 'Won’t fix', commit },
                        ],
                      },
                    ],
                    preselect: null,
                    nothingSelected: 'Choose a resolution.',
                  }),
                },
              ],
            },
            {
              label: 'Not from Code review',
              options: locked.map((label) => ({
                id: label.toLowerCase().replace(/\W+/g, '-'),
                label,
                locked: 'not allowed from Code review',
              })),
            },
          ],
          preselect: 'ready',
          nothingSelected: 'Pick a status.',
        }),
      });
    }
    /** The issue page's Assign: you preselected. */
    function assign(commit = saved()) {
      return verb('assign', 'Assign DSP-14 to…', {
        step: () => ({
          crumb: 'Assign DSP-14 to',
          placeholder: 'Find a person',
          scope: 'Now Piotr',
          groups: [
            {
              label: 'People who can read Dispatch',
              options: [
                {
                  id: 'nobody',
                  label: 'Unassigned',
                  glyph: { kind: 'person', person: null },
                  commit,
                },
                { id: 'anna', label: 'Anna K.', sub: '(you)', commit, said: 'Assigned to you.' },
                { id: 'jan', label: 'Jan S.', commit },
              ],
            },
          ],
          preselect: 'anna',
          nothingSelected: 'Pick a person.',
        }),
      });
    }
    /** The backlog's End the sprint, a confirm; `preselect` is what the page asks for, which the menu overrules for the way back. */
    function endSprint(
      commit: () => Promise<boolean>,
      preselect: string | null = 'keep',
      more: Partial<CommandVerb> = {},
    ) {
      return verb('end-sprint', 'End Route stability now…', {
        ...more,
        typedOnly: { phrases: ['End Route stability now', 'end sprint'] },
        step: () => ({
          crumb: 'End Route stability now?',
          placeholder: 'Confirm',
          scope: 'Route stability ends on Fri 27 Nov',
          note: 'Unfinished issues go back to the backlog.',
          groups: [
            {
              label: '',
              options: [
                { id: 'keep', label: 'Keep it running', back: true },
                {
                  id: 'end',
                  label: 'End Route stability now',
                  commit,
                  waits: true,
                  busy: 'Ending the sprint…',
                },
              ],
            },
          ],
          preselect,
          nothingSelected: 'Pick one.',
        }),
      });
    }

    it('opens a step from its row: the breadcrumb and Back, the step’s label, placeholder, scope and options, the forward status selected', async () => {
      const { press } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(), assign()] },
      });
      expect(selected()).toBe('Move DSP-14 to… Code review');
      await press('Enter');
      const back = document.querySelector('[role="dialog"] button.back');
      expect([
        crumbs(),
        back?.getAttribute('aria-label'),
        back?.getAttribute('aria-keyshortcuts'),
        field()?.getAttribute('aria-label'),
        field()?.placeholder,
        field()?.value,
        scope(),
      ]).toEqual([
        ['Move DSP-14 to'],
        'Back',
        'Escape',
        'Move DSP-14 to: Pick a status',
        'Pick a status',
        '',
        'Now Code review',
      ]);
      expect(options()).toEqual([
        '> Ready for QA Send to QA',
        'Done Asks for a resolution',
        'To do not allowed from Code review',
      ]);
      expect(
        document.querySelector('[role="dialog"] [role="option"][aria-disabled="true"]')
          ?.textContent,
      ).toContain('To do');
      expect(
        words(document.querySelector('[role="dialog"] .foot'), true).replace(/ Now.*$/, ''),
      ).toBe('↑ ↓ move ↵ choose Esc back');
    });

    it('goes a step deeper for an option with a next step, and back to it with its highlight', async () => {
      const { press } = await at('/issues/DSP-14', { page: { subject: ISSUE, verbs: [move()] } });
      await press('Enter');
      await press('ArrowDown');
      // The arrows skip a locked option, and wrap.
      await press('ArrowDown');
      expect(selected()).toBe('Ready for QA Send to QA');
      await press('ArrowDown');
      await press('Enter');
      expect([crumbs(), field()?.getAttribute('aria-label'), selected()]).toEqual([
        ['Move DSP-14 to', 'Done'],
        'Move DSP-14 to › Done: Pick a resolution',
        null,
      ]);
      await press('Escape');
      expect([crumbs(), selected()]).toEqual([['Move DSP-14 to'], 'Done Asks for a resolution']);
    });

    it('goes back one step on Escape, Back and Backspace in an empty field, with the earlier text and highlight; Backspace does nothing at the root', async () => {
      const { press, type, searched, settle } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(), assign()] },
      });
      await type('assign');
      await searched();
      expect(selected()).toBe('Assign DSP-14 to…');
      await press('Enter');
      await type('ja');
      expect(options()).toEqual(['> Jan S.']);
      // With text, Backspace is the field's own.
      await press('Backspace');
      expect(crumbs()).toEqual(['Assign DSP-14 to']);
      await press('Escape');
      expect([crumbs(), field()?.value, selected()]).toEqual([[], 'assign', 'Assign DSP-14 to…']);
      await press('Enter');
      expect(field()?.value).toBe('');
      await press('Backspace', { repeat: true });
      expect(crumbs()).toEqual(['Assign DSP-14 to']);
      await press('Backspace');
      expect([crumbs(), field()?.value, selected()]).toEqual([[], 'assign', 'Assign DSP-14 to…']);
      await press('Enter');
      const back = document.querySelector<HTMLButtonElement>('[role="dialog"] button.back');
      back?.focus();
      back?.click();
      await settle();
      expect([crumbs(), document.activeElement === field()]).toEqual([[], true]);
      await press('Enter');
      // Escape with focus off the field (on Back) goes back too, and focus returns to the field.
      document.querySelector<HTMLButtonElement>('[role="dialog"] button.back')?.focus();
      document
        .querySelector('[role="dialog"] button.back')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
      await settle();
      expect([crumbs(), dialog() !== null, document.activeElement === field()]).toEqual([
        [],
        true,
        true,
      ]);
      await type('');
      await press('Backspace');
      expect([dialog() !== null, crumbs()]).toEqual([true, []]);
    });

    it('gives the field the new level’s text at once, before any render, so a key typed right after Enter or Escape never joins the old text', async () => {
      const { type, searched } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(), assign()] },
      });
      await type('assign');
      await searched();
      const key = (name: string) =>
        field()?.dispatchEvent(
          new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
        );
      key('Enter');
      expect(field()?.value).toBe('');
      key('Escape');
      expect(field()?.value).toBe('assign');
    });

    it('commits nothing on a held Enter after the one that opened the step; a second press moves, closes with focus on the opener, and says so', async () => {
      const commit = saved();
      const { press, opener } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(commit)] },
      });
      await press('Enter');
      await press('Enter', { repeat: true });
      expect([commit.mock.calls.length, crumbs()]).toEqual([0, ['Move DSP-14 to']]);
      await press('Enter');
      expect([commit.mock.calls.length, dialog(), document.activeElement]).toEqual([
        1,
        null,
        opener,
      ]);
      await vi.waitFor(() => expect(said()).toBe('Moved DSP-14 to Ready for QA.'));
    });

    it('says no success sentence when the commit answers false', async () => {
      const commit = vi.fn(() => Promise.resolve(false));
      const { press, clock } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(commit)] },
      });
      const elapse = clock();
      await press('Enter');
      await press('Enter');
      // When a success sentence would be due.
      await elapse(ANNOUNCE_DELAY_MS);
      expect([commit.mock.calls.length, dialog(), said()]).toEqual([1, null, '']);
    });

    it('opens Assign with nothing selected when it is row 1 of an empty query, and Enter says so; reached by the arrows or by typing, it keeps you selected', async () => {
      const commit = saved();
      const first = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [assign(commit)] },
      });
      expect(selected()).toBe('Assign DSP-14 to…');
      await first.press('Enter');
      expect([crumbs(), selected()]).toEqual([['Assign DSP-14 to'], null]);
      await first.press('Enter');
      await vi.waitFor(() =>
        expect([commit.mock.calls.length, said(), dialog() !== null]).toEqual([
          0,
          'Assign DSP-14 to: Find a person. 3 results. Pick a person.',
          true,
        ]),
      );
      first.handle().close();
      await first.reopen();
      await first.type('assign');
      await first.searched();
      await first.press('Enter');
      expect(selected()).toBe('Anna K. (you)');
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      // Row 2 under Move: ⌘K ↓ ↵ ↵ assigns you.
      const second = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(), assign(commit)] },
      });
      await second.press('ArrowDown');
      await second.press('Enter');
      expect(selected()).toBe('Anna K. (you)');
      await second.press('Enter');
      expect(commit.mock.calls.length).toBe(1);
    });

    it('always preselects a confirm’s way back, whatever the step asks, and Enter on it goes back one step', async () => {
      const commit = saved();
      const { press, type, searched } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(commit, 'end')] },
      });
      await type('end sprint');
      await searched();
      expect(selected()).toBe('End Route stability now…');
      await press('Enter');
      expect([crumbs(), selected(), message()]).toEqual([
        ['End Route stability now?'],
        'Keep it running',
        'Unfinished issues go back to the backlog.',
      ]);
      // Typing keeps the way back selected while it still matches.
      await type('n');
      expect(selected()).toBe('Keep it running');
      await type('');
      await press('Enter');
      expect([crumbs(), field()?.value, commit.mock.calls.length, dialog() !== null]).toEqual([
        [],
        'end sprint',
        0,
        true,
      ]);
    });

    it('never selects a confirm’s committing option from the text: Enter then says to pick one and commits nothing', async () => {
      const commit = saved();
      const { press, type, searched } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(commit)] },
      });
      await type('end sprint');
      await searched();
      await press('Enter');
      await type('end');
      expect(options()).toEqual(['End Route stability now']);
      await press('Enter');
      await vi.waitFor(() =>
        expect([commit.mock.calls.length, said(), dialog() !== null]).toEqual([
          0,
          'Pick one.',
          true,
        ]),
      );
    });

    it('says why a fast Enter did nothing after the step’s own sentence, not under it', async () => {
      const { press, clock } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [assign()] },
      });
      const elapse = clock();
      await press('Enter');
      // The second Enter comes while the step's own sentence is still due.
      await elapse(50);
      await press('Enter');
      await elapse(SAY_OPENED_MS + ANNOUNCE_DELAY_MS);
      expect(said()).toBe('Assign DSP-14 to: Find a person. 3 results. Pick a person.');
    });

    it('says the busy words of an option that waits once the wait has lasted', async () => {
      const commit = vi.fn(() => new Promise<boolean>(() => undefined));
      const { press, type, searched } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(commit)] },
      });
      await type('end sprint');
      await searched();
      await press('Enter');
      await press('ArrowDown');
      await press('Enter');
      await vi.waitFor(() => expect(said()).toBe('Ending the sprint…'));
    });

    it('waits on an option that waits, busy, ignoring Escape, the arrows, Enter, Back, Close, the veil and a close from Mod+K until the answer, then closes without giving focus back', async () => {
      let answer: (ok: boolean) => void = () => undefined;
      const commit = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
      const { press, type, searched, handle, opener, settle } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(commit)] },
      });
      await type('end sprint');
      await searched();
      await press('Enter');
      await press('ArrowDown');
      expect(selected()).toBe('End Route stability now');
      await press('Enter');
      expect([commit.mock.calls.length, handle().waiting()]).toEqual([1, true]);
      const row = document.querySelector('[role="dialog"] [role="option"][aria-selected="true"]');
      expect([row?.getAttribute('aria-busy'), words(row)]).toEqual([
        'true',
        'End Route stability now Ending the sprint…',
      ]);
      for (const key of ['Escape', 'ArrowUp', 'Enter', 'Backspace']) await press(key);
      document.querySelector<HTMLButtonElement>('[role="dialog"] button.back')?.click();
      document.querySelector<HTMLButtonElement>('[role="dialog"] button.close')?.click();
      document.querySelector<HTMLElement>('[role="dialog"] [role="option"]')?.click();
      const host = document.querySelector<HTMLElement>('app-command-menu');
      host?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      host?.click();
      handle().close();
      await settle();
      expect([dialog() !== null, crumbs(), selected(), commit.mock.calls.length]).toEqual([
        true,
        ['End Route stability now?'],
        'End Route stability now Ending the sprint…',
        1,
      ]);
      answer(false);
      await later(0);
      await settle();
      expect([dialog(), document.activeElement === opener, handle().waiting()]).toEqual([
        null,
        false,
        false,
      ]);
    });

    it('closes the waiting menu as soon as the end answers, before the render in which the page puts focus on its heading', async () => {
      const heading = document.body.appendChild(document.createElement('h2'));
      heading.tabIndex = -1;
      // The backlog's endNow: the page asks for focus on its heading after the next render, then answers.
      const commit = vi.fn(async () => {
        refocusAfterRender(TestBed.inject(Injector), document.body, () => heading);
        return true;
      });
      const { press, type, searched, settle } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(commit)] },
      });
      await type('end sprint');
      await searched();
      await press('Enter');
      await press('ArrowDown');
      await press('Enter');
      await later(0);
      await settle();
      expect([dialog(), commit.mock.calls.length, document.activeElement === heading]).toEqual([
        null,
        1,
        true,
      ]);
      heading.remove();
    });

    it('never shows End the sprint in the empty list, nor for the sprint’s name or the word sprint alone', async () => {
      const { type, searched } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(saved())] },
      });
      const offered = () => options().some((words) => words.includes('End Route stability'));
      expect(offered()).toBe(false);
      for (const query of ['route', 'sprint']) {
        await type(query);
        await searched();
        expect(offered()).toBe(false);
      }
      await type('end');
      await searched();
      expect(selected()).toBe('End Route stability now…');
    });

    it('draws a verb’s days at its row’s end: the working days left, or Last day', async () => {
      const { type, searched, page } = await at('/projects/DSP/backlog', {
        page: { verbs: [endSprint(saved(), 'keep', { daysLeft: 4 })] },
      });
      await type('end sprint');
      await searched();
      expect(selected()).toBe('End Route stability now… 4 working days left');
      page.set({ verbs: [endSprint(saved(), 'keep', { meta: 'Last day' })] });
      await searched();
      expect(selected()).toBe('End Route stability now… Last day');
    });

    it('keeps a step as it opened when a late search answer lands, and Back shows the root without it', async () => {
      let release: (reply: Reply) => void = () => undefined;
      const reply = new Promise<Reply>((resolve) => (release = resolve));
      const { searched, asked } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [assign()] },
        issues: () => reply,
      });
      const input = field();
      if (!input) throw new Error('the menu is not open');
      input.value = 'as';
      input.dispatchEvent(new Event('input'));
      // The search is on its way; Assign, a verb of the issue on screen, may be selected meanwhile.
      await vi.waitFor(() => expect([asked.length, selected()]).toEqual([1, 'Assign DSP-14 to…']));
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() =>
        expect([crumbs(), options()]).toEqual([
          ['Assign DSP-14 to'],
          ['Unassigned', '> Anna K. (you)', 'Jan S.'],
        ]),
      );
      const step = options();
      release(found(hit('DSP-31', 'Assign the dock doors to the night shift')));
      await searched();
      expect(options()).toEqual(step);
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await searched();
      expect([crumbs(), field()?.value, selected()]).toEqual([[], 'as', 'Assign DSP-14 to…']);
      expect(options().some((option) => option.includes('DSP-31'))).toBe(false);
    });

    it('filters a step’s options by label and sub, and says when none matches', async () => {
      const { press, type } = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move()] },
      });
      await press('Enter');
      await type('send');
      expect(options()).toEqual(['> Ready for QA Send to QA']);
      await type('zz');
      expect([options(), message()]).toEqual([
        [],
        'No option matches “zz”. Clear the text to see every choice.',
      ]);
      await press('Enter');
      await vi.waitFor(() =>
        expect([said(), crumbs()]).toEqual(['Pick a status.', ['Move DSP-14 to']]),
      );
    });

    it('says the step’s label, note and counts on entering, with the locked options counted apart, and the root’s on leaving', async () => {
      const one = await at('/issues/DSP-14', { page: { subject: ISSUE, verbs: [move()] } });
      await one.press('Enter');
      await vi.waitFor(() =>
        expect(said()).toBe(
          'Move DSP-14 to: Pick a status. 2 results, 1 not allowed from Code review.',
        ),
      );
      await one.press('Escape');
      await vi.waitFor(() => expect(said()).toMatch(/^Search or jump to\. \d+ results$/));
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const two = await at('/issues/DSP-14', {
        page: { subject: ISSUE, verbs: [move(saved(), ['To do', 'In QA'])] },
      });
      await two.press('Enter');
      await vi.waitFor(() =>
        expect(said()).toBe(
          'Move DSP-14 to: Pick a status. 2 results, 2 not allowed from Code review.',
        ),
      );
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const end = await at('/projects/DSP/backlog', { page: { verbs: [endSprint(saved())] } });
      await end.type('end sprint');
      await end.searched();
      await end.press('Enter');
      await vi.waitFor(() =>
        expect(said()).toBe(
          'End Route stability now?: Confirm. Unfinished issues go back to the backlog. 2 results.',
        ),
      );
    });

    it('keeps Tab to Back, the field and Close in a step', async () => {
      const { press } = await at('/issues/DSP-14', { page: { subject: ISSUE, verbs: [move()] } });
      await press('Enter');
      const stops = [
        ...(dialog()?.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]') ?? []),
      ].map((stop) => stop.getAttribute('aria-label'));
      expect(stops).toEqual(['Back', 'Move DSP-14 to: Pick a status', 'Close']);
    });

    describe('Issues assigned to…', () => {
      const ref = (me: Me) => ({ id: me.user.id, name: me.user.name, image: null });
      const PEOPLE: Reply = {
        status: 200,
        body: [
          ref(PIOTR),
          ref(ANNA),
          { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null },
        ],
      };

      it('reads the project’s people, then opens its step: you first and selected, Unassigned, the others; Enter opens the issue list with that one filter, without giving focus back', async () => {
        const { press, type, searched, router, opener } = await at(
          '/projects/DSP/board?changed=1',
          {
            people: PEOPLE,
          },
        );
        await type('assigned');
        await searched();
        expect(selected()).toBe('Issues assigned to…');
        await press('Enter');
        await searched();
        expect([crumbs(), options()]).toEqual([
          ['Issues assigned to'],
          ['> Anna K. (you)', 'Unassigned', 'Piotr', 'Jan S.'],
        ]);
        await press('ArrowDown');
        await press('ArrowDown');
        await press('Enter');
        await searched();
        expect([router.url, dialog(), document.activeElement === opener]).toEqual([
          `/projects/DSP/issues?assignee=${PIOTR.user.id}`,
          null,
          false,
        ]);
      });

      it('reaches a disabled person who still holds issues here, in name order, marked as the filter marks them', async () => {
        const ewa = { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Ewa N.', image: null };
        const { press, type, searched, router } = await at('/projects/DSP/board', {
          people: {
            status: 200,
            body: [ref(ANNA), { ...ewa, disabled: true }, ref(PIOTR)],
          },
        });
        await type('assigned');
        await searched();
        await press('Enter');
        await searched();
        expect(options()).toEqual(['> Anna K. (you)', 'Unassigned', 'Ewa N. (disabled)', 'Piotr']);
        // A disabled person reads nothing: the list is "People", the footer says where (review I5).
        expect([
          [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
            label.textContent?.replace(/\s+/g, ' ').trim(),
          ),
          document.querySelector('[role="dialog"] .scope')?.textContent?.trim(),
        ]).toEqual([['People'], 'In Dispatch']);
        await press('ArrowDown');
        await press('ArrowDown');
        await press('Enter');
        await searched();
        expect(router.url).toBe(`/projects/DSP/issues?assignee=${ewa.id}`);
      });

      it('opens the list for you and for nobody by the filter’s own words', async () => {
        const first = await at('/projects/DSP/issues', { people: PEOPLE });
        await first.type('assigned');
        await first.searched();
        await first.press('Enter');
        await first.searched();
        await first.press('Enter');
        await first.searched();
        expect(first.router.url).toBe('/projects/DSP/issues?assignee=me');
        await first.reopen();
        await first.type('assigned');
        await first.searched();
        await first.press('Enter');
        await first.searched();
        await first.press('ArrowDown');
        await first.press('Enter');
        await first.searched();
        expect(first.router.url).toBe('/projects/DSP/issues?assignee=none');
      });

      it('says in a toast when the people could not be read, and stays at the root', async () => {
        const { press, type, searched } = await at('/projects/DSP/board', {
          people: { status: 500, body: { code: 'internal' } },
        });
        await type('assigned');
        await searched();
        await press('Enter');
        await searched();
        expect([crumbs(), selected(), TestBed.inject(ToastService).message()]).toEqual([
          [],
          'Issues assigned to…',
          'The people of Dispatch could not be loaded. Try again.',
        ]);
      });
    });

    describe('Sign out', () => {
      it('is typed only, opens a confirm with Stay signed in selected, and Enter on it keeps you signed in', async () => {
        const signOut = vi.fn(() => Promise.resolve(true));
        const { press, type, searched } = await at('/projects/DSP/board', { signOut });
        expect(options()).not.toContain('Sign out');
        await type('log out');
        await searched();
        expect(selected()).toBe('Sign out');
        await press('Enter');
        expect([crumbs(), selected(), message(), scope(), field()?.placeholder]).toEqual([
          ['Sign out of wilco?'],
          'Stay signed in',
          'Unsaved description and comment drafts on this browser are dropped.',
          'Signed in as Anna K.',
          'Confirm',
        ]);
        expect(options()).toEqual(['> Stay signed in', 'Sign out']);
        await press('Enter');
        expect([crumbs(), field()?.value, dialog() !== null, signOut.mock.calls.length]).toEqual([
          [],
          'log out',
          true,
          0,
        ]);
      });

      it('signs out on its second option: the menu waits, then closes without giving focus back, on the sign-in page', async () => {
        let answer: (ok: boolean) => void = () => undefined;
        const signOut = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
        const { press, type, searched, router, opener, handle, settle } = await at(
          '/projects/DSP/board',
          { signOut },
        );
        await type('logout');
        await searched();
        await press('Enter');
        await press('ArrowDown');
        await press('Enter');
        expect([signOut.mock.calls.length, handle().waiting(), dialog() !== null]).toEqual([
          1,
          true,
          true,
        ]);
        answer(true);
        await later(0);
        await settle();
        expect([router.url, dialog(), document.activeElement === opener]).toEqual([
          '/sign-in',
          null,
          false,
        ]);
      });

      it('says the user menu’s sentence in a toast when signing out fails, and gives focus back', async () => {
        const signOut = vi.fn(() => Promise.resolve(false));
        const { press, type, searched, router, opener, settle } = await at('/projects/DSP/board', {
          signOut,
        });
        await type('sign out');
        await searched();
        await press('Enter');
        await press('ArrowDown');
        await press('Enter');
        await later(0);
        await settle();
        expect([
          signOut.mock.calls.length,
          router.url,
          dialog(),
          document.activeElement,
          TestBed.inject(ToastService).message(),
        ]).toEqual([1, '/projects/DSP/board', null, opener, 'Could not sign out. Try again.']);
      });
    });
  });

  describe('the issue page', () => {
    const groupLabels = () =>
      [...document.querySelectorAll('[role="dialog"] .group-label')].map((label) =>
        label.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const SUBJECT = { key: 'DSP-14', title: 'Arrival window shows in the wrong time zone' };
    const moveStep = () => ({
      crumb: 'Move DSP-14 to',
      placeholder: 'Pick a status',
      scope: 'Now Code review',
      groups: [
        {
          label: 'From Code review, the workflow allows',
          options: [
            { id: 'qa', label: 'Ready for QA', commit: () => Promise.resolve(true) },
            {
              id: 'progress',
              label: 'In progress',
              meta: 'Back a step',
              commit: () => Promise.resolve(true),
            },
          ],
        },
      ],
      preselect: 'qa',
      nothingSelected: 'Pick a status.',
    });

    it('shows one inert “Loading DSP-14…” row while the issue loads, then the issue’s verbs with Move selected', async () => {
      const { page, press, router, settle } = await at('/issues/DSP-14', {
        page: { subject: { key: 'DSP-14', title: null }, loading: true, verbs: [] },
      });
      expect(options().slice(0, 2)).toEqual(['> Loading DSP-14…', 'New issue']);
      expect(groupLabels()[0]).toBe('DSP-14');
      expect(document.querySelector('[role="dialog"] .foot')?.textContent).not.toMatch(/↵/);
      await press('Enter');
      expect([router.url, dialog() !== null]).toEqual(['/issues/DSP-14', true]);
      page.set({
        subject: SUBJECT,
        verbs: [
          verb('move', 'Move DSP-14 to…', { step: moveStep }),
          verb('assign', 'Assign DSP-14 to…', { step: moveStep }),
        ],
      });
      await settle();
      expect(selected()).toBe('Move DSP-14 to…');
      expect(groupLabels()[0]).toBe('DSP-14 Arrival window shows in the wrong time zone');
    });

    it('keeps the Loading row out of typed results', async () => {
      const { type } = await at('/issues/DSP-14', {
        page: { subject: { key: 'DSP-14', title: null }, loading: true, verbs: [] },
      });
      await type('dsp');
      expect(options().some((row) => row.includes('Loading'))).toBe(false);
    });

    it('makes ⌘K ↵ ↵ move the issue forward when Move is row 1', async () => {
      const commit = vi.fn(() => Promise.resolve(true));
      const step = () => {
        const base = moveStep();
        return {
          ...base,
          groups: [{ ...base.groups[0]!, options: [{ id: 'qa', label: 'Ready for QA', commit }] }],
        };
      };
      const { press } = await at('/issues/DSP-14', {
        page: { subject: SUBJECT, verbs: [verb('move', 'Move DSP-14 to…', { step })] },
      });
      await press('Enter');
      expect(selected()).toBe('Ready for QA');
      await press('Enter');
      expect([commit.mock.calls.length, dialog()]).toEqual([1, null]);
    });

    it('gives a Viewer no issue group: row 1 is Issues, and ⌘K ↵ opens it', async () => {
      const { press, router } = await at('/issues/DSP-14', {
        page: { subject: SUBJECT, verbs: [] },
        projects: [{ ...DISPATCH, role: 'Viewer' }, DEPOT],
      });
      expect(groupLabels()[0]).toBe('Dispatch');
      expect(selected()).toBe('Issues');
      await press('Enter');
      expect(router.url).toBe('/projects/DSP/issues');
    });
  });
});
