import { Dialog } from '@angular/cdk/dialog';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ProjectView, ViewPage } from '@wilco/contracts';
import { opensOnKey } from '../commands/page-keys';
import { SessionStore } from '../session/session.store';
import { ViewsStore, viewLink } from './views.store';
import { ToastService } from '../toasts/toast.service';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';
import { focusHeading } from '../ui/atoms/retry';
import { filtersKey, parseFilters } from './filters';
import { VIEW_WORDS } from './view-words';

/** The Ideas list's keys a view keeps: compared as a set of pairs, as the list reads them. */
const IDEA_KEY = /^(health|owner|stage|f-.+)$/;

/** Whether two saved queries ask for the same page, decided on parsed filters (and the board's scope; on Ideas the set of its pairs), case-folded as the filters match, never on strings: the text is never part of a view. */
export function sameView(a: string, b: string): boolean {
  const [one, two] = [new URLSearchParams(a), new URLSearchParams(b)];
  const key = (params: URLSearchParams) =>
    (
      filtersKey({ ...parseFilters(params), text: null }) +
      params.getAll('scope').join() +
      [
        ...new Set(
          [...params].filter(([name]) => IDEA_KEY.test(name)).map((pair) => pair.join('=')),
        ),
      ]
        .sort()
        .join('&')
    ).toLowerCase();
  return key(one) === key(two);
}

/** What the address says of a view: none asked for, one the list does not hold (removed, or another project's), or the view. Undefined while the list is on its way. */
export type OpenView = ProjectView | 'removed' | null | undefined;

