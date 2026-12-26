import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  type Issue,
  boardMovedSchema,
  boardSchema,
  placedIssuesSchema,
  projectDetailSchema,
  sprintListSchema,
  type Board,
  type BoardCard,
  type BoardScope,
  type ForYouItem,
  type Place,
  type ProjectDetail,
  type Status,
  undoneSchema,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';
import { OwnChanges } from '../live/own-changes';
import { ForYouClient } from '../session/for-you.client';
import { SessionStore } from '../session/session.store';
import { cardsIn, lanesOf, moveOnBoard } from './board';
import { BoardVisits } from './board-visits';
import { FilterChoices } from './filter-choices';
import { filterPairs, filtersKey, hasFilters, type Filters } from './filters';
import { listItemOf } from './issue-list.store';
import { orderRefusal, samePlace, undoReason, type UndoReason } from './placement';

type State = 'loading' | 'ready' | 'missing' | 'failed';
/** A live read: no "Updating…", and a hook just before the answer is painted. */
interface Quiet {
  beforeShow: () => void;
}

/** What a load asks for: the scope from the address (null: the API chooses) and the filters. */
export interface BoardLoad {
  scope: BoardScope | null;
  filters: Filters;
}
/** One query, by its scope and the filters' key: a change away and back (A, B, then A again) asks for the same board in another object (minors line 162). */
const sameLoad = (a: BoardLoad | null, b: BoardLoad | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.scope === b.scope &&
    filtersKey(a.filters) === filtersKey(b.filters));
/** Why a move did not land (plan decision 26): somebody moved the card meanwhile, the workflow refused it, its neighbour moved, the person may no longer move cards (or see the project), the project was archived, the server did not answer, or the move was given up because the page moved on or the move before it was refused. */
export type MoveReason =
  'changed' | 'not_allowed' | 'anchor' | 'forbidden' | 'archived' | 'not_saved' | 'dropped';
/** `undone`: the other cards whose moves waited behind a refused one and were taken off the screen with it, so the page can say so. `move`: the request that wrote the move, as its answer named it (what a drop's Undo sends back); absent when nothing was written. */
export type Outcome<R extends string> =
  | { ok: true; move?: string }
  | { ok: false; reason: R | 'dropped'; undone?: string[]; sprint?: string; epic?: string };
export type MoveOutcome = Outcome<MoveReason>;
/** `sprint`: with `sprint_ended`, the server's sentence naming the sprint ("Sprint 14 has ended."), with `sprints_off` the one saying the project no longer uses sprints; `epic`: with `epic_gone`, the one naming the epic. */
export type UndoOutcome = Outcome<UndoReason>;

/** A move shown before its answer: to a status and a place, or back to the backlog (`to` null). `epoch` is the refusal count when it was made. */
interface Move {
  key: string;
  to: Status | null;
  place: Place;
  extra: { resolution?: string; note?: string; version?: number };
  epoch: number;
  /** Where the card shows among the open cards when it comes back from the panel (an Undo): after this card, null first. Shown only: nothing of it is sent. */
  after?: string | null;
}

/** A read that came: the project, the board of the pages read, the query it answers and how many pages it holds. */
interface Shown {
  project: ProjectDetail;
  board: Board;
  query: BoardLoad | null;
  pages: number;
  /** Where the read began among the saved moves (`OwnChanges.mark`): a move saved after it is not in this answer yet. */
  since: number;
  /** The person's foot lines on this board, read with it. */
  lines: ReadonlyMap<string, ForYouItem>;
}
type Read = Shown | 'missing' | 'failed';
/** A move the server agreed to, with its answer; `from`: the status it left, for a move out of Done (`carried`). */
interface Saved {
  move: Move;
  answer: Partial<BoardCard>;
  from?: string;
}

const DROPPED = { ok: false, reason: 'dropped' } as const;
/** An Undo of a drop that wrote nothing: nothing is sent, and the board is read again. */
const NOTHING_WRITTEN = {
  ok: false,
  status: 0,
  error: { statusCode: 0, code: 'nothing_written', message: '' },
} as const;
/** The visit's stamp answers 204, with no body. */
const NO_BODY: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

const LANES_KEY = 'wilco.board-lanes:';

