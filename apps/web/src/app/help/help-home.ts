import { Location } from '@angular/common';
import {
  Component,
  DOCUMENT,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { HELP_CATEGORIES, type HelpCategory, searchHelp } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { Icon } from '../ui/atoms/icon';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { HelpStore } from './help.store';
import { type HelpChoice as Choice, HelpResults } from './help-results';
import { CATEGORY_WORDS } from './help-words';

/**
 * The help home (help prototype, recommendation 4): a reading page, "What do you want to do?" over one field that filters as you type (the caret its only focus mark), the categories as one-choice segments (Admin only for people who administer something; its pages are still found by search, marked "for Admins"). Empty field: every category with its pages, title and one line each, in as many columns as the width holds. Typing: one list, best first, the category and why it matched at the row's end. Nothing found: says so and offers the line for the person's assistant, which reads the same guide. The words and the category live in the address (`?q=`, `?cat=`), replaced as they change.
 */
@Component({
  selector: 'app-help-home',
  imports: [HelpResults, Icon, Page, PageHeader, PageState],
  template: `
    <app-page width="reading">
      <app-page-header
        heading="Help"
        i18n-heading
        lead="How wilco works and where things are"
        i18n-lead
      />
      <div class="ask">
        <label class="ask-label" for="help-q" i18n>What do you want to do?</label>
        <div class="field">
          <app-icon name="search" [size]="16" />
          <input
            #field
            id="help-q"
            type="search"
            autocomplete="off"
            spellcheck="false"
            maxlength="200"
            [placeholder]="placeholder"
            [attr.aria-controls]="'help-results'"
            [value]="query()"
            (input)="type(field.value)"
          />
        </div>
        <fieldset class="wl-choice">
          <legend class="tw:sr-only" i18n>Category</legend>
          @for (choice of choices(); track choice.id) {
            <label class="wl-btn wl-btn--ghost wl-btn--sm"
              ><input
                class="tw:sr-only"
                type="radio"
                name="help-category"
                [value]="choice.id"
                [checked]="category() === choice.id"
                (change)="choose(choice.id)"
              />{{ choice.name }}</label
            >
          }
        </fieldset>
      </div>
      <p class="tw:sr-only" role="status">{{ said() }}</p>
      <div id="help-results">
        @if (store.failed()) {
          <app-page-state
            kind="failed"
            message="Help could not be loaded."
            i18n-message
            (retry)="store.load()"
          />
        } @else if (!store.index()) {
          <app-page-state kind="loading" message="Loading help…" i18n-message />
        } @else {
          <app-help-results
            [pages]="store.index()?.pages ?? []"
            [query]="query()"
            [category]="category()"
            [admin]="admin()"
            (everyCategory)="choose('all')"
          />
        }
      </div>
    </app-page>
  `,
  styles: `
    .ask {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      margin-block-end: var(--space-32);
    }
    .ask-label {
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    /* A writing field shows focus with the caret only, no ring. */
    .field {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      max-inline-size: calc(var(--measure-prose) + var(--space-72));
      min-block-size: var(--control-xl);
      padding-inline: var(--space-14);
      border-radius: var(--radius-pill);
      background: var(--field);
      box-shadow: var(--ring-control);
      color: var(--text3);
    }
    .field input {
      flex: 1;
      min-inline-size: 0;
      align-self: stretch;
      padding: 0;
      border: 0;
      outline: 0;
      background: none;
      font: inherit;
      font-size: var(--fs-emphasis);
      color: var(--text);
      caret-color: var(--accent);
    }
    .field input::placeholder {
      color: var(--text3);
    }
    .field input::-webkit-search-cancel-button {
      display: none;
    }
    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
    }
  `,
})
export class HelpHome {
  /** The address's words and category (`?q=`, `?cat=`); a repeated one counts its first value. */
  readonly q = toSignal(
    inject(ActivatedRoute).queryParams.pipe(
      map((values) => [values['q'] as string | string[] | undefined].flat()[0]),
    ),
    { requireSync: true },
  );
  readonly cat = toSignal(
    inject(ActivatedRoute).queryParams.pipe(
      map((values) => [values['cat'] as string | string[] | undefined].flat()[0]),
    ),
    { requireSync: true },
  );
  protected readonly store = inject(HelpStore);
  private readonly session = inject(SessionStore);
  private readonly location = inject(Location);
  /** Organisation Owners and Admins, and the Admins of a project (the rules say `administer` on Project for each). */
  protected readonly admin = computed(() => this.session.can('administer', 'Project'));
  protected readonly query = linkedSignal(() => this.q() ?? '');
  protected readonly category = linkedSignal<Choice>(() => {
    const cat = this.cat() as HelpCategory | undefined;
    return cat && HELP_CATEGORIES.includes(cat) && (cat !== 'admin' || this.admin()) ? cat : 'all';
  });
  protected readonly choices = computed(() => [
    { id: 'all' as Choice, name: $localize`All` },
    ...HELP_CATEGORIES.filter((id) => id !== 'admin' || this.admin()).map((id) => ({
      id: id as Choice,
      name: CATEGORY_WORDS[id].name,
    })),
  ]);
  private readonly pages = computed(() => this.store.index()?.pages ?? []);
  protected readonly found = computed(() => {
    const category = this.category();
    return searchHelp(this.pages(), this.query(), category === 'all' ? undefined : category);
  });
  protected readonly said = computed(() => {
    if (!this.store.index() || !this.query().trim()) return '';
    return this.found().length ? $localize`Results updated.` : $localize`Nothing found.`;
  });
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** Whole on a phone too: the short example under 640 px. */
  protected readonly placeholder = inject(DOCUMENT).defaultView?.matchMedia?.('(width < 640px)')
    .matches
    ? $localize`For example: ship a release`
    : $localize`For example: ship a release, fix version, connect Claude`;

  constructor() {
    void this.store.load();
    // Help is opened to ask: the field takes focus (the app then leaves it there, not on the heading).
    afterNextRender(() => this.field().nativeElement.focus());
  }

  protected type(value: string): void {
    this.query.set(value);
    this.write();
  }

  protected choose(id: Choice): void {
    this.category.set(id);
    this.write();
    if (id === 'all') this.field().nativeElement.focus();
  }

  private write(): void {
    const params = new URLSearchParams();
    if (this.query()) params.set('q', this.query());
    if (this.category() !== 'all') params.set('cat', this.category());
    this.location.replaceState('/help', params.toString());
  }
}
