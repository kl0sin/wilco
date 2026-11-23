import { CdkDragHandle } from '@angular/cdk/drag-drop';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BoardCard } from '@wilco/contracts';
import { ActivityStrip } from '../ui/atoms/activity-strip';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { Mark } from '../ui/atoms/mark';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { TypeIcon } from '../ui/atoms/type-icon';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { ListRow } from '../ui/molecules/list-row';
import type { CardMove } from './board';
import { BoardHandle, CARD_SHORTCUTS } from './board-handle';
import { actorName, lastChangeWords } from './board-words';

let cards = 0;

/** One card of the board (board-c frame 01, board-c-states frame 16; plan decisions 8, 19 to 21): the changed mark at its corner, who did what last and when (face 22, or the wilco mark for the system), the title (three lines at most; the link to the issue, its name the whole title, stretched over the card and described by the rest), the key row (type, key, size, the priority glyph above Medium only, the assignee's face at its end), at most two chips (stuck is the only one with data), the history strip, and for a person who may move it the Move to handle (shown on hover and focus, always on a touch screen). Presentational: it sends nothing and emits the move picked. */
@Component({
  selector: 'app-board-card',
  host: { '[class.marked]': 'card().changed' },
  imports: [
    RouterLink,
    ListRow,
    ActivityStrip,
    ChangedMark,
    Chip,
    Face,
    IssueKey,
    Mark,
    PriorityGlyph,
    SizeChip,
    TypeIcon,
    RelativeTimePipe,
    BoardHandle,
    CdkDragHandle,
  ],
  templateUrl: './board-card.html',
  styleUrl: './board-card.css',
})
export class BoardCardView {
  readonly card = input.required<BoardCard>();
  /** The strip's window (the sprint's working days, or the last 14 days). */
  readonly days = input.required<readonly string[]>();
  readonly today = input.required<string>();
  /** The person may work in the project and it is not archived: the handle and its shortcuts show. */
  readonly canMove = input(false);
  readonly moves = input<readonly CardMove[]>([]);
  /** The id of the board's keyboard sentence. */
  readonly hintId = input<string | null>(null);
  /** A drag just ended: the handle opens no menu for the click that ends it. */
  readonly held = input(false);
  /** Below 640 px: Move to opens as a sheet. */
  readonly sheet = input(false);
  readonly picked = output<CardMove>();
  protected readonly shortcuts = CARD_SHORTCUTS;
  protected readonly ids = (() => {
    const base = `wl-card-${++cards}`;
    return {
      last: `${base}-last`,
      meta: `${base}-meta`,
      chips: `${base}-chips`,
      mark: `${base}-mark`,
    };
  })();
  protected readonly change = computed(() => {
    const change = this.card().lastChange;
    return (
      change && {
        ...change,
        who: actorName(change),
        words: lastChangeWords(change, this.card().assignee !== null),
      }
    );
  });
  /** The ids that describe the link: the key row, the last change, the chips and the mark, those the card shows. */
  protected readonly details = computed(() => {
    const card = this.card();
    return [
      this.ids.meta,
      card.lastChange ? this.ids.last : null,
      card.stuck ? this.ids.chips : null,
      card.changed ? this.ids.mark : null,
    ]
      .filter(Boolean)
      .join(' ');
  });
  /** 1 on each day of the window with a change, 0 otherwise. */
  protected readonly ticks = computed(() => {
    const ticks = new Set(this.card().ticks);
    return this.days().map((day) => (ticks.has(day) ? 1 : 0));
  });
  /** Today's slot: the last day of the window on or before today (a weekend points at the Friday). */
  protected readonly todayIndex = computed(() => {
    const today = this.today();
    return this.days().reduce((found, day, i) => (day <= today ? i : found), -1);
  });
}