/** The open lanes a project's board last drew for this person in this browser (`wilco.board-lanes:<person>:<key>`, forgotten at sign-out), 0 when none is known or storage is blocked. */
function lanesSeen(key: string): number {
  try {
    const kept = Number(localStorage.getItem(key));
    return Number.isInteger(kept) && kept > 0 ? kept : 0;
  } catch {
    return 0;
  }
}

/** Why the board's move route refused (plan decision 26). */
function moveRefusal(result: { status: number; error: { code: string } }): MoveReason {
  const { code } = result.error;
  if (code === 'project_archived') return 'archived';
  if (code === 'status_changed') return 'changed';
  if (code === 'transition_not_allowed') return 'not_allowed';
  if (code === 'validation_failed') return 'anchor';
  if (result.status === 403 || result.status === 404) return 'forbidden';
  return 'not_saved';
}

/** A first visit shows no marks (plan decision 18): the server's marks against its new stamp are not news to this person. */
const unmarked = (board: Board): Board => ({
  ...board,
  cards: board.cards.map((card) => (card.changed ? { ...card, changed: false } : card)),
  done: board.done.map((card) => (card.changed ? { ...card, changed: false } : card)),
});

/** One project's board (plan decision 27): the project and the board's answer, the cards in the one order with the next page's cursor, the panel of the first page. Provided by the page; it shows no toast and navigates nowhere (design system 7.2): every command answers an outcome. As part A's `BacklogStore`, moves show at once and leave one after another; the board on screen is always the server's last answer with the moves still on their way applied on top, and a refused move takes itself and the moves waiting behind it off the screen and reads the board again (not a move that was only not saved). Reloads wait while the page holds them (`hold`). The visit (`since`) is held per page entry from `BoardVisits`, sent on every later read and stamped once per entry, once the whole board was shown. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class BoardStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly visits = inject(BoardVisits);
  private readonly session = inject(SessionStore);
  private readonly forYou = inject(ForYouClient);
  private readonly choices = new FilterChoices();
  private readonly projectValue = signal<ProjectDetail | null>(null);
  private readonly boardValue = signal<Board | null>(null);
  private readonly stateValue = signal<State>('loading');
  private readonly sinceValue = signal<string | null>(null);
  private readonly shownValue = signal<BoardLoad | null>(null);
  private readonly refreshingValue = signal(false);
  private readonly lanesValue = signal(0);
  private readonly openStatusesValue = signal<readonly Status[]>([]);
  private readonly returningValue = signal(false);
  readonly project = this.projectValue.asReadonly();
  /** `cards` grows with `more()`; `done` comes with the first page. */
  readonly board = this.boardValue.asReadonly();
  readonly state = this.stateValue.asReadonly();
  /** The visit this page entry compares with; while null (a first visit), no card is shown as changed. */
  readonly since = this.sinceValue.asReadonly();
  /** The query of the cards on screen: the last answer's, not the address's while a change is on its way or after one failed. */
  readonly shown = this.shownValue.asReadonly();
  /** A reload is on its way: the cards shown are the last answer's until it comes. */
  readonly refreshing = this.refreshingValue.asReadonly();
  /** How many open lanes the board will draw, known before the board's answer so the skeleton stands as the board will (its Done column folded or open): the project's answer, which usually lands first, else the count this project last drew in this browser; 0 while neither is known. */
  readonly openLanes = this.lanesValue.asReadonly();
  /** The open lanes' statuses, known before the board's answer from the project's (the lane switcher the skeleton draws names them, so its row stands as the board's will); empty while only the count this browser kept is known. */
  readonly openStatuses = this.openStatusesValue.asReadonly();
  private readonly runsSprintsValue = signal(false);
  /** The project runs sprints (the board's `runsSprints`: one open or ended), read beside the project below 640 px only, where the board's scope switch takes a line of its own: the skeleton draws that line before the board comes. False while not known. */
  readonly runsSprints = this.runsSprintsValue.asReadonly();
  /** The board will draw the since-line (a visit to compare with), known before its answer so the skeleton holds its room: the visit this app session holds, else whether this browser drew this project's board before (its visit is on the server since then). */
  readonly returning = this.returningValue.asReadonly();
  private readonly linesValue = signal<ReadonlyMap<string, ForYouItem>>(new Map());
  /** What needs the person on this board's cards (For you design, "The foot line on the work"), keyed by issue, read with the board each time it is read, an issue opened since in place (`ForYouClient.current`); empty when that read failed. */
  readonly lines = computed(() => this.forYou.current(this.linesValue()));
  /** For the filter bar's menus. */
  readonly people = this.choices.people.asReadonly();
  readonly labels = this.choices.labels.asReadonly();
  readonly epics = this.choices.epics;
  readonly epicsComplete = this.choices.epicsComplete.asReadonly();
  /** The board as the server last answered it, with the moves it agreed to; the screen adds `pending` on top (`paint`). */
  private base: Board | null = null;
  private pending: Move[] = [];
  private key = '';
  /** What the board asks for: the last query given, which `shown` catches up with when its answer comes. */
  private query: BoardLoad | null = null;
  /** The pages of cards on screen (the first and those `more` brought): a reload of the same query reads them all again. */
  private pages = 1;
  /** Counts loads (page entries and other projects): an answer for an older one is dropped. */
  private run = 0;
  /** Counts the board's reads (a load or a reload): a page of `more` or a reload answering after a newer read began is dropped. */
  private list = 0;
  /** The newest of those reads whose board was shown: a reload that waited for a newer read never paints its older board over that one's. */
  private shownRead = 0;
  /** Counts refused moves: a move still waiting behind a refused one is given up. */
  private epoch = 0;
  private queue: Promise<unknown> = Promise.resolve();
  /** Holds on reloads (`hold`), and the one reload owed when the last is let go. */
  private holds = 0;
  private owed: {
    promise: Promise<boolean | null>;
    resolve: (done: boolean | null) => void;
    /** Only live reads asked for it: it stays quiet, its hook run before the paint. */
    quiet: Quiet | undefined;
  } | null = null;
  private loadingMore = false;
  /** The newest reload on its way: one it took over from answers with it, so a refusal's "The board was loaded again" waits for the board that is shown. */
  private newest: Promise<boolean | null> | null = null;
  /** A page of Show more on its way, which a live read waits for. */
  private moreRun: Promise<void> | null = null;
  /** The page entry's first load on its way, which a live read waits for. */
  private loading: Promise<void> | null = null;
  /** This entry's visit was stamped. */
  private stamped = false;
  /** When this entry's first board was read: the stamp's time, however late it is sent (plan decision 18). */
  private readAt: string | null = null;
  /** The moves the server agreed to, each with its answer, until a read that began after it is shown: a read that began before a move was saved does not hold it yet, and the move is put on top of it (a reload racing a move never shows the card back where it was). */
  private own = new OwnChanges<Saved>();
  /** The newest saves the next read replays on top of its answer although it begins after them (a move out of Done, which asks for that read), and only while that answer still shows the card in the status it left (`from`): a newer status in it is somebody else's later move. */
  private carried = 0;

  /** A new page entry (plan decision 18): the visit from `BoardVisits`, else the answer's `lastVisit`, then remembered; the visit is stamped with the first answer's `readAt` once the whole board was shown (`stampOnceWhole`). */
  load(key: string, query: BoardLoad): Promise<void> {
    const run = ++this.run;
    ++this.list;
    this.key = key;
    this.query = query;
    this.pages = 1;
    this.pending = [];
    this.own = new OwnChanges();
    this.loadingMore = false;
    this.refreshingValue.set(false);
    this.shownValue.set(null);
    this.stamped = false;
    this.readAt = null;
    this.choices.use(key);
    this.lanesValue.set(lanesSeen(this.lanesKey()));
    this.openStatusesValue.set([]);
    this.runsSprintsValue.set(false);
    if (typeof matchMedia === 'function' && matchMedia('(width < 640px)').matches)
      void this.api
        .get(`/projects/${encodeURIComponent(key)}/sprints`, sprintListSchema)
        .then((answer) => {
          if (this.run === run && answer.ok)
            this.runsSprintsValue.set(answer.data.sprints.length > 0 || !!answer.data.lastEnded);
        });
    const held = this.visits.since(key);
    this.sinceValue.set(held ?? null);
    this.returningValue.set(held === undefined ? this.lanesValue() > 0 : held !== null);
    this.stateValue.set('loading');
    const loading = trackPending(this.tasks, async () => {
      const loaded = await this.read(run, query, 1);
      if (loaded === null) return;
      if (typeof loaded === 'string') {
        this.stateValue.set(loaded);
        return;
      }
      if (held === undefined) {
        this.visits.remember(key, loaded.board.lastVisit);
        this.sinceValue.set(this.visits.since(key) ?? null);
      }
      this.readAt = loaded.board.readAt;
      this.show(loaded);
    });
    this.loading = loading;
    return loading;
  }

  /** The same entry again (a refusal, a return to the tab, or with `query` a scope or filter change): the visit kept and sent, the board kept on screen until the answer replaces it. The same query reads again every page on screen, so the cards Show more brought stay; another query reads its first page. True when the answer replaced the board, false when it could not be read (the board stays, and `shown` with it), null when a new load took over or the project can no longer be read (the state says missing). A newer reload that took over answers for it. */
  reload(query?: BoardLoad, quiet?: Quiet): Promise<boolean | null> {
    if (query) this.query = query;
    if (this.holds > 0) {
      // Held (the move panel is open or a drag runs: plan decision 27): read once when let go, with the last query asked for.
      if (!this.owed) {
        let resolve: (done: boolean | null) => void = () => undefined;
        const promise = new Promise<boolean | null>((done) => (resolve = done));
        this.owed = { promise, resolve, quiet };
      } else if (!quiet) this.owed.quiet = undefined;
      return this.owed.promise;
    }
    const asked = this.query;
    const pages = asked !== null && sameLoad(asked, this.shownValue()) ? this.pages : 1;
    const { run } = this;
    const mine = ++this.list;
    // A page of `more` still on its way is for the board this read replaces.
    this.loadingMore = false;
    // A live read says nothing while it reads (live updates design, decision 9).
    if (!quiet) this.refreshingValue.set(true);
    const reading: Promise<boolean | null> = trackPending(this.tasks, async () => {
      const loaded = await this.read(run, asked, pages);
      // A newer reload of the same entry took over (a live read beside a refusal's): a loud one answers with it. A quiet live read a scope or filter change took over says nothing, or the page would compare its cards with the new query's and tag them as just changed.
      let overtaken = false;
      if (
        !quiet &&
        this.run === run &&
        this.list !== mine &&
        this.newest &&
        this.newest !== reading
      ) {
        let newest = this.newest;
        let theirs = await newest;
        // A third read began meanwhile: the read awaited answers null for it (a quiet one taken over) or its own failure, so the newest is awaited in turn.
        while (this.newest !== newest && this.run === run) {
          newest = this.newest;
          theirs = await newest;
        }
        // The read that took over could not read: this one's own board is shown in its place, so a refusal never says the board did not load when it did. Not when the query changed meanwhile (a change away and back is the same query): that read's failure is the answer.
        if (theirs !== false || this.run !== run || !sameLoad(this.query, asked)) return theirs;
        if (loaded === null) return theirs;
        // A newer read's board was shown meanwhile (the one awaited, or a live read before it): this older one is not painted over it.
        if (this.shownRead > mine) return true;
        overtaken = true;
      }
      if (loaded === null || (this.list !== mine && !overtaken)) return null;
      this.refreshingValue.set(false);
      if (loaded === 'missing') {
        this.stateValue.set('missing');
        return null;
      }
      if (loaded === 'failed') return false;
      quiet?.beforeShow();
      this.show(loaded);
      this.shownRead = Math.max(this.shownRead, mine);
      return true;
    });
    this.newest = reading;
    return reading;
  }

  /** A live read (live updates design, decision 9): quiet (no "Updating…"), after the first load and a page of Show more on their way (a nudge during the first load is read once it answered, as the load may have begun before the change), every page on screen; held like any reload (a drag, the move panel) and read once when let go. `beforeShow` runs just before the answer is painted, so the page can measure where the cards stood. */
  async live(beforeShow: () => void = () => undefined): Promise<boolean | null> {
    for (let first = this.loading; first && this.stateValue() === 'loading'; first = this.loading) {
      await first;
      if (first === this.loading) break;
    }
    while (this.moreRun) await this.moreRun;
    if (this.stateValue() !== 'ready') return null;
    return this.reload(undefined, { beforeShow });
  }

  /** Holds every reload until the function it answers is called (once; later calls do nothing): a refusal's, a return to the tab's, a query change's. The board under an open move panel or a running drag is never replaced (plan decision 27); the last hold let go reads it once if a reload was asked for meanwhile. */
  hold(): () => void {
    ++this.holds;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      if (--this.holds > 0 || !this.owed) return;
      const { resolve, quiet } = this.owed;
      this.owed = null;
      void this.reload(undefined, quiet).then(resolve);
    };
  }

  /** The next page of cards: true when it came, false when it could not be loaded (the cards stay), null when nothing was asked (no more, one on its way) or the page moved on. */
  more(): Promise<boolean | null> {
    const cursor = this.base?.nextCursor ?? null;
    if (cursor === null || this.loadingMore || this.refreshingValue()) return Promise.resolve(null);
    const { run, list } = this;
    // The next page of the cards on screen: their query, never one whose reload failed.
    const query = this.shownValue();
    this.loadingMore = true;
    const asked = trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(this.boardPath(query, cursor), boardSchema);
        if (this.run !== run || this.list !== list || !this.base) return null;
        if (!page.ok) return false;
        // A card the board already shows is not repeated: one moved meanwhile, or a page that overlaps the last.
        const shown = new Set([...this.base.cards, ...this.base.done].map((card) => card.id));
        const fresh = this.marked(page.data).cards.filter((card) => !shown.has(card.id));
        this.paint({
          ...this.base,
          cards: [...this.base.cards, ...fresh],
          nextCursor: page.data.nextCursor,
        });
        ++this.pages;
        this.stampOnceWhole();
        return true;
      } finally {
        if (this.run === run && this.list === list) this.loadingMore = false;
      }
    });
    const done = asked.then(
      () => undefined,
      () => undefined,
    );
    this.moreRun = done;
    void done.then(() => {
      if (this.moreRun === done) this.moreRun = null;
    });
    return asked;
  }

  /** Moves a card to `to` at `place` (one neighbour, or none: it lands where its rank sorts): at once on screen, then sent after the moves before it, from the status the card shows then. Nothing is sent for a card already there. `after`: where a card coming back from the panel shows until the next load (`moveOnBoard`). */
  move(
    key: string,
    to: Status,
    place: Place,
    extra: { resolution?: string; note?: string; version?: number } = {},
    after?: string | null,
  ): Promise<MoveOutcome> {
    const board = this.boardValue();
    const card = board && [...board.cards, ...board.done].find((each) => each.key === key);
    if (!board || !card) return Promise.resolve(DROPPED);
    const anchored = place.before !== undefined || place.after !== undefined;
    if (
      card.status.id === to.id &&
      (!anchored || samePlace(cardsIn([...board.cards, ...board.done], to.id), [key], place))
    )
      return Promise.resolve({ ok: true });
    const body = {
      key,
      fromStatusId: card.status.id,
      toStatusId: to.id,
      ...(place.before !== undefined ? { before: place.before } : {}),
      ...(place.after !== undefined ? { after: place.after } : {}),
      ...extra,
    };
    return this.enqueue(
      { key, to, place, extra, epoch: this.epoch, ...(after !== undefined ? { after } : {}) },
      () =>
        this.api.post(
          `/projects/${encodeURIComponent(this.key)}/board/move`,
          body,
          boardMovedSchema,
        ),
      ({ key, status, resolution, lastChange }) => ({ key, status, resolution, lastChange }),
      (answer) => answer.move,
    );
  }

  /** Undo of a drop (undo design): the card goes back on screen at once (to `to`, after the card `after` of its list, with the resolution it had), then `POST /undo` names the drop's own request, read from `drop`'s outcome when it is sent, after the drop (the queue): an Undo pressed before the drop's answer still names it. Nothing but the key and that name is sent, so the server writes only what the drop wrote, back. A drop that wrote nothing (`move` absent) sends nothing and reads the board again. */
  undo(
    key: string,
    to: Status,
    drop: Promise<{ ok: boolean; move?: string }>,
    shown: { resolution: string | null; after: string | null },
  ): Promise<UndoOutcome> {
    return this.enqueue(
      {
        key,
        to,
        place: {},
        extra: shown.resolution === null ? {} : { resolution: shown.resolution },
        epoch: this.epoch,
        after: shown.after,
      },
      async () => {
        const { move } = await drop;
        return move === undefined
          ? NOTHING_WRITTEN
          : this.api.post(
              `/projects/${encodeURIComponent(this.key)}/undo`,
              { key, move },
              undoneSchema,
            );
      },
      ({ key, status, resolution, lastChange }) => ({ key, status, resolution, lastChange }),
      () => undefined,
      undoReason,
    );
  }

  /** "Back to the backlog" on the Scrum view (plan decision 16): part A's order route with no sprint; the card leaves the board. */
  toBacklog(key: string): Promise<MoveOutcome> {
    return this.enqueue(
      { key, to: null, place: {}, extra: {}, epoch: this.epoch },
      () =>
        this.api.post(
          `/projects/${encodeURIComponent(this.key)}/order`,
          { keys: [key], sprint: null },
          placedIssuesSchema,
        ),
      // The card left the board: nothing of it to patch.
      () => ({}),
    );
  }

  /** The card of `issue` as the server answered a change made in the preview (issue preview design, call 41): its fields as the issue has them, into the lane of its status when that changed, off the board when its sprint left the board's sprint; its marks, ticks, stuck and blockers stay the board's. A card not on the board is left out. */
  patch(issue: Issue): void {
    const base = this.base;
    const card = base && [...base.cards, ...base.done].find((each) => each.key === issue.key);
    if (!base || !card) return;
    if (
      base.scope === 'sprint' &&
      base.sprint &&
      issue.sprint !== undefined &&
      issue.sprint?.number !== base.sprint.number
    ) {
      this.paint({
        ...base,
        cards: base.cards.filter((each) => each.key !== issue.key),
        done: base.done.filter((each) => each.key !== issue.key),
      });
      return;
    }
    const moved =
      card.status.id === issue.status.id
        ? base
        : moveOnBoard(base, issue.key, issue.status, {}, issue.resolution ?? undefined);
    const done = issue.status.category === 'done';
    const fields = (each: BoardCard): BoardCard =>
      each.key === issue.key
        ? {
            ...each,
            ...listItemOf(issue),
            resolution: issue.resolution,
            ...(done ? { blockedBy: [] } : {}),
          }
        : each;
    this.paint({ ...moved, cards: moved.cards.map(fields), done: moved.done.map(fields) });
  }

  loadPeople(): Promise<void> {
    return this.choices.loadPeople();
  }

  loadLabels(): Promise<void> {
    return this.choices.loadLabels();
  }

  /** The project's epics, once per project (for the epic filter); `text` finds more beyond the first 100. */
  loadEpics(text?: string): Promise<void> {
    return text ? this.choices.searchEpics(text) : this.choices.loadEpics();
  }

  /** `patch` reads what the server answered into the card's fields: its status, resolution and last change; `ref` the move it names; `why` a refusal's reason (a board move's or an order's by default). */
  private enqueue<T, R extends string = MoveReason>(
    move: Move,
    post: () => Promise<ApiResult<T>>,
    patch: (answer: T) => Partial<BoardCard>,
    ref: (answer: T) => string | null | undefined = () => undefined,
    why?: (result: { status: number; error: { code: string; message: string } }) => {
      reason: R;
      sprint?: string;
      epic?: string;
    },
  ): Promise<Outcome<R>> {
    const { run } = this;
    this.pending.push(move);
    this.paint();
    const send = async (): Promise<Outcome<R>> => {
      if (this.run !== run || this.epoch !== move.epoch) return DROPPED;
      const result = await post();
      if (this.run !== run) return DROPPED;
      if (result.ok) {
        // The server agreed: the move is part of what it holds now, with the answer's status, resolution and last change.
        this.pending = this.pending.filter((each) => each !== move);
        const answer = patch(result.data);
        const was =
          this.base &&
          [...this.base.cards, ...this.base.done].find((card) => card.key === move.key);
        // Out of Done (a drag or an Undo): only the server knows which blockers the issue now shows or meets, so the board is read (plan decision 27). That read keeps this move on top of what it answers while the answer still shows the card where it was, as a read racing it would: replaying it is pure, and the card never jumps back if the read is older than the move.
        const outOfDone =
          was?.status.category === 'done' && answer.status && answer.status.category !== 'done';
        this.own.saved({ move, answer, ...(outOfDone ? { from: was.status.id } : {}) });
        this.paint(this.base && this.answered(this.applied(this.base, move), move.key, answer));
        if (outOfDone) {
          this.carried = 1;
          void this.reload();
        }
        const named = ref(result.data);
        return typeof named === 'string' ? { ok: true, move: named } : { ok: true };
      }
      // The moves of other cards that waited behind this one go with it: the outcome names them, so the page can say so.
      let undone: string[] = [];
      if (this.epoch === move.epoch) {
        ++this.epoch;
        const behind = this.pending.filter((each) => each.epoch === move.epoch);
        undone = [...new Set(behind.map((each) => each.key).filter((key) => key !== move.key))];
        this.pending = this.pending.filter((each) => each.epoch !== move.epoch);
        this.paint();
      }
      const { reason, ...more } = why
        ? why(result)
        : { reason: this.moveReason(move, result) as unknown as R };
      // A refusal says the board changed: it is read again (at once, or when the hold on it is let go: the outcome does not wait). A move that was not saved says nothing about the board: it is only rolled back (moves frame 20).
      if (reason !== 'not_saved') {
        const reloaded = this.reload();
        if (this.holds === 0) await reloaded;
      }
      return { ok: false, reason, ...more, ...(undone.length ? { undone } : {}) };
    };
    const done = this.queue.then(send);
    this.queue = done;
    return trackPending(this.tasks, () => done);
  }

  private moveReason(move: Move, result: { status: number; error: { code: string } }): MoveReason {
    const why = move.to !== null ? moveRefusal(result) : orderRefusal(result);
    return why === 'gone' ? 'changed' : why;
  }

  /** The project and `pages` pages of the board for `query`, as one board (a card two pages hold is shown once); a string for a missing or failed page (a refusal to read is missing: plan decision 29 answers it as a 404), null when a newer load took over. */
  private async read(run: number, query: BoardLoad | null, pages: number): Promise<Read | null> {
    const since = this.own.mark() - this.carried;
    this.carried = 0;
    const projectRead = this.api.get(
      `/projects/${encodeURIComponent(this.key)}`,
      projectDetailSchema,
    );
    // The project usually answers before the board: its lanes tell the skeleton how the board will stand.
    void projectRead.then((answer) => {
      if (this.run !== run || !answer.ok) return;
      const { open } = lanesOf(answer.data);
      this.lanesValue.set(open.length);
      this.openStatusesValue.set(open);
    });
    const [project, first, lines] = await Promise.all([
      projectRead,
      this.api.get(this.boardPath(query), boardSchema),
      this.forYou.forProject(this.key),
    ]);
    if (this.run !== run) return null;
    if (!project.ok || !first.ok)
      return [project, first].some((answer) => answer.status === 404 || answer.status === 403)
        ? 'missing'
        : 'failed';
    let board = first.data;
    let read = 1;
    while (read < pages && board.nextCursor !== null) {
      const page = await this.api.get(this.boardPath(query, board.nextCursor), boardSchema);
      if (this.run !== run) return null;
      if (!page.ok) return 'failed';
      const shown = new Set(board.cards.map((card) => card.id));
      board = {
        ...board,
        cards: [...board.cards, ...page.data.cards.filter((card) => !shown.has(card.id))],
        nextCursor: page.data.nextCursor,
      };
      ++read;
    }
    return { project: project.data, board, query, pages: read, since, lines };
  }

  /** Keyed by the person too, as the visits are: another person on this browser never gets them (minors round 2, review B1). */
  private lanesKey(): string {
    return `${LANES_KEY}${this.session.person()?.id ?? ''}:${this.key}`;
  }

  private show({ project, board, query, pages, since, lines }: Shown): void {
    this.projectValue.set(project);
    const { open } = lanesOf(project);
    const lanes = open.length;
    this.lanesValue.set(lanes);
    this.openStatusesValue.set(open);
    try {
      localStorage.setItem(this.lanesKey(), String(lanes));
    } catch {
      // Blocked storage: the next visit's skeleton knows the lanes once the project answers.
    }
    this.linesValue.set(lines);
    this.shownValue.set(query);
    this.pages = pages;
    const statusOf = (key: string) =>
      [...board.cards, ...board.done].find((card) => card.key === key)?.status.id;
    const replay: Saved[] = [];
    for (const each of this.own.since(since))
      if (each.from === undefined || statusOf(each.move.key) === each.from) replay.push(each);
      else this.own.drop(each);
    this.paint(
      replay.reduce(
        (shown, { move, answer }) => this.answered(this.applied(shown, move), move.key, answer),
        this.marked(board),
      ),
    );
    this.stateValue.set('ready');
    this.stampOnceWhole();
  }

  /** Stamps the visit once this entry has shown the whole board: every page, no filter (the changed filter is the page's and reads nothing). Until then the cards not read are not seen, so stamping would hide their changes for good; a visit that never shows the whole board is not stamped, and the next one marks more, never less. The stamp is the first read's time, so a change made since is still marked next time. The marks are a convenience: a stamp that fails is not said and not sent again, and the board does not wait for it (a pending task of its own, so whenStable still does). */
  private stampOnceWhole(): void {
    const query = this.shownValue();
    if (this.stamped || this.readAt === null || this.base?.nextCursor !== null) return;
    if (query && hasFilters(query.filters)) return;
    this.stamped = true;
    const readAt = this.readAt;
    void trackPending(this.tasks, () =>
      this.api.post(`/projects/${encodeURIComponent(this.key)}/board/visit`, { readAt }, NO_BODY),
    );
  }

  private marked(board: Board): Board {
    return this.sinceValue() === null ? unmarked(board) : board;
  }

  /** Puts `base` (the server's board) on screen with the moves still on their way applied on top: every change of the board goes through here. */
  private paint(base: Board | null = this.base): void {
    this.base = base;
    this.boardValue.set(
      base && this.pending.reduce<Board>((board, move) => this.applied(board, move), base),
    );
  }

  /** The board after a move (`moveOnBoard`, the page's pending card uses it too). */
  private applied(board: Board, move: Move): Board {
    return moveOnBoard(board, move.key, move.to, move.place, move.extra.resolution, move.after);
  }

  /** The card as the server answered the move: its status, resolution and last change; its `changed` and `ticks` stay the board's. Into Done, it blocks nothing any more and waits on nothing: it leaves every card's blocked chip and loses its own (plan decision 27), so `show` replaying it over a fresh read stays right. */
  private answered(board: Board, key: string, answer: Partial<BoardCard>): Board {
    if (answer.status === undefined) return board;
    const done = answer.status.category === 'done';
    const patch = (card: BoardCard): BoardCard =>
      card.key === key
        ? {
            ...card,
            status: answer.status ?? card.status,
            resolution: answer.resolution ?? null,
            lastChange: answer.lastChange ?? card.lastChange,
            ...(done ? { blockedBy: [] } : {}),
          }
        : done && card.blockedBy.some((one) => one.key === key)
          ? { ...card, blockedBy: card.blockedBy.filter((one) => one.key !== key) }
          : card;
    return { ...board, cards: board.cards.map(patch), done: board.done.map(patch) };
  }

  /** The board request for `query`: the scope, the filters without status (the columns are the statuses: plan decision 28) and without sprint (the scope is), the visit and the cursor, as repeated keys; no query at all without any. */
  private boardPath(query: BoardLoad | null, cursor?: string): string {
    const pairs: [string, string][] = [];
    if (query?.scope) pairs.push(['scope', query.scope]);
    if (query) pairs.push(...filterPairs({ ...query.filters, status: [], sprint: [] }));
    const since = this.sinceValue();
    if (since !== null) pairs.push(['since', since]);
    if (cursor !== undefined) pairs.push(['cursor', cursor]);
    const search = pairs.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
    return `/projects/${encodeURIComponent(this.key)}/board${search ? `?${search}` : ''}`;
  }
}
