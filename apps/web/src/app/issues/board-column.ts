import {
  CdkDrag,
  CdkDropList,
  type CdkDragDrop,
  type CdkDragEnd,
  type CdkDragStart,
} from '@angular/cdk/drag-drop';
import { Component, booleanAttribute, computed, input, output } from '@angular/core';
import type { BoardCard, Status } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { reordering } from '../ui/atoms/reorder-motion';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import type { CardMove } from './board';
import { BoardCardView } from './board-card';

/** A card dropped on a column or a done section: at `index` of the target's list (CDK's count), whether it came from that list, and whether it was let go outside every lane (then nothing moves). */
export interface BoardDrop {
  card: BoardCard;
  to: Status;
  index: number;
  within: boolean;
  previousIndex: number;
  outside: boolean;
}

/** Whether a drop was let go outside every lane: CDK's own test is the list's box, which leaves out the lane's head, so a drop over a column's or a section's head counts as inside its lane. */
export function outsideLane(event: CdkDragDrop<Status, Status, BoardCard>): boolean {
  if (event.isPointerOverContainer) return false;
  const list = event.container.element.nativeElement;
  const lane = list.closest('app-board-column, section') ?? list;
  const point = event.dropPoint as { x: number; y: number } | undefined;
  if (!point) return true;
  const box = lane.getBoundingClientRect();
  return !(
    point.x >= box.left &&
    point.x <= box.right &&
    point.y >= box.top &&
    point.y <= box.bottom
  );
}

/** The name a lane goes by in a running reorder (`withReorderMotion`): its cards take view-transition names only then. */
export const laneMotion = (status: Pick<Status, 'id'>): string => `board-${status.id}`;

let columns = 0;

/** One column of the board (board-c frame 01, board-c-moves frames 01 to 03; plan decisions 15, 30): its head, an `h2` with the status glyph and name and no count, sticky at the top of the board's strip, and while a card the workflow keeps out is dragged "Not allowed from Reopened" under it on a dimmed column; then its cards as a list named by the head, or a quiet "No cards." under the list, which stays and fills the column so an empty column takes a drop. The list is a CDK drop list of the page's group: a card drags by its handle, the column refuses a card its status may not enter (`accepts`), and the place a drop lands is the insertion line (a dashed ghost in the column it came from). A card waiting for the move panel (`pendingKey`) is outlined, without its handle, and hidden from screen readers. */
@Component({
  selector: 'app-board-column',
  host: { '[class.refused]': 'refused()' },
  imports: [CdkDropList, CdkDrag, Icon, StatusGlyph, BoardCardView],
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
            >Not allowed from {{ dragged()?.status?.name }}</ng-container
          ></span
        >
      }
    </h2>
    <div class="drop">
      @if (!cards().length) {
        <p class="none" i18n>No cards.</p>
      }
      <ol
        class="cards"
        [class.bare]="!cards().length"
        [class.origin]="origin()"
        [attr.role]="cards().length ? 'list' : 'none'"
        [attr.aria-labelledby]="cards().length ? headId : null"
        cdkDropList
        [cdkDropListData]="status()"
        [cdkDropListDisabled]="dragOff()"
        [cdkDropListEnterPredicate]="enter"
        (cdkDropListDropped)="drop($event)"
      >
        @for (card of cards(); track card.id) {
          @let pending = card.key === pendingKey();
          <li
            cdkDrag
            [cdkDragData]="card"
            [cdkDragDisabled]="!canMove() || pending"
            [cdkDragPreviewContainer]="'parent'"
            [attr.data-key]="card.key"
            [attr.aria-hidden]="pending ? 'true' : null"
            [class.pending]="pending"
            [style.view-transition-name]="sliding() ? 'card-' + card.id : null"
            (cdkDragStarted)="lift($event, card)"
            (cdkDragEnded)="land($event)"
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
  styleUrl: './board-drag.css',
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
    /* Over "No cards.", the drop target of an empty column. */
    .cards.bare {
      min-block-size: var(--none-min);
      padding: 0;
    }
    /* While a card the workflow keeps out is dragged (board-c-moves frame 01): the column dims (the head's words: board-drag.css). Its cards keep their contrast: the frame's .68 fade took their text under 4.5:1. */
    :host(.refused) {
      background: var(--refused-surface);
    }
    :host(.refused) .head {
      flex-wrap: wrap;
      background: var(--refused-surface);
      box-shadow: none;
    }
    .drop {
      display: grid;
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
  /** Below the split, or for a person who may not move cards: no drag. */
  readonly dragOff = input(false);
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
  readonly lifted = output<BoardCard>();
  readonly landed = output<void>();
  readonly dropped = output<BoardDrop>();
  protected readonly headId = `wl-board-column-${++columns}`;
  protected readonly sliding = computed(() => reordering().has(laneMotion(this.status())));
  /** The dragged card came from this column: its place is the dashed ghost (moves frame 03). */
  protected readonly origin = computed(() => this.dragged()?.status.id === this.status().id);
  protected readonly refused = computed(() => {
    const card = this.dragged();
    return !!card && !this.origin() && !this.accepts()(card, this.status());
  });
  protected readonly enter = (drag: CdkDrag<BoardCard>): boolean =>
    drag.data.status.id === this.status().id || this.accepts()(drag.data, this.status());

  /** While the card is lifted, CDK keeps its original hidden at the body's end, out of its list: inert, so it is no stray list item with a link and a button in the accessibility tree. */
  protected lift(event: CdkDragStart, card: BoardCard): void {
    event.source.element.nativeElement.inert = true;
    this.lifted.emit(card);
  }

  protected land(event: CdkDragEnd): void {
    event.source.element.nativeElement.inert = false;
    this.landed.emit();
  }

  protected drop(event: CdkDragDrop<Status, Status, BoardCard>): void {
    this.dropped.emit({
      card: event.item.data,
      to: this.status(),
      index: event.currentIndex,
      within: event.previousContainer === event.container,
      previousIndex: event.previousIndex,
      outside: outsideLane(event),
    });
  }
}
