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
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { Mark } from '../ui/atoms/mark';
import { ResultSummary } from '../ui/atoms/result-summary';
import { FilterBar, type FilterChange } from './filter-bar';
import {
  filterPairs,
  filterParams,
  filtersKey,
  hasFilters,
  matches,
  nameIn,
  NO_FILTERS,
  parseFilters,
  summary,
  type Filters,
} from './filters';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { TypeIcon } from '../ui/atoms/type-icon';
import { IssueListStore } from './issue-list.store';
import { IssueList } from './issue-list';
import { mayWork } from './project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;
const UPDATE_FAILED = $localize`The issues could not be updated. Try again.`;
const NOTHING = $localize`Nothing matches these filters.`;

/** Whether the address holds exactly the canonical filters, compared as values (an encoding difference is no difference), unknown keys included. */
const canonical = (params: ParamMap, filters: Filters): boolean =>
  JSON.stringify(params.keys.flatMap((key) => params.getAll(key).map((value) => [key, value]))) ===
  JSON.stringify(filterPairs(filters));

/** The issue list (issue-list-c frames 02 to 13): one header while loading, failed and ready (the project tile and name, or a waiting tile and the key), the private line and the actions at the heading's top (filters frame 10), then the list, its skeleton, the failure or the empty state. */
@Component({
  selector: 'app-issue-list-page',
  imports: [
    RouterLink,
    ButtonDirective,
    LinkDirective,
    InputDirective,
    TypeIcon,
    ProjectTile,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    Banner,
    IssueList,
    Icon,
    Mark,
    FilterBar,
    ResultSummary,
  ],
  providers: [IssueListStore],
  host: { '(animationstart)': 'sawWait($event)' },
  templateUrl: './issue-list-page.html',
  styles: `
    /* The archived banner above the header (settings-issue-fields frame 09). */
    .archived {
      margin-block-end: var(--space-24);
    }
    app-page-header {
      --page-header-space: var(--space-24);
      --page-header-align: flex-start;
      /* Narrower than this beside Members and the quick-add, the heading breaks inside its words: the actions go under it instead (640 to about 850). */
      --page-header-heading-min: 320px;
    }
    /* The tile on the heading's first line, as the actions are (a long name wraps under it). */
    .heading {
      --issue-list-tile: 48px;
      display: flex;
      align-items: flex-start;
      gap: var(--space-16);
      min-inline-size: 0;
    }
    .heading h1 {
      margin-block-start: var(--space-2);
      min-inline-size: 0;
      overflow-wrap: break-word;
    }
    /* The tile's place while the project is not known: the skeleton while loading, still after a failure. */
    .tile-wait {
      flex-shrink: 0;
      inline-size: var(--issue-list-tile);
      block-size: var(--issue-list-tile);
      border-radius: 30%;
    }
    .tile-wait:not(.wl-skeleton) {
      background: var(--strip-track);
    }
    /* The actions centred on the heading's tile row, and on each other (the 32 px Members beside the 36 px field). */
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      padding-block-start: var(--space-6);
      min-inline-size: 0;
    }
    /* Shrinks below the field's width when the head wraps at a narrow width, so the field stays inside the gutter. */
    .add-box {
      --quick-add-width: 320px;
      position: relative;
      min-inline-size: 0;
    }
    /* The pill field with its plus inside, at the start: the quick-add until it becomes a molecule. */
    .add {
      position: relative;
      display: block;
      inline-size: var(--quick-add-width);
      max-inline-size: 100%;
      color: var(--text2);
    }
    .add app-icon {
      position: absolute;
      align-items: center;
      inset-block: 0;
      inset-inline-start: var(--space-14);
      margin-block: auto;
      pointer-events: none;
    }
    .add input {
      --input-pad-start: var(--space-36);
    }
    /* Under the field, out of the flow, so the field keeps its place; empty, it takes no room. */
    .added {
      position: absolute;
      inset-block-start: 100%;
      inset-inline-end: 0;
      margin-block-start: var(--space-6);
      margin-inline-end: var(--space-14);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      color: var(--text2);
    }
    /* The private project's line under the heading (filters mockup frame 10): the lock, then "Private." in the text colour. */
    .private {
      margin: 0;
    }
    .private app-icon {
      display: inline-flex;
      vertical-align: calc(-1 * var(--space-2));
      margin-inline-end: var(--space-6);
    }
    .private b {
      color: var(--text);
      font-weight: var(--fw-strong);
    }
    /* The bar, then the summary line with Clear filters at its end (filters frames 01 and 02). */
    app-filter-bar {
      margin-block-end: var(--space-12);
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-4) var(--space-16);
      margin-block-end: var(--space-12);
    }
    .summary-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4) var(--space-16);
    }
    /* Three type tiles, tilted a little, for the issues to come (list frames 04 and 05). */
    .art {
      display: flex;
      gap: var(--space-8);
    }
    .art-tile {
      --art-tile: 38px;
      --art-tilt: 4deg;
      display: grid;
      place-items: center;
      inline-size: var(--art-tile);
      block-size: var(--art-tile);
      border-radius: var(--radius-lg);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .art-tile:first-child {
      rotate: calc(-1 * var(--art-tilt));
    }
    .art-tile:last-child {
      rotate: var(--art-tilt);
    }
    @media (width < 640px) {
      .tools,
      .add-box,
      .add {
        inline-size: 100%;
      }
      .tools {
        padding-block-start: 0;
      }
      .added {
        position: static;
        margin-inline-end: 0;
        text-align: end;
      }
      /* Empty, it takes no room, yet stays a live region in the tree, so the first "Added" is said. */
      .added:empty {
        margin: 0;
      }
    }
  `,
})
export class IssueListPage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueListStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionStore);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The URL is the only place the filters live (milestone 6 decision 47); equal canonical filters are one value, so they never ask again. */
  protected readonly filters = computed(() => parseFilters(this.params()), {
    equal: (a, b) => filtersKey(a) === filtersKey(b),
  });
  protected readonly filtered = computed(() => hasFilters(this.filters()));
  /** What the rows on screen show: while a change is on its way the line keeps its sentence (and says "Updating…" once the wait lasts). */
  protected readonly summary = computed(() =>
    summary(this.store.shown(), (id) => nameIn(this.store.people(), id)),
  );
  /** An emptied list is said to be empty, while the line keeps saying what was asked for (filters frame 08). */
  protected readonly spoken = computed(() => (this.matchedNothing() ? NOTHING : null));
  /** The rows on screen are a filtered list with nothing in it. */
  protected readonly matchedNothing = computed(
    () => hasFilters(this.store.shown()) && this.store.items().length === 0,
  );
  protected readonly nothing = NOTHING;
  private readonly bar = viewChild(FilterBar);
  /** The last filter change could not be loaded: the address holds filters the rows do not, and the summary line offers Try again until a refresh answers. */
  protected readonly updateFailed = signal(false);
  protected readonly added = signal('');
  /** A create is on its way: Enter again sends nothing. */
  protected readonly busy = signal(false);
  /** From the caller's role in the project (decision 6), never the session's rules. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()));
  protected readonly retry = new Retry();
  /** The skeleton came into sight (its delayed fade began): the rows that follow it fade in; a quick answer arrives with the page enter alone (4.2). */
  protected readonly waited = signal(false);
  protected readonly emptyHeading = {
    add: $localize`Start with the first issue`,
    watch: $localize`Nothing here yet`,
  };
  protected readonly emptyLead = {
    add: $localize`No issues yet. Add the first one above.`,
    watch: $localize`Ask a project Admin or Member to add the first issue.`,
  };
  /** Inside the art's aria-hidden box, so never said; translated all the same. */
  protected readonly artTypes = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
  ] as const;
  /** Where the last page that Show more brought starts: its rows stagger from their own first one. */
  protected readonly batchStart = signal(0);
  private readonly list = viewChild(IssueList);

  constructor() {
    let shownKey: string | null = null;
    effect(() => {
      const key = this.key();
      const filters = this.filters();
      untracked(() => {
        // Other filters for the list on screen: only the list is asked again, its rows kept until the answer.
        if (key === shownKey && this.store.state() === 'ready') {
          void this.refresh(filters);
          return;
        }
        shownKey = key;
        this.updateFailed.set(false);
        // Another project: nothing said about the last one, and its add no longer blocks this one.
        this.added.set('');
        this.busy.set(false);
        this.waited.set(false);
        this.batchStart.set(0);
        // …nor does a Try again still on its way for it hold the failed state up.
        this.retry.forget();
        void this.store.load(key, filters);
      });
    });
    // A pasted or old address: written once in its canonical form, in place (no history entry); the filters it means are the same, so nothing is asked again.
    effect(() => {
      const params = this.params();
      const filters = this.filters();
      untracked(() => {
        if (!canonical(params, filters)) void this.navigate(filters, false);
      });
    });
  }

  protected change({ filters, push }: FilterChange): void {
    if (filtersKey(filters) !== filtersKey(this.filters())) void this.navigate(filters, push);
  }

  /** Clear filters is a gesture of its own (a history entry); the control that had focus goes with the filters (the summary line's at once, the empty result's when the answer comes), so focus goes to the text field (filters frame 09), which outlives the change. When the answer takes the bar away too (a project with no issues at all), the refresh puts focus on the heading. */
  protected async clear(): Promise<void> {
    await this.navigate(NO_FILTERS, true);
    afterNextRender(
      () => {
        const bar = this.bar();
        if (bar) bar.focusText();
        else focusHeading(this.host);
      },
      { injector: this.injector },
    );
  }

  /** The summary line's Try again after a failed filter change: the address's filters, asked again; nothing while a refresh is on its way. */
  protected againFilters(): void {
    if (!this.store.refreshing()) void this.refresh(this.filters());
  }

  private navigate(filters: Filters, push: boolean): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: filterParams(filters),
      replaceUrl: !push,
    });
  }

  private async refresh(filters: Filters): Promise<void> {
    // Rows swap without motion on a filter change (design system 4.2, B4).
    this.waited.set(false);
    this.batchStart.set(0);
    const done = await this.store.refresh(filters);
    if (done === null) return;
    this.updateFailed.set(!done);
    if (!done) {
      this.toasts.show(UPDATE_FAILED);
      return;
    }
    if (this.toasts.message() === UPDATE_FAILED) this.toasts.dismiss();
    // The answer took away the control that had focus (the bar of an emptied project, Try again, a row): focus goes to the heading.
    refocusAfterRender(this.injector, this.host);
  }

  protected want(what: 'people' | 'labels'): void {
    void (what === 'people' ? this.store.loadPeople() : this.store.loadLabels());
  }

  protected async add(field: HTMLInputElement): Promise<void> {
    const title = field.value.trim();
    if (title === '' || this.busy()) return;
    const key = this.key();
    this.busy.set(true);
    try {
      const me = this.session.person()?.id ?? null;
      const result = await this.store.add(title, (item) => matches(item, this.filters(), me));
      // The person moved to another project meanwhile: this answer is not about what they see.
      if (this.key() !== key) return;
      if (!result.ok) {
        this.added.set('');
        // A 403 or an archived project read the project again: when quick add went with it, focus goes to the heading.
        if (!this.mayAdd()) refocusAfterRender(this.injector, this.host);
        this.toasts.show(
          result.status === 403
            ? $localize`Only people with access can add issues here.`
            : result.error.code === 'project_archived'
              ? $localize`This project is archived.`
              : $localize`The issue was not added. Press Enter to try again.`,
        );
        return;
      }
      this.toasts.dismiss();
      // Not what the person typed meanwhile.
      if (field.value.trim() === title) field.value = '';
      this.added.set(
        matches(result.data, this.filters(), me)
          ? $localize`Added ${result.data.key}:key:.`
          : $localize`Added ${result.data.key}:key:. It is hidden by your filters.`,
      );
    } finally {
      if (this.key() === key) this.busy.set(false);
    }
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key(), this.filters()));
  }

  protected sawWait(event: AnimationEvent): void {
    if (waitSeen(event) && this.store.state() === 'loading') this.waited.set(true);
  }

  protected async more(): Promise<void> {
    const first = this.store.items().length;
    this.batchStart.set(first);
    const loaded = await this.store.more();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
    // The last page takes Show more away: focus that had it goes to the first row that arrived.
    if (loaded)
      refocusAfterRender(this.injector, this.host, () => this.list()?.link(first) ?? null);
  }
}
