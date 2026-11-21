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
import { FIELD_CONTEXT } from '../atoms/field-context';
import { Icon } from '../atoms/icon';

export interface SelectOption<T> {
  value: T;
  label: string;
}

let selects = 0;

/** Under the trigger, its width; above it when there is no room below. */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
];

/** One choice from a short list (controls mockup; docs/design/design-system.md 5.5 Select menu): a 40 px trigger that shows the chosen label and opens a listbox under it. Inside a field (FIELD_CONTEXT) the trigger takes the field's id and description and is named by the field's label and the value it shows ("Expires In 90 days"), so the visible text is in the name. Enter, Space and the arrows open it on the chosen option; CDK's listbox gives arrows, Home, End and type-ahead; Enter or a click chooses, and Escape or a click outside closes without a change; focus goes back to the trigger. Tab and Shift+Tab close it too, with focus put back on the trigger before the browser moves it, so focus goes on to the next or previous stop of the form instead of the end of the page, where CDK's overlay keeps the list. Disabled, it stays in the tab order and explains why through `aria-describedby`. */
@Component({
  selector: 'app-select',
  imports: [CdkOverlayOrigin, CdkConnectedOverlay, CdkListbox, CdkOption, Icon],
  template: `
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
      (click)="toggle()"
      (keydown)="key($event)"
    >
      <span [id]="valueId">{{ chosen()?.label }}</span>
      <app-icon name="chevron-down" [size]="10" />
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
      <div
        class="list"
        cdkListbox
        [id]="listboxId"
        [attr.aria-labelledby]="labelledBy()"
        [cdkListboxValue]="[value()]"
        (cdkListboxValueChange)="choose($event.value)"
      >
        @for (option of options(); track $index) {
          <div class="option" [cdkOption]="option.value">
            <span>{{ option.label }}</span>
            @if (option.value === value()) {
              <app-icon name="check" [size]="12" />
            }
          </div>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      --select-width: 240px;
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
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
    .trigger app-icon {
      color: var(--text2);
    }
    .trigger[aria-disabled='true'] {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .reason {
      margin: 0;
    }
    /* The menu open motion of the top bar's menus (4.2): it drops in from just above; closing is instant. */
    .list {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      inline-size: 100%;
      padding: var(--space-8);
      border-radius: var(--radius-panel);
      background: var(--panel);
      box-shadow: var(--menu-shadow);
      color: var(--text2);
      outline: none;
      transition:
        opacity var(--dur-base) var(--curve-out),
        transform var(--dur-base) var(--curve-out);

      @starting-style {
        opacity: 0;
        transform: translateY(calc(var(--shift-sm) * -1));
      }
    }
    .option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      padding: 0 var(--space-10);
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
  `,
})
export class Select<T> {
  readonly options = input.required<readonly SelectOption<T>[]>();
  readonly value = model.required<T>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Why it is disabled, said with the trigger (the last Owner keeps the role). */
  readonly disabledReason = input<string>();

  private readonly field = inject(FIELD_CONTEXT, { optional: true });
  private readonly injector = inject(Injector);
  private readonly base = `wl-select-${++selects}`;
  protected readonly triggerId = this.field?.id ?? `${this.base}-trigger`;
  protected readonly valueId = `${this.base}-value`;
  protected readonly listboxId = `${this.base}-listbox`;
  protected readonly reasonId = `${this.base}-reason`;
  protected readonly positions = POSITIONS;
  protected readonly open = signal(false);
  protected readonly width = signal(0);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild(CdkListbox);

  protected readonly chosen = computed(() =>
    this.options().find((option) => option.value === this.value()),
  );
  /** The field's label, then the value shown: the visible text is part of the name. */
  protected readonly labelledBy = computed(() =>
    this.field ? `${this.field.labelId} ${this.valueId}` : this.valueId,
  );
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

  /** Closes the list; `refocus` puts focus back on the trigger (Escape, a choice, Tab), a click outside leaves it where the person clicked. */
  close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }

  /** Tab or Shift+Tab in the list: closes it with focus on the trigger, and lets the browser move focus on from there. */
  protected leave(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.close(true);
  }

  protected focusList(): void {
    afterNextRender(() => this.list()?.focus(), { injector: this.injector });
  }

  private show(): void {
    if (this.disabled() || this.open()) return;
    this.width.set(this.trigger().nativeElement.getBoundingClientRect().width);
    this.open.set(true);
  }
}
