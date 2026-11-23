import { CdkDropList } from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { BoardCard, BoardScope, ProjectDetail, Status } from '@wilco/contracts';
import { cardMoves, lanesOf, type CardMove } from './board';
import { BoardDonePanel } from './board-done-panel';
import { declared } from '../ui/atoms/testing';
import { BOARD, FLEET, status } from './testing';

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

@Component({
  imports: [BoardDonePanel],
  template: `<app-board-done-panel
    [statuses]="statuses()"
    [cards]="cards()"
    [more]="more()"
    [scope]="scope()"
    [projectKey]="'FLT'"
    [canMove]="canMove()"
    [filtered]="filtered()"
    [movesOf]="movesOf"
    [accepts]="accepts"
    [dragged]="dragged()"
    [pendingKey]="pendingKey()"
    (picked)="picked.push($event)"
  />`,
})
class Host {
  readonly statuses = signal(lanesOf(FLEET).done);
  readonly cards = signal<readonly BoardCard[]>(BOARD.done);
  readonly more = signal(false);
  readonly scope = signal<BoardScope>('sprint');
  readonly canMove = signal(false);
  readonly filtered = signal(false);
  readonly movesOf = (card: BoardCard): readonly CardMove[] =>
    cardMoves(FLEET, 'sprint', card, [card], true);
  readonly picked: { card: BoardCard; move: CardMove }[] = [];
  /** Closed is refused from Reopened. */
  readonly accepts = (card: BoardCard, to: Status) =>
    !(card.status.name === 'Reopened' && to.name === 'Closed');
  readonly dragged = signal<BoardCard | null>(null);
  readonly pendingKey = signal<string | null>(null);
}

async function render(change: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  change(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el };
}

