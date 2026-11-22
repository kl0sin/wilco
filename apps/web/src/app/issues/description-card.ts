import {
  Component,
  ElementRef,
  Injector,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { MarkdownView } from './markdown-view';

const RESTORED = $localize`Restored what you were writing.`;

/** The description (issue-c frames 01, 16, 17 and 18): a page card (`.wl-card`) headed "Description" with its Markdown, "No description." when empty, and for a person who may edit it a quiet Edit that opens a text area with Save and Cancel. A draft that came back from storage says so beside the actions, once aloud. An editor left open for a person who may no longer edit (a 403 for the role) stays read-only with Close only, so what was typed can be copied. Sends nothing itself. */
@Component({
  selector: 'app-description-card',
  imports: [ButtonDirective, Icon, InputDirective, MarkdownView],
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
            (click)="edit.emit()"
          >
            <app-icon name="pen" [size]="12" /><ng-container i18n>Edit</ng-container>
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
            <button
              type="button"
              appButton="ink"
              size="md"
              [busy]="saving()"
              busyLabel="Saving the description…"
              i18n-busyLabel
              (click)="save.emit()"
              i18n
            >
              Save
            </button>
            <button type="button" appButton="line" size="md" (click)="closeEditor.emit()" i18n>
              Cancel
            </button>
          } @else {
            <button type="button" appButton="line" size="md" (click)="closeEditor.emit()" i18n>
              Close
            </button>
          }
          @if (restored()) {
            <span class="restored"><app-icon name="clock" [size]="12" />{{ restoredText }}</span>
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
      margin-inline-end: calc(-1 * var(--space-10));
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .edit:hover,
    .edit:focus-visible {
      color: var(--text);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12);
      margin-block-start: var(--space-14);
    }
    .restored {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-start: auto;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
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
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');

  constructor() {
    const injector = inject(Injector);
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
    this.field()?.nativeElement.focus();
  }
}
