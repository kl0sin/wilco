import { CdkListbox, CdkOption } from '@angular/cdk/listbox';
import { NgTemplateOutlet } from '@angular/common';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  Component,
  Directive,
  ElementRef,
  TemplateRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  contentChild,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../atoms/face';
import { FIELD_CONTEXT } from '../atoms/field-context';
import { Icon } from '../atoms/icon';
import { SearchField } from '../atoms/search-field';

export interface SelectOption<T> {
  value: T;
  label: string;
  /** A person to choose: their face goes before the label. */
  person?: PersonRef;
  /** Drawn after a hairline: an action after the choices ("Clear", settings-issue-fields frame 03). */
  divided?: boolean;
  /** The pill look draws the trigger as an outline, without its fill, while this option is chosen: the property has no value (Unassigned, no size). */
  unset?: boolean;
  /** Shown, never chosen: a role the person cannot take, with `note` saying why (People's role menu). */
  disabled?: boolean;
  /** What the trigger says for this option when its template draws other words than the label ("None" in the Parent row for the list's "No epic"), so the name holds what is seen. */
  shownAs?: string;
}

/** What an option template receives: the option, whether it is the chosen one, and whether it is drawn in the trigger rather than in the list. */
export interface SelectOptionContext<O> {
  $implicit: O;
  chosen: boolean;
  inTrigger: boolean;
}

/** Draws each option and the trigger's value of an `app-select` (a face, a glyph, a chip before the label): `<ng-template appSelectOption [appSelectOptionOf]="options" let-option let-chosen="chosen">`. What it draws is hidden from assistive technology: the select names every option and its trigger by the option's `label`. */
@Directive({ selector: 'ng-template[appSelectOption]' })
export class SelectOptionTemplate<O> {
  readonly template = inject<TemplateRef<SelectOptionContext<O>>>(TemplateRef);
  /** Types the template's context by the options passed to the select. */
  readonly appSelectOptionOf = input<readonly O[]>([]);

  /** Never called at run time: it tells the template type checker what `let-option` holds. */
  static ngTemplateContextGuard<O>(
    directive: SelectOptionTemplate<O>,
    context: unknown,
  ): context is SelectOptionContext<O> {
    return directive !== null && context !== null;
  }
}

let selects = 0;

/** Under the trigger, its width; above it when there is no room below. */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
];
/** The property look: aligned to the trigger's end, so a panel wider than a rail value opens inside the rail instead of past its edge. */
const PROPERTY_POSITIONS: ConnectedPosition[] = POSITIONS.map((position) => ({
  ...position,
  originX: 'end',
  overlayX: 'end',
}));
/** The pill look: under the pill from its start, or from its end when a pill near the right edge has no room for the panel. */
const PILL_POSITIONS: ConnectedPosition[] = [...POSITIONS, ...PROPERTY_POSITIONS];
/** The property and pill panels, pushed inside the viewport 16 px from its edges. CDK measures a push past the end and the bottom against the margins' sum, so naming the start and top margins alone keeps 16 px on all four sides. */
const PUSH_MARGIN = { top: 16, start: 16 };

/** `field`: the 40 px form control. `property`: the Details rail's value (issue-c-rail frames 01 to 06), the shared `.wl-prop` look: as tall as a rail row (`--prop-row`), transparent until hovered, its chevron always there in `--text3`. `pill`: a property in a row of pills (the New issue dialog, variant B), `property-pill.css`: as wide as its value, no chevron, filled while set and an outline while the chosen option is `unset`; the property look's panel. */
export type SelectLook = 'field' | 'property' | 'pill';

