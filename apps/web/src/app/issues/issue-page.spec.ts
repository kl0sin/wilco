import { Clipboard } from '@angular/cdk/clipboard';
import { readRecentIssues } from '../commands/recent-issues';
import { DATE_PIPE_DEFAULT_OPTIONS, Location } from '@angular/common';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ActivityItem, IssueLink, LinkAs, Me } from '@wilco/contracts';
import { callsBut, fakeServer, type Call, type Reply } from '../api/testing';
import { ToastService } from '../toasts/toast.service';
import { Toasts } from '../toasts/toasts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { reordering } from '../ui/atoms/reorder-motion';
import { fakeClock } from '../ui/atoms/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { keepDraft, readDraft } from '../session/drafts';
import { ANNA, PIOTR } from '../session/testing';
import { PAD_SIZES, fileList } from '../attachments/testing';
import { fakeLive } from '../live/testing';
import { IssuePage } from './issue-page';
import { IssueWork } from './issue-work';
import { IssueStore } from './issue.store';
import { By } from '@angular/platform-browser';
import { LinksSection } from './links-section';
import { CODE_PROJECT, DSP_221_CODE } from '../code/testing';
import {
  CUSTOMER,
  DUE,
  EPICS,
  FLEET,
  HANDOVER,
  OFFLINE,
  PLAIN_DESCRIPTION,
  SPRINTS,
  fleetIssue,
  issueLink,
  listedProject,
  status,
} from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const issue = fleetIssue({
  description: '# Steps\n\n1. Sign in on a tablet',
  assignee: PIOTR_REF,
  priority: 'high',
  size: 'M',
  labels: ['auth', 'tablet'],
});
/** A change of the stream (plan Task 2.2: `/activity` answers items). */
type ChangeItem = Extract<ActivityItem, { type: 'change' }>;
const created: ChangeItem = {
  type: 'change',
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:00:00.000Z',
  actor: { id: ANNA.user.id, name: 'Anna K.', image: null },
  via: 'web',
  clientName: null,
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};
const titled: ChangeItem = {
  ...created,
  requestId: '019aa0c0-0000-7000-8000-000000000601',
  occurredAt: '2026-11-12T09:00:00.000Z',
  changes: [
    {
      kind: 'field_changed',
      field: 'title',
      oldId: null,
      newId: null,
      oldDisplay: 'Sign-in loop',
      newDisplay: issue.title,
    },
  ],
};
const token = fleetIssue({
  id: '019aa0c0-0000-7000-8000-000000000501',
  key: 'FLT-450',
  title: 'Token expiry on a cold start',
});
const tokenRoutes = {
  'GET /issues/FLT-450': ok(token),
  'GET /issues/FLT-450/activity': ok({ items: [created], nextCursor: null }),
  'GET /issues/FLT-450/links': ok({ items: [] }),
};
const failure: Reply = { status: 500, body: '' };
/** What a sighted person reads in a node: the text outside visually hidden parts (a select's trigger also holds its name for screen readers). */
const seen = (node: Node | null | undefined): string =>
  !node
    ? ''
    : node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '')
      : (node as Element).classList?.contains('tw:sr-only')
        ? ''
        : [...node.childNodes].map(seen).join(' ');
