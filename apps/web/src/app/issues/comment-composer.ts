import { Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { CommentForm } from './comment-form';
import { DESCRIPTION_EDITOR } from './description-field';

const LABEL = $localize`Comment`;
const SEND = $localize`Comment`;
const SENDING = $localize`Sending the comment…`;

/** The first row of the issue's Activity card (comments design "The composer" and "The read-only line"; plan Task 3.6), on the rows' grid and inset so its face and text line up with every row under it, with the rows' hairline below it while the list has a row. Collapsed: the person's face and "Write a comment", an unframed button over the body and time columns, quiet until pointed at or focused; pointing at it or focusing it starts the editor's chunk, and only opening it mounts the editor, so reading an issue never loads it. Opened: `CommentForm` with Comment and its key cap. For a person who may not comment, while it is closed: the lock and one quiet line saying why. An open form stays whatever the role turns to (plan decision 27): the page passes `readOnly`, and only Close lets the line show. Sends nothing itself. */
@Component({
  selector: 'app-comment-composer',
  imports: [CommentForm, Face, Icon],
  host: { '[class.divided]': 'rows()' },
  template: `
    @if (open()) {
      <span class="face"><app-face [person]="person()" [size]="24" decorative /></span>
      <app-comment-form
        #form
        class="span"
        [label]="label"
        [action]="sendText"
        [busyLabel]="sendingText"
        [value]="draft()"
        [busy]="sending()"
        [restored]="restored()"
        [status]="status()"
        [readOnly]="readOnly()"
        (valueChange)="typed.emit($event)"
        (act)="send.emit()"
        (cancelled)="cancelled.emit()"
      />
    } @else if (may() === 'write') {
      <span class="face"><app-face [person]="person()" [size]="24" decorative /></span>
      <button
        #write
        type="button"
        class="write span"
        (pointerenter)="preload()"
        (focus)="preload()"
        (click)="opened.emit()"
        i18n
      >
        Write a comment
      </button>
    } @else {
      <span class="lock"><app-icon name="lock" [size]="16" /></span>
      <p class="read-only span">{{ line() }}</p>
    }
  `,
  styles: `
    /* A row of the list's grid (ui/molecules/entries.css), above the list: the face column, then the body and time columns as one. The inset is the card's; the fallbacks hold on a card with no list yet. */
    :host {
      position: relative;
      display: grid;
      grid-template-columns: var(--space-24) minmax(0, 1fr) auto;
      column-gap: var(--space-12);
      padding: var(--space-14) var(--entries-inset, var(--space-20));
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    :host(.divided)::after {
      --composer-rule: 1px; /* the rows' hairline (entries.css) */
      content: '';
      position: absolute;
      inset-block-end: 0;
      inset-inline: var(--entries-inset, var(--space-20));
      block-size: var(--composer-rule);
      background: var(--hairline2);
    }
    .span {
      grid-column: 2 / -1;
      min-inline-size: 0;
    }
    /* The face as a comment row draws it. */
    .face {
      display: flex;
      align-self: start;
      inline-size: max-content;
      margin-block-start: calc(-1 * var(--space-2));
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge);
    }
    /* No fill and no ring at rest: the words alone, 24 px tall to the pointer in the 20 px line; its padding hangs past the text's edge, so the words line up with the rows and the focus ring does not touch them. */
    .write {
      display: block;
      padding: var(--space-2) var(--space-6);
      margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-6));
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      font: inherit;
      color: var(--text3);
      text-align: start;
      cursor: text;
      transition: color var(--dur-fast) var(--curve-out);
    }
    .write:hover {
      color: var(--text2);
    }
    /* The lock and the line centred on each other in the row's 20 px line. */
    .lock {
      display: flex;
      align-self: center;
      justify-content: center;
      color: var(--text3);
    }
    .read-only {
      align-self: center;
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    @media (width < 640px) {
      :host {
        grid-template-columns: var(--space-24) minmax(0, 1fr);
        padding-inline: var(--entries-inset, var(--space-16));
      }
      :host(.divided)::after {
        inset-inline: var(--entries-inset, var(--space-16));
      }
    }
  `,
})
export class CommentComposer {
  readonly person = input.required<PersonRef>();
  /** May this person comment, and if not, why (a Viewer, an archived project). */
  readonly may = input.required<'write' | 'viewer' | 'archived'>();
  readonly projectName = input.required<string>();
  readonly open = input(false);
  readonly draft = input('');
  readonly restored = input(false);
  readonly sending = input(false);
  readonly status = input<string | null>(null);
  readonly readOnly = input(false);
  /** The list below has a row: the hairline under the composer shows. */
  readonly rows = input(false);
  readonly opened = output();
  readonly typed = output<string>();
  readonly send = output();
  /** Cancel, Escape, or Close when read-only. */
  readonly cancelled = output();
  protected readonly label = LABEL;
  protected readonly sendText = SEND;
  protected readonly sendingText = SENDING;
  private readonly load = inject(DESCRIPTION_EDITOR);
  private readonly write = viewChild<ElementRef<HTMLButtonElement>>('write');
  private readonly form = viewChild<CommentForm>('form');
  private preloaded = false;

  /** The collapsed button: after a send or a cancel. */
  focusButton(): void {
    this.write()?.nativeElement.focus();
  }

  /** The caret at the end of the opened form's text. */
  focusForm(): void {
    this.form()?.focusEnd();
  }

  protected line(): string {
    const project = this.projectName();
    return this.may() === 'archived'
      ? $localize`${project}:project: is archived. Its comments can be read, not changed.`
      : $localize`You can read ${project}:project:. Members can comment.`;
  }

  /** Starts the editor's chunk while the person reaches for the button, as the command menu's field does; a failure is the field's to show once it is opened. */
  protected preload(): void {
    if (this.preloaded) return;
    this.preloaded = true;
    this.load().catch(() => undefined);
  }
}
