import { Clipboard } from '@angular/cdk/clipboard';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '../ui/format/date';
import { Component, ElementRef, inject, input, model, output, viewChild } from '@angular/core';
import type { Comment } from '@wilco/contracts';
import { AttachmentsStore } from '../attachments/attachments.store';
import { CommentFiles } from '../attachments/comment-files';
import { releaseWords } from '../session/for-you-words';
import { ButtonDirective } from '../ui/atoms/button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { CommentForm } from './comment-form';
import { MarkdownView } from './markdown-view';
import { VIA } from './via';

const EDIT_LABEL = $localize`Edit comment`;
const SAVE = $localize`Save`;
const SAVING = $localize`Saving the comment…`;

/** One comment in the issue's stream (comments design "The two kinds of row, side by side" and "The deleted line"; plan Task 2.5): the `li` itself of the one `ol.wl-entries`, so the shared grid holds. The author's face; "Anna K. commented" and the channel, as a change row words them; one third cell holding "⋯", the edited mark and the time as a link to the comment; the body through the description's read view (`app-markdown`, the one Markdown path) under the first line, across the body and time columns. A deleted comment is a quiet line with no body and no "⋯", at the comment's own time; its body is never rendered, whatever the answer held. "⋯" shows on hover, focus within and touch, and holds Edit (the writer), Copy link and Delete… (the writer or an Admin) in the prototype's order. While a draft its edit's Escape closed waits, "Draft kept" stands in the third cell after "⋯" (which holds Edit), before the edited mark and the time, as text with the restored line's clock, taking no height of its own (issue preview design, "Drafts"; review 1 of its delivery 1). While it is being edited the body is replaced in place by `CommentForm` (Escape closes it keeping the draft, Cancel throws it away), "⋯" is hidden, and the face, first line and time stay; the form stays until it is closed, even when the comment was deleted meanwhile or the right to edit is lost, and never mounts the body's Markdown. */
@Component({
  // An attribute component on the `li`, so the row stays a direct child of `ol.wl-entries` and the shared grid holds (comments plan Task 2.5).
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appCommentEntry]',
  imports: [
    DatePipe,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    CustomerFace,
    Face,
    Icon,
    MenuHeld,
    MenuItem,
    MenuPanel,
    MarkdownView,
    CommentForm,
    CommentFiles,
    LinkDirective,
  ],
  host: {
    '[attr.id]': "'comment-' + comment().id",
    tabindex: '-1',
    '[class.deleted]': '!!comment().deleted && !editing()',
  },
  template: `
    @let shown = comment();
    @let at = shown.occurredAt | date: 'EEE d MMM, HH:mm';
    @if (editing() ? null : shown.deleted; as gone) {
      @let own = gone.by.id === shown.author.id;
      @let deletedAt = gone.at | date: 'EEE d MMM, HH:mm';
      <span class="face quiet"><app-face [person]="gone.by" [size]="24" decorative /></span>
      <div class="body">
        <p class="first">
          <b class="who">{{ gone.by.name }}</b>&ngsp;
          @if (own) {
            <span class="line" i18n>deleted a comment</span>
          } @else {
            <span class="line" i18n>deleted {{ shown.author.name }}'s comment</span>
          }
          @if (gone.clientName; as name) {
            <span class="via" i18n
              >&nbsp;{{ via[gone.via] }} · <span class="client">{{ name }}</span></span
            >
          } @else {
            <span class="via">&nbsp;{{ via[gone.via] }}</span>
          }
        </p>
      </div>
      @let deletedWords = deletedLabel(deletedAt ?? '');
      <time [attr.datetime]="shown.occurredAt" [title]="deletedWords"
        ><span aria-hidden="true">{{ at }}</span
        ><span class="tw:sr-only">{{ deletedWords }}</span></time
      >
    } @else {
      <span class="face">
        @if (shown.customer) {
          <app-customer-face [name]="shown.author.name" [size]="24" />
        } @else {
          <app-face [person]="shown.author" [size]="24" decorative />
        }
      </span>
      <div class="body">
        <p class="first">
          <b class="who">{{ shown.author.name }}</b>&ngsp;
          @if (shown.customer; as customer) {
            <!-- A customer's comment (Customer Service design): their company, and it reached the team through the portal. -->
            <span class="line" i18n>· {{ customer.company }} wrote in the portal</span>
          } @else if (shown.visibility === 'public') {
            <span class="line" i18n>replied to the customer</span>
          } @else {
            <span class="line" i18n>commented</span>
          }
          @if (shown.visibility === 'public' || shown.customer) {
            &ngsp;<span class="sees"
              ><app-icon name="eye" [size]="12" /><ng-container i18n
                >The customer sees this</ng-container
              ></span
            >
          }
          @if (shown.customer) {
            <!-- The portal's channel is said by the line itself. -->
          } @else if (shown.clientName; as name) {
            <span class="via" i18n
              >&nbsp;{{ via[shown.via] }} · <span class="client">{{ name }}</span></span
            >
          } @else {
            <span class="via">&nbsp;{{ via[shown.via] }}</span>
          }
        </p>
      </div>
      <span class="meta">
        @if (hasMenu() && !editing()) {
          <button
            #more
            type="button"
            class="more"
            appButton="ghost"
            size="sm"
            [cdkMenuTriggerFor]="menu"
            [cdkMenuPosition]="positions"
            [appMenuHeld]="deleting()"
            [unavailable]="deleting()"
            [attr.aria-label]="actions(shown.author.name, at ?? '')"
          >
            <app-icon name="more" />
          </button>
        }
        @if (editKept() && !editing()) {
          <span class="kept"
            ><app-icon name="clock" [size]="12" /><ng-container i18n>Draft kept</ng-container></span
          >
        }
        @if (shown.editedAt; as edited) {
          @let editedWords = editedLabel((edited | date: 'EEE d MMM, HH:mm') ?? '');
          <span class="edited" [title]="editedWords"
            ><span aria-hidden="true" i18n>edited</span
            ><span class="tw:sr-only">{{ editedWords }}</span></span
          >
        }
        <a
          class="when"
          [href]="link()"
          title="Link to this comment"
          i18n-title
          (click)="open($event)"
          ><time [attr.datetime]="shown.occurredAt">{{ at }}</time></a
        >
      </span>
      @if (editing()) {
        <!-- In place of the body, whatever the comment has become meanwhile (plan decision 27): never its Markdown, only what was typed. -->
        <app-comment-form
          #form
          class="text"
          [label]="editLabel"
          [action]="saveText"
          [busyLabel]="savingText"
          [(value)]="editText"
          [busy]="editBusy()"
          [restored]="editRestored()"
          [status]="editStatus()"
          [readOnly]="editReadOnly()"
          [target]="'edit'"
          (act)="editSave.emit()"
          (cancelled)="editCancel.emit()"
          (escaped)="editEscape.emit()"
        />
      } @else {
        @if (shown.customer) {
          <!-- A customer's text as they wrote it, never read as Markdown: what looks like a mention or a link stays text. -->
          <p class="text plain">{{ shown.body }}</p>
        } @else {
          <app-markdown class="text" [source]="shown.body" />
        }
        @if (files?.carries(shown.id)) {
          <app-comment-files class="text files" [comment]="shown.id" [body]="shown.body" />
        }
        @if (waiting()) {
          <!-- Its mention of the person still waits (For you design, "Which mentions wait"): the quiet release, text and not a pill, beside the comment that asked. -->
          <button
            type="button"
            appLink
            class="answer"
            [attr.aria-keyshortcuts]="xKey"
            (click)="nothingToAnswer.emit(shown.id)"
          >
            {{ nothing }}
          </button>
        }
      }
    }

    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        @if (mayEdit()) {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            [cdkMenuItemDisabled]="editLocked()"
            (cdkMenuItemTriggered)="edit.emit(comment().id)"
            i18n
          >
            Edit
          </button>
        }
        <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="copy()" i18n>
          Copy link
        </button>
        @if (mayDelete()) {
          <div class="separator" role="separator"></div>
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            tone="danger"
            (cdkMenuItemTriggered)="remove.emit(comment().id)"
            i18n
          >
            Delete…
          </button>
        }
      </div>
    </ng-template>
  `,
  styles: `
    /* The row, its divider, the time's look and the third cell's place are the shared .wl-entries (ui/molecules/entries.css); the face, the first line and the channel restate the change row's (activity-list.ts), which its encapsulated styles keep to itself. */
    .face {
      display: flex;
      align-self: start;
      inline-size: max-content;
      margin-block-start: calc(-1 * var(--space-2));
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge);
    }
    .body {
      min-inline-size: 0;
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .first {
      margin: 0;
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .sees {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      margin-inline-start: var(--space-8);
      font-size: var(--fs-caption);
      font-weight: var(--fw-semibold);
      color: var(--text);
      white-space: nowrap;
    }
    .sees app-icon {
      color: var(--text2);
    }
    .plain {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .via {
      margin-inline-start: var(--space-4);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    /* "⋯", "edited" and the time on one line ending at the cell's end; the 28 px button sits in the first line's 20 by its negative margins, so the time stands where a change row's does. */
    .meta {
      display: inline-flex;
      align-items: center;
      justify-content: end;
      gap: var(--space-8);
      padding-block-start: 0;
    }
    .more {
      margin-block: calc(-1 * var(--space-4));
      opacity: 0;
    }
    /* It fades in under the pointer; on keyboard focus it is there at once, so its ring shows. */
    :host(:hover) .more {
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    :host(:hover) .more,
    :host(:focus-within) .more,
    .more[aria-expanded='true'] {
      opacity: 1;
    }
    .edited {
      font-size: var(--fs-caption);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
    }
    /* 24 px tall to the pointer (the target size), drawn in the 16 px line. */
    .when {
      display: flex;
      padding-block: var(--space-4);
      margin-block: calc(-1 * var(--space-4));
      color: var(--text3);
      text-decoration: none;
      border-radius: var(--radius-sm);
    }
    .when:hover {
      text-decoration: underline;
    }
    /* The body on the card's surface, from 6 under the first line, over the body and time columns, so a long comment takes the card's measure. */
    .text {
      display: block;
      grid-column: 2 / -1;
      min-inline-size: 0;
      margin-block-start: var(--space-6);
    }
    .files {
      margin-block-start: 0;
    }
    .answer {
      grid-column: 2 / -1;
      justify-self: start;
      margin-block-start: var(--space-4);
      color: var(--text2);
    }
    /* "Draft kept" in the third cell, the restored line's look (editor-foot.ts) in the time's 16 px line, so the row does not grow. */
    .kept {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-caption);
      color: var(--text2);
      white-space: nowrap;
    }
    /* The deleted line is quiet: the sentence in the faint ink, the name a step up, the face at half strength. */
    :host(.deleted) .body {
      color: var(--text3);
    }
    :host(.deleted) .who {
      color: var(--text2);
    }
    .quiet {
      opacity: 0.5;
    }
    /* The user menu's rule between the items and Delete…. */
    .separator {
      --separator-width: 1px;
      block-size: var(--separator-width);
      margin: var(--space-4) var(--space-2);
      background: var(--hairline2);
    }
    @media (pointer: coarse) {
      .more {
        opacity: 1;
      }
    }
    /* Under 640 the time goes under the first line (entries.css); "⋯" is pinned at the row's top end, and the first line leaves it room. */
    @media (width < 640px) {
      .meta {
        justify-content: start;
        padding-block-start: var(--space-6);
      }
      .more {
        position: absolute;
        inset-block-start: var(--space-10);
        inset-inline-end: var(--entries-inset);
        margin: 0;
      }
      :host(:not(.deleted)) .body {
        padding-inline-end: calc(var(--control-sm) + var(--space-8));
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .meta {
        justify-content: start;
        padding-block-start: var(--space-6);
      }
      .more {
        position: absolute;
        inset-block-start: var(--space-10);
        inset-inline-end: var(--entries-inset);
        margin: 0;
      }
      :host(:not(.deleted)) .body {
        padding-inline-end: calc(var(--control-sm) + var(--space-8));
      }
    }
  `,
})
export class CommentEntry {
  readonly comment = input.required<Comment>();
  /** Its mention of the person still waits for their answer (the follow read's `waiting`): "Nothing to answer" is drawn after its body. */
  readonly waiting = input(false);
  /** "Nothing to answer" pressed, with the comment's id. */
  readonly nothingToAnswer = output<string>();
  protected readonly nothing = releaseWords.button;
  protected readonly xKey = 'X';
  /** The absolute address of this comment, for Copy link and the time's href. */
  readonly link = input.required<string>();
  /** The clipboard's answer, for the page's toast. */
  readonly copied = output<boolean>();
  /** A plain left click on the time link, its default prevented (plan decision 25): the page sets the address and lands, so a second click lands again. */
  readonly follow = output<string>();
  /** The "⋯" with its actions is drawn; false where the page draws no menus for this person (an idea's page off the board). */
  readonly hasMenu = input(true);
  /** The menu's items, by the page's rules (plan decision 27): Edit for the writer who may work, Delete… for the writer or a project Admin who may work. */
  readonly mayEdit = input(false);
  readonly mayDelete = input(false);
  /** Another comment is being edited: Edit is shown, unavailable (one edit at a time). */
  readonly editLocked = input(false);
  /** This comment's delete is on its way: "⋯" is held. */
  readonly deleting = input(false);
  /** The form stands in place of the body while true, whatever `mayEdit` and the comment have become (plan decision 27): read-only with Close when `editReadOnly`. */
  readonly editing = input(false);
  readonly editBusy = input(false);
  readonly editStatus = input<string | null>(null);
  readonly editReadOnly = input(false);
  readonly editRestored = input(false);
  /** A draft this comment's edit closed with Escape waits for Edit: "Draft kept" under the body. */
  readonly editKept = input(false);
  /** What is typed in the edit. */
  readonly editText = model('');
  /** Edit or Delete… chosen, with the comment's id. */
  readonly edit = output<string>();
  readonly remove = output<string>();
  readonly editSave = output();
  /** Cancel, or Close when read-only. */
  readonly editCancel = output();
  /** Escape in the edit: close, keeping the draft. */
  readonly editEscape = output();
  protected readonly editLabel = EDIT_LABEL;
  protected readonly saveText = SAVE;
  protected readonly savingText = SAVING;
  private readonly more = viewChild<ElementRef<HTMLButtonElement>>('more');
  private readonly form = viewChild<CommentForm>('form');
  private readonly clipboard = inject(Clipboard);
  protected readonly files = inject(AttachmentsStore, { optional: true });
  protected readonly via = VIA;
  protected readonly positions = MENU_POSITIONS;

  /** After an edit is saved or cancelled, and after a failed delete. */
  focusMore(): void {
    this.more()?.nativeElement.focus();
  }

  /** The caret at the end of the edit's text. */
  focusForm(): void {
    this.form()?.focusEnd();
  }

  protected actions(name: string, time: string): string {
    return $localize`Actions for ${name}:name:'s comment, ${time}:time:`;
  }

  /** Bound as properties, not as i18n attributes with interpolations, whose runtime would enter the main chunk. */
  protected deletedLabel(time: string): string {
    return $localize`deleted ${time}:time:`;
  }

  protected editedLabel(time: string): string {
    return $localize`Edited ${time}:time:`;
  }

  protected open(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.follow.emit(this.comment().id);
  }

  protected copy(): void {
    this.copied.emit(this.clipboard.copy(this.link()));
  }
}
