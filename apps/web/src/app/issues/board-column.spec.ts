import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BoardCard, Status } from '@wilco/contracts';
import { windowDays } from './board';
import { BoardColumn } from './board-column';
import { BOARD, status } from './testing';

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

async function render(column: Status, cards: readonly BoardCard[]) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(BoardColumn);
  fixture.componentRef.setInput('status', column);
  fixture.componentRef.setInput('cards', cards);
  fixture.componentRef.setInput('days', windowDays(BOARD));
  fixture.componentRef.setInput('today', BOARD.today);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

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
});
