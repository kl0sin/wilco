import {
  CdkDrag,
  CdkDragHandle,
  CdkDropList,
  type CdkDragDrop,
  type CdkDragEnd,
  type CdkDragStart,
} from '@angular/cdk/drag-drop';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BOARD_DAYS, type BoardCard, type BoardScope, type Status } from '@wilco/contracts';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { reordering } from '../ui/atoms/reorder-motion';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ListRow } from '../ui/molecules/list-row';
import { cardsIn, type CardMove } from './board';
import { laneMotion, outsideLane, type BoardDrop } from './board-column';
import { BoardHandle } from './board-handle';

let panels = 0;

/** The done panel at the board's right (board-c frames 01 and 04; plan decisions 6, 7, 16, 30): one section per done status in position order, each an `h2` with its glyph and name over compact rows (key, the resolution for a status that has them, the assignee's face, the title on one line; the row's link opens the issue), "No cards." in an empty section, "Done in the last 14 days" first on the Kanban view, and "All done issues" (the issue list filtered to the done statuses, no number) when the panel holds only the first of them. For a person who may move cards each row has the Move to handle. Presentational: it emits the move picked. */
@Component({
  selector: 'app-board-done-panel',
  imports: [
    RouterLink,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    ChangedMark,
    Face,
    Icon,
    IssueKey,
    LinkDirective,
    StatusGlyph,
    ListRow,
    BoardHandle,
  ],
  template: `
    <aside aria-label="Done issues" i18n-aria-label>
      @if (scope() === 'open') {
        <p class="lead" i18n>Done in the last {{ days }} days</p>
      }
      @for (section of sections(); track section.status.id) {
        @let refused = refusedBy(section.status);
        <section [attr.aria-labelledby]="section.headId" [class.refused]="refused">
          <h2
            class="head"
            [id]="section.headId"
            [attr.data-status]="section.status.id"
            tabindex="-1"
          >
            <app-status-glyph [color]="section.status.color" /><span>{{ section.status.name }}</span
            >&ngsp;
            @if (refused) {
              <span class="refusal"
                ><app-icon name="warning" [size]="14" /><ng-container i18n
                  >Not allowed from {{ dragged()?.status?.name }}</ng-container
                ></span
              >
            }
          </h2>
          @if (!section.cards.length) {
            <p class="none" i18n>No cards.</p>
          }
          <!-- A drop list that never sorts: the panel is not reordered, a drop moves the card to the section's status where its rank sorts (plan decision 16). -->
          <ul
            class="rows"
            [class.bare]="!section.cards.length"
            [attr.role]="section.cards.length ? 'list' : 'none'"
            cdkDropList
            cdkDropListSortingDisabled
            [cdkDropListData]="section.status"
            [cdkDropListDisabled]="dragOff()"
            [cdkDropListEnterPredicate]="section.enter"
            (cdkDropListDropped)="drop($event)"
          >
            @for (card of section.cards; track card.id) {
              @let pending = card.key === pendingKey();
              <li
                class="row"
                [class.movable]="canMove() && !pending"
                [class.pending]="pending"
                [attr.data-key]="card.key"
                [attr.aria-hidden]="pending ? 'true' : null"
                [style.view-transition-name]="sliding(section.status) ? 'card-' + card.id : null"
                cdkDrag
                [cdkDragData]="card"
                [cdkDragDisabled]="!canMove() || pending"
                [cdkDragPreviewContainer]="'parent'"
                (cdkDragStarted)="lift($event, card)"
                (cdkDragEnded)="land($event)"
              >
                @if (canMove() && !pending) {
                  <app-board-handle
                    cdkDragHandle
                    [key]="card.key"
                    [moves]="movesOf()(card)"
                    [hintId]="hintId()"
                    [held]="held()"
                    [sheet]="sheet()"
                    [shortcuts]="shortcuts"
                    (picked)="picked.emit({ card, move: $event })"
                  />
                }
                <span class="line" [id]="detailsOf(card)">
                  <app-issue-key size="sm" [key]="card.key" />&ngsp;
                  @if (card.resolution; as resolution) {
                    <span class="resolution">{{ resolution }}</span>&ngsp;
                  }
                  @if (card.changed) {
                    <!-- Named in the link's description, as on a card (plan decision 19). -->
                    <app-changed-mark size="line" />
                  }
                  <span class="grow"></span>
                  @if (card.assignee; as who) {
                    <span class="tw:sr-only" i18n>Assigned to {{ who.name }}</span>
                    <app-face [person]="who" decorative />
                  }</span
                >&ngsp;
                <a
                  class="title"
                  appListRow
                  [draggable]="false"
                  [details]="detailsOf(card)"
                  [routerLink]="['/issues', card.key]"
                  [attr.title]="card.title"
                  [attr.aria-keyshortcuts]="canMove() && !pending ? shortcuts : null"
                  >{{ card.title }}</a
                >
              </li>
            }
          </ul>
        </section>
      }
      @if (filtered() && !sections().length) {
        <!-- Filters leave no done issue (board-c-states frame 12): said as the panel's lead. -->
        <p class="lead" i18n>No cards.</p>
      }
      @if (more()) {
        <p class="foot">
          <a appLink [routerLink]="['/projects', projectKey()]" [queryParams]="allDone()" i18n
            >All done issues</a
          >
        </p>
      }
    </aside>
  `,
  styleUrls: ['./board-done-panel.css', './board-drag.css'],
})
export class BoardDonePanel {
  readonly statuses = input.required<readonly Status[]>();
  readonly cards = input.required<readonly BoardCard[]>();
  /** The panel holds only the first of the done issues (the board's `doneMore`). */
  readonly more = input(false);
  readonly scope = input.required<BoardScope>();
  readonly projectKey = input.required<string>();
  readonly canMove = input(false);
  /** Filters are on: a section with no matching issue is left out (board-c-states frame 10). */
  readonly filtered = input(false);
  readonly movesOf = input<(card: BoardCard) => readonly CardMove[]>(() => []);
  readonly hintId = input<string | null>(null);
  readonly picked = output<{ card: BoardCard; move: CardMove }>();
  /** As the column's: no drag below the split or for a person who may not move cards, the workflow's targets, the card waiting for the move panel, a drag that just ended. */
  readonly dragOff = input(false);
  readonly accepts = input<(card: BoardCard, to: Status) => boolean>(() => true);
  readonly pendingKey = input<string | null>(null);
  readonly held = input(false);
  /** Below 640 px: Move to opens as a sheet. */
  readonly sheet = input(false);
  /** The card being dragged, anywhere on the board: a section it may not enter says so in its head. */
  readonly dragged = input<BoardCard | null>(null);
  readonly lifted = output<BoardCard>();
  readonly landed = output<void>();
  readonly dropped = output<BoardDrop>();
  /** A done row moves across with Alt+ArrowLeft and Alt+ArrowRight only (plan decision 16). */
  protected readonly shortcuts = 'Alt+ArrowLeft Alt+ArrowRight';
  private readonly base = `wl-done-${++panels}`;
  /** The Kanban view's window (plan decision 6). */
  protected readonly days = BOARD_DAYS;
  protected readonly sections = computed(() =>
    this.statuses()
      .map((status, i) => ({
        status,
        headId: `${this.base}-${i}`,
        cards: cardsIn(this.cards(), status.id),
        enter: this.enterOf(status),
      }))
      .filter((section) => !this.filtered() || section.cards.length > 0),
  );
  /** Milestone 6's address of the issue list filtered to these statuses. */
  protected readonly allDone = computed(() => ({
    status: this.statuses().map((status) => status.name),
  }));

  protected sliding(status: Status): boolean {
    return reordering().has(laneMotion(status));
  }

  /** A section takes a card its status may enter, and a card of its own status back. */
  protected enterOf(status: Status): (drag: CdkDrag<BoardCard>) => boolean {
    return (drag) => drag.data.status.id === status.id || this.accepts()(drag.data, status);
  }

  protected refusedBy(status: Status): boolean {
    const card = this.dragged();
    return !!card && card.status.id !== status.id && !this.accepts()(card, status);
  }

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
      to: event.container.data,
      index: event.currentIndex,
      within: event.previousContainer === event.container,
      previousIndex: event.previousIndex,
      outside: outsideLane(event),
    });
  }

  protected detailsOf(card: BoardCard): string {
    return `${this.base}-${card.key}`;
  }
}
