import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AttachmentsStore, atMost, pastedFiles } from './attachments.store';

/** Where a dragged file would land: the issue, or the open editor under the pointer. */
type DropTo = 'issue' | 'description' | 'comment';

const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes('Files');
const box = (rect: DOMRect) => ({
  left: rect.left,
  top: rect.top,
  width: rect.width,
  height: rect.height,
});

/** The words' height before they were first drawn, measured from then on: in a dialog the mark and the line (67 px at 1440); on the page the limit's line and its 6 under them too (91 px at 1440, 87 under 640). */
const WORDS_ROOM = 72;
const LIMIT_ROOM = 24;

/** The veils on screen, oldest first: only the newest acts, so a dialog's own (New issue, opened over an issue's preview) takes what is dropped or pasted while it is open, never the issue under it. */
const veils: object[] = [];

/** A field takes its own paste: the issue's paste is anywhere else on the page. */
const inField = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('input, textarea, select, [contenteditable="true"], .ProseMirror');

/**
 * A file dragged over the issue (attachments design, "A drop on the issue"), or over the New issue dialog (`dialog`: the dialog dims instead of the sheet, its description field rises and the words say "Drop to add to the description"; a file dropped or pasted anywhere in the dialog but on the text (in Title too) is handed to `dropped`, for the text to take at its end): once a dragged file (only a file) enters the window, the issue's sheet dims to its canvas colour and says in its middle, beside the orange signal mark, "Drop to attach to DSP-221" and "25 MB at most". No dashed box, no ring. Enter and leave are counted, so it never flickers over the page's children. Over an open editor (the description's, the comment being written) that card rises above the dim and the words, centred under it (in the middle of the sheet when it leaves them no room in sight), say "Drop to add to the description" or "Drop into the comment"; the editor takes the drop, a picture in its text at the pointer, any other file outside the text (`description-editor.ts`). A drop anywhere else attaches the file to the issue. A file pasted outside every field is attached to the issue too; when its tile or row is out of sight the toast says "Added **bay-7-photo.jpg**".
 */
