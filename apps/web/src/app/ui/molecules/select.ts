import { CdkListbox, CdkOption } from '@angular/cdk/listbox';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  signal,
  viewChild,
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
}

let selects = 0;

/** Under the trigger, its width; above it when there is no room below. */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
];

/** One choice from a list (controls and controls-m6 mockups; docs/design/design-system.md 5.5 Select menu): a 40 px trigger that shows the chosen label (or `placeholder` while no option has the value) and opens a listbox under it. Inside a field (FIELD_CONTEXT) the trigger takes the field's id and description and is named by the field's label and the value it shows ("Expires In 90 days"); outside one, `label` names it the same way ("Role of Piotr Member"), so the visible text is in the name. Enter, Space and the arrows open it on the chosen option; CDK's listbox gives arrows, Home, End and type-ahead; Enter or a click chooses, and Escape or a click outside closes without a change; focus goes back to the trigger. Tab and Shift+Tab close it too, with focus put back on the trigger before the browser moves it, so focus goes on to the next or previous stop of the form instead of the end of the page, where CDK's overlay keeps the list. `searchable` puts a search field before the listbox (a sibling, never inside it), focused on open: typing removes the options whose label does not match, Arrow Down moves into the list, the first Escape clears the field and the second closes. Disabled, it stays in the tab order, does not open and explains why through `aria-describedby`; busy, it keeps the old value, says so with `aria-busy` and does not open. */
@Component({
  selector: 'app-select',
  imports: [CdkOverlayOrigin, CdkConnectedOverlay, CdkListbox, CdkOption, Face, Icon, SearchField],
  template: `
    @if (label() && !field) {
      <span class="tw:sr-only" [id]="labelId">{{ label() }}</span>
    }
    <button
      #trigger
      type="button"
      class="trigger"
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
      (click)="toggle()"
      (keydown)="key($event)"
    >
      <span class="value" [id]="valueId">
        @if (chosen(); as option) {
          @if (option.person; as person) {
            <app-face [person]="person" [size]="20" decorative />
          }
          <span>{{ option.label }}</span>
        } @else {
          <span class="placeholder">{{ placeholder() }}</span>
        }
      </span>
      @if (busy()) {
        <span class="wl-spinner" aria-hidden="true"></span>
      } @else {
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
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayWidth]="width() || 'auto'"
      (overlayOutsideClick)="close(false)"
      (detach)="close(true)"
      (attach)="focusList()"
      (overlayKeydown)="leave($event)"
    >
      <div class="panel">
        @if (searchable()) {
          <app-search-field
            size="md"
            [label]="searchLabel() ?? label() ?? find"
            [(value)]="query"
            (keydown)="searchKey($event)"
          />
        }
        @if (shown().length) {
          <div
            class="list"
            cdkListbox
            [id]="listboxId"
            [attr.aria-labelledby]="labelledBy()"
            [cdkListboxValue]="selected()"
            (cdkListboxValueChange)="choose($event.value)"
          >
            @for (option of shown(); track option.value) {
              <div class="option" [cdkOption]="option.value">
                <span class="label">
                  @if (option.person; as person) {
                    <app-face [person]="person" [size]="20" decorative />
                  }
                  {{ option.label }}
                </span>
                @if (option.value === value()) {
                  <app-icon name="check" [size]="12" />
                }
              </div>
            }
          </div>
        } @else if (options().length && query().trim()) {
          <p class="none" role="status" i18n>No match for “{{ query().trim() }}”.</p>
        } @else {
          <p class="none" role="status">{{ emptyLabel() ?? nothing }}</p>
        }
      </div>
    </ng-template>
  `,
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
    /* The menu open motion of the top bar's menus (4.2): it drops in from just above; closing is instant. */
    .panel {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      inline-size: 100%;
      padding: var(--space-8);
      border-radius: var(--radius-panel);
      background: var(--panel);
      box-shadow: var(--menu-shadow);
      color: var(--text2);
      transition:
        opacity var(--dur-base) var(--curve-out),
        transform var(--dur-base) var(--curve-out);

      @starting-style {
        opacity: 0;
        transform: translateY(calc(var(--shift-sm) * -1));
      }
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      outline: none;
    }
    .option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      padding: var(--space-6) var(--space-10);
      box-sizing: border-box;
      border-radius: var(--radius-md);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      cursor: pointer;
      overflow-wrap: anywhere;
      transition: var(--transition-colors);
    }
    @media (hover: hover) {
      .option:hover {
        background: var(--hover-veil);
      }
    }
    /* The chosen option: ink with its check, as the theme radios of the user menu. */
    .option[aria-selected='true'] {
      background: var(--ink);
      box-shadow: var(--ring-ink);
      color: var(--on-ink);
      font-weight: var(--fw-semibold);
    }
    /* The keyboard's option: the ring inside it, so it is not cut by the panel. */
    .option:focus-visible {
      outline-offset: var(--focus-offset-inset);
      color: var(--text);
    }
    .option[aria-selected='true']:focus-visible {
      color: var(--on-ink);
      outline-color: var(--on-ink);
    }
    .none {
      margin: 0;
      padding: var(--space-6) var(--space-10);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      overflow-wrap: anywhere;
    }
  `,
})
export class Select<T> {
  readonly options = input.required<readonly SelectOption<T>[]>();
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
  /** A change runs: the old value stays, a spinner takes the chevron's place, and it does not open. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** The trigger's text while no option has the value ("Choose a person"). */
  readonly placeholder = input<string>();
  /** What the open list says while it has no option at all ("Everyone is already a member."). */
  readonly emptyLabel = input<string>();

  protected readonly field = inject(FIELD_CONTEXT, { optional: true });
  private readonly injector = inject(Injector);
  private readonly base = `wl-select-${++selects}`;
  protected readonly triggerId = this.field?.id ?? `${this.base}-trigger`;
  protected readonly labelId = `${this.base}-label`;
  protected readonly valueId = `${this.base}-value`;
  protected readonly listboxId = `${this.base}-listbox`;
  protected readonly reasonId = `${this.base}-reason`;
  protected readonly positions = POSITIONS;
  protected readonly find = $localize`Find`;
  protected readonly nothing = $localize`Nothing to choose from.`;
  protected readonly open = signal(false);
  protected readonly width = signal(0);
  protected readonly query = signal('');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild(CdkListbox);
  private readonly search = viewChild(SearchField);

  protected readonly chosen = computed(() =>
    this.options().find((option) => option.value === this.value()),
  );
  /** The options whose label holds what was typed, in any case; the others leave the listbox, so its keyboard sees only these. */
  protected readonly shown = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    return query
      ? this.options().filter((option) => option.label.toLocaleLowerCase().includes(query))
      : this.options();
  });
  /** The listbox's value: the chosen option while it is shown (CDK refuses a value none of its options has). */
  protected readonly selected = computed(() =>
    this.shown().some((option) => option.value === this.value()) ? [this.value()] : [],
  );
  /** The field's label (or `label`), then the value shown: the visible text is part of the name. */
  protected readonly labelledBy = computed(() => {
    if (this.field) return `${this.field.labelId} ${this.valueId}`;
    return this.label() ? `${this.labelId} ${this.valueId}` : this.valueId;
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
    if (value !== undefined) this.value.set(value);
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

  /** In the search field: Arrow Down goes into the list; Escape clears what was typed, and only an empty field lets it close the list. */
  protected searchKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.list()?.focus();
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
  }
}
