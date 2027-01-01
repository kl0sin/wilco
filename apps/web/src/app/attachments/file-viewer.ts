import { Overlay } from '@angular/cdk/overlay';
import { DatePipe } from '../ui/format/date';
import {
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { sizeWords, type Attachment } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { reducedMotion } from '../ui/atoms/reduced-motion';
import { FileGlyph, lookWord } from './file-glyph';

const CLOSE_MS = 120;

/** A file the viewer shows: an issue's attachment, or a file of a request in the support portal. Delete only where `mayDelete`. */
export type ViewerFile = Pick<Attachment, 'id' | 'name' | 'look' | 'size' | 'addedAt'> & {
  readonly uploader: { readonly name: string };
  readonly mayDelete?: boolean;
};

/** Where the viewer's files come from: the issue's `AttachmentsStore` in the team's app, a request's own in the support portal (its own addresses, never the team's API). Copy link and Delete show only where given. */
export interface ViewerFiles {
  readonly viewing: WritableSignal<{ id: string; opener: HTMLElement | null } | null>;
  /** The files ← → walk, in order. */
  readonly walk: Signal<readonly ViewerFile[]>;
  /** A file's address as shown: the image, the video; and its download, which a PDF's pages are drawn from. */
  path(id: string): string;
  download(id: string): string;
  copyLink?(file: ViewerFile): void;
  remove?(id: string): unknown;
}
export const VIEWER_FILES = new InjectionToken<ViewerFiles>('the files the viewer shows');

/**
 * The viewer (attachments design, "The viewer"): a native modal `<dialog>` on near-opaque ink, so focus stays in it; Escape closes it with a 120 ms fade and focus goes back to what opened it; the page is locked behind it without a jump. Its bar, in a card: the glyph, the name, "640 KB · Anna K. · 09:36", Download, Copy link, Delete (for those who may), and Close. The arrows at the sides (at the foot under 900) and ← → walk the issue's pictures, PDFs and videos in the strip's order; the new one slides 8 px the way walked and fades in. No "3 of 7". An image is shown whole; a PDF's pages one under the other on white, drawn by pdf.js; a video plays in place with the browser's controls.
 */
@Component({
  selector: 'app-file-viewer',
  imports: [ButtonDirective, DatePipe, FileGlyph, Icon],
  templateUrl: './file-viewer.html',
  styleUrl: './file-viewer.css',
})
export class FileViewer {
  protected readonly files = inject(VIEWER_FILES);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly lock = inject(Overlay).scrollStrategies.block();
  protected readonly path = (id: string) => this.files.path(id);
  protected readonly download = (id: string) => this.files.download(id);
  protected readonly mayCopy = this.files.copyLink !== undefined;
  protected readonly mayRemove = this.files.remove !== undefined;
  protected readonly sizeWords = sizeWords;
  /** The way the last walk went: the new file slides in from that side. */
  protected readonly walked = signal<-1 | 0 | 1>(0);
  protected readonly closing = signal(false);
  protected readonly file = computed(() => {
    const id = this.files.viewing()?.id;
    return id ? (this.files.walk().find((each) => each.id === id) ?? null) : null;
  });
  private readonly at = computed(() => {
    const file = this.file();
    return file ? this.files.walk().indexOf(file) : -1;
  });
  protected readonly previous = computed(() => this.files.walk()[this.at() - 1] ?? null);
  protected readonly next = computed(() => this.files.walk()[this.at() + 1] ?? null);
  /** A PDF's pages as drawn, for the file shown; null while they are drawn, `failed` when pdf.js could not. */
  protected readonly pages = signal<readonly string[] | 'failed' | null>(null);
  private opener: HTMLElement | null = null;
  private drawn = 0;
  /** The PDF the pages are of; null while the viewer is closed or on another kind. */
  private pdf: string | null = null;

  constructor() {
    effect(() => {
      const file = this.file();
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (file && !dialog.open) this.show();
        else if (!file && dialog.open && !this.closing()) this.shut();
        // By its id: a live read of the list brings the same file as a new object, which must not blank the pages and lose the reader's place.
        const pdf = file?.look === 'pdf' ? file.id : null;
        if (pdf === this.pdf) return;
        this.pdf = pdf;
        if (file && pdf) void this.drawPdf(file);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.dialog().nativeElement.open) this.lock.disable();
    });
  }

  protected label(file: ViewerFile): string {
    return $localize`${file.name}:name:, ${lookWord(file.look)}:kind:`;
  }

  protected pageLabel(file: ViewerFile, n: number): string {
    return $localize`${file.name}:name:, page ${n}:page:`;
  }

  protected previousLabel(file: ViewerFile | null): string {
    return file ? $localize`Previous: ${file.name}:name:` : $localize`Previous`;
  }

  protected nextLabel(file: ViewerFile | null): string {
    return file ? $localize`Next: ${file.name}:name:` : $localize`Next`;
  }

  protected walk(by: -1 | 1): void {
    const to = by < 0 ? this.previous() : this.next();
    if (!to) return;
    this.walked.set(by);
    this.files.viewing.update((now) => (now ? { ...now, id: to.id } : now));
  }

  protected key(event: KeyboardEvent): void {
    // The page's letter keys (E, C, L, F…) never act behind the open viewer.
    if (event.key.length === 1) event.stopPropagation();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if ((event.target as Element).closest('video')) return;
      event.preventDefault();
      this.walk(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }

  /** Escape: the dialog's own cancel, faded out instead of cut. */
  protected cancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  close(): void {
    this.files.viewing.set(null);
  }

  /** Delete closes the viewer first, so the toast with its Undo is seen; focus goes back to what opened it, else to Attach a file. */
  protected remove(file: ViewerFile): void {
    this.close();
    void this.files.remove?.(file.id);
  }

  protected copy(file: ViewerFile): void {
    this.files.copyLink?.(file);
  }

  private show(): void {
    this.opener = this.files.viewing()?.opener ?? (document.activeElement as HTMLElement | null);
    this.walked.set(0);
    this.lock.enable();
    this.dialog().nativeElement.showModal();
  }

  private shut(): void {
    const dialog = this.dialog().nativeElement;
    this.closing.set(true);
    const done = () => {
      dialog.close();
      this.closing.set(false);
      this.lock.disable();
      const back = this.opener?.isConnected
        ? this.opener
        : document.querySelector<HTMLElement>('app-description-card .attach');
      back?.focus({ preventScroll: true });
      this.pages.set(null);
    };
    if (reducedMotion()) done();
    else setTimeout(done, CLOSE_MS);
  }

  private async drawPdf(file: ViewerFile): Promise<void> {
    const run = ++this.drawn;
    this.pages.set(null);
    try {
      const [{ openPdf, drawPage }, bytes] = await Promise.all([
        import('./pdf'),
        fetch(this.files.download(file.id)).then((answer) => {
          if (!answer.ok) throw new Error(String(answer.status));
          return answer.arrayBuffer();
        }),
      ]);
      const pdf = await openPdf(bytes);
      const out: string[] = [];
      for (let n = 1; n <= pdf.numPages && run === this.drawn; n++) {
        const canvas = await drawPage(pdf, n, 760);
        out.push(canvas.toDataURL('image/png'));
        if (run === this.drawn) this.pages.set([...out]);
      }
      void pdf.loadingTask.destroy();
    } catch {
      if (run === this.drawn) this.pages.set('failed');
    }
  }
}
