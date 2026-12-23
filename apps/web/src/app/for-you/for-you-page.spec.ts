import { Location } from '@angular/common';
import { ApplicationRef, signal } from '@angular/core';
import {
  type ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { GuardsCheckEnd, Router, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import type { ForYou, Issue, ProjectListItem } from '@wilco/contracts';
import { FLT } from '../connect/testing';
import { fakeServer, type Reply } from '../api/testing';
import { PreviewGesture } from '../commands/preview-gesture';
import { IssuePreview } from '../issues/issue-preview';
import { ToastService } from '../toasts/toast.service';
import { ForYouProbe } from '../session/for-you-probe';
import { ForYouVisit } from '../session/for-you-visit';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { fakeClock } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { ForYouPage } from './for-you-page';
import { walkOrder } from './for-you-desk';
import {
  FY_COMING,
  FY_FOLLOW,
  FY_NEEDS,
  FY_NOW,
  FY_PIOTR,
  FY_WORK,
  fyAct,
  fyAt,
  fyCalm,
  fyItem,
  fyMonday,
} from './testing';

const READ = 'GET /me/for-you';
const LOOK = 'POST /me/for-you/look';
const ok = (body: ForYou): Reply => ({ status: 200, body });
/** A later entry's query: since the visit's look, and when the visit began (the first read's time). */
const VISIT = `&visit=${encodeURIComponent(FY_NOW.toISOString())}`;

/** The page on Monday 09:40; `gate` holds the read's answer until it resolves; `url`, the address it opens on (`?peek=…`); `defer`, how the pane's deferred block runs. */
async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  gate?: Promise<void>,
  url?: string,
  defer = DeferBlockBehavior.Playthrough,
  projectsGate?: Promise<void>,
) {
  const server = fakeServer({ [LOOK]: { status: 204 }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (gate && String(input).startsWith('/api/v1/me/for-you')) await gate;
    if (projectsGate && String(input).startsWith('/api/v1/projects')) await projectsGate;
    return server.fetch(input, init);
  });
  const probe = { isNew: signal(true), cleared: vi.fn() };
  TestBed.configureTestingModule({
    deferBlockBehavior: defer,
    providers: [
      provideRouter([{ path: 'issues/:key', children: [] }]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: ForYouProbe, useValue: probe },
      { provide: NOW, useValue: () => FY_NOW },
    ],
  });
  await TestBed.inject(SessionStore).load();
  if (url !== undefined) await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(ForYouPage);
  const tick = fakeClock(fixture);
  await tick(0);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, server, probe, tick };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
/** The keys of a group's rows, as drawn. */
const keys = (group: Element | null | undefined) =>
  [...(group?.querySelectorAll<HTMLElement>('tr[data-for-you]') ?? [])].map(
    (row) => row.dataset['forYou'],
  );
/** A group of the desk: the row group named by its heading. */
const part = (el: HTMLElement, heading: string) =>
  [...el.querySelectorAll('tbody')].find((body) => words(body.querySelector('h2')) === heading);
const keysIn = (items: { issue: { key: string } }[]) => items.map((item) => item.issue.key);

describe('ForYouPage (For you design, "The page")', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has its host class, the chunk marker of scripts/initial-bundle.mjs', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    expect(el.classList.contains('wl-for-you')).toBe(true);
  });

  it('draws the header, the since-line, the strip and the desk in the server’s order', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    expect(words(el.querySelector('h1'))).toBe('For you');
    expect(words(el.querySelector('app-page-header'))).toContain(
      'What needs you, your work, and what is coming',
    );
    expect(words(el.querySelector('.showing'))).toBe('Since your last look, Thu 26 Nov.');
    expect(el.querySelector('.showing time')?.getAttribute('datetime')).toBe(fyMonday().look);
    const strip = el.querySelector('app-coming-strip');
    const desk = el.querySelector('app-for-you-desk');
    expect([strip?.classList.contains('narrow'), desk?.contains(strip)]).toEqual([false, false]);
    expect(strip!.compareDocumentPosition(desk!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The strip and the desk keep clear of the pane together; the pane starts on their top.
    const onto = el.querySelector('[data-pane-onto]');
    expect([onto?.contains(strip), onto?.contains(desk)]).toEqual([true, true]);
    expect(keys(part(el, 'Needs you'))).toEqual(keysIn(FY_NEEDS));
    expect(keys(part(el, 'In progress'))).toEqual(keysIn(FY_WORK.progress));
    expect(keys(part(el, 'Next'))).toEqual(keysIn(FY_WORK.next.slice(0, 4)));
    expect(keys(part(el, 'Waiting on someone else'))).toEqual(keysIn(FY_WORK.waiting));
    expect(keys(part(el, 'Blocked'))).toEqual(keysIn(FY_WORK.blocked));
    expect(keys(part(el, 'Done lately'))).toEqual(keysIn(FY_WORK.done));
    expect(keys(part(el, 'Moved on what you follow'))).toEqual(keysIn(FY_FOLLOW));
    for (const name of ['Needs you', 'Moved on what you follow']) {
      const group = part(el, name);
      expect(group?.getAttribute('aria-labelledby')).toBe(group?.querySelector('h2')?.id);
    }
    expect(el.textContent).not.toContain("Older moves are in each issue's Activity.");
  });

  it('says a first look, and that older moves are in each issue’s Activity when a part had more', async () => {
    const { el } = await render({
      [READ]: ok(fyMonday({ look: null, older: { needs: true, follow: false } })),
    });
    expect(words(el.querySelector('.showing'))).toBe('This is your first look.');
    expect(words(part(el, 'Needs you'))).toContain("Older moves are in each issue's Activity.");
    expect(words(part(el, 'Moved on what you follow'))).not.toContain('Older moves');
    // A first look has no last look to speak of: an empty Needs you says nothing needs the person.
    TestBed.resetTestingModule();
    const first = await render({ [READ]: ok(fyMonday({ look: null, needs: [] })) });
    expect(words(part(first.el, 'Needs you')?.querySelector('.note'))).toBe('Nothing needs you.');
  });

  it('says "Nothing new since your last look." under Needs you when only my work or what I follow has rows', async () => {
    const { el } = await render({ [READ]: ok(fyMonday({ needs: [] })) });
    const needs = part(el, 'Needs you');
    expect(words(needs?.querySelector('h2'))).toBe('Needs you');
    expect(words(needs?.querySelector('.note'))).toBe('Nothing new since your last look.');
    expect(keys(needs)).toEqual([]);
    expect(keys(part(el, 'Moved on what you follow'))).toHaveLength(FY_FOLLOW.length);
    TestBed.resetTestingModule();
    const mine = await render({ [READ]: ok(fyMonday({ needs: [], follow: [] })) });
    expect(words(part(mine.el, 'Needs you')?.querySelector('.note'))).toBe(
      'Nothing new since your last look.',
    );
    expect(keys(part(mine.el, 'In progress'))).toEqual(keysIn(FY_WORK.progress));
  });

  it('is calm with nothing in any group and nothing coming: no since-line, no desk, no strip', async () => {
    const { el } = await render({ [READ]: ok(fyCalm()) });
    const calm = el.querySelector('app-empty-state.calm');
    expect([
      calm?.hasAttribute('data-fill'),
      words(calm?.querySelector('h2')),
      words(calm?.querySelector('.wl-lead')),
      calm?.querySelectorAll('circle.ring').length,
      calm?.querySelectorAll('circle.pulse').length,
      calm?.querySelector('app-face[art]') !== null,
    ]).toEqual([
      true,
      'Nothing needs you',
      'Mentions, reviews and issues given to you show here.',
      4,
      0,
      true,
    ]);
    expect(el.querySelector('.showing')).toBeNull();
    // No desk: the stage's h2 is its only heading, and no project is known to offer.
    expect([
      el.querySelectorAll('h2').length,
      el.querySelectorAll('ul, app-for-you-desk, app-coming-strip').length,
    ]).toEqual([1, 0]);
    // Something coming is not calm: the desk says Needs you has nothing new, under the strip.
    TestBed.resetTestingModule();
    const coming = await render({ [READ]: ok({ ...fyCalm(), coming: FY_COMING }) });
    expect([
      coming.el.querySelector('app-empty-state'),
      words(part(coming.el, 'Needs you')?.querySelector('.note')),
      coming.el.querySelector('app-coming-strip section') !== null,
    ]).toEqual([null, 'Nothing new since your last look.', true]);
  });

  it('offers up to four of the person’s projects on the calm stage, no Ideas board and no archived one', async () => {
    let made = 0;
    const project = (key: string, extra: Partial<ProjectListItem> = {}): ProjectListItem => ({
      ...FLT,
      id: `019aa0c0-0000-7000-8000-00000000070${made++}`,
      key,
      name: `Project ${key}`,
      ...extra,
    });
    const { el } = await render({
      [READ]: ok(fyCalm()),
      'GET /projects': {
        status: 200,
        body: [
          project('DSP', { name: 'Dispatch' }),
          project('IDEA', { name: 'Ideas', kind: 'ideas' }),
          project('OLD', { archivedAt: '2026-11-01T10:00:00.000Z' }),
          project('DPF', { name: 'Depot floor' }),
          project('AB'),
          project('CD'),
          project('EF'),
        ],
      },
    });
    expect([
      words(el.querySelector('.calm .mine-h')),
      // The tile is hidden from screen readers (aria-hidden): the name beside it says the project.
      [...el.querySelectorAll('.calm .mine a')].map((link) => [
        [...link.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join('')
          .trim(),
        link.getAttribute('href'),
      ]),
    ]).toEqual([
      'Your projects',
      [
        ['Dispatch', '/projects/DSP'],
        ['Depot floor', '/projects/DPF'],
        ['Project AB', '/projects/AB'],
        ['Project CD', '/projects/CD'],
      ],
    ]);
  });

  it('keeps the loading state until the person’s projects are known, so the calm stage comes once and does not move', async () => {
    let open!: () => void;
    const late = new Promise<void>((done) => (open = done));
    const { el, tick } = await render(
      { [READ]: ok(fyCalm()), 'GET /projects': { status: 200, body: [{ ...FLT }] } },
      undefined,
      undefined,
      DeferBlockBehavior.Playthrough,
      late,
    );
    expect([
      el.querySelector('app-page-state')?.getAttribute('kind'),
      el.querySelector('app-empty-state'),
    ]).toEqual(['loading', null]);
    open();
    await tick(0);
    await tick(0);
    expect([
      el.querySelector('app-page-state'),
      [...el.querySelectorAll('.calm .mine a')].map((link) => link.getAttribute('href')),
    ]).toEqual([null, [`/projects/${FLT.key}`]]);
  });

  it('stamps the look once, with the read’s own time, after the read was drawn, then clears the mark', async () => {
    const { server, probe, tick, el } = await render({ [READ]: ok(fyMonday()) });
    await tick(0);
    const looks = server.calls.filter((call) => `${call.method} ${call.path}` === LOOK);
    expect(looks).toEqual([
      { method: 'POST', path: '/me/for-you/look', body: { readAt: FY_NOW.toISOString() } },
    ]);
    expect(probe.cleared).toHaveBeenCalledTimes(1);
    expect(el.querySelectorAll('tr[data-for-you]').length).toBe(
      walkOrder(fyMonday(), false).length,
    );
    // A return to the tab reads nothing again: the order stays as drawn for the visit.
    document.dispatchEvent(new Event('visibilitychange'));
    await tick(60_000);
    expect(server.calls.filter((call) => call.path.startsWith('/me/for-you')).length).toBe(2);
  });

  it('keeps the visit’s look for the app session: a later entry reads since it and says when the visit began', async () => {
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const first = await render({ [READ]: ok(fyMonday()), [since]: ok(fyMonday()) });
    expect(first.server.calls[0]?.path).toBe('/me/for-you');
    const visit = TestBed.inject(ForYouVisit);
    expect(visit.since()).toBe(fyMonday().look);
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.at(-1)?.path).toBe(
      `/me/for-you?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`,
    );
    // The line still names the visit's look, not the time the read was asked from.
    expect(words((again.nativeElement as HTMLElement).querySelector('.showing'))).toBe(
      'Since your last look, Thu 26 Nov.',
    );
  });

  it('keeps each row’s group and place on a return: a Next row now In progress stays in Next, a new row comes at the end of its group, a row the read no longer holds leaves', async () => {
    const [first, second, ...others] = FY_NEEDS;
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const later = {
      ...(second as (typeof FY_NEEDS)[number]),
      at: FY_NOW.toISOString(),
      opened: true,
    };
    const fresh = fyMonday().follow[0] as (typeof FY_FOLLOW)[number];
    const [route, sent, ...nextRest] = FY_WORK.next;
    const nowInProgress = {
      ...sent!,
      issue: {
        ...sent!.issue,
        status: { name: 'In progress', color: 'st-progress', category: 'in_progress' as const },
      },
    };
    const newNext = { ...route!, issue: { ...route!.issue, key: 'DPF-9', title: 'Bay C labels' } };
    const page = await render({
      [READ]: ok(fyMonday()),
      // On the return the read orders the rows otherwise (the second has a newer act and was opened), the first is no longer in it (opened since, or no longer readable), and a row is new; the person sent a Next issue to In progress in the pane, so the read now places it there; a new row of Next comes first in the read, and the last row of Next is gone.
      [since]: ok(
        fyMonday({
          needs: [
            ...[...others].reverse(),
            later,
            { ...fresh, issue: { ...fresh.issue, key: 'DSP-300' } },
          ],
          work: {
            ...FY_WORK,
            progress: [nowInProgress, ...FY_WORK.progress],
            next: [newNext, route!, ...nextRest.slice(0, -1)],
          },
        }),
      ),
    });
    page.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const el = again.nativeElement as HTMLElement;
    const needs = part(el, 'Needs you');
    expect(keys(needs)).toEqual([
      ...FY_NEEDS.filter((item) => item !== first).map((item) => item.issue.key),
      'DSP-300',
    ]);
    expect(el.textContent).not.toContain(first?.issue.title);
    expect(needs?.querySelector('tr')?.nextElementSibling?.classList.contains('unread')).toBe(
      false,
    );
    // The Next row stays in Next, in its place, saying its new status; In progress is as it was.
    expect(keys(part(el, 'In progress'))).toEqual(keysIn(FY_WORK.progress));
    el.querySelector<HTMLButtonElement>('button.show-all')?.click();
    await settle(0);
    expect(keys(part(el, 'Next'))).toEqual([
      ...keysIn([route!, sent!, ...nextRest.slice(0, -1)]),
      'DPF-9',
    ]);
    expect(words(el.querySelector(`tr[data-for-you="${sent!.issue.key}"] td.status`))).toBe(
      'In progress',
    );
  });

  it('keeps a visit per person: another person signed in in the same tab starts their own', async () => {
    const first = await render({ [READ]: ok(fyMonday()) });
    first.fixture.destroy();
    vi.spyOn(TestBed.inject(SessionClient), 'me').mockResolvedValue(PIOTR);
    await TestBed.inject(SessionStore).refresh();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.map((call) => call.path)).toEqual(['/me/for-you', '/me/for-you']);
  });

  it('reads a first look again from the start of time, so a return keeps what it showed', async () => {
    const since = `${READ}?since=${encodeURIComponent('1970-01-01T00:00:00.000Z')}${VISIT}`;
    const first = await render({
      [READ]: ok(fyMonday({ look: null })),
      [since]: ok(fyMonday({ look: '1970-01-01T00:00:00.000Z' })),
    });
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.at(-1)?.path).toBe(
      `/me/for-you?since=${encodeURIComponent('1970-01-01T00:00:00.000Z')}${VISIT}`,
    );
    expect(words((again.nativeElement as HTMLElement).querySelector('.showing'))).toBe(
      'This is your first look.',
    );
  });

  it('draws nothing but the header while the read is on its way, the skeleton only after the busy delay, then the rows fading in', async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, gate);
    expect(words(el.querySelector('h1'))).toBe('For you');
    const state = el.querySelector('app-page-state');
    expect(state?.querySelector('[role="status"]')?.textContent?.trim()).toBe('Loading For you…');
    // The placeholder is hidden and waits the app's busy delay before it fades in (page-state).
    expect(state?.querySelector('.placeholder')?.getAttribute('aria-hidden')).toBe('true');
    expect(state?.querySelectorAll('.placeholder .wl-skeleton').length).toBeGreaterThan(0);
    expect(el.querySelector('.showing, section')).toBeNull();
    open();
    await tick(0);
    expect(el.querySelector('app-page-state')).toBeNull();
    expect(el.querySelector('.desk')?.classList.contains('wl-fade-in')).toBe(true);
  });

  it('fails with its own words and Try again, leaving the mark as it was and stamping nothing', async () => {
    const { el, server, probe, tick } = await render({
      [READ]: [{ status: 500, body: { statusCode: 500, code: 'x', message: 'x' } }, ok(fyMonday())],
    });
    expect(words(el.querySelector('[role="alert"]'))).toBe('For you could not be loaded.');
    expect(probe.cleared).not.toHaveBeenCalled();
    expect(server.calls.some((call) => call.method === 'POST')).toBe(false);
    el.querySelector<HTMLButtonElement>('app-page-state button')?.click();
    await tick(0);
    await tick(0);
    expect(keys(part(el, 'Needs you'))).toHaveLength(FY_NEEDS.length);
    expect(probe.cleared).toHaveBeenCalledTimes(1);
  });

  it('goes to the issue’s page on Enter (a click with no pointer count is the link’s)', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) });
    // `click()` is the click Enter makes on a link (detail 0): the gesture leaves it to the link.
    el.querySelector<HTMLAnchorElement>('a[href="/issues/DSP-253"]')?.click();
    await tick(0);
    expect(TestBed.inject(Router).url).toBe('/issues/DSP-253');
  });

  it('has no digit in its headings, its parts’ headings or its since-line (times aside)', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    for (const node of el.querySelectorAll('h1, h2, .wl-lead'))
      expect(node.textContent).not.toMatch(/\d/);
    const line = el.querySelector('.showing')?.cloneNode(true) as HTMLElement;
    line.querySelector('time')?.remove();
    expect(line.textContent).not.toMatch(/\d/);
  });
});

