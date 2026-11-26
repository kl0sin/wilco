import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BoardCard, EpicRef } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { windowDays, type CardMove } from './board';
import { BoardCardView } from './board-card';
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
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...(epicFilter ? [{ provide: EPIC_FILTER, useValue: epicFilter }] : []),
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

  it('shows the stuck chip with its words and name', async () => {
    const stuck = await render(BOARD.cards[5]!);
    const chip = stuck.host.querySelector('app-chip') as HTMLElement;
    expect(chip.getAttribute('data-tone')).toBe('warn');
    expect(words(chip.querySelector('[aria-hidden="true"]'))).toBe('4 days here, usually 1 day');
    expect(words(chip.querySelector('.tw\\:sr-only'))).toBe(
      'Stuck: 4 days in In progress, usually 1 day',
    );
    TestBed.resetTestingModule();
    const quick = await render(
      boardCard('FLT-512', { status: status('In progress'), stuck: { days: 3, usualDays: 0 } }),
    );
    expect(words(quick.host.querySelector('app-chip [aria-hidden="true"]'))).toBe(
      '3 days here, usually under a day',
    );
    TestBed.resetTestingModule();
    const plural = await render(
      boardCard('FLT-513', { status: status('Code review'), stuck: { days: 1, usualDays: 2 } }),
    );
    expect(words(plural.host.querySelector('app-chip [aria-hidden="true"]'))).toBe(
      '1 day here, usually 2 days',
    );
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
});
