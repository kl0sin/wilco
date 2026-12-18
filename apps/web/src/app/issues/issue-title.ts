import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { InputDirective } from '../ui/atoms/input';
import { ID_PREFIX } from './id-prefix';

/** The issue's h1 (issue-c frames 01, 06 and 08), an h2 at `level` 2 (a preview, where the view's h1 stays the document's one): the title as a button that opens a field in its place for a person who may edit it (a click puts the caret where it was clicked; the keyboard selects the whole title), text otherwise. Enter saves with focus back on the title (`back`), leaving the field saves without, Escape closes. The field is a text area that wraps like the heading (frames 15 and 23) and holds one line of text. Sends nothing itself. */
@Component({
  selector: 'app-issue-title',
  imports: [InputDirective, NgTemplateOutlet],
  template: `
    @if (level() === 1) {
      <h1 class="title"><ng-container [ngTemplateOutlet]="content" /></h1>
    } @else {
      <h2 class="title"><ng-container [ngTemplateOutlet]="content" /></h2>
    }
    @if (canEdit() && editing()) {
      <!-- Someone changed the title while it is written here (live updates design, "Conflicts"): a polite status under the field, there before it speaks. -->
      <p class="note" role="status">{{ note() }}</p>
    }
    <ng-template #content>
      @if (!canEdit()) {
        {{ title() }}
      } @else if (editing()) {
        <!-- A text area in the heading's type and place that wraps as the heading does (issue-c frames 15 and 23), so the page below stays still and the whole title stays in sight; it is still one line of text: Enter saves, a line break typed or pasted becomes a space. -->
        <textarea
          #field
          [id]="ids() + 'title-input'"
          class="title-input"
          appInput
          rows="1"
          maxlength="255"
          autocomplete="off"
          aria-label="Title"
          i18n-aria-label
          [value]="draft()"
          (input)="flatten(field)"
          (keydown.enter)="$event.preventDefault(); save.emit({ typed: field.value, back: true })"
          (keydown.escape)="closeEditor.emit({ back: true })"
          (blur)="save.emit({ typed: field.value, back: false })"
        ></textarea>
      } @else {
        <button
          #button
          [id]="ids() + 'title-button'"
          type="button"
          class="title-button"
          (click)="clicked($event)"
        >
          <span class="title-text">{{ title() }}</span>
        </button>
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: var(--space-10);
    }
    /* Big Shoulders 36/38 (issue-c frame 01, title option A), 28/32 at 390 (frame 08). */
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-issue);
      line-height: var(--lh-display-issue);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      /* Public --title-wrap: an idea's title balances its lines, as the prototype's .ititle does. */
      text-wrap: var(--title-wrap, pretty);
      overflow-wrap: anywhere;
    }
    /* The button is the focus target (the global ring); the veil is painted on the text inside it, because a button is always an inline block: on an inline span box-decoration-break gives each wrapped line its own rounded veil under the pointer (frame 06). */
    .title-button {
      display: inline;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      font: inherit;
      letter-spacing: inherit;
      color: inherit;
      text-align: start;
      cursor: text;
    }
    .title-text {
      border-radius: var(--radius-sm);
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
      transition: var(--transition-colors);
    }
    @media (hover: hover) {
      .title-button:hover .title-text {
        background: var(--hover-veil);
      }
    }
    /* The field takes the heading's place and type, 2 above and 4 below the text (frame 15), and grows with what is typed instead of scrolling. */
    .note {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* Empty, it takes no room but stays in the page, so what comes into it is spoken. */
    .note:empty {
      margin: 0;
    }
    .title-input {
      --input-height: auto;
      --input-pad: var(--space-10);
      --input-font: var(--fw-display) var(--fs-display-issue) / var(--lh-display-issue)
        var(--font-display);
      padding-block: var(--space-2) var(--space-4);
      letter-spacing: var(--tracking-display);
      text-wrap: pretty;
      overflow-wrap: anywhere;
      overflow: hidden;
      resize: none;
      field-sizing: content;
    }
    @media (width < 640px) {
      .title {
        font-size: var(--fs-display-section);
        line-height: var(--lh-display-section);
      }
      .title-input {
        --input-font: var(--fw-display) var(--fs-display-section) / var(--lh-display-section)
          var(--font-display);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .title {
        font-size: var(--fs-display-section);
        line-height: var(--lh-display-section);
      }
      .title-input {
        --input-font: var(--fw-display) var(--fs-display-section) / var(--lh-display-section)
          var(--font-display);
      }
    }
  `,
})
export class IssueTitle {
  readonly title = input.required<string>();
  /** The heading's level: 1 on the page, 2 in a preview (issue preview design, call 31). */
  readonly level = input<1 | 2>(1);
  protected readonly ids = inject(ID_PREFIX);
  readonly canEdit = input(false);
  readonly editing = input(false);
  readonly draft = input('');
  /** Who changed the title while it is written here, in words; null says nothing. */
  readonly note = input<string | null>(null);
  readonly edit = output();
  readonly save = output<{ typed: string; back: boolean }>();
  readonly closeEditor = output<{ back: boolean }>();
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');
  /** Where a pointer click put the caret in the title's text, for the field it opens; null when the keyboard opened it. */
  private caret: number | null = null;
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');

  focus(): void {
    this.button()?.nativeElement.focus();
  }

  /** A title is one line: a line break typed or pasted becomes a space, the caret stays where it was. */
  protected flatten(field: HTMLTextAreaElement): void {
    if (!field.value.includes('\n')) return;
    const { selectionStart, selectionEnd } = field;
    field.value = field.value.replaceAll('\n', ' ');
    field.setSelectionRange(selectionStart, selectionEnd);
  }

  /** A click opens the field with the caret where the title was clicked (at the end beside the words); Enter or Space on the title, which name no point (`detail` 0), open it with the whole title selected. */
  protected clicked(event: MouseEvent): void {
    this.caret = null;
    if (event.detail > 0) {
      const text = this.button()?.nativeElement.querySelector('.title-text')?.firstChild;
      const at = (
        document as {
          caretPositionFromPoint?: (x: number, y: number) => CaretPosition | null;
        }
      ).caretPositionFromPoint?.(event.clientX, event.clientY);
      this.caret = at && text && at.offsetNode === text ? at.offset : this.title().length;
    }
    this.edit.emit();
  }

  /** Focuses the field: the caret where the title was clicked, else the whole title selected. */
  focusField(): void {
    const field = this.field()?.nativeElement;
    field?.focus();
    if (field && this.caret !== null) {
      const at = Math.min(this.caret, field.value.length);
      field.setSelectionRange(at, at);
    } else field?.select();
    this.caret = null;
  }
}