/** The text a screen reader takes from a node: aria-hidden parts left out. */
const spoken = (node: Node | null | undefined): string =>
  !node
    ? ''
    : node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '')
      : (node as Element).getAttribute?.('aria-hidden') === 'true'
        ? ''
        : [...node.childNodes].map(spoken).join('');
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
/** The Markdown of Anna's kept description draft (kept with the description and version it was written against). */
const keptText = () => {
  const kept = readDraft(ANNA.user.id, 'FLT-449');
  return kept === null ? null : (JSON.parse(kept) as { markdown: string }).markdown;
};
/** A button's accessible name: aria-label, else the text of what aria-labelledby points at, else its own. */
const nameOf = (button: Element) => {
  const ids = button.getAttribute('aria-labelledby');
  return tidy(
    button.getAttribute('aria-label') ??
      (ids
        ? ids
            .split(' ')
            .map((id) => [...(document.getElementById(id)?.childNodes ?? [])].map(spoken).join(''))
            .join(' ')
        : spoken(button)),
  );
};
/** The open listbox of a rail picker (wave C decision 4: values are listboxes). */
const options = () => [
  ...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]'),
];
/** Opens the Labels field in the rail with its Edit labels control, and answers the field. */
async function editLabels(el: HTMLElement, fixture: { whenStable: () => Promise<void> }) {
  el.querySelector<HTMLButtonElement>('button[aria-label="Edit labels"]')?.click();
  await fixture.whenStable();
  return el.querySelector('app-labels-property input') as HTMLInputElement;
}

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
    handleError,
    me = ANNA,
    plain = false,
  }: {
    held?: Record<string, Promise<void>>;
    settle?: boolean;
    handleError?: (error: unknown) => void;
    me?: Me;
    /** The editor's chunk never arrives: comment forms stay the plain text area. */
    plain?: boolean;
  } = {},
) {
  const server = fakeServer({
    'GET /issues/FLT-449': ok(issue),
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/activity': ok({ items: [titled], nextCursor: 'c1' }),
    'GET /issues/FLT-449/activity?cursor=c1': ok({ items: [created], nextCursor: null }),
    'GET /issues/FLT-449/links': ok({ items: [] }),
    'GET /issues/FLT-450/links': ok({ items: [] }),
    ...routes,
  });
  // Holds only the first request for each held key, so a later one for the same address answers at once.
  const holding = new Map(Object.entries(held));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`;
    const wait = holding.get(key);
    holding.delete(key);
    await wait;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      ...(handleError ? [{ provide: ErrorHandler, useValue: { handleError } }] : []),
      ...(plain ? [PLAIN_DESCRIPTION] : []),
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key: 'FLT-449' });
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  // Key caps are drawn beside a button's words and hidden from screen readers (Edit E, Save ⌘↵): left out, as the name leaves them.
  const text = (node: Element | null | undefined) =>
    node ? tidy(spoken(node)) || undefined : undefined;
  const lines = () => [...el.querySelectorAll('ol[aria-label="Activity"] .line')].map(text);
  const earlier = () =>
    [...el.querySelectorAll('button')].find(
      (button) => text(button) === 'Show earlier comments and changes',
    );
  /** Opens another issue and waits until it shows, while other answers may still be held. */
  const open = async (key: string, title: string) => {
    setRoute('params', { key: key });
    await vi.waitFor(() => expect(text(el.querySelector('h1'))).toBe(title));
  };
  return { fixture, el, server, text, lines, earlier, open };
}

describe('IssuePage', () => {
  afterEach(() => vi.restoreAllMocks());
  describe('live updates', () => {
    const MAJA = { id: '019aa0c0-0000-7000-8000-000000000007', name: 'Maja W.', image: null };
    const moved: ChangeItem = {
      ...created,
      requestId: '019aa0c0-0000-7000-8000-000000000602',
      occurredAt: '2026-11-23T09:01:00.000Z',
      actor: PIOTR_REF,
      via: 'mcp',
      clientName: 'Claude Code',
      changes: [
        {
          kind: 'transitioned',
          field: 'status',
          oldId: null,
          newId: null,
          oldDisplay: 'To do',
          newDisplay: 'In progress',
        },
      ],
    };
    const comment: ActivityItem = {
      type: 'comment',
      id: '019aa0c0-0000-7000-8000-000000000700',
      issueKey: 'FLT-449',
      author: MAJA,
      occurredAt: '2026-11-23T09:02:00.000Z',
      via: 'web',
      clientName: null,
      body: 'Checked with the depot.',
      version: 1,
      editedAt: null,
      deleted: null,
      health: null,
    };
    const working = fleetIssue({ ...issue, status: status('In progress'), version: 4 });

    it('reads the issue when a nudge names it: the who-tag beside Status, the new entries, and the comment said', async () => {
      const { el, fixture, text } = await render({
        'GET /issues/FLT-449': [ok(issue), ok(working)],
        'GET /issues/FLT-449/activity': [
          ok({ items: [titled], nextCursor: 'c1' }),
          ok({ items: [comment, moved, titled], nextCursor: 'c1' }),
        ],
      });
      await fakeLive().tell({ project: 'FLT', keys: ['FLT-450'] });
      expect(el.querySelector('app-who-tag')).toBeNull();
      await fakeLive().tell({ project: 'FLT', keys: ['FLT-449'] });
      await fixture.whenStable();
      const row = [...el.querySelectorAll('app-details-rail dl > div')].find(
        (each) => text(each.querySelector('dt')) === 'Status',
      );
      expect(text(row?.querySelector('app-who-tag') ?? null)).toBeUndefined(); // hidden from screen readers
      expect(row?.querySelector('app-who-tag')?.textContent?.trim()).toBe('Piotr · Claude Code');
      // Beside the value, as option B shows it, never over it (review 2026-12-11).
      expect(row?.querySelector('.value > app-status-label + app-who-tag')).not.toBeNull();
      expect(el.querySelectorAll('app-who-tag')).toHaveLength(1);
      expect(el.querySelectorAll('ol[aria-label="Activity"] > li')).toHaveLength(3);
      await vi.waitFor(() =>
        expect(document.getElementById('wl-announcer')?.textContent).toBe('Maja W. commented.'),
      );
    });

    it('reads the files with it: one another person added is in the strip without a reload (round 7)', async () => {
      const file = { ...PAD_SIZES, issueKey: 'FLT-449' };
      const { el, fixture } = await render({
        'GET /issues/FLT-449': ok(issue),
        'GET /issues/FLT-449/activity': ok({ items: [titled], nextCursor: null }),
        'GET /issues/FLT-449/attachments': [ok(fileList([])), ok(fileList([file]))],
      });
      expect(el.textContent).not.toContain(file.name);
      await fakeLive().tell({ project: 'FLT', keys: ['FLT-449'] });
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(el.textContent).toContain(file.name);
      });
    });

    it('under 640, with Details folded, stands the tag of the newest change beside the header’s status too (review 2026-12-11)', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(width < 640px)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      try {
        const { el, fixture } = await render({
          'GET /issues/FLT-449': [ok(issue), ok(working)],
          'GET /issues/FLT-449/activity': [
            ok({ items: [titled], nextCursor: 'c1' }),
            ok({ items: [moved, titled], nextCursor: 'c1' }),
          ],
        });
        await fakeLive().tell({ project: 'FLT', keys: ['FLT-449'] });
        await fixture.whenStable();
        const tag = el.querySelector(
          'app-issue-header .row .status-line > app-status-control ~ app-who-tag',
        );
        expect(tag?.textContent?.trim()).toBe('Piotr · Claude Code');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('at 1440 keeps the header without a tag, and a tagged select row goes snug to its value (review 2026-12-11)', async () => {
      const reprioritised: ChangeItem = {
        ...moved,
        changes: [
          {
            kind: 'field_changed',
            field: 'priority',
            oldId: null,
            newId: null,
            oldDisplay: 'Medium',
            newDisplay: 'High',
          },
        ],
      };
      const { el, fixture, text } = await render({
        'GET /issues/FLT-449': [ok(issue), ok(working)],
        'GET /issues/FLT-449/activity': [
          ok({ items: [titled], nextCursor: 'c1' }),
          ok({ items: [reprioritised, titled], nextCursor: 'c1' }),
        ],
      });
      await fakeLive().tell({ project: 'FLT', keys: ['FLT-449'] });
      await fixture.whenStable();
      expect(el.querySelector('app-issue-header app-who-tag')).toBeNull();
      const row = [...el.querySelectorAll('app-details-rail dl > div')].find(
        (each) => text(each.querySelector('dt')) === 'Priority',
      );
      expect(row?.querySelector('app-who-tag')).not.toBeNull();
      expect(row?.querySelector('app-select')?.hasAttribute('data-snug')).toBe(true);
    });

    it('keeps the title being written and says who changed it meanwhile, under the field', async () => {
      const theirs = fleetIssue({ ...issue, title: 'Arrival window on every stop', version: 4 });
      const retitled: ChangeItem = {
        ...moved,
        via: 'web',
        clientName: null,
        changes: [
          {
            kind: 'field_changed',
            field: 'title',
            oldId: null,
            newId: null,
            oldDisplay: issue.title,
            newDisplay: theirs.title,
          },
        ],
      };
      const { el, fixture } = await render({
        'GET /issues/FLT-449': [ok(issue), ok(theirs)],
        'GET /issues/FLT-449/activity': [
          ok({ items: [titled], nextCursor: 'c1' }),
          ok({ items: [retitled, titled], nextCursor: 'c1' }),
        ],
      });
      (el.querySelector('.title-button') as HTMLButtonElement).click();
      await fixture.whenStable();
      const field = el.querySelector('textarea.title-input') as HTMLTextAreaElement;
      field.value = 'Mine, half typed';
      await fakeLive().tell({ project: 'FLT', keys: ['FLT-449'] });
      await fixture.whenStable();
      expect((el.querySelector('textarea.title-input') as HTMLTextAreaElement).value).toBe(
        'Mine, half typed',
      );
      expect(el.querySelector('app-issue-title .note[role="status"]')?.textContent?.trim()).toBe(
        'Piotr changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.',
      );
    });

    it('a catch-up that waited out a slow first load fades in none of the rows that load drew', async () => {
      const load = gate();
      const caughtUp = gate();
      const { el, fixture } = await render(
        {},
        { held: { 'GET /issues/FLT-449/activity': load.promise }, settle: false },
      );
      // The catch-up's own read of the issue is held until the load's rows are on screen.
      const serve = vi.mocked(globalThis.fetch).getMockImplementation()!;
      let armed = false;
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (armed && url.endsWith('/issues/FLT-449')) {
          armed = false;
          await caughtUp.promise;
        }
        return serve(input, init);
      });
      const rows = () => el.querySelectorAll('ol[aria-label="Activity"] > li[data-key]');
      // The stream opened while the page was loading: its catch-up waits for the load.
      const told = fakeLive().tell();
      armed = true;
      load.open();
      await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
      const fades = vi.fn(() => ({ finished: Promise.resolve(), cancel: () => undefined }));
      (HTMLElement.prototype as { animate?: unknown }).animate = fades;
      try {
        caughtUp.open();
        await told;
        await fixture.whenStable();
        // The rows were on screen before the catch-up drew: none of them fades in again.
        expect(fades).not.toHaveBeenCalled();
        expect(rows().length).toBeGreaterThan(0);
      } finally {
        delete (HTMLElement.prototype as { animate?: unknown }).animate;
      }
    });
  });

  it('shows the key, the title, the status, the assignee and the description', async () => {
    const { el, text } = await render();
    expect([
      text(el.querySelector('app-issue-key')),
      text(el.querySelector('h1')),
      text(el.querySelector('.prose h3')), // a Markdown # sits under the card's h2 (wave C Task 8)
    ]).toEqual(['FLT-449', 'Sign-in loop with single sign-on', 'Steps']);
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Assigned to Piotr');
  });
  it('draws its header in the one page header: the crumb strip in its crumb slot, the title in its heading, the focus ring not clipped', async () => {
    const { el } = await render();
    const header = el.querySelector('.head app-page-header');
    expect([
      header?.querySelector('.crumb > nav[aria-label="Breadcrumb"]') !== null,
      header?.querySelector('.text > [heading] app-issue-header h1') !== null,
      getComputedStyle(header!.querySelector('.text')!).overflow,
    ]).toEqual([true, true, 'visible']);
  });
  // Epics plan task 2.6: the epic's crumb (its name, the crumb's look, cut at the crumb's width) before the key.
  it('puts the epic’s crumb before the key, a link to the epic’s page', async () => {
    const driver = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const { el, text } = await render({ 'GET /issues/FLT-449': ok({ ...issue, parent: driver }) });
    const nav = el.querySelector('nav[aria-label="Breadcrumb"]');
    const crumbs = [...(nav?.querySelectorAll('a, [aria-current]') ?? [])];
    expect(crumbs.map((crumb) => text(crumb))).toEqual([
      'Fleet',
      'Issues',
      driver.title,
      'FLT-449',
    ]);
    const epic = crumbs[2];
    expect([
      epic?.getAttribute('href'),
      epic?.classList.contains('wl-link--crumb'),
      epic?.getAttribute('title'),
      epic?.querySelector('.cut') !== null,
      epic?.querySelector('app-epic-tag'),
    ]).toEqual(['/issues/FLT-180', true, driver.title, true, null]);
  });
  it('has no epic crumb for an issue without an epic', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('nav[aria-label="Breadcrumb"] a').length).toBe(2);
  });
  it('lists the details in the rail', async () => {
    const { el, text } = await render();
    const terms = [...el.querySelectorAll('dt')].map((term) => [
      text(term),
      tidy(seen(term.nextElementSibling)),
    ]);
    expect(terms).toEqual([
      ['Status', 'To do'],
      ['Assignee', 'Piotr'],
      ['Reporter', 'Anna K.'],
      ['Type', 'Bug'],
      ['Priority', 'High'],
      ['Size', 'M'],
      ['Sprint', 'Backlog'],
      ['Parent', 'None'],
      ['Labels', 'auth tablet'],
      ['Created', 'Tue 10 Nov'],
    ]);
  });
  it('shows the activity newest first, and earlier changes on request', async () => {
    const { fixture, lines, earlier } = await render();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
    ]);
    earlier()?.click();
    await fixture.whenStable();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
      'created this issue',
    ]);
    expect(earlier()).toBeUndefined();
  });
  it('says when the issue is not there', async () => {
    const { el, text } = await render({
      'GET /issues/FLT-449': {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      },
    });
    expect(text(el.querySelector('h1'))).toBe('Issue not found');
  });
  it('shows a description marked cannot nest as text, and the rest of the page, without an error', async () => {
    const handleError = vi.fn();
    const deep = '>'.repeat(3000) + ' x';
    const { el, text } = await render(
      { 'GET /issues/FLT-449': ok({ ...issue, description: deep }) },
      { handleError },
    );
    expect([
      handleError.mock.calls,
      text(el.querySelector('h1')),
      el.querySelector('.prose p')?.textContent,
      [...el.querySelectorAll('dt')].length,
    ]).toEqual([[], 'Sign-in loop with single sign-on', deep, 10]);
  });
  it('keeps the failure toast while a retry of earlier changes is on its way', async () => {
    const { fixture, earlier } = await render({
      'GET /issues/FLT-449/activity?cursor=c1': [
        failure,
        ok({ items: [created], nextCursor: null }),
      ],
    });
    const toasts = TestBed.inject(ToastService);
    earlier()?.click();
    await fixture.whenStable();
    const late = gate();
    const answer = vi.mocked(globalThis.fetch).getMockImplementation();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      await late.promise;
      return answer!(input, init);
    });
    earlier()?.click();
    earlier()?.click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(toasts.message()).toBe('Earlier comments and changes could not be loaded. Try again.');
    late.open();
    await fixture.whenStable();
    expect(toasts.message()).toBeNull();
  });
  it('says nothing is described, and that the details are empty, when they are', async () => {
    const { el, text } = await render({ 'GET /issues/FLT-449': ok(fleetIssue()) });
    expect([
      text(el.querySelector('app-description-card p')),
      el.querySelector('.prose'),
      el.textContent?.replace(/\s+/g, ' ').includes('Assigned to Unassigned'),
      tidy(seen(el.querySelectorAll('dd')[5])),
      tidy(seen(el.querySelectorAll('dd')[6])),
      tidy(seen(el.querySelectorAll('dd')[7])),
    ]).toEqual(['No description.', null, true, 'None', 'Backlog', 'None']);
  });
  it('says the issue could not be loaded when its project or history fails, under a heading', async () => {
    for (const broken of ['GET /projects/FLT', 'GET /issues/FLT-449/activity']) {
      TestBed.resetTestingModule();
      const { el, text } = await render({ [broken]: failure });
      expect([text(el.querySelector('h1')), text(el.querySelector('[role="alert"]'))]).toEqual([
        'FLT-449',
        'The issue could not be loaded.',
      ]);
      vi.restoreAllMocks();
    }
  });
  it('asks again on Try again, and shows the issue once it came', async () => {
    const { el, fixture, text } = await render({ 'GET /projects/FLT': [failure, ok(FLEET)] });
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Try again')?.click();
    await fixture.whenStable();
    expect([text(el.querySelector('h1')), el.querySelector('[role="alert"]')]).toEqual([
      'Sign-in loop with single sign-on',
      null,
    ]);
  });
  it('keeps focus on Try again when the retry fails, and puts it on the heading once it worked', async () => {
    const { el, fixture, text } = await render({
      'GET /projects/FLT': [failure, failure, ok(FLEET)],
    });
    const first = el.querySelector('[role="alert"]');
    const retry = [...el.querySelectorAll('button')].find(
      (button) => text(button) === 'Try again',
    ) as HTMLButtonElement;
    retry.focus();
    retry.click();
    await fixture.whenStable();
    const second = el.querySelector('[role="alert"]');
    expect([text(second), second === first, retry.isConnected, document.activeElement]).toEqual([
      'The issue could not be loaded.',
      false,
      true,
      retry,
    ]);
    retry.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect(text(el.querySelector('h1'))).toBe('Sign-in loop with single sign-on');
  });
  it('shows a heading and says it is loading until the issue is there', async () => {
    const late = gate();
    const { el, fixture, text } = await render(
      {},
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    expect([text(el.querySelector('h1')), text(el.querySelector('[role="status"]'))]).toEqual([
      'FLT-449',
      'Loading the issue…',
    ]);
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Sign-in loop with single sign-on');
  });
  it('shows the issue it moved to, not a late answer for the one it left', async () => {
    const late = gate();
    const { fixture, el, text, lines, open } = await render(tokenRoutes, {
      held: { 'GET /issues/FLT-449/activity': late.promise },
      settle: false,
    });
    await open('FLT-450', 'Token expiry on a cold start');
    late.open();
    await fixture.whenStable();
    expect([text(el.querySelector('h1')), lines()]).toEqual([
      'Token expiry on a cold start',
      ['created this issue'],
    ]);
  });
  it('lets go of the issue it left while the next one loads', async () => {
    const late = gate();
    const { fixture } = await render(tokenRoutes, {
      held: { 'GET /issues/FLT-450': late.promise },
    });
    const store = fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore);
    setRoute('params', { key: 'FLT-450' });
    fixture.detectChanges();
    expect([store.issue(), store.project(), store.activity(), store.activityCursor()]).toEqual([
      null,
      null,
      [],
      null,
    ]);
    late.open();
    await fixture.whenStable();
    expect(store.issue()?.key).toBe('FLT-450');
  });
  it('does not call the issue it moved to missing when the one it left answers late that it is gone', async () => {
    const late = gate();
    const { fixture, el, text, open } = await render(
      {
        ...tokenRoutes,
        'GET /issues/FLT-449': {
          status: 404,
          body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
        },
      },
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    await open('FLT-450', 'Token expiry on a cold start');
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Token expiry on a cold start');
  });
  it('shows the issue it came back to as it is now, not the first answer that arrived late', async () => {
    const late = gate();
    const { fixture, el, text, open } = await render(
      {
        ...tokenRoutes,
        // In the order the server answers: the second request first, then the held first one.
        'GET /issues/FLT-449': [ok(issue), ok({ ...issue, title: 'Old title' })],
      },
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    await open('FLT-450', 'Token expiry on a cold start');
    await open('FLT-449', 'Sign-in loop with single sign-on');
    late.open();
    await fixture.whenStable();
    expect(text(el.querySelector('h1'))).toBe('Sign-in loop with single sign-on');
  });
  it('leaves earlier changes of the issue it left out, and pages the new one', async () => {
    const late = gate();
    const { fixture, lines, earlier, open } = await render(
      {
        'GET /issues/FLT-450': ok(token),
        'GET /issues/FLT-450/activity': ok({ items: [titled], nextCursor: 'c2' }),
        'GET /issues/FLT-450/activity?cursor=c2': ok({ items: [created], nextCursor: null }),
      },
      { held: { 'GET /issues/FLT-449/activity?cursor=c1': late.promise } },
    );
    earlier()?.click();
    await open('FLT-450', 'Token expiry on a cold start');
    earlier()?.click();
    late.open();
    await fixture.whenStable();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
      'created this issue',
    ]);
  });
  it('puts focus on the first entry that arrived when the last page takes Show earlier changes away', async () => {
    const { fixture, el, text, earlier } = await render();
    earlier()!.focus();
    earlier()!.click();
    await fixture.whenStable();
    const rows = el.querySelectorAll('ol[aria-label="Activity"] > li');
    expect([
      earlier(),
      document.activeElement === rows[1],
      text(document.activeElement?.querySelector('.line')),
    ]).toEqual([undefined, true, 'created this issue']);
  });
  it('shows Save busy while the description is on its way', async () => {
    const late = gate();
    const { fixture, el, text } = await render(
      {
        'PATCH /issues/FLT-449': ok({ ...issue, version: 4, description: 'Mine' }),
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'PATCH /issues/FLT-449': late.promise } },
    );
    const save = () => [...el.querySelectorAll('button')].find((button) => text(button) === 'Save');
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Edit')?.click();
    await fixture.whenStable();
    const area = el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Description"]')!;
    area.value = 'Mine';
    area.dispatchEvent(new Event('input'));
    save()?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(save()?.getAttribute('aria-busy')).toBe('true');
    });
    late.open();
    await fixture.whenStable();
    expect([save(), text(el.querySelector('.prose p'))]).toEqual([undefined, 'Mine']);
  });
  it('leaves focus where the person moved it while the description was on its way', async () => {
    const late = gate();
    const { fixture, el, text } = await render(
      {
        'PATCH /issues/FLT-449': ok({ ...issue, version: 4, description: 'Mine' }),
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'PATCH /issues/FLT-449': late.promise } },
    );
    const button = (name: string) =>
      [...el.querySelectorAll('button')].find((each) => text(each) === name);
    button('Edit')?.click();
    await fixture.whenStable();
    const area = el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Description"]')!;
    area.value = 'Mine';
    area.dispatchEvent(new Event('input'));
    button('Save')?.click();
    const elsewhere = button('Write a comment')!;
    elsewhere.focus();
    late.open();
    await fixture.whenStable();
    expect([text(el.querySelector('.prose p')), document.activeElement === elsewhere]).toEqual([
      'Mine',
      true,
    ]);
  });
  it('asks for earlier changes once, however often the button is pressed', async () => {
    const { fixture, server, earlier } = await render();
    earlier()?.click();
    earlier()?.click();
    await fixture.whenStable();
    expect(server.calls.filter((call) => call.path.endsWith('?cursor=c1'))).toHaveLength(1);
  });
  it('says when earlier changes could not be loaded, and takes it back once a retry worked', async () => {
    const { fixture, lines, earlier } = await render({
      'GET /issues/FLT-449/activity?cursor=c1': [
        failure,
        ok({ items: [created], nextCursor: null }),
      ],
    });
    const toasts = TestBed.inject(ToastService);
    earlier()?.click();
    await fixture.whenStable();
    expect(toasts.message()).toBe('Earlier comments and changes could not be loaded. Try again.');
    earlier()?.click();
    await fixture.whenStable();
    expect([toasts.message(), lines().length]).toEqual([null, 2]);
  });
  it('asks for the issue, its project, its history, its people, its links and its follow by encoded key', async () => {
    const { fixture, server } = await render({ 'GET /issues/A%2FB-1': ok(issue) });
    setRoute('params', { key: 'A/B-1' });
    await fixture.whenStable();
    expect(server.calls.map((call) => call.path).slice(-6)).toEqual([
      '/issues/A%2FB-1',
      '/projects/FLT',
      '/issues/A%2FB-1/activity',
      '/projects/FLT/people',
      '/issues/A%2FB-1/links',
      '/issues/A%2FB-1/follow',
    ]);
  });
});

const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const menuItems = () => [
  ...(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? []),
];
const conflict: Reply = {
  status: 409,
  body: { statusCode: 409, code: 'version_conflict', message: 'Changed.', version: 5 },
};
/** Opens the status menu and picks a status, which opens the move panel. */
async function pick(el: HTMLElement, name: string) {
  el.querySelector<HTMLButtonElement>('#status-button')?.click();
  await vi.waitFor(() => expect(menu()).not.toBeNull());
  menuItems()
    .find((item) => item.textContent?.trim() === name)
    ?.click();
  await vi.waitFor(() =>
    expect(el.querySelector('app-move-panel h2')?.textContent).toContain(name),
  );
}
const panelButton = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('app-move-panel button')].find(
    (button) => button.textContent?.trim() === name,
  ) as HTMLButtonElement;
const writes = (server: { calls: Call[] }) =>
  callsBut(server.calls, 'seen')
    .filter((call) => call.method !== 'GET')
    .map((call) => [call.method, call.path, call.body]);

describe('IssuePage editing', () => {
  afterEach(() => vi.restoreAllMocks());
  it('edits the title in place with Enter and cancels with Escape', async () => {
    const { el, fixture, server } = await render({
      'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Sign-in loop on tablets' }),
      'GET /projects/FLT/people': ok([]),
    });
    const title = () => el.querySelector('h1 button') as HTMLButtonElement;
    const edit = async (text: string, key: string) => {
      title().click();
      await fixture.whenStable();
      const input = el.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Title"]',
      ) as HTMLTextAreaElement;
      expect(document.activeElement).toBe(input);
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
    };
    await edit('Sign-in loop on tablets', 'Enter');
    await edit('Something else', 'Escape');
    expect([title().textContent?.trim(), document.activeElement]).toEqual([
      'Sign-in loop on tablets',
      title(),
    ]);
    expect(writes(server)).toEqual([
      ['PATCH', '/issues/FLT-449', { version: 3, title: 'Sign-in loop on tablets' }],
    ]);
  });
  it('offers only the moves the workflow allows, and moves through the panel', async () => {
    const allowed = FLEET.transitions.filter((transition) =>
      ['In progress', 'Closed'].includes(transition.name),
    );
    const closed = status('Closed');
    const { el, fixture, server } = await render({
      'GET /issues/FLT-449': ok({ ...issue, transitions: allowed }),
      'POST /issues/FLT-449/transition': ok({
        ...issue,
        version: 4,
        status: closed,
        resolution: 'Duplicate',
        transitions: [],
      }),
      'GET /projects/FLT/people': ok([]),
    });
    el.querySelector<HTMLButtonElement>('#status-button')?.click();
    await fixture.whenStable();
    expect(menuItems().map((item) => item.textContent?.trim())).toEqual(['In progress', 'Closed']);
    menuItems()[1]?.click();
    await fixture.whenStable();
    el.querySelector<HTMLInputElement>('app-move-panel input[value="Duplicate"]')?.click();
    [...el.querySelectorAll('app-move-panel button')]
      .find((button) => button.textContent?.trim() === 'Move')
      ?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      [
        'POST',
        '/issues/FLT-449/transition',
        { version: 3, toStatusId: closed.id, resolution: 'Duplicate' },
      ],
    ]);
    expect([
      el.querySelector('app-move-panel'),
      el.querySelector('dd')?.textContent?.trim(),
    ]).toEqual([null, 'Closed']);
  });
  it('sends the issue to its next status at once from Send to, and keeps focus on the button', async () => {
    const review = status('Code review');
    const working = fleetIssue({ ...issue, status: status('In progress') });
    const moved = fleetIssue({ ...issue, version: 4, status: review });
    const { el, fixture, server } = await render({
      'GET /issues/FLT-449': ok(working),
      'POST /issues/FLT-449/transition': ok(moved),
      'GET /projects/FLT/people': ok([]),
    });
    const send = el.querySelector<HTMLButtonElement>('app-issue-header button.send');
    expect(send?.textContent?.trim()).toBe('Send to Code review');
    send?.focus();
    send?.click();
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      ['POST', '/issues/FLT-449/transition', { version: 3, toStatusId: review.id }],
    ]);
    expect([
      el.querySelector('app-move-panel'),
      el.querySelector('#status-button')?.textContent?.trim(),
      el.querySelector('app-issue-header button.send')?.textContent?.trim(),
      document.activeElement === el.querySelector('app-issue-header button.send'),
    ]).toEqual([null, 'Code review', 'Send to Ready for QA', true]);
  });

  it('sends once however often Send to is pressed while the move is on its way', async () => {
    const late = gate();
    const working = fleetIssue({ ...issue, status: status('In progress') });
    const { el, fixture, server } = await render(
      {
        'GET /issues/FLT-449': ok(working),
        'POST /issues/FLT-449/transition': ok(
          fleetIssue({ ...issue, version: 4, status: status('Code review') }),
        ),
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'POST /issues/FLT-449/transition': late.promise } },
    );
    const send = () => el.querySelector<HTMLButtonElement>('app-issue-header button.send');
    send()?.focus();
    send()?.click();
    fixture.detectChanges();
    send()?.click();
    fixture.detectChanges();
    send()?.click();
    late.open();
    await fixture.whenStable();
    expect([
      writes(server).length,
      el.querySelector('#status-button')?.textContent?.trim(),
    ]).toEqual([1, 'Code review']);
  });

  it('says a refused Send to and puts focus on the heading when the controls went', async () => {
    const working = fleetIssue({ ...issue, status: status('In progress') });
    const { el, fixture } = await render({
      'GET /issues/FLT-449': ok(working),
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
      'GET /projects/FLT/people': ok([]),
      'POST /issues/FLT-449/transition': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
    });
    const send = el.querySelector<HTMLButtonElement>('app-issue-header button.send');
    send?.focus();
    send?.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect([
      TestBed.inject(ToastService).message(),
      el.querySelector('app-issue-header button.send'),
      document.activeElement === el.querySelector('h1'),
    ]).toEqual(['You can no longer change issues in this project.', null, true]);
  });

  it('opens the move panel from Send to when the next status asks for a resolution', async () => {
    const allowed = FLEET.transitions.filter((transition) =>
      ['To do', 'Closed'].includes(transition.name),
    );
    const { el, fixture, server } = await render({
      'GET /issues/FLT-449': ok({ ...issue, status: status('In QA'), transitions: allowed }),
      'GET /projects/FLT/people': ok([]),
    });
    const send = el.querySelector<HTMLButtonElement>('app-issue-header button.send');
    expect(send?.textContent?.trim()).toBe('Send to Closed');
    send?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('app-move-panel input[value="Duplicate"]') !== null,
      // The panel's note would be lost to a send: no Send to while it is open.
      el.querySelector('app-issue-header button.send'),
      writes(server),
    ]).toEqual([true, null, []]);
  });

  it('offers no Send to on a done issue, whose every move is back', async () => {
    const done = status('Done');
    const { el } = await render({
      'GET /issues/FLT-449': ok({
        ...issue,
        status: done,
        transitions: FLEET.transitions.filter((transition) => transition.toStatusId !== done.id),
      }),
      'GET /projects/FLT/people': ok([]),
    });
    expect([
      el.querySelector('#status-button') !== null,
      el.querySelector('app-issue-header button.send'),
    ]).toEqual([true, null]);
  });

  it('puts the issue it shows first in the recent issues, and its status after a move', async () => {
    localStorage.clear();
    const closed = status('Closed');
    const allowed = FLEET.transitions.filter((transition) => transition.name === 'Closed');
    const { el, fixture } = await render({
      'GET /issues/FLT-449': ok({ ...issue, transitions: allowed }),
      'POST /issues/FLT-449/transition': ok({
        ...issue,
        version: 4,
        status: closed,
        resolution: 'Duplicate',
        transitions: [],
      }),
      'GET /projects/FLT/people': ok([]),
    });
    const first = () => readRecentIssues(ANNA.user.id)[0];
    expect(first()).toEqual({
      key: 'FLT-449',
      title: 'Sign-in loop with single sign-on',
      status: {
        name: issue.status.name,
        color: issue.status.color,
        category: issue.status.category,
      },
    });
    el.querySelector<HTMLButtonElement>('#status-button')?.click();
    await fixture.whenStable();
    menuItems()[0]?.click();
    await fixture.whenStable();
    el.querySelector<HTMLInputElement>('app-move-panel input[value="Duplicate"]')?.click();
    [...el.querySelectorAll('app-move-panel button')]
      .find((button) => button.textContent?.trim() === 'Move')
      ?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(first()?.status).toEqual({
      name: closed.name,
      color: closed.color,
      category: closed.category,
    });
    expect(readRecentIssues(ANNA.user.id)).toHaveLength(1);
  });
  it('sets the assignee and the priority from the rail, and edits the labels', async () => {
    const people = [{ id: ANNA.user.id, name: 'Anna K.', image: null }];
    const { el, fixture, server } = await render({
      'GET /projects/FLT/people': ok(people),
      'PATCH /issues/FLT-449': [
        ok({ ...issue, version: 4 }),
        ok({ ...issue, version: 5 }),
        ok({ ...issue, version: 6 }),
      ],
    });
    const open = async (term: string) => {
      const row = [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === term);
      row?.nextElementSibling?.querySelector('button')?.click();
      await fixture.whenStable();
    };
    await open('Assignee');
    expect(options().map((item) => tidy(spoken(item)))).toEqual(['Unassigned', 'Anna K. (you)']);
    options()[1]?.click();
    await fixture.whenStable();
    await open('Priority');
    expect(
      options().map((item) => [tidy(spoken(item)), item.getAttribute('aria-selected')]),
    ).toEqual([
      ['Highest', 'false'],
      ['High', 'true'],
      ['Medium', 'false'],
      ['Low', 'false'],
      ['Lowest', 'false'],
    ]);
    options()[3]?.click();
    await fixture.whenStable();
    const labels = await editLabels(el, fixture);
    labels.value = 'auth, tablet , ,auth, sso';
    labels.dispatchEvent(new Event('input'));
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      ['PATCH', '/issues/FLT-449', { version: 3, assigneeId: ANNA.user.id }],
      ['PATCH', '/issues/FLT-449', { version: 4, priority: 'low' }],
      ['PATCH', '/issues/FLT-449', { version: 5, labels: ['auth', 'tablet', 'sso'] }],
    ]);
  });
  it('keeps the description being written when somebody else changed the issue first, and saves it once', async () => {
    const theirs = { ...issue, version: 5, title: 'Sign-in loop, as Piotr left it' };
    const { el, fixture, server, text } = await render({
      'GET /issues/FLT-449': [ok(issue), ok(theirs)],
      'PATCH /issues/FLT-449': [conflict, ok({ ...theirs, version: 6, description: 'Mine' })],
      'GET /projects/FLT/people': ok([]),
    });
    const press = (name: string) =>
      [...el.querySelectorAll('button')].find((button) => text(button) === name)?.click();
    press('Edit');
    await fixture.whenStable();
    const area = () => el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Description"]');
    expect(document.activeElement).toBe(area());
    area()!.value = 'Mine';
    area()!.dispatchEvent(new Event('input'));
    press('Save');
    press('Save');
    await fixture.whenStable();
    // A conflict is said in the banner above the header (the owner's choice, wave C decision 13), not in a toast.
    expect([
      area()?.value,
      text(el.querySelector('h1')),
      el.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim() ?? null,
      TestBed.inject(ToastService).message(),
    ]).toEqual([
      'Mine',
      'Sign-in loop, as Piotr left it',
      'This issue changed while you were editing. Your change was not saved.',
      null,
    ]);
    press('Save');
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      ['PATCH', '/issues/FLT-449', { version: 3, description: 'Mine' }],
      ['PATCH', '/issues/FLT-449', { version: 5, description: 'Mine' }],
    ]);
    expect([
      area(),
      el.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim() ?? null,
    ]).toEqual([null, null]);
  });
  it('changes nothing on the issue it moved to when a save for the one it left answers late', async () => {
    for (const answer of [failure, ok({ ...issue, version: 4, title: 'Lost on the way' })]) {
      TestBed.resetTestingModule();
      const late = gate();
      const { fixture, el, text, open } = await render(
        { ...tokenRoutes, 'PATCH /issues/FLT-449': answer, 'GET /projects/FLT/people': ok([]) },
        { held: { 'PATCH /issues/FLT-449': late.promise } },
      );
      (el.querySelector('h1 button') as HTMLButtonElement).click();
      await fixture.whenStable();
      const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
      input.value = 'Lost on the way';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await open('FLT-450', 'Token expiry on a cold start');
      late.open();
      await fixture.whenStable();
      expect([
        fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore).issue(),
        text(el.querySelector('h1')),
        el.querySelector('textarea[aria-label="Title"]'),
        TestBed.inject(ToastService).message(),
      ]).toEqual([token, 'Token expiry on a cold start', null, null]);
      vi.restoreAllMocks();
    }
  });
  it('keeps the title being typed when somebody else changed the issue first, and saves it again', async () => {
    const theirs = { ...issue, version: 5, title: 'Piotr was here' };
    const { el, fixture, server } = await render({
      'GET /issues/FLT-449': [ok(issue), ok(theirs)],
      'PATCH /issues/FLT-449': [conflict, ok({ ...theirs, version: 6, title: 'Mine' })],
      'GET /projects/FLT/people': ok([]),
    });
    const store = fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore);
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const input = () => el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Title"]');
    input()!.value = 'Mine';
    input()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    input()!.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect([
      input()?.value,
      store.issue()?.title,
      el.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim() ?? null,
    ]).toEqual([
      'Mine',
      'Piotr was here',
      'This issue changed while you were editing. Your change was not saved.',
    ]);
    input()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      ['PATCH', '/issues/FLT-449', { version: 3, title: 'Mine' }],
      ['PATCH', '/issues/FLT-449', { version: 5, title: 'Mine' }],
    ]);
    expect([input(), el.querySelector('h1 button')?.textContent?.trim()]).toEqual([null, 'Mine']);
  });
  it('saves nothing when the title is left after Escape', async () => {
    const { el, fixture, server } = await render({ 'GET /projects/FLT/people': ok([]) });
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    input.value = 'Something else';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(writes(server)).toEqual([]);
  });
  it('saves the title when the person moves on, and leaves focus where they went', async () => {
    const { el, fixture, server } = await render({
      'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Moved on' }),
      'GET /projects/FLT/people': ok([]),
    });
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    (el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement).value = 'Moved on';
    // Edit labels: the rail's Labels field opens only from it now (wave C decision 10).
    const labels = el.querySelector('button[aria-label="Edit labels"]') as HTMLButtonElement;
    labels.focus();
    await fixture.whenStable();
    expect([writes(server), document.activeElement]).toEqual([
      [['PATCH', '/issues/FLT-449', { version: 3, title: 'Moved on' }]],
      labels,
    ]);
  });
  it('keeps the labels being typed when somebody else changed the issue first, until Escape', async () => {
    const theirs = { ...issue, version: 5, labels: ['x'] };
    const { el, fixture } = await render({
      'GET /issues/FLT-449': [ok(issue), ok(theirs)],
      'PATCH /issues/FLT-449': conflict,
      'GET /projects/FLT/people': ok([]),
    });
    const store = fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore);
    const labels = await editLabels(el, fixture);
    labels.value = 'mine, ours';
    labels.dispatchEvent(new Event('input'));
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    labels.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect([labels.value, store.issue()?.labels]).toEqual(['mine, ours', ['x']]);
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    // Escape closes the field: the chips show the server's labels.
    expect([
      el.querySelector('app-labels-property input'),
      tidy(seen(el.querySelector('app-labels-property'))),
    ]).toEqual([null, 'x']);
  });
  it('saves nothing from a Labels field nobody typed in, and shows the labels a reload brought', async () => {
    // Wave C review blocker: an untouched field must not write back the labels it opened with over somebody else's.
    const theirs = { ...issue, version: 5, labels: ['auth', 'tablet', 'sso'] };
    const held = gate();
    const { el, fixture, server } = await render(
      {
        'GET /issues/FLT-449': [ok(issue), ok(theirs)],
        'PATCH /issues/FLT-449': conflict,
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'PATCH /issues/FLT-449': held.promise } },
    );
    [...el.querySelectorAll('dt')]
      .find((dt) => dt.textContent?.trim() === 'Priority')
      ?.nextElementSibling?.querySelector('button')
      ?.click();
    await fixture.whenStable();
    options()[3]?.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button[aria-label="Edit labels"]')?.click();
    fixture.detectChanges();
    const labels = () => el.querySelector<HTMLInputElement>('app-labels-property input');
    const before = labels()?.value;
    held.open();
    await fixture.whenStable();
    const shown = labels()?.value;
    labels()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect([before, shown, labels(), writes(server)]).toEqual([
      'auth, tablet',
      'auth, tablet, sso',
      null,
      [['PATCH', '/issues/FLT-449', { version: 3, priority: 'low' }]],
    ]);
  });
  it('puts focus in the Labels field when it opens, back on Edit labels after Enter or Escape, and leaves it after the field is left', async () => {
    const { el, fixture } = await render({
      'PATCH /issues/FLT-449': [
        ok({ ...issue, version: 4, labels: ['auth', 'sso'] }),
        ok({ ...issue, version: 5, labels: ['auth', 'ux'] }),
      ],
      'GET /projects/FLT/people': ok([]),
    });
    const edit = () => el.querySelector<HTMLButtonElement>('button[aria-label="Edit labels"]');
    const where: unknown[] = [];
    let labels = await editLabels(el, fixture);
    where.push(document.activeElement === labels);
    labels.value = 'auth, sso';
    labels.dispatchEvent(new Event('input'));
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    where.push(document.activeElement === edit());
    labels = await editLabels(el, fixture);
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    where.push(document.activeElement === edit());
    labels = await editLabels(el, fixture);
    labels.value = 'auth, ux';
    labels.dispatchEvent(new Event('input'));
    const title = el.querySelector<HTMLButtonElement>('h1 button');
    title?.focus();
    labels.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    where.push(document.activeElement === title, el.querySelector('app-labels-property input'));
    expect(where).toEqual([true, true, true, true, null]);
  });
  it('says the labels error politely when Enter is pressed in the field, which already has focus', async () => {
    const { el, fixture, server } = await render({ 'GET /projects/FLT/people': ok([]) });
    const labels = await editLabels(el, fixture);
    labels.focus();
    labels.value = Array.from({ length: 21 }, (_, i) => `l${i}`).join(', ');
    labels.dispatchEvent(new Event('input'));
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS));
    expect([
      document.activeElement === labels,
      document.getElementById('wl-announcer')?.textContent,
      writes(server),
    ]).toEqual([true, 'Up to 20 labels, each at most 50 characters.', []]);
  });
  it('says what is wrong with too many or too long labels, and sends nothing', async () => {
    const { el, fixture, server } = await render({ 'GET /projects/FLT/people': ok([]) });
    const labels = await editLabels(el, fixture);
    // The form field's error line, which the field's description names; it is no live region (wave C decision 10): focus on the field says it.
    const said = () =>
      (labels.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => el.querySelector(`#${id}`))
        .find((line) => line?.classList.contains('wl-error'));
    expect([said(), el.querySelector('app-labels-property [aria-live]')]).toEqual([
      undefined,
      null,
    ]);
    for (const typed of [
      Array.from({ length: 21 }, (_, i) => `l${i}`).join(', '),
      'x'.repeat(51),
    ]) {
      el.querySelector<HTMLButtonElement>('h1 button')?.focus();
      labels.value = typed;
      labels.dispatchEvent(new Event('input'));
      labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await fixture.whenStable();
      expect([
        said()?.textContent?.trim(),
        labels.getAttribute('aria-invalid'),
        document.activeElement,
        labels.value,
      ]).toEqual(['Up to 20 labels, each at most 50 characters.', 'true', labels, typed]);
      labels.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect([said()?.textContent?.trim(), labels.getAttribute('aria-invalid')]).toEqual([
        undefined,
        null,
      ]);
    }
    expect(writes(server)).toEqual([]);
  });
  it('moves once however often Move is pressed', async () => {
    const { el, fixture, server } = await render({
      'POST /issues/FLT-449/transition': ok({
        ...issue,
        version: 4,
        status: status('In progress'),
      }),
      'GET /projects/FLT/people': ok([]),
    });
    await pick(el, 'In progress');
    const move = panelButton(el, 'Move');
    move.click();
    move.click();
    await fixture.whenStable();
    expect([writes(server).length, el.querySelector('app-move-panel')]).toEqual([1, null]);
  });
  it('starts a fresh panel when another status is picked, and a late answer leaves it open', async () => {
    const late = gate();
    const { el, fixture, server } = await render(
      {
        'POST /issues/FLT-449/transition': ok({ ...issue, version: 4, status: status('Closed') }),
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'POST /issues/FLT-449/transition': late.promise } },
    );
    await pick(el, 'Closed');
    el.querySelector<HTMLInputElement>('app-move-panel input[value="Duplicate"]')?.click();
    panelButton(el, 'Move').click();
    await pick(el, 'Done');
    expect([
      el.querySelector('app-move-panel h2')?.textContent?.trim(),
      document.activeElement,
    ]).toEqual(['Move to Done', el.querySelector('app-move-panel textarea')]);
    late.open();
    await fixture.whenStable();
    expect(el.querySelector('app-move-panel h2')?.textContent?.trim()).toBe('Move to Done');
    panelButton(el, 'Move').click();
    await fixture.whenStable();
    expect(writes(server).map(([, , body]) => body)).toEqual([
      { version: 3, toStatusId: status('Closed').id, resolution: 'Duplicate' },
      { version: 4, toStatusId: status('Done').id },
    ]);
  });
  it('closes the panel and shows the issue as it is when the move is no longer possible', async () => {
    const now = { ...issue, version: 5, transitions: [] };
    const { el, fixture, text } = await render({
      'GET /issues/FLT-449': [ok(issue), ok(now)],
      'POST /issues/FLT-449/transition': {
        status: 422,
        body: { statusCode: 422, code: 'transition_not_allowed', message: 'No.' },
      },
      'GET /projects/FLT/people': ok([]),
    });
    await pick(el, 'In progress');
    panelButton(el, 'Move').click();
    await fixture.whenStable();
    expect([
      el.querySelector('app-move-panel'),
      text(el.querySelector('dd')),
      TestBed.inject(ToastService).message(),
    ]).toEqual([null, 'To do', 'This move is no longer possible. The issue was updated.']);
  });
  it('closes the description on Escape keeping nothing when nothing was typed, focus on Edit', async () => {
    const { el, fixture, text } = await render({ 'GET /projects/FLT/people': ok([]) });
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Edit')?.click();
    await fixture.whenStable();
    el.querySelector('textarea')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect([
      el.querySelector('textarea'),
      text(document.activeElement),
      el.querySelector('app-description-card .kept'),
      keptText(),
    ]).toEqual([null, 'Edit', null, null]);
  });
  it('keeps the description draft on Escape with "Draft kept" beside Edit, said once; Edit brings it back, Cancel throws it away', async () => {
    const { el, fixture, text } = await render({ 'GET /projects/FLT/people': ok([]) });
    const button = (name: string) =>
      [...el.querySelectorAll('button')].find((each) => text(each) === name);
    const region = () => document.getElementById('wl-announcer')?.textContent ?? '';
    button('Edit')?.click();
    await fixture.whenStable();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    area.value = 'Half a thought';
    area.dispatchEvent(new Event('input'));
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    const head = el.querySelector('app-description-card .head')!;
    expect([
      el.querySelector('textarea'),
      text(document.activeElement),
      text(head.querySelector('.kept')),
      head.querySelector('.kept')?.nextElementSibling === button('Edit'),
      keptText(),
    ]).toEqual([null, 'Edit', 'Draft kept', true, 'Half a thought']);
    await vi.waitFor(() => expect(region()).toBe('The draft is kept. Edit brings it back.'));
    button('Edit')?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('textarea')?.value,
      text(el.querySelector('app-editor-foot .restored')),
      el.querySelector('app-description-card .kept'),
    ]).toEqual(['Half a thought', 'Restored what you were writing.', null]);
    await vi.waitFor(() => expect(region()).toBe('Restored what you were writing.'));
    button('Cancel')?.click();
    await fixture.whenStable();
    expect([
      el.querySelector('textarea'),
      el.querySelector('app-description-card .kept'),
      keptText(),
      text(document.activeElement),
    ]).toEqual([null, null, null, 'Edit']);
  });
  it('shows "Draft kept" for a draft Escape closed on the next visit, without opening the editor', async () => {
    keepDraft(
      ANNA.user.id,
      'FLT-449',
      JSON.stringify({ markdown: 'Half', baseline: '', version: 3, closed: true }),
    );
    const { el, text } = await render({ 'GET /projects/FLT/people': ok([]) });
    expect([
      el.querySelector('textarea'),
      text(el.querySelector('app-description-card .kept')),
    ]).toEqual([null, 'Draft kept']);
  });
  it('keeps the conflict banner while a refused draft is still open', async () => {
    const { el, fixture, text } = await render({
      'GET /issues/FLT-449': [ok(issue), ok({ ...issue, version: 5 })],
      'PATCH /issues/FLT-449': [conflict, ok({ ...issue, version: 6, priority: 'low' })],
      'GET /projects/FLT/people': ok([]),
    });
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Edit')?.click();
    await fixture.whenStable();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    area.value = 'Mine';
    area.dispatchEvent(new Event('input'));
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Save')?.click();
    await fixture.whenStable();
    const row = [...el.querySelectorAll('dt')].find((dt) => text(dt) === 'Priority');
    row?.nextElementSibling?.querySelector('button')?.click();
    await fixture.whenStable();
    options()[3]?.click(); // the rail's pickers are listboxes (wave C decision 4)
    await fixture.whenStable();
    expect([
      el.querySelector('textarea')?.value,
      el.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim() ?? null,
    ]).toEqual(['Mine', 'This issue changed while you were editing. Your change was not saved.']);
  });
  it('plans the issue from the Sprint row, keeps its place in the order, and says the move in the activity', async () => {
    const moved: ChangeItem = {
      ...titled,
      requestId: '019aa0c0-0000-7000-8000-000000000620',
      changes: [
        {
          kind: 'field_changed',
          field: 'sprint',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: 'Sprint 15',
        },
      ],
    };
    const { el, fixture, server, lines } = await render({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /projects/FLT/people': ok([]),
      'POST /projects/FLT/order': ok({
        issues: [{ key: 'FLT-449', sprint: { number: 15, name: 'Sprint 15' }, parent: null }],
      }),
      'GET /issues/FLT-449/activity': [
        ok({ items: [titled], nextCursor: 'c1' }),
        ok({ items: [moved, titled], nextCursor: 'c1' }),
      ],
    });
    const trigger = () =>
      [...el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Sprint')
        ?.nextElementSibling?.querySelector('button');
    const before = nameOf(trigger()!);
    trigger()?.click();
    await fixture.whenStable();
    options()[2]?.click(); // Sprint 15
    await fixture.whenStable();
    expect([
      before,
      nameOf(trigger()!),
      callsBut(server.calls, 'seen')
        .filter((call) => call.method === 'POST')
        .map((call) => call.body),
      lines()[0],
      TestBed.inject(ToastService).message(),
    ]).toEqual([
      'Sprint: Backlog',
      'Sprint: Sprint 15',
      [{ keys: ['FLT-449'], sprint: 15 }],
      'moved this to Sprint 15',
      null,
    ]);
  });
  it('puts the sprint back and says so when a plan is refused', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /projects/FLT/people': ok([]),
      'POST /projects/FLT/order': { status: 500, body: '' },
    });
    const trigger = () =>
      [...el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Sprint')
        ?.nextElementSibling?.querySelector('button');
    trigger()?.click();
    await fixture.whenStable();
    options()[1]?.click(); // Sprint 14 · active
    await fixture.whenStable();
    expect([nameOf(trigger()!), TestBed.inject(ToastService).message()]).toEqual([
      'Sprint: Backlog',
      'Your change was not saved. Try again.',
    ]);
  });
  it("says the server's sentence when the project turned sprints off meanwhile, and the Sprint row goes (sprints switch review M3)", async () => {
    const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
    const { el, fixture } = await render({
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, sprints: false })],
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /projects/FLT/people': ok([]),
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprints_off', message: said },
      },
    });
    const row = () =>
      [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === 'Sprint');
    row()?.nextElementSibling?.querySelector('button')?.click();
    await fixture.whenStable();
    options()[2]?.click(); // Sprint 15
    await fixture.whenStable();
    await vi.waitFor(() => expect(TestBed.inject(ToastService).message()).toBe(said));
    await vi.waitFor(() => expect(row()).toBeUndefined());
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
  });
  describe('the Parent row (epics design, "The web: the Parent row")', () => {
    const MOVE = '019aa0c0-0000-7000-8000-000000000630';
    const parentRoutes = (extra: Record<string, Reply | readonly Reply[]> = {}) => ({
      'GET /projects/FLT/sprints': ok(SPRINTS),
      'GET /projects/FLT/people': ok([]),
      'GET /projects/FLT/epics?limit=100': ok(EPICS),
      'POST /projects/FLT/order': ok({
        issues: [{ key: 'FLT-449', sprint: null, parent: OFFLINE }],
        move: MOVE,
      }),
      ...extra,
    });
    const trigger = (el: HTMLElement) =>
      [...el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Parent')
        ?.nextElementSibling?.querySelector('button');

    it('puts the issue in an epic with a toast whose Undo puts it back', async () => {
      const { el, fixture, server } = await render(
        parentRoutes({
          'POST /projects/FLT/undo': ok({
            key: 'FLT-449',
            status: status('To do'),
            resolution: null,
            lastChange: null,
            sprint: null,
            parent: null,
            version: issue.version,
          }),
        }),
      );
      trigger(el)?.click();
      await fixture.whenStable();
      options()[1]?.click(); // FLT-180
      await fixture.whenStable();
      const toasts = TestBed.inject(ToastService);
      const after = [nameOf(trigger(el)!), toasts.message(), toasts.current()?.action?.label];
      toasts.current()?.action?.run();
      await fixture.whenStable();
      expect([
        ...after,
        nameOf(trigger(el)!),
        callsBut(server.calls, 'seen')
          .filter((call) => call.method === 'POST')
          .map((call) => call.body),
        toasts.message(),
      ]).toEqual([
        `Parent: FLT-180, ${OFFLINE.title}`,
        `FLT-449 is now in ${OFFLINE.title}.`,
        'Undo',
        'Parent: None',
        [
          { keys: ['FLT-449'], parent: 'FLT-180' },
          { key: 'FLT-449', move: MOVE },
        ],
        'FLT-449 has no epic now.',
      ]);
    });

    it('puts focus on the Parent row after the toast’s Undo, whose button goes with its toast', async () => {
      const { el, fixture } = await render(
        parentRoutes({
          'POST /projects/FLT/undo': ok({
            key: 'FLT-449',
            status: status('To do'),
            resolution: null,
            lastChange: null,
            sprint: null,
            parent: null,
            version: issue.version,
          }),
        }),
      );
      // The app's toast, beside the page (a second fixture takes the first one's root out of the document).
      const shelf = TestBed.createComponent(Toasts);
      document.body.append(el);
      trigger(el)?.click();
      await fixture.whenStable();
      options()[1]?.click(); // FLT-180
      await fixture.whenStable();
      await shelf.whenStable();
      const undo = [...(shelf.nativeElement as HTMLElement).querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Undo',
      );
      undo?.focus();
      const held = document.activeElement === undo;
      undo?.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(trigger(el)));
      expect([held, undo?.isConnected]).toEqual([true, false]);
    });

    it('says why an Undo was refused when the epic is gone', async () => {
      const { el, fixture } = await render(
        parentRoutes({
          'GET /issues/FLT-449': ok({ ...issue, parent: HANDOVER }),
          'POST /projects/FLT/undo': {
            status: 409,
            body: {
              statusCode: 409,
              code: 'epic_gone',
              message: 'FLT-212 was deleted or is no longer an epic.',
            },
          },
        }),
      );
      trigger(el)?.click();
      await fixture.whenStable();
      options()[0]?.click(); // No epic
      await fixture.whenStable();
      const toasts = TestBed.inject(ToastService);
      const said = toasts.message();
      toasts.current()?.action?.run();
      await fixture.whenStable();
      expect([said, toasts.message()]).toEqual([
        'FLT-449 has no epic now.',
        'FLT-449 was not put back: FLT-212 was deleted or is no longer an epic. The issue was loaded again.',
      ]);
    });

    it('puts the epic back and says so when the change is refused', async () => {
      const { el, fixture } = await render(
        parentRoutes({ 'POST /projects/FLT/order': { status: 500, body: '' } }),
      );
      trigger(el)?.click();
      await fixture.whenStable();
      options()[1]?.click();
      await fixture.whenStable();
      expect([nameOf(trigger(el)!), TestBed.inject(ToastService).message()]).toEqual([
        'Parent: None',
        'Your change was not saved. Try again.',
      ]);
    });

    it('says the picked epic is gone when the server refuses it as no epic', async () => {
      const { el, fixture } = await render(
        parentRoutes({
          'POST /projects/FLT/order': {
            status: 422,
            body: {
              statusCode: 422,
              code: 'validation_failed',
              message: 'Some fields are not valid.',
              fields: { parent: 'unknown' },
            },
          },
        }),
      );
      trigger(el)?.click();
      await fixture.whenStable();
      options()[1]?.click(); // FLT-180
      await fixture.whenStable();
      expect([nameOf(trigger(el)!), TestBed.inject(ToastService).message()]).toEqual([
        'Parent: None',
        'FLT-180 was deleted or is no longer an epic. The issue was updated.',
      ]);
    });
  });
  it('keeps the move panel, with its note, when the move is refused', async () => {
    const { el, fixture, server } = await render({
      'POST /issues/FLT-449/transition': { status: 500, body: '' },
      'GET /projects/FLT/people': ok([]),
    });
    el.querySelector<HTMLButtonElement>('#status-button')?.click();
    await fixture.whenStable();
    menuItems()
      .find((item) => item.textContent?.trim() === 'In progress')
      ?.click();
    await fixture.whenStable();
    const note = el.querySelector('app-move-panel textarea') as HTMLTextAreaElement;
    note.value = 'Started.';
    note.dispatchEvent(new Event('input'));
    const move = [...el.querySelectorAll('app-move-panel button')].find(
      (button) => button.textContent?.trim() === 'Move',
    ) as HTMLButtonElement;
    move.click();
    move.click();
    await fixture.whenStable();
    expect([
      writes(server).length,
      el.querySelector<HTMLTextAreaElement>('app-move-panel textarea')?.value,
      el.querySelector('dd')?.textContent?.trim(),
    ]).toEqual([1, 'Started.', 'To do']);
  });
  it('shows no edit or move controls to a Viewer although the session may update issues elsewhere', async () => {
    // Anna's session rules allow updating and moving issues; her role in this project does not.
    const { el } = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
      'GET /projects/FLT/people': ok([]),
    });
    expect([
      el.querySelector('h1 button'),
      el.querySelector('[aria-haspopup="menu"]'),
      el.querySelector('input'),
      el.querySelector('textarea'),
      [...el.querySelectorAll('button')].map((button) => button.textContent?.trim()),
    ]).toEqual([
      null,
      null,
      null,
      null,
      // "Copy branch name" changes nothing: every reader of a delivery project's issue has it (code-and-releases design, "Header").
      [
        'Copy branch name',
        'Everything',
        'Comments',
        'Changes',
        'Show earlier comments and changes',
      ],
    ]);
  });
  it("shows them to a Member of a private project whose session rules are a Member's", async () => {
    // An organisation Member's session carries no right in a private project; the project's role does.
    const member: Me = { ...PIOTR, rules: [{ action: 'read', subject: 'Issue' }] };
    const { el } = await render(
      {
        'GET /projects/FLT': ok({ ...FLEET, visibility: 'private', role: 'Member' }),
        'GET /projects/FLT/people': ok([]),
      },
      { me: member },
    );
    expect([
      el.querySelector('h1 button') !== null,
      // The status menu and the rail's five listboxes (wave C decision 4; Parent, epics design).
      el.querySelectorAll('[aria-haspopup]').length,
    ]).toEqual([true, 6]);
  });
  it('hides the edit controls after a 403 forbidden and says why', async () => {
    const { el, fixture, server } = await render({
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Viewer' })],
      'GET /projects/FLT/people': ok([]),
      'PATCH /issues/FLT-449': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
      },
    });
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    input.value = 'Sign-in loop on tablets';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect([
      TestBed.inject(ToastService).message(),
      el.querySelector('h1')?.textContent?.trim(),
      el.querySelector('h1 button'),
      el.querySelector('[aria-haspopup]'),
      el.querySelector('input'),
      document.activeElement,
      writes(server).length,
    ]).toEqual([
      'You can no longer change issues in this project.',
      issue.title,
      null,
      null,
      null,
      el.querySelector('h1'),
      1,
    ]);
  });
  describe('after a 403 forbidden', () => {
    afterEach(() => sessionStorage.clear());
    const lowered = (projectAfter: Reply = ok({ ...FLEET, role: 'Viewer' })) =>
      render({
        'GET /projects/FLT': [ok(FLEET), projectAfter],
        'GET /projects/FLT/people': ok([]),
        'PATCH /issues/FLT-449': {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
        },
      });
    const cardButtons = (el: HTMLElement) =>
      [...el.querySelectorAll('app-description-card button')].map((b) => tidy(spoken(b)));
    const pickPriority = async (el: HTMLElement, fixture: { whenStable: () => Promise<void> }) => {
      [...el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Priority')
        ?.nextElementSibling?.querySelector('button')
        ?.click();
      await fixture.whenStable();
      options()[3]?.click(); // the rail's pickers are listboxes (wave C decision 4)
      await fixture.whenStable();
    };
    const writeDescription = async (
      el: HTMLElement,
      fixture: { whenStable: () => Promise<void> },
      typed: string,
    ) => {
      el.querySelector<HTMLButtonElement>('#description-edit')?.click();
      await fixture.whenStable();
      const area = el.querySelector('textarea') as HTMLTextAreaElement;
      area.value = typed;
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    it('keeps the description being written on screen, read-only and with no Save, and Close keeps the draft', async () => {
      const { el, fixture, server } = await lowered();
      await writeDescription(el, fixture, 'Two sentences. Both kept.');
      [...el.querySelectorAll('app-description-card button')]
        .find((b) => tidy(spoken(b)) === 'Save')
        ?.dispatchEvent(new MouseEvent('click'));
      await fixture.whenStable();
      const area = el.querySelector<HTMLTextAreaElement>('textarea');
      expect([
        area?.value,
        area?.readOnly,
        cardButtons(el),
        writes(server).length,
        TestBed.inject(ToastService).message(),
        document.activeElement,
      ]).toEqual([
        'Two sentences. Both kept.',
        true,
        ['Close'],
        1,
        'You can no longer change issues in this project.',
        // Focus that was not in a control that went stays where it was (here the text, now read-only).
        area,
      ]);
      area?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();
      expect([el.querySelector('textarea'), keptText(), document.activeElement]).toEqual([
        null,
        'Two sentences. Both kept.',
        el.querySelector('h1'),
      ]);
    });
    it('takes Save away from a description being written when a rail change is refused, so nothing is sent twice', async () => {
      const { el, fixture, server } = await lowered();
      await writeDescription(el, fixture, 'Half a thought');
      await pickPriority(el, fixture);
      expect([
        el.querySelector<HTMLTextAreaElement>('textarea')?.value,
        cardButtons(el),
        writes(server).length,
      ]).toEqual(['Half a thought', ['Close'], 1]);
      [...el.querySelectorAll('app-description-card button')]
        .find((b) => b.textContent?.trim() === 'Close')
        ?.dispatchEvent(new MouseEvent('click'));
      await fixture.whenStable();
      expect([el.querySelector('textarea'), keptText()]).toEqual([null, 'Half a thought']);
    });
    it('closes an open move panel when a rail change is refused', async () => {
      const { el, fixture, server } = await lowered();
      await pick(el, 'In progress');
      await pickPriority(el, fixture);
      expect([el.querySelector('app-move-panel'), writes(server).length]).toEqual([null, 1]);
    });
    it('keeps Save when the project could not be read again, as the rail keeps its controls', async () => {
      const { el, fixture } = await lowered(failure);
      await writeDescription(el, fixture, 'Still mine');
      await pickPriority(el, fixture);
      expect([
        el.querySelector<HTMLTextAreaElement>('textarea')?.readOnly,
        cardButtons(el),
      ]).toEqual([false, ['Cancel', 'Save']]);
    });
  });
  it('leaves out a page of earlier changes asked for before a save reloaded the activity', async () => {
    const late = gate();
    const { el, fixture, text, lines, earlier } = await render(
      {
        'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Sign-in loop on tablets' }),
        'GET /projects/FLT/people': ok([]),
      },
      { held: { 'GET /issues/FLT-449/activity?cursor=c1': late.promise } },
    );
    earlier()?.click();
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(el.querySelector('textarea[aria-label="Title"]')).not.toBeNull());
    const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    input.value = 'Sign-in loop on tablets';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(text(el.querySelector('h1'))).toBe('Sign-in loop on tablets'));
    late.open();
    await fixture.whenStable();
    expect(lines()).toEqual([
      'changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”',
    ]);
  });
});

