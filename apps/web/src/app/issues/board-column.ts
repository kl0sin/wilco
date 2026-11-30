import { Component, booleanAttribute, computed, input, output } from '@angular/core';
import { VIEW_WORDS } from './view-words';
import type { BoardCard, Status } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { reordering } from '../ui/atoms/reorder-motion';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import type { CardMove } from './board';
import { BoardCardView } from './board-card';

/** The name a lane goes by in a running reorder (`withReorderMotion`): its cards take view-transition names only then. */
export const laneMotion = (status: Pick<Status, 'id'>): string => `board-${status.id}`;

let columns = 0;

/** One column of the board (board-c frame 01, board-c-moves frames 01 to 03; plan decisions 15, 30): its head, an `h2` with the status glyph and name and no count, sticky at the top of the board's strip, and while a card the workflow keeps out is dragged "The workflow does not go here from Reopened." under it on a dimmed column; then its cards as a list named by the head, or a quiet "No cards." under the list, which stays and fills the column so an empty column takes a drop. The column is a lane of the board's drag (`BoardDrag`): the host is its `[data-lane]`, lit in its status colour (`--st`) while a card is over it, and the list its `[data-zone]`, where the live preview stands; it refuses a card its status may not enter (`accepts`). A card waiting for the move panel (`pendingKey`) is outlined, without its handle, and hidden from screen readers. */
@Component({
  selector: 'app-board-column',
  host: {
    'data-lane': '',
    '[class.refused]': 'refused()',
    '[style.--st]': 'colour()',
    '[style.--lane-i]': 'order()',
  },
  imports: [Icon, StatusGlyph, BoardCardView],
  template: `
    <h2
      [class.head]="!hideHead()"
      [class.tw:sr-only]="hideHead()"
      [id]="headId"
      [attr.data-status]="status().id"
      tabindex="-1"
    >
      <app-status-glyph [color]="status().color" /><span class="name">{{ status().name }}</span
      >&ngsp;
      @if (refused()) {
        <span class="refusal"
          ><app-icon name="warning" [size]="14" /><ng-container i18n
            >The workflow does not go here from {{ dragged()?.status?.name }}.</ng-container
          ></span
        >
      }
    </h2>
    <div class="drop">
      @if (!cards().length) {
        @if (inView()) {
          <p class="none">{{ emptyInView() }}</p>
        } @else {
          <p class="none" i18n>No cards.</p>
        }
      }
      <ol
        class="cards"
        [class.bare]="!cards().length"
        [class.origin]="origin()"
        [attr.role]="cards().length ? 'list' : 'none'"
        [attr.aria-labelledby]="cards().length ? headId : null"
        [attr.data-zone]="status().id"
      >
        @for (card of cards(); track card.id) {
          @let pending = card.key === pendingKey();
          <li
            [attr.data-key]="card.key"
            [attr.aria-hidden]="pending ? 'true' : null"
            [class.pending]="pending"
            [class.movable]="canMove() && !pending"
            [style.--card-i]="$index"
            [style.view-transition-name]="sliding() ? 'card-' + card.id : null"
          >
            <app-board-card
              [card]="card"
              [days]="days()"
              [today]="today()"
              [canMove]="canMove() && !pending"
              [moves]="movesOf()(card)"
              [hintId]="hintId()"
              [held]="held()"
              [sheet]="sheet()"
              (picked)="picked.emit({ card, move: $event })"
            />
          </li>
        }
      </ol>
    </div>
  `,
  styleUrls: ['./board-drag.css', './board-drag-copy.css'],
  styles: `
    /* --column-width is public: the one-column board sets 100 %. A lane on the --lane surface (d-beacon-signal), its head sticky over its cards. */
    :host {
      --head-min: var(--space-40);
      --none-min: 76px;
      --none-ring: 1.5px;
      display: flex;
      flex-direction: column;
      inline-size: var(--column-width, var(--board-column));
      flex: 0 0 var(--column-width, var(--board-column));
      box-sizing: border-box;
      padding: 0 var(--space-6) var(--space-12);
      border-radius: var(--radius-lane);
      background: var(--lane);
      transition:
        background-color var(--dur-base) var(--curve-out),
        box-shadow var(--dur-base) var(--curve-out);
    }
    .head {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      display: flex;
      align-items: flex-start;
      gap: var(--space-4) var(--space-8);
      min-block-size: var(--head-min);
      margin: 0 calc(var(--space-6) * -1);
      padding: var(--space-10) var(--space-12) var(--space-8) var(--space-12);
      box-sizing: border-box;
      border-radius: var(--radius-lane) var(--radius-lane) 0 0;
      background: inherit;
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    /* The reason a refused lane gives takes its own line under the name. */
    :host(.refused) .head {
      flex-wrap: wrap;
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
    /* The room above the first card holds its focus ring under the sticky head. */
    /* Positioned: the drag measures the slot from the cards' layout offsets in it. */
    .cards {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      margin: 0;
      padding: var(--space-4) 0 0;
      list-style: none;
    }
    .cards.bare {
      min-block-size: var(--none-min);
      padding: 0;
    }
    /* One track that never grows past the lane: an auto track would take the width of a card's longest unbroken line. */
    .drop {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      flex: 1 0 auto;
    }
    .none,
    .cards {
      grid-area: 1 / 1;
    }
    .none {
      align-self: start;
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--none-min);
      margin: 0;
      border: var(--none-ring) dashed var(--control-ring);
      border-radius: var(--radius-tile);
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
  /** The column's place on the board, from 0: the arrival sweep runs lane by lane. */
  readonly order = input(0);
  /** Whether a card may go to a status (its own column always takes it back): the workflow's targets (plan decision 15). */
  readonly accepts = input<(card: BoardCard, to: Status) => boolean>(() => true);
  /** The card being dragged, anywhere on the board: a column it may not enter says so in its head. */
  readonly dragged = input<BoardCard | null>(null);
  /** The card shown waiting for the move panel. */
  readonly pendingKey = input<string | null>(null);
  /** A drag just ended: the handles open no menu for its click. */
  readonly held = input(false);
  /** Below 640 px: Move to opens as a sheet. */
  readonly sheet = input(false);
  /** A saved view is open and unchanged: an empty lane says so in words (views design, "The board"). */
  readonly inView = input(false);
  protected readonly emptyInView = computed(() => VIEW_WORDS.emptyLane(this.status().name));
  protected readonly headId = `wl-board-column-${++columns}`;
  protected readonly sliding = computed(() => reordering().has(laneMotion(this.status())));
  /** The dragged card came from this column: its place is the dashed ghost (moves frame 03). */
  protected readonly origin = computed(() => this.dragged()?.status.id === this.status().id);
  protected readonly refused = computed(() => {
    const card = this.dragged();
    return !!card && !this.origin() && !this.accepts()(card, this.status());
  });
  /** The status colour the lane lights in while a card is dragged over it (d-beacon-signal "lane under pointer"). */
  protected readonly colour = computed(() => `var(--${this.status().color}, var(--st-todo))`);
}