// For you plan, delivery 2b: the issue preview's pane on For you, as the issue list hosts it.
describe('ForYouPage with the issue preview’s pane (For you design, "The page": walking)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const url = () => TestBed.inject(Router).url;
  /** The table row's link of `key`: the strip links some keys too. */
  const link = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLAnchorElement>(`tr[data-for-you="${key}"] a[data-peek]`)!;
  const press = (target: Element, key: string, more: KeyboardEventInit = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
    );
  const reads = (server: { calls: { method: string; path: string }[] }) =>
    server.calls.filter((call) => call.method === 'GET' && call.path.startsWith('/me/for-you'));
  /** The walk's order: the desk's rows as drawn. */
  const ORDER = walkOrder(fyMonday(), false);

  it('provides the preview’s gesture and hosts its pane on ?peek, the row current in the list’s fill', async () => {
    const { el, fixture } = await render(
      { [READ]: ok(fyMonday()) },
      undefined,
      '/?peek=DSP-253',
      DeferBlockBehavior.Manual,
    );
    expect(fixture.debugElement.injector.get(PreviewGesture)).toBeInstanceOf(PreviewGesture);
    // The deferred block, as the issue list's: its loading surface with Close, then the preview itself.
    const [pane] = await fixture.getDeferBlocks();
    await pane!.render(DeferBlockState.Loading);
    expect(el.querySelector('.pane-waiting button')?.getAttribute('aria-label')).toBe(
      'Close the preview',
    );
    await pane!.render(DeferBlockState.Complete);
    expect(el.querySelector('app-issue-preview')).not.toBeNull();
    expect(
      [...el.querySelectorAll<HTMLAnchorElement>('tr.wl-row a.title')].map((each) => [
        each.dataset['peek'],
        each.getAttribute('aria-current'),
      ]),
    ).toEqual(ORDER.map((key) => [key, key === 'DSP-253' ? 'true' : null]));
  });

  it('gives the browser its own scroll restoring back when the page goes with the pane open', async () => {
    const { el, fixture, tick } = await render({ [READ]: ok(fyMonday()) });
    link(el, 'DSP-253').dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }),
    );
    await tick(0);
    expect([url(), history.scrollRestoration]).toEqual(['/?peek=DSP-253', 'manual']);
    fixture.destroy();
    expect(history.scrollRestoration).toBe('auto');
  });

  it('draws no pane without ?peek: its chunk is only asked for when the page is idle', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    expect(el.querySelector('app-issue-preview')).toBeNull();
  });

  it('opens the pane with a plain click, Space and Alt-click, carrying ?peek in the address', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) });
    link(el, 'DSP-253').dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }),
    );
    await tick(0);
    expect(url()).toBe('/?peek=DSP-253');
    // Space on the open row closes it, on another walks to it.
    link(el, 'DSP-224').focus();
    press(link(el, 'DSP-224'), ' ');
    await tick(0);
    expect(url()).toBe('/?peek=DSP-224');
    link(el, 'IDEA-11').dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0, altKey: true }),
    );
    await tick(0);
    expect(url()).toBe('/?peek=IDEA-11');
  });

  it('walks with J and K in the desk’s order, from Needs you into my work and on to Moved, focus on the walked row', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=DPF-88');
    // From the last row of Needs you to the first of In progress, and back.
    expect(FY_NEEDS.at(-1)?.issue.key).toBe('DPF-88');
    link(el, 'DPF-88').focus();
    press(link(el, 'DPF-88'), 'j');
    await tick(0);
    expect([url(), document.activeElement === link(el, 'DSP-216')]).toEqual([
      '/?peek=DSP-216',
      true,
    ]);
    press(link(el, 'DSP-216'), 'k');
    await tick(0);
    expect(url()).toBe('/?peek=DPF-88');
    // From the last row of Done lately to the first of Moved on what you follow.
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-239');
    await tick(0);
    press(link(el, 'DSP-239'), 'j');
    await tick(0);
    expect([url(), document.activeElement === link(el, 'IDEA-11')]).toEqual([
      '/?peek=IDEA-11',
      true,
    ]);
    // The last row: said, nothing walks.
    await TestBed.inject(Router).navigateByUrl('/?peek=DPF-84');
    await tick(0);
    press(link(el, 'DPF-84'), 'j');
    await tick(100);
    expect([url(), document.querySelector('[aria-live="polite"]')?.textContent]).toEqual([
      '/?peek=DPF-84',
      'DPF-84 is the last issue here.',
    ]);
  });

  it('closes the pane with Escape on a row, by the preview’s close rule', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=DSP-253');
    link(el, 'DSP-253').focus();
    press(link(el, 'DSP-253'), 'Escape');
    await tick(0);
    expect(url()).toBe('/');
  });

  it('has no pane under 900 px: ?peek goes to the issue’s page', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 900px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=DSP-253');
    await tick(0);
    expect(url()).toBe('/issues/DSP-253');
  });

  it('turns a row quiet in place when the pane opens it, never reading the list again', async () => {
    const { el, server, tick } = await render({ [READ]: ok(fyMonday()) });
    const row = () => link(el, 'DSP-253').closest('tr');
    expect(row()?.classList.contains('unread')).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-253');
    await tick(0);
    expect(row()?.classList.contains('unread')).toBe(false);
    expect(keysOf(el)).toEqual(ORDER);
    expect(reads(server)).toHaveLength(1);
  });

  it('says each act in the pane on its row in place: a comment, a status sent, another change; no toast, no move, no read', async () => {
    const { el, fixture, server, tick } = await render(
      { [READ]: ok(fyMonday()) },
      undefined,
      '/?peek=DSP-253',
    );
    const page = fixture.componentInstance as unknown as {
      patch(issue: Issue): void;
      commented(key: string): void;
    };
    const why = (key: string) => words(link(el, key).closest('tr')?.querySelector('.why .acted'));
    const issue = (key: string, status: string) =>
      ({ key, status: { name: status } }) as unknown as Issue;
    page.commented('DSP-253');
    await tick(0);
    expect(why('DSP-253')).toBe('You commented at 09:40');
    page.patch(issue('DSP-224', 'Ready for QA'));
    await tick(0);
    expect(why('DSP-224')).toBe('You sent it to Ready for QA at 09:40');
    // The same status again (a title, a field): another change.
    page.patch(issue('DSP-224', 'Ready for QA'));
    page.patch(issue('DPF-88', 'In progress'));
    await tick(0);
    expect([why('DSP-224'), why('DPF-88')]).toEqual([
      'You changed it at 09:40',
      'You changed it at 09:40',
    ]);
    // An issue For you does not list is nobody's row.
    page.patch(issue('DSP-999', 'Done'));
    await tick(0);
    expect(keysOf(el)).toEqual(ORDER);
    expect(TestBed.inject(ToastService).message()).toBeNull();
    expect(reads(server)).toHaveLength(1);
  });

  // Review 1 (blocker): the line tells the person's act from what the pane drew, never from the read's status, which someone else may have moved since.
  it('tells a status sent from what the pane drew: a move by someone else since the read is not the person’s', async () => {
    const { el, fixture, tick } = await render(
      { [READ]: ok(fyMonday()) },
      undefined,
      '/?peek=DSP-253',
    );
    const page = fixture.componentInstance as unknown as {
      drew(issue: Issue): void;
      patch(issue: Issue): void;
    };
    const why = () => words(link(el, 'DSP-253').closest('tr')?.querySelector('.why .acted'));
    const issue = (status: string) =>
      ({ key: 'DSP-253', status: { name: status } }) as unknown as Issue;
    // Read with To do; Piotr moved it meanwhile, so the pane draws In progress; a priority save.
    page.drew(issue('In progress'));
    page.drew(issue('In progress'));
    page.patch(issue('In progress'));
    await tick(0);
    expect(why()).toBe('You changed it at 09:40');
    // A status sent: the pane draws it before the answer, and that drawing is the save's own.
    page.drew(issue('Ready for QA'));
    page.patch(issue('Ready for QA'));
    await tick(0);
    expect(why()).toBe('You sent it to Ready for QA at 09:40');
    // Closed, moved again by someone else, opened again: the new drawing is what the person saw.
    await TestBed.inject(Router).navigateByUrl('/');
    await tick(0);
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-253');
    await tick(0);
    page.drew(issue('Review'));
    page.patch(issue('Review'));
    await tick(0);
    expect(why()).toBe('You changed it at 09:40');
  });

  it('keeps an act’s line when its row is opened again', async () => {
    const { el, fixture, tick } = await render({ [READ]: ok(fyMonday()) });
    (fixture.componentInstance as unknown as { commented(key: string): void }).commented('DSP-224');
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-224');
    await tick(0);
    expect(words(link(el, 'DSP-224').closest('tr')?.querySelector('.why .acted'))).toBe(
      'You commented at 09:40',
    );
  });

  // Review 1: as the issue list's, J and K never walk from an issue that is not a row (a pasted address, a row gone).
  it('walks nowhere and says nothing while the pane shows an issue that is not a row', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=DSP-999');
    const live = () => document.querySelector('[aria-live="polite"]');
    live()?.replaceChildren();
    link(el, 'DSP-253').focus();
    press(link(el, 'DSP-253'), 'j');
    press(link(el, 'DSP-253'), 'k');
    await tick(100);
    expect([url(), live()?.textContent ?? '']).toEqual(['/?peek=DSP-999', '']);
  });

  it('tells the pane whether its issue is an idea', async () => {
    const { fixture, tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=IDEA-11');
    const idea = () =>
      (
        fixture.debugElement.query(By.directive(IssuePreview)).componentInstance as IssuePreview
      ).idea();
    expect(idea()).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-253');
    await tick(0);
    expect(idea()).toBe(false);
  });

  it('keeps the acts for the visit: a return draws the same lines', async () => {
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const first = await render({ [READ]: ok(fyMonday()), [since]: ok(fyMonday()) });
    (first.fixture.componentInstance as unknown as { commented(key: string): void }).commented(
      'DSP-224',
    );
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const el = again.nativeElement as HTMLElement;
    expect(words(link(el, 'DSP-224').closest('tr')?.querySelector('.why .acted'))).toBe(
      'You commented at 09:40',
    );
  });

  it('shows a status sent in the pane in the row’s Status cell, in place, with no move', async () => {
    const { el, fixture, server, tick } = await render(
      { [READ]: ok(fyMonday()) },
      undefined,
      '/?peek=DPF-3',
    );
    const page = fixture.componentInstance as unknown as {
      drew(issue: Issue): void;
      patch(issue: Issue): void;
    };
    const issue = (name: string, color: string) =>
      ({ key: 'DPF-3', status: { name, color } }) as unknown as Issue;
    const status = () => link(el, 'DPF-3').closest('tr')?.querySelector('td.status');
    expect(words(status())).toBe('To do');
    page.drew(issue('To do', 'st-todo'));
    page.patch(issue('In progress', 'st-progress'));
    await tick(0);
    expect(words(status())).toBe('In progress');
    expect(status()?.querySelector('.name')?.classList.contains('wl-fade-in')).toBe(true);
    expect(words(link(el, 'DPF-3').closest('tr')?.querySelector('.why .acted'))).toBe(
      'You sent it to In progress at 09:40',
    );
    // It stays in Next, in its place; In progress is as it was; nothing read again.
    expect(keys(part(el, 'Next'))).toEqual(keysIn(FY_WORK.next.slice(0, 4)));
    expect(keys(part(el, 'In progress'))).toEqual(keysIn(FY_WORK.progress));
    expect(reads(server)).toHaveLength(1);
  });

  it('keeps Show all for the visit: a return draws all of Next', async () => {
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const first = await render({ [READ]: ok(fyMonday()), [since]: ok(fyMonday()) });
    expect(keys(part(first.el, 'Next'))).toHaveLength(4);
    first.el.querySelector<HTMLButtonElement>('button.show-all')!.click();
    await first.tick(0);
    expect(keys(part(first.el, 'Next'))).toEqual(keysIn(FY_WORK.next));
    expect(document.activeElement).toBe(link(first.el, FY_WORK.next[4]!.issue.key));
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const el = again.nativeElement as HTMLElement;
    expect([keys(part(el, 'Next')), el.querySelector('button.show-all')]).toEqual([
      keysIn(FY_WORK.next),
      null,
    ]);
    // J and K walk Next as drawn: all of it.
    expect(walkOrder(fyMonday(), true)).toContain(FY_WORK.next[4]!.issue.key);
  });

  it('puts the strip under Needs you under 900 px and above the desk from 900', async () => {
    const wide = await render({ [READ]: ok(fyMonday()) });
    const above = wide.el.querySelector('app-coming-strip');
    expect([above?.classList.contains('narrow'), above?.closest('app-for-you-desk')]).toEqual([
      false,
      null,
    ]);
    TestBed.resetTestingModule();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 900px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { el } = await render({ [READ]: ok(fyMonday()) });
    const strips = [...el.querySelectorAll('app-coming-strip')];
    expect(strips).toHaveLength(1);
    expect(strips[0]?.classList.contains('narrow')).toBe(true);
    expect(
      strips[0]?.closest('tbody')?.previousElementSibling?.getAttribute('aria-labelledby'),
    ).toBe('wl-fy-needs');
  });

  // Review Focus 3: the pane re-lays the desk (it stacks at 1440, the reserve narrows it at 1920), so the page scrolls by how far the clicked row moved.
  it('holds the opened row under the hand: it scrolls by how far the row moved when the pane opened or closed', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) });
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    // The row lies lower once the pane is docked (the since-line says so with .paned).
    const row = link(el, 'DSP-215');
    row.getBoundingClientRect = () =>
      ({ top: el.querySelector('.since.paned') ? 760 : 610 }) as DOMRect;
    row.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }),
    );
    await tick(0);
    expect(url()).toBe('/?peek=DSP-215');
    expect(scroll.mock.calls).toEqual([[0, 150]]);
    // J and K with the pane open re-lay nothing: no hold.
    press(row, 'j');
    await tick(0);
    expect(scroll.mock.calls).toHaveLength(1);
    press(link(el, 'DSP-239'), 'k');
    await tick(0);
    // Closed: the table's row of the open key is held.
    await TestBed.inject(Router).navigateByUrl('/');
    await tick(0);
    expect(url()).toBe('/');
    expect(scroll.mock.calls).toEqual([
      [0, 150],
      [0, -150],
    ]);
  });

  // Review-foryou minor 6: Back to For you left with the pane open put the row about 15 to 50 px lower, where focusing it scrolled it. Review-phone: Back from a row's issue page (Enter, a tap) left the focus on the heading and the page at its top.
  it('puts the open row back where it stood in the window on Back to For you left with the pane open or for the row’s page; a link there does not', async () => {
    const seen = [];
    for (const way of [
      'Back',
      'Back, the heading focused first',
      'Back from the row’s page',
      'a link',
    ] as const) {
      // The pane's own surface stays undrawn: only the desk is under test.
      const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
      const first = await render(
        { [READ]: ok(fyMonday()), [since]: ok(fyMonday()) },
        undefined,
        '/',
        DeferBlockBehavior.Manual,
      );
      const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
      const rect = HTMLElement.prototype.getBoundingClientRect;
      let top = 456;
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.matches('tr[data-for-you="DSP-215"] a[data-peek]')
          ? new DOMRect(0, top, 320, 24)
          : rect.call(this);
      });
      const router = TestBed.inject(Router);
      if (way === 'Back from the row’s page') await router.navigateByUrl('/issues/DSP-215');
      else {
        link(first.el, 'DSP-215').dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }),
        );
        await first.tick(0);
        await router.navigateByUrl('/issues/DSP-239');
      }
      first.fixture.destroy();
      // The page drawn again lays the row 15 px higher than it stood.
      top = 441;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      let fixture: ComponentFixture<ForYouPage> | undefined;
      if (way === 'a link') {
        await router.navigateByUrl('/?peek=DSP-215');
        fixture = TestBed.createComponent(ForYouPage);
      } else {
        // The read slower than the app's own settling: the app gives the page's heading the focus before the rows are drawn (app.ts).
        let answer = () => undefined as void;
        const slow = new Promise<void>((done) => (answer = done));
        if (way !== 'Back') {
          const served = vi.mocked(globalThis.fetch).getMockImplementation()!;
          vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
            if (String(input).startsWith('/api/v1/me/for-you?')) await slow;
            return served(input, init);
          });
        } else answer();
        // As the app's router does: Back reaches it, and it draws the page inside that navigation.
        router.setUpLocationChangeListener();
        const drawing = router.events.subscribe((event) => {
          if (event instanceof GuardsCheckEnd && !fixture)
            fixture = TestBed.createComponent(ForYouPage);
        });
        TestBed.inject(Location).back();
        await vi.waitFor(() => expect(fixture).toBeDefined());
        drawing.unsubscribe();
        if (way !== 'Back') {
          await fakeClock(fixture!)(0);
          const heading = (fixture!.nativeElement as HTMLElement).querySelector<HTMLElement>('h1')!;
          heading.tabIndex = -1;
          heading.focus();
          expect(document.activeElement).toBe(heading);
          answer();
        }
      }
      const settle = fakeClock(fixture!);
      await settle(0);
      await settle(0);
      const row = link(fixture!.nativeElement as HTMLElement, 'DSP-215');
      seen.push([
        way,
        router.url,
        document.activeElement === row,
        focus.mock.calls[focus.mock.contexts.indexOf(row)],
        scroll.mock.calls,
      ]);
      fixture!.destroy();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
    expect(seen).toEqual([
      ['Back', '/?peek=DSP-215', true, [{ preventScroll: true }], [[0, -15]]],
      [
        'Back, the heading focused first',
        '/?peek=DSP-215',
        true,
        [{ preventScroll: true }],
        [[0, -15]],
      ],
      ['Back from the row’s page', '/', true, [{ preventScroll: true }], [[0, -15]]],
      ['a link', '/?peek=DSP-215', true, [], []],
    ]);
  });

  it('walks, focuses and returns focus to the table’s row of a key that the strip also links', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) });
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const inStrip = el.querySelector<HTMLAnchorElement>('app-coming-strip a[data-peek="DSP-216"]')!;
    expect(inStrip).not.toBeNull();
    // The hold measures the link that was clicked: the strip's.
    inStrip.getBoundingClientRect = () =>
      ({ top: el.querySelector('.since.paned') ? 130 : 120 }) as DOMRect;
    inStrip.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }),
    );
    await tick(0);
    expect([url(), scroll.mock.calls]).toEqual(['/?peek=DSP-216', [[0, 10]]]);
    // The walk goes from the table's row, focus on the table's rows, never the strip's links.
    press(inStrip, 'j');
    await tick(0);
    expect([url(), document.activeElement === link(el, 'IDEA-7')]).toEqual(['/?peek=IDEA-7', true]);
    press(link(el, 'IDEA-7'), 'k');
    await tick(0);
    expect(document.activeElement).toBe(link(el, 'DSP-216'));
    expect(link(el, 'DSP-216').closest('tr')).not.toBeNull();
  });

  it('answers R on the page with the pane open: the caret into the pane’s comment, as Write a comment opens it', async () => {
    const { el, fixture, tick } = await render(
      { [READ]: ok(fyMonday()) },
      undefined,
      '/?peek=DSP-253',
    );
    // The pane's composer row, as the issue's Activity draws it.
    const composer = document.createElement('app-comment-composer');
    const write = document.createElement('button');
    write.className = 'write';
    const clicked = vi.fn();
    write.addEventListener('click', clicked);
    composer.append(write);
    // Inside the pane's own holder, where its Activity stands.
    const pane = el.querySelector('app-issue-preview [data-key-holder]')!;
    pane.append(composer);
    const title = document.createElement('h1');
    title.className = 'title';
    const titled = document.createElement('app-issue-title');
    titled.append(title);
    pane.append(titled);
    link(el, 'DSP-253').focus();
    // A comment R did not open leaves focus where it is.
    (fixture.componentInstance as unknown as { commented(key: string): void }).commented('DSP-253');
    await tick(0);
    expect(document.activeElement).toBe(link(el, 'DSP-253'));
    press(link(el, 'DSP-253'), 'r');
    await tick(0);
    expect(clicked).toHaveBeenCalledTimes(1);
    // Posted: focus on the pane's title, so J walks on at once.
    (fixture.componentInstance as unknown as { commented(key: string): void }).commented('DSP-253');
    await tick(0);
    expect(document.activeElement).toBe(title);
    // Not in a field, with a modifier, or with focus inside the pane (another holder).
    press(link(el, 'DSP-253'), 'r', { metaKey: true });
    write.focus();
    press(write, 'r');
    const field = document.createElement('input');
    el.append(field);
    press(field, 'r');
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  // The pane's Activity is drawn after its header, later on a busy machine: an R pressed before its comment row is there waits for it, instead of being dropped (polish 2026-12-05).
  it('keeps an R pressed before the pane drew its comment row, and answers it when the row is drawn', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, undefined, '/?peek=DSP-253');
    const pane = el.querySelector('app-issue-preview [data-key-holder]')!;
    const composerRow = (withWrite: boolean) => {
      const composer = document.createElement('app-comment-composer');
      const write = document.createElement('button');
      write.className = 'write';
      const clicked = vi.fn();
      write.addEventListener('click', clicked);
      if (withWrite) composer.append(write);
      return { composer, clicked };
    };
    const drawn = async (composer: Element) => {
      pane.querySelector('app-comment-composer')?.remove();
      pane.append(composer);
      TestBed.inject(ApplicationRef).tick();
      await tick(0);
    };
    link(el, 'DSP-253').focus();
    expect(press(link(el, 'DSP-253'), 'r')).toBe(false);
    const first = composerRow(true);
    await drawn(first.composer);
    expect(first.clicked).toHaveBeenCalledTimes(1);
    // Answered once: a later drawing opens nothing.
    const again = composerRow(true);
    await drawn(again.composer);
    expect(again.clicked).not.toHaveBeenCalled();

    // Dropped when the pane walks on before the row is drawn.
    pane.querySelector('app-comment-composer')?.remove();
    link(el, 'DSP-253').focus();
    press(link(el, 'DSP-253'), 'r');
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-224');
    await tick(0);
    const walked = composerRow(true);
    await drawn(walked.composer);
    expect(walked.clicked).not.toHaveBeenCalled();

    // Dropped when focus moved meanwhile, and when the row came without Write a comment (a Viewer).
    pane.querySelector('app-comment-composer')?.remove();
    link(el, 'DSP-224').focus();
    press(link(el, 'DSP-224'), 'r');
    link(el, 'DSP-253').focus();
    const moved = composerRow(true);
    await drawn(moved.composer);
    expect(moved.clicked).not.toHaveBeenCalled();
    pane.querySelector('app-comment-composer')?.remove();
    link(el, 'DSP-224').focus();
    press(link(el, 'DSP-224'), 'r');
    await drawn(composerRow(false).composer);
    const later = composerRow(true);
    await drawn(later.composer);
    expect(later.clicked).not.toHaveBeenCalled();
  });

  it('leaves R alone without the pane', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    link(el, 'DSP-253').focus();
    expect(press(link(el, 'DSP-253'), 'r')).toBe(true);
  });
});

