import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { InputDirective } from '../ui/atoms/input';

/** The Labels value of the Details rail: one comma-separated field for a person who may change them (Enter or leaving it saves, Escape drops what was typed), the list as text otherwise. Sends nothing itself. */
@Component({
  selector: 'app-labels-property',
  imports: [InputDirective],
  template: `
    @if (canEdit()) {
      <div class="labels-box">
        <input
          #field
          class="labels"
          appInput
          autocomplete="off"
          aria-label="Labels"
          i18n-aria-label
          [attr.aria-describedby]="'labels-said'"
          [attr.aria-invalid]="error() ? 'true' : null"
          [value]="draft() ?? labels().join(', ')"
          (input)="typed.emit(field.value)"
          (keydown.enter)="save.emit()"
          (keydown.escape)="discard.emit()"
          (blur)="save.emit()"
        />
        <p id="labels-said" class="wl-error" [attr.aria-live]="'polite'">
          {{ error() }}
        </p>
      </div>
    } @else if (labels().length > 0) {
      {{ labels().join(', ') }}
    } @else {
      <span i18n>None</span>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .labels-box {
      flex: 1;
      min-width: 0;
    }
    /* As high as the rail's rows, in the rail's type. */
    .labels {
      --input-height: var(--control-sm);
      --input-pad: var(--space-10);
      --input-font: var(--fw-regular) var(--fs-small) / var(--lh-small) var(--font-sans);
    }
  `,
})
export class LabelsProperty {
  readonly labels = input.required<readonly string[]>();
  readonly canEdit = input(false);
  /** What was typed and is not saved yet; null shows the labels. */
  readonly draft = input<string | null>(null);
  readonly error = input('');
  readonly typed = output<string>();
  readonly save = output();
  readonly discard = output();
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  focus(): void {
    this.field()?.nativeElement.focus();
  }
}
