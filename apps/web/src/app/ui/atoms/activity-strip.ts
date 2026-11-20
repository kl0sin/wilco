import { Component, computed, input } from '@angular/core';

export interface StripBar {
  /** In px: 2 for an empty day, 7 to 18 for an active one. */
  height: number;
  tone: 'person' | 'today' | 'track';
}

/** The bars of a strip, oldest first: an active day is `7 + round(11 × count / busiest)` px, so one busy day does not flatten the rest below the 7 px floor; an empty day is a 2 px track; an active today is drawn in the accent. */
export function stripBars(days: readonly number[]): StripBar[] {
  const busiest = Math.max(0, ...days);
  return days.map((count, index) => {
    if (count <= 0) return { height: 2, tone: 'track' };
    return {
      height: 7 + Math.round((11 * count) / busiest),
      tone: index === days.length - 1 ? 'today' : 'person',
    };
  });
}

let strips = 0;

/** Fourteen days of activity as bars (projects mockup): bounded by 14, never a total of changes. One image named by how many days were active; the name is an ICU message in element text, because a computed label has no plural forms. The last bar is the UTC day the API counts as today. */
@Component({
  selector: 'app-activity-strip',
  host: { role: 'img', '[attr.aria-labelledby]': 'labelId' },
  template: `
    <span class="tw:sr-only" [id]="labelId" i18n>{active(), plural,
      =0 {No activity in the last 14 days}
      =1 {Active on 1 of the last 14 days}
      other {Active on {{ active() }} of the last 14 days}
    }</span>
    @for (bar of bars(); track $index) {
      <span class="bar" [attr.data-tone]="bar.tone" [style.--bar]="bar.height"></span>
    }
  `,
  styles: `
    :host {
      --strip-gap: 3px;
      --bar-width: 3px;
      --strip-height: 20px;
      --strip-unit: 1px;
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
  `,
})
export class ActivityStrip {
  /** Fourteen counts, oldest first; the last is today. */
  readonly days = input.required<readonly number[]>();
  protected readonly labelId = `wl-strip-${++strips}`;
  protected readonly bars = computed(() => stripBars(this.days()));
  protected readonly active = computed(() => this.days().filter((count) => count > 0).length);
}