/** One choice from a list (controls and controls-m6 mockups; docs/design/design-system.md 5.5 Select menu): a 40 px trigger that shows the chosen label (or `placeholder` while no option has the value) and opens a listbox under it. Inside a field (FIELD_CONTEXT) the trigger takes the field's id and description and is named by the field's label and the value it shows ("Expires In 90 days"); outside one, `label` names it the same way ("Role of Piotr Member"), so the visible text is in the name. Enter, Space and the arrows open it on the chosen option; CDK's listbox gives arrows, Home, End and type-ahead; Enter or a click chooses, and Escape or a click outside closes without a change; focus goes back to the trigger. Tab and Shift+Tab close it too, with focus put back on the trigger before the browser moves it, so focus goes on to the next or previous stop of the form instead of the end of the page, where CDK's overlay keeps the list. `searchable` puts a search field before the listbox (a sibling, never inside it), focused on open: typing removes the options whose label does not match, Arrow Down moves into the list (on the first option shown, the one Enter there chooses, once something is typed), the first Escape clears the field and the second closes. Disabled, it stays in the tab order, does not open and explains why through `aria-describedby`; busy, it keeps the old value, says so with `aria-busy` and does not open. */
@Component({
  selector: 'app-select',
  imports: [
    CdkOverlayOrigin,
    CdkConnectedOverlay,
    CdkListbox,
    CdkOption,
    Face,
    Icon,
    NgTemplateOutlet,
    SearchField,
  ],
  host: { '[attr.data-look]': 'look()', '[attr.data-snug]': "snug() ? '' : null" },
  template: `
    @if (label() && !field) {
      <!-- Names the trigger through aria-labelledby only: hidden itself, so a reader does not say the field once more before the button. -->
      <span class="tw:sr-only" [id]="labelId" aria-hidden="true">{{ label() }}</span>
    }
    @if (about()) {
      <span class="tw:sr-only" [id]="aboutId" aria-hidden="true">{{ about() }}</span>
    }
    <button
      #trigger
      type="button"
      [class.trigger]="look() === 'field'"
      [class.wl-prop]="look() === 'property'"
      [class.pill]="look() === 'pill'"
      [class.unset]="look() === 'pill' && !!chosen()?.unset"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [id]="triggerId"
      [attr.aria-haspopup]="'listbox'"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? listboxId : null"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-disabled]="disabled() ? 'true' : null"
      [attr.aria-busy]="busy() ? 'true' : null"
      [attr.tabindex]="roving() ? -1 : null"
      (click)="toggle()"
      (keydown)="key($event)"
    >
      <span class="value" [id]="valueId">
        @if (chosen(); as option) {
          @if (optionTemplate(); as drawing) {
            <span class="drawn" aria-hidden="true">
              <ng-container
                [ngTemplateOutlet]="drawing.template"
                [ngTemplateOutletContext]="{ $implicit: option, chosen: true, inTrigger: true }"
              />
            </span>
            <span class="tw:sr-only">{{ option.shownAs ?? option.label }}</span>
          } @else {
            @if (option.person; as person) {
              <app-face [person]="person" [size]="20" decorative />
            }
            <span class="text">{{ option.label }}</span>
          }
        } @else {
          <span class="placeholder">{{ placeholder() }}</span>
        }
      </span>
      @if (busy()) {
        <span class="wl-spinner" aria-hidden="true"></span>
      } @else if (look() === 'field' || (look() === 'property' && !disabled() && !quiet())) {
        <app-icon name="chevron-down" [size]="10" />
      }
    </button>
    @if (disabled() && disabledReason(); as reason) {
      <p class="wl-hint reason" [id]="reasonId">{{ reason }}</p>
    }
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="placed()"
      [cdkConnectedOverlayWidth]="(look() === 'field' && width()) || 'auto'"
      [cdkConnectedOverlayPush]="look() !== 'field'"
      [cdkConnectedOverlayViewportMargin]="look() === 'field' ? 0 : pushMargin"
      (overlayOutsideClick)="close(false)"
      (detach)="close(true)"
      (attach)="focusList()"
      (overlayKeydown)="leave($event)"
    >
      <div
        class="panel wl-menu-panel"
        [class.panel--property]="look() !== 'field'"
        [style.--select-trigger-width.px]="width()"
        [style.--select-menu-min.px]="menuMin()"
      >
        @if (searchable()) {
          <app-search-field
            size="md"
            [label]="searchLabel() ?? label() ?? find"
            [(value)]="query"
            (valueChange)="searched.emit($event.trim())"
            (keydown)="searchKey($event)"
            (focusin)="searching.set(true)"
            (focusout)="searching.set(false)"
          />
        }
        @if (hint(); as hint) {
          <p class="wl-hint hint">{{ hint }}</p>
        }
        @if (shown().length) {
          <div
            class="list"
            cdkListbox
            [id]="listboxId"
            [attr.aria-labelledby]="labelledBy()"
            [cdkListboxValue]="selected()"
            [attr.aria-describedby]="note() ? noteId : null"
            (cdkListboxValueChange)="choose($event.value)"
          >
            @for (option of shown(); track option.value) {
              <div
                class="option wl-option"
                [class.divided]="option.divided"
                [class.next]="option === next()"
                [cdkOption]="option.value"
                [cdkOptionTypeaheadLabel]="option.label"
                [cdkOptionDisabled]="!!option.disabled"
                tabindex="-1"
                (click)="again(option.value)"
                (keydown.enter)="again(option.value)"
                (keydown.space)="again(option.value)"
              >
                <span class="label">
                  @if (optionTemplate(); as drawing) {
                    <span class="drawn" aria-hidden="true">
                      <ng-container
                        [ngTemplateOutlet]="drawing.template"
                        [ngTemplateOutletContext]="{
                          $implicit: option,
                          chosen: option.value === value(),
                          inTrigger: false,
                        }"
                      />
                    </span>
                    <span class="tw:sr-only">{{ option.label }}</span>
                  } @else {
                    @if (option.person; as person) {
                      <app-face [person]="person" [size]="20" decorative />
                    }
                    {{ option.label }}
                  }
                </span>
                @if (option.value === value()) {
                  <app-icon name="check" [size]="12" />
                }
              </div>
            }
          </div>
          @if (note(); as note) {
            <p class="wl-hint note" [id]="noteId">{{ note }}</p>
          }
        } @else if (options().length && query().trim()) {
          <p class="none" role="status">{{ noMatchSentence() }}</p>
        } @else {
          <p class="none" role="status">{{ emptyLabel() ?? nothing }}</p>
        }
      </div>
    </ng-template>
  `,
  styleUrl: '../atoms/property-pill.css',
  styles: `
    :host {
      --select-width: 240px;
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      inline-size: var(--select-width);
      max-inline-size: 100%;
    }
    .trigger {
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-10);
      inline-size: 100%;
      min-block-size: var(--control-xl);
      padding: 0 var(--space-12) 0 var(--space-14);
      border: 0;
      border-radius: var(--radius-control);
      background: var(--field);
      box-shadow: var(--ring-control);
      font: inherit;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text);
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .value,
    .label {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    /* A drawn value or option takes its row, so a template can set words at its end (the time zone's offset and time). */
    .trigger .value,
    .option .label,
    .value > .drawn,
    .label > .drawn {
      flex: 1;
    }
    .placeholder,
    .trigger app-icon,
    .wl-spinner {
      color: var(--text3);
    }
    .trigger app-icon {
      color: var(--text2);
    }
    /* Quiet, not faded (controls-m6 frame 02): it still reads as disabled in dark, and its value stays legible. */
    .trigger[aria-disabled='true'] {
      --select-disabled-ring: inset 0 0 0 1px
        color-mix(in srgb, var(--control-ring) 55%, transparent);
      background: var(--canvas);
      box-shadow: var(--select-disabled-ring);
      color: var(--text3);
      cursor: not-allowed;
    }
    .trigger[aria-disabled='true'] app-icon {
      color: var(--text3);
    }
    .trigger[aria-busy='true'] {
      cursor: progress;
    }
    /* Public --select-reason-width: the reason may run wider than the trigger (a row gives it its column). */
    .reason {
      inline-size: var(--select-reason-width, auto);
      max-inline-size: var(--select-reason-width, 100%);
      margin: 0;
    }
    /* The menu panel's look and open motion (wl-menu-panel, menu.css), as wide as the trigger; the property look sets the public --menu-min-width to --select-menu-min. */
    .panel {
      --menu-min-width: 0;
      gap: var(--space-8);
      inline-size: 100%;
      color: var(--text2);
    }
    /* Public --select-list-max: a long list scrolls inside itself under the search field (as the project switcher's panel). Padded by the ring's room and pulled back by as much, so a ring round an option is not cut. */
    .list {
      --select-list-max: min(320px, 40dvh);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      max-block-size: var(--select-list-max);
      margin: calc(var(--space-4) * -1);
      padding: var(--space-4);
      overflow-y: auto;
      overscroll-behavior: contain;
      outline: none;
    }
    /* The hairline across the panel's padding, in the middle of the extra room above the option. */
    .divided {
      position: relative;
      margin-block-start: var(--space-8);
    }
    .divided::before {
      content: '';
      position: absolute;
      inset-inline: calc(var(--space-4) * -1);
      inset-block-start: calc(var(--space-6) * -1);
      block-size: var(--space-2);
      box-shadow: var(--divider);
      pointer-events: none;
    }
    .hint {
      padding-inline: var(--space-10);
    }
    /* Why the options shown quiet cannot be chosen, past the hairline after them (People's role menu: the last active Owner). */
    .note {
      margin: 0;
      padding: var(--space-8) var(--space-10) var(--space-4);
      box-shadow: var(--divider);
      color: var(--text2);
    }
    .option[aria-disabled='true'] {
      color: var(--text3);
      cursor: default;
    }
    @media (hover: hover) {
      .option[aria-disabled='true']:hover {
        background: none;
      }
    }
    /* Snug: as wide as its value with the chevron beside it, in a table's cell (People). */
    :host([data-look='property'][data-snug]) {
      inline-size: max-content;
      max-inline-size: 100%;
    }
    /* Its value as wide as its words: a value that takes the row (flex 1) would count for nothing in the snug width. */
    :host([data-snug]) .wl-prop .value {
      flex: none;
    }
    .none {
      margin: 0;
      padding: var(--space-6) var(--space-10);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      overflow-wrap: anywhere;
    }
    /* The row Enter in the search field would choose, as the project switcher marks its active row; the chosen option keeps its ink. */
    .option.next:not([aria-selected='true']) {
      background: var(--hover);
      box-shadow: var(--ring-hairline);
    }
    .drawn {
      display: flex;
      align-items: center;
      min-inline-size: 0;
    }
    /* The property look: a rail value that reads as a control, the shared .wl-prop (ui/atoms/property.css, with its public --prop-row), so the rail's other values edited in place look the same. */
    :host([data-look='property']) {
      inline-size: 100%;
    }
    :host([data-look='pill']) {
      inline-size: auto;
    }
    .wl-prop .value {
      flex: 1;
    }
    /* Public --prop-mark: the chevron's opacity (1; an idea's empty Details row sets 0 at rest, custom-field-property.css). */
    .wl-prop > app-icon {
      opacity: var(--prop-mark, 1);
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    /* A drawn value takes the row, so a note it draws last can stand at the end (a custom field's "Required", settings-issue-fields frame 02). */
    .wl-prop .value > .drawn {
      flex: 1;
    }
    .wl-prop .text,
    .wl-prop .placeholder {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* The reason starts under the value, past the trigger's padding. */
    :host([data-look='property']) .reason {
      padding-inline-start: var(--space-8);
    }
    /* At least --select-menu-min wide, and as wide as the trigger when that is wider; never wider than the viewport within its 16 px margins, where the overlay pushes it. */
    .panel--property {
      --select-menu-min: 240px;
      --menu-min-width: min(var(--select-menu-min), 100vw - 2 * var(--space-16));
      /* The ring goes round the filled option, in the panel's padding: in dark the fill is --text itself. */
      --select-chosen-offset: 1px;
      inline-size: var(--select-trigger-width);
    }
    /* 32 px with a face 22 (issue-c-rail frame 04); a value label wraps in the list instead of ending in an ellipsis (frame 05). */
    .panel--property .option {
      --value-label-white-space: normal;
      padding-block: var(--space-4);
    }
    /* The chosen option as the segmented tabs draw it: ink in light, --text in dark (3:1 on the panel, where ink is not). */
    .panel--property .option[aria-selected='true'] {
      background: var(--select-dot);
      box-shadow: none;
      color: var(--card);
    }
    .panel--property .option[aria-selected='true']:focus-visible {
      color: var(--card);
      outline-color: var(--text);
      outline-offset: var(--select-chosen-offset);
    }
  `,
})
export class Select<T, O extends SelectOption<T> = SelectOption<T>> {
  readonly options = input.required<readonly O[]>();
  readonly look = input<SelectLook>('field');
  readonly value = model.required<T>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Why it is disabled, said with the trigger (the last Owner keeps the role). */
  readonly disabledReason = input<string>();
  /** A search field before the options (a long list of people). */
  readonly searchable = input(false, { transform: booleanAttribute });
  /** The search field's name and placeholder ("Find a person"); `label`, then "Find", when not given, so the field always has a name. */
  readonly searchLabel = input<string>();
  /** Names the trigger when no form field does ("Role of Piotr"); the value shown follows it in the name. */
  readonly label = input<string>();
  /** Said after the value in the trigger's name, for a select repeated on each row of a list ("for Fleet map": "Impact very high for Fleet map"), so the name says which row it is on; the visible words stay first. */
  readonly about = input<string>();
  /** A change runs: the old value stays, a spinner takes the chevron's place, and it does not open. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** The property look without its chevron: a value among others on a list's row (the Ideas row's facts), which reads as a control by its hover alone; its panel opens from the value's start, as the pill's does. */
  readonly quiet = input(false, { transform: booleanAttribute });
  /** Out of the Tab order: one stop of a list's row whose arrow keys reach it (the Ideas row's roving controls). */
  readonly roving = input(false, { transform: booleanAttribute });
  /** The trigger's text while no option has the value ("Choose a person"). */
  readonly placeholder = input<string>();
  /** The option drawn in the trigger when the value is none of the options, and not offered in the list: a person no longer in the project who is still the assignee, a type the project no longer has. */
  readonly fallback = input<O>();
  /** The value is the parent's to set (the issue's Details: a choice the server refuses must not stay drawn): a choice is only told through `picked`, and the select shows the value it is given. Without it a choice also sets `value`, as two-way binding expects. */
  readonly controlled = input(false, { transform: booleanAttribute });
  /** Every choice, also of the value it has. */
  readonly picked = output<T>();
  /** The list opened: a row that saves in place pins the value it opened on (review 2026-12-11). */
  readonly opened = output<void>();
  /** What the open list says while it has no option at all ("Everyone is already a member."). */
  readonly emptyLabel = input<string>();
  /** What the open list says when nothing matches what was typed, given the trimmed text ("Nobody matches “xyz”. Check the spelling."); "No match for “xyz”." when not given. */
  readonly noMatch = input<(query: string) => string>();
  /** How well an option fits what was typed (trimmed): below 0 leaves it out, the others are listed by it, lowest first, in their own order among equals. Without it an option is in while its label holds what was typed, in any case. */
  readonly rank = input<(option: O, query: string) => number>();
  /** A quiet line under the search: what the list holds and why ("Only epics of Dispatch can be parents."). */
  readonly hint = input<string>();
  /** Said after the options, past a hairline, and with the list: why the quiet ones cannot be chosen ("You are the only active Owner. …"). */
  readonly note = input<string>();
  /** The property look as wide as its value, its chevron beside it and its panel from its start: a value in a table's cell (People's role). */
  readonly snug = input(false, { transform: booleanAttribute });
  /** The property panel's least width in px, when the options need more than 240 (the Parent menu's epics, 360). */
  readonly menuMin = input<number>();
  /** What was typed in the search, trimmed, on every change: a page that holds only part of a list asks the server with it. */
  readonly searched = output<string>();

