import { Component, computed, input, model } from '@angular/core';
import type { Pace, ServiceTargets } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { RadioDirective } from '../ui/atoms/radio';
import { paceWords } from '../ui/format/pace';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption } from '../ui/molecules/select';
import type { ZoneOption } from './time-zones';
import { ZoneSelect } from './zone-select';

export type TargetUnit = 'hours' | 'days';

/** The Response targets as the save bar's draft holds them: the numbers as typed (empty: no target), their units, and the clock; `zone` '' is the organisation's. */
export interface TargetsDraft {
  first: string;
  firstUnit: TargetUnit;
  solve: string;
  solveUnit: TargetUnit;
  count: 'work' | 'clock';
  days: readonly number[];
  from: string;
  to: string;
  zone: string;
}

const MONDAY_TO_FRIDAY = [1, 2, 3, 4, 5];

/** A day's minutes in the clock: the working day's length, or 1440 around the clock. */
export function draftDayMinutes(draft: Pick<TargetsDraft, 'count' | 'from' | 'to'>): number {
  if (draft.count === 'clock') return 1440;
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  return Math.max(1, minutes(draft.to) - minutes(draft.from));
}

/** A target in minutes as a number and a unit: whole days of the clock as days, else hours. */
function shown(minutes: number | null, dayMinutes: number): [string, TargetUnit] {
  if (minutes === null) return ['', 'hours'];
  if (minutes >= dayMinutes && minutes % dayMinutes === 0)
    return [String(minutes / dayMinutes), 'days'];
  return [String(Math.round((minutes / 60) * 100) / 100), 'hours'];
}

/** The draft of stored targets: to start, Monday to Friday 09:00 to 17:00 in the organisation's zone (design, "Targets, per project"). */
export function targetsDraft(targets: ServiceTargets, dayMinutes: number): TargetsDraft {
  const hours = targets.workingHours;
  const [first, firstUnit] = shown(targets.firstReplyMinutes, dayMinutes);
  const [solve, solveUnit] = shown(targets.solveMinutes, dayMinutes);
  const fresh = targets.firstReplyMinutes === null && targets.solveMinutes === null && !hours;
  return {
    first,
    firstUnit,
    solve,
    solveUnit,
    count: hours || fresh ? 'work' : 'clock',
    days: hours?.days ?? MONDAY_TO_FRIDAY,
    from: hours?.from ?? '09:00',
    to: hours?.to ?? '17:00',
    zone: targets.timeZone ?? '',
  };
}

