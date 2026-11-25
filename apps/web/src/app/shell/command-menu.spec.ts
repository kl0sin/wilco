import { Component, DestroyRef, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { CommandRegistry, type CommandVerb, type PageCommands } from '../commands/command-registry';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ThemeService } from '../theme/theme.service';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { open, placeholderName, type CommandMenuHandle } from './command-menu';
import { DEPOT, DISPATCH } from './testing';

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

async function at(
  url: string,
  options: { me?: Me; page?: PageCommands; projects?: readonly unknown[] } = {},
) {
  const server = fakeServer({
    'GET /projects': { status: 200, body: options.projects ?? [DISPATCH, DEPOT] },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'stay', component: Blank, canDeactivate: [() => false] },
        { path: '**', component: Blank },
      ]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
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
  const settle = () => fixture.whenStable();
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
  return { router, page, opener, settle, press, type, reopen, handle: () => handle };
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

  it('lists the board’s empty list, row 1 selected, the page shown marked Current', async () => {
    await at('/projects/DSP/board');
    expect(options()).toEqual([
      '> Issues',
      'Backlog',
      'Board Current',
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
    const { press, type } = await at('/projects/DSP/board');
    const foot = () => words(document.querySelector('[role="dialog"] .foot'), true);
    expect(foot()).toBe('↑ ↓ move ↵ open Esc close');
    await press('ArrowUp');
    expect(selected()).toBe('Connect your assistant');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(selected()).toBe('Board Current');
    expect(foot()).toBe('↑ ↓ move ↵ close Esc close');
    await type('dark');
    expect(foot()).toBe('↑ ↓ move ↵ run Esc clear');
  });

  it('clears the text on Escape, then closes and gives focus back to the opener', async () => {
    const { press, type, opener } = await at('/projects/DSP/board');
    await type('bac');
    expect(options()).toEqual(['> Backlog', 'Backlog in Depot floor']);
    await press('Escape');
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
    const { press, type, router, opener } = await at('/stay');
    await type('people');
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
    const { press, type, opener } = await at('/projects/DSP/board');
    TestBed.inject(ThemeService).set('light');
    await type('dark');
    await press('Enter');
    expect([dialog(), document.activeElement, TestBed.inject(ThemeService).resolved()]).toEqual([
      null,
      opener,
      'dark',
    ]);
  });

  it('offers New project and Custom fields only by their rules', async () => {
    const { type } = await at('/projects/DSP/board');
    await type('new pro');
    expect(options()).toEqual(['> New project']);
    await type('custom');
    expect(options()).toEqual([]);
    TestBed.resetTestingModule();
    const again = await at('/projects/DSP/board', { me: FIELDS });
    await again.type('custom');
    expect(options()).toEqual(['> Custom fields']);
  });

  it('draws the page’s verbs in the fixed order whatever order they come in, leaving out those with a step', async () => {
    await at('/projects/DSP/backlog', {
      page: {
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
    expect(options().slice(0, 3)).toEqual([
      '> New issue (C on this page)',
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
    ]).toEqual(['/projects/DSP', null, false, { projectKey: 'DSP', title: null }]);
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
    const { type } = await at('/projects/DSP/board');
    const count = () => document.querySelector('app-command-menu > [hidden]')?.textContent?.trim();
    expect(count()).toBe('8 results');
    await type('conn');
    expect(count()).toBe('1 result');
    await type('zzqx');
    expect(count()).toBe('No results');
    await new Promise((resolve) => setTimeout(resolve, 300 + ANNOUNCE_DELAY_MS + 50));
    expect(document.getElementById('wl-announcer')?.textContent).toBe('No results');
  });

  it('says that nothing matches a query with no row, and nothing while rows match', async () => {
    const { type } = await at('/projects/DSP/board');
    const message = () => document.querySelector('.message')?.textContent?.trim();
    expect(message()).toBe('');
    await type('  zzqx ');
    expect(message()).toBe('Nothing matches “zzqx”');
    await type('bac');
    expect(message()).toBe('');
  });
});
