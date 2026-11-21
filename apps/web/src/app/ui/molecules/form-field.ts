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
import { FIELD_CONTEXT, nextFieldId, type FieldContext } from '../atoms/field-context';

/** A label, one control (`input[appInput]`, `textarea[appInput]`, or a control that injects FIELD_CONTEXT), a hint and an error line (docs/design/design-system.md 5.2). It owns the ids and the aria wiring: the control is named by the label and described by the hint and the error, only while they are shown. The error line is not a live region: whoever sets an error, on submit or from the server, calls `focus()` on the first invalid field, and the focused control's description says it once (or, when the control already has focus, `focus()` says the error politely). */
@Component({
  selector: 'app-form-field',
  providers: [{ provide: FIELD_CONTEXT, useExisting: FormField }],
  template: `
    <label [class]="hideLabel() ? 'wl-label tw:sr-only' : 'wl-label'" [for]="id" [id]="labelId"
      >{{ label() }}
      @if (optional()) {
        <span class="optional" i18n>(optional)</span>
      }
    </label>
    <ng-content />
    @if (hint()) {
      <p class="wl-hint" [id]="hintId">{{ hint() }}</p>
    }
    @if (error()) {
      <p class="wl-error" [id]="errorId" animate.enter="wl-enter">{{ error() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    .optional {
      font-weight: var(--fw-regular);
      color: var(--text3);
    }
  `,
})
export class FormField implements FieldContext {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  /** The sentence that says what is wrong; null or empty when nothing is. */
  readonly error = input<string | null>(null);
  readonly optional = input(false, { transform: booleanAttribute });
  /** Keeps the label as the control's name but out of sight, where a visible label beside it already says it (the Labels field in the issue's Details, next to its row's term). */
  readonly hideLabel = input(false, { transform: booleanAttribute });

  readonly id = nextFieldId();
  readonly labelId = `${this.id}-label`;
  protected readonly hintId = `${this.id}-hint`;
  protected readonly errorId = `${this.id}-error`;
  readonly invalid = computed(() => !!this.error());
  readonly required = computed(() => !this.optional());
  readonly describedBy = computed(
    () =>
      [this.hint() ? this.hintId : null, this.error() ? this.errorId : null]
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
