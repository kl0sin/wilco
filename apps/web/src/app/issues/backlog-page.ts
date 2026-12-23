import { Dialog } from '@angular/cdk/dialog';
import { Location, NgTemplateOutlet } from '@angular/common';
import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { IssueHints } from '../commands/issue-hints';
import { hintMore } from './custom-value';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  OPEN_SPRINTS_CAP,
  type EpicRef,
  type Issue,
  type IssueListItem,
  type Place,
  type Sprint,
} from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
import { addDays, daysBetween, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { PageHeader, TitleCrumb } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { CommandRegistry, type CommandVerb } from '../commands/command-registry';
import {
  PANE_WIDTH,
  PreviewGesture,
  fitWidth,
  SHEET_FOR_RESERVE,
  narrowWindow,
  storedWidth,
  paneTop,
  walkKey,
} from '../commands/preview-gesture';
import { IssuePreview } from './issue-preview';
import { keepPlace } from './list-spot';
import { rowSeed } from './issue-row';
import {
  NewIssueButton,
  earlyNewIssue,
  newIssueVerb,
  createdSaid,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';
import { BacklogGroup, EPICS_MOTION, NO_EPIC_NAME } from './backlog-group';
import { BacklogList, motionName, type GroupChoice, type Moved } from './backlog-list';
import { readClosed, readView, rememberClosed, rememberView } from './backlog-view';
import {
  PLAN_MESSAGES,
  backSentence,
  dragWords,
  joinSentence,
  moveSentence,
  undoMessage,
  undoMovedAlready,
  undoNotSaved,
  undoWithdrawn,
} from './backlog-messages';
import {
  BacklogStore,
  type BacklogView,
  type PlanOutcome,
  type SprintOutcome,
} from './backlog.store';
import { IssueList } from './issue-list';
import {
  groupOf,
  inBacklog,
  isGroup,
  movable,
  NO_EPIC,
  placeForDrop,
  type GroupId,
  type ListId,
} from './placement';
import { EpicDrag, type EpicPlace } from './epic-drag';
import { PointerDrag, type DragDrop, type DropAt } from './pointer-drag';
import { mayWork } from '../session/project-role';
import { FOOT_LINES } from '../session/for-you.client';
import { nextFor, nextForYouVerb, nothingElse } from '../session/for-you-words';
import { ForYouClient } from '../session/for-you.client';
import { ideasRedirect } from '../session/ideas-places';
import { opensOnKey } from '../commands/page-keys';
import { SessionStore } from '../session/session.store';
import { BacklogFilters } from './backlog-filters';
import { FilterBar, type FilterChange } from './filter-bar';
import {
  filterParams,
  filtersKey,
  folded,
  goneSummary,
  goneValues,
  hasFilters,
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
import { SprintCard } from './sprint-card';
import { openSprintDialog, type SprintAnswer, type SprintDialogMode } from './sprint-dialog';
import { QuietMeter } from './quiet-meter';
import { TypeTiles } from './type-tiles';
import { LiveUpdates } from '../live/live-updates';
import { liveDraw, unlifted } from '../live/flip';

/** Resolves once the finite animations inside `host` and a running view transition have ended. */
async function settled(host: HTMLElement): Promise<void> {
  const running = host
    .getAnimations?.({ subtree: true })
    .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
  await Promise.all([
    ...(running ?? []).map((animation) => animation.finished.catch(() => undefined)),
    document.activeViewTransition?.finished.catch(() => undefined),
  ]);
}

/** Below the split the panes stack and drag is off (plan decision 31). */
const SPLIT = '(width < 900px)';
const CONFLICT = $localize`This sprint changed while you were editing. Your change was not saved.`;
const NOT_RUNNING = $localize`This sprint is no longer running. The sprints were loaded again.`;
const TEN = $localize`Ten sprints are planned. Plan more when one ends.`;
const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;
const UNDO = $localize`Undo`;
/** The address's key for the issue the preview shows (issue preview design, "The address"). */
const PEEK = 'peek';
/** The address's key for the saved view open (views design, "Opening a view"). */
const VIEW = 'view';
/** The leads (epics design): today's in a project with no epic-level type; One list's and the grouped view's where there is one; and the grouped view's when the project has no epic yet. */
const LEAD = $localize`Your order: what is on top is worked on next.`;
const LEAD_ONE = $localize`Your order: the first issue is worked on next; epics set the order of the groups.`;
const LEAD_GROUPED = $localize`By epic, in the epics’ order; inside each, your order. The top is not always what is next.`;
const LEAD_NO_EPICS = $localize`No epics yet. New issue with the type Epic makes one.`;
/** Grouped, with only epic-level types in Type (filters design): said once under the pane's heading. */
const EPICS_HEAD = $localize`Epics head the groups and are never rows of them. One list shows them as rows.`;
const VIEWS: readonly { view: BacklogView; label: string }[] = [
  { view: 'grouped', label: $localize`Grouped by epic` },
  { view: 'one', label: $localize`One list` },
];

/** The Undo of one drag (undo design): the server puts back what the drag wrote, named by the drag's own request (`drag`'s `move`); the rest is for the screen and the sentences. */
interface BacklogUndo {
  key: string;
  /** The list it was in, and where in it: after the row above it, or the top; `below`, the shown row under it (Undo's words under a filter). */
  from: ListId;
  place: Place;
  above: string | null;
  below: string | null;
  /** A filter hid rows when it moved, and the lists' filter answer it was made on (`shownRevision`): another answer takes its Undo back. */
  filtered: boolean;
  revision: number;
  /** The list the drag put it in. */
  to: ListId;
  /** A join that kept its place: the group shows the row only once it is read again, or not yet. */
  keep: boolean;
  drag?: Promise<PlanOutcome>;
  /** The drag was answered: a read that no longer shows the row in `to` takes the offer back. */
  answered?: boolean;
}
const words = (list: string) =>
  list
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);

/** The backlog page (`/projects/:key/backlog`, plan Task 12, backlog-c frames 01 to 10): the container. It loads the project's backlog and open sprints through its own `BacklogStore`, shows them in two panes under the one heading, creates issues with the New issue dialog (a new issue goes to the bottom of the backlog: plan decision 9) and turns the store's outcomes into toasts and announcements (design system 7.2). Who may plan follows the role in the project and an archive, as on the issue pages (`mayWork`). */
/** What the issue preview's pane stands under on the backlog (issue preview design, "On the backlog"): the header, and the Showing line while it is drawn. */
const PANE_UNDER = { header: 'app-page-header', showing: 'app-page-header, app-backlog-filters' };

@Component({
  selector: 'app-backlog-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LinkDirective,
    Icon,
    Page,
    PageHeader,
    TitleCrumb,
    ViewLine,
    ViewCrumb,
    PageState,
    Banner,
    NewIssueButton,
    IssueList,
    BacklogList,
    BacklogGroup,
    SprintCard,
    ButtonDirective,
    TypeTiles,
    QuietMeter,
    FilterBar,
    BacklogFilters,
    IssuePreview,
  ],
  providers: [
    BacklogStore,
    PreviewGesture,
    // The rows' foot lines, read with the lists (For you design, "The foot line on the work").
    { provide: FOOT_LINES, useFactory: () => inject(BacklogStore).lines },
  ],
  host: {
    '(document:keydown)': 'previewKeys($event); earlyKey($event)',
    '(window:resize)': 'resized()',
    '[style.--preview-at.px]': 'paneWidth()',
    '[style.--preview-top.px]': 'paneAt()',
  },
  templateUrl: './backlog-page.html',
  styleUrl: './backlog-page.css',
})
export class BacklogPage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  protected readonly store = inject(BacklogStore);
  private readonly toasts = inject(ToastService);
  private readonly forYou = inject(ForYouClient);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly appRef = inject(ApplicationRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionStore);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  /** The address's filter, without status and sprint, as the board reads it (filters design, "The filters, and their order"); equal filters are one value, so they never read again. */
  protected readonly filters = computed<Filters>(
    () => ({ ...parseFilters(this.params()), status: [], sprint: [] }),
    { equal: (a, b) => filtersKey(a) === filtersKey(b) },
  );
  /** The lists shown are of a filter (the store's `shown`, the last answer's): every word, menu and empty sentence follows it. */
  protected readonly filtered = computed(() => hasFilters(this.store.shown()));
  protected readonly nothing = NOTHING_MATCHES;
  protected readonly epicsHead = EPICS_HEAD;
  /** The Showing line, as the board's: it comes as soon as the address is filtered (the last answer's sentence, "Updating…" once the wait lasts) and goes with the answer of Clear filters, so the panes shift by its one line then and at no other time; and after a change that failed. */
  protected readonly showing = computed(
    () =>
      this.store.state() === 'ready' &&
      (hasFilters(this.filters()) ||
        this.filtered() ||
        this.store.updateFailed() ||
        this.params().get(VIEW) !== null),
  );
  private readonly savedViews = inject(ViewsStore);
  protected readonly viewWords = VIEW_WORDS;
  /** The saved view the address has open (views design, "Opening a view"): undefined while the project's list is on its way, 'removed' when it does not hold the id. */
  protected readonly openView = computed((): OpenView => {
    const id = this.params().get(VIEW);
    if (id === null) return null;
    const list = this.savedViews.views(this.key());
    // A list that could not be read: the page as with no view, never "removed".
    if (list === null) return this.savedViews.failed(this.key()) ? null : undefined;
    return list.find((view) => view.id === id && view.page === 'backlog') ?? 'removed';
  });
  protected readonly viewOpen = computed(() => {
    const view = this.openView();
    return view && view !== 'removed' ? view : null;
  });
  /** The view's name, the heading while it is open; none while the list is on its way, so a pasted view link never shows "Backlog" and then jumps. */
  protected readonly title = computed(() => {
    const view = this.openView();
    return view === undefined ? '' : view && view !== 'removed' ? view.name : $localize`Backlog`;
  });
  /** The filters as a view keeps them, and those values that name something gone. */
  protected readonly viewQuery = computed(() => viewQueryOf(this.filters()));
  protected readonly gone = computed(() => {
    const project = this.store.project();
    if (!project) return [];
    return goneValues(this.filters(), {
      statuses: project.statuses.map((status) => status.name),
      types: project.types.map((type) => type.name),
      labels: this.store.labels(),
      epics: this.store.epicsComplete()
        ? (this.store.epicChoices()?.map((epic) => epic.key) ?? null)
        : null,
      people: this.store.people()?.map((person) => person.id) ?? null,
    });
  });
  protected readonly keptQuery = computed(() =>
    viewQueryOf(withoutGone(this.filters(), this.gone())),
  );
  /** What the lists shown show, never how many (`summary`). With a view open that names something gone, the line says so whole. */
  protected readonly summaryText = computed(() =>
    this.viewOpen() && this.gone().length > 0
      ? goneSummary(this.store.shown(), this.gone())
      : summary(
          this.store.shown(),
          (id) => nameIn(this.store.people(), id),
          (key) => this.epicNamed(key)?.title ?? null,
        ),
  );
  /** One epic alone: the Showing line draws its tag with Show all and Open the epic. */
  protected readonly epicShown = computed(() => {
    const only = oneEpic(this.store.shown());
    return only === null ? null : this.epicNamed(only);
  });
  /** Grouped, with only epic-level types in Type: the groups keep their heads and read no rows (the store's rule), and the pane says why once. */
  protected readonly epicsOnly = computed(() => {
    const types = this.store.shown().type;
    const epicTypes = (this.store.project()?.types ?? [])
      .filter((type) => type.level === 'epic')
      .map((type) => folded(type.name));
    return (
      this.grouped() && types.length > 0 && types.every((type) => epicTypes.includes(folded(type)))
    );
  });
  /** "Open board" on the folded active sprint: the board's keys of the address (filters design). */
  protected readonly boardQuery = computed(() => ({
    ...filterParams(this.filters()),
    status: null,
    sprint: null,
  }));
  /** Below the split (900 px): drag off, Move to is the way. */
  protected readonly narrow = signal(false);
  private readonly lists = viewChildren(BacklogList);
  private readonly cards = viewChildren(SprintCard);
  private readonly groupCards = viewChildren(BacklogGroup);
  /** The view chosen in this browser (the switch's pressed button); what is shown is the store's `view`. */
  protected readonly chosen = signal<BacklogView>(readView());
  /** The closed folds of this project, remembered in this browser. */
  private readonly closed = signal<ReadonlySet<GroupId>>(new Set());
  /** The groups a filter left empty that the person unfolded under it: forgotten when the filters change, and never one of their own folds (polish 2, point 6). */
  private readonly unfolded = linkedSignal<string, ReadonlySet<GroupId>>({
    source: () => filtersKey(this.store.shown()),
    computation: () => new Set(),
  });
  protected readonly views = VIEWS;
  /** Each group as Move to offers it, in the groups' order (epics design). */
  protected readonly groupChoices = computed<readonly GroupChoice[] | null>(() =>
    this.grouped()
      ? this.groups().map(({ id, epic }) => ({
          id,
          name: epic?.title ?? NO_EPIC_NAME,
          epic: epic && { key: epic.key, title: epic.title, color: epic.color },
        }))
      : null,
  );
  /** One list while the epics did not load. */
  protected readonly pressed = computed(() => (this.store.epicsFailed() ? 'one' : this.chosen()));
  /** Grouped by epic shown; before the first load, the view chosen unless the project turned out to have no epic-level type. */
  protected readonly grouped = computed(() =>
    this.store.state() === 'ready'
      ? this.store.view() === 'grouped'
      : this.chosen() === 'grouped' && this.store.epicType() !== false,
  );
  /** No lead until the project's types are known, so none is replaced by another. */
  protected readonly lead = computed(() => {
    const epicType = this.store.epicType();
    if (epicType === null) return undefined;
    if (!epicType) return LEAD;
    if (!this.grouped()) return LEAD_ONE;
    const epics = this.store.epics();
    // "No epics yet" only from an unfiltered epics read: a filtered empty answer says nothing about the project's epics.
    return epics &&
      !epics.items.length &&
      epics.nextCursor === null &&
      !this.store.shown().epic.length
      ? LEAD_NO_EPICS
      : LEAD_GROUPED;
  });
  /** Each epic's group in the epics' order, then "No epic": its rows (null while not here), its fold, whether it failed and has more. Under a filter (polish 2, point 6) a group the filter left empty is drawn folded, its head alone (`left`), unless the person unfolded it; a run of them says "Nothing matches these filters." once, under its last (`runEnds`). */
  protected readonly groups = computed(() => {
    const lists = this.store.lists();
    const cursors = this.store.cursors();
    const failed = this.store.failedGroups();
    const closed = this.closed();
    const unfolded = this.unfolded();
    const folding = this.filtered() && !this.epicsOnly();
    const epics = this.store.epics()?.items ?? [];
    // Under an Epic filter the groups are its epics, and "No epic" only when it asks for none (filters design).
    const asked = this.store.shown().epic;
    const none = !asked.length || asked.includes('none') ? [{ id: NO_EPIC, epic: null }] : [];
    const groups = [...epics.map((epic) => ({ id: groupOf(epic), epic })), ...none].map(
      ({ id, epic }) => {
        const items = lists.get(id) ?? null;
        const hasMore = (cursors.get(id) ?? null) !== null;
        const left =
          folding && !closed.has(id) && items?.length === 0 && !hasMore && !failed.has(id);
        const quiet = left && !unfolded.has(id);
        return {
          id,
          epic,
          items,
          open: !closed.has(id) && !quiet,
          failed: failed.has(id),
          hasMore,
          left,
          quiet,
          runEnds: false,
        };
      },
    );
    groups.forEach((group, at) => (group.runEnds = group.quiet && !groups[at + 1]?.quiet));
    return groups;
  });
  private readonly dialog = inject(Dialog);
  private readonly confirmDialog = inject(ConfirmDialog);
  /** The page left (a dialog may close after it). */
  private left = false;
  /** The drag the toast's Undo puts back: only the last drag's, and only while the toast offers it (every later move takes it back). */
  private undoable: BacklogUndo | null = null;
  /** "Skip to sprints" as this page's own address, so a middle click or Copy link keeps to the backlog (a bare fragment resolves against the base, `/`). */
  protected readonly skipHref = computed(() =>
    this.location.prepareExternalUrl(
      `/projects/${encodeURIComponent(this.key())}/backlog#wl-sprints-pane`,
    ),
  );
  protected readonly retry = new Retry();
  /** The project has sprints off (sprints switch design): no Sprints pane, no sprint words, no sprint verbs; the backlog is every open issue and fills the sheet. Known with the project's first answer, before the lists. */
  protected readonly sprintsOff = computed(() =>
    this.store.state() === 'ready'
      ? this.store.project()?.sprints === false
      : this.store.usesSprints() === false,
  );
  /** Planning needs the right to work in the project, and no archive (M7 decision 17): New issue and, later, the handles, Move to and the sprint actions follow it. */
  protected readonly mayPlan = computed(() => mayWork(this.store.project()));
  /** The project has an epic-level type: the rows name their epics (epics design). */
  protected readonly epics = computed(
    () => this.store.project()?.types.some((type) => type.level === 'epic') ?? false,
  );
  /** The dialog creates through the store: the new row goes to the bottom of the backlog when its last page is loaded (plan decision 9), and only into a list whose filter it matches; one the filter hides is remembered for its toast. */
  protected readonly submit: NewIssueSubmit = async (body) => {
    const result = await this.store.add(body, this.session.person()?.id ?? null);
    if (result.ok) this.hidden = result.hidden ? result.data.key : null;
    return result;
  };
  /** The last issue created that the filter hides. */
  private hidden: string | null = null;
  protected readonly backlog = computed(() => this.store.lists().get('backlog') ?? []);
  /** Each open sprint with the one before it, its rows and whether it has more. */
  protected readonly sprintLists = computed(() => {
    const lists = this.store.lists();
    const cursors = this.store.cursors();
    const sprints = this.store.sprints()?.sprints ?? [];
    return sprints.map((sprint, i) => ({
      sprint,
      previous: sprints[i - 1] ?? null,
      items: lists.get(sprint.number) ?? [],
      hasMore: (cursors.get(sprint.number) ?? null) !== null,
    }));
  });
  /** Ten open sprints: "Plan next sprint" gives way to the sentence that says why (plan decisions 13, 34). */
  protected readonly full = computed(
    () => (this.store.sprints()?.sprints.length ?? 0) >= OPEN_SPRINTS_CAP,
  );
  protected readonly ten = TEN;
  /** "Sprint 14 ended on Thu 26 Nov.", for seven days after it ended (sprint frame 16). */
  protected readonly ended = computed(() => {
    const list = this.store.sprints();
    const last = list?.lastEnded;
    if (!list || !last || addDays(last.endDate, 7) < list.today) return null;
    const day = formatDay(last.endDate);
    return $localize`${last.name}:name: ended on ${day}:day:.`;
  });

  /** The header's New issue, shown while the person may add issues; the command menu opens it. */
  private readonly newIssue = viewChild(NewIssueButton);
  /** C pressed before New issue is drawn, while the project is read (files-d review minor 6). */
  protected readonly earlyKey = earlyNewIssue(
    this.newIssue,
    this.store,
    this.key,
    this.mayPlan,
    this.host,
  );

  private readonly gesture = inject(PreviewGesture);
  /** The issue the preview shows (`?peek`; issue preview design, "On the backlog"). */
  protected readonly peek = computed(() => this.params().get(PEEK));
  /** A pick-up closed the pane (design call 43): its frame leaves at once, before the address follows. */
  private readonly pickedUp = signal(false);
  /** The frame's key: none from a pick-up on. */
  protected readonly paneKey = computed(() => (this.pickedUp() ? null : this.peek()));
  /** The row focus goes back to: the one that opened the preview, or the one a walk moved to. */
  protected readonly origin = signal<HTMLElement | null>(null);
  /** The rows of the list the issue is in, as drawn when it opened: the walk's order (design, "Walking"). */
  private readonly order = signal<readonly string[]>([]);
  /** That list: the backlog (across its epic groups) or a sprint, by its number. */
  private walkList: 'backlog' | number = 'backlog';
  /** J and K walk: the issue shown is one of the walk's rows. */
  protected readonly walkable = computed(() => {
    const peek = this.peek();
    return peek !== null && this.order().includes(peek);
  });
  /** The pane's width, the person's own on this sheet: the waiting pane reads it, the grip moves it. The pane lies over the sprints; the backlog keeps its width. */
  protected readonly paneWidth = signal<number>(PANE_WIDTH.start);
  /** With sprints off the preview docks over the backlog itself: on a sheet wide enough, the list ends where the pane begins (as on the issue list). */
  protected readonly reserve = signal(false);
  /** What the pane stands under: the header with its view switch, New issue and filter line, and the Showing line, so it covers none of their controls and nothing above the rows moves when it opens. */
  protected readonly under = computed(() =>
    this.showing() ? PANE_UNDER.showing : PANE_UNDER.header,
  );
  /** The pane's top, for the waiting pane drawn before the frame's chunk lands. */
  protected readonly paneAt = signal<number | null>(null);
  /** The row a gesture or a walk just opened: only then the preview gets its seed (design call 34). */
  private readonly seeded = signal<string | null>(null);
  protected readonly seed = computed(() => {
    const key = this.paneKey();
    const project = this.store.project();
    const item =
      key !== null && key === this.seeded()
        ? [...this.store.lists().values()].flat().find((each) => each.key === key)
        : null;
    return item && project ? rowSeed(item, project) : null;
  });
  /** A pick-up's close on its way: a drop's toast waits for it, so the close's own navigation never clears it (design call 44). */
  private closing: Promise<void> | null = null;

  constructor() {
    // What these rows say of each issue, for its skeleton (`IssueHints`), and the group heads' epics too: the grouped view opens an epic from its head, which no row says (minors round 5). The answer names no type: the project's first of epic level.
    const hints = inject(IssueHints);
    effect(() => {
      const project = this.store.project();
      hints.note([...this.store.lists().values()].flat(), hintMore(project));
      const type = project?.types.find((each) => each.level === 'epic');
      if (type)
        hints.note(
          (this.store.epics()?.items ?? []).map((epic) => ({
            ...epic,
            type,
            epicColor: epic.color,
            parent: null,
          })),
          hintMore(project),
        );
    });
    viewTitle(() => {
      const view = this.viewOpen();
      return view ? $localize`${view.name}:name: · ${this.key()}:key: backlog – wilco` : null;
    });
    // With a view in the address the page asks for the project's views itself: it does not wait on the sidebar.
    effect(() => {
      const key = this.key();
      const asked = this.params().get(VIEW) !== null;
      untracked(() => (asked ? void this.savedViews.ensure(key) : undefined));
    });
    // The command menu offers what the page shows: New issue and the Plan button exactly while they show, and End the sprint while a sprint runs.
    inject(CommandRegistry).provide(
      computed(() => ({
        verbs: [
          ...(this.mayPlan() ? [newIssueVerb(this.newIssue), ...this.sprintVerbs()] : []),
          nextForYouVerb((from) => void this.nextForYou(from)),
        ],
      })),
      inject(DestroyRef),
    );
    let drag: PointerDrag<IssueListItem, ListId> | null = null;
    let epicDrag: EpicDrag | null = null;
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      drag?.destroy();
      epicDrag?.destroy();
    });
    // After whatever the move itself runs (the drop's settle, a slide, a group easing its height), so two motions never overlap.
    // Other people's changes as they happen (live updates design): a nudge for the project reads every list and the sprints again, quietly, after the moves on their way and never under a lifted row; rows slide to their new places. The stream's `ready` is the return-to-tab read.
    const live = inject(LiveUpdates);
    effect((cleanup) => {
      const key = this.key();
      cleanup(
        live.watch({ project: key }, async () => {
          // A nudge during the page's load is read once it answered.
          await this.store.loaded();
          await unlifted(document);
          if (this.left || this.store.state() !== 'ready') return;
          await this.store.reread(liveDraw(this.host, this.injector));
        }),
      );
    });
    this.store.slide = async (change, lists) => {
      await settled(this.host);
      return withReorderMotion(change, this.appRef, reducedMotion(), this.sliding(...lists));
    };
    afterNextRender(
      () => {
        drag = new PointerDrag(this.host, this.dragHooks());
        epicDrag = new EpicDrag(this.host, {
          enabled: () => this.mayPlan() && !this.narrow() && this.grouped(),
          reduced: reducedMotion,
          says: (place) => this.epicWords(place),
          dropped: (key, place) => void this.moveEpic(key, place),
          lifted: () => this.pickUp(),
        });
      },
      { injector: this.injector },
    );
    if (typeof matchMedia === 'function') {
      const query = matchMedia(SPLIT);
      this.narrow.set(query.matches);
      const follow = (event: MediaQueryListEvent) => this.narrow.set(event.matches);
      query.addEventListener('change', follow);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', follow));
    }
    // A read that no longer shows the row in the list the drag put it in takes the toast's Undo back and says so: the server would refuse it.
    // Lists of another filter's answer take the Undo back without a word (filters design: the row it would paint back may be hidden now); within one answer, a read that no longer shows the row in the list the drag put it in takes it back and says so: the server would refuse it.
    effect(() => {
      const lists = this.store.lists();
      const revision = this.store.shownRevision();
      untracked(() => {
        const back = this.undoable;
        if (!back) return;
        if (back.revision !== revision) return this.withdrawUndo(back);
        if (!back.answered || !this.movedSince(back, lists)) return;
        this.withdrawUndo(back, undoWithdrawn(back.key));
      });
    });
    // A Showing line that comes with a filter's answer is new, and a new line says nothing of its own (its first sentence arrives with it): the answer is said here, once. The page's first answer is not said, as nowhere.
    let said = this.store.shownRevision();
    let lined = false;
    let ready = false;
    effect(() => {
      const revision = this.store.shownRevision();
      const on = this.showing();
      const now = this.store.state() === 'ready';
      untracked(() => {
        if (ready && on && !lined && revision !== said)
          announcePolitely(this.injector, this.summaryText());
        lined = on;
        said = revision;
        ready = now;
      });
    });
    // The preview (issue preview design, "On the backlog"): below 900 px a link leads to the issue's page with the backlog under it; otherwise the pane takes the person's width and focus goes back to the row.
    effect(() => {
      const peek = this.peek();
      const ready = this.store.state() === 'ready';
      untracked(() => {
        if (peek && narrowWindow()) {
          void this.gesture.narrowed(peek);
          return;
        }
        if (!peek) {
          this.order.set([]);
          this.pickedUp.set(false);
          this.reserve.set(false);
          return;
        }
        this.fit();
        if (ready) afterNextRender(() => this.findOrigin(peek), { injector: this.injector });
      });
    });
    // The gesture on every row (the backlog, a group, a sprint), taken in the capture phase on the page's own element.
    const remove = this.gesture.install(
      this.host,
      () => this.paneKey(),
      (link) => {
        this.origin.set(link);
        this.seeded.set(link.dataset['peek'] ?? null);
        this.freeze(link);
      },
    );
    inject(DestroyRef).onDestroy(remove);
    // The backlog's place (minors round 2), as the issue list's: Back to it draws the rows each list drew (Show more, and the next epics for a group past those shown), the scroll and focus on the row that was opened; the folds are this browser's already. A closed fold draws no row.
    keepPlace({
      host: this.host,
      // In the screen's order: One list's backlog, or the epics (the groups their pages bring) and the open groups; then the sprints.
      rows: () => {
        const lists = this.store.lists();
        const keys = (id: ListId) => (lists.get(id) ?? []).map((item) => item.key);
        const backlog: [string, string[]][] = lists.has('backlog')
          ? [['backlog', keys('backlog')]]
          : [
              ['epics', (this.store.epics()?.items ?? []).map(groupOf)],
              ...this.groups()
                .filter((group) => group.open)
                .map(({ id }): [string, string[]] => [id, keys(id)]),
            ];
        const sprints = this.sprintLists().map(({ sprint }): [number, string[]] => [
          sprint.number,
          keys(sprint.number),
        ]);
        return new Map<string | number, string[]>([...backlog, ...sprints]);
      },
      pages: (list) => this.store.shownPages(list as ListId | 'epics'),
      peek: () => this.paneKey(),
      state: () => this.store.state(),
      more: (list) => (list === 'epics' ? this.store.moreEpics() : this.store.more(list as ListId)),
    });
    let loaded: string | null = null;
    effect(() => {
      const key = this.key();
      const filters = this.filters();
      untracked(() => {
        // An Ideas has no backlog: its list is /ideas, or its project's Ideas (ideas design, "Where Ideas sits"; Ideas per project design).
        const elsewhere = ideasRedirect(this.session, key, 'backlog');
        if (elsewhere) {
          void this.router.navigateByUrl(elsewhere, { replaceUrl: true });
          return;
        }
        // The same page with another filter: every list read again after the moves on their way, the lists kept until the answer.
        if (key === loaded && this.store.state() === 'ready') {
          // A row that had focus may be hidden now (Back, Forward): focus goes to the heading, never the body, as on the board.
          void this.store.filter(filters).then(() => {
            if (!this.left) refocusAfterRender(this.injector, this.host);
          });
          return;
        }
        loaded = key;
        // Another project: a Try again still on its way for the last one no longer holds this one.
        this.retry.forget();
        const closed = readClosed(key);
        this.closed.set(new Set(closed));
        void this.store.load(key, { view: this.chosen(), closed, filters });
      });
    });
  }

  /** Moves issues and says what went wrong (plan decision 27): a refused move puts the lists back as the server has them, and its sentence is a toast; a move given up says nothing. The rows' drag, Alt+Arrow and Move to call it (plan Task 13). */
  async move(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome> {
    const outcome = await this.store.place(keys, to, place);
    if (!outcome.ok && outcome.reason !== 'dropped')
      this.toasts.show(outcome.said ?? PLAN_MESSAGES[outcome.reason]);
    return outcome;
  }

  /** A move asked for on a list (plan decisions 29, 30): a drag says where the row went in a toast with Undo (undo design, the board's pattern), Alt+Arrow and Move to by the announcer, and take back the Undo of the drag before. Alt+Arrow and Move to slide the rows of the lists it touches and keep focus on the moved row (its link after Alt+Arrow, its handle in its new list after Move to, or that list's heading when the row landed past its loaded rows); a drop does neither (the drag flies the row into its slot and focuses it there), except onto the folded active sprint, which shows no row: focus goes to its heading. A refused move is put back and the lists are read again: focus goes to the moved row if a list still shows it, else to the heading of the list it was in (after a drop, only when focus went with the row). Nothing is focused once the page has gone. */
  protected async moved({ keys, from, to, place, how }: Moved): Promise<void> {
    // Alt+Arrow and Move to pick the row up too: the pane closes first (design call 43); a drag closed it at its lift.
    if (how !== 'drag') {
      this.pickUp();
      if (this.closing) await this.closing;
    }
    const key = keys[0] ?? '';
    const sprint = this.store.sprints()?.sprints.find((each) => each.number === to);
    // A move that changes the row's epic says which, and offers Undo however it was made (epics design, "Moves, one rule").
    const join = keys.length === 1 ? this.joinOf(key, to) : null;
    // A drag under a filter names its anchor (the gesture table); Alt+Arrow and Move to say what they say today, and so does a drop on the folded active sprint, which shows no row to anchor to.
    const named = how === 'drag' && this.filtered() && !this.folded(to);
    const sentence = join
      ? joinSentence(key, join.epic, place, named)
      : moveSentence(key, from === to, place, sprint?.name ?? null, named);
    const on = how === 'step' ? 'link' : 'handle';
    const keeps =
      isGroup(to) && place.before === undefined && place.after === undefined && !place.at;
    let outcome: Promise<PlanOutcome>;
    if (join && how !== 'drag') {
      // Move to into another epic: the rows slide, focus stays on the row (or its group's fold while the row is not shown), then the toast with Undo.
      const back = this.undoOf(key, from, to, keeps);
      this.undoable = null;
      outcome = Promise.resolve({ ok: true });
      await withReorderMotion(
        () => {
          outcome = this.move(keys, to, place);
          afterNextRender(
            () => {
              if (!this.focusRow(key, on)) this.focusListHeading(to);
            },
            { injector: this.injector },
          );
        },
        this.appRef,
        reducedMotion(),
        this.sliding(from, to),
      );
      this.offerUndo(back, sentence, outcome);
    } else if (how === 'drag') {
      const back = keys.length === 1 ? this.undoOf(key, from, to, keeps) : null;
      this.undoable = back;
      const offer = (undo = true) =>
        this.toasts.show(
          sentence,
          'done',
          undefined,
          back && undo ? { label: UNDO, run: () => void this.undo(back) } : undefined,
        );
      // A drop within the pick-up's close (a fast one): its toast waits for the close's navigation, which would clear it (design call 44); its Undo only while it still stands.
      const closing = this.closing;
      if (closing) void closing.then(() => !this.left && offer(this.undoable === back));
      else offer();
      outcome = this.move(keys, to, place);
      if (back) back.drag = outcome;
      void outcome.then((done) => {
        if (this.undoable !== back || !back || !done.ok) return;
        // A drag that wrote nothing has nothing to put back.
        if (done.move === undefined) this.withdrawUndo(back);
        else back.answered = true;
      });
      // The folded sprint shows no row to go with: focus goes to its heading, as after Move to, unless the pointer put it somewhere.
      if (sprint?.state === 'active')
        afterNextRender(
          () => {
            const focused = document.activeElement;
            if (!this.left && (!focused || focused === document.body)) this.focusListHeading(to);
          },
          { injector: this.injector },
        );
    } else {
      this.undoable = null;
      this.toasts.withdraw();
      announcePolitely(this.injector, sentence);
      outcome = Promise.resolve({ ok: true });
      await withReorderMotion(
        () => {
          outcome = this.move(keys, to, place);
          afterNextRender(
            () => {
              if (!this.focusRow(key, on)) this.focusListHeading(to);
            },
            { injector: this.injector },
          );
        },
        this.appRef,
        reducedMotion(),
        this.sliding(from, to),
      );
    }
    // A row that kept its place shows once its group is read again: focus goes to it then, if it waited on the group's fold.
    if (keeps) void outcome.then((done) => done.ok && this.focusJoined(key, to));
    if ((await outcome).ok || this.left) return;
    afterNextRender(
      () => {
        // A drop leaves focus where the pointer put it, unless it went with the row (on the row, which the rollback moves, or dropped to the page).
        const active = document.activeElement;
        if (
          how === 'drag' &&
          active &&
          active !== document.body &&
          !active.closest(`li[data-key="${key}"]`)
        )
          return;
        if (!this.focusRow(key, on)) this.focusListHeading(from);
      },
      { injector: this.injector },
    );
  }

  /** The lists a move slides: their rows, and in the grouped view every group too, so the groups under a group that grew or shrank slide with it instead of jumping. */
  private sliding(...lists: ListId[]): string[] {
    const names = [...new Set(lists.map(motionName))];
    return lists.some(isGroup) ? [...names, EPICS_MOTION] : names;
  }

  /** Where the row `key` is before it moves from `from` to `to`: the open row above it in its list, or the top. */
  private undoOf(key: string, from: ListId, to: ListId, keep = false): BacklogUndo {
    const open = movable(this.store.lists().get(from) ?? []);
    const at = open.findIndex((item) => item.key === key);
    const above = open[at - 1]?.key ?? null;
    const below = open[at + 1]?.key ?? null;
    return {
      key,
      from,
      to,
      keep,
      above,
      below,
      filtered: this.filtered(),
      revision: this.store.shownRevision(),
      place: above === null ? { at: 'top' } : { after: above },
    };
  }

  /** The toast of a move with Undo, once its rows are on screen; the Undo is taken back when its answer wrote nothing. */
  private offerUndo(back: BacklogUndo, sentence: string, outcome: Promise<PlanOutcome>): void {
    if (this.left) return;
    back.drag = outcome;
    this.undoable = back;
    this.toasts.show(sentence, 'done', undefined, { label: UNDO, run: () => void this.undo(back) });
    void outcome.then((done) => {
      if (this.undoable !== back || !done.ok) return;
      if (done.move === undefined) this.withdrawUndo(back);
      else back.answered = true;
    });
  }

  /** Whether the lists show the row moved since the move put it in `to`: shown in another list; or not shown in `to` where `to` would show it (not the folded sprint, a group the page does not hold, or a join that keeps its place and shows once its group is read). */
  private movedSince(back: BacklogUndo, lists = this.store.lists()): boolean {
    const shows = (items: readonly IssueListItem[] | undefined) =>
      (items ?? []).some((item) => item.key === back.key);
    if (shows(lists.get(back.to))) return false;
    if (!this.folded(back.to) && !back.keep && lists.has(back.to)) return true;
    return [...lists].some(([id, items]) => id !== back.to && shows(items));
  }

  /** The epic a move into `to` gives the row `key` when it is not the one it has: `{ epic: name }`, or `{ epic: null }` into "No epic"; null when its epic stays (another list, its own group). */
  private joinOf(key: string, to: ListId): { epic: string | null } | null {
    if (!isGroup(to)) return null;
    const row = [...this.store.lists().values()].flat().find((item) => item.key === key);
    // An epic heads its own group and joins none.
    if (!row || row.type.level === 'epic' || groupOf(row.parent) === to) return null;
    return { epic: to === NO_EPIC ? null : this.groupName(to) };
  }

  /** A group's words: its epic's name; null for "No epic" (the sentences say "the backlog" there). */
  private groupName(id: ListId): string | null {
    return this.store.epics()?.items.find((epic) => groupOf(epic) === id)?.title ?? null;
  }

  /** After a join that kept its place: the row on the group's fold (focus waited there) goes onto the row once the group shows it. */
  private focusJoined(key: string, to: ListId): void {
    afterNextRender(
      () => {
        if (this.left) return;
        const active = document.activeElement;
        const waiting =
          !active ||
          active === document.body ||
          (active.closest('app-backlog-group')?.getAttribute('data-group') === to &&
            !active.closest('li[data-key]'));
        if (waiting) this.focusRow(key, 'handle');
      },
      { injector: this.injector },
    );
  }

  /** What the lifted row says under it (epics design, the gesture table), in both views: "Before DSP-233", "Joins …", "Leaves its epic", "Into this sprint". Under a filter (filters design, the gesture table) it names its anchor: within a planned sprint, into one by its name, and back to the backlog from a sprint. */
  private dragSays(card: IssueListItem, to: ListId, at: DropAt): string | null {
    const from = this.listOf(card.key);
    const filtered = this.filtered();
    if (!inBacklog(to)) {
      if (from === to) return filtered && !at.whole ? dragWords(null, at, false) : null;
      const sprint = this.store.sprints()?.sprints.find((each) => each.number === to);
      const into = sprint?.state === 'planned' ? sprint.name : undefined;
      return dragWords(null, at, true, filtered ? { ...(into ? { into } : {}) } : false);
    }
    const join = this.joinOf(card.key, to);
    if (!join && from !== undefined && !inBacklog(from) && filtered)
      return dragWords(null, at, false, { back: to === 'backlog' ? 'one' : 'group' });
    if (!join && (at.whole || from !== to)) return null;
    return dragWords(join, at, false, filtered ? {} : false);
  }

  /** The list that shows the row `key` now. */
  private listOf(key: string): ListId | undefined {
    return [...this.store.lists()].find(([, items]) => items.some((item) => item.key === key))?.[0];
  }

  /** An epic's head dragged between heads, or moved with Alt+Arrow on its fold (epics design): said politely, the groups slide, focus stays on its fold; a refusal is a toast and the page read again. Never an Undo (the gesture table: announced). */
  async moveEpic(key: string, place: EpicPlace): Promise<void> {
    this.undoable = null;
    // Said, not toasted: a toast still showing is about an earlier move.
    this.toasts.dismiss();
    announcePolitely(this.injector, moveSentence(key, true, place, null));
    let outcome: Promise<PlanOutcome> = Promise.resolve({ ok: true });
    // The group that moves slides over the others (motion.css).
    const group = this.host.querySelector(`app-backlog-group[data-group="${groupOf({ key })}"]`);
    group?.setAttribute('data-moving', '');
    await withReorderMotion(
      () => {
        outcome = this.store.moveEpic(key, place);
        afterNextRender(() => this.focusFold(key), { injector: this.injector });
      },
      this.appRef,
      reducedMotion(),
      [EPICS_MOTION],
    );
    group?.removeAttribute('data-moving');
    const done = await outcome;
    if (!done.ok && done.reason !== 'dropped' && !this.left) {
      this.toasts.show(PLAN_MESSAGES[done.reason]);
      // The page was read again: focus on the epic's fold where it now is, as after a move.
      afterNextRender(() => this.focusFold(key), { injector: this.injector });
    }
  }

  /** Alt+ArrowUp or Alt+ArrowDown on an epic's fold: before the epic above it or after the one below; at an end nothing is sent and that is said. */
  protected async stepEpic(id: GroupId, step: -1 | 1): Promise<void> {
    const items = this.store.epics()?.items ?? [];
    const at = items.findIndex((epic) => groupOf(epic) === id);
    const epic = items[at];
    const other = items[at + step];
    if (!epic) return;
    const key = epic.key;
    if (!other) {
      announcePolitely(
        this.injector,
        step < 0
          ? $localize`${key}:key: is already at the top.`
          : this.store.epics()?.nextCursor
            ? $localize`${key}:key: is the last epic shown. Show more epics shows the ones after it.`
            : $localize`${key}:key: is already at the bottom.`,
      );
      return;
    }
    // A group moved by hand closes the pane first, as a row's move does (design call 43).
    this.pickUp();
    if (this.closing) await this.closing;
    void this.moveEpic(key, step < 0 ? { before: other.key } : { after: other.key });
  }

  /** The words under an epic's lifted head: "Before" or "After" the epic it would land by. */
  private epicWords(place: EpicPlace): string {
    const other = 'before' in place ? place.before : place.after;
    const name = this.store.epics()?.items.find((epic) => epic.key === other)?.title ?? other;
    return 'before' in place ? $localize`Before ${name}:name:` : $localize`After ${name}:name:`;
  }

  private focusFold(key: string): void {
    if (this.left) return;
    this.groupCards()
      .find((group) => group.id() === groupOf({ key }))
      ?.focusHeading();
  }

  /** The active sprint's list, which the backlog folds: it shows no row. */
  private folded(id: ListId): boolean {
    return this.store.sprints()?.sprints.find((each) => each.number === id)?.state === 'active';
  }

  /** Takes a standing Undo back: the toast keeps its sentence (or says `why`), and focus on its button goes to the row. */
  private withdrawUndo(back: BacklogUndo, why?: string): void {
    this.undoable = null;
    if (this.toasts.current()?.action?.label !== UNDO) return;
    const held = !!document.activeElement?.closest('app-toasts');
    if (why) this.toasts.show(why, 'done');
    else this.toasts.withdraw();
    if (held) this.focusAfter(back.key, back.to);
  }

  /** Undo in a drag's toast (undo design): the row shows back where it was at once, and the store sends the drag's own move after it, so the server puts back exactly what the drag wrote, or refuses when anything changed since. A row a list already shows elsewhere sends nothing. Said in a toast either way, with focus on the row's handle in its old place (the button it had is gone), or its list's heading. */
  private async undo(back: BacklogUndo): Promise<void> {
    if (this.undoable !== back || !back.drag) return;
    this.undoable = null;
    const { key, from, to } = back;
    if (this.movedSince(back)) {
      this.toasts.show(undoMovedAlready(key));
      this.focusAfter(key, to);
      return;
    }
    const name = isGroup(from)
      ? this.groupName(from)
      : inBacklog(from)
        ? null
        : (this.store.sprints()?.sprints.find((each) => each.number === from)?.name ?? null);
    this.toasts.show(
      backSentence(key, from === to, back.above, name, back.filtered, back.below),
      'done',
    );
    const drag = back.drag;
    let outcome: Promise<Awaited<ReturnType<BacklogStore['undo']>>> = Promise.resolve({ ok: true });
    await withReorderMotion(
      () => {
        outcome = this.store.undo(key, from, back.place, drag);
        this.focusAfter(key, from);
      },
      this.appRef,
      reducedMotion(),
      this.sliding(from, to),
    );
    const done = await outcome;
    if (this.left) return;
    if (done.ok) {
      // Out of the folded sprint, which shows no row: the lists are read so it shows where it went back.
      if (![...this.store.lists().values()].flat().some((item) => item.key === key)) {
        await this.store.refresh();
        if (!this.left) this.focusAfter(key, from);
      }
      return;
    }
    if (done.reason === 'dropped') return;
    if (done.reason === 'not_saved') {
      // Nothing changed: the same Undo is offered again with "Try again".
      this.undoable = back;
      this.toasts.show(undoNotSaved(key), 'failure', undefined, {
        label: UNDO,
        run: () => void this.undo(back),
      });
    } else
      this.toasts.show(
        undoMessage(done.reason, 'backlog', key, {
          ...(done.sprint ? { sprint: done.sprint } : {}),
          ...(done.epic ? { epic: done.epic } : {}),
        }),
      );
    this.focusAfter(key, from);
  }

  /** After the next render, focus on the row `key`'s handle wherever a list shows it, else on the heading of `fallback`. */
  private focusAfter(key: string, fallback: ListId): void {
    afterNextRender(
      () => {
        if (!this.left && !this.focusRow(key, 'handle')) this.focusListHeading(fallback);
      },
      { injector: this.injector },
    );
  }

  /** What the page's drag asks (`PointerDrag`, the board's language): the rows the lists show, the lists their zones stand for, whether a pick-up may start (a person who may plan, from 900 px), how far the lifted row leans, and where a drop goes. */
  private dragHooks() {
    return {
      card: (key: string) =>
        [...this.store.lists().values()].flat().find((item) => item.key === key),
      status: (id: string): ListId | undefined =>
        id === 'backlog'
          ? 'backlog'
          : id.startsWith('epic:')
            ? this.groups().find((group) => group.id === id)?.id
            : this.store.sprints()?.sprints.find((sprint) => String(sprint.number) === id)?.number,
      accepts: () => true,
      enabled: () => this.mayPlan() && !this.narrow(),
      reduced: reducedMotion,
      // Its place shows the row dimmed and says nothing: how to put it back is said here.
      lifted: (card: IssueListItem) => {
        this.pickUp();
        announcePolitely(
          this.injector,
          $localize`${card.key}:key: picked up. Escape puts it back.`,
        );
      },
      dropped: (drop: DragDrop<IssueListItem, ListId>) => this.dropped(drop),
      landed: () => undefined,
      render: () => this.appRef.tick(),
      // The prototype's lifted row (epics design): a slight lean, the line between rows, narrow over the sprints, scrolling at once at an edge; in both views alike.
      tilt: 0.6,
      handle: 'app-backlog-handle',
      says: (card: IssueListItem, to: ListId, at: DropAt) => this.dragSays(card, to, at),
      line: true,
      kept: true,
      carrier: 'app-backlog-group',
      narrow: 'section[aria-labelledby="wl-sprints-pane"]',
      rest: 0,
    };
  }

  /** A drop: after the open row above its preview at release, else before the one below it, else at `index` of the target's open rows (done rows are no slot), so lists read again during the flight do not shift it; at the bottom of the folded active sprint, which shows none; nothing for a release outside every list, a return, or a drop where the row was. */
  protected dropped({
    card,
    to,
    index,
    within,
    previousIndex,
    outside,
    above,
    below,
    whole,
  }: DragDrop<IssueListItem, ListId>): void {
    if (outside || (within && index === previousIndex && !whole)) return;
    const lists = this.store.lists();
    const from = [...lists].find(([, items]) => items.some((item) => item.key === card.key))?.[0];
    if (from === undefined) return;
    // On a group's head, or a group with no row to drop between: it joins keeping its place (epics design); on its own group's, nothing.
    if (
      whole ||
      (isGroup(to) && !movable(lists.get(to) ?? []).some((item) => item.key !== card.key))
    ) {
      if (from !== to) void this.moved({ keys: [card.key], from, to, place: {}, how: 'drag' });
      return;
    }
    // Into another epic between two rows: above the row below the line, as the words under the row said.
    const joins = this.joinOf(card.key, to) !== null;
    const folded =
      this.store.sprints()?.sprints.find((each) => each.number === to)?.state === 'active';
    const open = movable(lists.get(to) ?? []).filter((item) => item.key !== card.key);
    const shows = (key?: string): key is string => open.some((item) => item.key === key);
    const place: Place = folded
      ? { at: 'bottom' }
      : joins && shows(below)
        ? { before: below }
        : shows(above)
          ? { after: above }
          : shows(below)
            ? { before: below }
            : placeForDrop(open, Math.min(index, open.length), this.filtered(), to);
    void this.moved({ keys: [card.key], from, to, place, how: 'drag' });
  }

  /** Focus on the row `key` wherever a list shows it. */
  private focusRow(key: string, on: 'link' | 'handle'): boolean {
    return (
      this.lists().some((list) => list.focusRow(key, on)) ||
      this.groupCards().some((group) => group.focusRow(key, on)) ||
      this.cards().some((card) => card.focusRow(key, on))
    );
  }

  /** Focus on the heading of the list `id`; on the sprints' heading when that sprint's card is gone (it ended meanwhile). */
  private focusListHeading(id: ListId): void {
    const holder =
      id === 'backlog'
        ? this.lists().find((list) => list.id() === id)
        : isGroup(id)
          ? this.groupCards().find((group) => group.id() === id)
          : this.cards().find((card) => card.sprint().number === id);
    if (holder) holder.focusHeading();
    else this.host.querySelector<HTMLElement>('#wl-sprints-pane')?.focus();
  }

  /** The command menu's sprint verbs, for a person who may plan (design 2026-11-24, the actions table): Plan a sprint or Plan next sprint with the words of the button the sprint pane shows, exactly while it shows one, opening the page's dialog; End the sprint, found only by its phrases, as a confirm whose way back, Keep it running, comes first and is selected, and whose end waits for the page's `endNow`. */
  private sprintVerbs(): CommandVerb[] {
    const list = !this.retry.busy() && this.store.state() === 'ready' ? this.store.sprints() : null;
    if (!list || this.sprintsOff()) return [];
    const verbs: CommandVerb[] = [];
    if (!this.full())
      verbs.push({
        id: 'plan-sprint',
        label: list.sprints.length ? $localize`Plan next sprint` : $localize`Plan a sprint`,
        synonyms: words($localize`plan a sprint, plan next sprint, new sprint, sprint`),
        icon: 'sprint',
        open: () => void this.planSprint({ fromMenu: true }),
      });
    const sprint = list.sprints.find((each) => each.state === 'active');
    if (sprint) {
      const name = sprint.name;
      const label = $localize`End ${name}:name: now`;
      verbs.push({
        id: 'end-sprint',
        label: $localize`End ${name}:name: now…`,
        synonyms: [],
        icon: 'sprint',
        // The sprint card's words: "Last day" on its last day, else its working days left.
        ...(list.today === sprint.endDate
          ? { meta: $localize`Last day` }
          : { daysLeft: daysLeft(list.today, sprint.endDate) }),
        typedOnly: {
          phrases: [
            label,
            ...words(
              $localize`end the sprint, end sprint, finish sprint, complete sprint, close sprint`,
            ),
          ],
        },
        step: () => ({
          crumb: $localize`End ${name}:name: now?`,
          placeholder: $localize`Confirm`,
          scope: $localize`${name}:name: ends on ${formatDay(sprint.endDate)}:day:`,
          note: this.endBody(sprint),
          groups: [
            {
              label: '',
              options: [
                {
                  id: 'keep',
                  label: $localize`Keep it running`,
                  glyph: { kind: 'icon', name: 'chevron-left' },
                  back: true,
                },
                {
                  id: 'end',
                  label,
                  glyph: { kind: 'icon', name: 'sprint' },
                  waits: true,
                  busy: $localize`Ending the sprint…`,
                  commit: () => this.endNow(sprint),
                },
              ],
            },
          ],
          preselect: 'keep',
          nothingSelected: $localize`Choose Keep it running or End ${name}:name: now.`,
        }),
      });
    }
    return verbs;
  }

  /** "Plan a sprint" or "Plan next sprint" (plan decision 13): the first names its first day (the next Monday proposed), a later one begins the day after the last open sprint ends and keeps its length when that is whole weeks. From the command menu the dialog ignores the menu's Enter (`fromMenu`). */
  protected async planSprint(how: { fromMenu?: true } = {}): Promise<void> {
    const list = this.store.sprints();
    if (!list) return;
    const last = list.sprints.at(-1) ?? null;
    const days = last ? daysBetween(last.startDate, last.endDate) + 1 : 14;
    const weeks = days % 7 === 0 && days / 7 >= 1 && days / 7 <= 4 ? days / 7 : 2;
    const highest = Math.max(
      0,
      ...list.sprints.map((sprint) => sprint.number),
      list.lastEnded?.number ?? 0,
    );
    let planned = false;
    await this.openDialog(
      { mode: 'plan', chainedAfter: last, weeks, nextNumber: highest + 1, today: list.today },
      async (body) => {
        const outcome = await this.store.planSprint(body);
        planned = outcome.ok;
        return outcome;
      },
      how,
    );
    // The new card is what a sighted person sees: a screen reader hears it.
    const name = this.store.sprints()?.sprints.at(-1)?.name;
    if (planned && name && !this.left)
      announcePolitely(this.injector, $localize`${name}:name: is planned.`);
  }

  /** "Edit sprint" or Edit (plan decision 14): name, goal and the last day of any open sprint; the first day only of the first sprint when it has not begun. */
  protected async editSprint(sprint: Sprint): Promise<void> {
    const list = this.store.sprints();
    if (!list) return;
    const index = list.sprints.findIndex((each) => each.number === sprint.number);
    await this.openDialog(
      {
        mode: 'edit',
        sprint,
        first: index === 0 && sprint.state === 'planned',
        later: index < list.sprints.length - 1,
        today: list.today,
      },
      (body) =>
        this.store.changeSprint(sprint.number, body as Parameters<BacklogStore['changeSprint']>[1]),
    );
  }

  private async openDialog(
    mode: SprintDialogMode,
    send: (body: Parameters<BacklogStore['planSprint']>[0]) => Promise<SprintOutcome>,
    how: { fromMenu?: true } = {},
  ): Promise<void> {
    await openSprintDialog(this.dialog, {
      ...mode,
      ...(how.fromMenu ? { fromMenu: how.fromMenu } : {}),
      submit: async (body) => this.answer(await send(body)),
    });
    // The button that opened it may be gone (ten sprints now, or the sprint ended): focus goes to the sprints' heading.
    if (this.left) return;
    refocusAfterRender(this.injector, this.host, () => this.host.querySelector('#wl-sprints-pane'));
  }

  /** What the dialog does with an outcome: closes on success; keeps what was typed and says each refused field or the conflict; closes and says the rest as a toast (the page was read again). */
  private answer(outcome: SprintOutcome): SprintAnswer {
    if (outcome.ok) return null;
    switch (outcome.reason) {
      case 'invalid':
        return { fields: outcome.fields };
      case 'not_saved':
        return { message: PLAN_MESSAGES.not_saved };
      case 'dropped':
        return null;
      case 'conflict':
        if (outcome.code === 'version_conflict') return { message: CONFLICT };
        this.toasts.show(
          outcome.said ?? (outcome.code === 'too_many_sprints' ? TEN : PLAN_MESSAGES.gone),
        );
        return null;
      default:
        this.toasts.show(PLAN_MESSAGES[outcome.reason]);
        return null;
    }
  }

  /** "End sprint now" (plan decision 15), after the confirm (focus starts on Cancel): the running sprint ends today, its unfinished issues move to the next sprint, which begins today, or back to the backlog. The confirm stays open with "End sprint" busy until the answer (sprint frame 15), and while it is open a second end asks nothing (`ConfirmDialog` asks one question at a time). */
  protected async endSprint(sprint: Sprint): Promise<void> {
    const name = sprint.name;
    let outcome: SprintOutcome | null = null;
    const yes = await this.confirmDialog.confirm({
      heading: $localize`End ${name}:name: now?`,
      body: this.endBody(sprint),
      action: $localize`End sprint`,
      tone: 'default',
      busyLabel: $localize`Ending the sprint…`,
      run: async () => (outcome = await this.sendEnd(sprint)),
    });
    const done = outcome as SprintOutcome | null;
    if (!yes || !done) return;
    this.afterEnd(done);
  }

  /** Ends the sprint now, from the command menu's confirm (plan decision 1): the store call, then what the page's own confirm does after it; answers whether it ended. */
  protected async endNow(sprint: Sprint): Promise<boolean> {
    return this.afterEnd(await this.sendEnd(sprint));
  }

  /** Where the end sends the unfinished issues: the confirm's body, and the menu's note. */
  private endBody(sprint: Sprint): string {
    const next = this.store.sprints()?.sprints.find((each) => each.startDate > sprint.startDate);
    return next
      ? $localize`Unfinished issues move to ${next.name}:next:, and ${next.name}:next: begins today.`
      : $localize`Unfinished issues go back to the backlog.`;
  }

  private sendEnd(sprint: Sprint): Promise<SprintOutcome> {
    return this.store.endSprint(sprint.number);
  }

  /** After an end, ended or refused: a refusal's toast; then, its card gone with it, focus on the sprints' heading and what happened said. */
  private afterEnd(done: SprintOutcome): boolean {
    if (!done.ok && done.reason !== 'dropped' && done.reason !== 'invalid') {
      this.toasts.show(
        done.reason === 'conflict'
          ? (done.said ?? (done.code === 'sprint_not_active' ? NOT_RUNNING : PLAN_MESSAGES.gone))
          : PLAN_MESSAGES[done.reason],
      );
    }
    if (this.left) return done.ok;
    refocusAfterRender(this.injector, this.host, () => this.host.querySelector('#wl-sprints-pane'));
    const said = this.ended();
    if (done.ok && said) announcePolitely(this.injector, said);
    return done.ok;
  }

  /** A created issue is named in a toast with its link (it may sit on a page of the backlog not loaded: plan decision 34); one the filter hides says so, in the issue list's words (filters design). Placed in a sprint, the lists are read again quietly so it shows there, and whether the filter hides it is known from that answer; the folded active sprint is never read, so there it is the create's own answer. */
  protected async created({ key, sprint, sprintFailed, notAdded }: NewIssueCreated): Promise<void> {
    let hidden = this.hidden === key;
    this.hidden = null;
    if (sprint !== null) {
      await this.store.refresh();
      // Left during the read, the toast is still said, without the filters' word (files-d review minor 11).
      if (!this.left && !this.folded(sprint))
        hidden =
          this.filtered() &&
          ![...this.store.lists().values()].some((items) => items.some((item) => item.key === key));
    }
    this.toasts.show(
      createdSaid(
        sprintFailed ??
          (hidden
            ? $localize`Created ${key}:key:. It is hidden by your filters.`
            : $localize`Created ${key}:key:.`),
        notAdded,
      ),
      sprintFailed ? 'failure' : 'done',
      ['/issues', key],
    );
  }

  /** A lost right or an archive closed the dialog: the store read the project again, so the button is gone; focus goes to the heading. */
  protected readonly refused = (message: string): void => {
    refocusAfterRender(this.injector, this.host);
    this.toasts.show(message);
  };

  /** "Show more" of a list or a group. When it brought the last page its button is gone and focus with it: focus goes to the first row it brought. */
  protected async more(list: ListId): Promise<void> {
    const shown = this.store.lists().get(list)?.length ?? 0;
    const loaded = await this.store.more(list);
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
    const first = loaded ? this.store.lists().get(list)?.[shown] : undefined;
    if (first)
      afterNextRender(
        () => {
          const lost = document.activeElement;
          if (!lost || lost === document.body || !lost.isConnected)
            this.focusRow(first.key, 'link');
        },
        { injector: this.injector },
      );
  }

  /** The filter bar's change: the address's query, written as the board writes it (no status, no sprint); the bar says whether it starts a history entry. */
  protected change({ filters, push }: FilterChange): void {
    if (filtersKey(filters) === filtersKey(this.filters())) return;
    void this.navigate(filters, push);
  }

  /** Clear filters, and Show all with one epic: one history entry, the lists read without the filter, focus in the filter field, which outlives the change (the board's `clear`). */
  protected async clear(): Promise<void> {
    await this.navigate(NO_FILTERS, true, null);
    afterNextRender(
      () => {
        if (this.left) return;
        const field = this.host.querySelector<HTMLInputElement>('app-filter-bar input');
        if (field) field.focus();
        else this.host.querySelector<HTMLElement>('h1')?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The Showing line's Try again: the address's filter read again; nothing while a read is on its way. When it answers its button is gone: focus goes to the page's heading. */
  protected async againUpdate(): Promise<void> {
    if (this.store.refreshing()) return;
    await this.store.again();
    if (!this.left) refocusAfterRender(this.injector, this.host);
  }

  /** "Show One list" under the grouped pane's sentence: presses the switch, and focus goes to its One list, as the button goes with the sentence. */
  protected showOne(): void {
    this.choose('one');
    afterNextRender(
      () => {
        const pressed = this.host.querySelector<HTMLElement>(
          '[aria-label="Backlog view"] button[aria-pressed="true"]',
        );
        if (!this.left) pressed?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The menus' choices, read once when first asked for. */
  protected want(what: 'people' | 'labels' | 'sprints' | 'epics'): void {
    if (what === 'people') void this.store.loadPeople();
    else if (what === 'labels') void this.store.loadLabels();
    else if (what === 'epics') void this.store.loadEpics();
  }

  private navigate(
    filters: Filters,
    push: boolean,
    view: string | null = this.params().get(VIEW),
  ): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      // The backlog's address holds its filter alone: written whole, in the canonical key order, without status and sprint; the preview's `peek` and the open `view` carried along (design call 24; views design, "Opening a view"); Clear filters leaves the view.
      queryParams: {
        ...filterParams(filters),
        [PEEK]: this.peek() ?? undefined,
        [VIEW]: view ?? undefined,
      },
      replaceUrl: !push,
    });
  }

  /** An epic by its key: the menus' (as on the board), else the grouped view's. */
  private epicNamed(key: string): EpicRef | null {
    return (
      this.store.epicChoices()?.find((epic) => epic.key === key) ??
      this.store.epics()?.items.find((epic) => epic.key === key) ??
      null
    );
  }

  /** The view switch: remembered in this browser, then shown without the loading state. */
  protected choose(view: BacklogView): void {
    if (view === this.chosen() && view === this.store.view()) return;
    this.chosen.set(view);
    rememberView(view);
    void this.store.switchView(view);
  }

  /** "The epics did not load." and Try again: the grouped view read again, quietly. */
  protected retryEpics(): void {
    void this.store.switchView(this.chosen());
  }

  /** A fold opened or closed, remembered for this project; an opened group's rows are read unless it has them. A group a filter left empty folds and unfolds for that filter only, the person's own folds untouched; one they open under a filter stays open though it holds nothing. */
  protected toggleFold(id: GroupId): void {
    const unfolded = new Set(this.unfolded());
    if (this.groups().find((group) => group.id === id)?.left) {
      if (!unfolded.delete(id)) unfolded.add(id);
      this.unfolded.set(unfolded);
      return;
    }
    const closed = new Set(this.closed());
    const opening = closed.delete(id);
    if (opening && this.filtered()) this.unfolded.set(unfolded.add(id));
    if (!opening) closed.add(id);
    this.closed.set(closed);
    rememberClosed(this.key(), closed);
    if (opening) void this.store.unfold(id);
    else this.store.fold(id);
  }

  /** A failed group's Try again: once its rows come, its Try again is gone, so focus goes to its fold. */
  protected async retryGroup(id: GroupId): Promise<void> {
    if (!(await this.store.retry(id))) return;
    afterNextRender(() => this.focusFold(id.slice('epic:'.length)), { injector: this.injector });
  }

  /** "Show more epics": focus goes to the first epic it brought (the button may be gone). */
  protected async moreEpics(): Promise<void> {
    const shown = this.store.epics()?.items.length ?? 0;
    const loaded = await this.store.moreEpics();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    const first = loaded ? this.store.epics()?.items[shown] : undefined;
    if (first) afterNextRender(() => this.focusFold(first.key), { injector: this.injector });
  }

  /** "Skip to sprints" (plan decision 32): focus on the sprint pane's heading, past every backlog row. */
  protected skip(event: Event): void {
    event.preventDefault();
    this.host.querySelector<HTMLElement>('#wl-sprints-pane')?.focus();
  }

  /** A pick-up of any kind (a row's drag, an epic's group, Alt+Arrow, Move to) closes the pane at once, with no fade, its steps leaving the address (design call 43); once only. */
  private pickUp(): void {
    if (!this.paneKey()) return;
    this.pickedUp.set(true);
    const closing: Promise<void> = this.gesture.closeNow().finally(() => {
      if (this.closing === closing) this.closing = null;
    });
    this.closing = closing;
  }

  private sheetWidth(): number {
    return this.host.closest('main')?.getBoundingClientRect().width ?? 0;
  }

  /** The row of `key`, when a list draws it. */
  private row(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`a[data-peek="${CSS.escape(key)}"]`);
  }

  /** The walk's order: the rows of the opener's list as drawn, the backlog across its epic groups (folded ones draw none) or one sprint. */
  private freeze(link: HTMLElement): void {
    const card = link.closest('app-sprint-card');
    const zone = card?.querySelector('[data-zone]')?.getAttribute('data-zone');
    this.walkList = zone ? Number(zone) : 'backlog';
    const list = card ?? link.closest('section[aria-labelledby="wl-backlog-pane"]');
    this.order.set(
      [...(list?.querySelectorAll<HTMLElement>('a[data-peek]') ?? [])].map(
        (each) => each.dataset['peek'] ?? '',
      ),
    );
  }

  /** The open row is where focus goes back to; opened by a reload or a pasted address, focus goes there now and the walk takes its list (design, "The address"). */
  private findOrigin(key: string): void {
    const row = this.row(key);
    if (!row) return;
    this.origin.set(row);
    if (this.order().length === 0) this.freeze(row);
    const at = document.activeElement;
    if (!at || at === document.body) row.focus();
  }

  /** J and K walk the list while the preview is open, with focus on a row or in the frame; Escape on a row closes it (design, "Keyboard"). */
  protected previewKeys(event: KeyboardEvent): void {
    const peek = this.paneKey();
    const target = event.target as Element | null;
    if (opensOnKey(event, this.dialog.openDialogs.length, 'n')) {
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
    const step = walkKey(event, this.dialog.openDialogs.length);
    if (step !== 0) {
      event.preventDefault();
      void this.walk(peek, step);
    } else if (event.key === 'Escape' && target.matches('a[data-peek]')) {
      event.preventDefault();
      void this.gesture.close();
    }
  }

  /** The next or previous row of the walk's list; at an edge, said by the list's name. */
  private async walk(from: string, step: 1 | -1): Promise<void> {
    const at = this.order().indexOf(from);
    if (at < 0) return;
    const next = this.order()[at + step];
    if (next === undefined) {
      const list = this.walkList;
      const sprint =
        list === 'backlog'
          ? null
          : (this.store.sprints()?.sprints.find((each) => each.number === list)?.name ?? '');
      announcePolitely(
        this.injector,
        sprint === null
          ? step === 1
            ? $localize`${from}:key: is the last issue in the backlog.`
            : $localize`${from}:key: is the first issue in the backlog.`
          : step === 1
            ? $localize`${from}:key: is the last issue in ${sprint}:sprint:.`
            : $localize`${from}:key: is the first issue in ${sprint}:sprint:.`,
      );
      return;
    }
    await this.walkTo(next);
  }

  /** N, "Next for you" (For you design, "The foot line on the work"): the next row with a foot line after the open one or the focused one, in the page's order (the sprints, then the backlog, as drawn), opened in the pane when it is open (the walk then takes that row's list), else focused; past the last, the toast with Open to For you, focus kept where it was. */
  protected async nextForYou(origin: HTMLElement | null = null): Promise<void> {
    const peek = this.paneKey();
    const at = origin ?? (document.activeElement as HTMLElement | null);
    const from = peek ?? at?.closest?.<HTMLElement>('a[data-peek]')?.dataset['peek'] ?? null;
    const links = [...this.host.querySelectorAll<HTMLElement>('a[data-peek]')].filter(
      (link) => !link.closest('[data-key-holder]'),
    );
    const next = nextFor(
      links.map((link) => link.dataset['peek'] ?? ''),
      this.store.lines(),
      from,
    );
    const row = next === null ? null : this.row(next);
    if (next === null || !row) {
      this.toasts.show(nothingElse, 'done', ['/for-you']);
      if (origin?.isConnected) origin.focus();
      return;
    }
    // N passes the issue in the frame: it counts as opened even when the frame had not drawn it yet.
    if (peek) this.forYou.seen(peek);
    if (!peek) {
      row.focus();
      return;
    }
    this.freeze(row);
    await this.walkTo(next);
  }

  /** The open pane on `next`, a row of the walk's list: focus follows on the rows, the row kept as the one to go back to. */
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

  /** The preview closed with every write answered: when anything changed, the lists are read again after the moves on their way, a row whose sprint changed sliding to its list and focus staying on the row (design, "Walking": as the issue list). */
  protected async closedPane(changed: boolean): Promise<void> {
    if (!changed || this.left || this.peek() !== null) return;
    // Focus is settled in the change itself, so a row that left takes it to the heading at once, never leaving it on the body while the rows slide.
    await this.store.reread((change) =>
      withReorderMotion(
        () => {
          change();
          refocusAfterRender(this.injector, this.host, () => {
            const origin = this.origin();
            return origin?.isConnected ? origin : null;
          });
        },
        this.appRef,
        reducedMotion(),
        this.sliding(...this.store.lists().keys()),
      ),
    );
  }

  protected closePane(): void {
    void this.gesture.close();
  }

  /** The window narrowed under 900 px with the preview open: it closes by the close rule; the pane's width follows the sheet. */
  protected resized(): void {
    if (!this.peek()) return;
    if (narrowWindow()) void this.gesture.close();
    else this.fit();
  }

  /** The pane's width and top for the sheet as it is now, and whether the lone backlog keeps clear of it. */
  private fit(): void {
    this.reserve.set(this.sheetWidth() >= SHEET_FOR_RESERVE);
    this.paneWidth.set(fitWidth(storedWidth(this.session.person()?.id), this.sheetWidth()));
    this.paneAt.set(paneTop(this.host.closest('main'), this.under()));
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key(), { filters: this.filters() }));
  }
}
