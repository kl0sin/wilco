import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** `iso` moved by `days` calendar days, counted in UTC (sprint days are calendar days, plan decision 12). */
export const addDays = (iso: string, days: number): string =>
  new Date(time(iso) + days * DAY).toISOString().slice(0, 10);

/** The calendar days from `from` to `to`, negative when `to` comes first. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((time(to) - time(from)) / DAY);

/** The working days (Monday to Friday, fixed: plan decision 12) from `start` to `end`, both included, as `YYYY-MM-DD`. Counted on UTC days, so no clock change makes a day of 23 or 25 hours. */
export function workingDays(start: string, end: string): string[] {
  const days: string[] = [];
  for (let t = time(start); t <= time(end); t += DAY) {
    const weekday = new Date(t).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Working days from `today` to `end`, both included (today counts only on a working day): "4 working days left", and 1 on the last day, which the sprint card says as "Last day". One unit with the meter's name (plan decision 34). */
export const daysLeft = (today: string, end: string): number => workingDays(today, end).length;

/** A day as the app writes one ("Mon 30 Nov", as `lastChange` writes a day of this week), never the raw ISO day. Sprint days are calendar days, so they are read in UTC, whatever the viewer's zone. */
export function formatDay(iso: string, locale = 'en-US'): string {
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatToParts(new Date(time(iso)));
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

type Kind = 'past' | 'today' | 'future';

/** A sprint's working days as bars (sprint frame 01, backlog-c frame 01): past bars in `--meter-past`, today taller in `--accent` (the screen's one orange besides the insertion line), future bars outlined in `--meter-future` (an outline passes 3:1 on the card where a `--strip-track` fill would not: mockups report C1-I2). One image, named by the working day ("Working day 6 of 9"), by the weekend ("Weekend, 4 of 9 working days left": no bar is today's), before the first day ("Begins on Mon 30 Nov") or after the last ("Ended on Thu 26 Nov"). The bars shrink to fit a narrow card (2 px at least, the gap kept). No motion. */
@Component({
  selector: 'app-sprint-meter',
  host: { role: 'img', '[attr.aria-label]': 'name()' },
  template: `
    <span class="bars" aria-hidden="true">
      @for (bar of bars(); track bar.day) {
        <span class="bar" [attr.data-day]="bar.kind"></span>
      }
    </span>
  `,
  styles: `
    :host {
      --meter-bar-width: 4px;
      --meter-bar-height: 14px;
      --meter-today-height: 18px;
      --meter-gap: 3px;
      --meter-future-ring: 1.5px;
      --meter-bar-min: 2px;
      /* Public: 1 shares the host's width out to the bars (a sprint card's meter across the card); 0 keeps them at their width. */
      --meter-bar-grow: 0;
      display: inline-flex;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      gap: var(--meter-gap);
      flex-grow: var(--meter-bar-grow);
      block-size: var(--meter-today-height);
      min-inline-size: 0;
    }
    .bar {
      flex: var(--meter-bar-grow) 1 var(--meter-bar-width);
      inline-size: var(--meter-bar-width);
      min-inline-size: var(--meter-bar-min);
      block-size: var(--meter-bar-height);
      border-radius: var(--radius-bar);
    }
    [data-day='past'] {
      background: var(--meter-past);
    }
    [data-day='today'] {
      block-size: var(--meter-today-height);
      background: var(--accent);
    }
    [data-day='future'] {
      box-shadow: inset 0 0 0 var(--meter-future-ring) var(--meter-future);
    }
    /* Forced colours drop backgrounds and shadows: the past and today filled, the future outlined. */
    @media (forced-colors: active) {
      [data-day='past'],
      [data-day='today'] {
        background: CanvasText;
      }
      [data-day='future'] {
        outline: var(--meter-future-ring) solid CanvasText;
        outline-offset: calc(-1 * var(--meter-future-ring));
      }
    }
  `,
})
export class SprintMeter {
  /** The first and the last day (inclusive) and the organisation's today, as `YYYY-MM-DD` (the sprint list's `today`, so the meter draws the server's date). */
  readonly start = input.required<string>();
  readonly end = input.required<string>();
  readonly today = input.required<string>();
  private readonly locale = inject(LOCALE_ID);
  private readonly days = computed(() => workingDays(this.start(), this.end()));
  protected readonly bars = computed(() => {
    const today = this.today();
    return this.days().map((day) => ({
      day,
      kind: (day < today ? 'past' : day === today ? 'today' : 'future') as Kind,
    }));
  });
  protected readonly name = computed(() => {
    const today = this.today();
    const days = this.days();
    const total = days.length;
    if (today < this.start())
      return $localize`Begins on ${formatDay(this.start(), this.locale)}:day:`;
    if (today > this.end()) return $localize`Ended on ${formatDay(this.end(), this.locale)}:day:`;
    // A sprint of a Saturday and a Sunday only (the API allows 1 to 28 days): no bar to draw, no day to count.
    if (total === 0) return $localize`No working days`;
    const index = days.indexOf(today);
    if (index >= 0) return $localize`Working day ${index + 1}:day: of ${total}:total:`;
    return $localize`Weekend, ${daysLeft(today, this.end())}:left: of ${total}:total: working days left`;
  });
}
