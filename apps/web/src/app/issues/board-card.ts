import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BoardCard } from '@wilco/contracts';
import { FOOT_LINES } from '../session/for-you.client';
import { footsIt } from '../session/for-you-words';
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
import { BlockedChip, blockedSentence } from './blocked-chip';
import { actorName, lastChangeWords } from './board-words';
import { EpicShortcut } from './epic-filter';
import { FootLine } from './foot-line';
import { LabelChips, labelSentence } from './label-chips';

let cards = 0;

/** The stuck chip's form on the card's one chip line (links design, "The one-line rule"), from widths alone (the line's `room`, the blocked chip's, the stuck chip's `whole` and `short` forms, and the labels' "+N", 0 without labels), never from the form shown, so a resize cannot flip it back and forth: whole when it fits after the blocked chip with "+N" after it, short when only that fits, hidden when even the short form passes the line (the blocked chip never shortens; the link keeps the whole sentence). */
export function stuckForm(
  room: number,
  gap: number,
  blocked: number,
  whole: number,
  short: number,
  more: number,
): 'whole' | 'short' | 'hidden' {
  const before = blocked ? blocked + gap : 0;
  if (before + whole + (more ? gap + more : 0) <= room + 0.5) return 'whole';
  return before + short <= room + 0.5 ? 'short' : 'hidden';
}

/** One card of the board, laid out as the d-beacon-signal card (plan decisions 8, 19 to 21): the first line (type, key, the epic's tag as a pointer shortcut that filters the board by it, then the priority glyph above Medium only, the size, the assignee's face and the changed mark), the title (two lines at most; the link to the issue, its name the whole title, stretched over the card and described by the rest), the chip row on one line (the blocked chip, then the stuck chip whole, short or hidden as the line has room, then the labels on the rest of the line as pointer shortcuts that filter the board, giving way where even "+N" has no room; the link describing every blocker, the stuck sentence and every label), and under a hairline the quiet last change (face 22, or the wilco mark for the system), or in its place, while something on the card needs the person, the foot line (`FOOT_LINES`, For you design), the history strip and, for a person who may move it, the Move to button (shown on hover and focus, always on a touch screen). The whole card is picked up by the board's drag; the button is Move to for the keyboard and touch. Presentational: it sends nothing and emits the move picked. */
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
    LabelChips,
    EpicShortcut,
    BlockedChip,
    FootLine,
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
      blocked: `${base}-blocked`,
      chips: `${base}-chips`,
      labels: `${base}-labels`,
      mark: `${base}-mark`,
    };
  })();
  private readonly lines = inject(FOOT_LINES, { optional: true });
  /** What needs the person on this card, said in place of its last change (For you design, "The foot line on the work"); null for what merely moved. */
  protected readonly line = computed(() => {
    const item = this.lines?.().get(this.card().key);
    return item && footsIt(item) ? item : null;
  });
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
  /** The ids that describe the link, those the card shows, in the order both designs give: the key row (it opens with "Epic: <name>.", epics design), the last change, the blockers, the stuck chip, the labels and the mark (links design). */
  protected readonly details = computed(() => {
    const card = this.card();
    return [
      this.ids.meta,
      card.lastChange || this.line() ? this.ids.last : null,
      card.blockedBy.length ? this.ids.blocked : null,
      card.stuck ? this.ids.chips : null,
      card.labels.length ? this.ids.labels : null,
      card.changed ? this.ids.mark : null,
    ]
      .filter(Boolean)
      .join(' ');
  });
  /** "Blocked by DSP-212, …, In progress.": every open blocker, which the chip (a pointer shortcut) does not say. */
  protected readonly blockedWords = computed(() => blockedSentence(this.card().blockedBy));
  /** "Labels: a, b, c.": every label, which the chips (pointer shortcuts) do not say. */
  protected readonly labelWords = computed(() => labelSentence(this.card().labels));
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // The chip line is measured as the label chips measure theirs: on every change of the card, on a resize and once the fonts are in.
    afterRenderEffect(() => {
      this.card();
      this.fit();
    });
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => this.fit());
      observer.observe(this.host);
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
    void document.fonts?.ready.then(() => {
      if (this.host.isConnected) this.fit();
    });
  }

  /** The stuck chip's form (`stuckForm`), set on its two aria-hidden sentences and its box; unmeasured (no layout yet) it stays whole. Short, its title is the whole sentence; hidden, only its box goes (the sr-only sentence beside it stays in the description). */
  private fit(): void {
    const line = this.host.querySelector<HTMLElement>('.chips');
    const chip = line?.querySelector<HTMLElement>(':scope > app-chip[data-tone="warn"]');
    const whole = chip?.querySelector<HTMLElement>('.whole');
    const short = chip?.querySelector<HTMLElement>('.short');
    if (!line || !chip || !whole || !short) return;
    const show = (form: 'whole' | 'short' | 'hidden') => {
      chip.style.display = form === 'hidden' ? 'none' : '';
      whole.hidden = form === 'short';
      short.hidden = form !== 'short';
    };
    show('whole');
    const room = line.clientWidth;
    const wide = chip.getBoundingClientRect().width;
    if (!room || !wide) {
      chip.removeAttribute('title');
      return;
    }
    show('short');
    const narrow = chip.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(line).columnGap) || 0;
    const blocked =
      line.querySelector(':scope > app-blocked-chip')?.getBoundingClientRect().width ?? 0;
    // "+N" as the label chips measure it (their probe): 0 without labels.
    const more = line.querySelector('app-label-chips .probe')?.getBoundingClientRect().width ?? 0;
    const form = stuckForm(room, gap, blocked, wide, narrow, more);
    show(form);
    const sentence = whole.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (form === 'short') chip.title = sentence;
    else chip.removeAttribute('title');
  }
}
