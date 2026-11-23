import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { BoardScope } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { announcePolitely } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { ResultSummary } from '../ui/atoms/result-summary';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { SprintMeter, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { waitSeen } from '../ui/atoms/wait-seen';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { EmptyState } from '../ui/molecules/empty-state';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Select, SelectOptionTemplate } from '../ui/molecules/select';
import { cardsIn, lanesOf, windowDays } from './board';
import { BoardColumn } from './board-column';
import { BoardDonePanel } from './board-done-panel';
import { BoardSkeleton } from './board-skeleton';
import { QuietMeter } from './quiet-meter';
import { BoardStore } from './board.store';
import { FilterBar, type FilterChange } from './filter-bar';
import {
  filterParams,
  filtersKey,
  hasFilters,
  nameIn,
  NO_FILTERS,
  parseFilters,
  summary,
  type Filters,
} from './filters';
import { mayWork } from './project-role';
import { TypeTiles } from './type-tiles';

/** Below this the board shows one column at a time (plan decision 31). Not a CSS breakpoint (the design system allows 640 and 900 only): the page reads it and sets a class. */
const SINGLE = '(width < 600px)';
/** The panel's entry in the Column select. */
const PANEL = 'done';
const MORE_FAILED = $localize`More cards could not be loaded.`;
const LOADING_MORE = $localize`Loading more cards…`;
const MORE_SHOWN = $localize`More cards are shown.`;
const UPDATE_FAILED = $localize`The board could not be updated.`;

