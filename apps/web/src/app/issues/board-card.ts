import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  LOCALE_ID,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BoardCard } from '@wilco/contracts';
import { FOOT_LINES } from '../session/for-you.client';
import { footsIt } from '../session/for-you-words';
import { ActivityStrip } from '../ui/atoms/activity-strip';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Chip } from '../ui/atoms/chip';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { Mark } from '../ui/atoms/mark';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { RequestMark } from '../ui/atoms/request-mark';
import { RequestTime } from '../ui/atoms/request-time';
import { SizeChip } from '../ui/atoms/size-chip';
import { TypeIcon } from '../ui/atoms/type-icon';
import { NOW } from '../ui/format/now';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { requestSentence, requestTime } from '../ui/format/request-time';
import { ListRow } from '../ui/molecules/list-row';
import type { CardMove } from './board';
import { BoardHandle, CARD_SHORTCUTS } from './board-handle';
import { BlockedChip, blockedSentence } from './blocked-chip';
import { actorName, lastChangeWords } from './board-words';
import { EpicShortcut } from './epic-filter';
import { FootLine } from './foot-line';
import { LabelChips, labelSentence } from './label-chips';

let cards = 0;

/** Whether the stuck chip's short form fits on the card's one chip line after the blocked chip (links design, "The one-line rule"), from widths alone: the line's `room`, the blocked chip's (0 without one) and the stuck chip's. The blocked chip never shortens; where the stuck chip does not fit, only its box goes (the link keeps its sentence). The labels take what is left. */
export function stuckFits(room: number, gap: number, blocked: number, stuck: number): boolean {
  return (blocked ? blocked + gap : 0) + stuck <= room + 0.5;
}

/** One card of the board, laid out as the d-beacon-signal card (plan decisions 8, 19 to 21): the first line (type, key, the epic's tag as a pointer shortcut that filters the board by it, then the priority glyph above Medium only, the size, the assignee's face and the changed mark), the title (two lines at most; the link to the issue, its name the whole title, stretched over the card and described by the rest), the chip row on one line (the blocked chip, then the stuck chip in its short form ("7 days here", hidden where even it passes the line), then the labels on the rest of the line as pointer shortcuts that filter the board, giving way where even "+N" has no room; the link describing every blocker, the stuck sentence and every label), and under a hairline the quiet last change (face 22, or the wilco mark for the system), or in its place, while something on the card needs the person, the foot line (`FOOT_LINES`, For you design), the history strip and, for a person who may move it, the Move to button (shown on hover and focus, always on a touch screen). The whole card is picked up by the board's drag; the button is Move to for the keyboard and touch. Presentational: it sends nothing and emits the move picked. */
import { LIVE_TAGS, clientOf } from '../live/live-tags';
import { WhoTag } from '../ui/atoms/who-tag';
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
    CustomerFace,
    RequestMark,
    RequestTime,
    SizeChip,
    TypeIcon,
    RelativeTimePipe,
    BoardHandle,
    LabelChips,
    EpicShortcut,
    BlockedChip,
    FootLine,
    WhoTag,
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
      request: `${base}-request`,
    };
  })();
  private readonly lines = inject(FOOT_LINES, { optional: true });
  private readonly tags = inject(LIVE_TAGS, { optional: true });
  /** Who changed this card just now, while their tag stands (live updates design, option B); a list of one, so a tag shown again is drawn anew. */
  protected readonly who = computed(() => {
    const who = this.tags?.().get(this.card().key);
    return who ? [who] : [];
  });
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
        // "Maja W. · Claude Code": the assistant it went through (live updates design, decision 10).
        who: [actorName(change), clientOf(change)].filter(Boolean).join(' · '),
        words: lastChangeWords(change, this.card().assignee !== null),
      }
    );
  });
  /** The ids that describe the link, those the card shows, in the order both designs give: the key row (it opens with "Epic: <name>.", epics design), the last change, the blockers, the stuck chip, the labels and the mark (links design). */
  protected readonly details = computed(() => {
    const card = this.card();
    return [
      this.ids.meta,
      card.customer ? this.ids.request : null,
      card.lastChange || this.line() ? this.ids.last : null,
      card.blockedBy.length ? this.ids.blocked : null,
      card.stuck ? this.ids.chips : null,
      card.labels.length ? this.ids.labels : null,
      card.changed ? this.ids.mark : null,
    ]
      .filter(Boolean)
      .join(' ');
  });
  /** The stuck chip's tip, its whole sentence: "7 days in Review. Usually under a day." */
  protected readonly stuckTip = computed(() => {
    const { stuck, status } = this.card();
    if (!stuck) return null;
    const name = status.name;
    const here =
      stuck.days === 1
        ? $localize`1 day in ${name}:status:.`
        : $localize`${stuck.days}:days: days in ${name}:status:.`;
    const usual =
      stuck.usualDays === 0
        ? $localize`Usually under a day.`
        : stuck.usualDays === 1
          ? $localize`Usually 1 day.`
          : $localize`Usually ${stuck.usualDays}:days: days.`;
    return `${here} ${usual}`;
  });
  /** "Request of Northwind. Reply due in 40 min.": the mark and the time, which the card draws hidden from screen readers. */
  protected readonly requestWords = computed(() => {
    const request = this.card().customer;
    return request ? requestSentence(request, this.now(), this.locale) : '';
  });
  protected readonly requestTime = computed(() => {
    const request = this.card().customer;
    return request ? requestTime(request, this.now(), this.locale) : null;
  });
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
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

  /** The stuck chip shows when it fits after the blocked chip and the request's time (`stuckFits`), its box hidden otherwise; then the time takes its short form when even it alone passes the line. Unmeasured (no layout yet) both show whole. */
  private fit(): void {
    const line = this.host.querySelector<HTMLElement>('.chips');
    const chip = line?.querySelector<HTMLElement>(':scope > app-chip[data-tone="warn"]');
    const time = line?.querySelector<HTMLElement>(':scope > app-request-time');
    if (!line || (!chip && !time)) return;
    if (chip) chip.style.display = '';
    time?.removeAttribute('data-short');
    const room = line.clientWidth;
    if (!room) return;
    const gap = parseFloat(getComputedStyle(line).columnGap) || 0;
    const width = (el: Element | null | undefined) => el?.getBoundingClientRect().width ?? 0;
    const blocked = width(line.querySelector(':scope > app-blocked-chip'));
    const taken = (blocked ? blocked + gap : 0) + (time ? width(time) : 0);
    if (chip && width(chip) && !stuckFits(room, gap, taken, width(chip)))
      chip.style.display = 'none';
    if (time && (blocked ? blocked + gap : 0) + width(time) > room + 0.5)
      time.setAttribute('data-short', '');
  }
}
