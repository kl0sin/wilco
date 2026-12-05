import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { Icon } from '../atoms/icon';
import { FIELD_CONTEXT, nextFieldId, type FieldContext } from '../atoms/field-context';
import { Enter } from '../atoms/enter-leave';

/** A label, one control (`input[appInput]`, `textarea[appInput]`, or a control that injects FIELD_CONTEXT), a hint and an error line (docs/design/design-system.md 5.2). It owns the ids and the aria wiring: the control is named by the label and described by the hint and the error, only while they are shown. The error line is not a live region: whoever sets an error, on submit or from the server, calls `focus()` on the first invalid field, and the focused control's description says it once (or, when the control already has focus, `focus()` says the error politely). */
@Component({
  selector: 'app-form-field',
  imports: [Enter, Icon],
  providers: [{ provide: FIELD_CONTEXT, useExisting: FormField }],
  template: `
    <label [class]="hideLabel() ? 'wl-label tw:sr-only' : 'wl-label'" [for]="id" [id]="labelId"
      >{{ label() }}
      @if (optional() && !hideLabel()) {
        <span class="optional" i18n>(optional)</span>
      }
    </label>
    <ng-content />
    @if (counter(); as counter) {
      <div class="hints">
        @if (hint()) {
          <p class="wl-hint" [id]="hintId">{{ hint() }}</p>
        }
        <p class="wl-hint count" [id]="counterId">{{ counter }}</p>
      </div>
    } @else if (hint()) {
      <p class="wl-hint" [id]="hintId">{{ hint() }}</p>
    }
    @if (error()) {
      <p class="wl-error" [id]="errorId" [appEnter]="'wl-enter'">
        @if (errorSign()) {
          <app-icon name="warning" [size]="12" />
        }
        {{ error() }}
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    /* Public --form-field-error-indent: the error starts where the value inside the control starts (a property select's padding). */
    .wl-error {
      padding-inline-start: var(--form-field-error-indent, 0);
    }
    .optional {
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
    .hints {
      display: flex;
      gap: var(--space-12);
    }
    .hints > p {
      margin: 0;
    }
    .hints > .count {
      margin-inline-start: auto;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class FormField implements FieldContext {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  /** The sentence that says what is wrong; null or empty when nothing is. */
  readonly error = input<string | null>(null);
  readonly optional = input(false, { transform: booleanAttribute });
  /** The warning sign before the error, where the line stands under a value rather than under a labelled field (a custom field in the issue's Details, settings-issue-fields frame 06). */
  readonly errorSign = input(false, { transform: booleanAttribute });
  /** Keeps the label as the control's name but out of sight, where a visible label beside it already says it (the Labels field in the issue's Details, next to its row's term). "(optional)" is then drawn nowhere and left out of the name: a hidden label is no form's label, and the control still says it is not required. */
  readonly hideLabel = input(false, { transform: booleanAttribute });
  /** How much of the room is used, in words ("38 of 200"), at the end of the hint's line and in the control's description (settings-general frame 02). */
  readonly counter = input<string | null>(null);
  /** The control shows a value nobody changes here (the project's key): it is not required. */
  readonly readonly = input(false, { transform: booleanAttribute });

  readonly id = nextFieldId();
  readonly labelId = `${this.id}-label`;
  protected readonly hintId = `${this.id}-hint`;
  protected readonly errorId = `${this.id}-error`;
  protected readonly counterId = `${this.id}-counter`;
  readonly invalid = computed(() => !!this.error());
  readonly required = computed(() => !this.optional() && !this.readonly());
  readonly describedBy = computed(
    () =>
      [
        this.hint() ? this.hintId : null,
        this.counter() ? this.counterId : null,
        this.error() ? this.errorId : null,
      ]
        .filter((id) => id !== null)
        .join(' ') || null,
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Moves focus to the control once the error just set is rendered and wired into its description, so the error is read on arrival. A control that already has focus gets no focus event and is not read again: then the error is said politely instead. Nothing happens when the field is gone by then. */
  focus(): void {
    afterNextRender(
      () => {
        const control = this.host.querySelector<HTMLElement>(`#${this.id}`);
        if (!control) return;
        const error = this.error();
        if (control !== document.activeElement) control.focus();
        else if (error) announcePolitely(this.injector, error, () => control.isConnected);
      },
      { injector: this.injector },
    );
  }
}