/** The Showing line's view part (design 2026-11-30-wilco-views, "The Showing line's view part"), after the sentence: with filters and no view, "Save as a view" with V (or "Copy the address" for someone who may not plan); a view changed says so in words with Save for everyone, Save as a new view and Reset (Reset alone for someone who may not plan); an unchanged view naming something gone offers "Drop what no longer exists"; naming is a bare field that shows focus by its caret alone. Each act keeps focus on a control or the heading, and its toast is shown once the navigation it causes has resolved. */
@Component({
  selector: 'app-view-line',
  imports: [KeyCap, LinkDirective],
  host: { '(document:keydown)': 'key($event)' },
  template: `
    @if (naming(); as naming) {
      <span class="naming">
        <input
          #field
          class="name"
          autocomplete="off"
          maxlength="60"
          [attr.aria-label]="naming === 'rename' ? words.renameLabel : words.nameLabel"
          [attr.aria-invalid]="error() ? true : null"
          [placeholder]="naming === 'rename' ? words.renamePlaceholder : words.namePlaceholder"
          [value]="draft()"
          (input)="typed($event)"
          (keydown.enter)="$event.preventDefault(); submit()"
          (keydown.escape)="$event.preventDefault(); close()"
        />
        <span class="hint"
          ><app-key-cap [key]="'↵'" /><span class="hint-words">{{
            naming === 'rename' ? words.renamesFor : words.savesFor(projectName())
          }}</span></span
        >
        <button type="button" appLink class="act" (click)="close()">{{ words.cancel }}</button>
        @if (error(); as error) {
          <span class="error" role="alert">{{ error }}</span>
        }
      </span>
    } @else {
      @let shown = view();
      @if (shown === 'removed') {
        <span class="said">{{ words.removed }}</span>
      }
      @if (shown && shown !== 'removed') {
        @if (changed()) {
          @if (mayPlan()) {
            <span class="said" i18n
              ><b>{{ shown.name }}</b> changed, for you until it is saved.</span
            >
          } @else {
            <span class="said" i18n
              ><b>{{ shown.name }}</b> changed, for you only.</span
            >
          }
          @if (mayPlan()) {
            <button type="button" appLink class="act" (click)="saveForEveryone(shown)">
              {{ words.saveForEveryone }}
            </button>
            <button
              type="button"
              appLink
              class="act"
              [attr.aria-keyshortcuts]="'V'"
              data-names
              (click)="open('new', $any($event.currentTarget))"
            >
              {{ words.saveAsNew }}
            </button>
          }
          <button type="button" appLink class="act" (click)="reset(shown)">
            {{ words.reset }}
          </button>
        } @else if (gone() && mayPlan() && kept() !== '') {
          <!-- Only while something would remain: a view keeps at least one value. -->
          <button type="button" appLink class="act" (click)="drop(shown)">
            {{ words.dropGone }}
          </button>
        }
      } @else if (shown !== undefined && filtered()) {
        @if (!mayPlan()) {
          <button type="button" appLink class="act" (click)="copyAddress()">
            {{ words.copyTheAddress }}
          </button>
        } @else if (!gone()) {
          <button
            type="button"
            appLink
            class="act"
            [attr.aria-keyshortcuts]="'V'"
            data-names
            (click)="open('new', $any($event.currentTarget))"
          >
            {{ words.saveAsView }}</button><app-key-cap [key]="'V'" />
        }
      }
    }
  `,
  styles: `
    /* At the Showing line's end, after its sentence (the prototype's view line). */
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-14);
      min-inline-size: 0;
      margin-inline-start: auto;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    :host:empty {
      display: none;
    }
    .said b {
      color: var(--text2);
      font-weight: var(--fw-semibold);
    }
    /* The view's acts: quiet words in the second text colour, underlined on hover and focus (the prototype's view line). */
    .act {
      color: var(--text2);
      font-weight: var(--fw-ui);
      text-decoration-line: none;
    }
    .act:is(:hover, :focus-visible) {
      color: var(--text);
      text-decoration-line: underline;
      text-decoration-color: var(--control-ring);
    }
    app-key-cap {
      margin-inline-start: calc(-1 * var(--space-8));
    }
    .naming {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-14);
      min-inline-size: 0;
    }
    /* The name: a bare field, focus shown by the caret alone, in the accent colour: no ring, no box, no outline. */
    .name {
      --name-width: 220px;
      inline-size: var(--name-width);
      min-block-size: var(--space-24);
      max-inline-size: 100%;
      min-inline-size: 0;
      padding: 0;
      border: 0;
      outline: 0;
      background: none;
      font: inherit;
      color: var(--text);
      caret-color: var(--accent);
    }
    .name::placeholder {
      color: var(--text3);
    }
    .name:focus,
    .name:focus-visible {
      outline: 0;
      box-shadow: none;
    }
    .hint {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .hint app-key-cap {
      margin: 0;
    }
    .error {
      flex-basis: 100%;
      color: var(--danger-text);
    }
    @media (width < 640px) {
      :host,
      .naming {
        flex-basis: 100%;
      }
      .name {
        flex: 1 1 100%;
        inline-size: auto;
      }
      .hint-words {
        display: none;
      }
    }
    /* No key to press on a touch screen: "↵ saves it for everyone" goes whole, as the key cap does (flow fix review I2). */
    @media (hover: none) {
      .hint {
        display: none;
      }
    }
  `,
})
export class ViewLine {
  readonly page = input.required<ViewPage>();
  readonly projectKey = input.required<string>();
  /** The organisation's Ideas, whose Ideas views open at `/ideas`. */
  private readonly orgIdeas = computed(() => this.session.ideasBoard()?.key ?? null);
  private readonly session = inject(SessionStore);
  readonly projectName = input.required<string>();
  readonly mayPlan = input(false);
  /** The view the address has open (`view`), as the page resolved it. */
  readonly view = input<OpenView>(null);
  /** The page shows filters a view could keep. */
  readonly filtered = input(false);
  /** The address names something that no longer exists. */
  readonly gone = input(false);
  /** The page's filters as a view keeps them (canonical). */
  readonly query = input('');
  /** The same without the values that no longer exist: what Drop saves. */
  readonly kept = input('');