// Epics plan task 4.1: an epic's own page gathers its issues in a lazily loaded section; a standard issue's page never asks for it.
describe('IssuePage, an epic', () => {
  afterEach(() => vi.restoreAllMocks());
  const epic = fleetIssue({
    title: 'Driver app works offline in tunnels and car parks',
    type: FLEET.types[2]!,
    epicColor: 'violet',
    children: { todo: 1, inProgress: 0, done: 1 },
  });
  const kids = 'GET /projects/FLT/issues?epic=FLT-449&limit=100';

  it('puts "Issues in this epic" between the description and the linked issues, and the share after the status', async () => {
    const { el } = await render({
      'GET /issues/FLT-449': ok(epic),
      'GET /projects/FLT/sprints': ok(SPRINTS),
      [kids]: ok({ items: [], nextCursor: null }),
    });
    await vi.waitFor(() => expect(el.querySelector('app-epic-section h2')).not.toBeNull());
    expect(
      [...el.querySelector('.body')!.children].map((part) => part.tagName.toLowerCase()),
    ).toEqual([
      'app-description-card',
      'app-epic-section',
      'app-links-section',
      'app-activity-section',
    ]);
    // Hidden from screen readers (the share's role="img" says it): read as drawn.
    expect(el.querySelector('app-issue-header .share')?.getAttribute('aria-label')).toBe(
      '50% done, 0% in progress',
    );
  });

  it('moves the header’s share when the section creates an issue in the epic', async () => {
    const made = fleetIssue({ key: 'FLT-500', title: 'Retry photos on a weak signal' });
    const { el, fixture } = await render({
      'GET /issues/FLT-449': ok(epic),
      'GET /projects/FLT/sprints': ok(SPRINTS),
      [kids]: ok({ items: [], nextCursor: null }),
      'POST /projects/FLT/issues': { status: 201, body: made },
    });
    await vi.waitFor(() =>
      expect(el.querySelector('app-epic-section .adder input')).not.toBeNull(),
    );
    const input = el.querySelector<HTMLInputElement>('app-epic-section .adder input')!;
    input.value = 'Retry photos on a weak signal';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() =>
      expect(el.querySelector('app-issue-header .share')?.getAttribute('aria-label')).toBe(
        '33% done, 0% in progress',
      ),
    );
    await fixture.whenStable();
  });

  it('changes the colour from the Colour row at once, saved by PATCH with the version; a refusal puts it back', async () => {
    let release = () => undefined as void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const { el, fixture, server } = await render(
      {
        'GET /issues/FLT-449': ok(epic),
        'GET /projects/FLT/sprints': ok(SPRINTS),
        [kids]: ok({ items: [], nextCursor: null }),
        'PATCH /issues/FLT-449': [
          ok({ ...epic, epicColor: 'moss', version: epic.version + 1 }),
          { status: 403, body: { statusCode: 403, code: 'forbidden', message: 'No.' } },
        ],
      },
      { held: { 'PATCH /issues/FLT-449': hold } },
    );
    const swatch = () =>
      el.querySelector('app-colour-property app-epic-tag')?.getAttribute('data-color');
    const trigger = () => el.querySelector<HTMLButtonElement>('app-colour-property button')!;
    trigger().click();
    await fixture.whenStable();
    options()[4]?.click(); // Moss
    // Shown while the save is still held.
    await vi.waitFor(() => expect(swatch()).toBe('moss'));
    const answeredBefore = server.calls.filter((call) => call.method === 'PATCH').length;
    release();
    await vi.waitFor(() =>
      expect(
        fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore).issue()
          ?.version,
      ).toBe(epic.version + 1),
    );
    trigger().click();
    await fixture.whenStable();
    options()[0]?.click(); // Indigo, refused
    await vi.waitFor(() =>
      expect(TestBed.inject(ToastService).message()).toBe(
        'You can no longer change issues in this project.',
      ),
    );
    await fixture.whenStable();
    expect([
      answeredBefore,
      server.calls.filter((call) => call.method === 'PATCH').map((call) => call.body),
      swatch(),
    ]).toEqual([
      0,
      [
        { version: epic.version, epicColor: 'moss' },
        { version: epic.version + 1, epicColor: 'indigo' },
      ],
      'moss',
    ]);
  });

  it('a standard issue’s page has no epic section and asks for none of it', async () => {
    const { el, server } = await render();
    expect(el.querySelector('app-epic-section')).toBeNull();
    expect(server.calls.some((call) => call.path.includes('epic='))).toBe(false);
  });
});

