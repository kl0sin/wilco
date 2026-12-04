import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HELP_CATEGORIES, type HelpCategory, type HelpPage, searchHelp } from '@wilco/contracts';
import { CodeBlock } from '../ui/atoms/code-block';
import { CATEGORY_WORDS, assistantLine } from './help-words';

export type HelpChoice = HelpCategory | 'all';

/**
 * What the help home shows under its field (help prototype, recommendation 4). Nothing typed: every category with its pages, title and one line each, in as many columns as the width holds (a category with no pages yet is left out when every category shows). Typed: one list, best first, the category and why it matched at the row's end, "for Admins" on an Admin page. Nothing found: says so and offers the line for the person's assistant, which reads the same guide. Presentational: the home gives the index, the words and the category.
 */
@Component({
  selector: 'app-help-results',
  imports: [CodeBlock, RouterLink],
  template: `
    @if (!query().trim()) {
      <div class="cats" [class.one]="category() !== 'all'">
        @for (group of browse(); track group.id) {
          <section class="cat" [attr.aria-labelledby]="'help-cat-' + group.id">
            <h2 [id]="'help-cat-' + group.id">{{ words[group.id].name }}</h2>
            <p class="cat-line">{{ words[group.id].line }}</p>
            @if (group.pages.length) {
              <ul class="pages">
                @for (page of group.pages; track page.path) {
                  <li>
                    <a class="pt" [routerLink]="'/help/' + page.path">{{ page.title }}</a><span
                      class="sum"
                      >{{ page.summary }}</span
                    >
                  </li>
                }
              </ul>
            } @else {
              <p class="sum" i18n>No pages here yet.</p>
            }
          </section>
        }
      </div>
      @if (adminNote()) {
        <p class="foot-note" i18n>Pages for Admins show when you search for them.</p>
      }
    } @else if (found().length) {
      <h2 class="tw:sr-only" i18n>Results</h2>
      <ul class="results">
        @for (hit of found(); track hit.page.path) {
          <li>
            <div class="words">
              <a class="pt" [routerLink]="'/help/' + hit.page.path">{{ hit.page.title }}</a>
              <p class="sum">{{ hit.page.summary }}</p>
            </div>
            <p class="where">{{ where(hit.page.category, hit.matched) }}</p>
          </li>
        }
      </ul>
    } @else {
      <div class="no-match">
        @if (category() === 'all') {
          <h2 i18n>Nothing in the guide matches “{{ query().trim() }}”</h2>
          <p i18n>
            Try other words, or ask your assistant: it reads the same guide, and can look at your
            issues too.
          </p>
        } @else {
          <h2 i18n>
            Nothing in the guide matches “{{ query().trim() }}” in
            {{ categoryName() }}
          </h2>
          <p>
            <button type="button" class="link-btn" (click)="everyCategory.emit()" i18n>
              Search every category</button
            ><span i18n
              >, or ask your assistant: it reads the same guide, and can look at your issues
              too.</span
            >
          </p>
        }
        <app-code-block
          [code]="line()"
          label="Line for your assistant"
          i18n-label
          caption="Line for your assistant"
          i18n-caption
          [captionIcon]="'copy'"
          wrap
        />
        <p class="quiet-line">
          <span i18n>No assistant yet?</span>&ngsp;<a routerLink="/connect" i18n
            >Connect your assistant</a
          >.
        </p>
      </div>
    }
  `,
  styles: `
    :host {
      --help-link-offset: 3px;
      display: block;
    }
    h2 {
      margin: 0;
      /* Between the name size and the section title, as the prototype's category heads. */
      font-size: calc(var(--fs-name) + var(--space-4));
      line-height: calc(var(--lh-name) + var(--space-4));
      font-weight: var(--fw-strong);
    }
    .cats {
      column-width: calc(var(--space-72) * 4 + var(--space-24));
      column-gap: var(--space-48);
    }
    .cats.one {
      columns: auto;
    }
    .cats.one .pages {
      column-width: calc(var(--space-72) * 5);
      column-gap: var(--space-48);
    }
    .cat {
      break-inside: avoid;
      padding-block-end: var(--space-32);
    }
    .cat-line {
      margin: var(--space-2) 0 var(--space-10);
      color: var(--text2);
    }
    .pages,
    .results {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .pages li {
      display: flex;
      flex-direction: column;
      padding-block: var(--space-6);
      break-inside: avoid;
    }
    .pt {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      min-block-size: var(--space-24);
      font-weight: var(--fw-semibold);
      color: var(--text);
      text-decoration: none;
    }
    .pt:hover {
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--help-link-offset);
    }
    .sum {
      margin: 0;
      color: var(--text2);
      text-wrap: pretty;
    }
    .foot-note,
    .quiet-line {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .quiet-line a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      color: var(--text2);
    }
    .results li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, auto);
      gap: var(--space-2) var(--space-32);
      align-items: baseline;
      padding-block: var(--space-12);
      box-shadow: var(--divider-below);
    }
    .words {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .results .pt {
      font-size: var(--fs-emphasis);
    }
    .where {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    @media (width < 640px) {
      .results li {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .no-match {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: var(--measure-prose);
    }
    .no-match > p {
      margin: 0;
      color: var(--text2);
    }
    .link-btn {
      min-block-size: var(--space-24);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: var(--fw-ui);
      color: var(--text);
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--help-link-offset);
      cursor: pointer;
    }
  `,
})
export class HelpResults {
  readonly pages = input.required<readonly HelpPage[]>();
  readonly query = input.required<string>();
  readonly category = input.required<HelpChoice>();
  /** The person administers something: the Admin category is browsed too. */
  readonly admin = input(false);
  /** "Search every category" on a miss inside one. */
  readonly everyCategory = output<void>();
  protected readonly words = CATEGORY_WORDS;
  protected readonly found = computed(() => {
    const category = this.category();
    return searchHelp(this.pages(), this.query(), category === 'all' ? undefined : category);
  });
  protected readonly browse = computed(() => {
    const category = this.category();
    return HELP_CATEGORIES.filter((id) => (category === 'all' ? true : id === category))
      .filter((id) => id !== 'admin' || this.admin())
      .map((id) => ({ id, pages: this.pages().filter((page) => page.category === id) }))
      .filter((group) => category !== 'all' || group.pages.length > 0);
  });
  protected readonly adminNote = computed(
    () =>
      !this.admin() &&
      this.category() === 'all' &&
      this.pages().some((page) => page.category === 'admin'),
  );
  protected readonly categoryName = computed(() => {
    const category = this.category();
    return category === 'all' ? '' : CATEGORY_WORDS[category].name;
  });
  protected readonly line = computed(() => assistantLine(this.query()));

  protected where(category: HelpCategory, matched: string | null): string {
    const name = CATEGORY_WORDS[category].name;
    const why = matched ? $localize`${name}:category: · matches “${matched}:words:”` : name;
    return category === 'admin' ? $localize`${why}:where: · for Admins` : why;
  }
}