const keysOf = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLAnchorElement>('tr.wl-row a.title')].map(
    (each) => each.dataset['peek'],
  );

describe('ForYouPage, F on a row (For you plan task 3.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });
  const follow = (following: boolean, why: string | null, hand: string | null = null): Reply => ({
    status: 200,
    body: { following, why, hand, waiting: null },
  });

  it('stops following the focused row’s issue, says so on the row in place with Undo, and Undo brings its reason back', async () => {
    const key = FY_FOLLOW[0]!.issue.key;
    const { el, fixture, server, tick } = await render({
      [READ]: ok(fyMonday()),
      [`GET /issues/${key}/follow`]: follow(true, 'wrote'),
      [`PUT /issues/${key}/follow`]: [follow(false, null), follow(true, 'wrote')],
    });
    document.body.append(el);
    const row = () => el.querySelector<HTMLElement>(`tr[data-for-you="${key}"]`)!;
    const reason = words(row().querySelector('.why'));
    const link = row().querySelector<HTMLElement>('a')!;
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    await tick(0);
    await fixture.whenStable();
    const toasts = TestBed.inject(ToastService);
    // The words stand over the reason, which keeps its room unseen (the row never changes height).
    expect([
      words(row().querySelector('.why .acted')),
      toasts.message(),
      keys(part(el, 'Moved on what you follow'))[0],
      document.activeElement,
    ]).toEqual(['You stopped following it', `You no longer follow ${key}.`, key, link]);
    toasts.current()?.action?.run();
    await tick(0);
    await fixture.whenStable();
    expect([
      words(row().querySelector('.why')),
      toasts.message(),
      server.calls.filter((call) => call.method === 'PUT').map((call) => call.body),
      document.activeElement === row().querySelector('a'),
    ]).toEqual([reason, `You follow ${key}.`, [{ state: 'stop' }, { state: 'default' }], true]);
  });

  // With the pane open, F is the open issue's, whichever row holds the focus (the join of deliveries 2b and 3).
  it('follows the issue open in the pane, not the focused row’s, while the pane is open', async () => {
    const [focused, open] = [FY_NEEDS[0]!.issue.key, FY_FOLLOW[0]!.issue.key];
    const { el, fixture, server, tick } = await render(
      {
        [READ]: ok(fyMonday()),
        [`GET /issues/${open}/follow`]: follow(true, 'wrote'),
        [`PUT /issues/${open}/follow`]: follow(false, null),
      },
      undefined,
      `/?peek=${open}`,
      DeferBlockBehavior.Manual,
    );
    document.body.append(el);
    const link = el.querySelector<HTMLElement>(`tr[data-for-you="${focused}"] a`)!;
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    await tick(0);
    await fixture.whenStable();
    expect([
      server.calls.filter((call) => call.method === 'PUT').map((call) => call.path),
      words(el.querySelector(`tr[data-for-you="${open}"] .why .acted`)),
      el.querySelector(`tr[data-for-you="${focused}"] .why .acted`),
    ]).toEqual([[`/issues/${open}/follow`], 'You stopped following it', null]);
  });

  it('says "You follow it again" after following a row again, and nothing without a focused row', async () => {
    const key = FY_NEEDS[0]!.issue.key;
    const { el, fixture, server, tick } = await render({
      [READ]: ok(fyMonday()),
      [`GET /issues/${key}/follow`]: follow(false, null),
      [`PUT /issues/${key}/follow`]: follow(true, 'chosen'),
    });
    document.body.append(el);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    await tick(0);
    expect(server.calls.some((call) => call.path.endsWith('/follow'))).toBe(false);
    const link = el.querySelector<HTMLElement>(`tr[data-for-you="${key}"] a`)!;
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    await tick(0);
    await fixture.whenStable();
    expect(words(el.querySelector(`tr[data-for-you="${key}"] .why .acted`))).toBe(
      'You follow it again',
    );
  });
});

