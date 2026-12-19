import {
  Component,
  ElementRef,
  computed,
  Injector,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { ATTACHMENT_ACCEPT } from '@wilco/contracts';
import { AttachmentsStore, UPLOADING_FOOT } from '../attachments/attachments.store';
import { FileGlyph } from '../attachments/file-glyph';
import { FileStrip } from '../attachments/file-strip';
import { glideBelow } from '../attachments/glide';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';
import { DescriptionField } from './description-field';
import { EditorFoot } from './editor-foot';
import { MarkdownView } from './markdown-view';
import { ID_PREFIX } from './id-prefix';
import { opensOnKey } from './new-issue';

const RESTORED = $localize`Restored what you were writing.`;
const OVER_LIMIT = $localize`Not saved: a description has at most 50,000 characters.`;
const SAVE = $localize`Save`;
const SAVING = $localize`Saving the description…`;

/** The description (issue-c frames 01, 16, 17 and 18): a page card (`.wl-card`) headed "Description" with its Markdown, "No description." when empty, and for a person who may edit it a quiet Edit (or E) that opens the description editor (`DescriptionField`, design 2026-11-24) with Cancel and Save (or Ctrl/⌘+Enter). Escape closes the editor and asks the page to keep the draft, Cancel to throw it away (issue preview design, "What changes on the issue page"); while a draft Escape closed waits, "Draft kept" stands beside Edit, as text with the restored line's clock. A count in the last tenth before the 50,000-character limit, past which Save is unavailable. A draft that came back from storage says so beside the actions, once aloud. An editor left open for a person who may no longer edit (a 403 for the role) stays read-only with Close only, so what was typed can be copied. Sends nothing itself. */
@Component({
  selector: 'app-description-card',
  imports: [
    ButtonDirective,
    DescriptionField,
    EditorFoot,
    FileGlyph,
    FileStrip,
    Icon,
    KeyCap,
    LinkDirective,
    MarkdownView,
  ],
  host: { '(document:keydown)': 'shortcut($event)' },
  template: `
    <section class="wl-card">
      <div class="head">
        @if (heading(); as words) {
          <h2>{{ words }}</h2>
        } @else {
          <h2 i18n>Description</h2>
        }
        @if (canEdit() && !editing()) {
          @if (files) {
            <!-- Attach a file (attachments design, take B): the system's picker; no key of its own. -->
            <button
              type="button"
              class="edit attach"
              appButton="ghost"
              size="sm"
              (click)="picker.click()"
            >
              <app-file-glyph name="clip" [size]="14" /><ng-container i18n
                >Attach a file</ng-container
              >
            </button>
            <input
              #picker
              type="file"
              class="tw:sr-only"
              tabindex="-1"
              aria-hidden="true"
              multiple
              [accept]="accept"
              (change)="picked(picker)"
            />
          }
          @if (customer() === null) {
            @if (kept()) {
              <span class="kept" [class.titled]="!!heading()"
                ><app-icon name="clock" [size]="12" /><span class="kept-words" i18n
                  >Draft kept</span
                ></span
              >
            }
            <button
              #editButton
              [id]="ids() + 'description-edit'"
              type="button"
              class="edit"
              appButton="ghost"
              size="sm"
              aria-label="Edit description"
              i18n-aria-label
              [attr.aria-keyshortcuts]="'E'"
              (click)="edit.emit()"
            >
              <app-icon name="pen" [size]="12" /><ng-container i18n>Edit</ng-container>
            </button>
            <!-- Beside Edit, not in it: inside, its letter would be part of the words a speech user says, which the name "Edit description" does not hold (WCAG 2.5.3). -->
            <app-key-cap class="edit-key" [key]="'E'" />
          }
        }
      </div>
      @if (editing()) {
        @if (hint(); as words) {
          <p class="hint">{{ words }}</p>
        }
        <app-description-field
          #field
          [value]="draft()"
          [readOnly]="!canEdit()"
          [leadLine]="leadLine()"
          [files]="files ? 'description' : null"
          (valueChange)="typed.emit($event)"
          (commit)="commit()"
          (escaped)="escape()"
        />
        <!-- Someone changed the description while it is written here (live updates design, "Conflicts"): a polite status above Save, there before it speaks. -->
        <p class="note" role="status">{{ note() }}</p>
        <app-editor-foot
          [length]="draft().length"
          [restored]="restored()"
          [status]="footLine()"
          [action]="saveText"
          [busyLabel]="savingText"
          [busy]="saving()"
          [readOnly]="!canEdit()"
          (act)="commit()"
          (cancelled)="closeEditor.emit()"
        />
      } @else if (shown() ?? description(); as source) {
        <app-markdown [source]="source" [outside]="customer() !== null" />
      } @else {
        <!-- A release's card puts its own empty state here ("No description yet." and "Draft from the issues"). -->
        <ng-content select="[empty]"><p class="none" i18n>No description.</p></ng-content>
      }
      @if (customer() !== null && !editing()) {
        <!-- A customer's request (Customer Service design): the title and description are the customer's words; the portal shows them. -->
        <p class="note locked">
          <app-icon name="lock" [size]="12" />
          @if (canEdit()) {
            <!-- The team's own work one click away (team review I5): New issue, created blocking this request. -->
            <span i18n
              >The customer wrote this.
              <button #linkNew type="button" appLink (click)="newLinked.emit(linkNew)">
                Link a new issue</button
              >&ngsp;for the team’s own work.</span
            >
          } @else {
            <span i18n>The customer wrote this. Link a new issue for the team’s own work.</span>
          }
        </p>
      }
      @if (files && (files.tiles().length || files.rows().length || files.issueUploads().length)) {
        <app-file-strip [customer]="customer()" />
      }
    </section>
  `,
  styles: `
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
    :host {
      display: block;
      min-inline-size: 0;
    }
    section {
      --description-pad-end: 22px; /* the card's foot, as drawn (frame 17) */
      padding: var(--space-18) var(--space-24) var(--description-pad-end);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-12);
      min-block-size: var(--control-sm);
      margin-block-end: var(--space-8);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
    }
    /* Edit, quiet until it is pointed at: the ghost button takes its type and colour from here; its padding hangs past the card's text edge, so the word lines up with it. */
    .edit {
      --button-pad: var(--space-10);
      --button-gap: var(--space-6);
      margin-inline: auto calc(-1 * var(--space-6));
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    /* Attach a file beside Edit: Attach takes the push to the end, Edit follows it. */
    .attach {
      margin-inline-end: var(--space-6);
    }
    .attach + input + :is(.kept, .edit) {
      margin-inline-start: 0;
    }
    .edit:hover,
    .edit:focus-visible {
      color: var(--text);
    }
    /* Its ring inside its own box: the E cap stands at its edge, where a ring drawn outside would run over it (review 5, point 1). */
    .edit:focus-visible {
      outline-offset: var(--focus-offset-inset);
    }
    .edit-key {
      margin-inline-start: calc(-1 * var(--space-6));
    }
    /* "Draft kept": the restored line's look (editor-foot.ts), plain text beside Edit; Edit's own push to the end moves to it. */
    .kept {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-start: auto;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      white-space: nowrap;
    }
    .kept + .edit {
      margin-inline-start: 0;
    }
    /* The lock line takes the push to the end; Attach, Draft kept and Edit follow it. */
    .locked {
      display: flex;
      align-items: baseline;
      gap: var(--space-6);
    }
    .locked app-icon {
      flex: none;
      color: var(--text3);
    }
    /* An idea's long heading leaves no room beside Edit under 640: the clock stands in E's cap's own box, the cap hidden meanwhile (Edit keeps its shortcut in aria-keyshortcuts), and its words are kept for screen readers only, so the heading, Edit and the card stay exactly where they were (review 1 of the issue preview's delivery 1). */
    .kept-words {
      --kept-words: 1px;
    }
    .none,
    .hint {
      margin: 0;
      color: var(--text3);
    }
    .hint {
      margin-block-end: var(--space-8);
      font-size: var(--fs-small);
    }
    @media (width < 640px) {
      section {
        --description-pad-end: 18px;
        padding-inline: var(--space-16);
        padding-block-start: var(--space-16);
      }
      .head:has(.titled) {
        position: relative;
      }
      .titled {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        justify-content: center;
        inline-size: var(--space-18);
      }
      .titled + .edit {
        margin-inline-start: auto;
      }
      .titled ~ .edit-key {
        visibility: hidden;
      }
      .titled .kept-words {
        position: absolute;
        inline-size: var(--kept-words);
        block-size: var(--kept-words);
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      section {
        --description-pad-end: 18px;
        padding-inline: var(--space-16);
        padding-block-start: var(--space-16);
      }
      .head:has(.titled) {
        position: relative;
      }
      .titled {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        justify-content: center;
        inline-size: var(--space-18);
      }
      .titled + .edit {
        margin-inline-start: auto;
      }
      .titled ~ .edit-key {
        visibility: hidden;
      }
      .titled .kept-words {
        position: absolute;
        inline-size: var(--kept-words);
        block-size: var(--kept-words);
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
})
export class DescriptionCard {
  /** Before each fixed id (`id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly description = input.required<string>();
  readonly canEdit = input(false);
  /** A customer's request: their company's name. The title and description are the customer's words, so there is no Edit, and a line says why; the strip shows the customer's files in a group of their own. Null on any other issue. */
  readonly customer = input<string | null>(null);
  /** An idea's page (ideas design, "Why it matters, and for whom"): the card's heading, the Markdown it shows (the description after its pitch) and the line over the editor, which edits the whole description. Null for an issue's Description. */
  readonly heading = input<string | null>(null);
  readonly shown = input<string | null>(null);
  readonly hint = input<string | null>(null);
  /** A release's hinted first line (the editor's `leadLine`); null on an issue. */
  readonly leadLine = input<string | null>(null);
  readonly editing = input(false);
  readonly draft = input('');
  /** The editor holds a draft that came back from storage (frame 16). */
  readonly restored = input(false);
  /** A draft Escape closed waits for Edit: "Draft kept" beside it. */
  readonly kept = input(false);
  /** The draft's save is on its way: Save is busy (it keeps focus, swallows presses and says "Saving the description…" once the wait lasts). */
  readonly saving = input(false);
  /** Who changed the description while it is written here, in words; null says nothing. */
  readonly note = input<string | null>(null);
  readonly edit = output();
  /** "Link a new issue" under a request's locked text, with the button that opens New issue (focus goes back to it). */
  readonly newLinked = output<HTMLElement>();
  readonly typed = output<string>();
  readonly save = output();
  /** Cancel, or Close when read-only: the page throws the draft away (or keeps it for a person who may no longer save it). */
  readonly closeEditor = output();
  /** Escape in the editor, what was typed last already written: the page closes it keeping the draft. */
  readonly escaped = output();
  /** The issue's files, where its holder provides them (the issue page and its preview; not the styleguide's plain card). */
  protected readonly files = inject(AttachmentsStore, { optional: true });
  protected readonly accept = ATTACHMENT_ACCEPT;
  /** A refusal of a file put in the open editor, or "Uploading…" while Save waits for one. */
  protected readonly footLine = computed(() => {
    const line = this.files?.footLine();
    return line?.target === 'description' ? line.text : null;
  });
  protected readonly saveText = SAVE;
  protected readonly savingText = SAVING;
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<DescriptionField>('field');
  private readonly dialogs = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly limit = 50_000;
  private waiting = false;

  constructor() {
    const injector = this.injector;
    // A file coming or going: the strip's neighbours and the sections below glide (attachments design).
    if (this.files) glideBelow(this.files, this.host, injector);
    // The line is seen beside the actions; the page opened with the editor already there, so it is also said once.
    effect(() => {
      if (this.restored() && this.editing())
        untracked(() =>
          announcePolitely(injector, RESTORED, () => this.restored() && this.editing()),
        );
    });
  }

  /** Focuses Edit, as after the editor closed. */
  focus(): void {
    this.editButton()?.nativeElement.focus();
  }

  focusField(): void {
    this.field()?.focus();
  }

  /** Save, from its button or Ctrl/⌘+Enter in the text: what was typed last is written first. Nothing over the limit. */
  protected async commit(): Promise<void> {
    if (!this.canEdit() || this.saving() || this.waiting) return;
    // A file pasted into the text is still on its way: Save waits for it, saying so in the foot (attachments design, "The address comes first").
    const files = this.files;
    if (files?.uploads().some((each) => each.target === 'description')) {
      this.waiting = true;
      files.footLine.set({ target: 'description', text: UPLOADING_FOOT });
      await files.settled('description');
      this.waiting = false;
      if (files.footLine()?.text === UPLOADING_FOOT) files.footLine.set(null);
      if (!this.editing()) return;
    }
    this.field()?.flush();
    if (this.draft().length > this.limit) {
      // Save is unavailable then; Ctrl/⌘+Enter says why, once.
      announcePolitely(this.injector, OVER_LIMIT, () => this.editing());
      return;
    }
    this.save.emit();
  }

  /** Files chosen with Attach a file go to the issue. */
  protected picked(picker: HTMLInputElement): void {
    this.files?.attach([...(picker.files ?? [])], 'issue');
    picker.value = '';
  }

  protected escape(): void {
    this.field()?.flush();
    this.escaped.emit();
  }

  /** E opens the editor, as Edit does, outside every field, menu and dialog. */
  protected shortcut(event: KeyboardEvent): void {
    if (
      !this.canEdit() ||
      this.customer() !== null ||
      this.editing() ||
      !opensOnKey(event, this.dialogs.openDialogs.length, 'e', this.host)
    )
      return;
    event.preventDefault();
    this.edit.emit();
  }
}
