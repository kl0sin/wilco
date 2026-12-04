import { Overlay } from '@angular/cdk/overlay';
import { DatePipe } from '../ui/format/date';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  attachmentDownloadPath,
  attachmentPath,
  sizeWords,
  type Attachment,
} from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { reducedMotion } from '../ui/atoms/reduced-motion';
import { AttachmentsStore, lookWord } from './attachments.store';
import { FileGlyph } from './file-glyph';

const CLOSE_MS = 120;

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
  protected readonly files = inject(AttachmentsStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly lock = inject(Overlay).scrollStrategies.block();
  protected readonly path = attachmentPath;
  protected readonly download = attachmentDownloadPath;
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

  constructor() {
    effect(() => {
      const file = this.file();
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (file && !dialog.open) this.show();
        else if (!file && dialog.open && !this.closing()) this.shut();
        if (file?.look === 'pdf') void this.drawPdf(file);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.dialog().nativeElement.open) this.lock.disable();
    });
  }

  protected label(file: Attachment): string {
    return $localize`${file.name}:name:, ${lookWord(file.look)}:kind:`;
  }

  protected pageLabel(file: Attachment, n: number): string {
    return $localize`${file.name}:name:, page ${n}:page:`;
  }

  protected previousLabel(file: Attachment | null): string {
    return file ? $localize`Previous: ${file.name}:name:` : $localize`Previous`;
  }

  protected nextLabel(file: Attachment | null): string {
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
  protected remove(file: Attachment): void {
    this.close();
    void this.files.remove(file.id);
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

  private async drawPdf(file: Attachment): Promise<void> {
    const run = ++this.drawn;
    this.pages.set(null);
    try {
      const [{ openPdf, drawPage }, bytes] = await Promise.all([
        import('./pdf'),
        fetch(attachmentDownloadPath(file.id)).then((answer) => {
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
