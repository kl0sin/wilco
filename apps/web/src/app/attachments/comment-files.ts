import { Component, computed, inject, input } from '@angular/core';
import {
  attachmentDownloadPath,
  attachmentIdsIn,
  attachmentThumbPath,
  sizeWords,
  type Attachment,
} from '@wilco/contracts';
import { AttachmentsStore } from './attachments.store';
import { FileGlyph, lookWord } from './file-glyph';

/** A comment's files under its text (attachments design, "A comment with files"): a video as its first frame with the play mark, then one quiet line per file (its glyph, its name, its size), no chip, no box. A picture its text shows is not repeated. A picture, PDF or video opens the viewer; any other file downloads. */
@Component({
  selector: 'app-comment-files',
  imports: [FileGlyph],
  template: `
    @for (file of videos(); track file.id) {
      <button
        type="button"
        class="frame"
        [attr.aria-label]="playLabel(file)"
        (click)="open(file, $event)"
      >
        @if (file.thumb) {
          <img [src]="thumb(file.id)" alt="" />
        } @else {
          <span class="blank"></span>
        }
        <span class="play"><app-file-glyph name="play" [size]="18" /></span>
      </button>
    }
    @for (file of lines(); track file.id) {
      <p class="line">
        <app-file-glyph class="look" [name]="file.look" />
        @if (file.look === 'file') {
          <a class="name" [href]="download(file.id)" download>{{ file.name }}</a>
        } @else {
          <button type="button" class="name" (click)="open(file, $event)">{{ file.name }}</button>
        }
        <span class="size">{{ size(file.size) }}</span>
      </p>
    }
  `,
  styles: `
    :host {
      --frame-h: 240px;
      --play: 44px;
      --line-pad: 24px;
      display: block;
    }
    .frame {
      position: relative;
      display: block;
      max-inline-size: 100%;
      margin: var(--space-8) 0 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      overflow: hidden;
      background: var(--lane);
      box-shadow: var(--ring-hairline);
      cursor: pointer;
    }
    .frame img {
      display: block;
      max-inline-size: 100%;
      max-block-size: var(--frame-h);
    }
    .blank {
      display: block;
      inline-size: calc(var(--frame-h) * 4 / 3);
      max-inline-size: 100%;
      block-size: var(--frame-h);
    }
    .play {
      position: absolute;
      inset-block-start: calc(50% - var(--play) / 2);
      inset-inline-start: calc(50% - var(--play) / 2);
      display: grid;
      place-items: center;
      inline-size: var(--play);
      block-size: var(--play);
      border-radius: var(--radius-round);
      background: var(--play-fill);
      color: var(--on-ink);
      transition: transform var(--dur-fast) var(--curve-out);
    }
    .frame:hover .play {
      transform: scale(1.06);
    }
    .line {
      position: relative;
      margin: var(--space-8) 0 0;
      padding-inline-start: var(--line-pad);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .look {
      position: absolute;
      inset-inline-start: 0;
      inset-block-start: var(--space-2);
      color: var(--text3);
    }
    .name {
      margin-inline-end: var(--space-4);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: var(--text);
      text-align: start;
      overflow-wrap: anywhere;
      text-decoration: underline transparent;
      cursor: pointer;
    }
    .name:hover {
      text-decoration-color: var(--control-ring);
    }
    .size {
      font-size: var(--fs-small);
      color: var(--text3);
      white-space: nowrap;
    }
  `,
})
export class CommentFiles {
  readonly comment = input('');
  readonly body = input('');
  /** These files by id in place of a comment's: a customer's request's own, under its first entry (Customer Service design, "kept as sent"). */
  readonly ids = input<readonly string[] | null>(null);
  private readonly files = inject(AttachmentsStore);
  private readonly carried = computed(() => {
    const ids = this.ids();
    if (ids) return this.files.shown().filter((file) => ids.includes(file.id));
    const inText = new Set(attachmentIdsIn(this.body()));
    return this.files
      .shown()
      .filter((file) => file.commentId === this.comment() && !inText.has(file.id));
  });
  protected readonly videos = computed(() =>
    this.carried().filter((file) => file.look === 'video'),
  );
  protected readonly lines = this.carried;
  protected readonly thumb = attachmentThumbPath;
  protected readonly download = attachmentDownloadPath;

  protected size(bytes: number): string {
    return sizeWords(bytes);
  }

  protected playLabel(file: Attachment): string {
    return $localize`Play ${file.name}:name:, ${lookWord(file.look)}:kind:, ${sizeWords(file.size)}:size:`;
  }

  protected open(file: Attachment, event: Event): void {
    this.files.viewing.set({ id: file.id, opener: event.currentTarget as HTMLElement });
  }
}
