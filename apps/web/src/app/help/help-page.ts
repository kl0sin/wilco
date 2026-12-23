import {
  Component,
  DOCUMENT,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { HelpDoc, HelpCategory } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { Page } from '../ui/layout/page';
import { PageState } from '../ui/molecules/page-state';
import { guideBlocks } from './guide-blocks';
import { HelpArticle } from './help-article';
import { HelpStore } from './help.store';
import { CATEGORY_WORDS } from './help-words';

/**
 * A help page (help prototype, recommendation 6): a reading page with the crumbs Help › Category (both links: the home, the home on that category), the title, the `for` line under it, then the article. "On this page" (the h2s, Related left out) stands beside the article from 960 px of sheet and follows the scroll (the current item in the text's ink and weight, no edge, no fill); on a phone it folds under the title. From 1440 px of sheet the category's pages stand before it as a third column, so a wide screen is used.
 */
@Component({
  selector: 'app-help-page',
  imports: [HelpArticle, Icon, Page, PageState, RouterLink],
  host: { '(window:scroll)': 'follow()', '(window:resize)': 'follow()' },
  template: `
    <app-page width="reading">
      <nav class="wl-crumbs" aria-label="Breadcrumb" i18n-aria-label>
        <a routerLink="/help" i18n>Help</a>
        @if (known()) {
          <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
          <a routerLink="/help" [queryParams]="{ cat: category() }">{{ categoryName() }}</a>
        }
      </nav>
      @let shown = doc();
      @if (shown === 'missing') {
        <app-page-state
          kind="missing"
          heading="This help page is not there"
          i18n-heading
          message="It may have moved, or it is not written yet."
          i18n-message
        >
          <a action routerLink="/help" i18n>All help</a>
        </app-page-state>
      } @else if (shown === 'failed') {
        <app-page-state
          kind="failed"
          heading="Help"
          i18n-heading
          message="This help page could not be loaded."
          i18n-message
          (retry)="read()"
        />
      } @else if (shown === null) {
        <app-page-state
          kind="loading"
          heading="Help"
          i18n-heading
          message="Loading…"
          i18n-message
        />
      } @else {
        <div class="grid">
          <nav class="nav" aria-labelledby="help-nav-h">
            <h2 id="help-nav-h" class="rail-h">{{ categoryName() }}</h2>
            <ul>
              @for (page of siblings(); track page.path) {
                <li>
                  <a
                    [routerLink]="'/help/' + page.path"
                    [attr.aria-current]="page.path === path() ? 'page' : null"
                    >{{ page.title }}</a
                  >
                </li>
              }
            </ul>
          </nav>
          <article class="main" aria-labelledby="help-title">
            <header class="head">
              <h1 id="help-title" class="wl-page-title" tabindex="-1">{{ shown.page.title }}</h1>
              <p class="for">
                <app-icon name="person" [size]="16" /><span>{{ shown.page.for }}</span>
              </p>
            </header>
            @if (toc().length) {
              <details class="toc-narrow">
                <summary>
                  <app-icon name="chevron-right" [size]="14" /><span i18n>On this page</span>
                </summary>
                <ul class="toc">
                  @for (item of toc(); track item.id; let at = $index) {
                    <li>
                      <a
                        [href]="'#' + item.id"
                        [attr.aria-current]="at === current() ? 'location' : null"
                        (click)="jump($event, item.id)"
                        >{{ item.text }}</a
                      >
                    </li>
                  }
                </ul>
              </details>
            }
            <app-help-article [blocks]="blocks()" [go]="go" />
          </article>
          @if (toc().length) {
            <nav class="rail" aria-labelledby="help-rail-h">
              <h2 id="help-rail-h" class="rail-h" i18n>On this page</h2>
              <ul class="toc">
                @for (item of toc(); track item.id; let at = $index) {
                  <li>
                    <a
                      [href]="'#' + item.id"
                      [attr.aria-current]="at === current() ? 'location' : null"
                      (click)="jump($event, item.id)"
                      >{{ item.text }}</a
                    >
                  </li>
                }
              </ul>
            </nav>
          } @else {
            <div></div>
          }
        </div>
      }
    </app-page>
  `,
  styles: `
    .wl-crumbs {
      margin-block-end: var(--space-16);
    }
    .wl-crumbs a {
      min-block-size: var(--space-24);
      color: inherit;
      text-decoration: none;
    }
    .wl-crumbs a:hover {
      color: var(--text);
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-24) var(--space-48);
      align-items: start;
    }
    .nav,
    .rail {
      display: none;
      position: sticky;
      inset-block-start: var(--space-24);
      max-block-size: calc(100dvh - var(--space-48));
      overflow-y: auto;
    }
    @container sheet (width >= 960px) {
      .grid {
        grid-template-columns: minmax(0, 1fr) calc(var(--space-72) * 3);
      }
      .rail {
        display: block;
      }
      .toc-narrow {
        display: none;
      }
    }
    @container sheet (width >= 1440px) {
      .grid {
        grid-template-columns: calc(var(--space-72) * 3) minmax(0, 1fr) calc(var(--space-72) * 3);
      }
      .nav {
        display: block;
      }
    }
    .rail-h {
      margin: 0 0 var(--space-6);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* The current item: the text's own ink and weight, no coloured edge, no fill. */
    .nav a,
    .toc a {
      display: flex;
      align-items: center;
      min-block-size: var(--control-sm);
      padding-block: var(--space-2);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      text-decoration: none;
      text-wrap: pretty;
    }
    .nav a:hover,
    .toc a:hover,
    .nav a[aria-current],
    .toc a[aria-current] {
      color: var(--text);
    }
    .nav a[aria-current],
    .toc a[aria-current] {
      font-weight: var(--fw-semibold);
    }
    .head {
      margin-block-end: var(--space-24);
    }
    .head h1 {
      margin-block-end: var(--space-10);
      text-wrap: balance;
    }
    .head h1:focus {
      outline: none;
    }
    .for {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      max-inline-size: var(--measure-reading);
      margin: 0;
      color: var(--text2);
    }
    .for app-icon {
      margin-block-start: var(--space-2);
    }
    /* Narrower than the rail: "On this page" folds under the title. */
    .toc-narrow {
      margin-block: calc(var(--space-12) * -1) var(--space-20);
      box-shadow: var(--divider-below);
    }
    .toc-narrow summary {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--control-md);
      font-weight: var(--fw-semibold);
      cursor: pointer;
      list-style: none;
    }
    .toc-narrow summary::-webkit-details-marker {
      display: none;
    }
    .toc-narrow[open] summary app-icon {
      transform: rotate(90deg);
    }
    .toc-narrow .toc {
      padding-block-end: var(--space-10);
    }
  `,
})
export class HelpPage {
  /** The route's two parts: `/help/<category>/<page>`. */
  readonly category = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['category'] as string)),
    { requireSync: true },
  );
  readonly page = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['page'] as string)),
    { requireSync: true },
  );
  private readonly store = inject(HelpStore);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly document = inject(DOCUMENT);
  protected readonly path = computed(() => `${this.category()}/${this.page()}`);
  protected readonly doc = signal<HelpDoc | 'missing' | 'failed' | null>(null);
  /** Own keys only: `constructor` from the address is no category. */
  protected readonly known = computed(() => Object.hasOwn(CATEGORY_WORDS, this.category()));
  protected readonly categoryName = computed(() =>
    this.known() ? CATEGORY_WORDS[this.category() as HelpCategory].name : '',
  );
  protected readonly siblings = computed(() =>
    (this.store.index()?.pages ?? []).filter((page) => page.category === this.category()),
  );
  protected readonly blocks = computed(() => {
    const doc = this.doc();
    if (doc === null || typeof doc === 'string') return [];
    const pages = new Set((this.store.index()?.pages ?? []).map((page) => page.path));
    return guideBlocks(doc.markdown, doc.page.path, this.store.index()?.images ?? {}, (path) =>
      pages.has(path),
    );
  });
  protected readonly toc = computed(() =>
    this.blocks().flatMap((block) =>
      block.kind === 'heading' && block.depth === 2 && block.id !== 'related'
        ? [{ id: block.id, text: block.text }]
        : [],
    ),
  );
  protected readonly current = signal(0);
  protected readonly go = (url: string) => void this.router.navigateByUrl(url);
  private landed = '';

  constructor() {
    // prose.css starts with the page, not when its text arrives, so the text is seldom held back for it.
    inject(PROSE_STYLES)();
    void this.store.load();
    effect(() => {
      this.path();
      untracked(() => this.read());
    });
    // Once a page is drawn: the browser tab says its title, the page starts at its top, or at the heading the address names, which takes the focus as after "On this page" (a link from another help page left it on the page's title: review-phone fix round). The app's own move to the title runs before the text arrives or stops when it finds focus moved.
    afterRenderEffect(() => {
      const doc = this.doc();
      if (doc === null || typeof doc === 'string' || this.landed === doc.page.path) return;
      this.landed = doc.page.path;
      this.title.setTitle($localize`${doc.page.title}:title: – wilco`);
      const hash = decodeURIComponent(this.document.defaultView?.location.hash.slice(1) ?? '');
      const heading = hash ? this.document.getElementById(hash) : null;
      if (heading) {
        heading.scrollIntoView({ block: 'start' });
        heading.focus({ preventScroll: true });
      } else this.document.defaultView?.scrollTo(0, 0);
      this.follow();
    });
  }

  protected async read(): Promise<void> {
    const path = this.path();
    this.doc.set(null);
    const doc = await this.store.doc(path);
    if (path === this.path()) this.doc.set(doc);
  }

  /** "On this page" follows the scroll: the last heading above a third of the window is the current one. */
  protected follow(): void {
    const view = this.document.defaultView;
    if (!view) return;
    let current = 0;
    this.toc().forEach((item, at) => {
      const top = this.document.getElementById(item.id)?.getBoundingClientRect().top;
      if (top !== undefined && top < view.innerHeight / 3) current = at;
    });
    this.current.set(current);
  }

  protected jump(event: MouseEvent, id: string): void {
    event.preventDefault();
    (event.currentTarget as Element).closest('details')?.removeAttribute('open');
    const heading = this.document.getElementById(id);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
    this.document.defaultView?.history.replaceState(history.state, '', `#${id}`);
  }
}
