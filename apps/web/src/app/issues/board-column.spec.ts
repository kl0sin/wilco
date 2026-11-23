import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { BoardCard, Status } from '@wilco/contracts';
import { windowDays } from './board';
import { BoardColumn } from './board-column';
import { BOARD, boardCard, status } from './testing';

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

async function render(
  column: Status,
  cards: readonly BoardCard[],
  inputs: Record<string, unknown> = {},
) {
  return (await mount(column, cards, inputs)).nativeElement as HTMLElement;
}

async function mount(
  column: Status,
  cards: readonly BoardCard[],
  inputs: Record<string, unknown> = {},
) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(BoardColumn);
  fixture.componentRef.setInput('status', column);
  fixture.componentRef.setInput('cards', cards);
  fixture.componentRef.setInput('days', windowDays(BOARD));
  fixture.componentRef.setInput('today', BOARD.today);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture;
}

/** Fleet with To do refused from Reopened. */
const accepts = (card: BoardCard, to: Status) =>
  !(card.status.name === 'Reopened' && to.name === 'To do');

describe('BoardColumn', () => {
  it('heads the column with the glyph and the name as an h2, and no count', async () => {
    const el = await render(status('Reopened'), BOARD.cards.slice(3, 5));
    const head = el.querySelector('h2') as HTMLElement;
    expect(words(head)).toBe('Reopened');
    expect(words(head)).not.toMatch(/\d/);
    expect(head.querySelector('app-status-glyph')).not.toBeNull();
  });

  it('is a labelled list of its cards', async () => {
    const el = await render(status('Reopened'), BOARD.cards.slice(3, 5));
    const list = el.querySelector('ol') as HTMLElement;
    expect(list.getAttribute('role')).toBe('list');
    expect(document.getElementById(list.getAttribute('aria-labelledby') ?? '')).toBe(
      el.querySelector('h2'),
    );
    expect(
      [...list.querySelectorAll(':scope > li')].map((li) => li.getAttribute('data-key')),
    ).toEqual(['FLT-449', 'FLT-450']);
  });

  it('shows "No cards." in an empty column', async () => {
    const el = await render(status('In QA'), []);
    expect(words(el.querySelector('.none'))).toBe('No cards.');
    expect(el.querySelector('app-board-card')).toBeNull();
  });

  it('gives two columns on a page their own heading ids', async () => {
    const one = await render(status('To do'), []);
    const two = TestBed.createComponent(BoardColumn);
    two.componentRef.setInput('status', status('Reopened'));
    two.componentRef.setInput('cards', []);
    two.componentRef.setInput('days', []);
    two.componentRef.setInput('today', BOARD.today);
    await two.whenStable();
    expect(one.querySelector('h2')?.id).not.toBe(
      (two.nativeElement as HTMLElement).querySelector('h2')?.id,
    );
  });

  it('keeps its list over "No cards." so an empty column takes a drop', async () => {
    const el = await render(status('In QA'), []);
    const list = el.querySelector('ol') as HTMLElement;
    expect(list.classList.contains('cdk-drop-list')).toBe(true);
    expect(list.getAttribute('role')).toBe('none');
    expect(list.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('is a drop list of its status that takes a card its status may enter, and its own back', async () => {
    const node = await mount(status('To do'), BOARD.cards.slice(0, 2), { accepts, canMove: true });
    const list = node.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
    expect(list.data).toEqual(status('To do'));
    const reopened = { data: BOARD.cards[3] } as CdkDrag<BoardCard>;
    const doing = {
      data: boardCard('FLT-1', { status: status('In progress') }),
    } as CdkDrag<BoardCard>;
    const own = { data: BOARD.cards[0] } as CdkDrag<BoardCard>;
    expect(list.enterPredicate(reopened, list)).toBe(false);
    expect(list.enterPredicate(doing, list)).toBe(true);
    expect(list.enterPredicate(own, list)).toBe(true);
    // Each card drags by its handle.
    const drags = node.debugElement.queryAll(By.directive(CdkDrag));
    expect(drags.map((each) => each.injector.get(CdkDrag).data.key)).toEqual([
      'FLT-527',
      'FLT-501',
    ]);
    expect(
      node.debugElement.queryAll(By.directive(CdkDragHandle)).map((each) => each.name),
    ).toEqual(['app-board-handle', 'app-board-handle']);
  });

  it('says in its head, on a dimmed column, that the card being dragged may not come in', async () => {
    const el = await render(status('To do'), BOARD.cards.slice(0, 1), {
      accepts,
      dragged: BOARD.cards[3],
    });
    expect(words(el.querySelector('h2'))).toBe('To do Not allowed from Reopened');
    expect(el.querySelector('h2 app-icon')?.getAttribute('name')).toBe('warning');
    expect((el as HTMLElement).classList.contains('refused')).toBe(true);
  });

  it('draws the dashed ghost in the column the dragged card came from, and says nothing there', async () => {
    const el = await render(status('Reopened'), BOARD.cards.slice(3, 5), {
      accepts: () => false,
      dragged: BOARD.cards[3],
    });
    expect(words(el.querySelector('h2'))).toBe('Reopened');
    expect(el.querySelector('ol')?.classList.contains('origin')).toBe(true);
  });

  it('shows a card waiting for the move panel without its handle, hidden from screen readers, and no drag on it', async () => {
    const el = await render(status('Reopened'), BOARD.cards.slice(3, 5), {
      canMove: true,
      pendingKey: 'FLT-449',
    });
    const waiting = el.querySelector('li[data-key="FLT-449"]') as HTMLElement;
    expect(waiting.getAttribute('aria-hidden')).toBe('true');
    expect(waiting.classList.contains('pending')).toBe(true);
    expect(waiting.querySelector('app-board-handle')).toBeNull();
    expect(el.querySelector('li[data-key="FLT-450"] app-board-handle')).not.toBeNull();
  });

  it('emits a drop with the card, the column and the place CDK counted', async () => {
    const node = await mount(status('Code review'), []);
    const seen: unknown[] = [];
    node.componentInstance.dropped.subscribe((drop) => seen.push(drop));
    const list = node.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
    const other = {} as CdkDropList;
    list.dropped.emit({
      item: { data: BOARD.cards[3] },
      container: list,
      previousContainer: other,
      currentIndex: 1,
      previousIndex: 0,
      isPointerOverContainer: true,
    } as never);
    list.dropped.emit({
      item: { data: BOARD.cards[3] },
      container: list,
      previousContainer: other,
      currentIndex: 0,
      previousIndex: 0,
      isPointerOverContainer: false,
    } as never);
    expect(seen).toEqual([
      {
        card: BOARD.cards[3],
        to: status('Code review'),
        index: 1,
        within: false,
        previousIndex: 0,
        outside: false,
      },
      {
        card: BOARD.cards[3],
        to: status('Code review'),
        index: 0,
        within: false,
        previousIndex: 0,
        outside: true,
      },
    ]);
  });

  it('counts a drop over its own head as a drop in it, and one off every lane as outside', async () => {
    const node = await mount(status('Code review'), []);
    const seen: boolean[] = [];
    node.componentInstance.dropped.subscribe((drop) => seen.push(drop.outside));
    const list = node.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
    // jsdom lays nothing out: the column's box is the point (0, 0).
    for (const dropPoint of [
      { x: 0, y: 0 },
      { x: 640, y: 60 },
    ])
      list.dropped.emit({
        item: { data: BOARD.cards[3] },
        container: list,
        previousContainer: {} as CdkDropList,
        currentIndex: 0,
        previousIndex: 0,
        isPointerOverContainer: false,
        dropPoint,
      } as never);
    expect(seen).toEqual([false, true]);
  });

  it('makes its lifted card’s hidden original inert while it is dragged, so it is no stray list item', async () => {
    const node = await mount(status('To do'), BOARD.cards.slice(0, 2), { canMove: true });
    const drag = node.debugElement
      .queryAll(By.directive(CdkDrag))[0]
      ?.injector.get(CdkDrag) as CdkDrag;
    const li = drag.element.nativeElement as HTMLElement;
    drag.started.emit({ source: drag, event: new MouseEvent('mousedown') } as never);
    expect(li.inert).toBe(true);
    drag.ended.emit({ source: drag } as never);
    expect(li.inert).toBe(false);
  });
});
