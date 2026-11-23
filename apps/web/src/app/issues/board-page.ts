import { Dialog, type DialogRef } from '@angular/cdk/dialog';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import {
  createFlexibleConnectedPositionStrategy,
  createGlobalPositionStrategy,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  ApplicationRef,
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
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { BoardCard, BoardScope, Place, ProjectDetail, Status } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { announcePolitely } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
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
import { moveSentence } from './backlog-messages';
import {
  cardMoves,
  cardsIn,
  dropPlace,
  laneBeside,
  lanesOf,
  moveOnBoard,
  stepAcross,
  targetsOf,
  windowDays,
  type CardMove,
} from './board';
import { BoardColumn, laneMotion, type BoardDrop } from './board-column';
import { moveMessage, undoneToo } from './board-messages';
import { BoardDonePanel } from './board-done-panel';
import { BoardSkeleton } from './board-skeleton';
import { QuietMeter } from './quiet-meter';
import { BoardStore, type MoveOutcome } from './board.store';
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
import { MovePanel } from './move-panel';
import { placeForStep } from './placement';
import { mayWork } from './project-role';
import { TypeTiles } from './type-tiles';

/** Below this the board shows one column at a time (plan decision 31). Not a CSS breakpoint (the design system allows 640 and 900 only): the page reads it and sets a class. */
const SINGLE = '(width < 600px)';
/** Below the split drag is off and Move to is the way (plan decision 31). */
const SPLIT = '(width < 900px)';
/** Below this the move panel is a sheet at the window's foot (board-c-moves frame 31). */
const SHEET = '(width < 640px)';
/** The move panel beside the lane it moves the card to, on whichever side has room, its top at the lane's (board-c-moves frame 04). */
const PANEL_POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'end', overlayY: 'top', offsetX: -12 },
  { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'top', offsetX: 12 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'top' },
];
/** Alt and an arrow on a card (plan decision 16): within its column, or across. */
const ARROWS: Readonly<Record<string, { across: boolean; step: -1 | 1 }>> = {
  ArrowUp: { across: false, step: -1 },
  ArrowDown: { across: false, step: 1 },
  ArrowLeft: { across: true, step: -1 },
  ArrowRight: { across: true, step: 1 },
};
type How = 'drag' | 'step' | 'menu';
interface Extra {
  resolution?: string;
  note?: string;
}
/** A card shown in its new place while the move panel asks for the rest. */
interface Waiting {
  card: BoardCard;
  to: Status;
  place: Place;
  how: How;
}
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
    CdkDropListGroup,
    CdkScrollable,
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
    MovePanel,
  ],
  providers: [BoardStore],
  host: {
    '[class.single]': 'single()',
    '[class.bounded]': 'bounded()',
    '[style.--board-top.px]': 'top()',
    '(animationstart)': 'sawWait($event)',
    '(keydown)': 'keydown($event)',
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
  private readonly appRef = inject(ApplicationRef);
  private readonly toasts = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly movePanel = viewChild.required<TemplateRef<unknown>>('movePanel');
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
  /** Cards move for a person who may work in the project, never in an archived one (`mayWork`, plan decision 25): the handles, Move to, drag and Alt+Arrow. */
  protected readonly canMove = computed(() => mayWork(this.store.project()));
  /** Below the split: drag is off, Move to stays. */
  protected readonly split = signal(false);
  /** Below 640 px: Move to and the move panel open as sheets at the window's foot (board-c-moves frames 30, 31). */
  protected readonly sheet = signal(false);
  /** The board's keyboard sentence, which every handle names. */
  protected readonly hintId = 'wl-board-keys';
  /** The card being dragged: the lanes it may not enter say so. */
  protected readonly dragged = signal<BoardCard | null>(null);
  /** A drag just ended: the handle it ended on opens no menu for its click. */
  protected readonly held = signal(false);
  /** The card shown in its new place while the move panel is open (plan decision 14). */
  protected readonly waiting = signal<Waiting | null>(null);
  /** Where a card may go: the workflow's targets (plan decision 15). */
  protected readonly accepts = computed(() => {
    const project = this.store.project();
    return (card: BoardCard, to: Status) =>
      !!project && targetsOf(project, card.status.id).has(to.id);
  });
  /** Move to of a card or a row (plan decisions 16, 22), without the copy line, which comes with plan Task 16. */
  protected readonly movesOf = computed(() => {
    const project = this.store.project();
    const board = this.store.board();
    return (card: BoardCard): CardMove[] =>
      project && board
        ? cardMoves(
            project,
            board.scope,
            card,
            cardsIn(board.cards, card.status.id),
            board.nextCursor === null,
          ).filter((move) => move.kind !== 'copy')
        : [];
  });
  /** The page has gone: nothing more is focused. */
  private gone = false;
  private releaseDrag: (() => void) | null = null;
  private dialogOpen: { ref: DialogRef<unknown>; done: (extra: Extra | null) => void } | null =
    null;

  /** The board on screen: the store's, with the card waiting for the move panel in its new place. */
  protected readonly board = computed(() => {
    const board = this.store.state() === 'ready' ? this.store.board() : null;
    const waiting = this.waiting();
    return board && waiting
      ? moveOnBoard(board, waiting.card.key, waiting.to, waiting.place)
      : board;
  });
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
    destroy.onDestroy(() => {
      this.gone = true;
      this.dialogOpen?.ref.close();
      this.releaseDrag?.();
    });
    if (typeof matchMedia === 'function') {
      for (const [width, value] of [
        [SINGLE, this.single],
        [SPLIT, this.split],
        [SHEET, this.sheet],
      ] as const) {
        const query = matchMedia(width);
        value.set(query.matches);
        const follow = (event: MediaQueryListEvent) => value.set(event.matches);
        query.addEventListener('change', follow);
        destroy.onDestroy(() => query.removeEventListener('change', follow));
      }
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

  /** Alt and an arrow on a card or a done row (plan decision 16): one place up or down in its column, or to the nearest lane in that direction its status may enter (a status with resolutions opens the move panel); said when nothing moves. The browser's own Alt+ArrowLeft and Alt+ArrowRight (Back and Forward) never run. Nothing for a person who may not move cards, and nothing while the move panel is open. A done row is never reordered: Alt+ArrowUp and Alt+ArrowDown do nothing there. */
  protected keydown(event: KeyboardEvent): void {
    const arrow = ARROWS[event.key];
    if (!arrow || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const key = (event.target as Element | null)?.closest<HTMLElement>('li[data-key]')?.dataset[
      'key'
    ];
    const project = this.store.project();
    const board = this.store.board();
    const card = board && [...board.cards, ...board.done].find((each) => each.key === key);
    if (!project || !board || !card || !this.canMove() || this.waiting()) return;
    if (!arrow.across && card.status.category === 'done') return;
    event.preventDefault();
    if (!arrow.across) {
      const place = placeForStep(cardsIn(board.cards, card.status.id), card.key, arrow.step);
      if (place) void this.moveCard(card, card.status, place, 'step');
      else
        this.say(
          arrow.step < 0
            ? $localize`${card.key}:key: is already at the top.`
            : $localize`${card.key}:key: is already at the bottom.`,
        );
      return;
    }
    const to = stepAcross(project, card, arrow.step);
    if (to?.resolutions.length) this.openPanel(card, to, {}, 'step');
    else if (to) void this.moveCard(card, to, {}, 'step');
    else this.say(this.stuck(project, card, arrow.step));
  }

  /** A move picked in a card's or a row's Move to: every status opens the move panel, so a note is always possible (plan decision 14). */
  protected picked({ card, move }: { card: BoardCard; move: CardMove }): void {
    switch (move.kind) {
      case 'status':
        this.openPanel(card, move.status, {}, 'menu');
        return;
      case 'backlog':
        void this.toBacklog(card);
        return;
      case 'copy':
        return;
      default:
        void this.moveCard(card, card.status, move.place, 'menu', move.kind);
    }
  }

  /** A drag began: the lanes the card may not enter say so, and the board is not read again underneath it (plan decision 27). */
  protected lifted(card: BoardCard): void {
    this.dragged.set(card);
    this.held.set(true);
    this.releaseDrag?.();
    this.releaseDrag = this.store.hold();
  }

  protected landed(): void {
    this.dragged.set(null);
    // After the click that may end the drag on the handle.
    setTimeout(() => this.held.set(false));
  }

  /** A drop (plan decision 14): the card above the gap is its place in a column (none in an empty one), a done section takes it where its rank sorts; a drop where it was sends nothing, and a section is never reordered. A status with resolutions opens the move panel first. The drag's hold on reloads is let go once the move is on its way. */
  protected dropped(drop: BoardDrop): void {
    const release = this.releaseDrag;
    this.releaseDrag = null;
    const board = this.store.board();
    const done = drop.to.category === 'done';
    // Let go outside every lane: never mind (CDK puts the card back where it was).
    if (board && !drop.outside && !(drop.within && (done || drop.previousIndex === drop.index))) {
      const place = done
        ? {}
        : dropPlace(
            cardsIn(board.cards, drop.to.id).filter((card) => card.key !== drop.card.key),
            drop.index,
          );
      if (!drop.within && drop.to.resolutions.length)
        this.openPanel(drop.card, drop.to, place, 'drag');
      else void this.moveCard(drop.card, drop.to, place, 'drag');
    }
    release?.();
  }

  protected confirmPanel(extra: Extra): void {
    this.dialogOpen?.done(extra);
  }

  protected cancelPanel(): void {
    this.dialogOpen?.done(null);
  }

  /** Moves a card and says so (plan decisions 16, 26): Alt+Arrow and Move to slide the cards of the lanes it touches and keep focus on its handle in its new place, below 600 px in the column the select switches to first; a drop does neither (CDK animates it, the pointer is the person's). A refusal is rolled back by the store and said as a toast, with focus back on the card where the board now shows it (its handle, its link once it may not be moved, or its column's heading when it is gone). */
  private async moveCard(
    card: BoardCard,
    to: Status,
    place: Place,
    how: How,
    edge?: CardMove['kind'],
    extra: Extra = {},
  ): Promise<void> {
    const from = card.status;
    const within = from.id === to.id;
    const words = edge === 'top' || edge === 'bottom' ? { at: edge } : place;
    this.say(moveSentence(card.key, within, words, to.name));
    const outcome = await this.run(how, [laneMotion(from), laneMotion(to)], card.key, from, () =>
      this.store.move(card.key, to, place, extra),
    );
    this.settle(outcome, card, from, to, how);
  }

  /** "Back to the backlog" (Scrum view): part A's order route; the card leaves the board, so focus goes to its column's heading. */
  private async toBacklog(card: BoardCard): Promise<void> {
    this.say(moveSentence(card.key, false, {}, null));
    const outcome = await this.run('menu', [laneMotion(card.status)], card.key, card.status, () =>
      this.store.toBacklog(card.key),
    );
    this.settle(outcome, card, card.status, card.status, 'menu');
  }

  /** Sends a move: a drop at once, a keyboard or menu move inside the reorder motion of its lanes, with focus to follow the card. */
  private async run(
    how: How,
    lanes: string[],
    key: string,
    from: Status,
    send: () => Promise<MoveOutcome>,
  ): Promise<MoveOutcome> {
    if (how === 'drag') return send();
    let outcome: Promise<MoveOutcome> = Promise.resolve({ ok: true });
    await withReorderMotion(
      () => {
        outcome = send();
        this.focusCard(key, from);
      },
      this.appRef,
      reducedMotion(),
      [...new Set(lanes)],
    );
    return outcome;
  }

  private settle(outcome: MoveOutcome, card: BoardCard, from: Status, to: Status, how: How): void {
    if (outcome.ok || outcome.reason === 'dropped' || this.gone) return;
    const undone = outcome.undone ?? [];
    this.toasts.show(
      undone.length
        ? `${moveMessage(outcome.reason, card, to, from)} ${undoneToo(undone, this.locale)}`
        : moveMessage(outcome.reason, card, to, from),
    );
    // The move panel of another card has focus; after a drop, focus stays where the pointer put it unless it went with the card.
    if (this.waiting()) return;
    if (how === 'drag' && document.activeElement && document.activeElement !== document.body)
      return;
    this.focusCard(card.key, from);
  }

  /** Puts focus on the card `key` once the board shows it (below 600 px its column chosen first): on its handle, on its link when it may not be moved, or on the heading of `fallback`'s lane when the board no longer shows it. */
  private focusCard(key: string, fallback: Status): void {
    if (this.gone) return;
    const board = this.store.board();
    const card = board && [...board.cards, ...board.done].find((each) => each.key === key);
    const lane = card?.status ?? fallback;
    if (this.single()) this.chosen.set(lane.category === 'done' ? PANEL : lane.id);
    afterNextRender(
      () => {
        if (this.gone) return;
        const item = this.host.querySelector(`li[data-key="${key}"]`);
        // The whole card in view, not only its handle (after a rollback the strip keeps the scroll the move gave it).
        item?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        const target =
          item?.querySelector<HTMLElement>('app-board-handle button') ??
          item?.querySelector<HTMLElement>('a') ??
          this.laneHeading(lane);
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The move panel (plan decision 14): the card waits in its new place (hidden from screen readers, without its handle) while wave C's panel asks for a resolution when the status has them and an optional note, in a dialog beside that lane, or a sheet at the window's foot below 640 px. Move sends the move and focuses the card in its new place; Cancel, Escape or a click outside put it back, send nothing and focus its handle there. Reloads wait while it is open. */
  private openPanel(card: BoardCard, to: Status, place: Place, how: How): void {
    if (this.dialogOpen) return;
    const release = this.store.hold();
    this.waiting.set({ card, to, place, how });
    if (this.single()) this.chosen.set(to.category === 'done' ? PANEL : to.id);
    const sheet = this.sheet();
    // The lane is in the page after the next render (below 600 px the select switched to it).
    afterNextRender(
      () => {
        if (this.gone || this.waiting()?.card !== card) {
          release();
          return;
        }
        const anchor = this.laneHeading(to)?.closest<HTMLElement>('app-board-column, section');
        const ref = this.dialog.open(this.movePanel(), {
          positionStrategy: sheet
            ? createGlobalPositionStrategy(this.injector).bottom('0').left('0')
            : createFlexibleConnectedPositionStrategy(this.injector, anchor ?? this.host)
                .withPositions(PANEL_POSITIONS)
                .withPush(true)
                .withViewportMargin(16),
          ...(sheet ? { width: '100%' } : {}),
          hasBackdrop: true,
          backdropClass: sheet ? 'wl-veil' : 'cdk-overlay-transparent-backdrop',
          panelClass: sheet ? 'wl-move-sheet' : 'wl-move-pane',
          ariaLabelledBy: 'move-heading',
          // The panel's first field (its first resolution, or the note), as the panel itself focuses it.
          autoFocus: 'input, textarea',
          restoreFocus: false,
          injector: this.injector,
        });
        let settled = false;
        const done = (extra: Extra | null) => {
          if (settled) return;
          settled = true;
          this.dialogOpen = null;
          ref.close();
          this.waiting.set(null);
          if (extra) {
            void this.moveCard(card, to, place, how, undefined, extra);
            // The dialog held focus: after a drop nothing else puts it on the card (a keyboard or menu move does, in the move).
            if (how === 'drag') this.focusCard(card.key, card.status);
          } else this.focusCard(card.key, card.status);
          release();
        };
        this.dialogOpen = { ref, done };
        ref.closed.subscribe(() => done(null));
      },
      { injector: this.injector },
    );
  }

  /** The heading of a column or a done section. */
  private laneHeading(status: Status): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`h2[data-status="${status.id}"]`);
  }

  /** What Alt+Arrow says when no lane in that direction takes the card: the lane beside it by name (moves frame 10), or that the board ends there. */
  private stuck(project: ProjectDetail, card: BoardCard, step: -1 | 1): string {
    const beside = laneBeside(project, card.status.id, step);
    if (beside)
      return $localize`${card.key}:key: cannot move to ${beside.name}:to: from ${card.status.name}:from:.`;
    return step < 0
      ? $localize`${card.key}:key: cannot move further left.`
      : $localize`${card.key}:key: cannot move further right.`;
  }

  private say(text: string): void {
    announcePolitely(this.injector, text);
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
