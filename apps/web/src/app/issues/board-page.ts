import { Clipboard } from '@angular/cdk/clipboard';
import { Dialog, type DialogRef } from '@angular/cdk/dialog';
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
  afterRenderEffect,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { IssueHints } from '../commands/issue-hints';
import { hintMore } from './custom-value';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationSkipped, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  issueSchema,
  type BoardCard,
  type Issue,
  type BoardScope,
  type EpicRef,
  type Place,
  type ProjectDetail,
  type Status,
} from '@wilco/contracts';
import { FOOT_LINES } from '../session/for-you.client';
import { nextFor, nextForYouVerb, nothingElse } from '../session/for-you-words';
import { ForYouClient } from '../session/for-you.client';
import { ideasRedirect } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { opensOnKey } from '../commands/page-keys';
import { PreviewGesture, narrowWindow } from '../commands/preview-gesture';
import { inPreviewDialog, modalBox, type ModalBox } from '../commands/preview-ref';
import { IssuePreview } from './issue-preview';
import { rowSeed } from './issue-row';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { LinkDirective } from '../ui/atoms/link';
import { announcePolitely } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
import { ResultSummary } from '../ui/atoms/result-summary';
import { EpicShown } from './epic-shown';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { SprintMeter, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { waitSeen } from '../ui/atoms/wait-seen';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { openDialog } from '../ui/molecules/confirm-dialog';
import { FilterPill } from '../ui/molecules/filter-pill';
import { EmptyState } from '../ui/molecules/empty-state';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader, TitleCrumb } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Select, SelectOptionTemplate } from '../ui/molecules/select';
import {
  backSentence,
  moveSentence,
  undoMessage,
  undoMovedAlready,
  undoNotSaved,
  undoWithdrawn,
} from './backlog-messages';
import {
  cardMoves,
  cardsIn,
  dropPlace,
  laneBeside,
  lanesOf,
  moveOnBoard,
  nextChanged,
  stepAcross,
  targetsOf,
  undoOf,
  undoStands,
  visualOrder,
  walkFrom,
  walkLanes,
  walkTo,
  windowDays,
  type CardMove,
  type UndoMove,
  type WalkAt,
} from './board';
import { BoardSince } from './board-since';
import { BoardColumn, laneMotion } from './board-column';
import { BoardDrag, type BoardDrop } from './board-drag';
import { moveMessage, undoneToo } from './board-messages';
import { copyLine } from './board-words';
import { BoardDonePanel } from './board-done-panel';
import {
  BoardDoneRail,
  DONE_WIDTH,
  type DoneRoom,
  fitDoneWidth,
  foldedFor,
  lanesFit,
  readDoneChoice,
  readDoneWidth,
  storeDoneFolded,
  storeDoneWidth,
} from './board-done-rail';
import { BoardSkeleton } from './board-skeleton';
import { CommandRegistry } from '../commands/command-registry';
import {
  NewIssueButton,
  earlyNewIssue,
  newIssueVerb,
  createdSaid,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';
import { ApiClient } from '../api/api-client';
import { QuietMeter } from './quiet-meter';
import { BoardStore, type MoveOutcome, type UndoOutcome } from './board.store';
import { FilterBar, type FilterChange } from './filter-bar';
import { LABEL_FILTER, type LabelFilter } from './label-chips';
import { EPIC_FILTER, type EpicFilter } from './epic-filter';
import {
  canonicalFilters,
  filterParams,
  filtersKey,
  folded,
  goneSummary,
  goneValues,
  hasFilters,
  nameIn,
  NO_FILTERS,
  oneEpic,
  parseFilters,
  summary,
  type Filters,
  viewQueryOf,
  withoutGone,
} from './filters';
import { ViewCrumb, ViewLine, sameView, viewTitle, type OpenView } from './view-line';
import { VIEW_WORDS } from './view-words';
import { ViewsStore } from './views.store';
import { MovePanel } from './move-panel';
import { placeForStep } from './placement';
import { mayWork } from '../session/project-role';
import { StartWays } from './start-ways';
import { type LiveRead, LiveUpdates } from '../live/live-updates';
import { LIVE_TAGS, LiveTags, othersChanged } from '../live/live-tags';
import { measure, slide, tokenMs, type Stood } from '../live/flip';
import { BoardLaneSwitch, TWO_LANES } from './board-lane-switch';

/** Below this the board shows one column at a time (plan decision 31). Not a CSS breakpoint (the design system allows 640 and 900 only): the page reads it and sets a class. */
const SINGLE = '(width < 600px)';
/** The index of the lane whose start is nearest the strip's scrolled start: the lane it shows while it holds one. */
function laneInView(strip: HTMLElement): number {
  const lanes = [...strip.querySelectorAll<HTMLElement>('app-board-column')];
  const off = (i: number) =>
    Math.abs(lanes[i]!.offsetLeft - lanes[0]!.offsetLeft - strip.scrollLeft);
  return lanes.reduce((best, _, i) => (off(i) < off(best) ? i : best), 0);
}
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
/** Below 600 px, how long a card someone else moved out of the column on screen stays, saying so, before it leaves (next-020 set 3, option A). */
export const LEAVE_MS = 2400;
/** A card someone else moved out of the column on screen, as it is now, and the cards it stood after there, nearest first. */
interface Leaver {
  card: BoardCard;
  after: readonly string[];
}
const MORE_FAILED = $localize`More cards could not be loaded.`;
const LOADING_MORE = $localize`Loading more cards…`;
const MORE_SHOWN = $localize`More cards are shown.`;
const UPDATE_FAILED = $localize`The board could not be updated.`;
const NO_MORE_CHANGED = $localize`No more changed cards.`;
/** The drop toast's button that puts the move back. */
const UNDO = $localize`Undo`;

/** The board page (`/projects/:key/board`, plan Task 13, board-c frames 01 to 13 and board-c-states 01 to 22): the container. It reads the scope and the filters from the address and loads the board through its own `BoardStore`: a new key is a new page entry, a change of the query reloads it with the board kept on screen, and so does a return to the tab. It shows the compact header (the sprint's name, goal, meter and working days left on the Scrum view, "Board" on the Kanban view), the scope links and the filter bar, the board-level "Show more", the states, and the board: the columns in a strip that scrolls both ways under their sticky heads and the Done column beside it, or below 600 px one column at a time, chosen with the Column select. Cards move (plan Task 14), "since your last visit" marks what changed with J and the changed filter (Task 15), and Move to copies the line for an assistant (Task 16). */
@Component({
  selector: 'app-board-page',
  imports: [
    NewIssueButton,
    NgTemplateOutlet,
    RouterLink,
    ButtonDirective,
    LinkDirective,
    ResultSummary,
    EpicShown,
    SprintMeter,
    StatusGlyph,
    Page,
    Banner,
    EmptyState,
    FormField,
    PageHeader,
    TitleCrumb,
    PageState,
    Select,
    SelectOptionTemplate,
    BoardColumn,
    BoardDonePanel,
    BoardDoneRail,
    BoardSkeleton,
    QuietMeter,
    FilterBar,
    StartWays,
    MovePanel,
    BoardSince,
    FilterPill,
    ChangedMark,
    Icon,
    IssuePreview,
    ViewLine,
    ViewCrumb,
    BoardLaneSwitch,
  ],
  providers: [
    BoardStore,
    PreviewGesture,
    // The cards' foot lines, read with the board (For you design, "The foot line on the work").
    { provide: FOOT_LINES, useFactory: () => inject(BoardStore).lines },
    // Who changed a card just now (live updates design, option B).
    LiveTags,
    { provide: LIVE_TAGS, useFactory: () => inject(LiveTags).tags },
    {
      provide: LABEL_FILTER,
      useFactory: (): LabelFilter => {
        const page = inject(BoardPage);
        return { active: page.labelsShown, pick: (label, key) => page.pickLabel(label, key) };
      },
    },
    {
      provide: EPIC_FILTER,
      useFactory: (): EpicFilter => {
        const page = inject(BoardPage);
        return { active: page.epicsShown, pick: (epic, key) => page.pickEpic(epic, key) };
      },
    },
  ],
  host: {
    '[class.single]': 'single()',
    '[class.bounded]': 'bounded()',
    '[style.--board-top.px]': 'top()',
    '(animationstart)': 'sawWait($event)',
    '(keydown)': 'keydown($event)',
    '(document:keydown)': 'previewKeys($event); earlyKey($event)',
    '(window:resize)': 'previewResized()',
  },
  templateUrl: './board-page.html',
  styleUrls: ['./board-page.css', './board-lanes.css', './board-head.css'],
})
export class BoardPage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  protected readonly store = inject(BoardStore);
  protected readonly session = inject(SessionStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly appRef = inject(ApplicationRef);
  private readonly toasts = inject(ToastService);
  private readonly forYou = inject(ForYouClient);
  private readonly liveTags = inject(LiveTags);
  private readonly dialog = inject(Dialog);
  private readonly clipboard = inject(Clipboard);
  private readonly movePanel = viewChild.required<TemplateRef<unknown>>('movePanel');
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The filters of the address, without status and sprint (the board's scope is its sprint); equal filters are one value, so they never ask again. */
  protected readonly filters = computed<Filters>(
    () => ({ ...parseFilters(this.params()), status: [], sprint: [] }),
    { equal: (a, b) => filtersKey(a) === filtersKey(b) },
  );
  /** The scope the address asks for; null lets the API choose (plan decision 3). */
  protected readonly scopeParam = computed<BoardScope | null>(() => {
    const scope = this.params().get('scope');
    return scope === 'sprint' || scope === 'open' ? scope : null;
  });
  private readonly views = inject(ViewsStore);
  protected readonly viewWords = VIEW_WORDS;
  /** The saved view the address has open (views design, "Opening a view"): undefined while the project's list is on its way, 'removed' when it does not hold the id. */
  protected readonly openView = computed((): OpenView => {
    const id = this.params().get('view');
    if (id === null) return null;
    const list = this.views.views(this.key());
    // A list that could not be read: the page as with no view, never "removed".
    if (list === null) return this.views.failed(this.key()) ? null : undefined;
    return list.find((view) => view.id === id && view.page === 'board') ?? 'removed';
  });
  protected readonly viewOpen = computed(() => {
    const view = this.openView();
    return view && view !== 'removed' ? view : null;
  });
  /** The view's name, the heading while it is open; none while the list is on its way, so a pasted view link never shows "Board" and then jumps. */
  protected readonly title = computed(() => {
    const view = this.openView();
    return view === undefined ? '' : view && view !== 'removed' ? view.name : $localize`Board`;
  });
  /** The filters and the scope as a view keeps them. */
  protected readonly viewQuery = computed(() => viewQueryOf(this.filters(), this.scopeParam()));
  protected readonly goneValues = computed(() => {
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
  protected readonly keptQuery = computed(() =>
    viewQueryOf(withoutGone(this.filters(), this.goneValues()), this.scopeParam()),
  );
  /** A view open and as saved: its empty lanes say so in words, and the since-line says when changes lie outside it. */
  protected readonly viewAsSaved = computed(() => {
    const view = this.viewOpen();
    return !!view && view.query !== '' && sameView(view.query, this.viewQuery());
  });
  /** The whole board's link, while a view is open and someone else changed what it leaves out. */
  protected readonly outside = computed(() =>
    this.viewOpen() && this.board()?.changedOutside ? ['/projects', this.key(), 'board'] : null,
  );
  /** "Changed since my last visit" (`changed=1`, plan decision 19): a filter of the loaded cards, applied here, never sent. */
  protected readonly changedOnly = computed(() => this.params().get('changed') === '1');
  protected readonly filtered = computed(() => hasFilters(this.filters()) || this.changedOnly());
  /** The filters of the cards on screen: the last answer's, not the address's while a change is on its way or after one failed. */
  protected readonly shownFilters = computed(() => this.store.shown()?.filters ?? NO_FILTERS);
  protected readonly shownFiltered = computed(
    () => hasFilters(this.shownFilters()) || this.changedOnly(),
  );
  /** The last scope or filter change could not be loaded: the address asks for a board the cards are not, and the summary line offers Try again until a reload answers. */
  protected readonly updateFailed = signal(false);
  protected readonly updateFailedText = UPDATE_FAILED;
  protected readonly retry = new Retry();
  /** Below 600 px: one column at a time. */
  protected readonly single = signal(false);
  /** The Done column folded to a rail (design 2026-11-23). The person's choice is remembered per browser; `foldedFor` decides from it and the room (`room`): without a choice open only where every lane fits beside it. Decided again whenever the room changes (a resize, the help docked, the lanes known), never on every pixel, so a press on the rail holds until then. */
  protected readonly doneFolded = signal(readDoneChoice() === 'folded');
  /** The board's width, measured on the host as it changes. */
  private readonly width = signal(0);
  /** The width the person gave the open Done column by its grip (kept per person in this browser), and what the board's width makes of it: the width it takes, and the widest it may take (`fitDoneWidth`). */
  private readonly doneWanted = linkedSignal(() => readDoneWidth(this.session.person()?.id));
  /** The board's lane, gap and sides as its tokens say, measured with its width. */
  private readonly sizes = computed(() => {
    this.width();
    const style = getComputedStyle(this.host);
    const px = (name: string, fallback: number) =>
      parseFloat(style.getPropertyValue(name)) || fallback;
    return {
      lane: px('--board-column', 314),
      gap: px('--board-gap', 16),
      done: DONE_WIDTH.min,
      side: px('--sheet-pad', 28),
    };
  });
  protected readonly doneWidth = computed(() =>
    fitDoneWidth(this.doneWanted(), this.width(), this.sizes()),
  );
  protected readonly doneMost = computed(() =>
    fitDoneWidth(DONE_WIDTH.max, this.width(), this.sizes()),
  );
  /** The room beside the open Done column at the width it takes (`DoneRoom`); null while it cannot be measured. Known before the board's answer where the lanes are (`BoardStore.openLanes`), so the skeleton draws Done as the board will. */
  private readonly room = computed((): DoneRoom | null => {
    const width = this.width();
    const lanes = this.store.openLanes();
    // Not laid out, or no lane known yet: no answer, so a pass through it is no change of room.
    if (!width || !lanes) return null;
    const size = { ...this.sizes(), done: this.doneWidth() };
    return lanesFit(width, lanes, size) ? 'all' : lanesFit(width, 1.5, size) ? 'some' : 'none';
  });
  protected foldDone(folded: boolean): void {
    this.doneFolded.set(folded);
    storeDoneFolded(folded);
  }
  /** The grip asks for a width: widening the column is choosing it open, so it never folds under the pointer where the lanes no longer all fit beside it (it never leaves less than a lane and a half). */
  protected resizeDone(wanted: number): void {
    if (readDoneChoice() !== 'open') storeDoneFolded(false);
    this.doneWanted.set(fitDoneWidth(wanted, this.width(), this.sizes()));
  }
  protected keepDoneWidth(): void {
    storeDoneWidth(this.session.person()?.id, this.doneWidth());
  }
  /** The skeleton came into sight: the board fades in after it (plan decision 27). */
  protected readonly waited = signal(false);
  /** Where the board starts on the page: its height is the window's below it (plan decision 30). */
  protected readonly top = signal(0);
  /** Show more: `retrying` is busy after a failure, still named Try again. */
  protected readonly more = signal<'idle' | 'busy' | 'failed' | 'retrying'>('idle');
  protected readonly moreFailed = MORE_FAILED;
  /** Cards move for a person who may work in the project, never in an archived one (`mayWork`, plan decision 25): the handles, Move to, drag and Alt+Arrow. */
  protected readonly canMove = computed(() => mayWork(this.store.project()));
  private readonly api = inject(ApiClient);
  /** The board has no list to insert into: the dialog creates, then the board is read again quietly, so the card shows in its lane when the scope holds it. */
  protected readonly submit: NewIssueSubmit = async (body) => {
    const key = this.key();
    const result = await this.api.post(
      `/projects/${encodeURIComponent(key)}/issues`,
      body,
      issueSchema,
    );
    // A lost right or an archive: read again, so the board shows its read-only state.
    if (!result.ok && (result.status === 403 || result.error.code === 'project_archived'))
      void this.store.reload();
    return result;
  };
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
  /** Move to of a card or a row (plan decisions 16, 22), among the cards on screen (with the changed filter on, Move up names a card it shows). */
  protected readonly movesOf = computed(() => {
    const project = this.store.project();
    const board = this.board();
    return (card: BoardCard): CardMove[] =>
      project && board
        ? cardMoves(
            project,
            board.scope,
            card,
            cardsIn(board.cards, card.status.id),
            board.nextCursor === null,
          )
        : [];
  });
  /** The board's arrival sweep runs once per load of a page entry, never on a reload (d-beacon-signal motion table). */
  protected readonly arriving = signal(false);
  private drag: BoardDrag | null = null;
  /** The page has gone: nothing more is focused. */
  private gone = false;
  /** A pointer is pressed on the board: a leaving card waits for it to be let go. */
  private pressing = false;
  /** The pauses of the cards leaving the column on screen, one per read; cleared when the page goes. */
  private readonly leaveTimers = new Set<ReturnType<typeof setTimeout>>();
  /** The move the toast's Undo puts back: only the last move's, and only while the toast offers it (every later move takes it back). */
  private undoable: UndoMove | null = null;
  private releaseDrag: (() => void) | null = null;
  private dialogOpen: { ref: DialogRef<unknown>; done: (extra: Extra | null) => void } | null =
    null;
  /** The round J and Next changed are on: the card it began at (or found first) and the last one found (plan decision 17). */
  private round: { start: string; last: string } | null = null;

  /** The cards on screen, which every move and J read: the store's, with the card waiting for the move panel in its new place, and only the changed ones while `changed=1` is on. */
  protected readonly board = computed(() => {
    const board = this.store.state() === 'ready' ? this.store.board() : null;
    const waiting = this.waiting();
    const shown =
      board && waiting ? moveOnBoard(board, waiting.card.key, waiting.to, waiting.place) : board;
    return shown && this.changedOnly()
      ? {
          ...shown,
          cards: shown.cards.filter((card) => card.changed),
          done: shown.done.filter((card) => card.changed),
        }
      : shown;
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
  /** A sprint's name that may take more than one line of the header (board-head.css `.long`). */
  protected readonly longSprint = computed(() => (this.sprint()?.name.length ?? 0) > 28);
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
  /** No card at all. A view as saved keeps the project's lanes even then: each says so in words (views design, "The board"). */
  protected readonly empty = computed(() => {
    const board = this.board();
    if (this.viewAsSaved() && !this.changedOnly()) return false;
    return !!board && board.cards.length === 0 && board.done.length === 0;
  });
  /** The filter line (with the changed filter and the since-line): while the board has cards, or filters are asked for or shown, as on Issues; not with no sprint running, and not over a board with no card yet, whose stage stands right under the header. */
  protected readonly showBar = computed(
    () => !this.noSprint() && (!this.empty() || this.filtered() || this.shownFiltered()),
  );
  /** `mayWork` is false in an archived project too: nobody is told to add issues to it. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()));
  /** What the cards on screen show; while a change is on its way the line keeps its sentence (and says "Updating…" once the wait lasts). The changed filter has its own sentence alone, and is one of "your filters" with others. */
  protected readonly summary = computed(() => {
    if (this.viewOpen() && this.goneValues().length > 0 && !this.changedOnly())
      return goneSummary(this.shownFilters(), this.goneValues());
    if (!this.changedOnly())
      return summary(
        this.shownFilters(),
        (id) => nameIn(this.store.people(), id),
        (key) => this.epicNamed(key)?.title ?? null,
      );
    return hasFilters(this.shownFilters())
      ? $localize`Showing issues matching your filters.`
      : $localize`Showing issues changed since your last visit.`;
  });
  /** A new answer, or the changed filter turned on or off: the summary is said again even when its sentence stays ("matching your filters"). */
  protected readonly summaryRevision = computed(() => [this.store.shown(), this.changedOnly()]);
  /** The summary line: while filters are asked for or shown, and after a change that failed (a scope change too, and from the no-sprint state, which have no other place to say it). An empty result has its own frame, except while a view is open: its line (changed, Save for everyone, Reset) stays, whatever the result. */
  /** The summary line is asked for (a view in the address, or filters): the skeleton keeps its row while the board is on its way. */
  protected readonly summaryAsked = computed(
    () => this.params().get('view') !== null || this.filtered(),
  );
  protected readonly summaryLine = computed(() => {
    const view = this.params().get('view') !== null;
    return (
      this.updateFailed() ||
      (!this.noSprint() &&
        (this.filtered() || this.shownFiltered() || view) &&
        (view || !this.emptyResult()))
    );
  });
  /** The changed filter emptied the loaded cards while more are left: the empty state says so and offers Show more (it cannot say nothing matches). */
  protected readonly changedUnloaded = computed(
    () => this.empty() && this.changedOnly() && this.board()?.nextCursor !== null,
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
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  /** The strip's own width inside its scroll bar (its 100cqi), measured as it changes: a resize, and the Done column opened, folded or widened, which leave the page's width as it is. 0 while there is no strip. */
  private readonly stripWidth = signal(0);
  /** The strip holds one lane of several (from 600 to 751 px, from 900 to 991 beside the open sidebar, wider beside an open Done column): the lane switcher shows above it and the strip rests on whole lanes (the owner, 2026-12-24, board-edges item 4 C). */
  protected readonly oneLane = computed(() => {
    const width = this.stripWidth();
    return width > 0 && width < TWO_LANES && this.columns().length > 1;
  });
  /** The lane the strip shows while it holds one (`laneInView`), followed as it scrolls. */
  protected readonly laneShown = signal(0);
  /** A press on the lane switcher: the strip brings that lane to its start, smoothly, at once under reduced motion. */
  protected bringLane(index: number): void {
    const strip = this.strip()?.nativeElement;
    const lanes = strip?.querySelectorAll<HTMLElement>('app-board-column');
    if (!strip || !lanes?.[index]) return;
    strip.scrollTo({
      left: lanes[index].offsetLeft - lanes[0]!.offsetLeft,
      behavior: reducedMotion() ? 'instant' : 'smooth',
    });
  }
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
  /** The column shown below 600 px: the first open one until the person chooses (kept in the page, not the address). One read before the lanes came chose nothing. */
  protected readonly chosen = linkedSignal<readonly { value: string }[], string>({
    source: () => this.choices(),
    computation: (choices, previous) =>
      previous?.source.length && choices.some((choice) => choice.value === previous.value)
        ? previous.value
        : (choices[0]?.value ?? PANEL),
  });
  protected readonly panel = PANEL;
  /** Below 600 px, the cards someone else just moved out of the column on screen, by key: each stays in its place `LEAVE_MS` with their who-tag and its new last change, then slides out and the others close up (next-020 set 3, option A). */
  private readonly leaving = signal<ReadonlyMap<string, Leaver>>(new Map());
  /** The cards of the column shown below 600 px, with those leaving it back in their places (a card back in the column meanwhile shows once, as it is). */
  protected readonly chosenCards = computed(() => {
    const lane = [
      ...(this.columns().find((column) => column.status.id === this.chosen())?.cards ?? []),
    ];
    for (const { card, after } of this.leaving().values()) {
      if (lane.some((each) => each.id === card.id)) continue;
      // After the nearest card it stood after that is still drawn (another leaver's anchor may have gone), else first.
      const at = after.map((key) => lane.findIndex((each) => each.key === key)).find((i) => i >= 0);
      lane.splice((at ?? -1) + 1, 0, card);
    }
    return lane;
  });

  /** The header's New issue, shown while the person may add issues; the command menu opens it. */
  protected readonly newIssue = viewChild(NewIssueButton);
  /** C pressed before New issue is drawn, while the project is read (files-d review minor 6). */
  protected readonly earlyKey = earlyNewIssue(
    this.newIssue,
    this.store,
    this.key,
    this.canMove,
    this.host,
  );
  /** The empty board's lead (empty-states prototype, take A): for people who may add, and for a Viewer. */
  protected readonly emptyLead = {
    add: (name: string) =>
      $localize`Open issues of ${name}:name: show here as cards, one column for each status.`,
    watch: (name: string) => $localize`Cards show here once ${name}:name: has open issues.`,
  };

  private readonly gesture = inject(PreviewGesture);
  /** The issue the board's modal shows (`?peek`, issue preview design, "The address"); below 900 px a link leads to the page. */
  protected readonly peek = computed(() => this.params().get('peek'));
  /** Where focus goes back to on close: the open card's link, the card that took its place in its lane, or that lane's heading (design, "The modal on the board"). */
  protected readonly origin = signal<HTMLElement | null>(null);
  /** The card a gesture or a walk just opened: only then does the modal get its seed, never for a reload, a pasted address or a followed link (design call 34). */
  private readonly seeded = signal<string | null>(null);
  protected readonly seed = computed(() => {
    const key = this.peek();
    const project = this.store.project();
    const board = this.board();
    const card =
      key && key === this.seeded() && board
        ? [...board.cards, ...board.done].find((each) => each.key === key)
        : null;
    return card && project ? rowSeed(card, project) : null;
  });
  /** The lanes the modal walks as the board stands now, the Done column last while it is shown (design, "Walking"). */
  private readonly lanesToWalk = computed(() => {
    const project = this.store.project();
    const board = this.board();
    return project && board ? walkLanes(project, board, !this.doneFolded()) : [];
  });
  /** Where the open card stands, or stood once it left the board, so J and K go on from its neighbours. */
  private readonly walking = signal<{ key: string; at: WalkAt } | null>(null);
  protected readonly walkable = computed(() => {
    const key = this.peek();
    return !!key && this.walking()?.key === key;
  });
  /** The elements the modal's top stands under: the lane heads. */
  protected readonly laneHeads = 'app-board-column h2.head';
  /** Where the card stood when the modal closed: focus goes to its successor when the read on close takes it away. */
  private lastWalk: WalkAt | null = null;
  /** The open card last brought into view in the strip. */
  private inView: string | null = null;
  /** The modal's box while its chunk is on its way (design call 45). */
  protected readonly waitingBox = signal<ModalBox | null>(null);
  /** The waiting surface was drawn for this visit: the modal then takes its place without motion, so the veil and the box never blink (call 45). */
  protected readonly previewWaited = signal(false);
  private readonly waitingClose = viewChild('waitingClose', { read: ElementRef });

  constructor() {
    // What these rows say of each issue, for its skeleton (`IssueHints`).
    const hints = inject(IssueHints);
    effect(() => {
      const board = this.board();
      if (board) hints.note([...board.cards, ...board.done], hintMore(this.store.project()));
    });
    viewTitle(() => {
      const view = this.viewOpen();
      return view ? $localize`${view.name}:name: · ${this.key()}:key: board – wilco` : null;
    });
    // With a view in the address the page asks for the project's views itself: it does not wait on the sidebar.
    effect(() => {
      const key = this.key();
      const asked = this.params().get('view') !== null;
      untracked(() => (asked ? void this.views.ensure(key) : undefined));
    });
    // The command menu offers New issue exactly while the page shows its button.
    inject(CommandRegistry).provide(
      computed(() => ({
        verbs: [
          ...(this.canMove() ? [newIssueVerb(this.newIssue)] : []),
          nextForYouVerb((from) => this.nextForYou(from)),
        ],
      })),
      inject(DestroyRef),
    );
    const destroy = inject(DestroyRef);
    // The sidebar's Board link again, on the board: no address changes, so the router skips it, and the page itself does not scroll from 600 px (it is bounded): the strip and the open Done column go back to their top, as the window does on other pages (`Sidebar`).
    const again = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationSkipped) || event.url.includes('#')) return;
      for (const scroller of this.host.querySelectorAll('.strip, app-board-done-panel')) {
        scroller.scrollTop = 0;
      }
    });
    destroy.onDestroy(() => again.unsubscribe());
    destroy.onDestroy(() => {
      this.gone = true;
      for (const timer of this.leaveTimers) clearTimeout(timer);
      this.drag?.destroy();
      this.dialogOpen?.ref.close();
      this.releaseDrag?.();
    });
    afterNextRender(
      () => {
        this.drag = new BoardDrag(this.host, this.dragHooks());
        this.width.set(this.host.clientWidth);
      },
      { injector: this.injector },
    );
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => this.width.set(this.host.clientWidth));
      observer.observe(this.host);
      destroy.onDestroy(() => observer.disconnect());
    }
    // The strip's width and the lane it shows, read from the strip itself after the render that draws it, so the lane switcher comes with the strip and not a frame later.
    afterRenderEffect((cleanup) => {
      const strip = this.strip()?.nativeElement;
      this.stripWidth.set(strip?.clientWidth ?? 0);
      if (!strip) return;
      const scrolled = () => this.laneShown.set(laneInView(strip));
      scrolled();
      strip.addEventListener('scroll', scrolled, { passive: true });
      cleanup(() => strip.removeEventListener('scroll', scrolled));
      if (typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.stripWidth.set(strip.clientWidth));
      observer.observe(strip);
      cleanup(() => observer.disconnect());
    });
    // The Done column follows the room each time its answer changes, the person's fold kept (`foldedFor`).
    let measured: string | null = null;
    effect(() => {
      const room = this.room();
      if (room === null || room === measured) return;
      measured = room;
      untracked(() => this.doneFolded.set(foldedFor(readDoneChoice(), room)));
    });
    let swept: string | null = null;
    effect(() => {
      const key = this.key();
      const ready = this.store.state() === 'ready' && !!this.board();
      if (swept === key || !ready) return;
      swept = key;
      if (reducedMotion()) return;
      untracked(() => this.arriving.set(true));
      const timer = setTimeout(() => this.arriving.set(false), 1400);
      destroy.onDestroy(() => clearTimeout(timer));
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
    // Another person's changes show as they happen (live updates design): a nudge for the project reads the board again, quietly. The stream's `ready` on a return to the tab is that read too, and when the stream could not open, LiveUpdates reads on the return itself, so the board keeps no visibilitychange of its own.
    const live = inject(LiveUpdates);
    effect((cleanup) => {
      const key = this.key();
      cleanup(live.watch({ project: key }, (read) => this.liveRead(read)));
    });
    // A card leaving the column on screen is gone at once once that column is not shown (another column chosen, a wider window, another project).
    effect(() => {
      this.key();
      this.chosen();
      this.single();
      untracked(() => this.leaving().size && this.leaving.set(new Map()));
    });
    // A press on a leaving card's Move to opens nothing: the card leaves at once (its moves are those of the column it left). Its link still opens the issue.
    const pressed = (event: Event) => {
      const key = this.leaverOf(event.target);
      if (!key || !(event.target as Element).closest('app-board-handle')) return;
      event.preventDefault();
      event.stopPropagation();
      void this.leave([key]);
    };
    this.host.addEventListener('click', pressed, true);
    // Nothing leaves under a pressed pointer: a leaving card waits for the press to end (and its click to land).
    const down = () => (this.pressing = true);
    const up = () => setTimeout(() => (this.pressing = false));
    this.host.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    destroy.onDestroy(() => {
      this.host.removeEventListener('click', pressed, true);
      this.host.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    });
    this.followTop(destroy);
    // The preview's modal: below 900 px a `?peek` leads to the issue's page with the board under it; otherwise the open card keeps its place in the walk, is brought into view, and is where focus goes back to.
    effect(() => {
      const peek = this.peek();
      const lanes = this.lanesToWalk();
      untracked(() => {
        if (peek && narrowWindow()) {
          void this.gesture.narrowed(peek);
          return;
        }
        if (!peek) {
          this.lastWalk = this.walking()?.at ?? this.lastWalk;
          this.walking.set(null);
          this.waitingBox.set(null);
          this.previewWaited.set(false);
          this.inView = null;
          return;
        }
        const last = this.walking();
        const at = walkFrom(lanes, peek, last?.key === peek ? last.at : null);
        this.walking.set(at ? { key: peek, at } : null);
        if (!this.waitingBox()) this.waitingBox.set(this.modalBoxNow());
        afterNextRender(() => this.findOrigin(peek), { injector: this.injector });
      });
    });
    // The waiting surface drawn: focus on its Close, off the card under the veil.
    effect(() => {
      const close = this.waitingClose()?.nativeElement as HTMLElement | undefined;
      if (!close) return;
      untracked(() => this.previewWaited.set(true));
      close.focus();
    });
    destroy.onDestroy(
      this.gesture.install(
        this.host,
        () => this.peek(),
        (link) => {
          this.origin.set(link);
          this.seeded.set(link.dataset['peek'] ?? null);
        },
      ),
    );
    // A read that shows the card changed since the drop (somebody moved or edited it, even away and back) takes the toast's Undo back and says so: the server would refuse it. Focus on the button goes to the card.
    effect(() => {
      this.store.board();
      untracked(() => {
        // Until the drop is answered the board only shows it on its way (a refusal rolls it back and says so itself).
        const back = this.undoable;
        const card = back && this.stored(back.key);
        if (!back || back.change === undefined || (card && undoStands(card, back))) return;
        this.withdrawUndo(back, undoWithdrawn(back.key));
      });
    });
    let shownKey: string | null = null;
    effect(() => {
      const key = this.key();
      const query = { scope: this.scopeParam(), filters: this.filters() };
      untracked(() => {
        // An Ideas has no board of cards: its list is /ideas, or its project's Ideas (ideas design, "Where Ideas sits"; Ideas per project design).
        const elsewhere = ideasRedirect(this.session, key, 'board');
        if (elsewhere) {
          void this.router.navigateByUrl(elsewhere, { replaceUrl: true });
          return;
        }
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

  /** Clear filters, a gesture of its own (the changed filter too); focus goes to the filter field, which outlives the change. */
  protected async clear(): Promise<void> {
    await this.navigate(NO_FILTERS, true, { changed: null, view: null });
    afterNextRender(
      () => {
        const field = this.host.querySelector<HTMLInputElement>('app-filter-bar input');
        if (field) field.focus();
        else focusHeading(this.host);
      },
      { injector: this.injector },
    );
  }

  /** The labels the cards on screen are filtered by: their chips wear the ring. */
  readonly labelsShown = computed(() => this.shownFilters().label);
  /** The epics the cards on screen are filtered by: their tags wear the ring. */
  readonly epicsShown = computed(() => this.shownFilters().epic);
  /** The board shows one epic and nothing else: the Showing line draws its tag and offers Show all and Open the epic (epics design, "The web: the board and the issue list"). */
  protected readonly epicShown = computed(() => {
    const only = this.changedOnly() ? null : oneEpic(this.shownFilters());
    return only === null ? null : this.epicNamed(only);
  });
  /** The card a label or epic press came from, and the pill of its filter: once the board answers, focus goes to the card's title, or to the pill when the card has left the board. */
  private pressedFrom: { key: string; pill: string } | null = null;

  /** A loaded epic by its key. */
  private epicNamed(key: string): EpicRef | null {
    return this.store.epics()?.find((epic) => epic.key === key) ?? null;
  }

  /** A label chip pressed on the card `key` (board-labels prototype, variant A): the label joins the address's label filter, or leaves it when it is there already (whatever its case), one history entry per press. */
  pickLabel(label: string, key: string): void {
    const filters = this.filters();
    const on = filters.label.some((each) => folded(each) === folded(label));
    const next = on
      ? filters.label.filter((each) => folded(each) !== folded(label))
      : [...filters.label, label];
    this.pressedFrom = { key, pill: 'app-filter-pill.label-pill button.open' };
    this.change({ filters: canonicalFilters({ ...filters, label: next }), push: true });
  }

  /** An epic's tag pressed on the card `key`: the epic joins the address's epic filter, or leaves it when it is there already, as a label does, one history entry per press. */
  pickEpic(epic: string, key: string): void {
    const filters = this.filters();
    const next = filters.epic.includes(epic)
      ? filters.epic.filter((each) => each !== epic)
      : [...filters.epic, epic];
    this.pressedFrom = { key, pill: 'app-filter-pill.epic-pill button.open' };
    this.change({ filters: canonicalFilters({ ...filters, epic: next }), push: true });
  }

  protected want(what: 'people' | 'labels' | 'sprints' | 'epics'): void {
    if (what === 'people') void this.store.loadPeople();
    else if (what === 'labels') void this.store.loadLabels();
    else if (what === 'epics') void this.store.loadEpics();
  }

  /** The board-level "Show more" (plan decision 7): one button through idle, busy and failed (named Try again after a failure), so focus stays on it (board-c frame 05, states frame 03). Busy, it says "Loading more cards…" once the wait lasts; the cards that came are said, and when the last page takes the line away focus goes to the first card that arrived. */
  protected async showMore(focusFirst = true): Promise<boolean | null> {
    const now = this.more();
    if (now === 'busy' || now === 'retrying') return null;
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
    if (!loaded) return loaded;
    announcePolitely(this.injector, MORE_SHOWN);
    if (!focusFirst) return true;
    const first = this.board()?.cards.find((card) => !before.has(card.id));
    refocusAfterRender(this.injector, this.host, () =>
      first ? this.host.querySelector<HTMLElement>(`li[data-key="${first.key}"] a`) : null,
    );
    return true;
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
    const from = this.pressedFrom;
    this.pressedFrom = null;
    if (done && from !== null)
      afterNextRender(
        () =>
          (
            this.host.querySelector<HTMLElement>(`li[data-key="${from.key}"] a.title`) ??
            this.host.querySelector<HTMLElement>(from.pill)
          )?.focus(),
        { injector: this.injector },
      );
    else if (done) refocusAfterRender(this.injector, this.host);
  }

  /** "Changed since my last visit" on or off: the address only (the cards are filtered here), one history entry per press. */
  protected toggleChanged(on: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { changed: on ? '1' : null },
      queryParamsHandling: 'merge',
    });
  }

  /** J or Next changed (plan decision 17): focus on the next changed card after the focused one (J) or after the last one found (the button), in column order then rank order; past the last one loaded while more cards are left it reads the next page and goes on there (one page a press); wrapping once round the board: back at the card the round began, focus stays and "No more changed cards." is said, and the next press begins a new round. Below 600 px the Column select shows the card's column first. */
  protected async nextChanged(fromButton = false): Promise<void> {
    const project = this.store.project();
    const board = this.board();
    if (!project || !board) return;
    let order = visualOrder(project, board);
    const focused =
      document.activeElement?.closest<HTMLElement>('li[data-key]')?.dataset['key'] ?? null;
    const from = fromButton ? (this.round?.last ?? null) : focused;
    const going = this.round !== null && this.round.last === from ? this.round : null;
    const start =
      going?.start ?? (order.some((card) => card.key === from && card.changed) ? from : null);
    // No changed card after this one among those loaded, and more are left: read the next page first (one per press, said as Show more says it), and go on there.
    const at = order.findIndex((card) => card.key === from);
    if (board.nextCursor !== null && !order.slice(at + 1).some((card) => card.changed)) {
      const before = new Set(order.map((card) => card.key));
      if (!(await this.showMore(false))) return;
      const now = this.board();
      if (!now) return;
      order = visualOrder(project, now);
      const fresh = order.find((card) => card.changed && !before.has(card.key));
      if (fresh) {
        this.round = { start: start ?? fresh.key, last: fresh.key };
        this.focusCard(fresh.key, fresh.status, 'link', true);
        return;
      }
      // "More cards are shown." was said: the next press reads on.
      if (now.nextCursor !== null) return;
    }
    const next = nextChanged(order, from);
    if (!next || next.key === start) {
      this.round = null;
      this.say(NO_MORE_CHANGED);
      return;
    }
    this.round = { start: start ?? next.key, last: next.key };
    this.focusCard(next.key, next.status, 'link', true);
  }

  private navigate(
    filters: Filters,
    push: boolean,
    extra: Record<string, string | null> = {},
  ): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...filterParams(filters), status: null, sprint: null, ...extra },
      queryParamsHandling: 'merge',
      replaceUrl: !push,
    });
  }

  /** A created issue: the board read again (its card lands in its lane), and a toast names it with its link. */
  protected created({ key, sprintFailed, notAdded }: NewIssueCreated): void {
    void this.store.reload();
    this.toasts.show(
      createdSaid(sprintFailed ?? $localize`Created ${key}:key:.`, notAdded),
      sprintFailed ? 'failure' : 'done',
      ['/issues', key],
    );
  }

  /** A lost right or an archive closed the dialog: focus goes to the heading once the button is gone. */
  protected readonly refused = (message: string): void => {
    refocusAfterRender(this.injector, this.host);
    this.toasts.show(message);
  };

  /** Alt and an arrow on a card or a done row (plan decision 16): one place up or down in its column, or to the nearest lane in that direction its status may enter (a status with resolutions opens the move panel); said when nothing moves. The browser's own Alt+ArrowLeft and Alt+ArrowRight (Back and Forward) never run. Nothing for a person who may not move cards, and nothing while the move panel is open. A done row is never reordered: Alt+ArrowUp and Alt+ArrowDown do nothing there. */
  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'j' || event.key === 'J') {
      this.jPressed(event);
      return;
    }
    const arrow = ARROWS[event.key];
    if (!arrow || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const key = (event.target as Element | null)?.closest<HTMLElement>('li[data-key]')?.dataset[
      'key'
    ];
    // A card leaving the column on screen is not moved from there: it leaves at once.
    if (key && this.leaving().has(key)) {
      event.preventDefault();
      void this.leave([key]);
      return;
    }
    const project = this.store.project();
    const board = this.board();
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

  /** J inside the board region only (a column, the Done column), never in a field, with a modifier, while the move panel is open or a drag runs, or on a first visit (plan decision 17: a single-key shortcut active only on focus, WCAG 2.2 SC 2.1.4). */
  private jPressed(event: KeyboardEvent): void {
    const target = event.target as Element | null;
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.isComposing ||
      !target?.closest('app-board-column, app-board-done-panel') ||
      target.closest('input, textarea, select, [contenteditable], [role="menu"]') ||
      this.store.since() === null ||
      this.waiting() ||
      this.dragged()
    )
      return;
    event.preventDefault();
    void this.nextChanged();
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
        this.copyFor(card);
        return;
      default:
        void this.moveCard(card, card.status, move.place, 'menu', move.kind);
    }
  }

  /** "Copy line for assistant" (plan decision 22): copies the line and changes nothing; the toast follows what the copy answered, never before it. */
  private copyFor(card: BoardCard): void {
    if (this.clipboard.copy(copyLine(card.key)))
      this.toasts.show(
        $localize`Line for ${card.key}:key: copied. Paste it to your assistant.`,
        'done',
      );
    else
      this.toasts.show(
        $localize`The line could not be copied. Open ${card.key}:key: and copy it there.`,
        'failure',
      );
  }

  /** What the board's drag asks the page (`BoardDrag`): the cards and statuses on screen, the workflow, whether a pick-up may start (a person who may move cards, from 900 px, no move panel open), and where its lift, drop and end go. */
  private dragHooks() {
    return {
      card: (key: string) => {
        const board = this.board();
        return board ? [...board.cards, ...board.done].find((card) => card.key === key) : undefined;
      },
      status: (id: string) => this.store.project()?.statuses.find((status) => status.id === id),
      accepts: (card: BoardCard, to: Status) =>
        to.id === card.status.id || this.accepts()(card, to),
      enabled: () =>
        this.canMove() && !this.split() && !this.waiting() && !this.dialogOpen && !this.peek(),
      reduced: reducedMotion,
      lifted: (card: BoardCard) => this.lifted(card),
      dropped: (drop: BoardDrop) => this.dropped(drop),
      landed: () => this.landed(),
      render: () => this.appRef.tick(),
    };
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
    const board = this.board();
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
    const sentence = moveSentence(card.key, within, words, to.name);
    // A drop says where the card went in a toast (role status, so it is heard once), with Undo (`undoOf`), or with why there is none: the workflow has no way back. A keyboard or menu move keeps focus on the card and is said by the announcer. Either takes back the Undo of the move before.
    const project = this.store.project();
    const before = this.store.board();
    const back = how === 'drag' && project && before ? undoOf(project, before, card, to) : null;
    this.undoable = back;
    if (how === 'drag')
      this.toasts.show(
        back || within
          ? sentence
          : `${sentence} ${$localize`The workflow does not lead back to ${from.name}:from:.`}`,
        'done',
        undefined,
        back ? { label: UNDO, run: () => void this.undo(back) } : undefined,
      );
    else {
      this.toasts.withdraw();
      this.say(sentence);
    }
    const sending = this.run(how, [laneMotion(from), laneMotion(to)], card.key, from, () =>
      this.store.move(card.key, to, place, extra),
    );
    if (back) back.drop = sending;
    const outcome = await sending;
    if (back && outcome.ok && this.undoable === back) {
      // A drop that wrote nothing (a repeat) has nothing to put back.
      if (outcome.move === undefined) this.withdrawUndo(back);
      else back.change = this.stored(card.key)?.lastChange ?? null;
    }
    this.settle(outcome, card, from, to, how);
  }

  /** Takes a standing Undo back: the toast keeps its sentence (or says `why`), and focus on its button goes to the card. */
  private withdrawUndo(back: UndoMove, why?: string): void {
    this.undoable = null;
    if (this.toasts.current()?.action?.label !== UNDO) return;
    const held = !!document.activeElement?.closest('app-toasts');
    if (why) this.toasts.show(why, 'done');
    else this.toasts.withdraw();
    if (held) this.focusCard(back.key, back.from);
  }

  /** The card `key` as the store has it, open or done. */
  private stored(key: string): BoardCard | undefined {
    const board = this.store.board();
    return board ? [...board.cards, ...board.done].find((each) => each.key === key) : undefined;
  }

  /** "Back to the backlog" (Scrum view): part A's order route; the card leaves the board, so focus goes to its column's heading. */
  private async toBacklog(card: BoardCard): Promise<void> {
    this.undoable = null;
    this.toasts.withdraw();
    this.say(moveSentence(card.key, false, {}, null));
    const outcome = await this.run('menu', [laneMotion(card.status)], card.key, card.status, () =>
      this.store.toBacklog(card.key),
    );
    this.settle(outcome, card, card.status, card.status, 'menu');
  }

  /** Undo in a drop's toast (undo design): the card shows back where it was at once, and the store sends the drop's own move after it, so the server puts back exactly what the drop wrote, or refuses when anything changed since. A card the board already shows elsewhere sends nothing. Said in a toast either way, with focus on the card in its old place (the button it had is gone with the toast's offer); the cards slide as after a keyboard move. */
  private async undo(back: UndoMove): Promise<void> {
    if (this.undoable !== back || !back.drop) return;
    this.undoable = null;
    const card = this.stored(back.key);
    if (!card || !undoStands(card, back)) {
      this.toasts.show(undoMovedAlready(back.key));
      this.focusCard(back.key, back.to);
      return;
    }
    const within = back.from.id === back.to.id;
    this.toasts.show(backSentence(back.key, within, back.above, back.to.name), 'done');
    const drop = back.drop;
    const outcome = await this.run(
      'menu',
      [laneMotion(back.from), laneMotion(back.to)],
      back.key,
      back.from,
      () =>
        this.store.undo(back.key, back.to, drop, {
          resolution: back.resolution,
          after: back.after,
        }),
    );
    if (outcome.ok || outcome.reason === 'dropped' || this.gone) return;
    if (outcome.reason === 'not_saved') {
      // Nothing changed: the same Undo is offered again with "Try again" (a request that did land is answered as the same undo).
      this.undoable = back;
      this.toasts.show(undoNotSaved(back.key), 'failure', undefined, {
        label: UNDO,
        run: () => void this.undo(back),
      });
    } else {
      const undone = outcome.undone ?? [];
      this.toasts.show(
        [
          undoMessage(outcome.reason, 'board', back.key, {
            from: back.from.name,
            to: back.to.name,
            resolution: back.resolution,
            ...(outcome.sprint ? { sprint: outcome.sprint } : {}),
            ...(outcome.epic ? { epic: outcome.epic } : {}),
          }),
          undone.length ? undoneToo(undone, this.locale) : undefined,
        ]
          .filter(Boolean)
          .join(' '),
      );
    }
    // The button that was pressed is gone: focus goes to the card where the board now shows it.
    if (!this.waiting()) this.focusCard(back.key, back.from);
  }

  /** Sends a move: a drop at once, a keyboard or menu move inside the reorder motion of its lanes, with focus to follow the card. */
  private async run<O extends MoveOutcome | UndoOutcome>(
    how: How,
    lanes: string[],
    key: string,
    from: Status,
    send: () => Promise<O>,
  ): Promise<O> {
    if (how === 'drag') return send();
    let outcome: Promise<O> = Promise.resolve({ ok: true } as O);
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
      [
        moveMessage(outcome.reason, card, to, from),
        undone.length ? undoneToo(undone, this.locale) : undefined,
      ]
        .filter(Boolean)
        .join(' '),
    );
    // The move panel of another card has focus; after a drop, focus stays where the pointer put it unless it is on the card (which the rollback moves, dropping focus) or went with it.
    if (this.waiting()) return;
    const active = document.activeElement;
    if (
      how === 'drag' &&
      active &&
      active !== document.body &&
      !active.closest(`li[data-key="${card.key}"]`)
    )
      return;
    this.focusCard(card.key, from);
  }

  /** Puts focus on the card `key` once the board shows it (below 600 px its column chosen first): on its handle (`on` its link for J), on its link when it may not be moved, or on the heading of `fallback`'s lane when the board no longer shows it. `glide` scrolls it into view smoothly, at once under reduced motion (J: plan decision 17). */
  private focusCard(
    key: string,
    fallback: Status,
    on: 'handle' | 'link' = 'handle',
    glide = false,
  ): void {
    if (this.gone) return;
    const board = this.board();
    const card = board && [...board.cards, ...board.done].find((each) => each.key === key);
    const lane = card?.status ?? fallback;
    if (this.single()) this.chosen.set(lane.category === 'done' ? PANEL : lane.id);
    afterNextRender(
      () => {
        if (this.gone) return;
        const item = this.host.querySelector(`li[data-key="${key}"]`);
        // The whole card in view, not only its handle (after a rollback the strip keeps the scroll the move gave it).
        item?.scrollIntoView?.({
          block: 'nearest',
          inline: 'nearest',
          ...(glide ? { behavior: reducedMotion() ? 'instant' : 'smooth' } : {}),
        });
        const handle =
          on === 'handle' ? item?.querySelector<HTMLElement>('app-board-handle button') : null;
        // A move into the folded Done column focuses its rail; J (`link`) keeps the focus where it was, inside the lanes it walks.
        const target =
          handle ??
          item?.querySelector<HTMLElement>('a') ??
          this.laneHeading(lane, on === 'handle');
        // The scroll above is the one that moves the strip: a smooth one is not cut short.
        target?.focus({ preventScroll: glide });
      },
      { injector: this.injector },
    );
  }

  /** The move panel (plan decision 14): the card waits in its new place (hidden from screen readers, without its handle) while wave C's panel asks for a resolution when the status has them and an optional note, in a dialog beside that lane, or a sheet at the window's foot below 640 px. Move sends the move and focuses the card in its new place; Cancel, Escape or a click outside put it back, send nothing and focus its handle there. Reloads wait while it is open. */
  private openPanel(card: BoardCard, to: Status, place: Place, how: How): void {
    if (this.dialogOpen) return;
    // The toast sits above the panel's backdrop: a standing Undo would move a card under the panel's feet.
    this.undoable = null;
    this.toasts.withdraw();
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
        const anchor = this.laneHeading(to, true)?.closest<HTMLElement>(
          'app-board-column, section, app-board-done-rail',
        );
        const ref = openDialog(this.dialog, this.movePanel(), {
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

  /** The heading of a column or a done section; with `rail`, for a done status while the Done column is folded, its rail, which stands for every done section (a move's focus goes there, the move panel opens beside it). */
  private laneHeading(status: Status, rail = false): HTMLElement | null {
    return (
      this.host.querySelector<HTMLElement>(`h2[data-status="${status.id}"]`) ??
      (rail && status.category === 'done'
        ? this.host.querySelector<HTMLElement>('app-board-done-rail .rail')
        : null)
    );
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
  /** A live read (live updates design): the board read again quietly; where it changed, the cards slide from where they stood, and a card someone else changed just now wears their who-tag. A catch-up (`ready`, `reread`) marks nobody. A failure says nothing; an answer clears a failed change it caught up with. */
  private async liveRead(read: LiveRead): Promise<void> {
    // The cards as they stood just before the paint: after a first load the read waited for, those it showed. A read that went into a loud reload while the board was held paints without `beforeShow`, so the board as the nudge found it stands in.
    const cards = () => [...(this.store.board()?.cards ?? []), ...(this.store.board()?.done ?? [])];
    let before = cards();
    let shown = this.chosenCards().map((card) => card.key);
    let stood: Stood | null = null;
    const done = await this.store.live(() => {
      before = cards();
      shown = this.chosenCards().map((card) => card.key);
      stood = measure(this.host);
    });
    if (!done) return;
    this.updateFailed.set(false);
    afterNextRender(() => stood && slide(this.host, stood), { injector: this.injector });
    // A leaving card the read put back in the column (an Undo) stays there as any card: its pause ends.
    const back = new Set(
      this.columns()
        .find((column) => column.status.id === this.chosen())
        ?.cards.map((card) => card.key),
    );
    if ([...this.leaving().keys()].some((key) => back.has(key)))
      this.leaving.update((leaving) => new Map([...leaving].filter(([key]) => !back.has(key))));
    if (read.catchUp) return;
    const after = cards();
    const found = othersChanged(before, after, this.session.person()?.id ?? null);
    this.liveTags.show(found);
    // Set before the answer is drawn, so a leaving card never blinks out of its place.
    this.sayLeaving(found, shown, after);
  }

  /** Below 600 px (next-020 set 3, option A): the cards someone else moved out of the column on screen (`shown`, its keys as they stood) stay in their places `LEAVE_MS`, wearing their who-tag and saying "Piotr moved this to Code review, just now", then leave together. A card that left the board (a filter, its sprint) or that the person moved leaves as before. */
  private sayLeaving(
    found: ReadonlyMap<string, unknown>,
    shown: readonly string[],
    after: readonly BoardCard[],
  ): void {
    const column = this.chosen();
    if (!this.single() || column === PANEL) return;
    const now = new Map(after.map((card) => [card.key, card]));
    const going = new Map<string, Leaver>();
    shown.forEach((key, at) => {
      const card = now.get(key);
      if (!card || !found.has(key) || card.status.id === column) return;
      if (card.lastChange?.kind !== 'transitioned') return;
      going.set(key, { card, after: shown.slice(0, at).reverse() });
    });
    if (!going.size) return;
    this.leaving.update((leaving) => new Map([...leaving, ...going]));
    // A card a later read moves again takes its whole pause again: this one leaves only the entries it set.
    const timer = setTimeout(() => {
      this.leaveTimers.delete(timer);
      void this.leave([...going.keys()], going);
    }, LEAVE_MS);
    this.leaveTimers.add(timer);
  }

  /** The leaving card an event happened in, by key. */
  private leaverOf(target: EventTarget | null): string | null {
    const key = (target as Element | null)?.closest?.<HTMLElement>('li[data-key]')?.dataset['key'];
    return key && this.leaving().has(key) ? key : null;
  }

  /** The cards `keys` leave the column on screen: they slide out to the right and fade (`--dur-slow`, `--curve-in`), then the others close up (`slide`). Under reduced motion they are simply gone. Focus on one of them goes to the card that takes its place, else the one before it, else the column's heading. */
  private async leave(keys: readonly string[], set?: ReadonlyMap<string, Leaver>): Promise<void> {
    // ponytail: polls every 100 ms while a pointer is pressed, as `unlifted` does for a drag.
    while (this.pressing && !this.gone) await new Promise((resolve) => setTimeout(resolve, 100));
    // With `set` (a pause ending), only the entries it set: one a later read replaced keeps its own pause.
    const going = keys.filter((key) =>
      set ? this.leaving().get(key) === set.get(key) : this.leaving().has(key),
    );
    if (this.gone || !going.length) return;
    const items = going
      .map((key) => this.host.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"]`))
      .filter((item) => item !== null);
    const motion: Animation[] = [];
    if (!reducedMotion()) {
      const timing: KeyframeAnimationOptions = {
        duration: tokenMs('--dur-slow', 280),
        easing:
          getComputedStyle(document.documentElement).getPropertyValue('--curve-in').trim() ||
          'ease-in',
        fill: 'forwards',
      };
      for (const item of items)
        if (typeof item.animate === 'function')
          motion.push(
            item.animate(
              [
                { transform: 'none', opacity: 1 },
                { transform: 'translateX(60%)', opacity: 0 },
              ],
              timing,
            ),
          );
      await Promise.all(motion.map((each) => each.finished.catch(() => undefined)));
      if (this.gone) return;
    }
    const lane = this.chosenCards();
    const held = items.find((item) => item.contains(document.activeElement))?.dataset['key'];
    const focused = held ? lane.findIndex((card) => card.key === held) : -1;
    const next =
      focused < 0
        ? undefined
        : (lane.slice(focused + 1).find((card) => !going.includes(card.key)) ??
          lane
            .slice(0, focused)
            .reverse()
            .find((card) => !going.includes(card.key)));
    const status = this.columns().find((column) => column.status.id === this.chosen())?.status;
    const stood = measure(this.host);
    this.leaving.update((leaving) => new Map([...leaving].filter(([key]) => !going.includes(key))));
    afterNextRender(
      () => {
        // A card a read put back in the column meanwhile stays, seen again.
        for (const each of motion) each.cancel();
        slide(this.host, stood);
      },
      { injector: this.injector },
    );
    if (focused >= 0)
      refocusAfterRender(
        this.injector,
        this.host,
        () => (next ? this.cardLink(next.key) : null) ?? (status ? this.laneHeading(status) : null),
      );
  }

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

  /** The open card's link, its successor in its lane once it has left the board, or that lane's heading: where the modal puts focus back (design, "The modal on the board"); the card is brought into view in the strip as it becomes the open one. */
  private findOrigin(key: string): void {
    if (this.gone || this.peek() !== key) return;
    const link = this.cardLink(key);
    if (link) {
      this.origin.set(link);
      // Once per card it becomes the open one: a card moved by a change in the modal stays where the strip shows it.
      if (this.inView !== key)
        link.closest('li')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      this.inView = key;
      return;
    }
    const at = this.walking()?.at;
    const lane = at ? this.lanesToWalk()[at.lane] : undefined;
    const next = lane && at ? (lane.keys[at.index] ?? lane.keys.at(-1)) : undefined;
    this.origin.set(
      (next ? this.cardLink(next) : null) ?? (lane?.status ? this.laneHeading(lane.status) : null),
    );
  }

  private cardLink(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"] a[data-peek]`);
  }

  /** The modal's box by the rule, for its waiting surface. */
  private modalBoxNow(): ModalBox {
    const sheet = this.host.closest('main')?.getBoundingClientRect() ?? {
      left: 0,
      width: document.documentElement.clientWidth,
    };
    const heads = [...this.host.querySelectorAll(this.laneHeads)].map(
      (each) => each.getBoundingClientRect().bottom,
    );
    return modalBox(sheet, heads.length ? Math.max(...heads) : null, window.innerHeight);
  }

  /** N, "Next for you" (For you design, "The foot line on the work"): the next card with a foot line after the open one or the focused one, in the board's order (lanes, then rank), opened in the modal when it is open, else focused; past the last, the toast with Open to For you, focus kept where it was. The board's J is untouched. */
  protected nextForYou(origin: HTMLElement | null = null): void {
    const project = this.store.project();
    const board = this.board();
    if (!project || !board) return;
    const peek = this.peek();
    const at = origin ?? (document.activeElement as HTMLElement | null);
    const from = peek ?? at?.closest?.<HTMLElement>('li[data-key]')?.dataset['key'] ?? null;
    const order = visualOrder(project, board);
    const next = nextFor(
      order.map((card) => card.key),
      this.store.lines(),
      from,
    );
    if (next === null) {
      this.toasts.show(nothingElse, 'done', ['/for-you']);
      if (origin?.isConnected) origin.focus();
      return;
    }
    // N passes the issue in the frame: it counts as opened even when the frame had not drawn it yet.
    if (peek) this.forYou.seen(peek);
    if (peek) {
      const where = walkFrom(this.lanesToWalk(), next, null);
      if (where) this.walking.set({ key: next, at: where });
      this.seeded.set(next);
      void this.gesture.walk(next);
      return;
    }
    const card = order.find((each) => each.key === next);
    if (card) this.focusCard(next, card.status, 'link', true);
  }

  /** J and K walk the open card's lane, ← → cross the lanes, with focus inside the modal and outside its fields (design, "Walking", call 37); the board's own keys never see these, focus being in the modal. N goes to the next card that needs the person, from the modal or the board. */
  protected previewKeys(event: KeyboardEvent): void {
    const peek = this.peek();
    const target = event.target as Element | null;
    const inModal = !!peek && !!target && inPreviewDialog(target);
    if (
      opensOnKey(
        event,
        this.dialog.openDialogs.length,
        'n',
        inModal ? (target ?? undefined) : undefined,
      )
    ) {
      event.preventDefault();
      this.nextForYou();
      return;
    }
    if (!peek || !target || !inPreviewDialog(target)) return;
    const open = this.dialog.openDialogs.length;
    const across = (key: string) =>
      opensOnKey(event, open, key, target) &&
      !target.closest(
        // Activity's filter (the segmented look), a tab list, the editor's toolbar, a separator and a radio group own their arrows.
        '.wl-segmented, [role="tablist"], [role="toolbar"], [role="separator"], [role="radiogroup"]',
      );
    const step = opensOnKey(event, open, 'j', target)
      ? 'down'
      : opensOnKey(event, open, 'k', target)
        ? 'up'
        : across('arrowright')
          ? 'right'
          : across('arrowleft')
            ? 'left'
            : null;
    if (!step) return;
    event.preventDefault();
    this.walkPreview(peek, step);
  }

  /** The next card of the walk, said at the edges; a walk replaces the address's step (design, "The address"). */
  private walkPreview(from: string, step: 'down' | 'up' | 'right' | 'left'): void {
    const lanes = this.lanesToWalk();
    const last = this.walking();
    const at = walkFrom(lanes, from, last?.key === from ? last.at : null);
    if (!at) return;
    const to = walkTo(lanes, at, step);
    const next = to ? lanes[to.lane]?.keys[to.index] : undefined;
    if (!to || !next) {
      const card = this.stored(from);
      const status = lanes[at.lane]?.status?.name ?? card?.status.name ?? '';
      this.say(
        step === 'down'
          ? $localize`${from}:key: is the last card in ${status}:status:.`
          : step === 'up'
            ? $localize`${from}:key: is the first card in ${status}:status:.`
            : step === 'right'
              ? $localize`No lane further right.`
              : $localize`No lane further left.`,
      );
      return;
    }
    this.walking.set({ key: next, at: to });
    this.seeded.set(next);
    void this.gesture.walk(next);
  }

  /** A change made in the modal, drawn into its card at once (design call 41): a status change moves it behind the veil. */
  protected patchCard(issue: Issue): void {
    this.store.patch(issue);
  }

  /** The modal closed with every write answered: when anything changed, the board is read again. */
  protected async closedPreview(changed: boolean): Promise<void> {
    if (!changed || this.peek()) return;
    const at = this.lastWalk;
    await this.store.reload();
    // A card the read took away (deleted, moved out of the sprint): focus to its successor in its lane, else the lane's heading, never the body.
    refocusAfterRender(this.injector, this.host, () => {
      const now = document.activeElement;
      if (now && now !== document.body && now.isConnected) return now as HTMLElement;
      const lane = at ? this.lanesToWalk()[at.lane] : undefined;
      const next = lane && at ? (lane.keys[at.index] ?? lane.keys.at(-1)) : undefined;
      return (
        (next ? this.cardLink(next) : null) ?? (lane?.status ? this.laneHeading(lane.status) : null)
      );
    });
  }

  protected closePreview(): void {
    // Closed before the modal came: focus goes back to the card, not with the waiting Close to the body.
    if (document.activeElement === this.waitingClose()?.nativeElement) this.origin()?.focus();
    void this.gesture.close();
  }

  /** The window narrowed under 900 px with the modal open: it closes by the close rule. */
  protected previewResized(): void {
    if (this.peek() && narrowWindow()) void this.gesture.close();
  }
}