  protected readonly field = inject(FIELD_CONTEXT, { optional: true });
  private readonly injector = inject(Injector);
  private readonly base = `wl-select-${++selects}`;
  protected readonly triggerId = this.field?.id ?? `${this.base}-trigger`;
  protected readonly labelId = `${this.base}-label`;
  protected readonly aboutId = `${this.base}-about`;
  protected readonly valueId = `${this.base}-value`;
  protected readonly listboxId = `${this.base}-listbox`;
  protected readonly pushMargin = PUSH_MARGIN;
  protected readonly reasonId = `${this.base}-reason`;
  protected readonly noteId = `${this.base}-note`;
  protected readonly placed = computed(() =>
    this.quiet() || this.snug()
      ? PILL_POSITIONS
      : { field: POSITIONS, property: PROPERTY_POSITIONS, pill: PILL_POSITIONS }[this.look()],
  );
  /** Draws the options and the trigger's value when given; without it they are their labels, as text. */
  protected readonly optionTemplate = contentChild<SelectOptionTemplate<O>>(SelectOptionTemplate);
  protected readonly find = $localize`Find`;
  protected readonly nothing = $localize`Nothing to choose from.`;
  protected readonly open = signal(false);
  protected readonly width = signal(0);
  protected readonly query = signal('');
  /** The search field has the focus. */
  protected readonly searching = signal(false);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild(CdkListbox);
  private readonly rows = viewChildren(CdkOption);
  private readonly search = viewChild(SearchField);

