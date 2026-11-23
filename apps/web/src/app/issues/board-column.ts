import { Component, booleanAttribute, input, output } from '@angular/core';
import type { BoardCard, Status } from '@wilco/contracts';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import type { CardMove } from './board';
import { BoardCardView } from './board-card';

let columns = 0;

/** One column of the board (board-c frame 01; plan decision 30): its head, an `h2` with the status glyph and name and no count, sticky at the top of the board's strip; then its cards as a list named by the head, or a quiet "No cards." Task 14 makes the list a drop target. */
@Component({
  selector: 'app-board-column',
  imports: [StatusGlyph, BoardCardView],
  template: `
    <h2 [class.head]="!hideHead()" [class.tw:sr-only]="hideHead()" [id]="headId" tabindex="-1">
      <app-status-glyph [color]="status().color" /><span class="name">{{ status().name }}</span>
    </h2>
    @if (cards().length) {
      <ol class="cards" role="list" [attr.aria-labelledby]="headId">
        @for (card of cards(); track card.id) {
          <li [attr.data-key]="card.key">
            <app-board-card
              [card]="card"
              [days]="days()"
              [today]="today()"
              [canMove]="canMove()"
              [moves]="movesOf()(card)"
              [hintId]="hintId()"
              (picked)="picked.emit({ card, move: $event })"
            />
          </li>
        }
      </ol>
    } @else {
      <p class="none" i18n>No cards.</p>
    }
  `,
  styles: `
    /* --column-width is public: the one-column board sets 100 %. */
    :host {
      --head-min: var(--space-40);
      --none-min: 76px;
      --none-ring: 1.5px;
      display: flex;
      flex-direction: column;
      inline-size: var(--column-width, var(--board-column));
      flex: 0 0 var(--column-width, var(--board-column));
      border-radius: var(--radius-panel);
    }
    /* Sticky at the strip's top over the cards, on the canvas, covering the 2 px of canvas each side so no card shows past it (mockups report, improvements). */
    .head {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      display: flex;
      align-items: flex-start;
      gap: var(--space-4) var(--space-8);
      min-block-size: var(--head-min);
      margin: 0;
      padding: var(--space-8) var(--space-4) var(--space-8) var(--space-6);
      box-sizing: border-box;
      background: var(--canvas);
      box-shadow:
        var(--space-2) 0 0 var(--canvas),
        calc(var(--space-2) * -1) 0 0 var(--canvas);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .head app-status-glyph {
      display: flex;
      margin-block-start: var(--space-2);
    }
    .head:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset-inset);
    }
    .name {
      flex: 1 1 0;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* The room above the first card holds its focus ring, which the sticky head would paint over (board-c frame 01 draws it). */
    .cards {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      margin: 0;
      padding: var(--space-4) 0 0;
      list-style: none;
    }
    .none {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--none-min);
      margin: 0;
      border: var(--none-ring) dashed var(--control-ring);
      border-radius: var(--radius-panel);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
  `,
})
export class BoardColumn {
  readonly status = input.required<Status>();
  readonly cards = input.required<readonly BoardCard[]>();
  readonly days = input.required<readonly string[]>();
  readonly today = input.required<string>();
  readonly canMove = input(false);
  /** The head is for screen readers only: below 600 px the Column select above the column names it (board-c frame 11). */
  readonly hideHead = input(false, { transform: booleanAttribute });
  readonly movesOf = input<(card: BoardCard) => readonly CardMove[]>(() => []);
  readonly hintId = input<string | null>(null);
  readonly picked = output<{ card: BoardCard; move: CardMove }>();
  protected readonly headId = `wl-board-column-${++columns}`;
}
