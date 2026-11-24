import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BoardCard, Status } from '@wilco/contracts';
import { windowDays } from './board';
import { BoardColumn } from './board-column';
import { BOARD, status } from './testing';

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
    expect(list.getAttribute('data-zone')).toBe(status('In QA').id);
    expect(list.getAttribute('role')).toBe('none');
    expect(list.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('is a lane of the board’s drag in its status colour, its list the zone of its status, each card picked up whole', async () => {
    const node = await mount(status('To do'), BOARD.cards.slice(0, 2), {
      accepts,
      canMove: true,
      order: 2,
    });
    const el = node.nativeElement as HTMLElement;
    expect(el.hasAttribute('data-lane')).toBe(true);
    expect(el.style.getPropertyValue('--st')).toBe(
      `var(--${status('To do').color}, var(--st-todo))`,
    );
    expect(el.style.getPropertyValue('--lane-i')).toBe('2');
    expect(el.querySelector('ol')?.getAttribute('data-zone')).toBe(status('To do').id);
    const items = [...el.querySelectorAll<HTMLElement>('li[data-key]')];
    expect(items.map((li) => li.dataset['key'])).toEqual(['FLT-527', 'FLT-501']);
    expect(items.every((li) => li.classList.contains('movable'))).toBe(true);
    expect(items.map((li) => li.style.getPropertyValue('--card-i'))).toEqual(['0', '1']);
  });

  it('marks no card movable for a person who may not move cards', async () => {
    const el = await render(status('To do'), BOARD.cards.slice(0, 2));
    expect(el.querySelector('li.movable')).toBeNull();
  });

  it('says in its head, on a dimmed column, that the card being dragged may not come in', async () => {
    const el = await render(status('To do'), BOARD.cards.slice(0, 1), {
      accepts,
      dragged: BOARD.cards[3],
    });
    expect(words(el.querySelector('h2'))).toBe(
      'To do The workflow does not go here from Reopened.',
    );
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
});
