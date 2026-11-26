import {
  Component,
  DestroyRef,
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
  oneEpic,
  parseFilters,
  summary,
  type Filters,
} from './filters';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { IssueListStore } from './issue-list.store';
import { IssueList } from './issue-list';
import { EpicShown } from './epic-shown';
import { TypeTiles } from './type-tiles';
import { mayWork } from '../session/project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { CommandRegistry } from '../commands/command-registry';
import {
  NewIssueButton,
  newIssueVerb,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';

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
    TypeTiles,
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
    EpicShown,
    NewIssueButton,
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
    .bar {
      flex: 1;
      min-inline-size: 0;
    }
    /* The summary line with Clear filters at its end, under the header's filter line (filters frames 01 and 02). */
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
    summary(
      this.store.shown(),
      (id) => nameIn(this.store.people(), id),
      (key) => this.store.epics()?.find((epic) => epic.key === key)?.title ?? null,
    ),
  );
  /** The rows on screen are one epic's alone: the Showing line draws its tag and offers Show all and Open the epic, as the board's (epics design). */
  protected readonly epicShown = computed(() => {
    const only = oneEpic(this.store.shown());
    return only === null ? null : (this.store.epics()?.find((epic) => epic.key === only) ?? null);
  });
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
  /** From the caller's role in the project (decision 6), never the session's rules. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()));
  /** The project has an epic-level type: the rows name their epics (epics design). */
  protected readonly epics = computed(
    () => this.store.project()?.types.some((type) => type.level === 'epic') ?? false,
  );
  protected readonly retry = new Retry();
  /** The skeleton came into sight (its delayed fade began): the rows that follow it fade in; a quick answer arrives with the page enter alone (4.2). */
  protected readonly waited = signal(false);
  protected readonly emptyHeading = {
    add: $localize`Start with the first issue`,
    watch: $localize`Nothing here yet`,
  };
  protected readonly emptyLead = {
    add: $localize`No issues yet. Create the first one with New issue.`,
    watch: $localize`Ask a project Admin or Member to add the first issue.`,
  };
  /** Where the last page that Show more brought starts: its rows stagger from their own first one. */
  protected readonly batchStart = signal(0);
  private readonly list = viewChild(IssueList);
  /** The filter bar and the summary line: while the project has issues, or filters are asked for. */
  protected readonly showBar = computed(
    () => this.store.items().length > 0 || this.filtered() || this.matchedNothing(),
  );
  /** The dialog creates through the store, which inserts the new row where it belongs as filtered. */
  protected readonly submit: NewIssueSubmit = (body) => {
    const me = this.session.person()?.id ?? null;
    return this.store.add(body, (item) => matches(item, this.filters(), me));
  };

  /** The header's New issue, shown while the person may add issues; the command menu opens it. */
  private readonly newIssue = viewChild(NewIssueButton);

  constructor() {
    const commands = inject(CommandRegistry);
    // The command menu offers New issue exactly while the page shows its button.
    commands.provide(
      computed(() => ({ verbs: this.mayAdd() ? [newIssueVerb(this.newIssue)] : [] })),
      inject(DestroyRef),
    );
    // New issue asked for in the menu on a page without the button (the issue page, Members, Settings): taken once this project has loaded. A person who may no longer add issues sees the read-only page, and the request is dropped unsaid.
    effect(() => {
      const request = commands.newIssueRequest();
      const project = this.store.project();
      if (!request || project?.key !== request.projectKey) return;
      if (!this.mayAdd()) return commands.newIssueRequest.set(null);
      const button = this.newIssue();
      if (!button) return;
      commands.newIssueRequest.set(null);
      untracked(() => void button.open({ title: request.title, returnTo: null, fromMenu: true }));
    });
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

  /** True when the answer replaced the rows, false when it failed, null when a newer request took over. */
  private async refresh(filters: Filters): Promise<boolean | null> {
    // Rows swap without motion on a filter change (design system 4.2, B4).
    this.waited.set(false);
    this.batchStart.set(0);
    const done = await this.store.refresh(filters);
    if (done === null) return null;
    this.updateFailed.set(!done);
    if (!done) {
      this.toasts.show(UPDATE_FAILED);
      return false;
    }
    if (this.toasts.message() === UPDATE_FAILED) this.toasts.dismiss();
    // The answer took away the control that had focus (the bar of an emptied project, Try again, a row): focus goes to the heading.
    refocusAfterRender(this.injector, this.host);
    return true;
  }

  protected want(what: 'people' | 'labels' | 'sprints' | 'epics'): void {
    if (what === 'people') void this.store.loadPeople();
    else if (what === 'labels') void this.store.loadLabels();
    else if (what === 'epics') void this.store.loadEpics();
    else void this.store.loadSprints();
  }

  /** A created issue is named in a toast with its link (the row is already in the list when the filters show it). Under a sprint filter the list is read again first: the dialog placed the issue in its sprint after the create, so only the answer knows whether it belongs. */
  protected async created({ key, sprintFailed }: NewIssueCreated): Promise<void> {
    // Only an answer tells: a re-read that failed or was overtaken says the issue was created, nothing more.
    const answered =
      this.filters().sprint.length === 0 || (await this.refresh(this.filters())) === true;
    const hidden =
      answered && this.filtered() && !this.store.items().some((each) => each.key === key);
    this.toasts.show(
      sprintFailed ??
        (hidden
          ? $localize`Created ${key}:key:. It is hidden by your filters.`
          : $localize`Created ${key}:key:.`),
      sprintFailed ? 'failure' : 'done',
      ['/issues', key],
    );
  }

  /** A lost right or an archive closed the dialog: the store read the project again, so the button is gone; focus goes to the heading. */
  protected readonly refused = (message: string): void => {
    refocusAfterRender(this.injector, this.host);
    this.toasts.show(message);
  };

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
