import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { ChangeSprint, CreateSprint, Sprint } from '@wilco/contracts';
import { firstValueFrom } from 'rxjs';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { addDays, daysBetween, formatDay } from '../ui/atoms/sprint-meter';
import { DialogCard, openDialogCard, type DialogIds } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption } from '../ui/molecules/select';
import { PLAN_MESSAGES, SPRINT_FIELD_MESSAGES } from './backlog-messages';
import { holdMenuEnter } from './menu-enter';
import { shortcutAria } from '../ui/atoms/shortcut';

/** The first day proposed for a first sprint (plan decision 13): the next Monday, or today on a Monday. */
export function nextMonday(today: string): string {
  const weekday = new Date(Date.parse(`${today}T00:00:00Z`)).getUTCDay();
  return addDays(today, (8 - weekday) % 7);
}

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** What the page answers to a sent body: null when it is done, or when the page has said why not (the dialog closes); the refused fields, under each of which the dialog says what to do; or a sentence for the dialog's top (a newer version, a request that did not get through), with what was typed kept. */
export type SprintAnswer =
  null | { fields: Readonly<Record<string, string>> } | { message: string };

interface Sends {
  submit: (body: CreateSprint | Omit<ChangeSprint, 'version'>) => Promise<SprintAnswer>;
  /** Opened from the command menu: the dialog ignores a plain Enter until it has seen another key or a pointer press (`holdMenuEnter`). */
  fromMenu?: true;
}

/** Plan a sprint (the first, which names its first day, or one chained after the last open sprint), or edit one (the first day only for the first planned sprint, `first`; `later` when later sprints move with its end). `today` is the organisation's day. */
export type SprintDialogMode =
  | { mode: 'plan'; chainedAfter: Sprint | null; weeks: number; nextNumber: number; today: string }
  | { mode: 'edit'; sprint: Sprint; first: boolean; later: boolean; today: string };
export type SprintDialogData = Sends & SprintDialogMode;

type Field = 'name' | 'startDate' | 'weeks' | 'goal' | 'endDate';