  protected readonly chosen = computed(
    () =>
      this.options().find((option) => option.value === this.value()) ??
      (this.fallback()?.value === this.value() ? this.fallback() : undefined),
  );
  /** The options found by what was typed (by `rank`, or their label holding it in any case), best first; the others leave the listbox, so its keyboard sees only these. */
  protected readonly shown = computed(() => {
    const query = this.query().trim();
    if (!query) return this.options();
    const rank =
      this.rank() ??
      ((option: O, typed: string) =>
        option.label.toLocaleLowerCase().includes(typed.toLocaleLowerCase()) ? 0 : -1);
    return this.options()
      .map((option) => ({ option, fit: rank(option, query) }))
      .filter(({ fit }) => fit >= 0)
      .sort((a, b) => a.fit - b.fit)
      .map(({ option }) => option);
  });
  /** The option Enter in the search field would choose (never one it cannot choose), marked while the field has the focus and something is typed (the project switcher's active row). */
  protected readonly next = computed(() =>
    this.searching() && this.query().trim()
      ? this.shown().find((option) => !option.disabled)
      : undefined,
  );
  /** The listbox's value: the chosen option while it is shown (CDK refuses a value none of its options has). */
  protected readonly selected = computed(() =>
    this.shown().some((option) => option.value === this.value()) ? [this.value()] : [],
  );
  /** The field's label (or `label`), then the value shown, then `about`: the visible text is part of the name, first. */
  protected readonly labelledBy = computed(() =>
    [
      this.field ? this.field.labelId : this.label() ? this.labelId : null,
      this.valueId,
      this.about() ? this.aboutId : null,
    ]
      .filter((id) => id !== null)
      .join(' '),
  );
  protected readonly noMatchSentence = computed(() => {
    const query = this.query().trim();
    return this.noMatch()?.(query) ?? $localize`No match for “${query}:query:”.`;
  });
  protected readonly describedBy = computed(
    () =>
      [
        this.field?.describedBy() ?? null,
        this.disabled() && this.disabledReason() ? this.reasonId : null,
      ]
        .filter((id) => id !== null)
        .join(' ') || null,
  );

