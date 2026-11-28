import {
  Component,
  Injector,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { announcePolitely } from '../ui/atoms/announce';
import { DescriptionField } from './description-field';
import { EditorFoot } from './editor-foot';

const RESTORED = $localize`Restored what you were writing.`;
const OVER_LIMIT = $localize`Not sent: a comment has at most 50,000 characters.`;
const PLACEHOLDER = $localize`Write a comment`;
const LIMIT = 50_000;
const WRITTEN = /\S/;

/** Where a comment is written (comments design "The composer" and "Editing in place"; plan Task 3.5): the description editor in the `comment` look over the description card's foot, one place for the composer and the in-place edit so the two look and behave alike, and like the description (one look of the editor everywhere: toolbar on top, no frame, the caret alone). Ctrl/⌘+Enter acts as the action does; Escape asks to close keeping the draft (`escaped`, what was typed last written first) and Cancel to throw it away (issue preview design, "Drafts"; the link popover takes its own Escape first); the action is unavailable while the text is blank or past 50,000 characters, and Ctrl/⌘+Enter past the limit says why, once. A restored draft is said once aloud, here, so the page does not say it too. Read-only, the text stays to read and select, with Close only. Sends nothing itself. */
@Component({
  selector: 'app-comment-form',
  imports: [DescriptionField, EditorFoot],
  template: `
    <app-description-field
      #field
      look="comment"
      [label]="label()"
      [placeholder]="placeholder"
      [readOnly]="readOnly()"
      [locked]="busy()"
      [(value)]="value"
      (commit)="commit()"
      (escaped)="escape()"
    />
    <app-editor-foot
      [length]="value().length"
      [limit]="limit"
      [restored]="restored()"
      [status]="status()"
      [action]="action()"
      [busyLabel]="busyLabel()"
      [busy]="busy()"
      [blank]="blank()"
      [readOnly]="readOnly()"
      (act)="commit()"
      (cancelled)="cancelled.emit()"
    />
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    /* The composer's opening lets the foot in last (comment-composer.ts sets it); an edit in place has none. */
    app-editor-foot {
      animation: var(--editor-foot-enter, none);
    }
  `,
})
export class CommentForm {
  readonly value = model.required<string>();
  /** The field's name: "Comment", "Edit comment". */
  readonly label = input.required<string>();
  /** "Comment", "Save". */
  readonly action = input.required<string>();
  /** "Sending the comment…", "Saving the comment…". */
  readonly busyLabel = input.required<string>();
  readonly busy = input(false);
  readonly restored = input(false);
  /** A refusal's line in the foot (the `id_conflict`, `too_large` and conflict lines). */
  readonly status = input<string | null>(null);
  readonly readOnly = input(false);
  readonly act = output();
  /** Cancel, or Close when read-only (named as the house names it: `cancel` is a DOM event). */
  readonly cancelled = output();
  /** Escape: close, keeping the draft. */
  readonly escaped = output();
  protected readonly placeholder = PLACEHOLDER;
  protected readonly limit = LIMIT;
  private readonly field = viewChild.required<DescriptionField>('field');
  private readonly injector = inject(Injector);

  constructor() {
    effect(() => {
      if (this.restored())
        untracked(() => announcePolitely(this.injector, RESTORED, () => this.restored()));
    });
  }

  /** The caret at the end of the text: the loaded editor puts it there itself; the plain text area, while the chunk loads, is told to. Called once the form is drawn (the page's `refocusAfterRender`). */
  focusEnd(): void {
    this.field().focus();
    const plain = document.activeElement;
    if (plain instanceof HTMLTextAreaElement)
      plain.setSelectionRange(plain.value.length, plain.value.length);
  }

  protected escape(): void {
    this.field().flush();
    this.escaped.emit();
  }

  protected blank(): boolean {
    return !WRITTEN.test(this.value());
  }

  /** The action, from its button or Ctrl/⌘+Enter: what was typed last is written first. Nothing while busy, read-only, blank or over the limit, which Ctrl/⌘+Enter says. */
  protected commit(): void {
    if (this.readOnly() || this.busy()) return;
    this.field().flush();
    if (this.value().length > LIMIT) {
      announcePolitely(this.injector, OVER_LIMIT, () => !this.readOnly());
      return;
    }
    if (this.blank()) return;
    this.act.emit();
  }
}