/** The dialog that plans or edits a sprint (sprint frames 03 to 11, 21, 22; plan Task 14), in the dialog card: Name, First day (a native date field, the next Monday proposed) or the chained sentence, Length (1 to 4 weeks, with the last day said under it), Goal; or Name, Goal, Last day (First day only for the first planned sprint) with the note that later sprints move with it. Never the word "Start" (decision 34). Focus starts in Name; the action is busy while the page sends (one sprint per double click), with Escape and the backdrop held meanwhile; a refused field says what to do under itself and takes focus, a conflict says so at the top, and what was typed stays. Cancel and Escape close with nothing sent; focus returns to the button that opened it. */
@Component({
  selector: 'app-sprint-dialog',
  host: { '(keydown)': 'modEnter($event)' },
  imports: [NgTemplateOutlet, ButtonDirective, DialogCard, FormField, Icon, InputDirective, Select],
  template: `
    <app-dialog-card [heading]="heading">
      <form cardExtra class="fields" novalidate [id]="formId" (submit)="send($event)">
        @for (problem of problems(); track problem) {
          <p class="wl-error problem" role="alert">
            <app-icon name="warning" [size]="12" />{{ problem.text }}
          </p>
        }
        <app-form-field
          #nameRef
          label="Name"
          i18n-label
          [optional]="plan !== null"
          [hint]="nameHint"
          [error]="errors()['name'] ?? null"
        >
          <input
            appInput
            name="name"
            autocomplete="off"
            maxlength="60"
            data-autofocus
            [placeholder]="defaultName"
            [value]="name()"
            (input)="name.set($any($event.target).value)"
          />
        </app-form-field>
        @if (chainedText; as chained) {
          <p class="chained">{{ chained }}</p>
        }
        @if (plan) {
          @if (!plan.chainedAfter) {
            <ng-container *ngTemplateOutlet="firstDay" />
          }
          <app-form-field
            label="Length"
            i18n-label
            [hint]="lastDayHint()"
            [error]="errors()['weeks'] ?? null"
          >
            <app-select [options]="lengths" [(value)]="weeks" />
          </app-form-field>
          <ng-container *ngTemplateOutlet="goalField" />
        } @else {
          @if (edit?.first) {
            <ng-container *ngTemplateOutlet="firstDay" />
          }
          <ng-container *ngTemplateOutlet="goalField" />
          <app-form-field
            #endDateRef
            label="Last day"
            i18n-label
            [error]="errors()['endDate'] ?? null"
          >
            <input
              appInput
              type="date"
              name="endDate"
              [min]="endMin()"
              [max]="endMax()"
              [value]="end()"
              (input)="end.set($any($event.target).value)"
            />
          </app-form-field>
          @if (edit?.later) {
            <p class="note">
              <app-icon name="clock" [size]="12" /><span i18n
                >Later sprints move by the same number of days.</span
              >
            </p>
          }
        }
        <ng-template #firstDay>
          <app-form-field
            #startDateRef
            label="First day"
            i18n-label
            [hint]="plan ? mondayHint : undefined"
            [error]="errors()['startDate'] ?? null"
          >
            <input
              appInput
              type="date"
              name="startDate"
              [min]="data.today"
              [max]="startMax"
              [value]="start()"
              (input)="moveStart($any($event.target).value)"
            />
          </app-form-field>
        </ng-template>
        <ng-template #goalField>
          <app-form-field
            #goalRef
            label="Goal"
            i18n-label
            optional
            hint="Up to 200 characters."
            i18n-hint
            [error]="errors()['goal'] ?? null"
          >
            <textarea
              appInput
              name="goal"
              rows="3"
              maxlength="200"
              placeholder="What this sprint is for"
              i18n-placeholder
              [value]="goal()"
              (input)="goal.set($any($event.target).value)"
            ></textarea>
          </app-form-field>
        </ng-template>
      </form>
      <button type="button" cardAction appButton [unavailable]="busy()" (click)="ref.close()" i18n>
        Cancel
      </button>
      <button
        type="submit"
        cardAction
        appButton="ink"
        [attr.form]="formId"
        [attr.aria-keyshortcuts]="sendKeys"
        [busy]="busy()"
        [busyLabel]="busyLabel"
      >
        {{ action }}
      </button>
    </app-dialog-card>
  `,
  styles: `
    :host {
      display: block;
    }
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
      margin-block-start: var(--space-20);
    }
    .problem {
      margin: 0;
    }
    app-select {
      --select-width: 100%;
    }
    textarea {
      --input-height: auto;
      --input-resize: none;
    }
    /* The chained sprint's first day, said instead of asked (sprint frame 06). */
    .chained {
      margin: 0;
      padding: var(--space-10) var(--space-14);
      border-radius: var(--radius-field);
      background: var(--canvas);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text);
    }
    .note {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
  `,
})
class SprintDialogCard {
  protected readonly data = inject<SprintDialogData & DialogIds>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  /** The fields a refusal can name, so the first refused one takes focus. */
  private readonly nameField = viewChild('nameRef', { read: FormField });
  private readonly startDateField = viewChild('startDateRef', { read: FormField });
  private readonly goalField = viewChild('goalRef', { read: FormField });
  private readonly endDateField = viewChild('endDateRef', { read: FormField });
  protected readonly formId = `${this.data.headingId}-form`;
  protected readonly plan = this.data.mode === 'plan' ? this.data : null;
  protected readonly edit = this.data.mode === 'edit' ? this.data : null;
  protected readonly name = signal(this.edit?.sprint.name ?? '');
  protected readonly goal = signal(this.edit?.sprint.goal ?? '');
  protected readonly start = signal(
    this.edit
      ? this.edit.sprint.startDate
      : this.plan?.chainedAfter
        ? ''
        : nextMonday(this.data.today),
  );
  protected readonly end = signal(this.edit?.sprint.endDate ?? '');
  protected readonly weeks = signal(this.plan?.weeks ?? 2);
  protected readonly busy = signal(false);
  protected readonly errors = signal<Partial<Record<Field, string>>>({});
  /** The sentence at the top, a new object each time so the same sentence is said again. */
  protected readonly problems = signal<{ text: string }[]>([]);
  protected readonly lengths: SelectOption<number>[] = [
    { value: 1, label: $localize`1 week` },
    { value: 2, label: $localize`2 weeks` },
    { value: 3, label: $localize`3 weeks` },
    { value: 4, label: $localize`4 weeks` },
  ];
  protected readonly startMax = addDays(this.data.today, 365);
  protected readonly mondayHint =
    nextMonday(this.data.today) === this.data.today
      ? $localize`Today, a Monday, is proposed.`
      : $localize`The next Monday is proposed.`;
  protected readonly heading = this.edit
    ? $localize`Edit ${this.edit.sprint.name}:name:`
    : this.plan?.chainedAfter
      ? $localize`Plan next sprint`
      : $localize`Plan a sprint`;
  protected readonly action = this.edit ? $localize`Save` : $localize`Plan sprint`;
  /** Ctrl/⌘+Enter sends from any field, the Goal included, as in the New issue dialog; no key cap is drawn on the button. */
  protected readonly sendKeys = shortcutAria('Mod Enter');
  protected readonly busyLabel = this.edit ? $localize`Saving…` : $localize`Planning the sprint…`;
  protected readonly defaultName = this.plan
    ? $localize`Sprint ${this.plan.nextNumber}:number:`
    : '';
  protected readonly nameHint = this.plan
    ? $localize`Left empty, it is called ${this.defaultName}:name:.`
    : undefined;
  protected readonly chainedText = this.plan?.chainedAfter
    ? $localize`Begins on ${formatDay(addDays(this.plan.chainedAfter.endDate, 1))}:day:, the day after ${this.plan.chainedAfter.name}:name: ends.`
    : null;
  /** "Last day: Sun 6 Dec." under the length: a sprint of n weeks ends on its first day plus 7n − 1. */
  protected readonly lastDayHint = computed(() => {
    const first = this.plan?.chainedAfter
      ? addDays(this.plan.chainedAfter.endDate, 1)
      : this.start();
    if (!isDay(first)) return undefined;
    return $localize`Last day: ${formatDay(addDays(first, this.weeks() * 7 - 1))}:day:.`;
  });
  /** The last day may not be before the first day or today, and a sprint lasts at most four weeks (the server's rule; the field's bounds are a convenience). */
  protected readonly endMin = computed(() => {
    const first = isDay(this.start())
      ? this.start()
      : (this.edit?.sprint.startDate ?? this.data.today);
    return first > this.data.today ? first : this.data.today;
  });
  protected readonly endMax = computed(() =>
    addDays(
      isDay(this.start()) ? this.start() : (this.edit?.sprint.startDate ?? this.data.today),
      27,
    ),
  );

