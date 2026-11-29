import { Component, ElementRef, Injector, computed, inject, input, output } from '@angular/core';
import type { EpicRef, IssueListItem, Place, Sprint } from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { LinkDirective } from '../ui/atoms/link';
import { reordering } from '../ui/atoms/reorder-motion';
import { BacklogHandle, ROW_SHORTCUTS, type LabelledMove } from './backlog-handle';
import { edgeSentence, topLabel } from './backlog-messages';
import { IssueRow } from './issue-row';
import { sprintPlace } from './property-options';
import {
  inBacklog,
  isDone,
  isGroup,
  menuMoves,
  movable,
  placeForStep,
  type GroupId,
  type ListId,
  type MenuMove,
} from './placement';

/** A group of the grouped backlog as Move to offers it: its id, its words and its epic (null for "No epic"). */
export interface GroupChoice {
  id: GroupId;
  name: string;
  epic: EpicRef | null;
}

const INTO_SPRINT = $localize`Into a sprint`;
const INTO_EPIC = $localize`Into an epic`;

/** A move asked for on one of the page's lists: by a drag (the page's), Alt+Arrow (`step`) or Move to (`menu`), from the list `from` to `place` of the list `to`. */
export interface Moved {
  keys: string[];
  from: ListId;
  to: ListId;
  place: Place;
  how: 'drag' | 'step' | 'menu';
}

/** The name a list goes by in a running reorder (`withReorderMotion`'s `lists`): its rows take view-transition names only while it is in `reordering()`. */
export const motionName = (id: ListId): string =>
  typeof id === 'number' ? `sprint-${id}` : id.replace(':', '-');

