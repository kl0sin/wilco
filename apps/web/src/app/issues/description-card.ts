import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { MarkdownView } from './markdown-view';

/** The description: its Markdown, "No description." when empty, and for a person who may edit it an Edit that opens a text area with Save and Cancel. An editor left open for a person who may no longer edit (a 403 for the role) stays read-only with Close only, so what was typed can be copied. Sends nothing itself. */
@Component({
  selector: 'app-description-card',
  imports: [ButtonDirective, InputDirective, MarkdownView],
  template: `
    <section class="card">
      <div class="card-head">
        <h2 i18n>Description</h2>
        @if (canEdit() && !editing()) {
          <button
            #editButton
            id="description-edit"
            type="button"
            appButton="line"
            size="md"
            (click)="edit.emit()"
            i18n
          >
            Edit
          </button>
        }
      </div>
      @if (editing()) {
        <textarea
          #field
          id="description-input"
          rows="12"
          maxlength="50000"
          aria-label="Description"
          i18n-aria-label
          appInput
          mono
          [readOnly]="!canEdit()"
          [value]="draft()"
          (input)="typed.emit($any($event.target).value)"
          (keydown.escape)="closeEditor.emit()"
        ></textarea>
        <div class="actions">
          @if (canEdit()) {
            <button type="button" appButton="ink" size="md" (click)="save.emit()" i18n>Save</button>
            <button type="button" appButton="line" size="md" (click)="closeEditor.emit()" i18n>
              Cancel
            </button>
          } @else {
            <button type="button" appButton="line" size="md" (click)="closeEditor.emit()" i18n>
              Close
            </button>
          }
        </div>
      } @else if (description()) {
        <app-markdown [source]="description()" />
      } @else {
        <p class="quiet" i18n>No description.</p>
      }
    </section>
  `,
  styles: `
    :host {
      display: contents;
    }
    .card-head,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    section.card {
      padding: var(--space-16) var(--space-18);
    }
    .card-head {
      justify-content: space-between;
      margin-bottom: var(--space-8);
    }
    .actions {
      margin-top: var(--space-8);
    }
    .quiet {
      color: var(--text3);
    }
  `,
})
export class DescriptionCard {
  readonly description = input.required<string>();
  readonly canEdit = input(false);
  readonly editing = input(false);
  readonly draft = input('');
  readonly edit = output();
  readonly typed = output<string>();
  readonly save = output();
  readonly closeEditor = output();
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');

  /** Focuses Edit, as after the editor closed. */
  focus(): void {
    this.editButton()?.nativeElement.focus();
  }

  focusField(): void {
    this.field()?.nativeElement.focus();
  }
}