  constructor() {
    if (this.data.fromMenu)
      holdMenuEnter(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, inject(DestroyRef));
  }

  protected modEnter(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.repeat) return;
    void this.send(event);
  }

  /** A new first day. Editing, it moves the whole sprint as the server will (decision 14), so the last day shown moves by the same days. */
  protected moveStart(value: string): void {
    const before = this.start();
    this.start.set(value);
    if (this.edit && isDay(before) && isDay(value) && isDay(this.end()))
      this.end.set(addDays(this.end(), daysBetween(before, value)));
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    // A day field the form asks for and the person cleared: said under it, nothing sent.
    const missing = this.missingDay();
    if (missing) {
      this.problems.set([]);
      this.errors.set({ [missing]: SPRINT_FIELD_MESSAGES[`${missing}.required`] });
      this.fieldFor(missing)?.focus();
      return;
    }
    const body = this.body();
    if (body === null) {
      this.ref.close();
      return;
    }
    // The sentence at the top was about the last try.
    this.problems.set([]);
    this.busy.set(true);
    this.ref.disableClose = true;
    const answer = await this.data.submit(body);
    this.busy.set(false);
    this.ref.disableClose = false;
    if (answer === null) {
      this.ref.close();
      return;
    }
    if ('message' in answer) {
      this.errors.set({});
      this.problems.set([{ text: answer.message }]);
      return;
    }
    const errors: Partial<Record<Field, string>> = {};
    let unknown = false;
    for (const [field, code] of Object.entries(answer.fields)) {
      const sentence = SPRINT_FIELD_MESSAGES[`${field}.${code}`];
      if (sentence) errors[field as Field] = sentence;
      else unknown = true;
    }
    this.errors.set(errors);
    this.problems.set(unknown ? [{ text: PLAN_MESSAGES.not_saved }] : []);
    // The first field the server refused, in the order of the form, takes focus and says why.
    const order: Field[] = this.plan
      ? ['name', 'startDate', 'weeks', 'goal']
      : ['name', 'startDate', 'goal', 'endDate'];
    const first = order.find((field) => errors[field] !== undefined);
    if (first !== undefined) this.fieldFor(first)?.focus();
  }

  /** The day field shown and left empty: the first day where the form asks for it, the last day of an edit. */
  private missingDay(): 'startDate' | 'endDate' | null {
    const asksFirst = this.plan ? !this.plan.chainedAfter : !!this.edit?.first;
    if (asksFirst && !isDay(this.start())) return 'startDate';
    if (this.edit && !isDay(this.end())) return 'endDate';
    return null;
  }

  /** What the person changed, as the server takes it; null for an edit that changes nothing. */
  private body(): CreateSprint | Omit<ChangeSprint, 'version'> | null {
    const name = this.name().trim();
    const goal = this.goal().trim();
    if (this.plan) {
      const body: CreateSprint = { weeks: this.weeks() };
      if (name) body.name = name;
      if (goal) body.goal = goal;
      if (!this.plan.chainedAfter && this.start()) body.startDate = this.start();
      return body;
    }
    const sprint = this.edit?.sprint as Sprint;
    const body: Omit<ChangeSprint, 'version'> = {};
    if (name !== sprint.name) body.name = name;
    if (goal !== sprint.goal) body.goal = goal;
    const moved = this.edit?.first && this.start() && this.start() !== sprint.startDate;
    if (moved) body.startDate = this.start();
    // With a moved first day the last day goes too, so the server stores the one the dialog shows.
    if (this.end() && (moved || this.end() !== sprint.endDate)) body.endDate = this.end();
    return Object.keys(body).length ? body : null;
  }

  private fieldFor(field: Field): FormField | undefined {
    switch (field) {
      case 'name':
        return this.nameField();
      case 'startDate':
        return this.startDateField();
      case 'goal':
        return this.goalField();
      case 'endDate':
        return this.endDateField();
      case 'weeks':
        return undefined;
    }
  }
}

/** Opens the sprint dialog and resolves when it has closed, sent or not. */
export async function openSprintDialog(dialog: Dialog, data: SprintDialogData): Promise<void> {
  await firstValueFrom(
    openDialogCard<void, SprintDialogData, SprintDialogCard>(dialog, SprintDialogCard, data).closed,
  );
}
