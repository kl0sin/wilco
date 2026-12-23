import { Component, effect, inject, input, signal } from '@angular/core';
import type { Attachment } from '@wilco/contracts';
import { AttachmentsStore, type Upload } from '../attachments/attachments.store';
import { DropVeil } from '../attachments/drop-veil';
import { FileViewer, VIEWER_FILES } from '../attachments/file-viewer';
import { ComposerFiles } from '../attachments/composer-files';
import {
  DSP_221_DESCRIPTION,
  DSP_221_FILES,
  HANDOVER,
  PAD_AFTER_FIX,
  ROTATION,
  TOM,
  TOM_COMMENT,
} from '../attachments/testing';
import { DescriptionCard } from '../issues/description-card';

const MB = 1024 * 1024;
const upload = (
  id: string,
  name: string,
  look: Upload['look'],
  size: number,
  part: number,
): Upload => ({
  id,
  name,
  look,
  size,
  target: 'issue',
  preview: null,
  progress: signal(part),
  kept: signal(false),
  said: signal<string | null>(null),
  done: new Promise<null>(() => undefined),
});

/** One sample's files: its own store, so each sample draws its own state. */
@Component({
  selector: 'app-files-sample',
  imports: [DescriptionCard, ComposerFiles, DropVeil, FileViewer],
  providers: [AttachmentsStore, { provide: VIEWER_FILES, useExisting: AttachmentsStore }],
  template: `
    @switch (kind()) {
      @case ('card') {
        <app-description-card [description]="description()" [canEdit]="true" />
      }
      @case ('veil') {
        <app-drop-veil [issueKey]="'DSP-221'" [still]="true" />
      }
      @case ('composer') {
        <div class="wl-card composer"><app-composer-files /></div>
      }
      @case ('viewer') {
        <span class="opens">
          @for (file of opens; track file.id) {
            <button type="button" class="open" (click)="open(file, $event)">{{ file.name }}</button>
          }
        </span>
        <app-file-viewer />
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .composer {
      padding: var(--space-12) var(--space-20);
    }
    .opens {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12);
    }
    .open {
      padding: var(--space-6) var(--space-10);
      border: 0;
      border-radius: var(--radius-md);
      background: var(--lane);
      font: inherit;
      color: var(--text);
    }
  `,
})
export class FilesSample {
  readonly kind = input.required<'card' | 'veil' | 'composer' | 'viewer'>();
  readonly description = input('');
  readonly items = input<readonly Attachment[]>([]);
  readonly uploads = input<readonly Upload[]>([]);
  readonly composer = input<readonly string[]>([]);
  protected readonly files = inject(AttachmentsStore);
  protected readonly opens = [PAD_AFTER_FIX, HANDOVER, ROTATION];

  constructor() {
    effect(() => {
      this.files.items.set(this.items());
      this.files.uploads.set(this.uploads());
      this.files.composerIds.set(this.composer());
      this.files.commenters.set(new Map([[TOM_COMMENT, TOM.name]]));
    });
  }

  protected open(file: Attachment, event: Event): void {
    this.files.viewing.set({ id: file.id, opener: event.currentTarget as HTMLElement });
  }
}

/** The issue's files (attachments design, take B of the prototype): the description card with its strip and rows and without files, a tile and a row uploading, a file dragged over the issue, the composer's rows, and the viewer on an image, a PDF and a video. The pictures are the API's; with no API behind the styleguide a tile shows its glyph. Invented data only. */
@Component({
  selector: 'app-attachment-parts',
  imports: [FilesSample],
  template: `
    <h3 i18n>Description with files</h3>
    <app-files-sample class="with" kind="card" [description]="description" [items]="files" />
    <h3 i18n>Description, no files yet</h3>
    <app-files-sample class="none" kind="card" [description]="plain" />
    <h3 i18n>Uploading</h3>
    <app-files-sample
      class="uploading"
      kind="card"
      [description]="plain"
      [items]="files"
      [uploads]="uploads"
    />
    <h3 i18n>A file dragged over the issue</h3>
    <app-files-sample class="veil" kind="veil" />
    <h3 i18n>A comment being written, with a file</h3>
    <app-files-sample
      class="composer"
      kind="composer"
      [items]="held"
      [uploads]="commentUploads"
      [composer]="composerIds"
    />
    <h3 i18n>The viewer</h3>
    <app-files-sample class="viewer" kind="viewer" [items]="files" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: calc(var(--space-72) * 10);
    }
  `,
})
export class AttachmentParts {
  protected readonly description = DSP_221_DESCRIPTION;
  protected readonly plain =
    'On the 8-inch tablets the line appears a finger’s width to the left of the pen.';
  protected readonly files = DSP_221_FILES;
  protected readonly uploads = [
    upload('019ad2c0-0000-7000-8000-000000000021', 'bay-6-tablet.jpg', 'image', 3.2 * MB, 0.45),
    upload('019ad2c0-0000-7000-8000-000000000022', 'depot-log.txt', 'file', 12_000, 0.6),
  ];
  protected readonly commentUploads = [
    {
      ...upload(
        '019ad2c0-0000-7000-8000-000000000023',
        'pad-sizes-mill-lane.csv',
        'file',
        3_100,
        0.6,
      ),
      target: 'comment' as const,
    },
  ];
  protected readonly held = [
    {
      ...PAD_AFTER_FIX,
      id: '019ad2c0-0000-7000-8000-000000000024',
      name: 'signature-mill-lane.zip',
      kind: 'zip' as const,
      look: 'file' as const,
      size: 270,
      held: true,
    },
  ];
  protected readonly composerIds = [
    '019ad2c0-0000-7000-8000-000000000023',
    '019ad2c0-0000-7000-8000-000000000024',
  ];
}
