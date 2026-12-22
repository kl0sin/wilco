import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { IssueHints } from '../commands/issue-hints';
import { countFields } from './custom-value';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationStart,
  Router,
  RouterLink,
  type ParamMap,
} from '@angular/router';
import { map } from 'rxjs';
import { Dialog } from '@angular/cdk/dialog';
import type { Issue } from '@wilco/contracts';
import {
  PANE_WIDTH,
  PreviewGesture,
  SHEET_FOR_RESERVE,
  fitWidth,
  narrowWindow,
  storedWidth,
  paneTop,
  walkKey,
} from '../commands/preview-gesture';
import { announcePolitely } from '../ui/atoms/announce';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
import { IssuePreview } from './issue-preview';
import { leaveList, placeAt, type ListSpot } from './list-spot';
import { rowSeed } from './issue-row';
import { ISSUES_MOTION } from './issue-list';
import { FOOT_LINES } from '../session/for-you.client';
import { nextFor, nextForYouVerb, nothingElse } from '../session/for-you-words';
import { ForYouClient } from '../session/for-you.client';
import { ideasRedirect } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { Mark } from '../ui/atoms/mark';
import { ProjectTile } from '../ui/atoms/project-tile';
import { ResultSummary } from '../ui/atoms/result-summary';
import { FilterBar, type FilterChange } from './filter-bar';
import {
  filterPairs,
  filterParams,
  filtersKey,
  goneSummary,
  goneValues,
  hasFilters,
  matches,
  nameIn,
  NO_FILTERS,
  NOTHING_MATCHES,
  oneEpic,
  parseFilters,
  summary,
  type Filters,
  viewQueryOf,
  withoutGone,
} from './filters';
import { ViewCrumb, ViewLine, viewTitle, type OpenView } from './view-line';
import { VIEW_WORDS } from './view-words';
import { ViewsStore } from './views.store';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { IssueListStore } from './issue-list.store';
import { IssueList } from './issue-list';
import { EpicShown } from './epic-shown';
import { StartWays } from './start-ways';
import { mayWork } from '../session/project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader, TitleCrumb } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { CommandRegistry } from '../commands/command-registry';
import { opensOnKey } from '../commands/page-keys';
import { LiveUpdates } from '../live/live-updates';
import { liveDraw, unlifted } from '../live/flip';
import {
  NewIssueButton,
  newIssueVerb,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';

const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;
const UPDATE_FAILED = $localize`The issues could not be updated. Try again.`;

/** The address's key for the issue the preview shows (issue preview design, "The address"). */
const PEEK = 'peek';
/** The address's key for the saved view open (views design, "Opening a view"). */
const VIEW = 'view';

/** Whether the address holds exactly the canonical filters, compared as values (an encoding difference is no difference), unknown keys included; the preview's `peek` and the open `view` are not filters and are left out. */
const canonical = (params: ParamMap, filters: Filters): boolean =>
  JSON.stringify(
    params.keys
      .filter((key) => key !== PEEK && key !== VIEW)
      .flatMap((key) => params.getAll(key).map((value) => [key, value])),
  ) === JSON.stringify(filterPairs(filters));

/** The issue list (issue-list-c frames 02 to 13): one header while loading, failed and ready (the project tile and name, or a waiting tile and the key), the private line and the actions at the heading's top (filters frame 10), then the list, its skeleton, the failure or the empty state. */
/** What the issue preview's pane stands under on the list (issue preview design, "On the issue list"). */
const PANE_UNDER = 'app-page-header, .summary';

@Component({
  selector: 'app-issue-list-page',
  imports: [
    RouterLink,
    ButtonDirective,
    LinkDirective,
    StartWays,
    ProjectTile,
    Page,
    PageHeader,
    TitleCrumb,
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
    IssuePreview,
    ViewLine,
    ViewCrumb,
  ],
  providers: [
    IssueListStore,
    PreviewGesture,
    // The rows' foot lines, read with the rows (For you design, "The foot line on the work").
    { provide: FOOT_LINES, useFactory: () => inject(IssueListStore).lines },
  ],
  host: {
    '(animationstart)': 'sawWait($event)',
    '(document:keydown)': 'previewKeys($event)',
    '(window:resize)': 'resized()',
    '[style.--preview-at.px]': 'paneWidth()',
    '[style.--preview-top.px]': 'paneAt()',
  },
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
    /* While the preview is open the list's card ends a gap short of the pane, the gap the backlog keeps between its two cards (the owner, 2026-12-01: a card against the pane read as a fault), set at once, so no row runs under it (issue preview design, "On the issue list"); none on a sheet under 700, where the pane lies over the rows (call 32). */
    app-issue-list.reserve {
      margin-inline-end: calc(var(--preview-at) - var(--sheet-pad) + var(--space-24));
    }
    /* The stage of a filter with no match ends where the pane begins, so its block and ring are centred in the room left of it. */
    app-empty-state.reserve {
      margin-inline-end: calc(var(--preview-at) - var(--sheet-pad));
    }
    /* The pane's empty surface while its chunk is on its way (design call 45): docked as the pane will be, with its Close. */
    .pane-waiting {
      --preview-edge: inset 1px 0 0 var(--hairline);
      position: fixed;
      z-index: var(--z-sticky);
      inset-block: var(--preview-top, var(--sheet-inset)) var(--sheet-inset);
      inset-inline-end: var(--sheet-inset);
      inline-size: var(--preview-at);
      display: flex;
      justify-content: flex-end;
      align-items: flex-start;
      box-sizing: border-box;
      padding: var(--space-10);
      border-radius: 0 0 var(--radius-sheet) 0;
      background: var(--canvas);
      box-shadow: var(--preview-edge);
    }
    .pane-waiting button {
      --button-width: var(--button-height);
      --button-pad: 0;
      color: var(--text2);
    }
  `,
})
export class IssueListPage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  protected readonly store = inject(IssueListStore);
  private readonly toasts = inject(ToastService);
  private readonly forYou = inject(ForYouClient);
  private readonly injector = inject(Injector);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionStore);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The URL is the only place the filters live (milestone 6 decision 47); equal canonical filters are one value, so they never ask again. */
  private readonly asked = computed(() => parseFilters(this.params()), {
    equal: (a, b) => filtersKey(a) === filtersKey(b),
  });
  /** The filters the page asks for and counts: the address's, but in a project with sprints off a sprint the address or a saved view keeps is ignored (sprints switch design): its rows are never drawn, counted or put in a new view (the first load asks with it beside the project, then asks again without it, review I1). */
  protected readonly filters = computed(
    () => {
      const asked = this.asked();
      const project = this.store.project();
      return asked.sprint.length > 0 && project?.key === this.key() && !project.sprints
        ? { ...asked, sprint: [] }
        : asked;
    },
    { equal: (a, b) => filtersKey(a) === filtersKey(b) },
  );
  protected readonly filtered = computed(() => hasFilters(this.filters()));
  private readonly views = inject(ViewsStore);
  protected readonly viewWords = VIEW_WORDS;
  /** The saved view the address has open (views design, "Opening a view"): undefined while the project's list is on its way, 'removed' when it does not hold the id. */
  protected readonly openView = computed((): OpenView => {
    const id = this.params().get(VIEW);
    if (id === null) return null;
    const list = this.views.views(this.key());
    // A list that could not be read: the page as with no view, never "removed".
    if (list === null) return this.views.failed(this.key()) ? null : undefined;
    return list.find((view) => view.id === id && view.page === 'issues') ?? 'removed';
  });
  /** The view's name, the heading while it is open; none while the list is on its way, so a pasted view link never shows "Issues" and then jumps. */
  protected readonly title = computed(() => {
    const view = this.openView();
    return view === undefined ? '' : view && view !== 'removed' ? view.name : $localize`Issues`;
  });
  protected readonly viewOpen = computed(() => {
    const view = this.openView();
    return view && view !== 'removed' ? view : null;
  });
  /** The filters as a view keeps them, and those values that name something gone. An open view compares and saves the address whole, so one saved with a sprint opens unchanged in a project with sprints off and keeps its sprint. */
  private readonly kept = computed(() => (this.viewOpen() ? this.asked() : this.filters()));
  protected readonly viewQuery = computed(() => viewQueryOf(this.kept()));
  protected readonly gone = computed(() => {
    const project = this.store.project();
    if (!project) return [];
    return goneValues(this.filters(), {
      statuses: project.statuses.map((status) => status.name),
      types: project.types.map((type) => type.name),
      labels: this.store.labels(),
      epics: this.store.epicsComplete()
        ? (this.store.epics()?.map((epic) => epic.key) ?? null)
        : null,
      people: this.store.people()?.map((person) => person.id) ?? null,
    });
  });
  protected readonly keptQuery = computed(() => viewQueryOf(withoutGone(this.kept(), this.gone())));
  protected readonly savedFiltered = computed(() => this.viewQuery() !== '');
  /** What the rows on screen show: while a change is on its way the line keeps its sentence (and says "Updating…" once the wait lasts). With a view open that names something gone, the line says so whole. */
  protected readonly summary = computed(() =>
    this.viewOpen() && this.gone().length > 0
      ? goneSummary(this.store.shown(), this.gone())
      : summary(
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
  protected readonly spoken = computed(() => (this.matchedNothing() ? NOTHING_MATCHES : null));
  /** The rows on screen are a filtered list with nothing in it. */
  protected readonly matchedNothing = computed(
    () => hasFilters(this.store.shown()) && this.store.items().length === 0,
  );
  protected readonly nothing = NOTHING_MATCHES;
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
    add: (name: string) =>
      $localize`Write down the first bug or task for ${name}:name:. Everyone in the project sees it here.`,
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
  protected readonly newIssue = viewChild(NewIssueButton);

  private readonly gesture = inject(PreviewGesture);
  private readonly dialogs = inject(Dialog);
  /** The issue the preview shows (`?peek`), none below 900 px, where a link leads to the page. */
  protected readonly peek = computed(() => this.params().get(PEEK));
  /** The row focus goes back to: the one that opened the preview, or the one a walk moved to. */
  protected readonly origin = signal<HTMLElement | null>(null);
  /** The rows as drawn when the preview opened, the walk's order until it closes (design, "Walking"). */
  private readonly order = signal<readonly string[]>([]);
  /** J and K walk: the issue shown is one of the list's rows. */
  protected readonly walkable = computed(() => {
    const peek = this.peek();
    return peek !== null && this.order().includes(peek);
  });
  /** The list's card keeps clear of the pane (none on a sheet under 700). */
  protected readonly reserve = signal(false);
  /** The pane's width, the person's own on this sheet (design, "The pane"): the card's clearance and the waiting pane read it, and the grip moves it. */
  protected readonly paneWidth = signal<number>(PANE_WIDTH.start);
  /** What the pane stands under: the header with its filter line and the Showing line, so it covers none of their controls and nothing above the rows moves when it opens. */
  protected readonly under = PANE_UNDER;
  /** The pane's top, for the waiting pane drawn before the frame's chunk lands. */
  protected readonly paneAt = signal<number | null>(null);
  /** The row a gesture or a walk just opened: only then does the preview get its seed, never for a reload, a pasted address or a followed link (design call 34). */
  private readonly seeded = signal<string | null>(null);
  /** The opened row's seed, for the preview's header at once. */
  protected readonly seed = computed(() => {
    const key = this.peek();
    const project = this.store.project();
    const item = key === this.seeded() ? this.store.items().find((each) => each.key === key) : null;
    return item && project ? rowSeed(item, project) : null;
  });

  constructor() {
    // What these rows say of each issue, for its skeleton (`IssueHints`).
    const hints = inject(IssueHints);
    effect(() => hints.note(this.store.items(), countFields(this.store.project()?.fields)));
    // Other people's changes as they happen (live updates design): a nudge for the project reads every page on screen again with the filters shown, quietly; rows slide to their new places and new ones fade in. The stream's `ready` is the return-to-tab read.
    const live = inject(LiveUpdates);
    effect((cleanup) => {
      const key = this.key();
      cleanup(
        live.watch({ project: key }, async () => {
          await unlifted(document);
          await this.store.reload(liveDraw(this.host, this.injector));
        }),
      );
    });
    viewTitle(() => {
      const view = this.viewOpen();
      return view ? $localize`${view.name}:name: · ${this.key()}:key: – wilco` : null;
    });
    // With a view in the address the page asks for the project's views itself: it does not wait on the sidebar.
    effect(() => {
      const key = this.key();
      const asked = this.params().get(VIEW) !== null;
      untracked(() => (asked ? void this.views.ensure(key) : undefined));
    });
    const commands = inject(CommandRegistry);
    // The command menu offers New issue exactly while the page shows its button.
    commands.provide(
      computed(() => ({
        verbs: [
          ...(this.mayAdd() ? [newIssueVerb(this.newIssue)] : []),
          nextForYouVerb((from) => void this.nextForYou(from)),
        ],
      })),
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
        // A project's own Ideas has no issue list: its list is its project's Ideas (Ideas per project design, "The Ideas' own key").
        const elsewhere = ideasRedirect(this.session, key, 'issues');
        if (elsewhere) {
          void this.router.navigateByUrl(elsewhere, { replaceUrl: true });
          return;
        }
        // Other filters for the list on screen: only the list is asked again, its rows kept until the answer.
        if (key === shownKey && this.store.state() === 'ready') {
          // The rows on screen already answer them (an off project's first load drops the address's sprint itself, review minor 6), with nothing else on its way.
          const shown = filtersKey(filters) === filtersKey(this.store.shown());
          if (!shown || this.store.refreshing() || this.updateFailed()) void this.refresh(filters);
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
    // The preview (issue preview design, "The address"): below 900 px a link leads to the issue's page with the list under it; otherwise the walk's order is frozen as the rows stand, the list's card keeps clear of the pane, and focus goes back to the row on close.
    effect(() => {
      const peek = this.peek();
      const items = this.store.items();
      const ready = this.store.state() === 'ready';
      untracked(() => {
        if (peek && narrowWindow()) {
          void this.gesture.narrowed(peek);
          return;
        }
        if (!peek) {
          this.order.set([]);
          this.reserve.set(false);
          return;
        }
        if (ready && this.order().length === 0) this.order.set(items.map((item) => item.key));
        this.fit();
        afterNextRender(() => this.findOrigin(peek), { injector: this.injector });
      });
    });
    // The gesture on the list's rows, taken in the capture phase on the page's own element.
    const remove = this.gesture.install(
      this.host,
      () => this.peek(),
      (link) => {
        this.origin.set(link);
        this.seeded.set(link.dataset['peek'] ?? null);
      },
    );
    inject(DestroyRef).onDestroy(remove);
    this.keepPlace();
    // A pasted or old address: written once in its canonical form, in place (no history entry); the filters it means are the same, so nothing is asked again.
    effect(() => {
      const params = this.params();
      const filters = this.asked();
      untracked(() => {
        if (!canonical(params, filters)) void this.navigate(filters, false);
      });
    });
  }

  /** The list's place (flow fixes 2026-12-18): left for another page, it is kept (`list-spot.ts`); Back to the same address draws the rows it had (Show more again), its scroll, and focus on the row that was opened, before the app's move to the heading. */
  private keepPlace(): void {
    const address = (url: string) => {
      const tree = this.router.parseUrl(url);
      const query = { ...tree.queryParams };
      delete query[PEEK];
      tree.queryParams = query;
      return { url: this.router.serializeUrl(tree), query };
    };
    const left = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationStart)) return;
      const path = (url: string) => url.split(/[?#]/)[0];
      if (path(event.url) === path(this.router.url)) return;
      const opened = /^\/issues\/([^/?#]+)/.exec(event.url)?.[1];
      const focused = document.activeElement?.closest<HTMLElement>('a[data-peek]');
      const key = opened ? decodeURIComponent(opened) : (focused?.dataset['peek'] ?? this.peek());
      const index = this.store.items().findIndex((item) => item.key === key);
      leaveList({
        ...address(this.router.url),
        project: this.key(),
        key,
        index: index < 0 ? null : index,
        scrollY: window.scrollY,
        rows: this.store.items().length,
        navigation: event.id,
      });
    });
    inject(DestroyRef).onDestroy(() => left.unsubscribe());
    const navigation = this.router.currentNavigation();
    if (navigation?.trigger !== 'popstate') return;
    const spot = placeAt(
      address(this.router.serializeUrl(navigation.finalUrl ?? navigation.extractedUrl)).url,
    );
    if (spot) this.putBack(spot);
  }

  private putBack(spot: ListSpot): void {
    // The app's move to the heading waits for it (`whenStable`); a page left before it ends lets go too.
    const done = inject(PendingTasks).add();
    inject(DestroyRef).onDestroy(done);
    const drawn = () =>
      spot.key === null || this.store.items().some((item) => item.key === spot.key);
    const wait = effect(() => {
      if (this.store.state() === 'loading') return;
      wait.destroy();
      untracked(async () => {
        try {
          while (
            this.store.state() === 'ready' &&
            !drawn() &&
            this.store.items().length < spot.rows &&
            (await this.store.more())
          );
          await new Promise<void>((resolve) =>
            afterNextRender(() => resolve(), { injector: this.injector }),
          );
          // The opened issue's row; when the issue has left the list (assigned from "Unassigned"), the row now at its place; with no row, the heading, before the app's own move to it would scroll to the top. The scroll comes back after.
          const items = this.store.items();
          const key = drawn()
            ? spot.key
            : spot.index === null
              ? null
              : items[Math.min(spot.index, items.length - 1)]?.key;
          const row = key
            ? this.host.querySelector<HTMLElement>(`a[data-peek="${CSS.escape(key)}"]`)
            : null;
          if (row) row.focus({ preventScroll: true });
          else focusHeading(this.host);
          window.scrollTo(0, spot.scrollY);
        } finally {
          done();
        }
      });
    });
  }

  protected change({ filters, push }: FilterChange): void {
    if (filtersKey(filters) !== filtersKey(this.filters())) void this.navigate(filters, push);
  }

  /** Clear filters is a gesture of its own (a history entry); the control that had focus goes with the filters (the summary line's at once, the empty result's when the answer comes), so focus goes to the text field (filters frame 09), which outlives the change. When the answer takes the bar away too (a project with no issues at all), the refresh puts focus on the heading. */
  protected async clear(): Promise<void> {
    await this.navigate(NO_FILTERS, true, null);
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

  /** The filters' address, the preview's `peek` and the open `view` carried along, so a filter change keeps the preview on its issue (design call 24) and the view open (changed); Clear filters leaves the view. */
  private navigate(
    filters: Filters,
    push: boolean,
    view: string | null = this.params().get(VIEW),
  ): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        ...filterParams(filters),
        [PEEK]: this.peek() ?? undefined,
        [VIEW]: view ?? undefined,
      },
      replaceUrl: !push,
    });
  }

  private sheetWidth(): number {
    return this.host.closest('main')?.getBoundingClientRect().width ?? 0;
  }

  /** The row of `key`, when the list draws it. */
  private row(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`a[data-peek="${CSS.escape(key)}"]`);
  }

  /** The open row is where focus goes back to; opened by a reload or a pasted address, focus goes there now (design, "The address"). */
  private findOrigin(key: string): void {
    const row = this.row(key);
    if (row) this.origin.set(row);
    const at = document.activeElement;
    if (row && (!at || at === document.body)) row.focus();
  }

  /** J and K walk the rows while the preview is open, with focus on a row or in the frame; Escape on a row closes it (design, "Keyboard"). */
  protected previewKeys(event: KeyboardEvent): void {
    const peek = this.peek();
    const target = event.target as Element | null;
    if (opensOnKey(event, this.dialogs.openDialogs.length, 'n')) {
      event.preventDefault();
      void this.nextForYou();
      return;
    }
    if (
      !peek ||
      !target?.closest?.('a[data-peek], app-issue-preview') ||
      !this.host.contains(target)
    )
      return;
    const step = walkKey(event, this.dialogs.openDialogs.length);
    if (step !== 0) {
      event.preventDefault();
      void this.walk(peek, step);
    } else if (event.key === 'Escape' && target.matches('a[data-peek]')) {
      event.preventDefault();
      void this.gesture.close();
    }
  }

  /** The next or previous row of the frozen order; J at the last loaded row loads the next page first (design call 23); at an edge, said. */
  private async walk(from: string, step: 1 | -1): Promise<void> {
    const at = this.order().indexOf(from);
    if (at < 0) return;
    if (step === 1 && at === this.order().length - 1 && this.store.nextCursor() !== null) {
      const before = new Set(this.order());
      if (await this.store.more())
        this.order.update((order) => [
          ...order,
          ...this.store.items().flatMap((item) => (before.has(item.key) ? [] : [item.key])),
        ]);
    }
    const next = this.order()[at + step];
    if (next === undefined) {
      announcePolitely(
        this.injector,
        step === 1
          ? $localize`${from}:key: is the last issue here.`
          : $localize`${from}:key: is the first issue here.`,
      );
      return;
    }
    await this.walkTo(next);
  }

  /** N, "Next for you" (For you design, "The foot line on the work"): the next row with a foot line after the open one or the focused one, in the list's order, opened in the pane when it is open, else focused; past the last, the toast with Open to For you, focus kept where it was. */
  protected async nextForYou(origin: HTMLElement | null = null): Promise<void> {
    const peek = this.peek();
    const at = origin ?? (document.activeElement as HTMLElement | null);
    const from = peek ?? at?.closest?.<HTMLElement>('a[data-peek]')?.dataset['peek'] ?? null;
    const order = peek ? this.order() : this.store.items().map((item) => item.key);
    const next = nextFor(order, this.store.lines(), from);
    if (next === null) {
      this.toasts.show(nothingElse, 'done', ['/for-you']);
      if (origin?.isConnected) origin.focus();
      return;
    }
    // N passes the issue in the frame: it counts as opened even when the frame had not drawn it yet.
    if (peek) this.forYou.seen(peek);
    if (peek) await this.walkTo(next);
    else this.row(next)?.focus();
  }

  /** The open pane on `next`, a row of the walk's order: focus follows on the rows, the row kept as the one to go back to. */
  private async walkTo(next: string): Promise<void> {
    const onRow = !!(document.activeElement as Element | null)?.matches?.('a[data-peek]');
    this.seeded.set(next);
    await this.gesture.walk(next);
    afterNextRender(
      () => {
        const row = this.row(next);
        if (row) this.origin.set(row);
        if (row && onRow) row.focus();
      },
      { injector: this.injector },
    );
  }

  /** A change made in the preview, drawn into its row at once (design call 41). */
  protected patch(issue: Issue): void {
    this.store.patch(issue);
  }

  /** The preview closed with every write answered: when anything changed, the list is read again and its rows slide to their places, focus staying on the row (design, "Walking"). */
  protected async closedPane(changed: boolean): Promise<void> {
    if (!changed || this.peek() !== null) return;
    // Focus is settled in the change itself, so a row that left takes it to the heading at once, never leaving it on the body while the rows slide.
    const done = await this.store.refresh(this.filters(), (change) =>
      withReorderMotion(
        () => {
          change();
          refocusAfterRender(this.injector, this.host, () => {
            const origin = this.origin();
            return origin?.isConnected ? origin : null;
          });
        },
        this.app,
        reducedMotion(),
        [ISSUES_MOTION],
      ),
    );
    if (done === false) this.toasts.show(UPDATE_FAILED);
  }

  protected closePane(): void {
    void this.gesture.close();
  }

  /** The window narrowed under 900 px with the preview open: it closes by the close rule; the card's clearance follows the sheet. */
  protected resized(): void {
    if (!this.peek()) return;
    if (narrowWindow()) void this.gesture.close();
    else this.fit();
  }

  /** The card's clearance and the pane's width for the sheet as it is now. */
  private fit(): void {
    const sheet = this.sheetWidth();
    this.reserve.set(sheet >= SHEET_FOR_RESERVE);
    this.paneWidth.set(fitWidth(storedWidth(this.session.person()?.id), sheet));
    this.paneAt.set(paneTop(this.host.closest('main'), PANE_UNDER));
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
