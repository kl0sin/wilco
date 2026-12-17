import {
  Component,
  Injector,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AttachmentsStore,
  UPLOADING_FOOT,
  type FileTarget,
} from '../attachments/attachments.store';
import { ComposerFiles } from '../attachments/composer-files';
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
  imports: [ComposerFiles, DescriptionField, EditorFoot],
  template: `
    <app-description-field
      #field
      look="comment"
      [label]="label()"
      [placeholder]="placeholderText()"
      [readOnly]="readOnly()"
      [locked]="busy()"
      [files]="files ? target() : null"
      [mentions]="mentions()"
      [(value)]="value"
      (commit)="shortcut() && commit()"
      (escaped)="escape()"
    />
    @if (files && target() === 'comment') {
      <app-composer-files />
    }
    <app-editor-foot
      [length]="value().length"
      [limit]="limit"
      [restored]="restored()"
      [status]="status() ?? footLine() ?? (restored() ? null : note())"
      [action]="action()"
      [busyLabel]="busyLabel()"
      [busy]="busy()"
      [blank]="blank()"
      [readOnly]="readOnly()"
      [tone]="tone()"
      [shortcut]="shortcut()"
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
  /** Where a file put in the text goes: the comment being written (any file but a picture as a row) or a comment's edit (all in the text); null where none goes. */
  readonly target = input<FileTarget | null>(null);
  /** The field's words while empty: "Write a comment", "Write an internal note", "Write a reply to the customer". */
  readonly placeholderText = input(PLACEHOLDER);
  /** A quiet line in the foot when nothing else stands there: "Only the team sees this", "Mentions work in notes only." */
  readonly note = input<string | null>(null);
  /** The action's look (`EditorFoot.tone`). */
  readonly tone = input<'accent' | 'ink'>('accent');
  /** Ctrl/⌘+Enter acts as the action does; off for a reply to a customer. */
  readonly shortcut = input(true);
  /** The @ picker: off in a reply to a customer, which mentions nobody. */
  readonly mentions = input(true);
  readonly act = output();
  /** Cancel, or Close when read-only (named as the house names it: `cancel` is a DOM event). */
  readonly cancelled = output();
  /** Escape: close, keeping the draft. */
  readonly escaped = output();
  protected readonly limit = LIMIT;
  private readonly field = viewChild.required<DescriptionField>('field');
  private readonly injector = inject(Injector);
  protected readonly files = inject(AttachmentsStore, { optional: true });
  /** A refusal of a file put in this text, or "Uploading…" while the action waits for one. */
  protected readonly footLine = computed(() => {
    const line = this.files?.footLine();
    return line && line.target === this.target() ? line.text : null;
  });
  private waiting = false;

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

  /** What is in the editor now goes out as `value` at once, not after the typing rests. */
  flush(): void {
    this.field().flush();
  }

  protected escape(): void {
    this.field().flush();
    this.escaped.emit();
  }

  protected blank(): boolean {
    return !WRITTEN.test(this.value());
  }

  /** The action, from its button or Ctrl/⌘+Enter: what was typed last is written first. Nothing while busy, read-only, blank or over the limit, which Ctrl/⌘+Enter says. */
  protected async commit(): Promise<void> {
    if (this.readOnly() || this.busy() || this.waiting) return;
    // A file put in this text is still on its way: the action waits for it, saying so in the foot (attachments design, "The address comes first").
    const files = this.files;
    const target = this.target();
    if (files && target && files.uploads().some((each) => each.target === target)) {
      this.waiting = true;
      files.footLine.set({ target, text: UPLOADING_FOOT });
      await files.settled(target);
      this.waiting = false;
      if (files.footLine()?.text === UPLOADING_FOOT) files.footLine.set(null);
    }
    this.field().flush();
    if (this.value().length > LIMIT) {
      announcePolitely(this.injector, OVER_LIMIT, () => !this.readOnly());
      return;
    }
    if (this.blank()) return;
    this.act.emit();
  }
}
