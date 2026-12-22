import { Component, ElementRef, computed, effect, input, signal, viewChild } from '@angular/core';

/** Words known before the read (a title, a pitch), unseen in the type the host gives them, with a skeleton bar on each of their lines: the block is exactly as tall as the drawn words, so nothing under it moves when they arrive (minors round 2). The host sets the type (font, size, line height) and `--words-bar`, the bar's height; `--words-full` and `--words-last` the bars' widths (88% and 46%). `said`: the drawn parts themselves, projected and laid out unseen as a row (the closed Details' labels, Assigned to), each line under a bar as wide as it. */
@Component({
  selector: 'app-skeleton-words',
  host: { '[style.--words-line.px]': 'line()' },
  template: `
    <span #words class="words"
      >{{ text() }}<ng-content />
      @for (bar of bars(); track $index) {
        <span class="wl-skeleton" [class.last]="$last" [style.--at]="$index"></span>
      }
    </span>
  `,
  styles: `
    :host {
      display: block;
    }
    /* The bars lie on the words' own box: as wide as the words where they keep to their content (said). */
    .words {
      display: block;
      position: relative;
      visibility: hidden;
    }
    .wl-skeleton {
      visibility: visible;
      position: absolute;
      inset-inline-start: 0;
      inset-block-start: calc(
        var(--at) * var(--words-line) + (var(--words-line) - var(--words-bar)) / 2
      );
      inline-size: var(--words-full, 88%);
      block-size: var(--words-bar);
    }
    .last {
      inline-size: var(--words-last, 46%);
    }
    /* Drawn parts in a row, as the closed Details' summary and Assigned to lay theirs out, in their type (the rail's, issue-header.ts's .assigned). */
    :host(.said) {
      --words-bar: var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      --words-full: 100%;
      --words-last: 100%;
    }
    :host(.said) {
      display: flex;
    }
    :host(.said) .words {
      min-inline-size: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
    }
    /* An idea's header (app-idea-skeleton-head sets the sizes): the title in issue-header.ts's idea type, the pitch and the update's sentence in idea-sections.ts's. */
    :host(.idea-title),
    :host(.idea-pitch) {
      margin-block-start: var(--space-12);
    }
    :host(.idea-title) {
      --words-bar: var(--idea-skeleton-title);
      font-family: var(--font-display);
      font-size: var(--idea-skeleton-type);
      line-height: var(--idea-skeleton-title-line);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
    :host(.idea-pitch) {
      --words-bar: var(--space-14);
      --words-full: 94%;
      --words-last: 30%;
      max-inline-size: 62ch;
      font-size: var(--idea-skeleton-lead);
      line-height: var(--idea-skeleton-pitch);
      text-wrap: pretty;
    }
    :host(.idea-say) {
      --words-bar: var(--space-12);
      --words-full: 64%;
      --words-last: 36%;
      max-inline-size: 64ch;
      margin-block-start: var(--space-6);
      font-size: var(--fs-emphasis);
      line-height: var(--idea-skeleton-say);
      text-wrap: pretty;
      white-space: pre-line;
    }
  `,
})
export class SkeletonWords {
  readonly text = input('');
  private readonly words = viewChild.required<ElementRef<HTMLElement>>('words');
  /** The words' line height and how many lines they take, measured as they lay out. */
  protected readonly line = signal(0);
  private readonly lines = signal(1);
  protected readonly bars = computed(() => Array.from({ length: this.lines() }));

  constructor() {
    effect((onCleanup) => {
      const words = this.words().nativeElement;
      if (typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => {
        const line = parseFloat(getComputedStyle(words).lineHeight);
        if (!(line > 0)) return;
        this.line.set(line);
        this.lines.set(Math.max(1, Math.round(words.offsetHeight / line)));
      });
      observer.observe(words);
      onCleanup(() => observer.disconnect());
    });
  }
}
