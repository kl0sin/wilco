import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BoardCard, Blocker, EpicRef, ForYouItem } from '@wilco/contracts';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { FOOT_LINES } from '../session/for-you.client';
import { declared, runningTransition } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { windowDays, type CardMove } from './board';
import { BoardCardView, stuckFits } from './board-card';
import { EPIC_FILTER, type EpicFilter } from './epic-filter';
import { BOARD, boardCard, PEOPLE, status } from './testing';

const DAYS = windowDays(BOARD);
const MOVES: CardMove[] = [
  { kind: 'status', status: status('Reopened') },
  { kind: 'status', status: status('Code review') },
  { kind: 'up', place: { before: 'FLT-527' } },
  { kind: 'down', place: { after: 'FLT-508' } },
  { kind: 'top', place: { before: 'FLT-527' } },
  { kind: 'bottom', place: { after: 'FLT-508' } },
  { kind: 'backlog' },
  { kind: 'copy' },
];

@Component({
  imports: [BoardCardView],
  template: `<span id="hint" i18n>Move a card with Alt and the arrow keys.</span>
    <app-board-card
      [card]="card()"
      [days]="days"
      [today]="today()"
      [canMove]="canMove()"
      [moves]="moves()"
      [hintId]="'hint'"
      [sheet]="sheet()"
      (picked)="picked.push($event)"
    />`,
})
class Host {
  readonly card = signal<BoardCard>(BOARD.cards[1]!);
  readonly canMove = signal(false);
  readonly moves = signal<readonly CardMove[]>([]);
  readonly today = signal('2026-11-23');
  readonly sheet = signal(false);
  readonly days = DAYS;
  readonly picked: CardMove[] = [];
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

const OFFLINE: EpicRef = {
  key: 'FLT-180',
  title: 'Driver app works offline in tunnels and car parks',
  color: 'violet',
};

async function render(
  card: BoardCard = BOARD.cards[1]!,
  canMove = false,
  epicFilter: EpicFilter | null = null,
  lines?: ReadonlyMap<string, ForYouItem>,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...(epicFilter ? [{ provide: EPIC_FILTER, useValue: epicFilter }] : []),
      ...(lines ? [{ provide: FOOT_LINES, useValue: signal(lines) }] : []),
      { provide: NOW, useValue: () => new Date('2026-11-23T09:00:00.000Z') },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.card.set(card);
  fixture.componentInstance.canMove.set(canMove);
  fixture.componentInstance.moves.set(canMove ? MOVES : []);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const host = el.querySelector('app-board-card') as HTMLElement;
  const link = () => host.querySelector('a') as HTMLAnchorElement;
  const handle = () => host.querySelector<HTMLButtonElement>('button');
  const described = () =>
    (link().getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => words(document.getElementById(id)))
      .join(' | ');
  return { fixture, el, host, link, handle, described };
}

describe('BoardCardView', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  // For you plan, task 5.2: the foot line in place of the last change while the card has something that needs the person.
  const marked = boardCard('FLT-502', {
    changed: true,
    lastChange: {
      kind: 'transitioned',
      field: 'status',
      newDisplay: 'Code review',
      actor: PEOPLE.anna,
      via: 'web',
      clientName: null,
      at: '2026-11-23T06:00:00.000Z',
    },
  });
  const asking = (more: Partial<Pick<ForYouItem, 'opened'>> = {}) =>
    new Map([
      [
        'FLT-502',
        fyItem(
          'FLT-502',
          'Upload status',
          [fyAct('mentioned', FY_PIOTR, '2026-11-23T07:52:00.000Z')],
          more,
        ),
      ],
    ]);

  it('says what needs the person in place of the last change, the face first, the changed mark untouched', async () => {
    const { host, described } = await render(marked, false, null, asking());
    const last = host.querySelector('.last');
    expect(last?.tagName.toLowerCase()).toBe('app-foot-line');
    expect(words(last)).toMatch(/^Mentioned you · Piotr · \d\d:52$/);
    expect(last?.querySelector('b')?.textContent).toBe('Mentioned you');
    expect(last?.firstElementChild?.tagName.toLowerCase()).toBe('app-face');
    expect(host.querySelector('app-changed-mark')).not.toBeNull();
    expect(described()).toContain('Mentioned you · Piotr');
  });

  it('keeps the last change for what was opened, and draws the line on a card with no last change', async () => {
    const opened = await render(marked, false, null, asking({ opened: true }));
    expect(words(opened.host.querySelector('.last'))).toBe(
      'Anna K. moved this to Code review, 3 hours ago',
    );
    TestBed.resetTestingModule();
    const bare = await render(boardCard('FLT-502'), false, null, asking());
    expect(words(bare.host.querySelector('.last'))).toMatch(/^Mentioned you · Piotr/);
    expect(bare.described()).toContain('Mentioned you · Piotr');
  });

  it('draws a customer’s act in the portal with the customer’s face (review I4)', async () => {
    const { host } = await render(
      boardCard('FLT-502', {
        lastChange: {
          kind: 'commented',
          field: null,
          newDisplay: null,
          actor: { id: '019aa0c0-0000-7000-8000-000000000911', name: 'Lena P.', image: null },
          via: 'portal',
          clientName: null,
          at: '2026-11-23T06:00:00.000Z',
        },
      }),
    );
    expect(words(host.querySelector('.last'))).toContain(
      'Lena P. wrote in the portal, 3 hours ago',
    );
    expect(host.querySelector('.last app-customer-face')).not.toBeNull();
    expect(host.querySelector('.last app-face')).toBeNull();
  });

  it('shows who did what last and when, the title, the key, the size and the strip', async () => {
    const { host, link } = await render(
      boardCard('FLT-502', {
        title: 'Upload status on the job sheet',
        size: 'S',
        lastChange: {
          kind: 'transitioned',
          field: 'status',
          newDisplay: 'Code review',
          actor: PEOPLE.anna,
          via: 'web',
          clientName: null,
          at: '2026-11-23T06:00:00.000Z',
        },
        ticks: ['2026-11-16', '2026-11-23'],
      }),
    );
    expect(words(host.querySelector('.last'))).toBe(
      'Anna K. moved this to Code review, 3 hours ago',
    );
    expect(host.querySelector('.last app-face')).not.toBeNull();
    expect(host.querySelector('.last time')?.getAttribute('datetime')).toBe(
      '2026-11-23T06:00:00.000Z',
    );
    expect(words(link())).toBe('Upload status on the job sheet');
    expect(link().getAttribute('href')).toBe('/issues/FLT-502');
    expect(words(host.querySelector('app-issue-key'))).toBe('FLT-502');
    expect(host.querySelector('app-size-chip')).not.toBeNull();
    const strip = host.querySelector('app-activity-strip') as HTMLElement;
    expect(words(document.getElementById(strip.getAttribute('aria-labelledby') ?? ''))).toBe(
      'Changed on Mon 16 Nov, Mon 23 Nov',
    );
  });

  it('outlines today in the history strip on a working day, and no slot on a weekend', async () => {
    const { fixture, host } = await render();
    expect(host.querySelectorAll('app-activity-strip [data-today]')).toHaveLength(1);
    // Sat 21 Nov, inside the sprint: the meter says no bar is today's, and so does the strip.
    fixture.componentInstance.today.set('2026-11-21');
    await fixture.whenStable();
    expect(host.querySelector('app-activity-strip [data-today]')).toBeNull();
  });

  it('shows the system’s change with the wilco mark, and no line without a last change', async () => {
    const system = await render(
      boardCard('FLT-511', {
        lastChange: {
          kind: 'field_changed',
          field: 'sprint',
          newDisplay: 'Sprint 15',
          actor: null,
          via: 'web',
          clientName: null,
          at: '2026-11-23T09:00:00.000Z',
        },
      }),
    );
    expect(words(system.host.querySelector('.last'))).toBe(
      'wilco moved this to Sprint 15, just now',
    );
    expect(system.host.querySelector('.last app-mark')).not.toBeNull();
    TestBed.resetTestingModule();
    const none = await render(boardCard('FLT-1'));
    expect(none.host.querySelector('.last')).toBeNull();
  });

  it('describes the link with the key row, the last change, the chips and the mark', async () => {
    const { described, link } = await render(BOARD.cards[2]!);
    expect(described()).toContain('FLT-508');
    expect(described()).toContain('Tom R. set the size');
    expect(described()).toContain('Assigned to Tom R.');
    // The mark is an image named by its label, which the description reads.
    const ids = (link().getAttribute('aria-describedby') ?? '').split(' ');
    const named = ids.map((id) => document.getElementById(id)?.querySelector('[aria-label]'));
    expect(named.map((node) => node?.getAttribute('aria-label'))).toContain(
      'Changed since your last visit',
    );
  });

  it('shows the priority glyph above Medium only', async () => {
    const high = await render(boardCard('FLT-1', { priority: 'high' }));
    expect(high.host.querySelector('app-priority-glyph svg')).not.toBeNull();
    TestBed.resetTestingModule();
    const medium = await render(boardCard('FLT-1', { priority: 'medium' }));
    expect(medium.host.querySelector('app-priority-glyph svg')).toBeNull();
  });

  // Code and releases, delivery 2 (design, "The board"): the chip always says the short form; the whole sentence moved to its tip, the link's description keeps it.
  it('shows the stuck chip in its short form, its whole sentence in its tip and its name', async () => {
    const stuck = await render(BOARD.cards[5]!);
    const chip = stuck.host.querySelector('app-chip') as HTMLElement;
    expect(chip.getAttribute('data-tone')).toBe('warn');
    expect(words(chip.querySelector('[aria-hidden="true"]'))).toBe('4 days here');
    expect(chip.getAttribute('title')).toBe('4 days in In progress. Usually 1 day.');
    expect(words(chip.nextElementSibling)).toBe('Stuck: 4 days in In progress, usually 1 day');
    TestBed.resetTestingModule();
    const quick = await render(
      boardCard('FLT-512', { status: status('Code review'), stuck: { days: 7, usualDays: 0 } }),
    );
    const quickChip = quick.host.querySelector('app-chip');
    expect([
      words(quickChip?.querySelector('[aria-hidden="true"]')),
      quickChip?.getAttribute('title'),
    ]).toEqual(['7 days here', '7 days in Code review. Usually under a day.']);
    TestBed.resetTestingModule();
    const one = await render(
      boardCard('FLT-513', { status: status('Code review'), stuck: { days: 1, usualDays: 2 } }),
    );
    const oneChip = one.host.querySelector('app-chip');
    expect([
      words(oneChip?.querySelector('[aria-hidden="true"]')),
      oneChip?.getAttribute('title'),
    ]).toEqual(['1 day here', '1 day in Code review. Usually 2 days.']);
    expect(one.host.textContent).not.toContain('usually 2 days,');
  });

  it('shows the stuck chip first in its chip row, then the labels, and no row without either', async () => {
    const { host } = await render({ ...BOARD.cards[5]!, labels: ['driver app', 'offline'] });
    const row = host.querySelector('.chips') as HTMLElement;
    expect(row.firstElementChild?.getAttribute('data-tone')).toBe('warn');
    expect(row.querySelectorAll('app-chip[data-tone="warn"]').length).toBe(1);
    expect([...row.querySelectorAll('app-label-chips .label')].map((chip) => words(chip))).toEqual([
      'driver app',
      'offline',
    ]);
    TestBed.resetTestingModule();
    const labelled = await render(boardCard('FLT-1', { labels: ['sync'] }));
    expect(labelled.host.querySelector('.chips app-label-chips')).not.toBeNull();
    TestBed.resetTestingModule();
    const none = await render(boardCard('FLT-1'));
    expect(none.host.querySelector('.chips')).toBeNull();
  });

  it('describes the link with every label, while the chips stay hidden from screen readers and out of the tab order', async () => {
    const { described, host } = await render(
      boardCard('FLT-1', { labels: ['proof of delivery', 'offline', 'driver app'] }),
      true,
    );
    expect(described()).toContain('Labels: proof of delivery, offline, driver app.');
    expect(host.querySelector('app-label-chips')?.getAttribute('aria-hidden')).toBe('true');
    const stops = [...host.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
      (node) => node.tabIndex >= 0,
    );
    expect(stops.map((node) => node.tagName)).toEqual(['A', 'BUTTON']);
    TestBed.resetTestingModule();
    const bare = await render(boardCard('FLT-1'));
    expect(bare.described()).not.toContain('Labels:');
  });

  it('draws the epic’s tag on the key line right after the key, hidden from screen readers, and none without an epic', async () => {
    const { host } = await render(boardCard('FLT-221', { parent: OFFLINE }));
    const meta = host.querySelector('.meta') as HTMLElement;
    const parts = [...meta.children].map((node) => node.tagName.toLowerCase());
    expect(parts.slice(parts.indexOf('app-issue-key'), parts.indexOf('app-issue-key') + 2)).toEqual(
      ['app-issue-key', 'app-epic-shortcut'],
    );
    const tag = meta.querySelector('app-epic-tag');
    expect(tag?.getAttribute('data-color')).toBe('violet');
    expect(tag?.getAttribute('title')).toBe(OFFLINE.title);
    expect(meta.querySelector('app-epic-shortcut')?.closest('[aria-hidden="true"]')).toBeTruthy();
    TestBed.resetTestingModule();
    const bare = await render(boardCard('FLT-222'));
    expect(bare.host.querySelector('app-epic-shortcut, app-epic-tag')).toBeNull();
  });

  it('starts the link’s description with "Epic: <name>." once, and says nothing of an epic without one', async () => {
    const { described } = await render(
      boardCard('FLT-221', { parent: OFFLINE, labels: ['offline', 'sync'] }),
    );
    expect(described()).toMatch(/^Epic: Driver app works offline in tunnels and car parks\. /);
    expect(described().split('Epic:')).toHaveLength(2);
    TestBed.resetTestingModule();
    const bare = await render(boardCard('FLT-222'));
    expect(bare.described()).not.toContain('Epic:');
  });

  it('draws the tag as words without the board’s epic filter, and as a pointer shortcut with it: out of the tab order, ringed while filtered, a press sends the epic and the card', async () => {
    const plain = await render(boardCard('FLT-221', { parent: OFFLINE }));
    expect(plain.host.querySelector('app-epic-shortcut button')).toBeNull();
    TestBed.resetTestingModule();
    const picked: [string, string][] = [];
    const active = signal<readonly string[]>([]);
    const { host, fixture } = await render(boardCard('FLT-221', { parent: OFFLINE }), false, {
      active,
      pick: (epic, card) => picked.push([epic, card]),
    });
    const button = host.querySelector<HTMLButtonElement>('app-epic-shortcut button')!;
    expect(button.getAttribute('tabindex')).toBe('-1');
    expect(button.hasAttribute('data-lifts')).toBe(true);
    expect(button.classList).not.toContain('on');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    button.click();
    expect(picked).toEqual([['FLT-180', 'FLT-221']]);
    active.set(['FLT-180']);
    await fixture.whenStable();
    expect(button.classList).toContain('on');
  });

  it('shows the changed mark only on a changed card', async () => {
    const changed = await render(BOARD.cards[2]!);
    expect(changed.host.querySelector('app-changed-mark')).not.toBeNull();
    TestBed.resetTestingModule();
    const quiet = await render(BOARD.cards[0]!);
    expect(quiet.host.querySelector('app-changed-mark')).toBeNull();
  });

  it('names the link with the whole title and keeps three lines on screen', async () => {
    const long =
      'Driver app loses the queued proof-of-delivery photos when the tablet switches between the depot Wi-Fi and the mobile network in the middle of an upload of many';
    const { link } = await render(boardCard('LOGISTICS1-1234', { title: long }));
    expect(words(link())).toBe(long);
    expect(link().classList).toContain('title');
  });

  it('shows no handle and no menu to a person who may not move it', async () => {
    const { handle, link } = await render(BOARD.cards[1]!, false);
    expect(handle()).toBeNull();
    expect(link().getAttribute('aria-keyshortcuts')).toBeNull();
  });

  it('lists the moves it is given and emits the one picked', async () => {
    const { handle, fixture } = await render(BOARD.cards[1]!, true);
    handle()?.click();
    await fixture.whenStable();
    const menu = document.querySelector('[role="menu"]');
    expect([...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map(words)).toEqual([
      'Reopened',
      'Code review',
      'Move up',
      'Move down',
      'To the top',
      'To the bottom',
      'Back to the backlog',
      'Copy line for assistant',
    ]);
    expect(menu?.querySelectorAll('[role="separator"]').length).toBe(3);
    expect(menu?.querySelectorAll('app-status-glyph').length).toBe(2);
    (menu?.querySelectorAll<HTMLElement>('[role="menuitem"]')[1] as HTMLElement).click();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked).toEqual([MOVES[1]]);
  });

  it('never lets the browser drag its link, which would cancel the card’s drag', async () => {
    const { link } = await render(BOARD.cards[1]!, true);
    expect((link() as HTMLAnchorElement).draggable).toBe(false);
  });

  it('has two tab stops, the link and the handle', async () => {
    const { host } = await render(BOARD.cards[1]!, true);
    const stops = [...host.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
      (node) => node.tabIndex >= 0,
    );
    expect(stops.map((node) => node.tagName)).toEqual(['A', 'BUTTON']);
  });

  it('names the keyboard hint from the handle', async () => {
    const { handle, link } = await render(BOARD.cards[1]!, true);
    expect(handle()?.getAttribute('aria-label')).toBe('Move FLT-501');
    expect(handle()?.getAttribute('aria-haspopup')).toBe('menu');
    expect(handle()?.getAttribute('aria-describedby')).toBe('hint');
    const keys = 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight';
    expect([
      handle()?.getAttribute('aria-keyshortcuts'),
      link().getAttribute('aria-keyshortcuts'),
    ]).toEqual([keys, keys]);
  });

  it('shows the handle without hover on a touch screen', async () => {
    const { host } = await render(BOARD.cards[1]!, true);
    const handle = host.querySelector('app-board-handle') as Element;
    expect(declared(handle, 'opacity')).toBe('0');
    expect(declared(handle, 'opacity', '(hover: none)')).toBe('1');
  });

  it('shows the handle at once on keyboard focus, as the backlog does, so its ring is never drawn faint', async () => {
    const { host } = await render(BOARD.cards[1]!, true);
    const handle = host.querySelector('app-board-handle') as Element;
    expect(declared(handle, 'transition')).toContain('opacity');
    (host.querySelector('app-board-handle button') as HTMLElement).focus();
    expect(declared(handle, 'transition')).toContain('none');
  });

  it('never says Start and never shows a channel', async () => {
    const { host } = await render(BOARD.cards[3]!, true);
    expect(words(host)).not.toMatch(/\bStart\b/);
    expect(words(host)).not.toMatch(/\b(web|API|over MCP)\b/);
  });

  it('ends a page’s view transition still running as Move to opens as a sheet (openDialog)', async () => {
    const { handle, fixture } = await render(BOARD.cards[1]!, true);
    fixture.componentInstance.sheet.set(true);
    await fixture.whenStable();
    const transition = runningTransition();
    try {
      handle()?.click();
      await fixture.whenStable();
      expect(document.querySelector('.cdk-overlay-container [role="dialog"]')).not.toBeNull();
      expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    } finally {
      transition.end();
    }
  });

  it('opens Move to as a sheet at the window’s foot below 640 px, named for the card, with Cancel (board-c-moves frame 30)', async () => {
    const { handle, fixture } = await render(BOARD.cards[1]!, true);
    fixture.componentInstance.sheet.set(true);
    await fixture.whenStable();
    expect(handle()?.getAttribute('aria-haspopup')).toBe('dialog');
    handle()?.click();
    await fixture.whenStable();
    const sheet = () =>
      document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');
    expect(sheet()?.getAttribute('aria-label')).toBe('Move FLT-501 to');
    expect(words(sheet()?.querySelector('.heading'))).toBe('Move FLT-501 to');
    const items = [...(sheet()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    expect(items.map(words)).toEqual([
      'Reopened',
      'Code review',
      'Move up',
      'Move down',
      'To the top',
      'To the bottom',
      'Back to the backlog',
      'Copy line for assistant',
    ]);
    expect(document.activeElement).toBe(items[0]);
    items[1]?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked).toEqual([MOVES[1]]);
    expect(sheet()).toBeNull();
    handle()?.click();
    await fixture.whenStable();
    [...(sheet()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      .find((button) => words(button) === 'Cancel')
      ?.click();
    await fixture.whenStable();
    expect(sheet()).toBeNull();
    expect(fixture.componentInstance.picked).toHaveLength(1);
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
  });

  describe('the one chip line (links design, "The one-line rule")', () => {
    const DSP_212: Blocker = {
      key: 'DSP-212',
      title: 'Keep the active route when the app goes to the background',
      status: status('In progress'),
      assignee: PEOPLE.anna,
    };
    const DPF_41: Blocker = {
      key: 'DPF-41',
      title: 'Update the depot tablets to the new OS build',
      status: status('To do'),
      assignee: null,
    };
    const stuck = (overrides: Partial<BoardCard> = {}) =>
      boardCard('FLT-509', {
        status: status('In progress'),
        stuck: { days: 4, usualDays: 2 },
        labels: ['fuel cards', 'reports'],
        ...overrides,
      });

    /** jsdom lays nothing out: the line is `room` wide, the blocked chip `blocked`, the stuck chip 80 (0 when hidden), a label 80, "+N" 28; the labels get what the chips leave (no gap, as jsdom computes none). */
    function layout(room: number, blocked: number) {
      const stuckWidth = (chip: Element) =>
        (chip as HTMLElement).style.display === 'none' ? 0 : 80;
      const width = (element: Element): number => {
        if (element.matches('.chips')) return room;
        if (element.matches('app-blocked-chip')) return blocked;
        if (element.matches('app-chip[data-tone="warn"]')) return stuckWidth(element);
        if (element.matches('app-request-time'))
          return element.hasAttribute('data-short') ? 70 : 110;
        if (element.matches('app-label-chips')) {
          const line = element.closest('.chips')!;
          const chip = line.querySelector('app-chip[data-tone="warn"]');
          const time = line.querySelector('app-request-time');
          return Math.max(
            0,
            room -
              (line.querySelector('app-blocked-chip') ? blocked : 0) -
              (chip ? stuckWidth(chip) : 0) -
              (time ? width(time) : 0),
          );
        }
        if (element.matches('.label')) return 80;
        if (element.matches('.probe')) return 28;
        return 0;
      };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const w = width(this);
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: w,
          bottom: 22,
          width: w,
          height: 22,
        } as DOMRect;
      });
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (
        this: Element,
      ) {
        return width(this);
      });
    }

    /** Renders with the layout stubbed and paints twice, so the labels fit what the chips left (a ResizeObserver does it in a browser). */
    async function laidOut(card: BoardCard, room: number, blocked: number) {
      layout(room, blocked);
      const page = await render(card);
      page.fixture.componentInstance.card.set({ ...card, labels: [...card.labels] });
      await page.fixture.whenStable();
      const line = page.host.querySelector('.chips') as HTMLElement;
      const chip = line.querySelector('app-chip[data-tone="warn"]') as HTMLElement | null;
      const visible = (node: Element | null | undefined) => !!node && !node.hasAttribute('hidden');
      return {
        ...page,
        line,
        chip,
        form: () => (!chip ? null : chip.style.display === 'none' ? 'hidden' : 'short'),
        shown: () =>
          words(chip && [...chip.querySelectorAll('[aria-hidden="true"]')].find(visible)),
        labels: () => [
          line.querySelectorAll('app-label-chips > .label:not([hidden])').length,
          words(line.querySelector('app-label-chips .more:not(.probe):not([hidden])')) ?? null,
        ],
      };
    }

    afterEach(() => vi.restoreAllMocks());

    it('shows the stuck chip when its short form fits after the blocked chip, from the widths alone', () => {
      expect(stuckFits(278, 6, 0, 80)).toBe(true);
      // "Blocked by DPF-41" (144) and "4 days here" (80) fit.
      expect(stuckFits(278, 6, 144, 80)).toBe(true);
      // A long key: the blocked chip stays whole and the stuck chip goes.
      expect(stuckFits(278, 6, 230, 80)).toBe(false);
    });

    it('shows the short stuck chip with room for it, its whole sentence in its tip', async () => {
      const card = await laidOut(stuck(), 278, 0);
      expect([card.form(), card.shown(), card.chip?.getAttribute('title')]).toEqual([
        'short',
        '4 days here',
        '4 days in In progress. Usually 2 days.',
      ]);
    });

    it('keeps the short stuck chip after the blocked chip, the labels behind "+N"', async () => {
      const card = await laidOut(stuck({ blockedBy: [DPF_41] }), 278, 144);
      expect([card.form(), card.shown()]).toEqual(['short', '4 days here']);
      expect(card.labels()).toEqual([0, '+2']);
      expect(card.line.firstElementChild?.tagName).toBe('APP-BLOCKED-CHIP');
    });

    describe('a request', () => {
      const request = (overrides: Partial<BoardCard> = {}) =>
        stuck({
          customer: {
            company: 'Northwind',
            state: 'with_team',
            clock: {
              kind: 'due',
              target: 'reply',
              at: '2026-11-24T15:00:00.000Z',
              soonAt: '2026-11-24T12:00:00.000Z',
            },
          },
          ...overrides,
        });
      const time = (card: Awaited<ReturnType<typeof laidOut>>) => {
        const chip = card.line.querySelector('app-request-time');
        return chip?.hasAttribute('data-short') ? 'short' : chip ? 'whole' : null;
      };

      it('draws the mark beside the key and the time after "Blocked by", said in the link', async () => {
        const card = await laidOut(request({ blockedBy: [DPF_41] }), 400, 144);
        expect(card.host.querySelector('.meta app-request-mark')?.textContent?.trim()).toBe(
          'Northwind',
        );
        expect(
          [...card.line.children].map((child) => child.tagName.toLowerCase()).slice(0, 3),
        ).toEqual(['app-blocked-chip', 'span', 'app-request-time']);
        const described = card.link().getAttribute('aria-describedby')!.split(' ');
        expect(described.map((id) => words(card.host.querySelector(`#${id}`)))).toContain(
          'Request of Northwind. Reply due in 30 h.',
        );
      });

      it('gives way on a full line in order: the labels, then the stuck chip, then the time takes its short form', async () => {
        const roomy = await laidOut(request(), 278, 0);
        expect([roomy.labels(), roomy.form(), time(roomy)]).toEqual([[1, '+1'], 'short', 'whole']);
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        const tight = await laidOut(request({ blockedBy: [DPF_41] }), 278, 144);
        expect([tight.form(), time(tight)]).toEqual(['hidden', 'whole']);
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        const full = await laidOut(request({ blockedBy: [DSP_212, DPF_41] }), 278, 180);
        expect([full.form(), time(full), full.labels()]).toEqual(['hidden', 'short', [0, '+2']]);
      });
    });

    it('lets the labels give way entirely where even "+N" has no room (two blockers and stuck)', async () => {
      const card = await laidOut(stuck({ blockedBy: [DSP_212, DPF_41] }), 278, 180);
      expect([card.form(), card.labels()]).toEqual(['short', [0, null]]);
    });

    it('hides the stuck chip where even its short form passes the line, and keeps its sentence in the link’s description', async () => {
      const card = await laidOut(stuck({ blockedBy: [DSP_212, DPF_41] }), 278, 230);
      expect(card.form()).toBe('hidden');
      expect(card.described()).toContain('Stuck: 4 days in In progress, usually 2 days');
      expect(card.described()).toContain('Labels: fuel cards, reports.');
    });

    it('describes the link in the design’s order: key row, last change, blocked, stuck, labels, mark', async () => {
      const { described, link, host } = await render(
        stuck({
          blockedBy: [DSP_212, DPF_41],
          changed: true,
          lastChange: BOARD.cards[2]!.lastChange,
        }),
      );
      const ids = (link().getAttribute('aria-describedby') ?? '').split(' ');
      expect(ids.map((id) => id.replace(/^wl-card-\d+-/, ''))).toEqual([
        'meta',
        'last',
        'blocked',
        'chips',
        'labels',
        'mark',
      ]);
      expect(described().split(' | ')[2]).toBe(
        'Blocked by DSP-212, Keep the active route when the app goes to the background, In progress; DPF-41, Update the depot tablets to the new OS build, To do.',
      );
      // The chip itself is a pointer shortcut: the sentence is said once, by the link.
      expect(host.querySelector('app-blocked-chip')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('starts with "Epic: <name>." on a card that also has blockers, the blocked sentence still after the last change', async () => {
      const { described, host } = await render(
        stuck({ parent: OFFLINE, blockedBy: [DPF_41], lastChange: BOARD.cards[2]!.lastChange }),
      );
      const parts = described().split(' | ');
      expect(parts[0]).toMatch(/^Epic: Driver app works offline in tunnels and car parks\. /);
      expect(parts[2]).toBe(
        'Blocked by DPF-41, Update the depot tablets to the new OS build, To do.',
      );
      expect(parts[3]).toMatch(/^Stuck: /);
      expect(host.querySelector('.meta app-epic-shortcut')).not.toBeNull();
      expect(host.querySelector('.chips')?.firstElementChild?.tagName).toBe('APP-BLOCKED-CHIP');
    });

    it('says a stuck card with no blockers as before', async () => {
      const { described } = await render(BOARD.cards[5]!);
      expect(described()).toContain('Stuck: 4 days in In progress, usually 1 day');
      expect(described()).not.toContain('Blocked by');
    });

    it('draws no blocked chip and no blocked sentence for a card with no blockers', async () => {
      const { host, link } = await render(stuck());
      expect(host.querySelector('app-blocked-chip')).toBeNull();
      expect(link().getAttribute('aria-describedby')).not.toMatch(/blocked/);
    });

    it('draws the chip line for a card that is only blocked, the blocked chip alone on it', async () => {
      const { host } = await render(boardCard('FLT-1', { blockedBy: [DPF_41] }));
      const line = host.querySelector('.chips') as HTMLElement;
      expect(
        [...line.children]
          .filter((node) => !node.matches('.tw\\:sr-only'))
          .map((node) => node.tagName),
      ).toEqual(['APP-BLOCKED-CHIP']);
      expect(words(line.querySelector('app-blocked-chip'))).toBe('Blocked by DPF-41');
    });
  });
  // Issue preview plan, task 3.2: the card's link is the preview's opener, which the board's gesture takes.
  it('marks its link as the opener of its issue’s preview', async () => {
    const { link } = await render();
    expect(link().dataset['peek']).toBe(BOARD.cards[1]!.key);
  });
});