describe('IssuePage, for screen readers', () => {
  afterEach(() => vi.restoreAllMocks());
  it('names each button of the rail after its field and value', async () => {
    const names = (el: HTMLElement) => [...el.querySelectorAll('aside button')].map(nameOf);
    expect(names((await render({ 'GET /projects/FLT/people': ok([]) })).el)).toEqual([
      'Assignee: Piotr',
      'Type: Bug',
      'Priority: High',
      'Size: Medium',
      'Parent: None',
      'Edit labels',
    ]);
    TestBed.resetTestingModule();
    const empty = await render({
      'GET /issues/FLT-449': ok({ ...issue, assignee: null, size: null }),
      'GET /projects/FLT/people': ok([]),
    });
    expect(names(empty.el)).toEqual([
      'Assignee: Unassigned',
      'Type: Bug',
      'Priority: High',
      'Size: None',
      'Parent: None',
      'Edit labels',
    ]);
  });
});

describe('IssuePage, its layout', () => {
  afterEach(() => vi.restoreAllMocks());
  it('puts Details right after the header in the page’s order', async () => {
    const { el } = await render({ 'GET /projects/FLT/people': ok([]) });
    // The page's h1, not one a description's Markdown draws (that one is the description card's question).
    const order = [
      ...el.querySelectorAll(
        'app-issue-header h1, aside, app-description-card, app-activity-section',
      ),
    ];
    expect(order.map((node) => node.tagName.toLowerCase())).toEqual([
      'h1',
      'aside',
      'app-description-card',
      'app-activity-section',
    ]);
  });
  it('puts focus on the heading when a move leaves no move from the new status', async () => {
    const closed = status('Closed');
    const { el, fixture } = await render({
      'POST /issues/FLT-449/transition': ok({
        ...issue,
        version: 4,
        status: closed,
        resolution: 'Duplicate',
        transitions: [],
      }),
      'GET /projects/FLT/people': ok([]),
    });
    await pick(el, 'Closed');
    el.querySelector<HTMLInputElement>('app-move-panel input[value="Duplicate"]')?.click();
    panelButton(el, 'Move').click();
    await fixture.whenStable();
    expect([el.querySelector('#status-button'), document.activeElement]).toEqual([
      null,
      el.querySelector('h1'),
    ]);
  });
  /** Every h1 of the page, the description's included: its Markdown `# Steps` is an h3 under the card's h2 (wave C Task 8). */
  const pageHeadings = (el: HTMLElement) => el.querySelectorAll('h1').length;
  it('keeps one h1 in every state', async () => {
    const states: Record<string, Reply> = {
      ready: ok(issue),
      missing: {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      },
      failed: failure,
    };
    const counts: number[] = [];
    for (const reply of Object.values(states)) {
      TestBed.resetTestingModule();
      const { el } = await render({ 'GET /issues/FLT-449': reply });
      counts.push(pageHeadings(el));
      vi.restoreAllMocks();
    }
    TestBed.resetTestingModule();
    const loading = await render(
      {},
      { held: { 'GET /issues/FLT-449': gate().promise }, settle: false },
    );
    counts.push(pageHeadings(loading.el));
    expect(counts).toEqual([1, 1, 1, 1]);
  });
});

describe('IssuePage, its states', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows the issue’s skeleton while loading, hidden from screen readers, with the status sentence', async () => {
    const late = gate();
    const { el, fixture, text } = await render(
      {},
      { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
    );
    const skeleton = el.querySelector('app-issue-skeleton');
    const status = el.querySelector('[role="status"]');
    expect([
      skeleton?.closest('[aria-hidden="true"]') !== null,
      skeleton?.querySelectorAll('.wl-skeleton').length ? 'drawn' : 'empty',
      text(status),
      status?.classList.contains('tw:sr-only'),
    ]).toEqual([true, 'drawn', 'Loading the issue…', true]);
    late.open();
    await fixture.whenStable();
    expect(el.querySelector('app-issue-skeleton')).toBeNull();
  });
  it('shows the failed issue in the quiet frame, and the missing one as every page does: the heading where the title stands', async () => {
    const frames: string[] = [];
    for (const reply of [
      failure,
      {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      },
    ]) {
      TestBed.resetTestingModule();
      const { el, text } = await render({ 'GET /issues/FLT-449': reply });
      const frame = el.querySelector('app-page-state .frame') ?? el.querySelector('app-page-state');
      frames.push(
        [...(frame?.children ?? [])]
          .map((part) => text(part))
          .filter(Boolean)
          .join(' | '),
      );
      vi.restoreAllMocks();
    }
    expect(frames).toEqual([
      'The issue could not be loaded. | Try again',
      'Issue not found | There is no issue with this key, or you cannot see it.Issues in Fleet',
    ]);
  });
  it('leads a missing issue back to its project when the key names one the person sees, and to all projects otherwise, where it also says whom to ask: the same for a hidden project and one that does not exist', async () => {
    const gone: Reply = {
      status: 404,
      body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
    };
    const ways: (string | null | undefined)[][] = [];
    for (const project of [ok(FLEET), { status: 404, body: '' }]) {
      TestBed.resetTestingModule();
      const { el, text } = await render({
        'GET /issues/FLT-449': gone,
        'GET /projects/FLT': project,
      });
      const link = el.querySelector('app-page-state a');
      ways.push([
        text(el.querySelector('app-page-state .wl-lead')),
        text(link),
        link?.getAttribute('href'),
      ]);
      vi.restoreAllMocks();
    }
    const said = 'There is no issue with this key, or you cannot see it.';
    // A member of the project is not told to ask to be added to it (review 2026-12-18).
    expect(ways).toEqual([
      [said, 'Issues in Fleet', '/projects/FLT/issues'],
      [
        `${said} If someone sent you this link, ask them to add you to its project.`,
        'All projects',
        '/',
      ],
    ]);
  });
  it('fades the issue in only when its skeleton came into sight, so a quick load arrives with the page', async () => {
    const arrived: (boolean | undefined)[] = [];
    for (const animation of [null, 'wl-shimmer', 'wl-fade-in']) {
      TestBed.resetTestingModule();
      const late = gate();
      const { el, fixture } = await render(
        {},
        { held: { 'GET /issues/FLT-449': late.promise }, settle: false },
      );
      // The skeleton's blocks start their delayed fade once --delay-busy has passed; the shimmer runs from the start.
      if (animation)
        el.querySelector('app-issue-skeleton .wl-skeleton')?.dispatchEvent(
          Object.assign(new Event('animationstart', { bubbles: true }), {
            animationName: animation,
          }),
        );
      late.open();
      await fixture.whenStable();
      arrived.push(el.querySelector('.layout')?.classList.contains('arrived'));
      vi.restoreAllMocks();
    }
    expect(arrived).toEqual([false, false, true]);
  });
  it('shows the read-only page without a single control for a person who may not change issues', async () => {
    const { el } = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }),
      'GET /projects/FLT/people': ok([]),
    });
    expect([
      // "Copy branch name" changes nothing, so a reader has it too (code-and-releases design, "Header").
      el.querySelectorAll(
        'aside button, app-description-card button, app-issue-header button:not(.copies button)',
      ).length,
      el.querySelector('app-status-control app-status-label')?.textContent?.trim(),
      el.querySelector('app-conflict-banner'),
    ]).toEqual([0, 'To do', null]);
  });
});

describe('IssuePage, an archived project', () => {
  afterEach(() => vi.restoreAllMocks());
  const ARCHIVED = '2026-11-13T10:00:00.000Z';
  it('shows the archived banner and no edit controls on an issue of an archived project', async () => {
    const { el } = await render({
      'GET /projects/FLT': ok({ ...FLEET, archivedAt: ARCHIVED }),
      'GET /projects/FLT/people': ok([]),
    });
    const banner = el.querySelector('app-banner [role="status"]');
    expect([
      banner?.querySelector('.words')?.textContent?.replace(/\s+/g, ' ').trim(),
      banner?.querySelector('a')?.textContent?.trim(),
      banner?.querySelector('a')?.getAttribute('href'),
      // "Copy branch name" changes nothing, so it stays on an archived project (code-and-releases design, "Header").
      el.querySelectorAll(
        'aside button, app-description-card button, app-issue-header button:not(.copies button)',
      ).length,
    ]).toEqual([
      'Fleet is archived. It is read-only.',
      'Unarchive in settings',
      '/projects/FLT/settings',
      0,
    ]);
    // Above the key line, in the header's column (frame 08).
    expect(banner?.closest('.head')?.querySelector('app-issue-header')).not.toBeNull();
  });
  it('says the sentence alone to a Member', async () => {
    const { el } = await render({
      'GET /projects/FLT': ok({ ...FLEET, role: 'Member', archivedAt: ARCHIVED }),
      'GET /projects/FLT/people': ok([]),
    });
    expect(el.querySelector('app-banner a')).toBeNull();
    expect(el.querySelector('h1 button')).toBeNull();
  });
  it('reads the issue and its project again, read-only, and says so when a save lost the race with archiving', async () => {
    const { el, fixture } = await render({
      'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, archivedAt: ARCHIVED })],
      'GET /projects/FLT/people': ok([]),
      'PATCH /issues/FLT-449': {
        status: 409,
        body: { statusCode: 409, code: 'project_archived', message: 'This project is archived.' },
      },
    });
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    input.value = 'Sign-in loop on tablets';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect([
      TestBed.inject(ToastService).message(),
      el.querySelector('h1')?.textContent?.trim(),
      el.querySelector('h1 button'),
      !!el.querySelector('app-banner'),
      document.activeElement,
    ]).toEqual(['This project is archived.', issue.title, null, true, el.querySelector('h1')]);
  });
});

describe('IssuePage, custom fields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });
  const withCustomer = { ...FLEET, fields: [CUSTOMER, DUE] };
  const valued = fleetIssue({
    ...issue,
    customValues: { [CUSTOMER.id]: CUSTOMER.options[0]!.id, [DUE.id]: '2026-12-12' },
  });
  const clearCustomer = async (el: HTMLElement, fixture: { whenStable: () => Promise<void> }) => {
    const row = [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === 'Customer');
    row?.nextElementSibling?.querySelector('button')?.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
      .find((option) => option.querySelector('.tw\\:sr-only')?.textContent?.trim() === 'Clear')
      ?.click();
    await fixture.whenStable();
  };
  it('says what to do under the row after a refused save, puts the value back and focuses its control', async () => {
    const { el, fixture, server } = await render({
      'GET /issues/FLT-449': ok(valued),
      'GET /projects/FLT': ok(withCustomer),
      'GET /projects/FLT/people': ok([]),
      'PATCH /issues/FLT-449': {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Refused.',
          fields: { [`customValues.${CUSTOMER.id}`]: 'required' },
        },
      },
    });
    await clearCustomer(el, fixture);
    await fixture.whenStable();
    expect(writes(server).at(-1)).toEqual([
      'PATCH',
      '/issues/FLT-449',
      { version: valued.version, customValues: { [CUSTOMER.id]: null } },
    ]);
    const row = [...el.querySelectorAll('dl > div')].find(
      (div) => div.querySelector('dt')?.textContent?.trim() === 'Customer',
    );
    const line = row?.querySelector('.wl-error');
    expect([
      line?.textContent?.trim(),
      row?.querySelector('button[aria-haspopup="listbox"] .tw\\:sr-only')?.textContent?.trim(),
      document.activeElement?.getAttribute('aria-describedby')?.includes(line?.id ?? '-'),
      TestBed.inject(ToastService).message(),
    ]).toEqual(['Choose a value for Customer; it is required.', 'Northwind', true, null]);
  });
  it('words a custom date change in the activity as the rail shows the date', async () => {
    const dated: ChangeItem = {
      ...titled,
      changes: [
        {
          kind: 'field_changed',
          field: DUE.id,
          oldId: null,
          newId: null,
          oldDisplay: '2026-12-12',
          newDisplay: '2026-12-19',
          fieldName: 'Due',
        },
      ],
    };
    const { el } = await render({
      'GET /issues/FLT-449': ok(valued),
      'GET /projects/FLT': ok(withCustomer),
      'GET /projects/FLT/people': ok([]),
      'GET /issues/FLT-449/activity': ok({ items: [dated], nextCursor: null }),
    });
    expect(
      el.querySelector('app-activity-list .line')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('changed Due from 12 Dec 2026 to 19 Dec 2026');
  });
  it('reads the project again when a field went away meanwhile, and says so', async () => {
    const { el, fixture } = await render({
      'GET /issues/FLT-449': [ok(valued), ok(valued)],
      'GET /projects/FLT': [ok(withCustomer), ok({ ...FLEET, fields: [DUE] })],
      'GET /projects/FLT/people': ok([]),
      'PATCH /issues/FLT-449': {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Refused.',
          fields: { [`customValues.${CUSTOMER.id}`]: 'unknown' },
        },
      },
    });
    await clearCustomer(el, fixture);
    await fixture.whenStable();
    expect([
      [...el.querySelectorAll('dt')].map((dt) => dt.textContent?.trim()).includes('Customer'),
      TestBed.inject(ToastService).message(),
    ]).toEqual([false, 'Customer is no longer set on this issue. The issue was read again.']);
  });
});

