import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '../ui/format/date';
import {
  Component,
  ElementRef,
  EnvironmentInjector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import {
  attachmentDownloadPath,
  attachmentThumbPath,
  sizeWords,
  type Attachment,
} from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { AttachmentsStore, type Upload } from './attachments.store';
import { FileGlyph, lookWord } from './file-glyph';
import { fadeOut } from './glide';

/** One tile or row as drawn: a stored file, or an upload on its way. */
export type Shown = { up: false; file: Attachment } | { up: true; file: Upload };

const uploaderOf = (shown: Shown): string => (shown.up ? '' : shown.file.uploader.name);

/**
 * Take B's strip under the description (attachments design, "The description card"): past a hairline, one tile per picture (the thumbnail, or the type glyph on the lane colour until a PDF's or video's poster comes; a video's play mark), 128 × 96, wrapping, never a "+3"; then every other file as a row (glyph, name that downloads, size, " · in Tom R.'s comment", the uploader's face, the time, "⋯" on hover with Download, Copy link and Delete). An upload stands in its final size from the first moment, its 2 px accent bar growing by scale; "×" stops it. Nothing at all while the issue has no file. Delete fades the file out, its neighbours glide, focus moves on.
 */
@Component({
  selector: 'app-file-strip',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    DatePipe,
    Face,
    FileGlyph,
    Icon,
    MenuItem,
    MenuPanel,
  ],
  templateUrl: './file-strip.html',
  // The phone's look in a file of its own: each stays under the component style budget.
  styleUrls: ['./file-strip.css', './file-strip-narrow.css'],
})
export class FileStrip {
  protected readonly files = inject(AttachmentsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly positions = MENU_POSITIONS;
  protected readonly tiles = computed<Shown[]>(() => [
    ...this.files
      .issueUploads()
      .filter((each) => each.look !== 'file')
      .map((file) => ({ up: true as const, file })),
    ...this.files.tiles().map((file) => ({ up: false as const, file })),
  ]);
  protected readonly rows = computed<Shown[]>(() => [
    ...this.files
      .issueUploads()
      .filter((each) => each.look === 'file')
      .map((file) => ({ up: true as const, file })),
    ...this.files.rows().map((file) => ({ up: false as const, file })),
  ]);
  /** On a customer's request, their company's name: the customer's files stand in a group of their own under the team's, headed by who sent them. */
  readonly customer = input<string | null>(null);
  /** The team's files (no heading), then the customer's ("From the customer: Lena P., Northwind Logistics"); a group with no file is left out. */
  protected readonly groups = computed(() => {
    const theirs = (shown: Shown) => !shown.up && !!shown.file.fromCustomer;
    const team = {
      heading: '',
      tiles: this.tiles().filter((shown) => !theirs(shown)),
      rows: this.rows().filter((shown) => !theirs(shown)),
    };
    const sent = [...this.tiles(), ...this.rows()].filter(theirs);
    const who = [...new Set(sent.map(uploaderOf))];
    const company = this.customer();
    const customer = {
      heading: $localize`From the customer: ${[...who, ...(company ? [company] : [])].join(', ')}:who:`,
      tiles: this.tiles().filter(theirs),
      rows: this.rows().filter(theirs),
    };
    return [team, customer].filter((group) => group.tiles.length || group.rows.length);
  });
  private readonly root = inject(EnvironmentInjector);

  constructor() {
    const heard = new WeakSet<Upload>();
    effect(() => {
      for (const upload of this.files.issueUploads())
        if (!heard.has(upload)) {
          heard.add(upload);
          void upload.done.then(() => this.keepFocus(upload.id));
        }
    });
    // Another person's Delete takes the file that has focus out of the list: this runs before its row leaves the page.
    effect(() => {
      const ids = new Set([...this.tiles(), ...this.rows()].map((each) => each.file.id));
      const held = this.host.querySelector('[data-file]:focus-within')?.getAttribute('data-file');
      if (held && !ids.has(held)) this.keepFocus(held);
    });
  }

  protected readonly sizeWords = sizeWords;
  protected readonly lookWord = lookWord;
  protected readonly thumb = attachmentThumbPath;
  protected readonly download = attachmentDownloadPath;

  protected openLabel(file: Attachment | Upload): string {
    return $localize`Open ${file.name}:name:, ${lookWord(file.look)}:kind:, ${sizeWords(file.size)}:size:`;
  }

  protected downloadLabel(file: Attachment): string {
    return $localize`Download ${file.name}:name:, ${lookWord(file.look)}:kind:, ${sizeWords(file.size)}:size:, ${file.uploader.name}:person:`;
  }

  protected moreLabel(name: string): string {
    return $localize`More for ${name}:name:`;
  }

  protected stopLabel(name: string): string {
    return $localize`Stop uploading ${name}:name:`;
  }

  /** " · in Tom R.'s comment" after the size, for a file a comment carries. */
  protected where(file: Attachment): string | null {
    return file.commentId ? (this.files.commenters().get(file.commentId) ?? null) : null;
  }

  protected inWords(name: string): string {
    return $localize`in ${name}:name:'s comment`;
  }

  protected open(file: Attachment, event: Event): void {
    this.files.viewing.set({ id: file.id, opener: event.currentTarget as HTMLElement });
  }

  /** An upload ended or was stopped ("×"), or another person deleted a file, while focus was in its row: once drawn again, focus goes to that row's "⋯", else the next (or last) row's control, else "Attach a file"; never the body. After the next render, which may take the strip away with its last file. */
  private keepFocus(id: string): void {
    const item = this.host.querySelector(`[data-file="${id}"]`);
    if (!item?.contains(document.activeElement)) return;
    const list = [...(item.parentElement?.children ?? [])];
    const at = list.indexOf(item);
    const near = [item, list[at + 1], list[at - 1]];
    const attach = this.host.closest('app-description-card')?.querySelector<HTMLElement>('.attach');
    afterNextRender(
      () =>
        (
          near.find((each) => each?.isConnected)?.querySelector<HTMLElement>('button') ?? attach
        )?.focus(),
      { injector: this.root },
    );
  }

  /** Delete: the file fades out, then leaves, and focus moves to the next row's "⋯" or the next tile, else "Attach a file". */
  protected async remove(file: Attachment): Promise<void> {
    const item = this.host.querySelector<HTMLElement>(`[data-file="${file.id}"]`);
    const list = item ? [...(item.parentElement?.children ?? [])] : [];
    const after =
      list[list.indexOf(item as Element) + 1] ?? list[list.indexOf(item as Element) - 1];
    await fadeOut(item);
    const removing = this.files.remove(file.id);
    const next =
      after?.querySelector<HTMLElement>('.more, .tile') ??
      this.host.closest('app-description-card')?.querySelector<HTMLElement>('.attach') ??
      null;
    queueMicrotask(() => next?.focus());
    await removing;
  }
}