@Component({
  selector: 'app-drop-veil',
  host: { '[class.still]': 'still()', '[class.in-dialog]': 'dialog()' },
  template: `
    @if (still() ? { left: 0, top: 0, width: 0, height: 0 } : sheet(); as at) {
      <div
        class="veil"
        aria-hidden="true"
        [style.left.px]="still() ? null : at.left"
        [style.top.px]="still() ? null : at.top"
        [style.width.px]="still() ? null : at.width"
        [style.height.px]="still() ? null : at.height"
      >
        @let lit = this.lit();
        <div
          #wordsBox
          class="words"
          [style.top.px]="lit ? lit.top + lit.height + gap - at.top : null"
          [style.left.px]="lit ? lit.left - at.left : null"
          [style.width.px]="lit ? lit.width : null"
        >
          <svg
            class="mark"
            viewBox="0 0 20 14"
            fill="none"
            stroke-width="1.7"
            stroke-linecap="round"
          >
            <circle cx="10" cy="7" r="2.3"></circle>
            <path
              d="M6.6 3.6a4.8 4.8 0 0 0 0 6.8M13.4 3.6a4.8 4.8 0 0 1 0 6.8M3.6 1.2a8.2 8.2 0 0 0 0 11.6M16.4 1.2a8.2 8.2 0 0 1 0 11.6"
            ></path>
          </svg>
          <p class="lead">{{ words() }}</p>
          <!-- The New issue dialog has no issue to read the limit from: the server says it. -->
          @if (!dialog()) {
            <p class="limit">{{ limit() }}</p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      --veil-z: 60;
      --mark-w: 30px;
      --mark-h: 21px;
      --lead-size: 30px;
      --lead-line: 34px;
    }
    /* Drawn still in the styleguide: over its own box instead of the page's sheet. */
    :host(.still) {
      position: relative;
      display: block;
      block-size: calc(var(--space-72) * 4);
    }
    :host(.still) .veil {
      position: absolute;
      inset: 0;
      animation: none;
    }
    /* Over the dialog it sits in, placed in the dialog's own box (an animated dialog would make a fixed one its own anyway). */
    :host(.in-dialog) .veil {
      position: absolute;
      border-radius: var(--radius-modal);
    }
    .veil {
      position: fixed;
      z-index: var(--veil-z);
      border-radius: var(--radius-sheet);
      background: color-mix(in srgb, var(--canvas) 99%, transparent);
      pointer-events: none;
      animation: wl-fade-in var(--dur-fast) var(--curve-out) both;
    }
    .words {
      position: absolute;
      inset-inline: 0;
      inset-block-start: calc(50% - var(--space-48));
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-6);
      padding-inline: var(--space-16);
      text-align: center;
    }
    .mark {
      inline-size: var(--mark-w);
      block-size: var(--mark-h);
      margin-block-end: var(--space-6);
    }
    circle {
      fill: var(--accent);
    }
    path {
      stroke: var(--accent);
    }
    .lead {
      margin: 0;
      font: var(--fw-display) var(--lead-size) / var(--lead-line) var(--font-display);
      color: var(--text);
      text-wrap: balance;
    }
    .limit {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    @media (width < 640px) {
      :host {
        --lead-size: 26px;
        --lead-line: 30px;
      }
    }
  `,
})
export class DropVeil {
  readonly issueKey = input('');
  /** Drawn at rest over its own box, for the styleguide. */
  readonly still = input(false);
  /** Over the New issue dialog (its parent element) rather than the issue's sheet. */
  readonly dialog = input(false);
  /** In a dialog: the files dropped or pasted off its text. */
  readonly dropped = output<File[]>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly wordsBox = viewChild<ElementRef<HTMLElement>>('wordsBox');
  private readonly files = inject(AttachmentsStore);
  private readonly document = inject(DOCUMENT);
  protected readonly gap = 24;
  /** The sheet's box while a file is dragged over the window, else null. */
  protected readonly sheet = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  protected readonly to = signal<DropTo>('issue');
  protected readonly lit = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  protected readonly words = computed(() => {
    switch (this.to()) {
      case 'description':
        // A picture lands in the text, any other file under it (a row in New issue, the strip on the issue): "into" would promise the text.
        return $localize`Drop to add to the description`;
      case 'comment':
        return $localize`Drop into the comment`;
      default:
        return $localize`Drop to attach to ${this.issueKey()}:key:`;
    }
  });
  protected readonly limit = computed(() => atMost(this.files.maxBytes()));
  private depth = 0;
  private risen: HTMLElement | null = null;
  private wordsRoom = 0;