describe('IssuePage, the conflict banner', () => {
  afterEach(() => vi.restoreAllMocks());
  const CONFLICT = 'This issue changed while you were editing. Your change was not saved.';
  async function refusedTitle() {
    const theirs = { ...issue, version: 5, title: 'Piotr was here' };
    const page = await render({
      'GET /issues/FLT-449': [ok(issue), ok(theirs)],
      'PATCH /issues/FLT-449': [conflict, ok({ ...theirs, version: 6, title: 'Mine' })],
      'GET /projects/FLT/people': ok([]),
    });
    const { el, fixture } = page;
    (el.querySelector('h1 button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const input = el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
    input.value = 'Mine';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    const banner = () => el.querySelector('app-conflict-banner [role="alert"]');
    return {
      ...page,
      banner,
      input: () => el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Title"]'),
    };
  }
  it('says a conflict in a banner above the header instead of a toast, with the refused draft still open', async () => {
    const { el, banner, input, text } = await refusedTitle();
    const header = el.querySelector('.head app-page-header');
    expect([
      text(banner()),
      // Under the crumb strip, above the issue's header.
      [header?.querySelector('.crumb > *'), header?.querySelector('.text > [heading] > *')].map(
        (child) => child?.tagName.toLowerCase(),
      ),
      input()?.value,
      TestBed.inject(ToastService).message(),
    ]).toEqual([CONFLICT, ['nav', 'app-conflict-banner'], 'Mine', null]);
  });
  it('takes the banner away once the refused draft is saved or closed', async () => {
    const saved = await refusedTitle();
    saved.input()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await saved.fixture.whenStable();
    const afterSave = saved.banner();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const closed = await refusedTitle();
    closed.input()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await closed.fixture.whenStable();
    expect([afterSave, closed.banner()]).toEqual([null, null]);
  });
  it('takes the banner away on Dismiss and puts focus on the heading', async () => {
    const { el, fixture, banner } = await refusedTitle();
    const dismiss = [...el.querySelectorAll('app-conflict-banner button')].find(
      (button) => button.textContent?.trim() === 'Dismiss',
    ) as HTMLButtonElement;
    dismiss.focus();
    dismiss.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect(banner()).toBeNull();
  });
  it('keeps a conflict on a rail pick in the banner until a later save works', async () => {
    const { el, fixture } = await render({
      'GET /issues/FLT-449': [ok(issue), ok({ ...issue, version: 5 })],
      'PATCH /issues/FLT-449': [conflict, ok({ ...issue, version: 6, priority: 'low' })],
      'GET /projects/FLT/people': ok([]),
    });
    const pickPriority = async (index: number) => {
      const row = [...el.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === 'Priority',
      );
      row?.nextElementSibling?.querySelector('button')?.click();
      await fixture.whenStable();
      options()[index]?.click();
      await fixture.whenStable();
    };
    await pickPriority(3);
    const shown = el.querySelector('app-conflict-banner [role="alert"]')?.textContent?.trim();
    await pickPriority(3);
    expect([shown, el.querySelector('app-conflict-banner')]).toEqual([CONFLICT, null]);
  });
  /** A rail pick refused for a version conflict: the banner comes with no draft open. */
  async function refusedPick(routes: Record<string, Reply | readonly Reply[]> = {}) {
    const page = await render({
      'GET /issues/FLT-449': [ok(issue), ok({ ...issue, version: 5 })],
      'PATCH /issues/FLT-449': conflict,
      'GET /projects/FLT/people': ok([]),
      ...routes,
    });
    const pickPriority = async () => {
      [...page.el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Priority')
        ?.nextElementSibling?.querySelector('button')
        ?.click();
      await page.fixture.whenStable();
      options()[3]?.click();
      await page.fixture.whenStable();
    };
    await pickPriority();
    return {
      ...page,
      pickPriority,
      alert: () => page.el.querySelector('app-conflict-banner [role="alert"]'),
    };
  }
  it('puts focus on the heading when the banner goes on its own while Dismiss had it', async () => {
    const { el, fixture, banner, input } = await refusedTitle();
    input()!.focus();
    // Shift+Tab to Dismiss leaves the title field, which saves it; the save works and takes the banner, and Dismiss with it.
    const dismiss = [...el.querySelectorAll<HTMLButtonElement>('app-conflict-banner button')].find(
      (button) => button.textContent?.trim() === 'Dismiss',
    );
    dismiss!.focus();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    expect(banner()).toBeNull();
  });
  it('takes the banner away when another issue opens', async () => {
    const { alert, open } = await refusedPick(tokenRoutes);
    const shown = alert() !== null;
    await open('FLT-450', 'Token expiry on a cold start');
    expect([shown, alert()]).toEqual([true, null]);
  });
  it('takes the banner away when a later save is refused for the role', async () => {
    const { alert, pickPriority, fixture } = await refusedPick({
      'PATCH /issues/FLT-449': [
        conflict,
        {
          status: 403,
          body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' },
        },
      ],
    });
    const shown = alert() !== null;
    await pickPriority();
    await fixture.whenStable();
    expect([shown, alert(), TestBed.inject(ToastService).message()]).toEqual([
      true,
      null,
      'You can no longer change issues in this project.',
    ]);
  });
  it('says a second conflict again: the alert is a new element', async () => {
    const { alert, pickPriority } = await refusedPick();
    const first = alert();
    await pickPriority();
    const second = alert();
    expect([first !== null, second !== null, second === first]).toEqual([true, true, false]);
  });
});

describe('IssuePage, a description draft', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const write = async (text: string) => {
    const page = await render({
      'PATCH /issues/FLT-449': ok({ ...issue, version: 4, description: text }),
      'GET /projects/FLT/people': ok([]),
    });
    const press = (name: string) =>
      [...page.el.querySelectorAll('button')].find((button) => page.text(button) === name)?.click();
    press('Edit');
    await page.fixture.whenStable();
    const area = page.el.querySelector('textarea') as HTMLTextAreaElement;
    area.value = text;
    area.dispatchEvent(new Event('input'));
    await page.fixture.whenStable();
    return { ...page, press, area: () => page.el.querySelector('textarea') };
  };
  it('has the caret in the description’s text in E’s own task, so keys typed right after it are not lost', async () => {
    // The editor's chunk not yet arrived: the plain text area takes the keys (the editor takes over later with them, see its spec).
    const { el } = await render({ 'GET /projects/FLT/people': ok([]) }, { plain: true });
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'e', bubbles: true, cancelable: true }),
    );
    const area = el.querySelector('app-description-card textarea');
    expect([area === null, document.activeElement === area]).toEqual([false, true]);
  });
  it('opens what the person was writing again when they come back to the issue', async () => {
    await write('A long draft');
    TestBed.resetTestingModule();
    const back = await render({ 'GET /projects/FLT/people': ok([]) });
    const reopened = back.el.querySelector('textarea');
    expect([
      reopened?.value,
      document.activeElement === reopened,
      back.text(back.el.querySelector('app-description-card .restored')),
    ]).toEqual(['A long draft', false, 'Restored what you were writing.']);
    [...back.el.querySelectorAll('button')]
      .find((button) => back.text(button) === 'Cancel')
      ?.click();
    await back.fixture.whenStable();
    [...back.el.querySelectorAll('button')].find((button) => back.text(button) === 'Edit')?.click();
    await back.fixture.whenStable();
    expect(back.el.querySelector('app-description-card .restored')).toBeNull();
  });
  it('opens nothing of it for another person', async () => {
    await write('A long draft');
    TestBed.resetTestingModule();
    const { el } = await render({ 'GET /projects/FLT/people': ok([]) }, { me: PIOTR });
    expect([el.querySelector('textarea'), keptText()]).toEqual([null, null]);
  });
  it('forgets the draft once it is saved or cancelled', async () => {
    const saved = await write('Saved text');
    saved.press('Save');
    await saved.fixture.whenStable();
    expect([saved.area(), keptText()]).toEqual([null, null]);
    TestBed.resetTestingModule();
    const cancelled = await write('Thrown away');
    cancelled.press('Cancel');
    await cancelled.fixture.whenStable();
    expect(keptText()).toBeNull();
  });
  it('edits and saves as before when storage is blocked', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const { press, fixture, server, area } = await write('Mine');
    press('Save');
    await fixture.whenStable();
    expect([area(), writes(server)]).toEqual([
      null,
      [['PATCH', '/issues/FLT-449', { version: 3, description: 'Mine' }]],
    ]);
  });
});

describe('IssuePage: the stream of comments and changes', () => {
  const COMMENT_ID = '019aa0c0-0000-7000-8000-000000000901';
  const LATER_ID = '019aa0c0-0000-7000-8000-000000000902';
  const GONE_ID = '019aa0c0-0000-7000-8000-000000000903';
  type CommentItem = Extract<ActivityItem, { type: 'comment' }>;
  const note = (id: string, occurredAt: string, extra: Partial<CommentItem> = {}): CommentItem => ({
    type: 'comment',
    id,
    issueKey: 'FLT-449',
    author: { id: ANNA.user.id, name: 'Anna K.', image: null },
    occurredAt,
    via: 'web',
    clientName: null,
    body: 'Seen on the depot tablets too.',
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
    ...extra,
  });
  const first = note(COMMENT_ID, '2026-11-13T09:00:00.000Z');
  const later = note(LATER_ID, '2026-11-11T09:00:00.000Z');
  const gone = note(GONE_ID, '2026-11-11T10:00:00.000Z', {
    body: '',
    deleted: { at: '2026-11-12T10:00:00.000Z', by: PIOTR_REF, via: 'web', clientName: null },
  });
  const notFound: Reply = {
    status: 404,
    body: { statusCode: 404, code: 'comment_not_found', message: 'Comment not found' },
  };
  const stream = (items: ActivityItem[], nextCursor: string | null = null) =>
    ok({ items, nextCursor });
  const toasts = () => TestBed.inject(ToastService);
  const pressed = (el: HTMLElement) =>
    tidy(el.querySelector('[role="group"] [aria-pressed="true"]')?.textContent ?? '');
  const filter = (el: HTMLElement, name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('[role="group"] button')].find(
      (button) => tidy(button.textContent ?? '') === name,
    )!;
  const row = (id: string) => document.getElementById(`comment-${id}`);
  const goTo = async (fragment: string, fixture: { whenStable: () => Promise<void> }) => {
    await TestBed.inject(Router).navigateByUrl(`/#${fragment}`);
    await fixture.whenStable();
  };
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    // The real clock comes back in the test setup, once what a faked one still had due has run.
    localStorage.clear();
  });

  it('draws comments among the changes in one list, newest first', async () => {
    const { el } = await render({
      'GET /issues/FLT-449/activity': stream([first, titled, gone, created]),
    });
    const rows = [...el.querySelectorAll('ol.wl-entries > li')];
    expect([
      el.querySelectorAll('ol.wl-entries').length,
      rows.map((each) => each.id || 'change'),
      el.querySelector(`#comment-${GONE_ID} app-markdown`),
    ]).toEqual([1, [`comment-${COMMENT_ID}`, 'change', `comment-${GONE_ID}`, 'change'], null]);
  });

  // The owner, 2026-12-04: a filter carried from one issue to the next read as a fault (comments design, "Open for the owner" 9: not remembered).
  it('opens every issue on Everything: a filter chosen on one is not carried to the next', async () => {
    const { el, fixture, server, open } = await render({
      'GET /issues/FLT-449/activity?show=comments': stream([first]),
      ...tokenRoutes,
    });
    filter(el, 'Comments').click();
    await fixture.whenStable();
    expect(pressed(el)).toBe('Comments');
    await open('FLT-450', 'Token expiry on a cold start');
    await fixture.whenStable();
    expect([
      pressed(el),
      server.calls
        .filter((call) => call.path.startsWith('/issues/FLT-450/activity'))
        .map((call) => call.path),
    ]).toEqual(['Everything', ['/issues/FLT-450/activity']]);
  });

  it('shows a filter once its page arrived and keeps focus on it', async () => {
    const { el, fixture } = await render({
      'GET /issues/FLT-449/activity?show=changes': stream([titled]),
    });
    const changes = filter(el, 'Changes');
    changes.focus();
    changes.click();
    await fixture.whenStable();
    expect([pressed(el), document.activeElement === changes]).toEqual(['Changes', true]);
  });

  it('puts the filter back and says so when its page could not be loaded', async () => {
    const { el, fixture } = await render({
      'GET /issues/FLT-449/activity?show=comments': failure,
    });
    filter(el, 'Comments').click();
    await fixture.whenStable();
    expect([pressed(el), toasts().message()]).toEqual([
      'Everything',
      'Activity could not be loaded. Try again.',
    ]);
  });

  it.each([
    ['everything', '?cursor=c1', 'Earlier comments and changes could not be loaded. Try again.'],
    ['comments', '?show=comments&cursor=c1', 'Earlier comments could not be loaded. Try again.'],
    ['changes', '?show=changes&cursor=c1', 'Earlier changes could not be loaded. Try again.'],
  ])('words a failed page by the filter: %s', async (show, query, words) => {
    const first = show === 'everything' ? '' : `?show=${show}`;
    const { el, fixture } = await render({
      [`GET /issues/FLT-449/activity${first}`]: stream([titled], 'c1'),
      [`GET /issues/FLT-449/activity${query}`]: failure,
    });
    if (show !== 'everything') {
      filter(el, show === 'comments' ? 'Comments' : 'Changes').click();
      await fixture.whenStable();
    }
    el.querySelector<HTMLButtonElement>('app-entries-foot button')?.click();
    await fixture.whenStable();
    expect(toasts().message()).toBe(words);
  });

  it('lands on a loaded comment a link names: focus on its row, the ring on and then off', async () => {
    const { fixture } = await render({
      'GET /issues/FLT-449/activity': stream([titled, first, created]),
    });
    await goTo(`comment-${COMMENT_ID}`, fixture);
    await vi.waitFor(() => expect(document.activeElement).toBe(row(COMMENT_ID)));
    expect(row(COMMENT_ID)?.classList.contains('wl-landed')).toBe(true);
    await vi.waitFor(() => expect(row(COMMENT_ID)?.classList.contains('wl-landed')).toBe(false), {
      timeout: 2000,
    });
  });

  it('lands through the comment when a link comes while a filter’s page is on its way, not on a row about to go', async () => {
    let release = () => undefined as void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const { el, fixture } = await render(
      {
        'GET /issues/FLT-449/activity': stream([first, gone, created]),
        'GET /issues/FLT-449/activity?show=comments': stream([first]),
        [`GET /issues/FLT-449/activity?through=${GONE_ID}`]: stream([first, gone, created]),
      },
      { held: { 'GET /issues/FLT-449/activity?show=comments': hold } },
    );
    filter(el, 'Comments').click();
    await TestBed.inject(Router).navigateByUrl(`/#comment-${GONE_ID}`);
    await new Promise((done) => setTimeout(done, 50));
    release();
    await fixture.whenStable();
    expect([document.activeElement, pressed(el)]).toEqual([row(GONE_ID), 'Everything']);
  });

  it('keeps the ring for --dur-ring written in seconds, as the production build writes it', async () => {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
      const style = real(node, pseudo);
      const read = style.getPropertyValue.bind(style);
      style.getPropertyValue = (name: string) => (name === '--dur-ring' ? '.3s' : read(name));
      return style;
    });
    const { fixture } = await render({
      'GET /issues/FLT-449/activity': stream([titled, first, created]),
    });
    const elapse = fakeClock(fixture);
    const landing = TestBed.inject(Router).navigateByUrl(`/#comment-${COMMENT_ID}`);
    await elapse(0);
    await landing;
    await elapse(0);
    expect(document.activeElement).toBe(row(COMMENT_ID));
    // .3s is 300 ms: not 0.3 ms, and not the 700 ms of a token that cannot be read.
    await elapse(299);
    expect(row(COMMENT_ID)?.classList.contains('wl-landed')).toBe(true);
    await elapse(1);
    expect(row(COMMENT_ID)?.classList.contains('wl-landed')).toBe(false);
  });

  it('reads a comment that is not loaded through it, then lands on it', async () => {
    const { server, fixture } = await render({
      [`GET /issues/FLT-449/activity?through=${LATER_ID}`]: stream([titled, later], 'c9'),
    });
    await goTo(`comment-${LATER_ID}`, fixture);
    await vi.waitFor(() => expect(document.activeElement).toBe(row(LATER_ID)));
    expect(server.calls.at(-1)?.path).toBe(`/issues/FLT-449/activity?through=${LATER_ID}`);
  });

  it('shows Everything to land on a comment the Comments filter hides', async () => {
    const { el, fixture } = await render({
      'GET /issues/FLT-449/activity?show=comments': stream([first]),
      [`GET /issues/FLT-449/activity?through=${GONE_ID}`]: stream([first, titled, gone]),
    });
    filter(el, 'Comments').click();
    await fixture.whenStable();
    await goTo(`comment-${GONE_ID}`, fixture);
    await vi.waitFor(() => expect(document.activeElement).toBe(row(GONE_ID)));
    expect(pressed(el)).toBe('Everything');
  });

  it.each([
    ['missing', notFound, 'There is no such comment on this issue.'],
    [
      'further back',
      stream([titled], 'c9'),
      'That comment is further back. Show earlier to reach it.',
    ],
    ['failed', failure, 'Activity could not be loaded. Try again.'],
  ])('says why a link lands nowhere: %s', async (_, reply, words) => {
    const { el, fixture } = await render({
      [`GET /issues/FLT-449/activity?through=${LATER_ID}`]: reply,
    });
    const before = el.querySelectorAll('ol.wl-entries > li').length;
    await goTo(`comment-${LATER_ID}`, fixture);
    await vi.waitFor(() => expect(toasts().message()).toBe(words));
    expect(row(LATER_ID)).toBeNull();
    if (words.startsWith('Activity'))
      expect(el.querySelectorAll('ol.wl-entries > li').length).toBe(before);
  });

  it('lands on a click of a comment’s time and sets the address, and lands again on a second click', async () => {
    const { fixture } = await render({
      'GET /issues/FLT-449/activity': stream([titled, first, created]),
    });
    const location = TestBed.inject(Location);
    const replace = vi.spyOn(location, 'replaceState');
    const link = row(COMMENT_ID)!.querySelector<HTMLAnchorElement>('a.when')!;
    link.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(row(COMMENT_ID)));
    expect(replace).toHaveBeenCalledWith(`/issues/FLT-449#comment-${COMMENT_ID}`);
    (document.activeElement as HTMLElement).blur();
    link.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(row(COMMENT_ID)));
    await vi.waitFor(() => expect(row(COMMENT_ID)?.classList.contains('wl-landed')).toBe(true));
  });

  it('leaves a Ctrl or ⌘ click on a time link to the browser', async () => {
    await render({ 'GET /issues/FLT-449/activity': stream([first]) });
    const link = row(COMMENT_ID)!.querySelector<HTMLAnchorElement>('a.when')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    // jsdom would navigate a link it is left to: only whether the page took it is asked here.
    link.addEventListener('click', (each) => each.preventDefault(), { once: true });
    const spy = vi.spyOn(event, 'preventDefault');
    link.dispatchEvent(event);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([
    [true, 'Link copied.', 'done'],
    [false, "The link could not be copied. The comment's time is the link.", 'failure'],
  ])('says whether Copy link worked: %s', async (works, words, tone) => {
    const { fixture } = await render({ 'GET /issues/FLT-449/activity': stream([first]) });
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(works);
    row(COMMENT_ID)!.querySelector<HTMLButtonElement>('button.more')!.click();
    await fixture.whenStable();
    // The writer's menu starts with Edit (plan Task 3.7).
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.trim() === 'Copy link')!
      .click();
    await fixture.whenStable();
    expect([copy.mock.calls[0]?.[0], toasts().message(), toasts().current()?.tone]).toEqual([
      `${window.location.origin}/issues/FLT-449#comment-${COMMENT_ID}`,
      words,
      tone,
    ]);
  });
});

