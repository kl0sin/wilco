import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { HelpDoc } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { PageState } from '../ui/molecules/page-state';
import { guideBlocks } from './guide-blocks';
import { HelpArticle } from './help-article';
import { HelpStore } from './help.store';
import { CATEGORY_WORDS } from './help-words';

/**
 * The screen's help beside it (help prototype, recommendation 8): docked into the sheet's right edge, the page live and reflowing beside it, the issue preview's frame (a hairline divides it, no box in a box). The head has the crumbs, "Open as a page" and Close (Escape); focus goes to the page's title when it opens and back to the opener when it closes. The app draws it only where the page keeps 512 px beside it (HelpStore.fit).
 */
@Component({
  selector: 'app-help-pane',
  imports: [HelpArticle, Icon, PageState, RouterLink],
  host: { '(document:keydown.escape)': 'escape($any($event))' },
  template: `
    <section class="pane" role="region" aria-labelledby="help-pane-title">
      <div class="head">
        <nav class="crumbs" aria-label="Breadcrumb" i18n-aria-label>
          <a routerLink="/help" i18n>Help</a>
          @if (category(); as category) {
            <app-icon name="chevron-right" [size]="12" />
            <a routerLink="/help" [queryParams]="{ cat: category.id }">{{ category.name }}</a>
          }
        </nav>
        <a
          class="wl-icon-button"
          [routerLink]="'/help/' + path()"
          aria-label="Open as a page"
          i18n-aria-label
          ><app-icon name="external" [size]="14" /><span class="tip" aria-hidden="true" i18n
            >Open as a page</span
          ></a
        >
        <button
          type="button"
          class="wl-icon-button"
          aria-label="Close help"
          i18n-aria-label
          [attr.aria-keyshortcuts]="'Escape'"
          (click)="store.close(true)"
        >
          <app-icon name="close" [size]="12" /><span class="tip" aria-hidden="true"
            ><span i18n>Close</span><kbd>{{ 'Esc' }}</kbd></span
          >
        </button>
      </div>
      <div class="body">
        @let shown = doc();
        @if (shown === 'missing' || shown === 'failed') {
          <app-page-state
            kind="failed"
            message="This help page could not be loaded."
            i18n-message
            (retry)="read()"
          />
        } @else if (shown === null) {
          <app-page-state kind="loading" message="Loading…" i18n-message />
        } @else {
          <h2 #title id="help-pane-title" class="title" tabindex="-1">{{ shown.page.title }}</h2>
          <p class="for">
            <app-icon name="person" [size]="16" /><span>{{ shown.page.for }}</span>
          </p>
          <app-help-article [blocks]="blocks()" [idPrefix]="'pane-'" [go]="go" />
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      --pane-edge: inset 1px 0 0 var(--hairline2);
      display: block;
      position: sticky;
      inset-block-start: var(--sheet-inset);
      align-self: start;
    }
    .pane {
      box-sizing: border-box;
      block-size: calc(100dvh - 2 * var(--sheet-inset));
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: 0 var(--radius-sheet) var(--radius-sheet) 0;
      background: var(--canvas);
      box-shadow: var(--pane-edge);
      container: sheet frame / inline-size;
      animation: help-pane-in var(--dur-base) var(--curve-out) both;
    }
    @keyframes help-pane-in {
      from {
        opacity: 0;
        transform: translateX(var(--shift-md));
      }
    }
    .head {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      display: flex;
      align-items: center;
      gap: var(--space-4);
      min-block-size: var(--control-lg);
      padding: var(--space-8) var(--space-12) var(--space-8) var(--space-24);
      background: var(--canvas);
      box-shadow: var(--divider-below), var(--pane-edge);
    }
    .crumbs {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-end: auto;
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .crumbs a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      color: inherit;
      text-decoration: none;
    }
    .crumbs a:hover {
      color: var(--text);
    }
    .wl-icon-button {
      position: relative;
    }
    .tip {
      position: absolute;
      inset-block-start: calc(100% + var(--space-8));
      inset-inline-end: 0;
      padding: var(--space-4) var(--space-8);
      border-radius: var(--radius-md);
      background: var(--ink);
      color: var(--on-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity var(--dur-fast);
    }
    /* The sidebar's tooltip look (shell.css .wl-tip). */
    .tip kbd {
      margin-inline-start: var(--space-6);
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      font-weight: var(--fw-semibold);
      color: var(--toast-text2);
    }
    .wl-icon-button:hover .tip,
    .wl-icon-button:focus-visible .tip {
      opacity: 1;
    }
    .body {
      padding: var(--space-20) var(--space-24) var(--space-48);
    }
    .title {
      margin: 0 0 var(--space-8);
      font-family: var(--font-display);
      font-size: var(--fs-display-section);
      line-height: var(--lh-display-section);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .title:focus {
      outline: none;
    }
    .for {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      margin: 0 0 var(--space-20);
      color: var(--text2);
    }
    .for app-icon {
      margin-block-start: var(--space-2);
    }
    .body app-help-article h2 {
      margin-block-start: var(--space-32);
    }
  `,
})
export class HelpPane {
  protected readonly store = inject(HelpStore);
  private readonly router = inject(Router);
  protected readonly path = computed(() => this.store.pane() ?? '');
  protected readonly doc = signal<HelpDoc | 'missing' | 'failed' | null>(null);
  protected readonly category = computed(() => {
    const id = this.path().split('/')[0] as keyof typeof CATEGORY_WORDS;
    return Object.hasOwn(CATEGORY_WORDS, id) ? { id, name: CATEGORY_WORDS[id].name } : null;
  });
  protected readonly blocks = computed(() => {
    const doc = this.doc();
    if (doc === null || typeof doc === 'string') return [];
    const pages = new Set((this.store.index()?.pages ?? []).map((page) => page.path));
    return guideBlocks(doc.markdown, doc.page.path, this.store.index()?.images ?? {}, (path) =>
      pages.has(path),
    );
  });
  protected readonly go = (url: string) => void this.router.navigateByUrl(url);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  private focused = false;

  constructor() {
    // prose.css starts with the pane, not when the page arrives, so its text is seldom held back for it.
    inject(PROSE_STYLES)();
    void this.store.load();
    effect(() => {
      this.path();
      untracked(() => this.read());
    });
    // Focus goes to the page's title once it is drawn, once per opening.
    afterRenderEffect(() => {
      const title = this.title()?.nativeElement;
      if (!title || this.focused) return;
      this.focused = true;
      title.focus({ preventScroll: true });
    });
  }

  protected async read(): Promise<void> {
    const path = this.path();
    if (!path) return;
    this.doc.set(null);
    const doc = await this.store.doc(path);
    if (path === this.path()) this.doc.set(doc);
  }

  /** Escape closes the pane, unless a dialog, a menu or a text field (a comment, the description, a title being edited) takes it first. */
  protected escape(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (
      event.defaultPrevented ||
      target?.closest?.(
        '[role="dialog"], dialog, [role="menu"], [role="listbox"], .cdk-overlay-container, input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])',
      )
    )
      return;
    this.store.close(true);
  }
}