  protected readonly words = VIEW_WORDS;
  private readonly store = inject(ViewsStore);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialogs = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  protected readonly naming = signal<'new' | 'rename' | null>(null);
  protected readonly draft = signal('');
  protected readonly error = signal<string | null>(null);
  /** Where focus goes back when naming closes. */
  private opener: HTMLElement | null = null;
  protected readonly changed = computed(() => {
    const view = this.view();
    return !!view && view !== 'removed' && !sameView(view.query, this.query());
  });
  /** V opens naming: filters and no view, or a changed one, for someone who may plan, nothing gone. */
  private readonly mayName = computed(() => {
    const view = this.view();
    if (!this.mayPlan() || !this.filtered()) return false;
    return view === null || view === 'removed' ? !this.gone() : this.changed();
  });

  constructor() {
    // The sidebar's Rename, for the view open here.
    effect(() => {
      const asked = this.store.renaming();
      const view = this.view();
      if (!asked || !view || view === 'removed' || view.id !== asked) return;
      untracked(() => {
        this.store.renaming.set(null);
        this.open('rename', null, view.name);
      });
    });
  }

  protected key(event: KeyboardEvent): void {
    if (this.naming() || !this.mayName()) return;
    if (!opensOnKey(event, this.dialogs.openDialogs.length, 'v')) return;
    event.preventDefault();
    this.open('new', null);
  }

  /** Opens the name field, the caret at its end; focus goes back to `from` (or where it was) on Cancel. */
  protected open(mode: 'new' | 'rename', from: HTMLElement | null, name = ''): void {
    const at = document.activeElement;
    this.opener = from ?? (at instanceof HTMLElement && at !== document.body ? at : null);
    this.draft.set(name);
    this.error.set(null);
    this.naming.set(mode);
    afterNextRender(() => this.focusField(), { injector: this.injector });
  }

  private focusField(): void {
    const field = this.field()?.nativeElement;
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }

  protected typed(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
    if (this.error()) this.error.set(null);
  }

  protected close(): void {
    this.naming.set(null);
    this.error.set(null);
    const back = this.opener;
    afterNextRender(
      () => {
        // The button that opened the field is drawn again in its place: focus goes to it.
        const again = back?.hasAttribute('data-names')
          ? this.host.querySelector<HTMLElement>('[data-names]')
          : null;
        const target = back?.isConnected ? back : again;
        if (target) target.focus();
        else focusHeading(this.page$());
      },
      { injector: this.injector },
    );
  }

  /** The page this line is on, for its heading. */
  private page$(): HTMLElement {
    return this.host.closest<HTMLElement>('main') ?? document.body;
  }

  private refused(code: string, name = ''): void {
    this.error.set(
      code === 'view_name_taken'
        ? VIEW_WORDS.nameTaken(this.projectName())
        : code === 'views_full'
          ? VIEW_WORDS.full(this.projectName())
          : this.store.refusal(code, name),
    );
    afterNextRender(() => this.focusField(), { injector: this.injector });
  }

