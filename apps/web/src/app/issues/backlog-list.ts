import {
  CdkDrag,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDragPreview,
  CdkDropList,
  type CdkDragDrop,
  type CdkDragEnd,
  type CdkDragMove,
  type CdkDragStart,
} from '@angular/cdk/drag-drop';
import {
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { IssueListItem, Place, Sprint } from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { reordering } from '../ui/atoms/reorder-motion';
import { BacklogHandle, ROW_SHORTCUTS, type LabelledMove } from './backlog-handle';
import { IssueRow } from './issue-row';
import { sprintPlace } from './property-options';
import {
  isDone,
  menuMoves,
  movable,
  placeForDrop,
  placeForStep,
  type ListId,
  type MenuMove,
} from './placement';

/** A move asked for on one of the page's lists: by a drag, Alt+Arrow (`step`) or Move to (`menu`), from the list `from` to `place` of the list `to`. */
export interface Moved {
  keys: string[];
  from: ListId;
  to: ListId;
  place: Place;
  how: 'drag' | 'step' | 'menu';
}

/** The name a list goes by in a running reorder (`withReorderMotion`'s `lists`): its rows take view-transition names only while it is in `reordering()`. */
export const motionName = (id: ListId): string => (id === 'backlog' ? 'backlog' : `sprint-${id}`);

/** One list of the backlog page, the backlog or a sprint's (backlog-c frames 01, 08 to 17, 24 to 26; plan Task 13): a page card with the list's head, its rows on the issue list's compact grid (`issue-list.css`, so both lists keep one geometry), "Show more" with no number and the list's foot. A row is wave C's `IssueRow` without a status; an open row of a person who may plan has a handle in its lead cell (drag handle and Move to) and moves with Alt+ArrowUp and Alt+ArrowDown on its link or its handle. A done row (a sprint's foot) has neither and is no drop position (plan decision 38). The list is one CDK drop list of the page's group, so a row drags within it and to the other lists; below the split drag is off and Move to is the way (decision 31). Presentational: it emits `moved` and says only what changes nothing ("FLT-531 is already at the top."); the page moves, announces and puts focus back. */
@Component({
  selector: 'app-backlog-list',
  host: { '(keydown)': 'keydown($event)' },
  imports: [
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    CdkDragPreview,
    BacklogHandle,
    Icon,
    IssueRow,
    LinkDirective,
  ],
  template: `
    <div class="wl-card card">
      <div class="head"><ng-content select="[listHead]" /></div>
      @if (!items().length) {
        <!-- Under the list, which stays and covers it, so an empty list still takes a drop (backlog-c frame 11). -->
        <div class="empty">
          @if (emptyText(); as said) {
            <p class="drop">{{ said }}</p>
          }
          <ng-content select="[listEmpty]" />
        </div>
      }
      <!-- role="list": Safari drops the list role of a ul whose bullets are gone; none while it holds nothing. -->
      <ul
        class="wl-list list-grid compact rows"
        [class.bare]="!items().length"
        [class.in-sprint]="id() !== 'backlog'"
        [class.folded]="folded()"
        [attr.role]="items().length ? 'list' : 'none'"
        [attr.aria-labelledby]="items().length ? labelledBy() : null"
        cdkDropList
        [cdkDropListData]="id()"
        [cdkDropListDisabled]="!canPlan() || dragOff()"
        (cdkDropListDropped)="dropped($event)"
      >
        @for (item of items(); track item.id) {
          @if (isDone(item)) {
            <li
              class="wl-row list-row done"
              [attr.data-key]="item.key"
              [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
            >
              <app-issue-row [item]="item" [showStatus]="false" compact />
            </li>
          } @else {
            <!-- A row with nowhere to go (the only row, no sprint) has no handle, no shortcut and no drag: a menu button would open nothing. -->
            @let rowMoves = moves().get(item.key) ?? [];
            @let canMove = canPlan() && rowMoves.length > 0;
            <li
              class="wl-row list-row"
              cdkDrag
              [cdkDragData]="item.key"
              [cdkDragDisabled]="!canMove || dragOff()"
              [cdkDragPreviewContainer]="'parent'"
              [attr.data-key]="item.key"
              [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
              (cdkDragStarted)="lifted($event)"
              (cdkDragEntered)="over($event.container)"
              (cdkDragMoved)="follow($event)"
              (cdkDragEnded)="released($event)"
            >
              <app-issue-row
                [item]="item"
                [showStatus]="false"
                compact
                [shortcuts]="canMove ? shortcuts : null"
              >
                @if (canMove) {
                  <app-backlog-handle
                    issueRowLead
                    class="lead"
                    cdkDragHandle
                    [key]="item.key"
                    [moves]="rowMoves"
                    [held]="held()"
                    (pick)="picked(item.key, $event)"
                  />
                }
              </app-issue-row>
              <!-- Where the row will land (backlog-c frames 09 and 10): the dashed slot in the backlog, the orange insertion line in a sprint (drawn by the list it is over). -->
              <ng-template cdkDragPlaceholder>
                <li class="slot" aria-hidden="true"></li>
              </ng-template>
              <!-- The lifted row: the row on its own grid, as it is drawn in the list, as wide as the list it is over and below the pointer (backlog-c frame 10). In the list's DOM (CDK shows it in the top layer, so the card does not clip it), where it inherits the grid's tokens. A picture: inert, so its link takes no focus. -->
              <ng-template cdkDragPreview>
                <div
                  class="preview"
                  inert
                  aria-hidden="true"
                  [class.over-sprint]="liftBox()?.sprint"
                  [style.inline-size.px]="liftBox()?.width"
                  [style.--lift-x.px]="liftShift().x"
                  [style.--lift-y.px]="liftShift().y"
                >
                  <div class="lifted list-grid compact">
                    <div class="list-row">
                      <app-issue-row [item]="item" [showStatus]="false" compact
                        ><span issueRowLead class="lead grip"><app-icon name="grip" /></span
                      ></app-issue-row>
                    </div>
                  </div>
                </div>
              </ng-template>
            </li>
          }
        }
      </ul>
      @if (hasMore()) {
        <div class="foot">
          <button type="button" appLink (click)="more.emit()" i18n>Show more</button>
        </div>
      }
      <ng-content select="[listFoot]" />
    </div>
  `,
  styleUrls: ['./issue-list.css', './backlog-list.css', './backlog-fold.css'],
})
export class BacklogList {
  readonly id = input.required<ListId>();
  readonly items = input.required<readonly IssueListItem[]>();
  /** The open sprints, for Move to's other lists. */
  readonly sprints = input<readonly Pick<Sprint, 'number' | 'name' | 'state'>[]>([]);
  readonly canPlan = input(false);
  /** Below the split (900 px): no drag, Move to stays (plan decision 31). */
  readonly dragOff = input(false);
  readonly hasMore = input(false);
  /** The id of the heading that names the list (the backlog pane's, a sprint's). */
  readonly labelledBy = input.required<string>();
  /** An empty list's drop sentence ("Drop issues here, or use Move to on an issue."), in the drop area that lights while a row is dragged over it. */
  readonly emptyText = input<string | null>(null);
  /** The active sprint folded to its header (plan P2B decision 33): given no rows, the list covers the whole card while a row is dragged, so a drop on the header lands at the sprint's bottom. */
  readonly folded = input(false);
  readonly moved = output<Moved>();
  readonly more = output<void>();
  protected readonly isDone = isDone;
  protected readonly shortcuts = ROW_SHORTCUTS;
  /** A drag just ended: the handle it ended on opens no menu for the click that follows. */
  protected readonly held = signal(false);
  /** The list the lifted row is over: the row takes its width and lines up with it (backlog-c frame 10). */
  protected readonly liftBox = signal<{ left: number; width: number; sprint: boolean } | null>(
    null,
  );
  /** The pointer and the foot of the slot (or the insertion line): CDK puts the row's corner at the pointer, and the row is moved from there to the list's start and to just under the slot, so the slot or the line stays in sight (frames 09 and 10). */
  private readonly pointer = signal({ x: 0, y: 0 });
  private readonly slotFoot = signal(0);
  private overList: HTMLElement | null = null;
  protected readonly liftShift = computed(() => ({
    x: (this.liftBox()?.left ?? 0) - this.pointer().x,
    y: this.slotFoot() - this.pointer().y,
  }));
  protected readonly sliding = computed(() => reordering().has(motionName(this.id())));
  /** Move to of each open row, with its words. */
  protected readonly moves = computed(() => {
    const items = this.items();
    const sprints = this.sprints();
    return new Map(
      movable(items).map((item) => [
        item.key,
        menuMoves(this.id(), items, item.key, sprints).map((move): LabelledMove => ({
          ...move,
          label: this.labelOf(move, sprints),
        })),
      ]),
    );
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Puts focus on the row `key` of this list, on its link or its handle (its link when it has no handle); false when the list does not hold it. */
  focusRow(key: string, on: 'link' | 'handle'): boolean {
    const row = this.host.querySelector(`li[data-key="${key}"]`);
    const link = row?.querySelector<HTMLElement>('a.wl-row-link') ?? null;
    const target =
      on === 'handle'
        ? (row?.querySelector<HTMLElement>('app-backlog-handle button') ?? link)
        : link;
    target?.focus();
    return target !== null;
  }

  /** Puts focus on the heading that names the list (after a refused move took the row away). */
  focusHeading(): void {
    document.getElementById(this.labelledBy())?.focus();
  }

  protected dropped(event: CdkDragDrop<ListId, ListId, string>): void {
    const key = event.item.data;
    const from = event.previousContainer.data;
    if (from === this.id() && event.previousIndex === event.currentIndex) return;
    // The open rows without the dragged one: CDK counts only them (done rows are no drag items), and an index past them (the pointer entered below the done rows) lands after the last.
    const open = movable(this.items()).filter((item) => item.key !== key);
    // A folded list shows none of its rows: a drop on it goes to its bottom.
    const place = this.folded()
      ? { at: 'bottom' as const }
      : placeForDrop(open, Math.min(event.currentIndex, open.length));
    this.moved.emit({ keys: [key], from, to: this.id(), place, how: 'drag' });
  }

  protected keydown(event: KeyboardEvent): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    const key = (event.target as Element).closest<HTMLElement>('li[data-key]')?.dataset['key'];
    const item = this.items().find((each) => each.key === key);
    if (!this.canPlan() || !key || !item || isDone(item)) return;
    event.preventDefault();
    const up = event.key === 'ArrowUp';
    const place = placeForStep(movable(this.items()), key, up ? -1 : 1);
    if (place) {
      this.moved.emit({ keys: [key], from: this.id(), to: this.id(), place, how: 'step' });
      return;
    }
    announcePolitely(
      this.injector,
      up
        ? $localize`${key}:key: is already at the top.`
        : $localize`${key}:key: is already at the bottom.`,
    );
  }

  protected picked(key: string, move: MenuMove): void {
    this.moved.emit({ keys: [key], from: this.id(), to: move.to, place: move.place, how: 'menu' });
  }

  protected lifted({ source, event }: CdkDragStart): void {
    // CDK keeps the lifted row's hidden original at the body's end until the drop: inert, so it is no stray list item with a link and a button in the accessibility tree (as the board's cards).
    source.element.nativeElement.inert = true;
    this.held.set(true);
    const point = 'touches' in event ? event.touches[0] : event;
    this.pointer.set({ x: point?.clientX ?? 0, y: point?.clientY ?? 0 });
    this.over(source.dropContainer);
    this.measureSlot(source);
  }

  protected over(list: CdkDropList<ListId>): void {
    this.overList = list.element.nativeElement;
    const { left, width } = this.overList.getBoundingClientRect();
    this.liftBox.set({ left, width, sprint: list.data !== 'backlog' });
  }

  protected follow({ source, pointerPosition }: CdkDragMove): void {
    this.pointer.set(pointerPosition);
    this.measureSlot(source);
  }

  /** The slot's foot; over an empty list, which draws no slot but lights its drop area, the middle of that area (frame 11). */
  private measureSlot(source: CdkDrag): void {
    const slot = source.getPlaceholderElement().getBoundingClientRect();
    const area = this.overList?.getBoundingClientRect();
    this.slotFoot.set(slot.height > 0 || !area ? slot.bottom : (area.top + area.bottom) / 2);
  }

  protected released({ source }: CdkDragEnd): void {
    source.element.nativeElement.inert = false;
    // After the click that may end the drag on the handle.
    setTimeout(() => this.held.set(false));
  }

  private labelOf(
    move: MenuMove,
    sprints: readonly Pick<Sprint, 'number' | 'name' | 'state'>[],
  ): string {
    switch (move.kind) {
      case 'up':
        return $localize`Move up`;
      case 'down':
        return $localize`Move down`;
      case 'top':
        return $localize`To the top`;
      case 'bottom':
        return $localize`To the bottom`;
      case 'list': {
        if (move.to === 'backlog') return $localize`Backlog`;
        const sprint = sprints.find((each) => each.number === move.to);
        return sprintPlace(sprint?.name ?? '', sprint?.state === 'active');
      }
    }
  }
}