/** One list of the backlog page, the backlog or a sprint's (backlog-c frames 01, 08 to 17, 24 to 26; plan Task 13): a page card with the list's head, its rows on the issue list's compact grid (`issue-list.css`, so both lists keep one geometry), "Show more" with no number and the list's foot. A row is wave C's `IssueRow` without a status, with no lead column: its content starts on the edge of the card's head (the type glyph 10 px in, on a group's chevron in a group). An open row of a person who may plan has a Move to button (`BacklogHandle`) at its end: in a column of its own below the split and without hover; from the split with hover, where a mouse drags, out of sight until it holds keyboard focus or its menu is open, then over the face. It moves with Alt+ArrowUp and Alt+ArrowDown on its link or its button. A done row (a sprint's foot) has neither, keeps its type glyph with its title quiet and its status said, and is no drop position (plan decision 38). The card is a lane of the page's drag (`PointerDrag`, its list the zone), so a row is picked up anywhere and drags within it and to the other lists; below the split drag is off and Move to is the way (decision 31). Presentational: it emits `moved` and says only what changes nothing ("FLT-531 is already at the top."); the page moves, announces and puts focus back. */
@Component({
  selector: 'app-backlog-list',
  host: { '(keydown)': 'keydown($event)', '[attr.data-group]': "isGroup(id()) ? '' : null" },
  imports: [BacklogHandle, IssueRow, LinkDirective],
  template: `
    <!-- A lane of the page's drag (\`PointerDrag\`): lit while a row is over the card, the live preview at the slot in its list. -->
    <div class="wl-card card" data-lane [attr.data-drop-whole]="wholeDrop() ? '' : null">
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
        [class.in-sprint]="!inBacklog(id())"
        [class.folded]="folded()"
        [attr.role]="items().length ? 'list' : 'none'"
        [attr.aria-labelledby]="items().length ? labelledBy() : null"
        [attr.data-zone]="id()"
      >
        @for (item of items(); track item.id) {
          @if (isDone(item)) {
            <li
              class="wl-row list-row done"
              [class.open]="item.key === previewed()"
              data-still
              [attr.data-key]="item.key"
              [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
            >
              <app-issue-row
                [item]="item"
                [showStatus]="false"
                compact
                withLabels
                [epic]="epicPlace()"
                quietEpics
                [peek]="peek()"
                [open]="item.key === previewed()"
              />
            </li>
          } @else {
            <!-- A row with nowhere to go (the only row, no sprint) has no Move to button, no shortcut and no drag: a menu button would open nothing. -->
            @let rowMoves = moves().get(item.key) ?? [];
            @let canMove = canPlan() && rowMoves.length > 0;
            <li
              class="wl-row list-row"
              [class.open]="item.key === previewed()"
              [class.movable]="canMove && !dragOff()"
              [attr.data-still]="canMove && !dragOff() ? null : ''"
              [attr.data-key]="item.key"
              [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
            >
              <app-issue-row
                [item]="item"
                [showStatus]="false"
                compact
                withLabels
                [epic]="epicPlace()"
                quietEpics
                [shortcuts]="canMove ? shortcuts : null"
                [peek]="peek()"
                [open]="item.key === previewed()"
              >
                @if (canMove) {
                  <app-backlog-handle
                    issueRowLead
                    class="lead"
                    [key]="item.key"
                    [moves]="rowMoves"
                    [grouped]="groups() !== null && isGroup(id())"
                    (pick)="picked(item.key, $event)"
                  />
                }
              </app-issue-row>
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
  styleUrls: [
    './issue-list.css',
    './backlog-list.css',
    './backlog-drag.css',
    './backlog-fold.css',
    './backlog-list-epics.css',
  ],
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
  /** The project has an epic-level type (epics design): One list's rows get the Epic column, a sprint's rows the tag after the title. */
  readonly epics = input(false);
  /** The grouped backlog's groups in their order, "No epic" last: Move to offers them and is found by typing (epics design). Null in One list. */
  readonly groups = input<readonly GroupChoice[] | null>(null);
  /** The group this list is, by its epic's name or "No epic": Alt+Arrow's edge sentence names it. */
  readonly groupName = input<string | null>(null);
  /** Nothing to drop between (a closed, empty or loading group): a drop anywhere on the card keeps the row's place. */
  readonly wholeDrop = input(false);
  /** A filter hides rows (filters design, "Moves under a filter"): the ends are always offered, a group's first-row item names its row, and the edge sentences say what the filters show. */
  readonly filtered = input(false);
  /** The rows open the issue preview (issue preview design, "On the backlog"); `previewed` is the row it shows. */
  readonly peek = input(false);
  readonly previewed = input<string | null>(null);
  readonly moved = output<Moved>();
  readonly more = output<void>();
  protected readonly isDone = isDone;
  protected readonly inBacklog = inBacklog;
  protected readonly isGroup = isGroup;
  /** One list's column, a sprint's tag after the title; nothing inside a group, which names its epic. */
  protected readonly epicPlace = computed(() =>
    !this.epics() || isGroup(this.id()) ? null : this.id() === 'backlog' ? 'column' : 'after',
  );
  protected readonly shortcuts = ROW_SHORTCUTS;
  protected readonly sliding = computed(() => reordering().has(motionName(this.id())));
  /** Move to of each open row, with its words. */
  protected readonly moves = computed(() => {
    const items = this.items();
    const sprints = this.sprints();
    const groups = this.groups();
    return new Map(
      movable(items).map((item) => [
        item.key,
        menuMoves(
          this.id(),
          items,
          item.key,
          sprints,
          groups?.map((group) => group.id),
          this.filtered(),
        ).map((move): LabelledMove => ({
          ...move,
          label: this.labelOf(move, sprints),
          ...this.epicOf(move),
        })),
      ]),
    );
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Puts focus on the row `key` of this list, on its link or its Move to button (its link when it has none); false when the list does not hold it. */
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
      edgeSentence(key, up, this.groupName(), this.hasMore(), this.filtered()),
    );
  }

  /** Into a group: its epic's tag and key; in the grouped backlog, the words over the sprints and the epics. */
  private epicOf(move: MenuMove): Pick<LabelledMove, 'epic' | 'meta' | 'section'> {
    const groups = this.groups();
    if (move.kind !== 'list' || !groups || !isGroup(this.id())) return {};
    const group = groups.find((each) => each.id === move.to);
    if (!group) return { section: INTO_SPRINT };
    return group.epic
      ? { epic: group.epic, meta: group.epic.key, section: INTO_EPIC }
      : { section: INTO_EPIC };
  }

  protected picked(key: string, move: MenuMove): void {
    this.moved.emit({ keys: [key], from: this.id(), to: move.to, place: move.place, how: 'menu' });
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
        return topLabel(move.place, this.filtered());
      case 'bottom':
        return $localize`To the bottom`;
      case 'list': {
        if (move.to === 'backlog') return $localize`Backlog`;
        if (isGroup(move.to))
          return isGroup(this.id())
            ? (this.groups()?.find((each) => each.id === move.to)?.name ?? '')
            : $localize`Backlog`;
        const sprint = sprints.find((each) => each.number === move.to);
        return sprintPlace(sprint?.name ?? '', sprint?.state === 'active');
      }
    }
  }
}