describe('IssuePage: writing comments (comments plan Task 3.8)', () => {
  type CommentItem = Extract<ActivityItem, { type: 'comment' }>;
  const MINE_ID = '019aa0c0-0000-7000-8000-000000000911';
  const THEIRS_ID = '019aa0c0-0000-7000-8000-000000000912';
  const NEW_ID_BODY = 'Seen on the Depot floor tablets too.';
  const ANNA_REF = { id: ANNA.user.id, name: 'Anna K.', image: null };
  const note = (id: string, extra: Partial<CommentItem> = {}): CommentItem => ({
    type: 'comment',
    id,
    issueKey: 'FLT-449',
    author: ANNA_REF,
    occurredAt: '2026-11-13T09:00:00.000Z',
    via: 'web',
    clientName: null,
    body: 'Checked the depot.',
    version: 2,
    editedAt: null,
    deleted: null,
    health: null,
    ...extra,
  });
  const mine = note(MINE_ID);
  const theirs = note(THEIRS_ID, {
    author: PIOTR_REF,
    occurredAt: '2026-11-11T09:00:00.000Z',
    body: 'SECRET-MARKER from Piotr.',
  });
  const stream = (items: ActivityItem[], nextCursor: string | null = null) =>
    ok({ items, nextCursor });
  const STREAM = stream([mine, titled, theirs, created]);
  const refused = (status: number, code: string, extra: object = {}): Reply => ({
    status,
    body: { statusCode: status, code, message: 'Refused.', ...extra },
  });
  const MEMBER = { ...FLEET, role: 'Member' as const };
  const VIEWER = { ...FLEET, role: 'Viewer' as const };
  const ARCHIVED = { ...MEMBER, archivedAt: '2026-11-20T09:00:00.000Z' };
  const ADD = 'POST /issues/FLT-449/comments';
  const ONE = `/comments/${MINE_ID}`;
  const toasts = () => TestBed.inject(ToastService);
  const said = async () => {
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 20));
    return document.getElementById('wl-announcer')?.textContent ?? '';
  };
  const kept = (name: string) => {
    const value = readDraft(ANNA.user.id, `FLT-449${name}`);
    return value === null ? null : (JSON.parse(value) as { markdown: string; id: string });
  };

  async function page(
    routes: Record<string, Reply | readonly Reply[]> = {},
    options: { me?: Me; held?: Record<string, Promise<void>> } = {},
  ) {
    const made = await render(
      {
        'GET /projects/FLT': ok(MEMBER),
        'GET /issues/FLT-449/activity': STREAM,
        'GET /projects/FLT/people': ok([]),
        ...routes,
      },
      { plain: true, ...options },
    );
    const { el, fixture, text } = made;
    const buttons = (within: Element = el) => [
      ...within.querySelectorAll<HTMLButtonElement>('button'),
    ];
    const button = (name: string, within: Element = el) =>
      buttons(within).find((each) => text(each) === name);
    const composer = () => el.querySelector('app-comment-composer')!;
    const area = (within: Element = el) => within.querySelector<HTMLTextAreaElement>('textarea');
    const row = (id: string) => document.getElementById(`comment-${id}`);
    const type = async (into: HTMLTextAreaElement, words: string) => {
      into.value = words;
      into.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const commit = async (into: HTMLTextAreaElement) => {
      into.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
      );
      await fixture.whenStable();
    };
    const write = async (words = NEW_ID_BODY) => {
      button('Write a comment', composer())!.click();
      await fixture.whenStable();
      await type(area(composer())!, words);
    };
    const send = async (words = NEW_ID_BODY) => {
      await write(words);
      await commit(area(composer())!);
    };
    /** Presses a filter of the stream ("Comments", "Changes") and waits for its page. */
    const show = async (name: string) => {
      button(name, el.querySelector('[role="group"]')!)!.click();
      await fixture.whenStable();
    };
    /** Opens a comment's "⋯" and picks an item. */
    const choose = async (id: string, item: string) => {
      row(id)!.querySelector<HTMLButtonElement>('button.more')!.click();
      await vi.waitFor(() => expect(menu()).not.toBeNull());
      menuItems()
        .find((each) => each.textContent?.trim() === item)!
        .click();
      await fixture.whenStable();
    };
    const items = (id: string) => {
      row(id)!.querySelector<HTMLButtonElement>('button.more')!.click();
      fixture.detectChanges();
      const names = menuItems().map((each) => each.textContent?.trim());
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      menu()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return names;
    };
    const edit = async (id = MINE_ID, words?: string) => {
      await choose(id, 'Edit');
      await vi.waitFor(() => expect(area(row(id)!)).not.toBeNull());
      if (words !== undefined) await type(area(row(id)!)!, words);
    };
    const save = async (id = MINE_ID) => commit(area(row(id)!)!);
    const dialogButton = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (each) => text(each) === name,
      );
    const remove = async (id: string) => {
      await choose(id, 'Delete…');
      await vi.waitFor(() => expect(dialogButton('Delete comment')).toBeDefined());
      const body = text(document.querySelector('[role="dialog"] p'));
      dialogButton('Delete comment')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      await fixture.whenStable();
      return body;
    };
    const foot = (within: Element) => text(within.querySelector('app-editor-foot'));
    const readOnly = (within: Element) => [
      area(within)?.readOnly,
      buttons(within.querySelector('app-editor-foot') ?? within).map((each) => text(each)),
    ];
    return {
      ...made,
      button,
      composer,
      area,
      row,
      type,
      commit,
      write,
      send,
      choose,
      items,
      edit,
      save,
      remove,
      foot,
      readOnly,
      dialogButton,
      show,
    };
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('the composer', () => {
    it('has the caret in it in the click’s own task, so a key typed right after Enter is not left to the page’s E', async () => {
      const p = await page({});
      p.button('Write a comment', p.composer())!.click();
      expect(document.activeElement).toBe(p.area(p.composer()));
    });

    it('opens with the caret in it, sends with the draft’s id, puts the comment first, and gives focus back to “Write a comment”', async () => {
      const added = note('019aa0c0-0000-7000-8000-000000000920', { body: NEW_ID_BODY, version: 1 });
      const p = await page({ [ADD]: { status: 201, body: added } });
      await p.write();
      const caret = document.activeElement === p.area(p.composer());
      const id = kept('#comment')?.id;
      await p.commit(p.area(p.composer())!);
      const first = p.el.querySelector('ol.wl-entries > li');
      expect([
        caret,
        writes(p.server),
        first?.id,
        first?.classList.contains('wl-new'),
        p.area(p.composer()),
        kept('#comment'),
        document.activeElement === p.button('Write a comment'),
        await said(),
      ]).toEqual([
        true,
        [['POST', '/issues/FLT-449/comments', { id, body: NEW_ID_BODY }]],
        `comment-${added.id}`,
        true,
        null,
        null,
        true,
        'Comment added.',
      ]);
    });

    // For you plan, task 2b.2: a sent comment is told to the holder's view (For you's row says "You commented at …"); a comment changes no field, so it is not a `changed`.
    it('tells its holder a comment was sent, by the issue’s key, and only once it was', async () => {
      const added = note('019aa0c0-0000-7000-8000-000000000920', { body: NEW_ID_BODY, version: 1 });
      const p = await page({
        [ADD]: [refused(500, 'internal_error'), { status: 201, body: added }],
      });
      const work = p.fixture.debugElement.query(By.directive(IssueWork))
        .componentInstance as IssueWork;
      const told: string[] = [];
      const changed: unknown[] = [];
      work.commented.subscribe((key) => told.push(key));
      work.changed.subscribe((issue) => changed.push(issue));
      await p.send();
      expect(told).toEqual([]);
      await p.commit(p.area(p.composer())!);
      expect([told, changed]).toEqual([['FLT-449'], []]);
    });

    it('reads Everything when a comment is sent under Changes and puts the comment first (plan decision 12)', async () => {
      const added = note('019aa0c0-0000-7000-8000-000000000920', { body: NEW_ID_BODY, version: 1 });
      const p = await page({
        'GET /issues/FLT-449/activity?show=changes': stream([titled, created]),
        'GET /issues/FLT-449/activity': stream([added, mine, titled, theirs, created]),
        [ADD]: { status: 201, body: added },
      });
      await p.show('Changes');
      await p.send();
      expect([
        p.text(p.el.querySelector('[role="group"] [aria-pressed="true"]')),
        p.el.querySelector('ol.wl-entries > li')?.id,
        document.activeElement === p.button('Write a comment'),
        await said(),
      ]).toEqual(['Everything', `comment-${added.id}`, true, 'Comment added.']);
    });

    it('lists a repeat answered 200 once', async () => {
      const p = await page({ [ADD]: ok(mine) });
      await p.send('Checked the depot.');
      expect(
        [...p.el.querySelectorAll('ol.wl-entries > li')].filter(
          (li) => li.id === `comment-${MINE_ID}`,
        ).length,
      ).toBe(1);
    });

    it.each([
      [
        'a network failure',
        'offline' as const,
        'Your comment was not sent. Try again.',
        null,
        false,
      ],
      [
        'a server error',
        { status: 500, body: '' },
        'Your comment was not sent. Try again.',
        null,
        false,
      ],
      [
        'forbidden',
        refused(403, 'forbidden'),
        'You can no longer change issues in this project.',
        null,
        true,
      ],
      ['archived', refused(409, 'project_archived'), 'This project is archived.', null, true],
      [
        'gone',
        refused(404, 'issue_not_found'),
        'This issue is no longer there, so your comment was not sent.',
        null,
        true,
      ],
      [
        'too large',
        { status: 413, body: '' },
        null,
        'Too large to send. Shorten the text and try again.',
        false,
      ],
      [
        'id_conflict',
        refused(409, 'id_conflict'),
        null,
        'A comment from this draft was already sent. Comment again to add this text as a new comment.',
        false,
      ],
    ])(
      'keeps the text on screen and in the draft after %s, and says why',
      async (_, reply, toast, line, closeOnly) => {
        const p = await page({ [ADD]: reply as Reply });
        await p.send();
        const form = p.composer();
        expect([
          p.area(form)?.value,
          kept('#comment')?.markdown,
          toasts().message(),
          line === null || p.foot(form)?.includes(line),
          p.readOnly(form)[1],
        ]).toEqual([
          NEW_ID_BODY,
          NEW_ID_BODY,
          toast,
          true,
          closeOnly ? ['Close'] : ['Cancel', 'Comment'],
        ]);
      },
    );

    it('takes the failure’s toast away when the comment is sent on a retry', async () => {
      const added = note('019aa0c0-0000-7000-8000-000000000922', { body: NEW_ID_BODY });
      const p = await page({
        [ADD]: [
          { status: 500, body: '' },
          { status: 201, body: added },
        ],
      });
      await p.send();
      const failed = toasts().message();
      await p.commit(p.area(p.composer())!);
      expect([failed, toasts().message(), p.row(added.id) !== null]).toEqual([
        'Your comment was not sent. Try again.',
        null,
        true,
      ]);
    });

    it('says the id_conflict line aloud, and sends the text again with a new id', async () => {
      const p = await page({
        [ADD]: [
          refused(409, 'id_conflict'),
          {
            status: 201,
            body: note('019aa0c0-0000-7000-8000-000000000921', { body: NEW_ID_BODY }),
          },
        ],
      });
      await p.send();
      const line = await said();
      await p.commit(p.area(p.composer())!);
      const [first, second] = writes(p.server).map((call) => (call[2] as { id: string }).id);
      expect([line, first !== second, p.area(p.composer())]).toEqual([
        'A comment from this draft was already sent. Comment again to add this text as a new comment.',
        true,
        null,
      ]);
    });

    it('keeps the draft on Close after the role was lost, and shows the read-only line only after Close (plan decision 27)', async () => {
      const p = await page({
        'GET /projects/FLT': [ok(MEMBER), ok(VIEWER)],
        [ADD]: refused(403, 'forbidden'),
      });
      await p.send();
      const before = p.el.querySelector('app-comment-composer .read-only');
      p.button('Close', p.composer())!.click();
      await p.fixture.whenStable();
      expect([
        before,
        p.text(p.el.querySelector('app-comment-composer .read-only')),
        kept('#comment')?.markdown,
      ]).toEqual([null, 'You can read Fleet. Members can comment.', NEW_ID_BODY]);
    });

    it('drops the text on Cancel, keeps it on Escape with "Draft kept" on “Write a comment”, and gives focus back to it', async () => {
      const p = await page();
      await p.write();
      p.button('Cancel', p.composer())!.click();
      await p.fixture.whenStable();
      const afterCancel = [
        kept('#comment'),
        document.activeElement === p.button('Write a comment'),
      ];
      await p.write('Another thought');
      p.area(p.composer())!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await p.fixture.whenStable();
      expect([
        afterCancel,
        kept('#comment'),
        p.area(p.composer()),
        document.activeElement === p.button('Write a comment Draft kept'),
      ]).toEqual([
        [null, true],
        { markdown: 'Another thought', id: expect.any(String), closed: true },
        null,
        true,
      ]);
      await vi.waitFor(() =>
        expect(document.getElementById('wl-announcer')?.textContent).toBe(
          'The draft is kept. Write a comment brings it back.',
        ),
      );
      p.button('Write a comment Draft kept')!.click();
      await p.fixture.whenStable();
      expect([p.area(p.composer())?.value, p.button('Write a comment Draft kept')]).toEqual([
        'Another thought',
        undefined,
      ]);
    });

    it('keeps an edit on Escape with "Draft kept" beside its "⋯", focus on its "⋯"; its Edit brings it back, and a reload does not open it', async () => {
      const p = await page();
      await p.edit(MINE_ID, 'Changed my mind.');
      p.area(p.row(MINE_ID)!)!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await p.fixture.whenStable();
      const row = p.row(MINE_ID)!;
      expect([
        p.area(row),
        p.text(row.querySelector('.kept')),
        document.activeElement === row.querySelector('button.more'),
        kept('#comment-edit'),
        kept('#comment-kept'),
      ]).toEqual([
        null,
        'Draft kept',
        true,
        null,
        { [MINE_ID]: { markdown: 'Changed my mind.', version: expect.any(Number) } },
      ]);
      await vi.waitFor(() =>
        expect(document.getElementById('wl-announcer')?.textContent).toBe(
          'The draft is kept. Edit brings it back.',
        ),
      );
      await p.edit(MINE_ID);
      expect([p.area(p.row(MINE_ID)!)?.value, p.row(MINE_ID)!.querySelector('.kept')]).toEqual([
        'Changed my mind.',
        null,
      ]);
      p.area(p.row(MINE_ID)!)!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await p.fixture.whenStable();
      TestBed.resetTestingModule();
      const again = await page();
      expect([
        again.area(again.row(MINE_ID)!),
        again.text(again.row(MINE_ID)!.querySelector('.kept')),
      ]).toEqual([null, 'Draft kept']);
    });

    it('opens a kept draft again after a reload, said restored once by the form', async () => {
      keepDraft(
        ANNA.user.id,
        'FLT-449#comment',
        JSON.stringify({ markdown: 'Half a thought', id: '019aa0c0-0000-7000-8000-000000000930' }),
      );
      const p = await page();
      expect([p.area(p.composer())?.value, await said()]).toEqual([
        'Half a thought',
        'Restored what you were writing.',
      ]);
    });

    it.each([
      ['a Viewer', VIEWER, 'You can read Fleet. Members can comment.'],
      [
        'an archived project',
        ARCHIVED,
        'Fleet is archived. Its comments can be read, not changed.',
      ],
    ])('shows %s the read-only line and no Edit or Delete', async (_, project, line) => {
      const p = await page({ 'GET /projects/FLT': ok(project) });
      expect([
        p.button('Write a comment'),
        p.text(p.el.querySelector('app-comment-composer .read-only')),
        p.items(MINE_ID),
      ]).toEqual([undefined, line, ['Copy link']]);
    });
  });

  describe('editing in place', () => {
    it('offers Edit to the writer and Delete… to the writer and an Admin', async () => {
      const member = await page();
      const own = member.items(MINE_ID);
      const other = member.items(THEIRS_ID);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
      const admin = await page({ 'GET /projects/FLT': ok(FLEET) });
      expect([own, other, admin.items(THEIRS_ID)]).toEqual([
        ['Edit', 'Copy link', 'Delete…'],
        ['Copy link'],
        ['Copy link', 'Delete…'],
      ]);
    });

    it('edits in place with the caret in it, saves with the version, says so and gives focus to “⋯”', async () => {
      const saved = {
        ...mine,
        body: 'Checked the depot twice.',
        version: 3,
        editedAt: '2026-11-25T09:00:00.000Z',
      };
      const p = await page({ [`PATCH ${ONE}`]: ok(saved) });
      await p.edit(MINE_ID);
      const caret = document.activeElement === p.area(p.row(MINE_ID)!);
      await p.type(p.area(p.row(MINE_ID)!)!, 'Checked the depot twice.');
      await p.save();
      expect([
        caret,
        writes(p.server),
        p.text(p.row(MINE_ID)!.querySelector('app-markdown')),
        kept('#comment-edit'),
        document.activeElement === p.row(MINE_ID)!.querySelector('button.more'),
        await said(),
      ]).toEqual([
        true,
        [['PATCH', ONE, { body: 'Checked the depot twice.', version: 2 }]],
        'Checked the depot twice.',
        null,
        true,
        'Comment saved.',
      ]);
    });

    it('closes an unchanged edit silently, and Cancel gives focus to “⋯”', async () => {
      const p = await page();
      await p.edit(MINE_ID);
      await p.save();
      const unchanged = [
        writes(p.server),
        document.activeElement === p.row(MINE_ID)!.querySelector('button.more'),
      ];
      await p.edit(MINE_ID, 'Thrown away');
      p.button('Cancel', p.row(MINE_ID)!)!.click();
      await p.fixture.whenStable();
      expect([
        unchanged,
        kept('#comment-edit'),
        document.activeElement === p.row(MINE_ID)!.querySelector('button.more'),
      ]).toEqual([[[], true], null, true]);
    });

    it('says a conflict in the banner with the comment’s sentence and in the foot, keeps the text, reads the comment, and Dismiss gives focus to its editor', async () => {
      const p = await page({
        [`PATCH ${ONE}`]: refused(409, 'version_conflict', { version: 3 }),
        [`GET ${ONE}`]: ok({ ...mine, body: 'Changed elsewhere.', version: 3 }),
      });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      const banner = p.text(p.el.querySelector('app-conflict-banner [role="alert"]'));
      const state = [
        p.area(p.row(MINE_ID)!)?.value,
        p.foot(p.row(MINE_ID)!),
        readDraft(ANNA.user.id, 'FLT-449#comment-edit'),
      ];
      p.button('Dismiss')!.click();
      await p.fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(p.area(p.row(MINE_ID)!)));
      expect([
        banner,
        state,
        p.server.calls.some((call) => call.method === 'GET' && call.path === ONE),
        p.el.querySelector('app-conflict-banner'),
      ]).toEqual([
        'This comment changed while you were editing. Your change was not saved.',
        [
          'Mine',
          expect.stringContaining('Not saved: this comment changed meanwhile.'),
          JSON.stringify({ id: MINE_ID, markdown: 'Mine', version: 3 }),
        ],
        true,
        null,
      ]);
    });

    it('takes the comment’s banner away when its edit closes, and keeps it when a description save works', async () => {
      const p = await page({
        [`PATCH ${ONE}`]: refused(409, 'version_conflict', { version: 3 }),
        [`GET ${ONE}`]: ok({ ...mine, version: 3 }),
        'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Sign-in loop on tablets' }),
      });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      p.el.querySelector<HTMLButtonElement>('h1 button')!.click();
      await p.fixture.whenStable();
      const title = p.el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
      title.value = 'Sign-in loop on tablets';
      title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await p.fixture.whenStable();
      const afterSave = p.el.querySelector('app-conflict-banner') !== null;
      p.button('Cancel', p.row(MINE_ID)!)!.click();
      await p.fixture.whenStable();
      expect([afterSave, p.el.querySelector('app-conflict-banner')]).toEqual([true, null]);
    });

    it('takes the failure’s toast away when the edit is saved on a retry', async () => {
      const saved = { ...mine, body: 'Mine', version: 3, editedAt: '2026-11-25T09:00:00.000Z' };
      const p = await page({ [`PATCH ${ONE}`]: [{ status: 500, body: '' }, ok(saved)] });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      const failed = toasts().message();
      await p.save();
      expect([failed, toasts().message()]).toEqual(['Your change was not saved. Try again.', null]);
    });

    it('reads first on the Save after a conflict whose read failed, and sends nothing when that read fails too', async () => {
      const p = await page({
        [`PATCH ${ONE}`]: refused(409, 'version_conflict', { version: 3 }),
        [`GET ${ONE}`]: { status: 500, body: '' },
      });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      await p.save();
      expect([writes(p.server).length, toasts().message(), p.area(p.row(MINE_ID)!)?.value]).toEqual(
        [1, 'Your change was not saved. Try again.', 'Mine'],
      );
    });

    it.each([
      ['a network failure', 'offline' as const, 'Your change was not saved. Try again.', false],
      [
        'forbidden',
        refused(403, 'forbidden'),
        'You can no longer change issues in this project.',
        true,
      ],
      ['archived', refused(409, 'project_archived'), 'This project is archived.', true],
      [
        'gone',
        refused(404, 'comment_not_found'),
        'A comment you were editing is no longer there. What you wrote was not saved.',
        true,
      ],
      ['too large', { status: 413, body: '' }, null, false],
    ])('keeps the text on screen and in the draft after %s', async (_, reply, toast, closeOnly) => {
      const p = await page({ [`PATCH ${ONE}`]: reply as Reply });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      expect([
        p.area(p.row(MINE_ID)!)?.value,
        kept('#comment-edit')?.markdown,
        toasts().message(),
        p.readOnly(p.row(MINE_ID)!)[1],
        toast === null &&
          p.foot(p.row(MINE_ID)!)?.includes('Too large to send. Shorten the text and try again.'),
      ]).toEqual([
        'Mine',
        'Mine',
        toast,
        closeOnly ? ['Close'] : ['Cancel', 'Save'],
        toast === null,
      ]);
    });

    it('keeps the text read-only when the comment was deleted meanwhile, holds no old body, and Close shows the deleted line', async () => {
      const deleted = {
        ...theirs,
        author: ANNA_REF,
        id: MINE_ID,
        body: '',
        deleted: {
          at: '2026-11-25T09:00:00.000Z',
          by: { id: FLEET.id, name: 'Jan S.', image: null },
          via: 'web' as const,
          clientName: null,
        },
      };
      const p = await page({
        'GET /issues/FLT-449/activity': stream([
          { ...mine, body: 'SECRET-MARKER mine' },
          titled,
          created,
        ]),
        [`PATCH ${ONE}`]: refused(409, 'comment_deleted'),
        [`GET ${ONE}`]: ok(deleted),
      });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      const during = [
        p.area(p.row(MINE_ID)!)?.value,
        p.readOnly(p.row(MINE_ID)!),
        toasts().message(),
        JSON.stringify(
          p.fixture.debugElement
            .query(By.css('app-issue-work'))
            .injector.get(IssueStore)
            .activity(),
        ).includes('SECRET-MARKER'),
        p.el.innerHTML.includes('SECRET-MARKER'),
      ];
      p.button('Close', p.row(MINE_ID)!)!.click();
      await p.fixture.whenStable();
      expect([
        during,
        p.text(p.row(MINE_ID)!.querySelector('.line')),
        kept('#comment-edit'),
      ]).toEqual([
        [
          'Mine',
          [true, ['Close']],
          'This comment was deleted, so your change was not saved.',
          false,
          false,
        ],
        "deleted Anna K.'s comment",
        null,
      ]);
    });

    it('keeps an edit read-only after a lost role, takes Edit and Delete away from every row, and Close keeps the draft', async () => {
      const p = await page({
        'GET /projects/FLT': [ok(MEMBER), ok(VIEWER)],
        'GET /issues/FLT-449/activity': stream([
          mine,
          note('019aa0c0-0000-7000-8000-000000000913'),
          created,
        ]),
        [`PATCH ${ONE}`]: refused(403, 'forbidden'),
      });
      await p.edit(MINE_ID, 'Mine');
      await p.save();
      const other = p.items('019aa0c0-0000-7000-8000-000000000913');
      const during = p.readOnly(p.row(MINE_ID)!);
      p.button('Close', p.row(MINE_ID)!)!.click();
      await p.fixture.whenStable();
      expect([
        other,
        during,
        kept('#comment-edit')?.markdown,
        p.row(MINE_ID)!.querySelector('textarea'),
      ]).toEqual([['Copy link'], [true, ['Close']], 'Mine', null]);
    });

    it('keeps the open edit’s row and text when a reload of the stream no longer reaches it, and says when it is gone', async () => {
      const LATER = note('019aa0c0-0000-7000-8000-000000000914', {
        occurredAt: '2026-11-01T09:00:00.000Z',
      });
      const p = await page({
        'GET /issues/FLT-449/activity': [
          stream([mine, titled], 'c1'),
          stream([note('019aa0c0-0000-7000-8000-000000000915'), created], 'c9'),
        ],
        'GET /issues/FLT-449/activity?cursor=c1': stream([LATER]),
        [`GET /issues/FLT-449/activity?through=${LATER.id}`]: refused(404, 'comment_not_found'),
        'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Sign-in loop on tablets' }),
      });
      p.el.querySelector<HTMLButtonElement>('app-entries-foot button')!.click();
      await p.fixture.whenStable();
      await p.edit(LATER.id, 'Still mine');
      const form = p.row(LATER.id)!.querySelector('app-comment-form');
      p.el.querySelector<HTMLButtonElement>('h1 button')!.click();
      await p.fixture.whenStable();
      const title = p.el.querySelector('textarea[aria-label="Title"]') as HTMLTextAreaElement;
      title.value = 'Sign-in loop on tablets';
      title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await p.fixture.whenStable();
      expect([
        p.row(LATER.id)!.querySelector('app-comment-form') === form,
        p.area(p.row(LATER.id)!)?.value,
        p.readOnly(p.row(LATER.id)!)[1],
        toasts().message(),
      ]).toEqual([
        true,
        'Still mine',
        ['Close'],
        'A comment you were editing is no longer there. What you wrote was not saved.',
      ]);
    });
  });

  describe('an edit’s draft after a reload', () => {
    const keepEdit = (id: string, markdown: string, version = 2) =>
      keepDraft(ANNA.user.id, 'FLT-449#comment-edit', JSON.stringify({ id, markdown, version }));

    it('opens it again in place on the loaded page, said restored', async () => {
      keepEdit(MINE_ID, 'Half an edit');
      const p = await page();
      expect([
        p.area(p.row(MINE_ID)!)?.value,
        p.readOnly(p.row(MINE_ID)!)[1],
        await said(),
      ]).toEqual(['Half an edit', ['Cancel', 'Save'], 'Restored what you were writing.']);
    });

    it('reads the stream through a comment that is not loaded, then opens it there', async () => {
      const LATER = note('019aa0c0-0000-7000-8000-000000000916', {
        occurredAt: '2026-11-01T09:00:00.000Z',
      });
      keepEdit(LATER.id, 'Half an edit');
      const p = await page({
        [`GET /issues/FLT-449/activity?through=${LATER.id}`]: stream([mine, titled, LATER], 'c9'),
      });
      expect(p.area(p.row(LATER.id)!)?.value).toBe('Half an edit');
    });

    it('opens it read-only with Close when the comment was deleted, and says so', async () => {
      keepEdit(THEIRS_ID, 'Half an edit');
      const p = await page({
        'GET /issues/FLT-449/activity': stream([
          {
            ...theirs,
            author: ANNA_REF,
            body: '',
            deleted: { at: '2026-11-25T09:00:00.000Z', by: ANNA_REF, via: 'web', clientName: null },
          },
        ]),
      });
      expect([
        p.area(p.row(THEIRS_ID)!)?.value,
        p.readOnly(p.row(THEIRS_ID)!)[1],
        toasts().message(),
      ]).toEqual([
        'Half an edit',
        ['Close'],
        'This comment was deleted, so your change was not saved.',
      ]);
    });

    it('drops it and says so when the comment is not there at all', async () => {
      const MISSING = '019aa0c0-0000-7000-8000-000000000917';
      keepEdit(MISSING, 'Half an edit');
      await page({
        [`GET /issues/FLT-449/activity?through=${MISSING}`]: refused(404, 'comment_not_found'),
      });
      expect([kept('#comment-edit'), toasts().message()]).toEqual([
        null,
        'A comment you were editing is no longer there. What you wrote was not saved.',
      ]);
    });

    it('opens it read-only with Close for a person who may no longer work', async () => {
      keepEdit(MINE_ID, 'Half an edit');
      const p = await page({ 'GET /projects/FLT': ok(VIEWER) });
      expect(p.readOnly(p.row(MINE_ID)!)).toEqual([true, ['Close']]);
    });
  });

  describe('deleting', () => {
    it('asks first, then shows the deleted line under Everything with focus on it, and says so', async () => {
      const p = await page({ [`DELETE ${ONE}`]: { status: 204 } });
      const body = await p.remove(MINE_ID);
      expect([
        body,
        writes(p.server),
        p.text(p.row(MINE_ID)!.querySelector('.line')),
        p.row(MINE_ID)!.querySelector('app-markdown'),
        await vi.waitFor(() => {
          expect(document.activeElement).toBe(p.row(MINE_ID));
          return true;
        }),
        await said(),
      ]).toEqual([
        'Its text is removed for everyone and cannot be brought back. The activity keeps a line that you deleted it.',
        [['DELETE', ONE, undefined]],
        'deleted a comment',
        null,
        true,
        'Comment deleted.',
      ]);
    });

    it('words the question for an Admin deleting another’s comment, and holds no body after', async () => {
      const p = await page({
        'GET /projects/FLT': ok(FLEET),
        [`DELETE /comments/${THEIRS_ID}`]: { status: 204 },
      });
      const body = await p.remove(THEIRS_ID);
      expect([
        body,
        JSON.stringify(
          p.fixture.debugElement
            .query(By.css('app-issue-work'))
            .injector.get(IssueStore)
            .activity(),
        ).includes('SECRET-MARKER'),
        p.el.innerHTML.includes('SECRET-MARKER'),
      ]).toEqual([
        "Piotr's comment is removed for everyone and cannot be brought back. The activity keeps a line that you deleted it.",
        false,
        false,
      ]);
    });

    it('gives focus back to “⋯” when the question is cancelled, and deletes nothing', async () => {
      const p = await page();
      await p.choose(MINE_ID, 'Delete…');
      await vi.waitFor(() => expect(p.dialogButton('Cancel')).toBeDefined());
      p.dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      await p.fixture.whenStable();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(p.row(MINE_ID)!.querySelector('button.more')),
      );
      expect(writes(p.server)).toEqual([]);
    });

    it('takes the row away under Comments and gives focus to the next row (plan decision 13)', async () => {
      const NEXT = note('019aa0c0-0000-7000-8000-000000000918', {
        occurredAt: '2026-11-12T09:00:00.000Z',
      });
      const p = await page({
        'GET /issues/FLT-449/activity?show=comments': stream([mine, NEXT]),
        [`DELETE ${ONE}`]: { status: 204 },
      });
      await p.show('Comments');
      await p.remove(MINE_ID);
      await vi.waitFor(() => expect(document.activeElement).toBe(p.row(NEXT.id)));
      expect(p.row(MINE_ID)).toBeNull();
    });

    it('takes the failure’s toast away when the comment is deleted on a retry', async () => {
      const p = await page({ [`DELETE ${ONE}`]: [{ status: 500, body: '' }, { status: 204 }] });
      await p.remove(MINE_ID);
      const failed = toasts().message();
      await p.remove(MINE_ID);
      expect([failed, toasts().message()]).toEqual([
        'The comment was not deleted. Try again.',
        null,
      ]);
    });

    it('gives focus to the composer button when the last row under Comments goes', async () => {
      const p = await page({
        'GET /issues/FLT-449/activity?show=comments': stream([mine]),
        [`DELETE ${ONE}`]: { status: 204 },
      });
      await p.show('Comments');
      await p.remove(MINE_ID);
      // The last comment went: the field asks for the first one again (empty-states take A).
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(p.button('Write the first comment')),
      );
    });

    it.each([
      ['a network failure', 'offline' as const, 'The comment was not deleted. Try again.', true],
      [
        'forbidden',
        refused(403, 'forbidden'),
        'You can no longer change issues in this project.',
        true,
      ],
      ['archived', refused(409, 'project_archived'), 'This project is archived.', true],
      ['gone', refused(404, 'comment_not_found'), 'This comment is no longer there.', false],
    ])('says why after %s', async (_, reply, toast, stays) => {
      const p = await page({ [`DELETE ${ONE}`]: reply as Reply });
      await p.remove(MINE_ID);
      const row = p.row(MINE_ID);
      if (stays)
        await vi.waitFor(() =>
          expect(document.activeElement).toBe(row?.querySelector('button.more')),
        );
      expect([toasts().message(), row !== null, !!row?.querySelector('app-markdown')]).toEqual([
        toast,
        stays,
        stays,
      ]);
    });
  });
});

