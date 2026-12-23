import { Component, ElementRef, computed, effect, inject, type Signal } from '@angular/core';
import { sizeWords, type AttachmentLook } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { AttachmentsStore } from './attachments.store';
import { FileGlyph } from './file-glyph';
import { Enter } from '../ui/atoms/enter-leave';

interface Row {
  id: string;
  name: string;
  look: AttachmentLook;
  size: number;
  progress: Signal<number> | null;
  /** "×" stands: on a file kept till Create, and on one going up while its bytes still go out (a comment's, being held, stops at any point); on a stored file only in a comment, which can still leave it out. */
  removable: boolean;
}

/** The files a draft carries as rows (attachments design, "A comment with files" and "Files outside the text"): under the text of a comment being written or of the New issue dialog's description, each with its glyph, its whole name (wrapped, never cut), its size ("Uploading" with its bar while it goes; a file kept till Create shows its size) and "×" ("Remove sizes.csv"), which stops an upload or leaves the file out. In the New issue dialog a file whose bytes are all out is the new issue's already: its row loses "×" (and shows its size once it lands), its column kept so nothing moves (the strip's rows trade "×" for their menu the same way). A picture is in the text instead. */
@Component({
  selector: 'app-composer-files',
  imports: [Enter, ButtonDirective, FileGlyph, Icon],
  template: `
    @if (rows().length) {
      <ul aria-label="Files" i18n-aria-label>
        @for (row of rows(); track row.id) {
          <li [appEnter]="'wl-enter'" [class.up]="!!row.progress" [attr.data-id]="row.id">
            <app-file-glyph class="look" [name]="row.look" />
            <span class="name">{{ row.name }}</span>
            <span class="size">
              @if (row.progress) {
                <ng-container i18n>Uploading</ng-container>
              } @else {
                {{ size(row.size) }}
              }
            </span>
            @if (row.removable) {
              <button
                type="button"
                appButton="ghost"
                size="sm"
                [attr.aria-label]="removeLabel(row.name)"
                (click)="remove(row.id)"
              >
                <app-icon name="close" [size]="10" />
              </button>
            }
            @if (row.progress; as progress) {
              <span class="bar" [style.--p]="progress()"></span>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      --row-h: 32px;
      --hair: 1px;
      display: block;
    }
    ul {
      list-style: none;
      margin: var(--space-4) calc(-1 * var(--space-8)) 0;
      padding: 0;
    }
    li {
      position: relative;
      display: grid;
      grid-template-columns: var(--space-16) minmax(0, 1fr) auto var(--control-sm);
      column-gap: var(--space-10);
      align-items: center;
      min-block-size: var(--row-h);
      /* Room under a wrapped name's last line for the bar; "×" gives it back, so a one-line row stays 32 px. */
      padding: var(--space-4) 0 var(--space-4) var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    li > button {
      margin-block: calc(-1 * var(--space-2));
    }
    .look,
    .size {
      color: var(--text3);
    }
    .up .size {
      color: var(--text2);
    }
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
      color: var(--text);
    }
    .bar {
      position: absolute;
      inset-inline: var(--space-32) var(--space-8);
      inset-block-end: var(--hair);
      block-size: var(--space-2);
      background: var(--accent);
      transform: scaleX(var(--p, 0));
      transform-origin: 0 50%;
      transition: transform var(--dur-base) var(--curve-out);
    }
  `,
})
export class ComposerFiles {
  private readonly files = inject(AttachmentsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly rows = computed(() =>
    this.files.composerIds().flatMap((id): Row[] => {
      const upload = this.files.uploads().find((each) => each.id === id);
      if (upload)
        return [
          {
            id,
            name: upload.name,
            look: upload.look,
            size: upload.size,
            progress: upload.kept() ? null : upload.progress,
            // In New issue a file whose bytes are all out is stored all the same, so it is left to finish, as Escape leaves it.
            removable: !this.files.keepUnsent || upload.kept() || upload.progress() < 1,
          },
        ];
      const file = this.files.items().find((each) => each.id === id);
      return file
        ? [
            {
              id,
              name: file.name,
              look: file.look,
              size: file.size,
              progress: null,
              removable: !this.files.keepUnsent,
            },
          ]
        : [];
    }),
  );

  protected size(bytes: number): string {
    return sizeWords(bytes);
  }

  protected removeLabel(name: string): string {
    return $localize`Remove ${name}:name:`;
  }

  constructor() {
    // A "×" that goes while it holds focus (in New issue, once its file's bytes are all out) hands focus on first. A component's effect runs before its rows are drawn again, while that button still stands.
    effect(() => {
      const rows = this.rows();
      const focused = this.host.ownerDocument.activeElement;
      const id = this.host.contains(focused) ? focused?.closest('li')?.dataset['id'] : undefined;
      if (id && !rows.some((row) => row.id === id && row.removable)) this.handOn(id);
    });
  }

  /** "×": an upload stops, a file kept till Create is left out; a stored file is left out of the comment (held, it is swept a day later). */
  protected remove(id: string): void {
    this.handOn(id);
    this.files.stop(id);
    this.files.composerIds.update((ids) => ids.filter((each) => each !== id));
  }

  /** Focus goes on before the "×" of `id` goes: to the next row's "×" still standing (else the one before), else the draft's text in view (the editor, or its Markdown source; never Title), so it never falls to the page. A row already being removed is out of `rows()` at once, so two quick "×" never hand focus to a dying one. */
  private handOn(id: string): void {
    const rows = this.rows().filter((row) => row.removable || row.id === id);
    const at = rows.findIndex((row) => row.id === id);
    const next = rows[at + 1] ?? rows[at - 1];
    const draft = this.host.closest('app-comment-form, app-new-issue-dialog');
    (
      (next && this.host.querySelector<HTMLElement>(`li[data-id="${next.id}"] button`)) ||
      draft?.querySelector<HTMLElement>(':not([hidden]) > .ProseMirror, textarea:not(.title)')
    )?.focus();
  }
}
