import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { Icon } from '../ui/atoms/icon';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import type { GuideBlock } from './guide-blocks';

/**
 * A guide page's text (help prototype, recommendation 6): prose at the reading measure; pictures, tables and code blocks may use the column's width. Steps and the list under a picture share one numbered look (the number in a hairline ring, as Connect numbers its steps). A picture is a button that opens it larger in a dialog; a code block is the app's code block with Copy. Presentational: a link to another page of the guide asks `go` (the page or pane routes it), a `#heading` link scrolls its heading into view inside the nearest scroller. The guide's shots are light and stay light in the dark theme, on a hairline.
 */
@Component({
  selector: 'app-help-article',
  imports: [ButtonDirective, CodeBlock, Icon, NgTemplateOutlet],
  host: { '(click)': 'follow($event)', '[style.opacity]': 'prose() ? null : 0' },
  template: `
    <ng-template #draw let-list>
      @for (block of asBlocks(list); track $index) {
        @switch (block.kind) {
          @case ('heading') {
            @if (block.depth === 2) {
              <h2 [id]="idPrefix() + block.id" tabindex="-1">{{ block.text }}</h2>
            } @else {
              <h3 [id]="idPrefix() + block.id" tabindex="-1">{{ block.text }}</h3>
            }
          }
          @case ('figure') {
            <figure class="shot">
              <button type="button" class="zoom" (click)="zoom(block, $any($event.currentTarget))">
                <img
                  [src]="block.src"
                  [alt]="block.alt"
                  [attr.width]="block.size?.[0]"
                  [attr.height]="block.size?.[1]"
                /><span class="tw:sr-only" i18n>(opens larger)</span>
              </button>
            </figure>
          }
          @case ('code') {
            <app-code-block
              [code]="block.code"
              [label]="block.shell ? terminal : code"
              [caption]="block.shell ? terminal : code"
              [captionIcon]="block.shell ? 'terminal' : 'code'"
              wrap
            />
          }
          @case ('list') {
            @if (block.ordered) {
              <ol class="steps" [style.counter-reset]="'step ' + (block.start - 1)">
                @for (item of block.items; track $index) {
                  <li><ng-container *ngTemplateOutlet="draw; context: { $implicit: item }" /></li>
                }
              </ol>
            } @else {
              <ul class="steps">
                @for (item of block.items; track $index) {
                  <li><ng-container *ngTemplateOutlet="draw; context: { $implicit: item }" /></li>
                }
              </ul>
            }
          }
          @case ('html') {
            <div class="flow prose wl-guide-flow" [innerHTML]="block.html"></div>
          }
        }
      }
    </ng-template>
    <ng-container *ngTemplateOutlet="draw; context: { $implicit: blocks() }" />
    <dialog #larger class="larger" [attr.aria-label]="zoomed()?.alt" (close)="unzoom()">
      @if (zoomed(); as shown) {
        <button
          type="button"
          class="close"
          appButton="ghost"
          size="md"
          aria-label="Close the picture"
          i18n-aria-label
          (click)="larger.close()"
        >
          <app-icon name="close" [size]="12" />
        </button>
        <img [src]="shown.src" [alt]="shown.alt" />
      }
    </dialog>
  `,
  styles: `
    /* The parts the template draws; the text between them (paragraphs, lists, links, tables) is prose.css's .wl-guide-flow. */
    :host {
      --guide-zoom-ring: var(--ring-hairline);
      display: block;
      font-size: var(--fs-body);
      line-height: var(--lh-long);
      color: var(--text);
      overflow-wrap: break-word;
    }
    .flow {
      display: contents;
    }
    h2,
    h3 {
      max-inline-size: var(--measure-reading);
      scroll-margin-block-start: var(--space-24);
    }
    h2 {
      margin: var(--space-40) 0 var(--space-10);
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    h3 {
      margin: var(--space-24) 0 var(--space-6);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
    }
    :is(h2, h3):first-child {
      margin-block-start: 0;
    }
    :is(h2, h3):focus {
      outline: none;
    }
    .shot {
      margin: var(--space-16) 0;
    }
    /* A picture at its own size (the shots are 2x, drawn at half), never wider than the column; light in both themes, on a hairline. */
    .zoom {
      display: block;
      max-inline-size: 100%;
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      box-shadow: var(--guide-zoom-ring);
      overflow: hidden;
      cursor: zoom-in;
    }
    .zoom img {
      display: block;
      max-inline-size: 100%;
      block-size: auto;
    }
    .zoom:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    app-code-block {
      display: block;
      max-inline-size: var(--measure-prose);
      margin-block: var(--space-8) var(--space-12);
    }
    /* A list whose steps hold code blocks (Connect's), drawn here: the guide's look of prose.css's .wl-guide-flow lists. */
    .steps {
      --guide-list-indent: 22px;
      --guide-step-top: -1px;
      max-inline-size: var(--measure-reading);
      margin: 0 0 var(--space-10);
      padding: 0;
    }
    ul.steps {
      padding-inline-start: var(--guide-list-indent);
      list-style: disc;
    }
    ol.steps {
      list-style: none;
    }
    .steps > li + li {
      margin-block-start: var(--space-4);
    }
    ol.steps > li {
      position: relative;
      padding-inline-start: var(--space-36);
      counter-increment: step;
    }
    ol.steps > li::before {
      content: counter(step);
      position: absolute;
      inset-inline-start: 0;
      inset-block-start: var(--guide-step-top);
      display: grid;
      place-items: center;
      inline-size: var(--space-24);
      block-size: var(--space-24);
      border-radius: var(--radius-round);
      box-shadow: var(--ring-hairline);
      font-size: var(--fs-small);
      font-weight: var(--fw-strong);
      color: var(--text2);
      font-variant-numeric: tabular-nums;
    }
    /* The picture, larger, laid out as the file viewer shows a file (attachments design) but over the dialogs' veil, so the page still shows under it (the owner, 2026-12-08: the viewer's ground was too dark here): the whole window, the picture whole in the middle at most its own size, Close on a card in the window's corner, never on the picture. Escape, Close or a click beside the picture leaves. */
    .larger {
      --larger-pad: var(--space-56);
      position: fixed;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      margin: 0;
      padding: var(--larger-pad);
      border: 0;
      background: transparent;
      overflow: auto;
    }
    .larger[open] {
      display: grid;
      place-items: center;
      animation: wl-fade-in var(--dur-base) var(--curve-out);
    }
    .larger::backdrop {
      background: var(--veil);
    }
    .larger[open]::backdrop {
      animation: wl-fade-in var(--dur-base) var(--curve-out);
    }
    .larger img {
      display: block;
      max-inline-size: 100%;
      max-block-size: calc(100dvh - 2 * var(--larger-pad));
      border-radius: var(--radius-md);
      box-shadow: var(--ring-hairline), var(--menu-shadow);
      cursor: default;
    }
    .larger .close {
      --button-width: var(--control-md);
      position: fixed;
      inset: var(--space-12) var(--space-12) auto auto;
      border-radius: var(--radius-md);
      background: var(--card);
      color: var(--text);
      box-shadow: var(--ring-hairline), var(--menu-shadow);
    }
    @media (width < 640px) {
      .larger {
        --larger-pad: var(--space-12);
        padding-block-start: var(--space-56);
      }
    }
  `,
})
export class HelpArticle {
  readonly blocks = input.required<readonly GuideBlock[]>();
  /** Drawn but not seen until prose.css is in, so the text never shows unstyled. */
  protected readonly prose = inject(PROSE_STYLES)();
  /** The template's own recursion hands its blocks over untyped. */
  protected asBlocks(list: unknown): readonly GuideBlock[] {
    return list as readonly GuideBlock[];
  }
  /** Put before each heading's id, so a pane's ids never clash with the page's. */
  readonly idPrefix = input('');
  /** Follows a link to another page of the guide (`/help/<path>#heading`). */
  readonly go = input.required<(url: string) => void>();
  protected readonly terminal = $localize`Terminal`;
  protected readonly code = $localize`Code`;
  protected readonly zoomed = signal<{ src: string; alt: string } | null>(null);
  private zoomFrom: HTMLElement | null = null;
  private readonly larger = viewChild.required<ElementRef<HTMLDialogElement>>('larger');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected zoom(block: { src: string; alt: string }, from: HTMLElement): void {
    this.zoomFrom = from;
    this.zoomed.set({ src: block.src, alt: block.alt });
    this.larger().nativeElement.showModal();
  }

  constructor() {
    // A click on the window around the picture (the dialog itself, not the picture or Close) leaves. A pointer's shortcut only: Escape is the keyboard's, so it is bound here, not as a template (click) the a11y lint would ask a key of.
    afterNextRender(() => {
      const dialog = this.larger().nativeElement;
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
    });
  }

  protected unzoom(): void {
    this.zoomed.set(null);
    this.zoomFrom?.focus();
    this.zoomFrom = null;
  }

  /** A link inside the text: the guide's own pages by the router, a heading of this page into view; the rest as the browser does. */
  protected follow(event: MouseEvent): void {
    const link = (event.target as Element | null)?.closest?.('a');
    const href = link?.getAttribute('href');
    if (!link || !href || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    if (href.startsWith('#')) {
      event.preventDefault();
      const heading = this.host.querySelector<HTMLElement>(
        `#${CSS.escape(this.idPrefix() + href.slice(1))}`,
      );
      heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    } else if (href.startsWith('/help/')) {
      event.preventDefault();
      this.go()(href);
    }
  }
}
