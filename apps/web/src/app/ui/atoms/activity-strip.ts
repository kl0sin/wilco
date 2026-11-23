import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { formatDay } from './sprint-meter';

export interface StripBar {
  /** In px: 2 for an empty day, 7 to 18 for an active one. */
  height: number;
  tone: 'person' | 'today' | 'track';
}

/** The bars of a strip, oldest first: an active day is `7 + round(11 × count / busiest)` px, so one busy day does not flatten the rest below the 7 px floor; an empty day is a 2 px track; an active today is drawn in the accent. `todayIndex` is today's slot (the last when null): the days after it are drawn as the track. `accent: false` draws today like the other days (the board's history strip, where orange belongs to the changed mark: plan P2B decision 21). */
export function stripBars(
  days: readonly number[],
  { todayIndex = null, accent = true }: { todayIndex?: number | null; accent?: boolean } = {},
): StripBar[] {
  const today = todayIndex ?? days.length - 1;
  const busiest = Math.max(0, ...days);
  return days.map((count, index) => {
    if (count <= 0 || index > today) return { height: 2, tone: 'track' };
    return {
      height: 7 + Math.round((11 * count) / busiest),
      tone: accent && index === today ? 'today' : 'person',
    };
  });
}

/** A history strip names at most this many dates; more are said as a share of the window. */
const NAMED_DATES = 5;

let strips = 0;

/** Fourteen days of activity as bars (projects mockup): bounded by 14, never a total of changes. One image named by how many days were active; the name is an ICU message in element text, because a computed label has no plural forms. The last bar is the UTC day the API counts as today. Given `dates` (the window's days, as long as `days`), it is the board's history strip (plan P2B decision 21, board-c frames 01 and 04): the counts are 1 for a day with a change, today's slot (`todayIndex`) is outlined and never orange, the days after it are the track, and the name lists the changed dates ("Changed on Mon 16 Nov, Wed 18 Nov"), or says how many days of the window had one when there are more than five. */
@Component({
  selector: 'app-activity-strip',
  host: { role: 'img', '[attr.aria-labelledby]': 'labelId' },
  template: `
    <span class="tw:sr-only" [id]="labelId">
      @if (dates() === null) {
        <ng-container i18n>{active(), plural,
          =0 {No activity in the last 14 days}
          =1 {Active on 1 of the last 14 days}
          other {Active on {{ active() }} of the last 14 days}
        }</ng-container>
      } @else if (active() === 0) {
        <ng-container i18n>No changes in these days</ng-container>
      } @else if (named(); as named) {
        <ng-container i18n>Changed on {{ named }}</ng-container>
      } @else {
        <ng-container i18n>{active(), plural,
          =1 {Changed on 1 of {{ days().length }} days}
          other {Changed on {{ active() }} of {{ days().length }} days}
        }</ng-container>
      }
    </span>
    @for (bar of bars(); track $index) {
      <span
        class="bar"
        [attr.data-tone]="bar.tone"
        [attr.data-today]="$index === outlined() ? '' : null"
        [style.--bar]="bar.height"
      ></span>
    }
  `,
  styles: `
    :host {
      --strip-gap: 3px;
      --bar-width: 3px;
      --strip-height: 20px;
      --strip-unit: 1px;
      --today-ring: 1px;
      display: inline-flex;
      align-items: flex-end;
      gap: var(--strip-gap);
      block-size: var(--strip-height);
    }
    .bar {
      inline-size: var(--bar-width);
      block-size: calc(var(--bar) * var(--strip-unit));
      border-radius: var(--radius-bar);
      background: var(--tick-person);
    }
    [data-tone='today'] {
      background: var(--accent);
    }
    [data-tone='track'] {
      background: var(--strip-track);
    }
    /* Today's slot in a history strip: outlined the strip's height, never orange (board-c frame 01). */
    [data-today] {
      block-size: var(--strip-height);
      background: linear-gradient(var(--tick-color), var(--tick-color)) bottom / 100%
        calc(var(--bar) * var(--strip-unit)) no-repeat;
      box-shadow: 0 0 0 var(--today-ring) var(--control-ring);
    }
    [data-today][data-tone='person'] {
      --tick-color: var(--tick-person);
    }
    [data-today][data-tone='track'] {
      --tick-color: var(--strip-track);
    }
  `,
})
export class ActivityStrip {
  /** Fourteen counts, oldest first; the last is today. */
  readonly days = input.required<readonly number[]>();
  /** The window's days (`YYYY-MM-DD`, as long as `days`): the history strip. */
  readonly dates = input<readonly string[] | null>(null);
  /** Today's slot (null: the last); the slots after it are the track. */
  readonly todayIndex = input<number | null>(null);
  /** Today is one of the window's days: false on a weekend in a sprint's working days, where `todayIndex` is the Friday before and no slot is outlined (the sprint meter says the same: no bar is today's). */
  readonly markToday = input(true);
  private readonly locale = inject(LOCALE_ID);
  protected readonly labelId = `wl-strip-${++strips}`;
  protected readonly bars = computed(() =>
    stripBars(this.days(), { todayIndex: this.todayIndex(), accent: this.dates() === null }),
  );
  protected readonly active = computed(
    () => this.bars().filter((bar) => bar.tone !== 'track').length,
  );
  /** The outlined slot: today's, in a history strip only. */
  protected readonly outlined = computed(() =>
    this.dates() === null || !this.markToday() ? -1 : (this.todayIndex() ?? this.days().length - 1),
  );
  /** The changed dates in words, when there are at most five; null otherwise. */
  protected readonly named = computed(() => {
    const dates = this.dates();
    if (dates === null) return null;
    const changed = this.bars().flatMap((bar, i) =>
      bar.tone === 'track' || dates[i] === undefined ? [] : [formatDay(dates[i], this.locale)],
    );
    return changed.length > 0 && changed.length <= NAMED_DATES
      ? new Intl.ListFormat(this.locale, { type: 'unit' }).format(changed)
      : null;
  });
}