/** The board page (`/projects/:key/board`, plan Task 13, board-c frames 01 to 13 and board-c-states 01 to 22): the container. It reads the scope and the filters from the address and loads the board through its own `BoardStore`: a new key is a new page entry, a change of the query reloads it with the board kept on screen, and so does a return to the tab. It shows the compact header (the sprint's name, goal, meter and working days left on the Scrum view, "Board" on the Kanban view), the scope links and the filter bar, the board-level "Show more", the states, and the board: the columns in a strip that scrolls both ways under their sticky heads and the done panel beside it, or below 600 px one column at a time, chosen with the Column select. The board is read-only in this part: moving cards, "since your last visit" and the copy line come with plan Tasks 14 to 16. */
@Component({
  selector: 'app-board-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    ButtonDirective,
    LinkDirective,
    ResultSummary,
    SprintMeter,
    StatusGlyph,
    Page,
    Banner,
    EmptyState,
    FormField,
    PageHeader,
    PageState,
    Select,
    SelectOptionTemplate,
    BoardColumn,
    BoardDonePanel,
    BoardSkeleton,
    QuietMeter,
    FilterBar,
    TypeTiles,
  ],
  providers: [BoardStore],
  host: {
    '[class.single]': 'single()',
    '[class.bounded]': 'bounded()',
    '[style.--board-top.px]': 'top()',
    '(animationstart)': 'sawWait($event)',
  },
  templateUrl: './board-page.html',
  styleUrl: './board-page.css',
})
export class BoardPage {
  readonly key = input.required<string>();
  protected readonly store = inject(BoardStore);
  protected readonly session = inject(SessionStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The filters of the address, without status; equal filters are one value, so they never ask again. */
  protected readonly filters = computed<Filters>(
    () => ({ ...parseFilters(this.params()), status: [] }),
    { equal: (a, b) => filtersKey(a) === filtersKey(b) },
  );
  /** The scope the address asks for; null lets the API choose (plan decision 3). */
  protected readonly scopeParam = computed<BoardScope | null>(() => {
    const scope = this.params().get('scope');
    return scope === 'sprint' || scope === 'open' ? scope : null;
  });
  protected readonly filtered = computed(() => hasFilters(this.filters()));
  /** The filters of the cards on screen: the last answer's, not the address's while a change is on its way or after one failed. */
  protected readonly shownFilters = computed(() => this.store.shown()?.filters ?? NO_FILTERS);
  protected readonly shownFiltered = computed(() => hasFilters(this.shownFilters()));
  /** The last scope or filter change could not be loaded: the address asks for a board the cards are not, and the summary line offers Try again until a reload answers. */
  protected readonly updateFailed = signal(false);
  protected readonly updateFailedText = UPDATE_FAILED;
  protected readonly retry = new Retry();
  /** Below 600 px: one column at a time. */
  protected readonly single = signal(false);
  /** The skeleton came into sight: the board fades in after it (plan decision 27). */
  protected readonly waited = signal(false);
  /** Where the board starts on the page: its height is the window's below it (plan decision 30). */
  protected readonly top = signal(0);
  /** Show more: `retrying` is busy after a failure, still named Try again. */
  protected readonly more = signal<'idle' | 'busy' | 'failed' | 'retrying'>('idle');
  protected readonly moreFailed = MORE_FAILED;
  /** No move controls yet: plan Task 14 makes cards movable for people who may work (`mayWork`). */
  protected readonly canMove = false;

  protected readonly board = computed(() =>
    this.store.state() === 'ready' ? this.store.board() : null,
  );
  protected readonly lanes = computed(() => {
    const project = this.store.project();
    return project ? lanesOf(project) : { open: [], done: [] };
  });
  protected readonly days = computed(() => {
    const board = this.board();
    return board ? windowDays(board) : [];
  });
  /** The Scrum view with its sprint: the header shows the sprint (plan decision 3: everything keys on the scope). */
  protected readonly sprint = computed(() => {
    const board = this.board();
    return board?.scope === 'sprint' ? board.sprint : null;
  });
  protected readonly left = computed(() => {
    const board = this.board();
    const sprint = this.sprint();
    return board && sprint ? daysLeft(board.today, sprint.endDate) : 0;
  });
  /** The Scrum view with no sprint running (plan decision 5). */
  protected readonly noSprint = computed(() => {
    const board = this.board();
    if (!board || board.scope !== 'sprint' || board.sprint) return null;
    const next = board.nextSprint;
    return next
      ? $localize`${next.name}:name: begins on ${formatDay(next.startDate)}:day:.`
      : $localize`No sprint is running.`;
  });
  protected readonly empty = computed(() => {
    const board = this.board();
    return !!board && board.cards.length === 0 && board.done.length === 0;
  });
  /** `mayWork` is false in an archived project too: nobody is told to add issues to it. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()));
  /** What the cards on screen show; while a change is on its way the line keeps its sentence (and says "Updating…" once the wait lasts). */
  protected readonly summary = computed(() =>
    summary(this.shownFilters(), (id) => nameIn(this.store.people(), id)),
  );
  /** The summary line: while filters are asked for or shown, and after a change that failed (a scope change too, and from the no-sprint state, which have no other place to say it). */
  protected readonly summaryLine = computed(
    () =>
      this.updateFailed() ||
      (!this.noSprint() && (this.filtered() || this.shownFiltered()) && !this.emptyResult()),
  );
  /** The empty result of filters, which has its own Clear filters. */
  protected readonly emptyResult = computed(() => this.empty() && this.shownFiltered());
  /** The bounded layout (the strip scrolls, the page does not): a ready board with columns, from 600 px. */
  protected readonly bounded = computed(
    () => !this.single() && !!this.board() && !this.noSprint() && !this.empty(),
  );
  protected readonly columns = computed(() => {
    const cards = this.board()?.cards ?? [];
    return this.lanes().open.map((status) => ({ status, cards: cardsIn(cards, status.id) }));
  });
  /** The Column select below 600 px: the open statuses, then one entry for the panel named from its statuses ("Done and Closed"). */
  protected readonly choices = computed(() => {
    const { open, done } = this.lanes();
    const list = new Intl.ListFormat(this.locale, { type: 'conjunction' });
    return [
      ...open.map((status) => ({ value: status.id, label: status.name, statuses: [status] })),
      ...(done.length
        ? [{ value: PANEL, label: list.format(done.map((s) => s.name)), statuses: done }]
        : []),
    ];
  });
  /** The column shown below 600 px: the first open one until the person chooses (kept in the page, not the address). */
  protected readonly chosen = linkedSignal<readonly { value: string }[], string>({
    source: () => this.choices(),
    computation: (choices, previous) =>
      previous && choices.some((choice) => choice.value === previous.value)
        ? previous.value
        : (choices[0]?.value ?? PANEL),
  });
  protected readonly panel = PANEL;

  constructor() {
    const destroy = inject(DestroyRef);
    if (typeof matchMedia === 'function') {
      const query = matchMedia(SINGLE);
      this.single.set(query.matches);
      const follow = (event: MediaQueryListEvent) => this.single.set(event.matches);
      query.addEventListener('change', follow);
      destroy.onDestroy(() => query.removeEventListener('change', follow));
    }
    // Another person's moves are seen on the next load: a return to the tab is one (plan decision 27).
    const visible = () => {
      if (document.visibilityState === 'visible' && this.store.state() === 'ready')
        void this.store.reload().then((done) => {
          // A quiet read: a failure keeps the board and says nothing, an answer clears a failed change it caught up with.
          if (done) this.updateFailed.set(false);
        });
    };
    document.addEventListener('visibilitychange', visible);
    destroy.onDestroy(() => document.removeEventListener('visibilitychange', visible));
    this.followTop(destroy);
    let shownKey: string | null = null;
    effect(() => {
      const key = this.key();
      const query = { scope: this.scopeParam(), filters: this.filters() };
      untracked(() => {
        this.more.set('idle');
        // Another scope or other filters for the board on screen: read again, the board kept until the answer.
        if (key === shownKey && this.store.state() === 'ready') {
          void this.refresh(query);
          return;
        }
        shownKey = key;
        this.updateFailed.set(false);
        this.waited.set(false);
        this.retry.forget();
        void this.store.load(key, query);
      });
    });
  }

  /** The address's query with the filters given, the scope kept: what the filter bar and Clear filters write. */
  protected change({ filters, push }: FilterChange): void {
    if (filtersKey(filters) === filtersKey(this.filters())) return;
    void this.navigate({ ...filters, status: [] }, push);
  }

  /** Clear filters, a gesture of its own; focus goes to the filter field, which outlives the change. */
  protected async clear(): Promise<void> {
    await this.navigate(NO_FILTERS, true);
    afterNextRender(
      () => {
        const field = this.host.querySelector<HTMLInputElement>('app-filter-bar input');
        if (field) field.focus();
        else focusHeading(this.host);
      },
      { injector: this.injector },
    );
  }

  protected want(what: 'people' | 'labels'): void {
    void (what === 'people' ? this.store.loadPeople() : this.store.loadLabels());
  }

  /** The board-level "Show more" (plan decision 7): one button through idle, busy and failed (named Try again after a failure), so focus stays on it (board-c frame 05, states frame 03). Busy, it says "Loading more cards…" once the wait lasts; the cards that came are said, and when the last page takes the line away focus goes to the first card that arrived. */
  protected async showMore(): Promise<void> {
    const now = this.more();
    if (now === 'busy' || now === 'retrying') return;
    const before = new Set(this.board()?.cards.map((card) => card.id));
    this.more.set(now === 'failed' ? 'retrying' : 'busy');
    const busy = () => this.more() === 'busy' || this.more() === 'retrying';
    const timer = setTimeout(
      () => announcePolitely(this.injector, LOADING_MORE, busy),
      BUSY_DELAY_MS,
    );
    const loaded = await this.store.more();
    clearTimeout(timer);
    this.more.set(loaded === false ? 'failed' : 'idle');
    if (!loaded) return;
    announcePolitely(this.injector, MORE_SHOWN);
    const first = this.board()?.cards.find((card) => !before.has(card.id));
    refocusAfterRender(this.injector, this.host, () =>
      first ? this.host.querySelector<HTMLElement>(`li[data-key="${first.key}"] a`) : null,
    );
  }

  /** The summary line's Try again after a failed change: the address's board, asked again; nothing while a reload is on its way. */
  protected againUpdate(): void {
    if (!this.store.refreshing()) void this.refresh();
  }

  protected tryAgain(): void {
    void this.retry.again(() =>
      this.store.load(this.key(), { scope: this.scopeParam(), filters: this.filters() }),
    );
  }

  protected sawWait(event: AnimationEvent): void {
    if (waitSeen(event) && this.store.state() === 'loading') this.waited.set(true);
  }

  /** Reads the board for another scope or filters (or the one asked for again), the board kept on screen; a failure is said on the summary line, an answer that took the focused control away (Show all open issues, Try again) puts focus on the heading. */
  private async refresh(query?: { scope: BoardScope | null; filters: Filters }): Promise<void> {
    this.more.set('idle');
    const done = await this.store.reload(query);
    if (done === null) return;
    this.updateFailed.set(!done);
    if (done) refocusAfterRender(this.injector, this.host);
  }

  private navigate(filters: Filters, push: boolean): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...filterParams(filters), status: null },
      queryParamsHandling: 'merge',
      replaceUrl: !push,
    });
  }

  /** Keeps `top` at the board's distance from the top of the document: the top bar's height, which grows when the project nav takes its own line (under 900 px) or arrives after the page. Whatever above the board grows makes the body taller, so the page watches the body, not the shell's parts by name. */
  private followTop(destroy: DestroyRef): void {
    const measure = () =>
      this.top.set(Math.round(this.host.getBoundingClientRect().top + window.scrollY));
    afterNextRender(measure, { injector: this.injector });
    window.addEventListener('resize', measure);
    destroy.onDestroy(() => window.removeEventListener('resize', measure));
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure);
      observer.observe(document.body);
      destroy.onDestroy(() => observer.disconnect());
    }
  }
}