  constructor() {
    const doc = this.document;
    veils.push(this);
    const mine = () => veils.at(-1) === this;
    const enter = (event: DragEvent) => {
      if (!hasFiles(event) || !mine()) return;
      event.preventDefault();
      if (this.depth++ === 0) this.place();
      this.aim(event);
    };
    const over = (event: DragEvent) => {
      if (!hasFiles(event) || !mine()) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      this.aim(event);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event) || !mine()) return;
      if (--this.depth <= 0) this.end();
    };
    // After the editor's own drop (it prevents the default when it took the file into its text).
    const drop = (event: DragEvent) => {
      if (!hasFiles(event) || !mine()) return;
      this.end();
      if (event.defaultPrevented) return;
      event.preventDefault();
      const dropped = [...(event.dataTransfer?.files ?? [])];
      if (this.dialog()) this.dropped.emit(dropped);
      else this.files.attach(dropped, 'issue');
    };
    const paste = (event: ClipboardEvent) => {
      const pasted = pastedFiles(event);
      if (!pasted.length || event.defaultPrevented || !mine()) return;
      // In a dialog a file pasted in Title or Labels goes into the description too: those take text only.
      if (!this.dialog() && inField(event.target)) return;
      event.preventDefault();
      if (this.dialog()) return this.dropped.emit(pasted);
      this.files.sayUnseen(this.files.attach(pasted, 'issue'));
    };
    const scroll = () => this.sheet() && this.place();
    doc.addEventListener('dragenter', enter);
    doc.addEventListener('dragover', over);
    doc.addEventListener('dragleave', leave);
    doc.addEventListener('drop', drop);
    doc.addEventListener('paste', paste);
    addEventListener('scroll', scroll, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      veils.splice(veils.indexOf(this), 1);
      doc.removeEventListener('dragenter', enter);
      doc.removeEventListener('dragover', over);
      doc.removeEventListener('dragleave', leave);
      doc.removeEventListener('drop', drop);
      doc.removeEventListener('paste', paste);
      removeEventListener('scroll', scroll);
      this.lower();
    });
  }

  /** The sheet: the page's main surface, within the window; in a dialog, the dialog's box, in its own terms. */
  private place(): void {
    const dialog = this.dialog() ? this.host.parentElement : null;
    if (dialog) {
      const { scrollTop: top, clientWidth: width, clientHeight: height } = dialog;
      return this.sheet.set({ left: 0, top, width, height });
    }
    const main = this.document.querySelector('main') ?? this.document.body;
    const rect = main.getBoundingClientRect();
    const top = Math.max(0, rect.top);
    const bottom = Math.min(innerHeight, rect.bottom);
    this.sheet.set({ left: rect.left, top, width: rect.width, height: Math.max(0, bottom - top) });
  }

  /** The open editor under the pointer rises above the dim; the words follow it. */
  private aim(event: DragEvent): void {
    const dialog = this.dialog() ? this.host.parentElement : null;
    if (dialog) return this.aimInDialog(dialog);
    const target = event.target instanceof Element ? event.target : null;
    const card =
      target?.closest<HTMLElement>('app-comment-composer.open, app-description-card') ?? null;
    const open =
      card &&
      (card.matches('app-comment-composer') || !!card.querySelector('app-description-field'));
    const el = open ? card : null;
    this.to.set(!el ? 'issue' : el.matches('app-comment-composer') ? 'comment' : 'description');
    // As in a dialog: a card that leaves the words no room under it in sight (a tall description) stays down, and the words stand in the middle of the sheet (files-d review minor 13). Its top may be scrolled above the window: it rises when the words fit under it (fix round B1).
    const at = el?.getBoundingClientRect();
    const sheet = this.sheet();
    const fits = !!at && !!sheet && at.bottom + this.gap + this.room() <= sheet.top + sheet.height;
    this.raise(fits ? el : null);
    this.lit.set(fits && at ? box(at) : null);
  }

  /** The words' height, the most it was in this drag (they wrap narrower under a card): so a card that just fits does not flicker up and down. */
  private room(): number {
    this.wordsRoom = Math.max(
      this.wordsRoom,
      this.wordsBox()?.nativeElement.offsetHeight || WORDS_ROOM + (this.dialog() ? 0 : LIMIT_ROOM),
    );
    return this.wordsRoom;
  }

  /** In a dialog the description field rises wherever the pointer is, the words under it, in the dialog's own terms. A field that leaves the words no room inside the dialog's box (a long description) stays down, and the words stand in the middle. */
  private aimInDialog(dialog: HTMLElement): void {
    this.to.set('description');
    const field = dialog.querySelector<HTMLElement>('app-description-field');
    const from = dialog.getBoundingClientRect();
    const at = field?.getBoundingClientRect();
    const fits =
      !!at &&
      at.top >= from.top &&
      at.bottom - from.top + this.gap + this.room() <= dialog.clientHeight;
    this.raise(fits ? field : null);
    this.lit.set(
      fits && at
        ? {
            left: at.left - from.left,
            top: at.top - from.top + dialog.scrollTop,
            width: at.width,
            height: at.height,
          }
        : null,
    );
  }

  private raise(el: HTMLElement | null): void {
    if (el === this.risen) return;
    this.lower();
    if (!el) return;
    el.classList.add('wl-droplit');
    this.risen = el;
  }

  private lower(): void {
    this.risen?.classList.remove('wl-droplit');
    this.risen = null;
  }

  private end(): void {
    this.depth = 0;
    this.wordsRoom = 0;
    this.lower();
    this.sheet.set(null);
    this.lit.set(null);
    this.to.set('issue');
  }
}