  protected async submit(): Promise<void> {
    const name = this.draft().trim();
    if (!name) {
      this.error.set(VIEW_WORDS.needsName);
      return;
    }
    const view = this.view();
    if (this.naming() === 'rename' && view && view !== 'removed') return this.rename(view, name);
    const key = this.projectKey();
    const project = this.projectName();
    const result = await this.store.create(key, this.page(), name, this.query());
    if (!result.ok) return this.refused(result.error.code);
    const made = result.data;
    this.naming.set(null);
    await this.go({ view: made.id });
    this.settle();
    this.toasts.show(VIEW_WORDS.saved(made.name, project), 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.store.undo(
          key,
          project,
          made.id,
          made.name,
          VIEW_WORDS.undoRemoved(made.name),
          () => this.store.discard(key, made.id, made.version),
          () => this.go({ view: null }),
        ),
    });
  }

  private async rename(view: ProjectView, name: string): Promise<void> {
    const key = this.projectKey();
    const project = this.projectName();
    if (name === view.name) {
      this.naming.set(null);
      this.settle();
      return;
    }
    const result = await this.store.change(key, view, { name });
    if (!result.ok) return this.refused(result.error.code, view.name);
    this.naming.set(null);
    this.settle();
    this.toasts.show(VIEW_WORDS.renamed(name), 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.store.undo(
          key,
          project,
          view.id,
          view.name,
          VIEW_WORDS.undoRenamed(view.name),
          () => this.store.change(key, result.data, { name: view.name }),
        ),
    });
  }

  protected async saveForEveryone(view: ProjectView): Promise<void> {
    const key = this.projectKey();
    const project = this.projectName();
    const result = await this.store.change(key, view, { query: this.query() });
    if (!result.ok) {
      this.toasts.show(this.store.refusal(result.error.code, view.name));
      return;
    }
    this.settle();
    this.toasts.show(VIEW_WORDS.savedForEveryone(view.name), 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.store.undo(key, project, view.id, view.name, VIEW_WORDS.undoBack(view.name), () =>
          this.store.change(key, result.data, { query: view.query }),
        ),
    });
  }

  protected async drop(view: ProjectView): Promise<void> {
    const key = this.projectKey();
    const project = this.projectName();
    const result = await this.store.change(key, view, { query: this.kept() });
    if (!result.ok) {
      this.toasts.show(this.store.refusal(result.error.code, view.name));
      return;
    }
    const link = viewLink(key, result.data, this.orgIdeas());
    await this.router.navigate(link.commands, { queryParams: link.queryParams });
    this.settle();
    this.toasts.show(VIEW_WORDS.dropped(view.name), 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.store.undo(key, project, view.id, view.name, VIEW_WORDS.undoBack(view.name), () =>
          this.store.change(key, result.data, { query: view.query }),
        ),
    });
  }

  protected async reset(view: ProjectView): Promise<void> {
    const link = viewLink(this.projectKey(), view, this.orgIdeas());
    await this.router.navigate(link.commands, { queryParams: link.queryParams });
    this.settle();
  }

  protected copyAddress(): void {
    void this.store.copy(this.router.url);
  }

  /** The address's `view`, set or taken away, the rest kept. */
  private go(queryParams: { view: string | null }): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  /** After an act took its control away, focus goes to the page's heading, never the body. */
  private settle(): void {
    afterNextRender(
      () => {
        const at = document.activeElement;
        if (!at || at === document.body || !at.isConnected) focusHeading(this.page$());
      },
      { injector: this.injector },
    );
  }
}

/** The document title while a view is open ("Customer bugs · DSP board – wilco"), set after the router's own title for the navigation; with no view the router's title stands. Call in an injection context. */
export function viewTitle(title: () => string | null): void {
  const titles = inject(Title);
  const injector = inject(Injector);
  effect(() => {
    const text = title();
    if (text === null) return;
    untracked(() => afterNextRender(() => titles.setTitle(text), { injector }));
  });
}

/** A saved view's page before its name in the page's title row ("Board ›"): a link to the page with no filters, then a quiet › hidden from screen readers. */
@Component({
  selector: 'app-view-crumb',
  imports: [RouterLink],
  template: `<a [routerLink]="link()">{{ label() }}</a
    ><span class="sep" aria-hidden="true">›</span>`,
  styles: `
    :host {
      display: contents;
    }
    /* A 24 px target (WCAG 2.5.8): padded and pulled back by the same, so the title's row keeps its height. */
    a {
      --crumb-pad: calc((var(--space-24) - 1lh) / 2);
      display: inline-block;
      padding-block: var(--crumb-pad);
      margin-block: calc(-1 * var(--crumb-pad));
      border-radius: var(--radius-xs);
      color: inherit;
      text-decoration: none;
      transition: var(--transition-colors);
    }
    a:hover {
      color: var(--text);
    }
    .sep {
      color: var(--text3);
    }
  `,
})
export class ViewCrumb {
  readonly label = input.required<string>();
  readonly link = input.required<readonly string[]>();
}
