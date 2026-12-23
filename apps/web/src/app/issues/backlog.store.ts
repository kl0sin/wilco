import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  epicListSchema,
  issueListSchema,
  issueSchema,
  orderPlacedSchema,
  projectDetailSchema,
  sprintListSchema,
  undoneSchema,
  type ChangeSprint,
  type CreateSprint,
  type EpicList,
  type EpicRef,
  type ForYouItem,
  type IssueList,
  type CreateIssue,
  type Issue,
  type IssueListItem,
  type Place,
  type ProjectDetail,
  type SprintList,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { OwnChanges } from '../live/own-changes';
import { ForYouClient } from '../session/for-you.client';
import { newId } from '../api/new-id';
import { FilterChoices } from './filter-choices';
import {
  filterPairs,
  filtersKey,
  folded,
  hasFilters,
  matches,
  NO_FILTERS,
  type Filters,
} from './filters';
import { listItemOf } from './issue-list.store';
import {
  applyPlace,
  groupOf,
  inBacklog,
  isGroup,
  NO_EPIC,
  orderRefusal,
  samePlace,
  sprintsOffSaid,
  undoReason,
  type GroupId,
  type ListId,
  type Lists,
  type UndoReason,
} from './placement';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** Why a move did not land: the backlog changed meanwhile (an anchor, a key or the target sprint), the person may no longer plan here (or no longer see the project), the project was archived, the server did not answer, or the move was given up because the page moved on or the move before it was refused. */
export type PlanReason = 'gone' | 'forbidden' | 'archived' | 'not_saved' | 'dropped';
/** `move`: the request that wrote a move of one issue, as its answer named it (what a drag's Undo sends back); absent when nothing was written. `said`: the server's sentence for a project that turned sprints off meanwhile (`sprintsOffSaid`), shown in place of the page's own. */
export type PlanOutcome =
  { ok: true; move?: string } | { ok: false; reason: PlanReason; said?: string };
/** `sprint`: with `sprint_ended`, the server's sentence naming the sprint, with `sprints_off` the one saying the project no longer uses sprints; `epic`: with `epic_gone`, the one naming the epic. */
export type PlanUndoOutcome =
  { ok: true } | { ok: false; reason: UndoReason | 'dropped'; sprint?: string; epic?: string };
/** How the backlog's issues not in a sprint are shown (epics design, "The web: the backlog, grouped by epic"): today's single order, or a group per epic. */
export type BacklogView = 'one' | 'grouped';
/** What a sprint command did: refused fields (the dialog shows each under its field), a conflict with what the server holds now (`code`: `version_conflict`, `sprint_ended`, `sprint_not_active`, `too_many_sprints`, `sprint_not_found`, or `sprints_off` with the server's sentence in `said`; the sprints were read again), or a reason a move has too. */
export type SprintOutcome =
  | { ok: true }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> }
  | { ok: false; reason: 'conflict'; code: string; said?: string }
  | { ok: false; reason: 'forbidden' | 'archived' | 'not_saved' | 'dropped' };

/** The lists of the issues not in a sprint as one read gave them: One list's backlog, or the epics and their groups (`failed`: the groups that did not load). */
interface Backlog {
  lists: Map<ListId, IssueListItem[]>;
  cursors: Map<ListId, string | null>;
  epics: EpicList | null;
  failed: Set<GroupId>;
}

/** Everything one load reads, and the filter it read with. */
interface Loaded extends Backlog {
  project: ProjectDetail;
  sprints: SprintList;
  filters: Filters;
  /** The person's foot lines on the backlog's rows, read with it. */
  lines: ReadonlyMap<string, ForYouItem>;
}

/** A move shown before its answer: `epoch` is the refusal count when it was made; `parent`, the epic the rows join (null: none) when it changes theirs; `keep`, a join that keeps the rows' place, so they show only once the group is read again. */
interface Move {
  keys: readonly string[];
  to: ListId;
  place: Place;
  epoch: number;
  parent?: EpicRef | null;
  keep?: boolean;
  /** Rows no list holds any more (an Undo of a move into a closed group): put in place as given. */
  rows?: readonly IssueListItem[];
}

const DROPPED = { ok: false, reason: 'dropped' } as const;
/** An Undo of a move that wrote nothing: nothing is sent, and the lists are read again. */
const NOTHING_WRITTEN = {
  ok: false,
  status: 0,
  error: { statusCode: 0, code: 'nothing_written', message: '' },
} as const;
/** A sprint's list in one page as a rule (plan Task 10): a sprint holds what a team does in a few weeks. */
const SPRINT_PAGE = 100;
/** The active sprint's list as the backlog holds it: folded, nothing read (plan P2B decision 33). */
const FOLDED: IssueList = { items: [], nextCursor: null };
/** The grouped backlog's page sizes (epics design, "Paging the grouped backlog, exactly"): the epics and an epic's group 20 at a time, "No epic" and a group's next page 50, a group read back at most 100. */
const EPICS_PAGE = 20;
const GROUP_PAGE = 20;
const GROUP_MORE = 50;
const READ_BACK_MAX = 100;
const COUNTED = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const sameEpic = (a: EpicRef | null | undefined, b: EpicRef | null): boolean =>
  (a?.key ?? null) === (b?.key ?? null);
/** The backlog's filter: the board's keys, never a status or a sprint (filters design, "The filters, and their order"). */
const backlogFilters = (filters: Filters): Filters => ({ ...filters, status: [], sprint: [] });
/** Filter pairs as more of a query that already has a key. */
/** An epic moved among the epics (its group's head): to its place before or after another. */
interface EpicMove {
  key: string;
  place: Pick<Place, 'before' | 'after'>;
}

/** The epics with `key` put at its place; as they were when either is not among them. */
function epicMoved<E extends { key: string }>(items: readonly E[], { key, place }: EpicMove): E[] {
  const moving = items.find((epic) => epic.key === key);
  const others = items.filter((epic) => epic.key !== key);
  const anchor = others.findIndex((epic) => epic.key === (place.before ?? place.after));
  if (!moving || anchor < 0) return [...items];
  const at = place.before !== undefined ? anchor : anchor + 1;
  return [...others.slice(0, at), moving, ...others.slice(at)];
}

const andPairs = (pairs: readonly [string, string][]): string =>
  pairs.map(([name, value]) => `&${name}=${encodeURIComponent(value)}`).join('');