  /** The chosen option chosen again (a click, Enter or Space): CDK's listbox tells no change for it, so the list would stay open; it closes as for any choice. Any other option's choice has already closed the list through the listbox's change. (The options' static tabindex only tells the template lint they take focus; CDK's roving tabindex sets the real one.) */
  protected again(value: T): void {
    if (this.open() && value === this.value()) this.choose([value]);
  }

  protected toggle(): void {
    if (this.open()) this.close(true);
    else this.show();
  }

  protected key(event: KeyboardEvent): void {
    if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
    // Handled here, so the native click that Enter and Space would also send does not toggle it back.
    event.preventDefault();
    this.show();
  }

  protected choose(values: readonly T[]): void {
    const [value] = values;
    if (value !== undefined) {
      this.picked.emit(value);
      if (!this.controlled()) this.value.set(value);
    }
    this.close(true);
  }

  /** Puts focus on the trigger (a page that just emptied the select, after an add, moves on from here). */
  focus(): void {
    this.trigger().nativeElement.focus();
  }

  /** Closes the list; `refocus` puts focus back on the trigger (Escape, a choice, Tab), a click outside leaves it where the person clicked. */
  close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    this.query.set('');
    if (refocus) this.trigger().nativeElement.focus();
  }

  /** Tab or Shift+Tab in the list: closes it with focus on the trigger, and lets the browser move focus on from there. */
  protected leave(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.close(true);
  }

  /** In the search field: Arrow Down goes into the list, on the first option shown once something is typed; Enter chooses the first option shown once something is typed (nothing while the field is empty, where it would pick the first option by accident), and never submits a form around the select; Escape clears what was typed, and only an empty field lets it close the list. */
  protected searchKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      // After the render: what was just typed may have taken the option the listbox would focus away. Once something is typed it goes to the first option shown, the one Enter chooses (the listbox itself would go to the chosen option, wherever the ranking put it), made active too so the listbox's arrows go on from there.
      afterNextRender(
        () => {
          const list = this.list();
          const first = this.query().trim() ? this.rows()[0] : undefined;
          if (list && first) {
            list._setActiveOption(first);
            first.focus();
          } else list?.focus();
        },
        { injector: this.injector },
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const first = this.query().trim()
        ? this.shown().find((option) => !option.disabled)
        : undefined;
      if (first) this.choose([first.value]);
    } else if (event.key === 'Escape' && this.query()) {
      // Kept from the overlay, which would close on it.
      event.stopPropagation();
      this.query.set('');
    }
  }

  protected focusList(): void {
    afterNextRender(
      () => {
        const search = this.search();
        if (search) search.focus();
        else this.list()?.focus();
      },
      { injector: this.injector },
    );
  }

  private show(): void {
    if (this.disabled() || this.busy() || this.open()) return;
    this.width.set(this.trigger().nativeElement.getBoundingClientRect().width);
    this.open.set(true);
    this.opened.emit();
  }
}