describe('ForYouPage, a mention that waits (For you plan task 4c.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });
  const COMMENT = '019aa0c0-0000-7000-8000-0000000007c1';
  const asked = (key: string, opened: boolean) => ({
    ...fyItem(key, `Tablet lock ${key}`, [fyAct('mentioned', FY_PIOTR, fyAt(30, 8, 52))], {
      opened,
      waits: { since: fyAt(30, 8, 52), by: FY_PIOTR, commentId: COMMENT },
    }),
    quote: { commentId: COMMENT, text: 'can you check the tablets?' },
  });
  const WAITING = fyMonday({
    needs: [asked('DSP-221', false), asked('DSP-230', true), ...FY_NEEDS],
  });
  const row = (el: HTMLElement, key: string) =>
    el.querySelector<HTMLElement>(`tr[data-for-you="${key}"]`)!;
  const releases = (server: { calls: { method: string; path: string; body: unknown }[] }) =>
    server.calls
      .filter((call) => call.path.includes('/release'))
      .map((call) => [call.path, call.body]);
  const press = (target: HTMLElement, key: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  it('says the mention on an unopened row, and on an opened one that it waits, with Nothing to answer', async () => {
    const { el } = await render({ [READ]: ok(WAITING) });
    expect([
      words(row(el, 'DSP-221').querySelector('.why')),
      row(el, 'DSP-221').querySelector('button'),
      row(el, 'DSP-221').classList.contains('unread'),
    ]).toEqual(['Piotr mentioned you: “can you check the tablets?”', null, true]);
    expect([
      words(row(el, 'DSP-230').querySelector('.why')),
      words(row(el, 'DSP-230').querySelector('button.release')),
      row(el, 'DSP-230').classList.contains('unread'),
    ]).toEqual([
      'Waiting on your answer since 08:52 · Piotr mentioned you: “can you check the tablets?” Nothing to answer',
      'Nothing to answer',
      true,
    ]);
  });

  it('releases the focused row with X only where a mention waits, says so in place with the toast, and Undo brings it back', async () => {
    const { el, fixture, server, tick } = await render({
      [READ]: ok(WAITING),
      'POST /issues/DSP-221/release': { status: 200, body: { previous: null } },
      'POST /issues/DSP-221/release/undo': { status: 204 },
    });
    document.body.append(el);
    const quiet = row(el, FY_NEEDS[2]!.issue.key).querySelector<HTMLElement>('a')!;
    quiet.focus();
    press(quiet, 'x');
    await tick(0);
    expect(releases(server)).toEqual([]);
    const link = row(el, 'DSP-221').querySelector<HTMLElement>('a')!;
    link.focus();
    press(link, 'x');
    await tick(0);
    await fixture.whenStable();
    const toasts = TestBed.inject(ToastService);
    expect([
      words(row(el, 'DSP-221').querySelector('.why .acted')),
      row(el, 'DSP-221').classList.contains('unread'),
      toasts.message(),
      keys(part(el, 'Needs you'))[0],
    ]).toEqual([
      'You said there was nothing to answer at 09:40',
      false,
      'Nothing to answer on DSP-221.',
      'DSP-221',
    ]);
    // Released, nothing waits: X again does nothing.
    press(link, 'x');
    await tick(0);
    toasts.current()?.action?.run();
    await tick(0);
    await fixture.whenStable();
    expect([
      releases(server),
      row(el, 'DSP-221').querySelector('.why .acted'),
      row(el, 'DSP-221').classList.contains('unread'),
      document.activeElement === row(el, 'DSP-221').querySelector('a'),
    ]).toEqual([
      [
        ['/issues/DSP-221/release', {}],
        ['/issues/DSP-221/release/undo', { previous: null }],
      ],
      null,
      true,
      true,
    ]);
  });

  it('releases with the row’s own button, focus going to the row as the button leaves', async () => {
    const { el, fixture, server, tick } = await render({
      [READ]: ok(WAITING),
      'POST /issues/DSP-230/release': { status: 200, body: { previous: null } },
    });
    document.body.append(el);
    const button = row(el, 'DSP-230').querySelector<HTMLButtonElement>('button.release')!;
    button.focus();
    button.click();
    await tick(0);
    await fixture.whenStable();
    await tick(0);
    expect([
      releases(server).map(([path]) => path),
      row(el, 'DSP-230').querySelector('button.release'),
      document.activeElement === row(el, 'DSP-230').querySelector('a'),
    ]).toEqual([['/issues/DSP-230/release'], null, true]);
  });

  it('releases the issue open in the pane, not the focused row’s, while the pane is open', async () => {
    const { el, fixture, server, tick } = await render(
      {
        [READ]: ok(WAITING),
        'POST /issues/DSP-230/release': { status: 200, body: { previous: null } },
      },
      undefined,
      '/?peek=DSP-230',
      DeferBlockBehavior.Manual,
    );
    document.body.append(el);
    const link = row(el, 'DSP-221').querySelector<HTMLElement>('a')!;
    link.focus();
    press(link, 'x');
    await tick(0);
    await fixture.whenStable();
    expect([
      releases(server).map(([path]) => path),
      words(row(el, 'DSP-230').querySelector('.why .acted')),
    ]).toEqual([['/issues/DSP-230/release'], 'You said there was nothing to answer at 09:40']);
  });

  it('takes a comment in the pane as the answer: the row says so, quiet, with no button', async () => {
    const { el, fixture, tick } = await render(
      { [READ]: ok(WAITING) },
      undefined,
      '/?peek=DSP-230',
    );
    (fixture.componentInstance as unknown as { commented(key: string): void }).commented('DSP-230');
    await tick(0);
    expect([
      words(row(el, 'DSP-230').querySelector('.why .acted')),
      row(el, 'DSP-230').querySelector('button.release'),
      row(el, 'DSP-230').classList.contains('unread'),
    ]).toEqual(['You commented at 09:40', null, false]);
  });

  // Delivery 2b's second fault, mended in 4c: only the pane's own key hint shows while it is docked.
  it('fades the page’s key hint while the pane is docked, and shows it again when the pane closes', async () => {
    const { el, tick } = await render({ [READ]: ok(WAITING) });
    expect(el.querySelector('.since')?.classList.contains('paned')).toBe(false);
    // A sheet wide enough to dock the pane beside the card.
    const main = document.createElement('main');
    document.body.append(main);
    main.append(el);
    vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1200, 900));
    await TestBed.inject(Router).navigateByUrl('/?peek=DSP-221');
    await tick(0);
    expect(el.querySelector('.since')?.classList.contains('paned')).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/');
    await tick(0);
    expect(el.querySelector('.since')?.classList.contains('paned')).toBe(false);
    main.remove();
  });
});