/** One project's backlog page (plan decision 27): the project, its open sprints, and the lists of the page (the backlog and each open sprint's issues) in the one order, with the next page of each. Provided by the page; it shows no toast and navigates nowhere (design system 7.2): every command answers an outcome. Moves show at once and are sent one after another; the lists on screen are always the server's last answer with the moves still on their way applied on top, so no answer (a reload, a page, an early end) wipes a move from the screen. A refused move takes itself and the moves still waiting behind it off the screen and reads the lists again. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class BacklogStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly forYou = inject(ForYouClient);
  private readonly linesValue = signal<ReadonlyMap<string, ForYouItem>>(new Map());
  /** What needs the person on the rows (For you design, "The foot line on the work"), keyed by issue, read with the lists each time they are read, an issue opened since in place (`ForYouClient.current`); empty when that read failed. */
  readonly lines = computed(() => this.forYou.current(this.linesValue()));
  private readonly projectValue = signal<ProjectDetail | null>(null);
  private readonly sprintsValue = signal<SprintList | null>(null);
  private readonly listsValue = signal<Lists>(new Map());
  /** The lists as the server last answered them, with the moves it agreed to; the screen adds `pending` on top (`paint`). */
  private base: Lists = new Map();
  /** The moves shown but not answered yet, in the order they were made. */
  private pending: Move[] = [];
  /** Rows an answered move took off the screen (into a group the page does not hold), as the move left them, with the epic they had: their Undo puts them back from here. */
  private away = new Map<string, { row: IssueListItem; had: EpicRef | null }>();
  private readonly cursorsValue = signal<ReadonlyMap<ListId, string | null>>(new Map());
  private readonly stateValue = signal<State>('loading');
  private readonly viewValue = signal<BacklogView>('one');
  private readonly epicsValue = signal<EpicList | null>(null);
  private readonly epicsFailedValue = signal(false);
  private readonly failedValue = signal<ReadonlySet<GroupId>>(new Set());
  private readonly epicTypeValue = signal<boolean | null>(null);
  private readonly usesSprintsValue = signal<boolean | null>(null);
  readonly project = this.projectValue.asReadonly();
  /** Whether the project has an epic-level type, known from its first answer (before its lists): null until then. */
  readonly epicType = this.epicTypeValue.asReadonly();
  /** Whether the project has sprints on (sprints switch design), known with `epicType`: null until then. Off, the API answers no sprint and lists every open issue as the backlog. */
  readonly usesSprints = this.usesSprintsValue.asReadonly();
  readonly sprints = this.sprintsValue.asReadonly();
  /** `'backlog'` first, then every open sprint's number in the sprints' order. */
  readonly lists = this.listsValue.asReadonly();
  /** The next page of each list, null when it is all loaded. */
  readonly cursors = this.cursorsValue.asReadonly();
  readonly state = this.stateValue.asReadonly();
  /** The view shown: grouped when asked for and the epics loaded, else One list. */
  readonly view = this.viewValue.asReadonly();
  /** The grouped backlog's epics in their order with their counts (the pages loaded), null in One list. */
  readonly epics = this.epicsValue.asReadonly();
  /** Grouped was asked for and the epics did not load: One list is shown instead. */
  readonly epicsFailed = this.epicsFailedValue.asReadonly();
  /** The groups whose rows did not load ("This group did not load."). */
  readonly failedGroups = this.failedValue.asReadonly();
  /** What the filter bar's menus choose from, as the board's store holds it. */
  private readonly choices = new FilterChoices();
  readonly people = this.choices.people.asReadonly();
  readonly labels = this.choices.labels.asReadonly();
  /** The filter menu's epics (`epics` is the grouped backlog's). */
  readonly epicChoices = this.choices.epics;
  readonly epicsComplete = this.choices.epicsComplete.asReadonly();
  /** The filter of the lists shown (filters design, "Which filter a read carries"): the last full read's that was painted. Every read of one list and `add` carry it; the address's (`asked`) is carried by the full reads, which make it this when they answer. */
  private readonly shownValue = signal<Filters>(NO_FILTERS);
  readonly shown = this.shownValue.asReadonly();
  /** Changes when lists read with another filter are painted (the page's Undo is forgotten then). */
  private readonly shownRevisionValue = signal(0);
  readonly shownRevision = this.shownRevisionValue.asReadonly();
  /** A filter change is on its way: the lists shown are the last answer's until it comes. */
  private readonly refreshingValue = signal(false);
  readonly refreshing = this.refreshingValue.asReadonly();
  /** The last filter change could not be read: the lists and `shown` are the last answer's. */
  private readonly updateFailedValue = signal(false);
  readonly updateFailed = this.updateFailedValue.asReadonly();
  /** The address's filter: what every full read carries. */
  private asked: Filters = NO_FILTERS;
  /** Counts filter changes and answers painted with another filter: a read of one list sent before either is for lists no longer shown, and is dropped (never `run`, which would drop the moves waiting). */
  private generation = 0;
  /** The project's epic-level types by their folded names: a Type filter of only these has no group rows. */
  private epicTypes: ReadonlySet<string> = new Set();
  private key = '';
  /** The view asked for, and the groups whose folds are closed: they send nothing until opened. */
  private wanted: BacklogView = 'one';
  private closed = new Set<GroupId>();
  private loadingEpics = false;
  /** Counts loads: an answer that arrives after the next load began is for a page no longer shown. */
  private run = 0;
  /** The page's load on its way (`loaded`). */
  private loading: Promise<void> | null = null;
  /** Counts quiet reloads and sprint reads, so only the latest of each is kept. */
  private reloads = 0;
  /** Reloads on their way. */
  private reloading = 0;
  /** The epics moved here (`moveEpic`): a read that began before one, or answered while it was on its way, shows it on top of its own order. */
  private epicMoves = new OwnChanges<EpicMove>();
  /** The rows added here (`add`), also those no list shows yet: a read that began before the add answered may not hold one, so it stays at the bottom of its list over that read (`keepAdds`). Every read takes `after`, never `since`: a full read, an early end's and a group's answer in any order, and one that answers first says nothing of what an older one holds (minors 147, 183); `load` forgets them. */
  private adds = new OwnChanges<IssueListItem>();
  private sprintReads = 0;
  /** Counts refused moves: a move still waiting behind a refused one is given up. */
  private epoch = 0;
  /** The moves on their way, one after another. */
  private queue: Promise<unknown> = Promise.resolve();
  private loadingMore = new Set<ListId>();
  /** Pages of Show more on their way, which a quiet read again (`reread`) waits for, and those reads on their way, which a page of Show more waits for: one never paints over the other, so the pages counted are the pages shown. */
  private readonly mores = new Set<Promise<unknown>>();
  private readonly rereads = new Set<Promise<unknown>>();
  /** The pages Show more brought to each list beyond its first: a read again reads each list on by as many, never by the rows a move brought in (a list a move grew is not a page longer). */
  private extraPages = new Map<ListId, number>();
  /** The pages Show more epics brought beyond the first. */
  private epicsPages = 0;
  private planning = false;
  /** How the page shows a group read back after a join that kept its place, so its rows slide to make room for the row instead of jumping (the page's reorder motion); at once when unset. */
  slide: ((change: () => void, lists: readonly ListId[]) => Promise<void>) | null = null;
  /** The last create that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  /** `view`: One list (today's backlog, the default) or grouped by epic, with `closed` the folds that send nothing; `filters`, the address's. */
  load(
    key: string,
    options: { view?: BacklogView; closed?: readonly GroupId[]; filters?: Filters } = {},
  ): Promise<void> {
    const run = ++this.run;
    if (key !== this.key) {
      this.epicTypeValue.set(null);
      this.usesSprintsValue.set(null);
    }
    this.key = key;
    this.choices.use(key);
    this.asked = backlogFilters(options.filters ?? NO_FILTERS);
    this.refreshingValue.set(false);
    this.updateFailedValue.set(false);
    this.wanted = options.view ?? 'one';
    this.closed = new Set(options.closed);
    this.loadingEpics = false;
    this.epicsValue.set(null);
    this.failed = null;
    this.planning = false;
    this.loadingMore = new Set();
    this.extraPages.clear();
    this.epicsPages = 0;
    this.epicMoves = new OwnChanges();
    this.adds = new OwnChanges();
    this.pending = [];
    this.away.clear();
    this.stateValue.set('loading');
    const loading = trackPending(this.tasks, async () => {
      const loaded = await this.read(key, run);
      // A filter change asked meanwhile read the page after this load began, and answered first: its lists stay.
      if (loaded === null || this.stateValue() === 'ready') return;
      if (typeof loaded === 'string') this.stateValue.set(loaded);
      else this.show(loaded);
    });
    this.loading = loading;
    return loading;
  }

  /** Resolves once the page's load on its way has answered (and any load that took its place): a live read waits for it, as the load may have begun before the change. */
  async loaded(): Promise<void> {
    for (let first = this.loading; first && this.stateValue() === 'loading'; first = this.loading) {
      await first;
      if (first === this.loading) break;
    }
  }

  /** The next page of a list: true when it came, false when it could not be loaded (the rows stay), null when nothing was asked (no more, or one on its way) or the page moved on. */
  more(id: ListId): Promise<boolean | null> {
    const cursor = this.cursorsValue().get(id) ?? null;
    if (cursor === null || this.loadingMore.has(id)) return Promise.resolve(null);
    const { key, run, generation } = this;
    this.loadingMore.add(id);
    return this.during(this.mores, async () => {
      try {
        // A quiet read again on its way replaces the lists: the page is read on from where it leaves this one.
        if (this.rereads.size) await Promise.allSettled([...this.rereads]);
        const from = this.cursorsValue().get(id) ?? null;
        if (this.run !== run || this.generation !== generation || from === null) return null;
        const page = await this.api.get(
          `${this.listPath(key, id, this.shownValue(), GROUP_MORE)}&cursor=${encodeURIComponent(from)}`,
          issueListSchema,
        );
        if (this.run !== run || this.generation !== generation) return null;
        // The list was read again meanwhile from its first page (an early end's read): this page does not follow the rows it shows.
        if ((this.cursorsValue().get(id) ?? null) !== from) return null;
        if (!page.ok) return false;
        // A row any list already shows is not repeated: one moved meanwhile, or a page that overlaps the last.
        const ids = new Set([...this.base.values()].flat().map((item) => item.id));
        const fresh = page.data.items.filter((item) => !ids.has(item.id));
        this.cursorsValue.update((cursors) => new Map(cursors).set(id, page.data.nextCursor));
        this.extraPages.set(id, (this.extraPages.get(id) ?? 0) + 1);
        this.paint(new Map(this.base).set(id, [...(this.base.get(id) ?? []), ...fresh]));
        return true;
      } finally {
        if (this.run === run && this.generation === generation) this.loadingMore.delete(id);
      }
    });
  }

  /** Moves `keys` (one block, in that order) to `place` of the list `to`: at once on screen, then sent after the moves before it (plan decisions 3, 27). Nothing is sent for a block that is already there. */
  place(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome> {
    const target = this.listsValue().get(to) ?? [];
    // The last loaded row of a list with more pages is not its bottom.
    const paged = place.at === 'bottom' && (this.cursorsValue().get(to) ?? null) !== null;
    if (!paged && samePlace(target, keys, place, hasFilters(this.shownValue())))
      return Promise.resolve({ ok: true });
    const { key, epoch } = this;
    const lists = [...this.listsValue()];
    const rows = keys.map((each) =>
      lists.flatMap(([, items]) => items).find((item) => item.key === each),
    );
    // Into a group whose epic is not the rows' own: the request carries it (epics design, "Moves, one rule"); with no place it keeps theirs. An epic joins no epic.
    const epics = rows.every((row) => row?.type.level === 'epic');
    const parent = isGroup(to) && !epics ? this.epicOf(to) : undefined;
    const joins = parent !== undefined && rows.some((row) => !row || !sameEpic(row.parent, parent));
    // Into a group with no place named (a head, a closed or empty group, Move to): the rows keep theirs, shown once the group is read again.
    const keep =
      isGroup(to) &&
      (epics || (place.before === undefined && place.after === undefined && !place.at));
    // An issue changed its sprint: into a sprint from elsewhere, or into a group from a sprint.
    const crosses = isGroup(to)
      ? lists.some(([id, items]) => !inBacklog(id) && items.some((item) => keys.includes(item.key)))
      : keys.some((moved) => !target.some((item) => item.key === moved));
    return this.enqueue(
      {
        keys,
        to,
        place: epics && isGroup(to) ? {} : place,
        epoch,
        ...(joins ? { parent } : {}),
        ...(keep ? { keep } : {}),
      },
      crosses,
      () =>
        this.api.post(
          `/projects/${encodeURIComponent(key)}/order`,
          {
            keys,
            sprint: inBacklog(to) ? null : to,
            ...(epics && isGroup(to) ? {} : place),
            ...(joins ? { parent: parent?.key ?? null } : {}),
          },
          orderPlacedSchema,
        ),
      (answer) => answer.move,
      (result) => ({ reason: orderRefusal(result), ...sprintsOffSaid(result) }),
    );
  }

  /** Undo of a drag (undo design): the row goes back on screen at once (to the list `to`, at `place`: after the row it followed, or the top), then `POST /undo` names the drag's own request, read from `drag`'s outcome when it is sent, after the drag (the queue). Nothing but the key and that name is sent. A drag that wrote nothing sends nothing and reads the lists again. */
  undo(
    key: string,
    to: ListId,
    place: Place,
    drag: Promise<{ ok: boolean; move?: string }>,
  ): Promise<PlanUndoOutcome> {
    const { epoch } = this;
    const path = `/projects/${encodeURIComponent(this.key)}/undo`;
    // A row the drag took into a closed group is in no list: it comes back as the drag left it, with the epic it had.
    const shown = [...this.listsValue().values()].some((items) =>
      items.some((item) => item.key === key),
    );
    const gone = shown ? undefined : this.away.get(key);
    const parent = isGroup(to) ? this.epicOf(to) : gone?.had;
    return this.enqueue(
      {
        keys: [key],
        to,
        place,
        epoch,
        ...(parent !== undefined ? { parent } : {}),
        ...(gone ? { rows: [gone.row] } : {}),
      },
      true,
      async () => {
        const { move } = await drag;
        return move === undefined
          ? NOTHING_WRITTEN
          : this.api.post(path, { key, move }, undoneSchema);
      },
      () => undefined,
      undoReason,
    );
  }

  /** Shows `move` at once and sends it after the moves before it; `crosses`: it changes an issue's list, so the sprints' tallies are read again. */
  private enqueue<T, R extends string>(
    move: Move,
    crosses: boolean,
    post: () => Promise<ApiResult<T>>,
    ref: (answer: T) => string | null | undefined,
    why: (result: { status: number; error: { code: string; message: string } }) => {
      reason: R;
      sprint?: string;
      epic?: string;
      said?: string;
    },
  ): Promise<
    | { ok: true; move?: string }
    | { ok: false; reason: R | 'dropped'; sprint?: string; epic?: string; said?: string }
  > {
    const { run } = this;
    const { epoch } = move;
    this.pending.push(move);
    this.paint();
    const send = async () => {
      if (this.run !== run || this.epoch !== epoch) return DROPPED;
      const result = await post();
      if (this.run !== run) return DROPPED;
      if (result.ok) {
        // The server agreed: the move is part of what it holds now.
        this.pending = this.pending.filter((each) => each !== move);
        const held = [...this.base.values()].flat().filter((item) => move.keys.includes(item.key));
        const was = held.length ? held : (move.rows ?? []);
        const next = this.applied(this.base, move);
        this.paint(next);
        const now = new Set([...next.values()].flat().map((item) => item.key));
        for (const row of was)
          if (now.has(row.key)) this.away.delete(row.key);
          else
            this.away.set(row.key, {
              row: move.parent !== undefined ? { ...row, parent: move.parent } : row,
              had: row.parent,
            });
        if (move.parent !== undefined) this.recount(was, move.parent);
        // An issue changed its sprint: the sprints' tallies count it now.
        if (crosses) void this.readSprints(run);
        if (move.keep) await this.readBack(move.to, move.keys.length, run);
        const named = ref(result.data);
        return typeof named === 'string'
          ? { ok: true as const, move: named }
          : { ok: true as const };
      }
      if (this.epoch === epoch) {
        ++this.epoch;
        // This move and those waiting behind it leave the screen; what came meanwhile (an added row, a page) and the moves made since stay.
        this.pending = this.pending.filter((each) => each.epoch !== epoch);
        this.paint();
      }
      const { reason, ...more } = why(result);
      // A move that was not saved says nothing about the lists: an Undo's is only rolled back. A refused order reads them again, as it always did.
      if (reason !== 'not_saved' || why !== undoReason) await this.reload(run);
      return { ok: false as const, reason, ...more };
    };
    const done = this.queue.then(send);
    this.queue = done;
    return trackPending(this.tasks, () => done);
  }

  /** Adds an issue by its title (it goes to the end of the order, so to the bottom of the backlog: plan decision 9), shown only while the same project is, the filter shown takes it (`me`, the person's id, for an assignee filter of `me`; else `hidden`) and the backlog's last page is loaded; the same title after a failure sends the same id again. */
  add(
    body: CreateIssue,
    me: string | null = null,
  ): Promise<ApiResult<IssueListItem> & { hidden?: true }> {
    const { key, run } = this;
    const { title } = body;
    const id = body.id ?? (this.failed?.title === title ? this.failed.id : newId());
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(
        `/projects/${encodeURIComponent(key)}/issues`,
        { ...body, id },
        issueSchema,
      );
      if (!result.ok) {
        if (this.run !== run) return result;
        this.failed = { id, title };
        // The role was lowered, or the project archived, while the page was open: read the project again, so New issue goes with it.
        if (result.error.code === 'forbidden' || result.error.code === 'project_archived')
          await this.readProject(key, run);
        return result;
      }
      if (this.run === run) this.failed = null;
      const item = listItemOf(result.data);
      const answer = { ok: true, status: result.status, data: item } as const;
      // One list's backlog, or the group of the issue's epic ("No epic" for most).
      const list: ListId = this.viewValue() === 'grouped' ? groupOf(item.parent) : 'backlog';
      if (this.run !== run) return answer;
      // Not in a list it does not match (filters design, "Rows that stop matching").
      if (!matches(item, this.shownValue(), me)) return { ...answer, hidden: true as const };
      // Kept over the reads on their way, also one of a list not shown yet (a group's Try again, the next epics' groups).
      this.adds.saved(item);
      if (!this.base.has(list) || this.cursorsValue().get(list) !== null) return answer;
      const shown = this.base.get(list) ?? [];
      // A repeated create answers with the issue it made first.
      if (!shown.some((existing) => existing.id === item.id))
        this.paint(new Map(this.base).set(list, [...shown, item]));
      return answer;
    });
  }

  /** Shows the other view (the page's switch, and Try again when the epics did not load): read without the loading state, so the page keeps its lists until the view has loaded. Its lists start at their first pages, so it waits for no page of Show more: one on its way is for the view left, and is dropped (`stale`, as after a filter change), never counted for the new one (minors 153). */
  switchView(view: BacklogView): Promise<void> {
    this.wanted = view;
    this.stale();
    this.extraPages.clear();
    this.epicsPages = 0;
    return this.reload(this.run);
  }

  /** The pages of Show more a list shows beyond its first, or of Show more epics (`'epics'`): Back draws as many again, no more (list-spot). */
  shownPages(list: ListId | 'epics'): number {
    return list === 'epics' ? this.epicsPages : (this.extraPages.get(list) ?? 0);
  }

  /** The row of `issue`, as the server answered it, patched in place in whichever list shows it (issue preview design, call 41): a change made in the preview. A row no list shows is left out; one whose sprint changed shows in its new list once the page reads again, when the pane closes. */
  patch(issue: Issue): void {
    const row = listItemOf(issue);
    this.paint(
      new Map(
        [...this.base].map(([id, items]) => [
          id,
          items.map((each) => (each.id === row.id ? row : each)),
        ]),
      ),
    );
  }

  /** Reads everything again without the loading state (after the New issue dialog placed an issue in a sprint). */
  refresh(): Promise<void> {
    // After the pages of Show more on their way, and before those pressed meanwhile, as `reread`.
    const { run } = this;
    const mores = [...this.mores];
    return this.during(this.rereads, async () => {
      await Promise.allSettled(mores);
      return this.reload(run);
    });
  }

  /** The address's filter changed (filters design, "Which filter a read carries"): every list is read again with it after the moves already on their way (the move queue, never `load`, which would drop them); the lists shown stay until the answer, which makes it `shown`. A read of one list sent before a change is dropped. The same filter again (Try again, or a change back to the filter shown) is no change: those reads go on, dropped only if lists with another filter are painted (`show`), and with the filter shown the read waits for the pages of Show more on their way and reads on by them, as `reread` does. */
  filter(next: Filters): Promise<void> {
    const asked = backlogFilters(next);
    const changed = filtersKey(asked) !== filtersKey(this.asked);
    this.asked = asked;
    const same = filtersKey(this.asked) === filtersKey(this.shownValue());
    if (changed && !same) this.stale();
    this.refreshingValue.set(true);
    const { run } = this;
    const mores = same ? [...this.mores] : [];
    const done = this.queue.then(async () => {
      await Promise.allSettled(mores);
      return this.reload(run);
    });
    this.queue = done;
    // A page of Show more pressed meanwhile is read after this, as after `reread`.
    return this.during(this.rereads, () => done);
  }

  /** A change made in the preview (issue preview design, "Walking"), or a live read: every list read again quietly after the moves and the pages of Show more on their way, its answer drawn through `draw` (the page's reorder motion). */
  reread(draw: (change: () => void) => Promise<void>): Promise<void> {
    const { run } = this;
    const mores = [...this.mores];
    const done = this.queue.then(async () => {
      await Promise.allSettled(mores);
      return this.reload(run, draw);
    });
    this.queue = done;
    return this.during(this.rereads, () => done);
  }

  /** The Showing line's Try again: the address's filter read again. */
  again(): Promise<void> {
    return this.filter(this.asked);
  }

  loadPeople(): Promise<void> {
    return this.choices.loadPeople();
  }

  loadLabels(): Promise<void> {
    return this.choices.loadLabels();
  }

  /** The filter menu's epics: the first page, or those found by `text`. */
  loadEpics(text?: string): Promise<void> {
    return text ? this.choices.searchEpics(text) : this.choices.loadEpics();
  }

  /** Reads of one list sent before now are for lists no longer shown: their answers are dropped, and their "loading more" marks with them. */
  private stale(): void {
    ++this.generation;
    this.loadingMore = new Set();
    this.loadingEpics = false;
  }

  /** Plans a sprint (plan decision 13); a second press while one is on its way plans nothing. */
  planSprint(body: CreateSprint): Promise<SprintOutcome> {
    if (this.planning) return Promise.resolve(DROPPED);
    this.planning = true;
    const { key, run } = this;
    return trackPending(this.tasks, async () => {
      try {
        return await this.command(
          run,
          () =>
            this.api.post(`/projects/${encodeURIComponent(key)}/sprints`, body, sprintListSchema),
          (list) => this.syncLists(key, list, run),
        );
      } finally {
        if (this.run === run) this.planning = false;
      }
    });
  }

  /** Changes an open sprint, with the version the page shows (plan decision 14). */
  changeSprint(number: number, body: Omit<ChangeSprint, 'version'>): Promise<SprintOutcome> {
    const sprint = this.sprintsValue()?.sprints.find((each) => each.number === number);
    if (!sprint)
      return Promise.resolve({ ok: false, reason: 'conflict', code: 'sprint_not_found' });
    const { key, run } = this;
    return trackPending(this.tasks, () =>
      this.command(
        run,
        () =>
          this.api.patch(
            `/projects/${encodeURIComponent(key)}/sprints/${number}`,
            { ...body, version: sprint.version },
            sprintListSchema,
          ),
        (list) => this.syncLists(key, list, run),
      ),
    );
  }

  /** Ends the running sprint today (plan decision 15): its unfinished issues moved on, so every list is read again. */
  endSprint(number: number): Promise<SprintOutcome> {
    const { key, run } = this;
    return trackPending(this.tasks, () =>
      this.command(
        run,
        () =>
          this.api.post(
            `/projects/${encodeURIComponent(key)}/sprints/${number}/end`,
            {},
            sprintListSchema,
          ),
        (list) => this.readLists(key, list, run),
      ),
    );
  }

  private async command(
    run: number,
    send: () => Promise<ApiResult<SprintList>>,
    after: (list: SprintList) => Promise<void>,
  ): Promise<SprintOutcome> {
    const result = await send();
    if (this.run !== run) return DROPPED;
    if (result.ok) {
      this.sprintsValue.set(result.data);
      await after(result.data);
      return { ok: true };
    }
    const { code, fields } = result.error;
    if (code === 'validation_failed') return { ok: false, reason: 'invalid', fields: fields ?? {} };
    const reason = orderRefusal(result);
    if (reason === 'not_saved') return { ok: false, reason };
    // What the server holds now: the sprints (a newer version, a sprint that ended), or the project (a lost right, an archive).
    await this.reload(run);
    return reason === 'gone'
      ? { ok: false, reason: 'conflict', code, ...sprintsOffSaid(result) }
      : { ok: false, reason };
  }

  /** The project, its sprints and every list's first page; a string for a missing or failed page, null when a newer load took over. */
  private async read(key: string, run: number): Promise<Loaded | 'missing' | 'failed' | null> {
    // With the address's filter; a change of it that cannot be read in the view shown is a failed update, not another view.
    const filters = this.asked;
    const strict =
      this.stateValue() === 'ready' && filtersKey(filters) !== filtersKey(this.shownValue());
    const answer = this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    const asked = this.api.get(`/projects/${encodeURIComponent(key)}/sprints`, sprintListSchema);
    const lines = this.forYou.forProject(key);
    // One list needs no types: its backlog is read beside the project. Grouped waits for the project's types, so a project with no epic-level type reads no epics and no groups (epics design: One list there).
    const one = this.wanted === 'one' ? this.readBacklog(key, filters, strict) : null;
    const project = await answer;
    if (this.run !== run) return null;
    const epicType = project.ok && project.data.types.some((type) => type.level === 'epic');
    if (project.ok) {
      this.epicTypeValue.set(epicType);
      this.usesSprintsValue.set(project.data.sprints);
      this.epicTypes = new Set(
        project.data.types.filter((type) => type.level === 'epic').map((type) => folded(type.name)),
      );
      if (!epicType) this.wanted = 'one';
    }
    const [sprints, backlog] = await Promise.all([
      asked,
      one ?? this.readBacklog(key, filters, strict),
    ]);
    if (this.run !== run) return null;
    if (!project.ok || !sprints.ok || !backlog.ok) {
      return [project, sprints, backlog].some((answer) => answer.status === 404)
        ? 'missing'
        : 'failed';
    }
    const pages = await this.sprintPages(key, sprints.data, filters);
    if (this.run !== run) return null;
    if (pages === null) return 'failed';
    return {
      project: project.data,
      sprints: sprints.data,
      filters,
      lines: await lines,
      ...this.listsOf(backlog.data, sprints.data, pages),
    };
  }

  /** The issues not in a sprint, with `filters`: grouped, the epics (as many as are shown, 20 at least; under an Epic filter only its epics, one page) and then each open group's first page, "No epic" last (under an Epic filter only with `none`); One list's backlog when that is asked for or the epics did not load (`strict`: that is a failure). */
  private async readBacklog(
    key: string,
    filters: Filters,
    strict = false,
  ): Promise<{ ok: true; status: number; data: Backlog } | { ok: false; status: number }> {
    if (this.wanted === 'grouped') {
      const shown = this.epicsValue()?.items.length ?? 0;
      const limit = filters.epic.length
        ? EPICS_PAGE
        : Math.min(READ_BACK_MAX, Math.max(EPICS_PAGE, shown));
      const epics = await this.api.get(this.epicsPath(key, limit, filters), epicListSchema);
      if (epics.ok) {
        const ids = epics.data.items.map(groupOf);
        if (!filters.epic.length || filters.epic.includes('none')) ids.push(NO_EPIC);
        const groups = await this.readGroups(key, ids, filters);
        return { ok: true, status: epics.status, data: { ...groups, epics: epics.data } };
      }
      if (strict) return epics;
    }
    const backlog = await this.api.get(this.listPath(key, 'backlog', filters), issueListSchema);
    if (!backlog.ok) return backlog;
    return {
      ok: true,
      status: backlog.status,
      data: {
        lists: new Map([['backlog', backlog.data.items]]),
        cursors: new Map([['backlog', backlog.data.nextCursor]]),
        epics: null,
        failed: new Set(),
      },
    };
  }

  /** The first page of each group whose fold is open, together, with `filters`; a group that does not load is `failed`, and the others show. With only epic-level types in Type nothing is read: epics head the groups and are never their rows (filters design), so each shows none. */
  private async readGroups(
    key: string,
    ids: readonly GroupId[],
    filters: Filters,
  ): Promise<Pick<Backlog, 'lists' | 'cursors' | 'failed'>> {
    const open = ids.filter((id) => !this.closed.has(id));
    const rowless =
      filters.type.length > 0 && filters.type.every((type) => this.epicTypes.has(folded(type)));
    const pages = await Promise.all(
      open.map((id) =>
        rowless
          ? Promise.resolve({ ok: true as const, data: FOLDED })
          : this.api.get(this.listPath(key, id, filters), issueListSchema),
      ),
    );
    const lists = new Map<ListId, IssueListItem[]>();
    const cursors = new Map<ListId, string | null>();
    const failed = new Set<GroupId>();
    open.forEach((id, i) => {
      const page = pages[i];
      if (!page?.ok) return void failed.add(id);
      lists.set(id, page.data.items);
      cursors.set(id, page.data.nextCursor);
    });
    return { lists, cursors, failed };
  }

  /** The first page of each sprint's list; the active sprint's is not read (the backlog folds it: its rows are on the board, plan P2B decision 33), so it is an empty list with nothing more to load. */
  private async sprintPages(
    key: string,
    list: SprintList,
    filters: Filters,
  ): Promise<IssueList[] | null> {
    const answers = await Promise.all(
      list.sprints.map((sprint) =>
        sprint.state === 'active'
          ? Promise.resolve({ ok: true as const, data: FOLDED })
          : this.api.get(this.listPath(key, sprint.number, filters), issueListSchema),
      ),
    );
    return answers.every((answer) => answer.ok) ? answers.map((answer) => answer.data) : null;
  }

  /** The backlog's lists first, then each sprint's. */
  private listsOf(backlog: Backlog, list: SprintList, pages: readonly IssueList[]): Backlog {
    const lists = new Map(backlog.lists);
    const cursors = new Map(backlog.cursors);
    list.sprints.forEach((sprint, i) => {
      lists.set(sprint.number, pages[i]?.items ?? []);
      cursors.set(sprint.number, pages[i]?.nextCursor ?? null);
    });
    return { ...backlog, lists, cursors };
  }

  private show(loaded: Loaded): void {
    this.projectValue.set(loaded.project);
    this.sprintsValue.set(loaded.sprints);
    this.linesValue.set(loaded.lines);
    if (filtersKey(loaded.filters) !== filtersKey(this.shownValue())) {
      this.shownValue.set(loaded.filters);
      this.shownRevisionValue.update((revision) => revision + 1);
      this.stale();
      // Other lists: their first pages only.
      this.extraPages.clear();
    }
    this.showBacklog(loaded);
    this.stateValue.set('ready');
  }

  private showBacklog(backlog: Backlog): void {
    this.epicsValue.set(backlog.epics);
    this.viewValue.set(backlog.epics ? 'grouped' : 'one');
    this.epicsFailedValue.set(this.wanted === 'grouped' && !backlog.epics);
    this.failedValue.set(backlog.failed);
    this.cursorsValue.set(backlog.cursors);
    this.paint(backlog.lists);
  }

  /** Puts `base` (the server's lists) on screen with the moves still on their way applied on top: every change of the lists goes through here (set the cursors first). */
  private paint(base: Lists = this.base): void {
    this.base = base;
    this.listsValue.set(
      this.pending.reduce<Lists>((lists, move) => this.applied(lists, move), base),
    );
  }

  private applied(lists: Lists, move: Move): Lists {
    // A group the page does not hold (a closed fold, one that failed): the rows leave and show when it is read.
    if (isGroup(move.to) && !lists.has(move.to))
      return applyPlace(lists, move.keys, move.to, {}, false, move.parent);
    const complete = !move.keep && (this.cursorsValue().get(move.to) ?? null) === null;
    return applyPlace(lists, move.keys, move.to, move.place, complete, move.parent, move.rows);
  }

  /** Moves an epic among the epics (its group's head dragged between heads, or Alt+Arrow on its fold): the groups at once, then `POST /order` with the epic's key and its place only, after the moves before it. No sprint is sent: an epic planned into a sprint stays there (epics design, question 5). A refusal reads the page again. */
  moveEpic(key: string, place: Pick<Place, 'before' | 'after'>): Promise<PlanOutcome> {
    const epics = this.epicsValue();
    const items = epics?.items ?? [];
    const next = epicMoved(items, { key, place });
    if (!epics || next.every((epic, i) => epic === items[i])) return Promise.resolve({ ok: true });
    this.epicsValue.set({ ...epics, items: next });
    const move = { key, place };
    this.epicMoves.add(move);
    const { run } = this;
    const send = async (): Promise<PlanOutcome> => {
      if (this.run !== run) return DROPPED;
      const result = await this.api.post(
        `/projects/${encodeURIComponent(this.key)}/order`,
        { keys: [key], ...place },
        orderPlacedSchema,
      );
      if (this.run !== run) return DROPPED;
      if (result.ok) {
        this.epicMoves.saved(move);
        return result.data.move ? { ok: true, move: result.data.move } : { ok: true };
      }
      // Refused: no read puts it back; those made since stay on top of what the read brings.
      this.epicMoves.drop(move);
      const reason = orderRefusal(result);
      await this.reload(run);
      return { ok: false, reason };
    };
    const done = this.queue.then(send);
    this.queue = done;
    return trackPending(this.tasks, () => done);
  }

  /** Runs `work` as a pending task, held in `running` until it settles. */
  private during<T>(running: Set<Promise<unknown>>, work: () => Promise<T>): Promise<T> {
    const done = trackPending(this.tasks, work);
    running.add(done);
    const settled = () => running.delete(done);
    done.then(settled, settled);
    return done;
  }

  /** Reads everything again without the loading state, so the page keeps its lists and its focus meanwhile; a page that can no longer be read says missing, one that could not be read keeps what it shows. A page of Show more pressed meanwhile waits for it (`rereads`), so it reads on from the lists this shows; it never waits for one itself, as it may run inside the move queue, which a page pressed during a queued read again waits on (`keepGrown` keeps a page that answers while it reads on). */
  private reload(run: number, draw?: (change: () => void) => Promise<void>): Promise<void> {
    return this.during(this.rereads, async () => {
      ++this.reloading;
      try {
        await this.readAll(run, draw);
      } finally {
        --this.reloading;
      }
    });
  }

  private async readAll(run: number, draw?: (change: () => void) => Promise<void>): Promise<void> {
    const mine = ++this.reloads;
    const filters = this.asked;
    const epicMoves = this.epicMoves.mark();
    const adds = this.adds.mark();
    const loaded = await this.read(this.key, run);
    if (loaded === null || this.run !== run || this.reloads !== mine) return;
    // Another filter was asked for meanwhile: its read is queued after this one, and only its answer is painted.
    if (filtersKey(filters) !== filtersKey(this.asked)) return;
    // The same filter: every list is read on by the pages Show more brought, so they stay (a live read follows the person’s own moves too).
    if (
      typeof loaded !== 'string' &&
      filtersKey(loaded.filters) === filtersKey(this.shownValue())
    ) {
      const counted = await this.readOn(loaded, run);
      if (this.run !== run || this.reloads !== mine) return;
      // With nothing awaited before the paint below (a read again with `draw` waited for Show more), so no page answers in between.
      this.keepGrown(loaded, counted);
    }
    this.refreshingValue.set(false);
    if (loaded === 'missing') this.stateValue.set('missing');
    else if (loaded === 'failed') {
      // The lists and their filter stay; a filter that did not come is said (filters design, "A filter change failed").
      if (filtersKey(this.asked) !== filtersKey(this.shownValue()))
        this.updateFailedValue.set(true);
    } else {
      this.updateFailedValue.set(false);
      if (draw) await draw(() => this.show(this.kept(loaded, epicMoves, adds)));
      else this.show(this.kept(loaded, epicMoves, adds));
    }
  }

  /** What changed here while `loaded` was on its way stays over it (a live read can begin just before): a fold opened meanwhile keeps the rows it read, which this read left out as closed; a row added (`keepAdds`, after those, whose rows stay on screen); the epics moved here that this read cannot hold yet (on their way, or saved since it began) are put on top of its order, which the move's own nudge reads again. */
  private kept(loaded: Loaded, epicMoves: number, adds: number): Loaded {
    const { epics } = loaded;
    if (filtersKey(loaded.filters) !== filtersKey(this.shownValue())) return loaded;
    const lists = new Map(loaded.lists);
    const cursors = new Map(loaded.cursors);
    const groups = new Set<ListId>([...(epics?.items.map(groupOf) ?? []), NO_EPIC]);
    if (epics)
      for (const [id, rows] of this.base)
        if (
          isGroup(id) &&
          groups.has(id) &&
          !lists.has(id) &&
          !loaded.failed.has(id) &&
          !this.closed.has(id)
        ) {
          lists.set(id, [...rows]);
          cursors.set(id, this.cursorsValue().get(id) ?? null);
        }
    this.keepAdds(lists, cursors, this.adds.after(adds));
    if (!epics) return { ...loaded, lists, cursors };
    const items = this.epicMoves.since(epicMoves).reduce(epicMoved, epics.items);
    return { ...loaded, lists, cursors, epics: { ...epics, items } };
  }

  /** The rows added here that `lists` (a read's answer) cannot hold yet (`adds`, from `this.adds.after`) and that neither it nor `elsewhere` (the rows of the lists it leaves on screen as they are) holds, put back once each where the screen shows them (after the row they follow there, first when they lead; at the bottom of a list the screen does not show them in, as `add` put them): only a list the answer reads to its end. Which list is known as the answer comes (minors 160): the one the screen shows the row in, when the answer holds that list (the person moved it there meanwhile; a pane that gave it another epic leaves it where it stands until the pane closes, issue preview design); in the backlog's part of a list the answer does not hold, the row's own list in the answer's view (a switch of view was read meanwhile); a row the screen does not show only when the screen holds no such list yet (a read of it was on its way), since a list shown without it took the server's word. A row moved into a group the page does not hold (`away`) stays out. */
  private keepAdds(
    lists: Map<ListId, IssueListItem[]>,
    cursors: ReadonlyMap<ListId, string | null>,
    adds: readonly IssueListItem[],
    elsewhere: readonly IssueListItem[] = [],
  ): void {
    const held = new Set([...lists.values(), elsewhere].flat().map((item) => item.id));
    for (const added of adds) {
      if (held.has(added.id) || this.away.has(added.key)) continue;
      const shown = [...this.base].find(([, rows]) => rows.some((row) => row.id === added.id));
      const row = shown?.[1].find((each) => each.id === added.id) ?? added;
      const own: ListId = lists.has('backlog') ? 'backlog' : groupOf(row.parent);
      const on = shown?.[0];
      const list =
        on === undefined
          ? this.base.has(own)
            ? null
            : own
          : lists.has(on)
            ? on
            : inBacklog(on)
              ? own
              : null;
      const rows = list === null ? undefined : lists.get(list);
      if (list === null || !rows || (cursors.get(list) ?? null) !== null) continue;
      // Where the person dropped it (review I3): after the row it follows on screen, first when it leads there.
      const there = list === on ? (shown?.[1] ?? []) : [];
      const at = there.findIndex((each) => each.id === added.id);
      const before = at > 0 ? rows.findIndex((each) => each.id === there[at - 1]?.id) : -1;
      const place = at === 0 ? 0 : before < 0 ? rows.length : before + 1;
      lists.set(list, [...rows.slice(0, place), row, ...rows.slice(place)]);
      held.add(added.id);
    }
  }

  /** Reads each list of `loaded` on by the pages Show more brought it; a page that fails leaves that list at what came. Answers the pages it counted for each list. */
  private async readOn(loaded: Loaded, run: number): Promise<Map<ListId, number>> {
    const counted = new Map<ListId, number>();
    await Promise.all(
      [...loaded.lists].map(async ([id, first]) => {
        const pages = this.extraPages.get(id) ?? 0;
        counted.set(id, pages);
        let rows = first;
        let cursor = loaded.cursors.get(id) ?? null;
        for (let read = 0; cursor !== null && read < pages; read++) {
          const page: ApiResult<IssueList> = await this.api.get(
            `${this.listPath(this.key, id, loaded.filters, GROUP_MORE)}&cursor=${encodeURIComponent(cursor)}`,
            issueListSchema,
          );
          if (this.run !== run || !page.ok) break;
          const ids = new Set(rows.map((item) => item.id));
          rows = [...rows, ...page.data.items.filter((item) => !ids.has(item.id))];
          cursor = page.data.nextCursor;
        }
        loaded.lists.set(id, rows);
        loaded.cursors.set(id, cursor);
      }),
    );
    return counted;
  }

  /** A list a page of Show more grew while `readOn` read (one on its way when the read began) keeps what it shows, that page with it, so the pages counted are the pages shown; a row another list of `loaded` holds leaves it (moved meanwhile). */
  private keepGrown(loaded: Loaded, counted: ReadonlyMap<ListId, number>): void {
    for (const [id, pages] of counted) {
      const shown = this.base.get(id);
      if (!shown || (this.extraPages.get(id) ?? 0) === pages) continue;
      const elsewhere = new Set(
        [...loaded.lists].flatMap(([other, rows]) =>
          other === id ? [] : rows.map((row) => row.id),
        ),
      );
      loaded.lists.set(
        id,
        shown.filter((row) => !elsewhere.has(row.id)),
      );
      loaded.cursors.set(id, this.cursorsValue().get(id) ?? null);
    }
  }

  /** Every list's first page again, for the sprints given (after an early end moved issues). A page of Show more pressed meanwhile waits for it, as for `reload`; one already on its way is dropped once these show (`more`). */
  private readLists(key: string, list: SprintList, run: number): Promise<void> {
    return this.during(this.rereads, async () => {
      const { generation } = this;
      const adds = this.adds.mark();
      const [backlog, pages] = await Promise.all([
        this.readBacklog(key, this.shownValue()),
        this.sprintPages(key, list, this.shownValue()),
      ]);
      if (this.run !== run) return;
      // Lists with another filter were painted meanwhile: these pages are not theirs, so everything is read again.
      if (this.generation !== generation) return this.reload(run);
      if (!backlog.ok || pages === null) return;
      // First pages only: a later read again reads none of the pages Show more brought before.
      this.extraPages.clear();
      const lists = this.listsOf(backlog.data, list, pages);
      this.keepAdds(lists.lists, lists.cursors, this.adds.after(adds));
      this.showBacklog(lists);
    });
  }

  /** The lists for the sprints given: those already shown kept, a new sprint's first page read, an ended sprint's dropped. */
  private async syncLists(key: string, list: SprintList, run: number): Promise<void> {
    const { generation } = this;
    const fresh = list.sprints.filter((sprint) => !this.base.has(sprint.number));
    const pages = await Promise.all(
      fresh.map((sprint) =>
        sprint.state === 'active'
          ? Promise.resolve({ ok: true as const, data: FOLDED })
          : this.api.get(this.listPath(key, sprint.number, this.shownValue()), issueListSchema),
      ),
    );
    if (this.run !== run) return;
    // A new sprint's page read with a filter no longer shown: everything is read again, so the sprint has its list.
    if (this.generation !== generation) return this.reload(run);
    const now = this.base;
    const cursors = this.cursorsValue();
    // The backlog's lists as they are (One list's, or the groups).
    const lists = new Map<ListId, readonly IssueListItem[]>(
      [...now].filter(([id]) => inBacklog(id)),
    );
    const nextCursors = new Map<ListId, string | null>(
      [...cursors].filter(([id]) => inBacklog(id)),
    );
    for (const sprint of list.sprints) {
      const page = pages[fresh.indexOf(sprint)];
      lists.set(sprint.number, page?.ok ? page.data.items : (now.get(sprint.number) ?? []));
      nextCursors.set(
        sprint.number,
        page?.ok ? page.data.nextCursor : (cursors.get(sprint.number) ?? null),
      );
    }
    this.cursorsValue.set(nextCursors);
    this.paint(lists);
  }

  private readSprints(run: number): Promise<void> {
    const mine = ++this.sprintReads;
    const { key } = this;
    return trackPending(this.tasks, async () => {
      const list = await this.api.get(
        `/projects/${encodeURIComponent(key)}/sprints`,
        sprintListSchema,
      );
      if (this.run === run && this.sprintReads === mine && list.ok)
        this.sprintsValue.set(list.data);
    });
  }

  /** Keeps the project it had when the new answer does not come. */
  private async readProject(key: string, run: number): Promise<void> {
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.projectValue.set(project.data);
  }

  /** The backlog in its own page size (the API's default), a sprint's list in one page of a hundred, a group by its epic (or `none`) 20 at a time, "No epic" 50, or `limit`; each with `filters` in the address's key order (filters design, "What the API answers"), a group with its own epic and never the filter's (repeated epics are OR on the server). */
  private listPath(key: string, id: ListId, filters: Filters, limit?: number): string {
    const base = `/projects/${encodeURIComponent(key)}/issues`;
    if (id === 'backlog') return `${base}?sprint=backlog${andPairs(filterPairs(filters))}`;
    if (typeof id === 'number')
      return `${base}?sprint=${id}${andPairs(filterPairs(filters))}&limit=${SPRINT_PAGE}`;
    const epic = id === NO_EPIC ? 'none' : id.slice('epic:'.length);
    const size = limit ?? (id === NO_EPIC ? GROUP_MORE : GROUP_PAGE);
    const rest = andPairs(filterPairs({ ...filters, epic: [] }));
    return `${base}?sprint=backlog&epic=${encodeURIComponent(epic)}${rest}&limit=${size}`;
  }

  /** The epics list, with the Epic filter's keys: only those epics answer (filters design, "One change to the epics list"); never the other keys, so the text never matches an epic's own name. */
  private epicsPath(key: string, limit: number, filters: Filters, cursor?: string): string {
    const epics = andPairs(filters.epic.map((epic): [string, string] => ['epic', epic]));
    const after = cursor === undefined ? '' : `&cursor=${encodeURIComponent(cursor)}`;
    return `/projects/${encodeURIComponent(key)}/epics?limit=${limit}${epics}${after}`;
  }

  /** The next twenty epics and their open groups' first pages ("Show more epics"): true when they came, false when they could not be loaded, null when nothing was asked. */
  moreEpics(): Promise<boolean | null> {
    const cursor = this.epicsValue()?.nextCursor ?? null;
    if (cursor === null || this.loadingEpics) return Promise.resolve(null);
    const { key, run, generation } = this;
    const filters = this.shownValue();
    this.loadingEpics = true;
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(
          this.epicsPath(key, EPICS_PAGE, filters, cursor),
          epicListSchema,
        );
        if (this.run !== run || this.generation !== generation) return null;
        if (!page.ok) return false;
        const known = new Set(this.epicsValue()?.items.map((epic) => epic.key));
        const fresh = page.data.items.filter((epic) => !known.has(epic.key));
        this.epicsValue.update((epics) => ({
          items: [...(epics?.items ?? []), ...fresh],
          nextCursor: page.data.nextCursor,
        }));
        const adds = this.adds.mark();
        const groups = await this.readGroups(key, fresh.map(groupOf), filters);
        if (this.run !== run || this.generation !== generation) return null;
        ++this.epicsPages;
        this.merge(groups, adds);
        return true;
      } finally {
        if (this.run === run && this.generation === generation) this.loadingEpics = false;
      }
    });
  }

  /** A fold closed: its rows stay, and nothing is read for it until it opens again. */
  fold(id: GroupId): void {
    this.closed.add(id);
  }

  /** A fold opened: its first page is read unless the group already has its rows (null) and no reload is on its way, which began while it was closed: it reads nothing for it and keeps the rows it had, from before it closed. */
  unfold(id: GroupId): Promise<boolean | null> {
    this.closed.delete(id);
    return this.base.has(id) && this.reloading === 0 ? Promise.resolve(null) : this.retry(id);
  }

  /** A group's first page again ("This group did not load." and Try again): true when it came. */
  retry(id: GroupId): Promise<boolean> {
    const { key, run, generation } = this;
    const adds = this.adds.mark();
    return trackPending(this.tasks, async () => {
      const groups = await this.readGroups(key, [id], this.shownValue());
      if (this.run !== run || this.generation !== generation) return false;
      this.extraPages.delete(id);
      this.merge(groups, adds);
      return !groups.failed.has(id);
    });
  }

  /** Groups read on their own put beside the lists shown, with the rows added here since `adds` (the read's mark) that they cannot hold yet. */
  private merge(
    { lists, cursors, failed }: Pick<Backlog, 'lists' | 'cursors' | 'failed'>,
    adds: number,
  ): void {
    // A row the lists not read hold (moved there meanwhile, or added there) is not put back here too.
    const elsewhere = [...this.base].flatMap(([id, rows]) => (lists.has(id) ? [] : rows));
    this.keepAdds(lists, cursors, this.adds.after(adds), elsewhere);
    this.failedValue.update((now) => {
      const next = new Set([...now].filter((id) => !lists.has(id)));
      failed.forEach((id) => next.add(id));
      return next;
    });
    this.cursorsValue.update((now) => new Map([...now, ...cursors]));
    this.paint(new Map([...this.base, ...lists]));
  }

  /** A join that kept its place (epics design, "Moves, one rule"): a list row carries no rank, so the joined group's loaded rows are read again from the top (one more when it had them all) and the answer shows the rows where the server puts them, or not yet. A closed or failed group reads nothing. */
  private async readBack(to: ListId, joined: number, run: number): Promise<void> {
    if (!isGroup(to) || !this.base.has(to)) return;
    if (this.closed.has(to)) {
      // Closed after its rows came: they are forgotten, so opening it reads it again with the row where it now is.
      const lists = new Map(this.base);
      lists.delete(to);
      this.extraPages.delete(to);
      this.cursorsValue.update((now) => {
        const next = new Map(now);
        next.delete(to);
        return next;
      });
      this.paint(lists);
      return;
    }
    const shown = this.base.get(to)?.length ?? 0;
    const complete = (this.cursorsValue().get(to) ?? null) === null;
    const limit = Math.min(READ_BACK_MAX, Math.max(1, shown + (complete ? joined : 0)));
    const { generation } = this;
    const adds = this.adds.mark();
    const page = await this.api.get(
      this.listPath(this.key, to, this.shownValue(), limit),
      issueListSchema,
    );
    if (this.run !== run || this.generation !== generation || !page.ok) return;
    const show = () =>
      this.merge(
        {
          lists: new Map([[to, page.data.items]]),
          cursors: new Map([[to, page.data.nextCursor]]),
          failed: new Set(),
        },
        adds,
      );
    if (this.slide) await this.slide(show, [to]);
    else show();
  }

  /** The epic of a group as its tag names it: null for "No epic", undefined for one the page does not hold. */
  private epicOf(id: GroupId): EpicRef | null | undefined {
    if (id === NO_EPIC) return null;
    const epic = this.epicsValue()?.items.find((each) => groupOf(each) === id);
    return epic && { key: epic.key, title: epic.title, color: epic.color };
  }

  /** The counts of the epics the rows left and joined, by each row's status category, after the server agreed (epics design: corrected by the epics' next read). */
  private recount(rows: readonly IssueListItem[], parent: EpicRef | null): void {
    const moved = rows.filter((row) => !sameEpic(row.parent, parent));
    if (!moved.length) return;
    this.epicsValue.update(
      (epics) =>
        epics && {
          ...epics,
          items: epics.items.map((epic) => {
            const children = { ...epic.children };
            for (const row of moved) {
              const counted = COUNTED[row.status.category];
              if (row.parent?.key === epic.key) children[counted] -= 1;
              if (parent?.key === epic.key) children[counted] += 1;
            }
            return { ...epic, children };
          }),
        },
    );
  }
}
