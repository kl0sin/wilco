import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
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

/** A field takes its own paste: the issue's paste is anywhere else on the page. */
const inField = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('input, textarea, select, [contenteditable="true"], .ProseMirror');

/**
 * A file dragged over the issue (attachments design, "A drop on the issue"): once a dragged file (only a file) enters the window, the issue's sheet dims to its canvas colour and says in its middle, beside the orange signal mark, "Drop to attach to DSP-221" and "25 MB at most". No dashed box, no ring. Enter and leave are counted, so it never flickers over the page's children. Over an open editor (the description's, the comment being written) that card rises above the dim and the words, centred on it, say "Drop into the description" or "Drop into the comment"; the editor takes the drop in its text at the pointer (`description-editor.ts`). A drop anywhere else attaches the file to the issue. A file pasted outside every field is attached to the issue too; when the strip is out of sight the toast says "Added **bay-7-photo.jpg**".
 */
@Component({
  selector: 'app-drop-veil',
  host: { '[class.still]': 'still()' },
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
          <p class="limit">{{ limit() }}</p>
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
  readonly issueKey = input.required<string>();
  /** Drawn at rest over its own box, for the styleguide. */
  readonly still = input(false);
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
        return $localize`Drop into the description`;
      case 'comment':
        return $localize`Drop into the comment`;
      default:
        return $localize`Drop to attach to ${this.issueKey()}:key:`;
    }
  });
  protected readonly limit = computed(() => atMost(this.files.maxBytes()));
  private depth = 0;
  private risen: HTMLElement | null = null;

  constructor() {
    const doc = this.document;
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (this.depth++ === 0) this.place();
      this.aim(event);
    };
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      this.aim(event);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      if (--this.depth <= 0) this.end();
    };
    // After the editor's own drop (it prevents the default when it took the file into its text).
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      this.end();
      if (event.defaultPrevented) return;
      event.preventDefault();
      this.files.attach([...(event.dataTransfer?.files ?? [])], 'issue');
    };
    const paste = (event: ClipboardEvent) => {
      const pasted = pastedFiles(event);
      if (!pasted.length || inField(event.target) || event.defaultPrevented) return;
      event.preventDefault();
      const started = this.files.attach(pasted, 'issue');
      const strip = doc.querySelector('app-file-strip')?.getBoundingClientRect();
      const seen = !!strip && strip.bottom > 0 && strip.top < innerHeight;
      if (started.length && !seen) this.files.added(started.map((each) => each.name));
    };
    const scroll = () => this.sheet() && this.place();
    doc.addEventListener('dragenter', enter);
    doc.addEventListener('dragover', over);
    doc.addEventListener('dragleave', leave);
    doc.addEventListener('drop', drop);
    doc.addEventListener('paste', paste);
    addEventListener('scroll', scroll, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      doc.removeEventListener('dragenter', enter);
      doc.removeEventListener('dragover', over);
      doc.removeEventListener('dragleave', leave);
      doc.removeEventListener('drop', drop);
      doc.removeEventListener('paste', paste);
      removeEventListener('scroll', scroll);
      this.lower();
    });
  }

  /** The sheet: the page's main surface, within the window. */
  private place(): void {
    const main = this.document.querySelector('main') ?? this.document.body;
    const rect = main.getBoundingClientRect();
    const top = Math.max(0, rect.top);
    const bottom = Math.min(innerHeight, rect.bottom);
    this.sheet.set({ left: rect.left, top, width: rect.width, height: Math.max(0, bottom - top) });
  }

  /** The open editor under the pointer rises above the dim; the words follow it. */
  private aim(event: DragEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const card =
      target?.closest<HTMLElement>('app-comment-composer.open, app-description-card') ?? null;
    const open =
      card &&
      (card.matches('app-comment-composer') || !!card.querySelector('app-description-field'));
    const el = open ? card : null;
    if (el !== this.risen) {
      this.lower();
      if (el) {
        el.classList.add('wl-droplit');
        this.risen = el;
      }
    }
    this.to.set(!el ? 'issue' : el.matches('app-comment-composer') ? 'comment' : 'description');
    this.lit.set(el ? box(el.getBoundingClientRect()) : null);
  }

  private lower(): void {
    this.risen?.classList.remove('wl-droplit');
    this.risen = null;
  }

  private end(): void {
    this.depth = 0;
    this.lower();
    this.sheet.set(null);
    this.lit.set(null);
    this.to.set('issue');
  }
}
