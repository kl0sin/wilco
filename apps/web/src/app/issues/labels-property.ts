import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';

/** The Labels value of the Details rail (issue-c-rail frames 01, 03 and 07; wave C decision 10): the labels as chips, each ellipsized in its cell with its whole text kept, "None" when there are none, and for a person who may change them an Edit labels control in the chevrons' column. While the field is open it takes their place, showing what was typed or, until something is, the labels as they are now (named "Labels" by its form field, its error under it): Enter or leaving it saves (`back` says whether focus should come back to Edit labels), Escape drops what was typed. Sends nothing itself. */
@Component({
  selector: 'app-labels-property',
  imports: [ButtonDirective, Chip, Icon, InputDirective, FormField],
  template: `
    @if (canEdit() && editing()) {
      <app-form-field
        class="field"
        label="Labels"
        i18n-label
        hint="Separate labels with commas. Enter saves, Escape cancels."
        i18n-hint
        optional
        hideLabel
        [error]="error() || null"
      >
        <input
          #field
          class="labels"
          appInput
          autocomplete="off"
          [value]="draft() ?? labels().join(', ')"
          (input)="typed.emit(field.value)"
          (keydown.enter)="save.emit({ back: true })"
          (keydown.escape)="discard.emit()"
          (blur)="save.emit({ back: false })"
        />
      </app-form-field>
    } @else {
      <div class="value">
        <span class="chips">
          @for (label of labels(); track label) {
            <app-chip tone="label" [title]="label">{{ label }}</app-chip>
          } @empty {
            <span class="none" i18n>None</span>
          }
        </span>
        @if (canEdit()) {
          <button
            #editButton
            type="button"
            class="edit"
            appButton="ghost"
            size="sm"
            aria-label="Edit labels"
            i18n-aria-label
            title="Edit labels"
            i18n-title
            (click)="edit.emit()"
          >
            <app-icon name="pen" [size]="12" />
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .value {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      min-inline-size: 0;
      padding-inline-start: var(--space-8);
    }
    /* The chips wrap; the first line sits in the middle of a rail row, level with the term. */
    .chips {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      align-content: center;
      align-items: center;
      gap: var(--space-4);
      min-inline-size: 0;
      min-block-size: var(--rail-row);
    }
    .none {
      color: var(--text3);
    }
    /* The pen in the chevrons' column: quiet until it is pointed at or focused (frame 07). */
    .edit {
      --button-height: var(--rail-row);
      --button-pad: var(--space-8);
      flex-shrink: 0;
      color: var(--text3);
    }
    .edit:hover,
    .edit:focus-visible {
      color: var(--text);
    }
    /* As high as a rail row in the rail's type. */
    .labels {
      --input-height: var(--rail-row);
      --input-pad: var(--space-10);
      --input-font: var(--fw-regular) var(--fs-small) / var(--lh-small) var(--font-sans);
    }
  `,
})
export class LabelsProperty {
  readonly labels = input.required<readonly string[]>();
  readonly canEdit = input(false);
  /** The field is open. */
  readonly editing = input(false);
  /** What was typed and is not saved yet; null shows the labels as they are now. */
  readonly draft = input<string | null>(null);
  readonly error = input('');
  readonly edit = output();
  readonly typed = output<string>();
  readonly save = output<{ back: boolean }>();
  readonly discard = output();
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly formField = viewChild(FormField);

  /** The field while it is open, otherwise Edit labels. */
  focus(): void {
    (this.field() ?? this.editButton())?.nativeElement.focus();
  }

  /** After a refused Enter: the form field focuses the field once its error is rendered, or says the error politely when the field already has focus (design system 5.2). */
  focusError(): void {
    this.formField()?.focus();
  }
}