describe('BoardDonePanel', () => {
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('shows a section per done status with its cards’ resolution', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('h2')].map(words)).toEqual(['Done', 'Closed']);
    const rows = [...el.querySelectorAll('li')].map(words);
    expect(rows).toEqual([
      "FLT-503 Assigned to Anna K. Store photos in the app's private folder",
      'FLT-516 Duplicate Assigned to Piotr Driver app crashes on a missing route',
      "FLT-517 Won't do Assigned to Tom R. Old export button in the settings",
    ]);
    expect(el.querySelector('li a')?.getAttribute('href')).toBe('/issues/FLT-503');
    expect(el.querySelector('aside')?.getAttribute('aria-label')).toBe('Done issues');
  });

  it('says "Done in the last 14 days" on the Kanban view only', async () => {
    const sprint = await render();
    expect(sprint.el.textContent).not.toContain('Done in the last 14 days');
    TestBed.resetTestingModule();
    const open = await render((host) => host.scope.set('open'));
    expect(words(open.el.querySelector('.lead'))).toBe('Done in the last 14 days');
  });

  it('links All done issues to the issue list filtered to the done statuses when there are more', async () => {
    const none = await render();
    expect(none.el.textContent).not.toContain('All done issues');
    TestBed.resetTestingModule();
    const { el } = await render((host) => host.more.set(true));
    const link = [...el.querySelectorAll('a')].find((a) => words(a) === 'All done issues');
    expect(link?.getAttribute('href')).toBe('/projects/FLT?status=Done&status=Closed');
    // A project of the simple template has one done status.
    TestBed.resetTestingModule();
    const simple: ProjectDetail = {
      ...FLEET,
      statuses: FLEET.statuses.filter((s) => s.name !== 'Closed'),
    };
    const one = await render((host) => {
      host.more.set(true);
      host.statuses.set(lanesOf(simple).done);
    });
    expect(
      [...one.el.querySelectorAll('a')]
        .find((a) => words(a) === 'All done issues')
        ?.getAttribute('href'),
    ).toBe('/projects/FLT?status=Done');
  });

  it('says "No cards." in a section without cards', async () => {
    const { el } = await render((host) => host.cards.set(BOARD.done.slice(0, 1)));
    expect(words(el.querySelectorAll('section')[1]?.querySelector('.none'))).toBe('No cards.');
  });

  it('shows only the sections with matching issues while filters are on (board-c-states frame 10)', async () => {
    const { el } = await render((host) => {
      host.cards.set(BOARD.done.slice(0, 1));
      host.filtered.set(true);
    });
    expect([...el.querySelectorAll('h2')].map(words)).toEqual(['Done']);
    expect(el.querySelector('.none')).toBeNull();
  });

  it('says "No cards." once when filters leave no done issue (board-c-states frame 12)', async () => {
    const { el } = await render((host) => {
      host.cards.set([]);
      host.filtered.set(true);
    });
    expect(el.querySelector('h2')).toBeNull();
    expect(words(el.querySelector('aside'))).toBe('No cards.');
  });

  it('marks a row changed since the last visit, and says so in what describes its link', async () => {
    const { el } = await render((host) =>
      host.cards.set(BOARD.done.map((card) => ({ ...card, changed: card.key === 'FLT-516' }))),
    );
    const marks = el.querySelectorAll('app-changed-mark');
    expect(marks).toHaveLength(1);
    const row = el.querySelector('li[data-key="FLT-516"]');
    const details = document.getElementById(
      row?.querySelector('a')?.getAttribute('aria-describedby') ?? '',
    );
    expect(details?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Changed since your last visit',
    );
  });

  it('names each section once: the region by its heading, the list without a second name', async () => {
    const { el } = await render();
    const section = el.querySelector('section');
    expect(section?.getAttribute('aria-labelledby')).toBe(section?.querySelector('h2')?.id);
    expect(el.querySelector('ul')?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('gives each row a handle and the moves it is given to a person who may move it, and none otherwise', async () => {
    const reader = await render();
    expect(reader.el.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();
    const { el, fixture } = await render((host) => host.canMove.set(true));
    const handles = [...el.querySelectorAll<HTMLButtonElement>('li button')];
    expect(handles.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Move FLT-503',
      'Move FLT-516',
      'Move FLT-517',
    ]);
    handles[1]?.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    expect(items.map(words)).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Code review',
      'Ready for QA',
      'In QA',
      'Done',
    ]);
    (items[1] as HTMLElement).click();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked.map((p) => [p.card.key, p.move.kind])).toEqual([
      ['FLT-516', 'status'],
    ]);
  });

  it('shows a row’s handle at once on keyboard focus, so its ring is never drawn faint', async () => {
    const { el } = await render((host) => host.canMove.set(true));
    const handle = el.querySelector('li app-board-handle') as Element;
    expect(declared(handle, 'transition')).toContain('opacity');
    (handle.querySelector('button') as HTMLElement).focus();
    expect(declared(handle, 'transition')).toContain('none');
  });

  it('makes each section a drop list that never sorts, taking what its status may take', async () => {
    const { fixture } = await render((host) => host.canMove.set(true));
    const lists = fixture.debugElement
      .queryAll(By.directive(CdkDropList))
      .map((node) => node.injector.get(CdkDropList));
    expect(lists.map((list) => [list.data.name, list.sortingDisabled])).toEqual([
      ['Done', true],
      ['Closed', true],
    ]);
    const reopened = { data: BOARD.cards[3] } as never;
    void status;
    expect(lists[0]?.enterPredicate(reopened, lists[0])).toBe(true);
    expect(lists[1]?.enterPredicate(reopened, lists[1])).toBe(false);
  });

  it('says in a section’s head that the card being dragged may not come in', async () => {
    const { el } = await render((host) => host.dragged.set(BOARD.cards[3] ?? null));
    expect([...el.querySelectorAll('h2')].map(words)).toEqual([
      'Done',
      'Closed Not allowed from Reopened',
    ]);
    expect(el.querySelectorAll('section')[1]?.classList.contains('refused')).toBe(true);
  });

  it('shows a row waiting for the move panel without its handle, hidden from screen readers', async () => {
    const { el } = await render((host) => {
      host.canMove.set(true);
      host.pendingKey.set('FLT-516');
    });
    const row = el.querySelector('li[data-key="FLT-516"]');
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(row?.querySelector('app-board-handle')).toBeNull();
    expect(el.querySelector('li[data-key="FLT-517"] app-board-handle')).not.toBeNull();
  });

  it('rings the section a card is dragged over (board-c-moves frame 02)', async () => {
    const { el } = await render((host) => host.canMove.set(true));
    const section = el.querySelectorAll('section')[0] as HTMLElement;
    const rows = section.querySelector('ul') as HTMLElement;
    rows.classList.add('cdk-drop-list-dragging');
    expect(declared(section, 'box-shadow')).toBe('var(--ring-open)');
  });

  it('never lets the browser drag a row’s link, which would cancel the row’s drag', async () => {
    const { el } = await render((host) => host.canMove.set(true));
    expect(el.querySelector<HTMLAnchorElement>('li a')?.draggable).toBe(false);
  });

  it('names Alt+ArrowLeft and Alt+ArrowRight as the keys of a row, and none to a reader', async () => {
    const reader = await render();
    expect(reader.el.querySelector('[aria-keyshortcuts]')).toBeNull();
    TestBed.resetTestingModule();
    const { el } = await render((host) => host.canMove.set(true));
    expect(el.querySelector('li a')?.getAttribute('aria-keyshortcuts')).toBe(
      'Alt+ArrowLeft Alt+ArrowRight',
    );
    expect(el.querySelector('li button')?.getAttribute('aria-keyshortcuts')).toBe(
      'Alt+ArrowLeft Alt+ArrowRight',
    );
  });
});