describe('IssuePage, linked issues', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('app-toasts').forEach((node) => node.remove());
  });
  const BLOCKER = issueLink('FLT-212', 'blocked_by');
  const BLOCKS = issueLink('FLT-230', 'blocks');
  const RELATES = issueLink('FLT-209', 'relates');
  const NEW = issueLink('FLT-300', 'blocks');
  const AGAIN = { ...BLOCKER, id: '019aa0c0-0000-7000-8001-000000009212' };
  const LINKS = 'GET /issues/FLT-449/links';
  const POST = 'POST /issues/FLT-449/links';
  const del = (link: IssueLink) => `DELETE /issues/FLT-449/links/${link.id}`;
  const refused = (status: number, code: string, extra: object = {}): Reply => ({
    status,
    body: { statusCode: status, code, message: 'No.', ...extra },
  });
  const said = async () => {
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 20));
    return document.getElementById('wl-announcer')?.textContent ?? '';
  };
  const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const toasts = () => TestBed.inject(ToastService);

  async function page(
    links: readonly IssueLink[],
    routes: Record<string, Reply | readonly Reply[]> = {},
    options: Parameters<typeof render>[1] = {},
  ) {
    const p = await render(
      {
        [LINKS]: ok({ items: links }),
        'GET /projects': ok([listedProject('FLT', 'Fleet')]),
        ...routes,
      },
      options,
    );
    const section = () => p.el.querySelector('app-links-section');
    const instance = () =>
      p.fixture.debugElement.query(By.directive(LinksSection))?.componentInstance as LinksSection;
    const field = () =>
      p.el.querySelector<HTMLInputElement>('app-links-section input[role="combobox"]');
    const button = () => p.el.querySelector<HTMLButtonElement>('app-links-section .head button');
    const keys = () =>
      [...p.el.querySelectorAll('app-links-section li.wl-row app-issue-key')].map((key) =>
        tidy(key.textContent ?? ''),
      );
    const remove = (key: string) =>
      p.el.querySelector<HTMLButtonElement>(
        `app-links-section button[aria-label="Remove the link to ${key}"]`,
      );
    const note = () => tidy(p.el.querySelector('app-link-picker .note')?.textContent ?? '');
    const pick = async (as: LinkAs, key: string) => {
      instance().link.emit({ as, key });
      await p.fixture.whenStable();
    };
    const open = async () => {
      press('l');
      await p.fixture.whenStable();
    };
    const count = (method: string, path: string) =>
      p.server.calls.filter((call) => call.method === method && call.path === path).length;
    return { ...p, section, instance, field, button, keys, remove, note, pick, open, count };
  }

  it('sits between the description and Activity with the links read with the page, in the page’s order', async () => {
    const p = await page([BLOCKER, BLOCKS, RELATES]);
    expect(
      [...p.el.querySelectorAll('.layout > .body > *')].map((node) => node.tagName.toLowerCase()),
    ).toEqual(['app-description-card', 'app-links-section', 'app-activity-section']);
    expect(p.keys()).toEqual(['FLT-212', 'FLT-230', 'FLT-209']);
  });

  it('opens the picker with L, the caret in its field in L’s own task, reads the project list, and L again goes back to the field', async () => {
    const p = await page([BLOCKER]);
    press('l');
    expect([p.field() !== null, document.activeElement === p.field()]).toEqual([true, true]);
    await p.fixture.whenStable();
    expect(p.count('GET', '/projects')).toBe(1);
    expect([p.button()?.getAttribute('aria-expanded'), p.text(p.button())]).toEqual([
      'true',
      'Done linking',
    ]);
    p.button()?.focus();
    press('l', {}, document.body);
    expect(document.activeElement).toBe(p.field());
  });

  it('leaves L alone in a field, with a modifier, held down, and on the closed comment composer', async () => {
    const p = await page([BLOCKER]);
    const input = document.createElement('input');
    document.body.append(input);
    press('l', {}, input);
    press('l', { metaKey: true });
    press('l', { ctrlKey: true });
    press('l', { repeat: true });
    press('l', {}, p.el.querySelector('app-comment-composer button.write') as Element);
    await p.fixture.whenStable();
    expect(p.el.querySelector('app-link-picker')).toBeNull();
    input.remove();
  });

  it('gives a Viewer the rows with no button and no Remove, and L does nothing; with no links nothing at all', async () => {
    const viewer = await page([BLOCKER], { 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }) });
    await viewer.open();
    expect([
      viewer.keys(),
      viewer.button(),
      viewer.remove('FLT-212'),
      viewer.el.querySelector('app-link-picker'),
    ]).toEqual([['FLT-212'], null, null, null]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const none = await page([], { 'GET /projects/FLT': ok({ ...FLEET, role: 'Viewer' }) });
    expect([none.section()?.children.length, none.section()?.classList.contains('gone')]).toEqual([
      0,
      true,
    ]);
  });

  it('closes with Escape on an empty field and with Done linking, focus back on Link an issue', async () => {
    const p = await page([BLOCKER]);
    await p.open();
    press('Escape', {}, p.field() as Element);
    await p.fixture.whenStable();
    expect([p.el.querySelector('app-link-picker'), document.activeElement === p.button()]).toEqual([
      null,
      true,
    ]);
    p.button()?.click();
    await p.fixture.whenStable();
    expect(document.activeElement).toBe(p.field());
    p.button()?.click();
    await p.fixture.whenStable();
    expect([p.el.querySelector('app-link-picker'), document.activeElement === p.button()]).toEqual([
      null,
      true,
    ]);
  });

  it('links the issue picked: the row in its group, the field empty with the caret still in it, said once, Activity read again', async () => {
    const p = await page([BLOCKER], { [POST]: { status: 201, body: NEW } });
    await p.open();
    const field = p.field() as HTMLInputElement;
    field.value = 'route';
    field.dispatchEvent(new Event('input'));
    const before = p.count('GET', '/issues/FLT-449/activity');
    await p.pick('blocks', 'FLT-300');
    expect(p.server.calls.at(-2)).toMatchObject({
      method: 'POST',
      body: { as: 'blocks', other: 'FLT-300' },
    });
    expect([
      p.keys(),
      p.field()?.value,
      document.activeElement === p.field(),
      p.count('GET', '/issues/FLT-449/activity') - before,
      p.count('GET', '/issues/FLT-449'),
    ]).toEqual([['FLT-212', 'FLT-300'], '', true, 1, 1]);
    expect(await said()).toBe('Linked: this issue blocks FLT-300.');
  });

  it('finds an issue by its whole key and links it with Enter', async () => {
    const found = fleetIssue({
      id: NEW.issue.id,
      key: 'FLT-300',
      title: 'Keep the arrival window of FLT-300',
    });
    const p = await page([], {
      'GET /issues/FLT-300': ok(found),
      'GET /issues?text=FLT-300&limit=20': ok({ items: [], nextCursor: null }),
      [POST]: { status: 201, body: { ...NEW, as: 'blocked_by' } },
    });
    await p.open();
    const field = p.field() as HTMLInputElement;
    field.value = 'FLT-300';
    field.dispatchEvent(new Event('input'));
    press('Enter', {}, field);
    await vi.waitFor(() => expect(p.keys()).toEqual(['FLT-300']));
    expect(callsBut(p.server.calls, 'seen').find((call) => call.method === 'POST')?.body).toEqual({
      as: 'blocked_by',
      other: 'FLT-300',
    });
  });

  it.each([
    [
      'already linked',
      refused(409, 'already_linked', { as: 'blocks' }),
      'FLT-300 is already linked: blocks.',
    ],
    [
      'a loop',
      refused(422, 'link_loop', { path: ['FLT-300', 'FLT-209', 'FLT-449'] }),
      'Not linked: it would close a loop of blockers (FLT-300, FLT-209, FLT-449).',
    ],
    [
      'a chain too long',
      refused(422, 'link_loop_unchecked'),
      'Not linked: its chain of blockers is too long to check.',
    ],
    [
      'no such issue',
      refused(404, 'issue_not_found'),
      'There is no such issue, or you cannot see it.',
    ],
    ['forbidden', refused(403, 'forbidden'), 'You cannot change both of these issues.'],
  ])(
    'says %s in the note line, keeps the text and the field, and reads nothing else',
    async (_, reply, words) => {
      const p = await page([BLOCKER], { [POST]: reply });
      await p.open();
      const field = p.field() as HTMLInputElement;
      field.value = 'FLT-300';
      field.dispatchEvent(new Event('input'));
      const before = p.count('GET', '/issues/FLT-449/activity');
      await p.pick('blocks', 'FLT-300');
      expect([
        p.note(),
        p.field()?.value,
        document.activeElement === p.field(),
        toasts().message(),
      ]).toEqual([words, 'FLT-300', true, null]);
      expect(p.count('GET', '/issues/FLT-449/activity')).toBe(before);
    },
  );

  it('says a failed link in a toast, not in the note line', async () => {
    const p = await page([BLOCKER], { [POST]: 'offline' });
    await p.open();
    await p.pick('blocks', 'FLT-300');
    expect([p.note(), toasts().message()]).toEqual(['', 'The link was not added. Try again.']);
  });

  it('names the archived project in the refusal: this one, the other end’s, or none', async () => {
    const archived = refused(409, 'project_archived');
    const p = await page([BLOCKER], {
      [POST]: archived,
      'GET /projects': ok([
        listedProject('DPF', 'Depot floor', { archivedAt: '2026-11-20T09:00:00.000Z' }),
      ]),
    });
    await p.open();
    await p.pick('blocks', 'DPF-41');
    expect(p.note()).toBe('Depot floor is archived: its issues cannot be linked.');
    await p.pick('blocks', 'QA-7');
    expect(p.note()).toBe('Its project is archived: its issues cannot be linked.');
    await p.pick('blocks', 'FLT-300');
    expect(p.note()).toBe('Fleet is archived: its issues cannot be linked.');
  });

  it.each([
    [
      'the role is lowered to Viewer',
      refused(403, 'forbidden'),
      { ...FLEET, role: 'Viewer' as const },
      'You cannot change both of these issues.',
    ],
    [
      'this project is archived',
      refused(409, 'project_archived'),
      { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
      'Fleet is archived: its issues cannot be linked.',
    ],
  ])(
    'turns read-only when %s, says why in a toast, focus on the heading',
    async (_, reply, project, words) => {
      const p = await page([BLOCKER], {
        [POST]: reply,
        'GET /projects/FLT': [ok(FLEET), ok(project)],
      });
      await p.open();
      await p.pick('blocks', 'FLT-300');
      await p.fixture.whenStable();
      expect([
        p.el.querySelector('app-link-picker'),
        p.button(),
        p.remove('FLT-212'),
        p.keys(),
        toasts().message(),
      ]).toEqual([null, null, null, ['FLT-212'], words]);
      await vi.waitFor(() => expect(document.activeElement).toBe(p.el.querySelector('h1')));
    },
  );

  it('sends one link while one is on its way, however often it is picked', async () => {
    const wait = gate();
    const p = await page(
      [BLOCKER],
      { [POST]: { status: 201, body: NEW } },
      { held: { [POST]: wait.promise } },
    );
    await p.open();
    p.instance().link.emit({ as: 'blocks', key: 'FLT-300' });
    p.instance().link.emit({ as: 'blocks', key: 'FLT-300' });
    wait.open();
    await p.fixture.whenStable();
    expect(p.count('POST', '/issues/FLT-449/links')).toBe(1);
  });

  it('sends no remove for a row an Undo is still putting back', async () => {
    const wait = gate();
    const p = await page(
      [BLOCKER],
      { [del(BLOCKER)]: { status: 204 }, [POST]: { status: 201, body: AGAIN } },
      { held: { [POST]: wait.promise } },
    );
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    toasts().current()?.action?.run();
    await vi.waitFor(() => expect(p.keys()).toEqual(['FLT-212']));
    // Past the row's own guard: the section's remove, as a stray press would send it.
    p.instance().remove.emit(BLOCKER);
    wait.open();
    await p.fixture.whenStable();
    expect(p.count('DELETE', `/issues/FLT-449/links/${BLOCKER.id}`)).toBe(1);
  });

  it('removes a link: the row goes, focus moves to the next Remove, then the one before, then the button; the toast offers Undo', async () => {
    const p = await page([BLOCKER, BLOCKS, RELATES], {
      [del(BLOCKER)]: { status: 204 },
      [del(RELATES)]: { status: 204 },
      [del(BLOCKS)]: { status: 204 },
    });
    const before = p.count('GET', '/issues/FLT-449/activity');
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-230')));
    expect([
      p.keys(),
      toasts().message(),
      toasts().current()?.action?.label,
      toasts().current()?.tone,
    ]).toEqual([['FLT-230', 'FLT-209'], 'Removed the link to FLT-212.', 'Undo', 'done']);
    expect(p.count('GET', '/issues/FLT-449/activity') - before).toBe(1);
    p.remove('FLT-209')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-230')));
    p.remove('FLT-230')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.button()));
    expect([p.keys(), p.text(p.el.querySelector('app-links-section p.lead'))]).toEqual([
      [],
      'What this issue waits for, blocks or repeats.',
    ]);
  });

  it('takes a removed link out, and puts it back on Undo, inside the reorder motion of the links, focus never on the body in between (deleted issues design, open question 9)', async () => {
    const seen: string[][] = [];
    const focused: (Element | null)[] = [];
    vi.stubGlobal('ViewTransition', { prototype: { types: null } });
    Object.assign(document, {
      startViewTransition: ({ update, types }: { update: () => void; types: string[] }) => {
        seen.push([...types, ...reordering()]);
        update();
        focused.push(document.activeElement);
        return { finished: Promise.resolve() };
      },
    });
    try {
      const wait = gate();
      const p = await page(
        [BLOCKER, BLOCKS],
        { [del(BLOCKER)]: { status: 204 }, [POST]: { status: 201, body: AGAIN } },
        { held: { [POST]: wait.promise } },
      );
      p.remove('FLT-212')?.focus();
      p.remove('FLT-212')?.click();
      await vi.waitFor(() => expect(p.keys()).toEqual(['FLT-230']));
      expect(focused).toEqual([p.remove('FLT-230')]);
      // Undo pressed in the toast: its button goes with the press, and focus with it.
      (document.activeElement as HTMLElement | null)?.blur();
      toasts().current()?.action?.run();
      await vi.waitFor(() => expect(p.keys()).toEqual(['FLT-212', 'FLT-230']));
      expect(focused.at(-1)).toBe(p.remove('FLT-212'));
      wait.open();
      await p.fixture.whenStable();
      expect(seen).toEqual([
        ['reorder', 'links'],
        ['reorder', 'links'],
      ]);
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      vi.unstubAllGlobals();
    }
  });

  it('ignores a second press on Remove while the first is on its way', async () => {
    const wait = gate();
    const p = await page(
      [BLOCKER, BLOCKS],
      { [del(BLOCKER)]: { status: 204 } },
      { held: { [del(BLOCKER)]: wait.promise } },
    );
    p.remove('FLT-212')?.click();
    p.remove('FLT-212')?.click();
    wait.open();
    await p.fixture.whenStable();
    expect(p.count('DELETE', `/issues/FLT-449/links/${BLOCKER.id}`)).toBe(1);
  });

  it('puts the row back at once on Undo, inert until the answer, focus on its Remove, and says so', async () => {
    const wait = gate();
    const p = await page(
      [BLOCKER, BLOCKS],
      { [del(BLOCKER)]: { status: 204 }, [POST]: { status: 201, body: AGAIN } },
      { held: { [POST]: wait.promise } },
    );
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    toasts().current()?.action?.run();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-212')));
    expect([
      p.keys(),
      p.remove('FLT-212')?.getAttribute('aria-disabled'),
      toasts().message(),
      toasts().current()?.action,
    ]).toEqual([['FLT-212', 'FLT-230'], 'true', 'The link to FLT-212 is back.', undefined]);
    wait.open();
    await p.fixture.whenStable();
    expect([
      p.remove('FLT-212')?.getAttribute('aria-disabled'),
      document.activeElement === p.remove('FLT-212'),
    ]).toEqual([null, true]);
    expect(callsBut(p.server.calls, 'seen').find((call) => call.method === 'POST')?.body).toEqual({
      as: 'blocked_by',
      other: 'FLT-212',
    });
    // The sentence said at the press stays, said once by the toast's own status region.
    expect([
      toasts().message(),
      toasts().current()?.tone,
      toasts().current()?.action,
      await said(),
    ]).toEqual(['The link to FLT-212 is back.', 'done', undefined, '']);
  });

  it('takes the row away again when the Undo is refused, focus on Link an issue, and says why', async () => {
    const p = await page([BLOCKER], {
      [del(BLOCKER)]: { status: 204 },
      [POST]: refused(422, 'link_loop', { path: ['FLT-212', 'FLT-449'] }),
    });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    toasts().current()?.action?.run();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.button()));
    expect([p.keys(), toasts().message(), toasts().current()?.action]).toEqual([
      [],
      'The link to FLT-212 was not put back. Not linked: it would close a loop of blockers (FLT-212, FLT-449).',
      undefined,
    ]);
  });

  it('offers the same Undo again when it was not saved', async () => {
    const p = await page([BLOCKER], {
      [del(BLOCKER)]: { status: 204 },
      [POST]: ['offline', { status: 201, body: AGAIN }],
    });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    toasts().current()?.action?.run();
    await p.fixture.whenStable();
    expect([p.keys(), toasts().message(), toasts().current()?.action?.label]).toEqual([
      [],
      'The link to FLT-212 was not put back. Try again.',
      'Undo',
    ]);
    toasts().current()?.action?.run();
    await p.fixture.whenStable();
    expect(p.keys()).toEqual(['FLT-212']);
  });

  it('takes the Undo back on a later link, and focus held on the toast’s Undo goes to Link an issue', async () => {
    const p = await page([BLOCKER, BLOCKS], {
      [del(BLOCKER)]: { status: 204 },
      [POST]: { status: 201, body: NEW },
    });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    const shelf = document.createElement('app-toasts');
    const undo = document.createElement('button');
    shelf.append(undo);
    document.body.append(shelf);
    await p.open();
    undo.focus();
    await p.pick('blocks', 'FLT-300');
    expect([toasts().message(), toasts().current()?.action]).toEqual([
      'Removed the link to FLT-212.',
      undefined,
    ]);
    await vi.waitFor(() => expect(document.activeElement).toBe(p.button()));
  });

  it('puts the live link in place when it was linked again meanwhile, and drops a link that is no longer there', async () => {
    const live = { ...BLOCKER, id: '019aa0c0-0000-7000-8001-000000008212' };
    const p = await page([BLOCKER, BLOCKS], {
      [del(BLOCKER)]: refused(409, 'link_replaced', { link: live }),
      [del(BLOCKS)]: refused(404, 'link_not_found'),
    });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-212')));
    expect([p.keys(), toasts().message(), toasts().current()?.action]).toEqual([
      ['FLT-212', 'FLT-230'],
      'FLT-212 was linked again meanwhile.',
      undefined,
    ]);
    p.remove('FLT-230')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-212')));
    expect([p.keys(), toasts().message()]).toEqual([['FLT-212'], 'That link is no longer there.']);
  });

  it('keeps the row and focus on its Remove when the remove failed', async () => {
    const p = await page([BLOCKER, BLOCKS], { [del(BLOCKER)]: 'offline' });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(p.remove('FLT-212')));
    expect([p.keys(), toasts().message()]).toEqual([
      ['FLT-212', 'FLT-230'],
      'The link was not removed. Try again.',
    ]);
  });

  it('shows the missing page when this issue is gone by the time of a remove', async () => {
    const p = await page([BLOCKER], {
      [del(BLOCKER)]: refused(404, 'issue_not_found'),
      'GET /issues/FLT-449': [ok(issue), refused(404, 'issue_not_found')],
    });
    p.remove('FLT-212')?.click();
    await p.fixture.whenStable();
    expect([p.text(p.el.querySelector('h1')), toasts().message()]).toEqual([
      'Issue not found',
      null,
    ]);
  });
});