/** The targets to send, or what is wrong with the draft by field (`first`, `solve`, `hours`). */
export function targetsBody(
  draft: TargetsDraft,
):
  | { ok: true; targets: ServiceTargets }
  | { ok: false; errors: Partial<Record<'first' | 'solve' | 'hours', string>> } {
  const errors: Partial<Record<'first' | 'solve' | 'hours', string>> = {};
  const day = draftDayMinutes(draft);
  const minutes = (typed: string, unit: TargetUnit, field: 'first' | 'solve') => {
    if (!typed.trim()) return null;
    const value = Number(typed.trim().replace(',', '.'));
    const total = Math.round(value * (unit === 'days' ? day : 60));
    if (!Number.isFinite(value) || value <= 0 || total < 1) {
      errors[field] = $localize`Type a number above 0, or leave it empty for no target.`;
      return null;
    }
    if (total > 366 * 1440) errors[field] = TOO_LONG;
    return total;
  };
  const firstReplyMinutes = minutes(draft.first, draft.firstUnit, 'first');
  const solveMinutes = minutes(draft.solve, draft.solveUnit, 'solve');
  if (draft.count === 'work') {
    if (!draft.days.length) errors.hours = $localize`Choose at least one day.`;
    else if (!(draft.from < draft.to)) errors.hours = $localize`The day ends after it starts.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    targets: {
      firstReplyMinutes,
      solveMinutes,
      workingHours:
        draft.count === 'work'
          ? { days: [...draft.days].sort((a, b) => a - b), from: draft.from, to: draft.to }
          : null,
      timeZone: draft.count === 'work' && draft.zone ? draft.zone : null,
    },
  };
}

/** The refusal of a target whose working time would run past about five years (the API's `too_long`). */
export const TOO_LONG = $localize`Too long: in these working hours it would run for years. Choose a shorter target.`;

/** Response targets (Customer Service prototype, screen 7, `scrollto=#h-tgt`): the pace line, "First reply within" and "Solved within" (a number and hours or days, both optional), "Count" in working hours (the days, from, to and the time zone) or around the clock, and the line that a change applies to requests that arrive after it. Presentational: it edits `draft`; the section's save bar sends it. */
@Component({
  selector: 'app-targets-part',
  imports: [FormField, Icon, InputDirective, RadioDirective, Select, ZoneSelect],
  template: `
    <p class="pace"><app-icon name="clock" [size]="14" />{{ paceLine() }}</p>
    <div class="two">
      @for (target of targets; track target.field) {
        <app-form-field
          [label]="target.label"
          optional
          [readonly]="readonly()"
          [error]="errors()[target.field] ?? null"
        >
          <span class="number">
            <input
              appInput
              [attr.inputmode]="'decimal'"
              autocomplete="off"
              placeholder="No target"
              i18n-placeholder
              [readOnly]="readonly()"
              [value]="draft()[target.field]"
              (input)="editField(target.field, $any($event.target).value)"
            />
            <app-select
              [options]="units"
              [label]="target.unitLabel"
              [disabled]="readonly()"
              [value]="draft()[target.unit]"
              (valueChange)="editUnit(target.unit, $event)"
            />
          </span>
        </app-form-field>
      }
    </div>
    <fieldset class="count" [disabled]="readonly()">
      <legend i18n>Count</legend>
      <label class="pick">
        <input
          type="radio"
          appRadio
          [name]="name + '-count'"
          value="work"
          [checked]="draft().count === 'work'"
          (change)="edit({ count: 'work' })"
        />
        <span
          ><b i18n>Working hours</b
          ><small i18n>Only the days and hours below. Holidays count as working days.</small></span
        >
      </label>
      <label class="pick">
        <input
          type="radio"
          appRadio
          [name]="name + '-count'"
          value="clock"
          [checked]="draft().count === 'clock'"
          (change)="edit({ count: 'clock' })"
        />
        <span
          ><b i18n>Around the clock</b
          ><small i18n>Every hour, nights and weekends too.</small></span
        >
      </label>
    </fieldset>
    @if (draft().count === 'work') {
      <div class="hours">
        <div class="days-field">
          <span class="field-label" [id]="name + '-days'" i18n>Days</span>
          <div class="days" role="group" [attr.aria-labelledby]="name + '-days'">
            @for (day of weekdays; track day.n) {
              <button
                type="button"
                class="day"
                [attr.aria-pressed]="draft().days.includes(day.n)"
                [attr.title]="day.long"
                [disabled]="readonly()"
                (click)="toggleDay(day.n)"
              >
                {{ day.short }}
              </button>
            }
          </div>
        </div>
        <div class="times">
          <app-form-field label="From" i18n-label [readonly]="readonly()">
            <input
              appInput
              type="time"
              [readOnly]="readonly()"
              [value]="draft().from"
              (input)="edit({ from: $any($event.target).value })"
            />
          </app-form-field>
          <app-form-field label="To" i18n-label [readonly]="readonly()">
            <input
              appInput
              type="time"
              [readOnly]="readonly()"
              [value]="draft().to"
              (input)="edit({ to: $any($event.target).value })"
            />
          </app-form-field>
          <app-form-field class="zone" label="Time zone" i18n-label>
            @if (readonly()) {
              <input appInput readOnly [value]="zoneName()" />
            } @else {
              <app-zone-select
                [zones]="zones()"
                [value]="draft().zone || orgZone()"
                (valueChange)="edit({ zone: $event === orgZone() ? '' : $event })"
              />
            }
          </app-form-field>
        </div>
        @if (errors()['hours']; as error) {
          <p class="wl-error"><app-icon name="warning" [size]="12" />{{ error }}</p>
        }
      </div>
    }
    <p class="hint" i18n>
      A change applies to requests that arrive after it. Earlier requests keep the due times they
      came with.
    </p>
  `,
  styles: `
    :host {
      --unit-width: 7.5rem;
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
    }
    p {
      margin: 0;
    }
    .pace {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-16);
    }
    .number {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--unit-width);
      gap: var(--space-8);
    }
    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
    legend,
    .field-label {
      display: block;
      margin-block-end: var(--space-8);
      font-weight: var(--fw-semibold);
    }
    .pick {
      display: flex;
      align-items: flex-start;
      gap: var(--space-10);
      cursor: pointer;
    }
    .pick span {
      display: flex;
      flex-direction: column;
    }
    .pick b {
      font-weight: var(--fw-semibold);
    }
    small,
    .hint {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .hours {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    .days {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-6);
    }
    .day {
      min-inline-size: var(--control-md);
      block-size: var(--control-md);
      padding: 0 var(--space-10);
      border: 0;
      border-radius: var(--radius-round);
      background: none;
      box-shadow: var(--ring-control);
      font: inherit;
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text);
      cursor: pointer;
    }
    .day[aria-pressed='true'] {
      background: var(--ink);
      box-shadow: none;
      color: var(--on-ink);
    }
    .day:disabled {
      cursor: default;
    }
    .times {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr);
      gap: var(--space-12);
    }
    @container sheet (width < 640px) {
      .two,
      .times {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class TargetsPart {
  readonly draft = model.required<TargetsDraft>();
  readonly pace = input<Pace>(null);
  readonly zones = input.required<readonly ZoneOption[]>();
  /** The organisation's zone: what an empty `zone` counts in. */
  readonly orgZone = input.required<string>();
  readonly readonly = input(false);
  readonly errors = input<Partial<Record<'first' | 'solve' | 'hours', string>>>({});

  private static count = 0;
  protected readonly name = `targets-${++TargetsPart.count}`;
  protected readonly paceLine = computed(() => paceWords(this.pace()));
  protected readonly zoneName = computed(() => {
    const zone = this.draft().zone || this.orgZone();
    return this.zones().find((each) => each.value === zone)?.city ?? zone;
  });
  protected readonly units: SelectOption<TargetUnit>[] = [
    { value: 'hours', label: $localize`hours` },
    { value: 'days', label: $localize`days` },
  ];
  protected readonly targets = [
    {
      field: 'first',
      unit: 'firstUnit',
      label: $localize`First reply within`,
      unitLabel: $localize`First reply within: hours or days`,
    },
    {
      field: 'solve',
      unit: 'solveUnit',
      label: $localize`Solved within`,
      unitLabel: $localize`Solved within: hours or days`,
    },
  ] as const;
  protected readonly weekdays = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    // 2024-01-01 is a Monday.
    const day = new Date(Date.UTC(2024, 0, n));
    const say = (weekday: 'short' | 'long') =>
      new Intl.DateTimeFormat('en-US', { weekday, timeZone: 'UTC' }).format(day);
    return { n, short: say('short'), long: say('long') };
  });

  protected edit(change: Partial<TargetsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected editField(field: 'first' | 'solve', value: string): void {
    this.edit(field === 'first' ? { first: value } : { solve: value });
  }

  protected editUnit(unit: 'firstUnit' | 'solveUnit', value: TargetUnit): void {
    this.edit(unit === 'firstUnit' ? { firstUnit: value } : { solveUnit: value });
  }

  protected toggleDay(n: number): void {
    const days = this.draft().days;
    this.edit({ days: days.includes(n) ? days.filter((day) => day !== n) : [...days, n] });
  }
}
