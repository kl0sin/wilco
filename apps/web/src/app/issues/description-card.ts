import {
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { ON_MAC, shortcutAria, shortcutCaps } from '../ui/atoms/shortcut';
import { DescriptionField } from './description-field';
import { MarkdownView } from './markdown-view';
import { opensOnKey } from './new-issue';

const RESTORED = $localize`Restored what you were writing.`;
const OVER_LIMIT = $localize`Not saved: a description has at most 50,000 characters.`;

/** The description (issue-c frames 01, 16, 17 and 18): a page card (`.wl-card`) headed "Description" with its Markdown, "No description." when empty, and for a person who may edit it a quiet Edit (or E) that opens the description editor (`DescriptionField`, design 2026-11-24) with Cancel and Save (or Ctrl/⌘+Enter; Escape cancels), and a count in the last tenth before the 50,000-character limit, past which Save is unavailable. A draft that came back from storage says so beside the actions, once aloud. An editor left open for a person who may no longer edit (a 403 for the role) stays read-only with Close only, so what was typed can be copied. Sends nothing itself. */
@Component({
  selector: 'app-description-card',
  imports: [ButtonDirective, DescriptionField, Icon, KeyCap, MarkdownView],
  host: { '(document:keydown)': 'shortcut($event)' },
  template: `
    <section class="wl-card">
      <div class="head">
        <h2 i18n>Description</h2>
        @if (canEdit() && !editing()) {
          <button
            #editButton
            id="description-edit"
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
      </div>
      @if (editing()) {
        <app-description-field
          #field
          [value]="draft()"
          [readOnly]="!canEdit()"
          (valueChange)="typed.emit($event)"
          (commit)="commit()"
          (escaped)="closeEditor.emit()"
        />
        <div class="actions">
          @if (restored()) {
            <span class="restored"><app-icon name="clock" [size]="12" />{{ restoredText }}</span>
          }
          @if (draft().length >= nearLimit) {
            <span class="count" [class.over]="draft().length > limit">{{ count() }}</span>
          }
          @if (canEdit()) {
            <button type="button" appButton="ghost" size="md" (click)="closeEditor.emit()" i18n>
              Cancel
            </button>
            <button
              type="button"
              appButton="accent"
              size="md"
              [busy]="saving()"
              [unavailable]="draft().length > limit"
              busyLabel="Saving the description…"
              i18n-busyLabel
              [attr.aria-keyshortcuts]="saveKeys"
              (click)="commit()"
            >
              <ng-container i18n>Save</ng-container><app-key-cap [key]="saveCap" />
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
        <p class="none" i18n>No description.</p>
      }
    </section>
  `,
  styles: `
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
    .edit:hover,
    .edit:focus-visible {
      color: var(--text);
    }
    .edit-key {
      margin-inline-start: calc(-1 * var(--space-6));
    }
    /* The foot of the editor (prototype.html): the restored line and the count on the left, Cancel and Save on the right. */
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-8) var(--space-12);
      margin-block-start: var(--space-12);
    }
    .actions button {
      gap: var(--space-8);
    }
    .restored {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-end: auto;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .count {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
    }
    .count.over {
      color: var(--danger-text);
    }
    .none {
      margin: 0;
      color: var(--text3);
    }
    @media (width < 640px) {
      section {
        --description-pad-end: 18px;
        padding-inline: var(--space-16);
        padding-block-start: var(--space-16);
      }
    }
  `,
})
export class DescriptionCard {
  readonly description = input.required<string>();
  readonly canEdit = input(false);
  readonly editing = input(false);
  readonly draft = input('');
  /** The editor holds a draft that came back from storage (frame 16). */
  readonly restored = input(false);
  /** The draft's save is on its way: Save is busy (it keeps focus, swallows presses and says "Saving the description…" once the wait lasts). */
  readonly saving = input(false);
  readonly edit = output();
  readonly typed = output<string>();
  readonly save = output();
  readonly closeEditor = output();
  protected readonly restoredText = RESTORED;
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly field = viewChild<DescriptionField>('field');
  private readonly dialogs = inject(Dialog);
  private readonly injector = inject(Injector);
  protected readonly limit = 50_000;
  /** The count shows in the last tenth before the limit. */
  protected readonly nearLimit = 45_000;
  protected readonly count = computed(
    () => `${this.draft().length.toLocaleString('en')} / ${this.limit.toLocaleString('en')}`,
  );
  protected readonly saveKeys = shortcutAria('Mod Enter');
  protected readonly saveCap = shortcutCaps('Mod Enter').join(ON_MAC ? '' : ' ');

  constructor() {
    const injector = this.injector;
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
  protected commit(): void {
    if (!this.canEdit() || this.saving()) return;
    this.field()?.flush();
    if (this.draft().length > this.limit) {
      // Save is unavailable then; Ctrl/⌘+Enter says why, once.
      announcePolitely(this.injector, OVER_LIMIT, () => this.editing());
      return;
    }
    this.save.emit();
  }

  /** E opens the editor, as Edit does, outside every field, menu and dialog. */
  protected shortcut(event: KeyboardEvent): void {
    if (
      !this.canEdit() ||
      this.editing() ||
      !opensOnKey(event, this.dialogs.openDialogs.length, 'e')
    )
      return;
    event.preventDefault();
    this.edit.emit();
  }
}