// Ideas plan task 4.1: a delivery project's page is what it was before the idea's page came (Ideas design, "The issue page's own parts on an idea"): the same parts, in the same order, saying the same words. Written on the tree before delivery 4 and kept as it printed then.
describe('IssuePage, a delivery project’s issue (unchanged by the idea’s page)', () => {
  afterEach(() => vi.restoreAllMocks());
  it('draws the same parts in the same order with the same words', async () => {
    const delivery = fleetIssue({
      description: 'Drivers lose the route after a call.\n\nSeen on two tablets.',
      assignee: PIOTR_REF,
      labels: ['driver-app'],
      size: 'M',
      parent: OFFLINE,
      customValues: { [CUSTOMER.id]: CUSTOMER.options[0]!.id },
    });
    const { el, text } = await render({
      'GET /issues/FLT-449': ok(delivery),
      'GET /projects/FLT': ok({ ...FLEET, fields: [CUSTOMER, DUE] }),
    });
    const tags = [...el.querySelectorAll('.layout *')]
      .map((node) => node.tagName.toLowerCase())
      .filter((tag) => tag.startsWith('app-'));
    const all = (selector: string) => [...el.querySelectorAll(selector)].map((node) => text(node));
    expect({
      crumbs: all('nav[aria-label="Breadcrumb"] a, nav[aria-label="Breadcrumb"] [aria-current]'),
      keyline: text(el.querySelector('app-issue-header .keyline')),
      title: text(el.querySelector('h1')),
      row: text(el.querySelector('app-issue-header .row')),
      terms: all('app-details-rail dt'),
      // The rail's list as it was: an idea's long terms wrap (its own class); a delivery issue's keep their one line.
      lists: [...el.querySelectorAll('app-details-rail dl')].map((list) => list.className),
      headings: all('.body h2'),
      tags: [...new Set(tags)],
    }).toEqual(FROZEN_DELIVERY_PAGE);
  });

  // Ideas plan task 4.5: the way back is the one thing a delivery issue's page gains.
  it('gains only the one line under the title when its own link delivers an idea, the link itself in no section', async () => {
    const idea = { key: 'IDEA-3', title: 'Drivers can work a whole shift without signal' };
    const delivery = fleetIssue({
      description: 'Drivers lose the route after a call.\n\nSeen on two tablets.',
      assignee: PIOTR_REF,
      labels: ['driver-app'],
      size: 'M',
      parent: OFFLINE,
      customValues: { [CUSTOMER.id]: CUSTOMER.options[0]!.id },
      delivers: idea,
    });
    const { el, text } = await render({
      'GET /issues/FLT-449': ok(delivery),
      'GET /projects/FLT': ok({ ...FLEET, fields: [CUSTOMER, DUE] }),
      'GET /issues/FLT-449/links': ok({
        items: [
          {
            id: '019aa0c0-0000-7000-8000-000000007001',
            as: 'delivers',
            issue: {
              id: '019aa0c0-0000-7000-8000-000000007002',
              key: idea.key,
              title: idea.title,
              type: {
                id: '019aa0c0-0000-7000-8000-000000007003',
                name: 'Idea',
                icon: 'idea',
                level: 'standard',
              },
              status: {
                id: '019aa0c0-0000-7000-8000-000000007004',
                name: 'Being built',
                category: 'in_progress',
                color: 'st-progress',
                resolutions: [],
              },
              assignee: null,
            },
          },
        ],
      }),
    });
    const line = el.querySelectorAll('app-issue-header .delivers');
    expect(line).toHaveLength(1);
    expect(el.querySelector('app-issue-title')?.nextElementSibling).toBe(line[0]);
    expect(text(line[0])).toBe('Delivers the idea Drivers can work a whole shift without signal');
    const tags = [...el.querySelectorAll('.layout *')]
      .filter((node) => !line[0]!.contains(node))
      .map((node) => node.tagName.toLowerCase())
      .filter((tag) => tag.startsWith('app-'));
    const all = (selector: string) => [...el.querySelectorAll(selector)].map((node) => text(node));
    expect({
      crumbs: all('nav[aria-label="Breadcrumb"] a, nav[aria-label="Breadcrumb"] [aria-current]'),
      keyline: text(el.querySelector('app-issue-header .keyline')),
      title: text(el.querySelector('h1')),
      row: text(el.querySelector('app-issue-header .row')),
      terms: all('app-details-rail dt'),
      // The rail's list as it was: an idea's long terms wrap (its own class); a delivery issue's keep their one line.
      lists: [...el.querySelectorAll('app-details-rail dl')].map((list) => list.className),
      headings: all('.body h2'),
      tags: [...new Set(tags)],
    }).toEqual(FROZEN_DELIVERY_PAGE);
    expect(el.querySelector('app-links-section')?.textContent).not.toContain(idea.title);
  });
});
const FROZEN_DELIVERY_PAGE = {
  crumbs: ['Fleet', 'Issues', 'Driver app works offline in tunnels and car parks', 'FLT-449'],
  keyline: 'FLT-449in',
  title: 'Sign-in loop with single sign-on',
  // Code and releases, delivery 2: "Copy branch name" beside the copy line, both said by toast (the copy button's inline "Copied" no longer here).
  row: 'To do Send to In progressCopy line for assistantCopy branch nameAssigned to Piotr',
  terms: [
    'Status',
    'Assignee',
    'Reporter',
    'Type',
    'Priority',
    'Size',
    'Sprint',
    'Parent',
    'Labels',
    'Customer',
    'Due',
    'Created',
  ],
  lists: [''],
  headings: ['Description', 'Linked issues', 'Activity'],
  tags: [
    'app-page-header',
    'app-project-tile',
    'app-icon',
    'app-issue-header',
    'app-type-icon',
    'app-issue-key',
    'app-epic-tag',
    'app-issue-title',
    'app-status-control',
    'app-status-glyph',
    'app-person-label',
    'app-face',
    'app-details-rail',
    'app-status-label',
    'app-select',
    'app-type-label',
    'app-priority-label',
    'app-priority-glyph',
    'app-size-label',
    'app-size-chip',
    'app-parent-property',
    'app-labels-property',
    'app-chip',
    'app-custom-field-property',
    'app-form-field',
    'app-description-card',
    'app-file-glyph',
    'app-key-cap',
    'app-markdown',
    'app-links-section',
    'app-activity-section',
    'app-comment-composer',
    'app-activity-list',
    'app-entries-foot',
  ],
};

// Issue preview plan, task 4a.2: on the page's reading places Space and Alt-click open the pane over the page; a plain click stays a link.
describe('IssuePage, the reading places and the pane over the page', () => {
  afterEach(() => vi.restoreAllMocks());
  const LINKS = {
    'GET /issues/FLT-449/links': ok({
      items: [issueLink('FLT-212', 'blocked_by'), issueLink('FLT-230', 'blocks')],
    }),
  };
  const url = () => TestBed.inject(Router).url;
  const link = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLAnchorElement>(`app-links-section a[data-peek="${key}"]`)!;
  const click = (target: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const press = (target: HTMLElement, key: string) => {
    target.focus();
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  const said = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';

  it('marks Linked issues as a reading place; a plain click stays the link, Alt-click and Space open the pane', async () => {
    const { fixture, el } = await render(LINKS);
    const marks = [...el.querySelectorAll<HTMLElement>('app-links-section a[data-peek]')].map(
      (each) => [each.dataset['peek'], !!each.closest('[data-peek-list]')],
    );
    const router = TestBed.inject(Router);
    const followed = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const plain = click(link(el, 'FLT-212'));
    // The link's own navigation (RouterLink takes the click itself); no preview.
    const plainly = [plain.defaultPrevented, followed.mock.calls.length, url()];
    followed.mockRestore();
    const alt = click(link(el, 'FLT-212'), { altKey: true });
    await fixture.whenStable();
    const altly = [alt.defaultPrevented, url()];
    press(link(el, 'FLT-230'), ' ');
    await fixture.whenStable();
    expect([marks, plainly, altly, url()]).toEqual([
      [
        ['FLT-212', true],
        ['FLT-230', true],
      ],
      [true, 1, '/'],
      [true, '/?peek=FLT-212'],
      '/?peek=FLT-230',
    ]);
  });

  it('walks Linked issues with J and K as drawn, and says the edge', async () => {
    const { fixture, el } = await render(LINKS);
    const tick = fakeClock(fixture);
    const drawn = [...el.querySelectorAll<HTMLElement>('app-links-section a[data-peek]')].map(
      (each) => each.dataset['peek'],
    );
    click(link(el, drawn[0]!), { altKey: true });
    await tick(0);
    press(link(el, drawn[0]!), 'j');
    await tick(0);
    const walked = url();
    press(link(el, drawn[1]!), 'j');
    await tick(ANNOUNCE_DELAY_MS + 100);
    expect([walked, said()]).toEqual([`/?peek=${drawn[1]}`, `${drawn[1]} is the last issue here.`]);
  });

  it('says the link the pane shows as the current one, with the views’ press fill, and drops it on close (review 5, point 14)', async () => {
    const { fixture, el } = await render(LINKS);
    click(link(el, 'FLT-212'), { altKey: true });
    await fixture.whenStable();
    const open = [
      link(el, 'FLT-212').getAttribute('aria-current'),
      link(el, 'FLT-230').getAttribute('aria-current'),
    ];
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    expect([open, link(el, 'FLT-212').getAttribute('aria-current')]).toEqual([
      ['true', null],
      null,
    ]);
  });

  it('opened by a pasted address, finds the link once the page draws it: the current one, and the walk’s order (review 5, point 3)', async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((done) => (release = done));
    const { fixture, el } = await render(LINKS, {
      held: { 'GET /issues/FLT-449/links': gate },
      settle: false,
    });
    const opening = TestBed.inject(Router).navigateByUrl('/?peek=FLT-212');
    fixture.detectChanges();
    const before = link(el, 'FLT-212');
    release();
    await opening;
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as { walkable(): boolean };
    expect([before, link(el, 'FLT-212')?.getAttribute('aria-current'), page.walkable()]).toEqual([
      null,
      'true',
      true,
    ]);
  });

  it('when the previewed issue goes with the pane (a delete), sends focus to the next link of its list, else the list’s heading, never the body (review 5)', async () => {
    const { fixture, el } = await render({
      'GET /issues/FLT-449/links': [
        ok({ items: [issueLink('FLT-212', 'blocked_by'), issueLink('FLT-230', 'blocks')] }),
        ok({ items: [issueLink('FLT-230', 'blocks')] }),
        ok({ items: [] }),
      ],
    });
    const page = fixture.componentInstance as unknown as {
      paneClosed(changed: boolean): Promise<void>;
    };
    click(link(el, 'FLT-212'), { altKey: true });
    await fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    link(el, 'FLT-212').focus();
    await page.paneClosed(true);
    await fixture.whenStable();
    const next = document.activeElement?.getAttribute('data-peek');
    click(link(el, 'FLT-230'), { altKey: true });
    await fixture.whenStable();
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    link(el, 'FLT-230').focus();
    await page.paneClosed(true);
    await fixture.whenStable();
    expect([next, document.activeElement?.textContent?.trim()]).toEqual([
      'FLT-230',
      'Linked issues',
    ]);
  });

  it('never holds its own issue in the pane: an address that previews the page’s own key drops it', async () => {
    const { fixture } = await render(LINKS);
    await TestBed.inject(Router).navigateByUrl('/?peek=FLT-449');
    await fixture.whenStable();
    expect(url()).toBe('/');
  });

  it('reads its issue and its links again, quietly, when the pane says it changed something (plan call 13)', async () => {
    const { fixture, el, server } = await render(LINKS);
    const reads = () =>
      server.calls.filter(
        (call) =>
          call.method === 'GET' &&
          (call.path === '/issues/FLT-449' || call.path === '/issues/FLT-449/links'),
      ).length;
    const before = reads();
    const page = fixture.componentInstance as unknown as { paneChanged(): Promise<void> };
    const reading = page.paneChanged();
    fixture.detectChanges();
    const skeleton = !!el.querySelector('app-issue-skeleton');
    await reading;
    await fixture.whenStable();
    expect([skeleton, reads() - before, !!el.querySelector('h1')]).toEqual([false, 2, true]);
  });
});

// Code and releases, delivery 2 (design, "The issue page"): the Code section between Linked issues and Activity, and the header's "Copy branch name" with the project's prefix.
describe('IssuePage, the code that names the issue', () => {
  const ISSUE_CODE = { ...DSP_221_CODE, branchName: 'feature/flt-449-sign-in-loop-with-single' };
  const codeRoutes = (issueCode: unknown = ISSUE_CODE, project: unknown = CODE_PROJECT) => ({
    'GET /projects/FLT/code': ok(project),
    'GET /issues/FLT-449/code': ok(issueCode),
  });
  const codeCalls = (server: { calls: Call[] }) =>
    server.calls.filter((call) => call.path.endsWith('/code')).map((call) => call.path);
  afterEach(() => vi.restoreAllMocks());

  it('draws the Code section between Linked issues and Activity, holding its room while the issue’s code is read', async () => {
    const code = gate();
    const { el, fixture, server } = await render(codeRoutes(), {
      held: { 'GET /issues/FLT-449/code': code.promise },
      settle: false,
    });
    const order = () =>
      [
        ...el.querySelectorAll(
          'app-links-section, .code-room, app-code-section, app-activity-section',
        ),
      ].map((node) => (node.className === 'code-room' ? '.code-room' : node.localName));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(order()).toEqual(['app-links-section', '.code-room', 'app-activity-section']);
    });
    code.open();
    await vi.waitFor(() => expect(el.querySelector('app-code-section')).not.toBeNull());
    await fixture.whenStable();
    expect(order()).toEqual(['app-links-section', 'app-code-section', 'app-activity-section']);
    expect(
      el.querySelector('app-code-section .counts')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Pull requests 2 · Commits 7');
    expect(codeCalls(server)).toEqual(['/projects/FLT/code', '/issues/FLT-449/code']);
    // A standard issue never asks for an epic's branch.
    expect(server.calls.some((call) => call.path.endsWith('/epic-branch'))).toBe(false);
  });

  it('on an epic draws the row with the Code card from the epic’s code: no other read', async () => {
    const epicType = FLEET.types.find((type) => type.level === 'epic')!;
    const row = {
      repositories: [
        {
          repository: 'dispatch-team/dispatch-web',
          branch: 'feature/flt-449-sign-in',
          found: 'key' as const,
          intoMain: null,
          merges: [],
        },
      ],
      unbranched: [],
    };
    const { el, server } = await render({
      ...codeRoutes({ ...ISSUE_CODE, epicBranch: row }),
      'GET /issues/FLT-449': ok({ ...issue, type: epicType }),
    });
    expect(server.calls.some((call) => call.path.endsWith('/epic-branch'))).toBe(false);
    const link = el.querySelector('app-code-section a.branch-row');
    expect(link?.getAttribute('href')).toBe('/issues/FLT-449/branch');
    expect(link?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'The epic’s branch feature/flt-449-sign-in Not into main yet',
    );
  });

  for (const [epicBranches, room] of [
    [2, [true, '2', '6']],
    [undefined, [false, '0', '0']],
  ] as const)
    it(`on an epic its read says has ${epicBranches ?? 'no'} branch rows, holds that room while the epic’s code is read: one line per repository holding it, so Activity does not move when the card comes (minors round 2)`, async () => {
      const epicType = FLEET.types.find((type) => type.level === 'epic')!;
      const code = gate();
      const { el, fixture } = await render(
        {
          ...codeRoutes(),
          'GET /issues/FLT-449': ok({ ...issue, type: epicType, epicBranches }),
        },
        { held: { 'GET /issues/FLT-449/code': code.promise }, settle: false },
      );
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(el.querySelector('.code-room')).not.toBeNull();
      });
      const held = el.querySelector<HTMLElement>('.code-room')!;
      expect([
        held.classList.contains('with-row'),
        held.style.getPropertyValue('--row-lines'),
        held.style.getPropertyValue('--row-lines-narrow'),
      ]).toEqual(room);
      code.open();
      await fixture.whenStable();
    });

  it('draws nothing, and holds no room, when the issue’s code says it is not connected', async () => {
    const { el } = await render(codeRoutes({ ...ISSUE_CODE, connected: false }));
    expect(el.querySelector('app-code-section, .code-room')).toBeNull();
  });

  const ideaRoutes = {
    ...codeRoutes(),
    'GET /issues/FLT-449': ok({ ...issue, projectKind: 'ideas' }),
    'GET /ideas': {
      status: 404,
      body: { statusCode: 404, code: 'ideas_board_not_found', message: '' },
    },
    'GET /ideas/FLT-449': {
      status: 404,
      body: { statusCode: 404, code: 'issue_not_found', message: '' },
    },
  };

  it('asks nothing of an idea’s code, and draws neither the section nor Copy branch name', async () => {
    const { el, server } = await render(ideaRoutes);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Sign-in loop with single sign-on');
    expect(codeCalls(server)).not.toContain('/issues/FLT-449/code');
    expect(el.querySelector('app-code-section, .code-room')).toBeNull();
    expect(el.querySelector('app-issue-header')?.textContent).not.toContain('Copy branch name');
  });

  it('asks nothing of code at all on an Ideas board the session already names', async () => {
    const me = { ...ANNA, ideasBoard: { key: 'FLT', onBoard: true, archived: false } };
    const { server } = await render(ideaRoutes, { me });
    expect(codeCalls(server)).toEqual([]);
  });

  it('copies the branch name with the project’s prefix, in the click itself', async () => {
    const { el } = await render(
      codeRoutes(ISSUE_CODE, { ...CODE_PROJECT, branchPrefix: 'hotfix/' }),
    );
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    [...el.querySelectorAll<HTMLButtonElement>('app-issue-header .copies button')]
      .find((b) => b.textContent?.trim() === 'Copy branch name')!
      .click();
    expect(copy).toHaveBeenCalledWith('hotfix/flt-449-sign-in-loop-with-single');
  });
});
