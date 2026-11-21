import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { InputDirective } from '../ui/atoms/input';

/** The issue's h1: the title as a button that opens a field in its place for a person who may edit it, text otherwise. Enter saves with focus back on the title (`back`), leaving the field saves without, Escape closes. Sends nothing itself. */
@Component({
  selector: 'app-issue-title',
  imports: [InputDirective],
  template: `
    <h1 class="title">
      @if (!canEdit()) {
        {{ title() }}
      } @else if (editing()) {
        <input
          #field
          id="title-input"
          class="title-input"
          appInput
          maxlength="255"
          autocomplete="off"
          aria-label="Title"
          i18n-aria-label
          [value]="draft()"
          (keydown.enter)="save.emit({ typed: field.value, back: true })"
          (keydown.escape)="closeEditor.emit({ back: true })"
          (blur)="save.emit({ typed: field.value, back: false })"
        />
      } @else {
        <button #button id="title-button" type="button" class="title-button" (click)="edit.emit()">
          {{ title() }}
        </button>
      }
    </h1>
  `,
  styles: `
    :host {
      display: contents;
    }
    .title-button {
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: text;
    }
    /* The field takes the heading's place and type while the title is edited. */
    .title-input {
      --input-font: var(--fw-display) var(--fs-display-compact) / var(--lh-display-compact)
        var(--font-display);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-compact);
      line-height: var(--lh-display-compact);
      font-weight: var(--fw-display);
      overflow-wrap: anywhere;
    }
  `,
})
export class IssueTitle {
  readonly title = input.required<string>();
  readonly canEdit = input(false);
  readonly editing = input(false);
  readonly draft = input('');
  readonly edit = output();
  readonly save = output<{ typed: string; back: boolean }>();
  readonly closeEditor = output<{ back: boolean }>();
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  focus(): void {
    this.button()?.nativeElement.focus();
  }

  /** Focuses the field with the whole title selected. */
  focusField(): void {
    const field = this.field()?.nativeElement;
    field?.focus();
    field?.select();
  }
}
