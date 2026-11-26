import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  issueListSchema,
  issueSchema,
  orderPlacedSchema,
  projectDetailSchema,
  sprintListSchema,
  undoneSchema,
  type ChangeSprint,
  type CreateSprint,
  type IssueList,
  type CreateIssue,
  type IssueListItem,
  type Place,
  type ProjectDetail,
  type SprintList,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { newId } from '../api/new-id';
import { listItemOf } from './issue-list.store';
import {
  applyPlace,
  orderRefusal,
  samePlace,
  undoReason,
  type ListId,
  type Lists,
  type UndoReason,
} from './placement';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** Why a move did not land: the backlog changed meanwhile (an anchor, a key or the target sprint), the person may no longer plan here (or no longer see the project), the project was archived, the server did not answer, or the move was given up because the page moved on or the move before it was refused. */
export type PlanReason = 'gone' | 'forbidden' | 'archived' | 'not_saved' | 'dropped';
/** `move`: the request that wrote a move of one issue, as its answer named it (what a drag's Undo sends back); absent when nothing was written. */
export type PlanOutcome = { ok: true; move?: string } | { ok: false; reason: PlanReason };
/** `sprint`: with `sprint_ended`, the server's sentence naming the sprint. */
export type PlanUndoOutcome =
  { ok: true } | { ok: false; reason: UndoReason | 'dropped'; sprint?: string };
/** What a sprint command did: refused fields (the dialog shows each under its field), a conflict with what the server holds now (`code`: `version_conflict`, `sprint_ended`, `sprint_not_active`, `too_many_sprints`, `sprint_not_found`; the sprints were read again), or a reason a move has too. */
export type SprintOutcome =
  | { ok: true }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> }
  | { ok: false; reason: 'conflict'; code: string }
  | { ok: false; reason: 'forbidden' | 'archived' | 'not_saved' | 'dropped' };

/** Everything one load reads. */
interface Loaded {
  project: ProjectDetail;
  sprints: SprintList;
  lists: Map<ListId, IssueListItem[]>;
  cursors: Map<ListId, string | null>;
}

/** A move shown before its answer: `epoch` is the refusal count when it was made. */
interface Move {
  keys: readonly string[];
  to: ListId;
  place: Place;
  epoch: number;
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

/** One project's backlog page (plan decision 27): the project, its open sprints, and the lists of the page (the backlog and each open sprint's issues) in the one order, with the next page of each. Provided by the page; it shows no toast and navigates nowhere (design system 7.2): every command answers an outcome. Moves show at once and are sent one after another; the lists on screen are always the server's last answer with the moves still on their way applied on top, so no answer (a reload, a page, an early end) wipes a move from the screen. A refused move takes itself and the moves still waiting behind it off the screen and reads the lists again. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class BacklogStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly projectValue = signal<ProjectDetail | null>(null);
  private readonly sprintsValue = signal<SprintList | null>(null);
  private readonly listsValue = signal<Lists>(new Map());
  /** The lists as the server last answered them, with the moves it agreed to; the screen adds `pending` on top (`paint`). */
  private base: Lists = new Map();
  /** The moves shown but not answered yet, in the order they were made. */
  private pending: Move[] = [];
  private readonly cursorsValue = signal<ReadonlyMap<ListId, string | null>>(new Map());
  private readonly stateValue = signal<State>('loading');
  readonly project = this.projectValue.asReadonly();
  readonly sprints = this.sprintsValue.asReadonly();
  /** `'backlog'` first, then every open sprint's number in the sprints' order. */
  readonly lists = this.listsValue.asReadonly();
  /** The next page of each list, null when it is all loaded. */
  readonly cursors = this.cursorsValue.asReadonly();
  readonly state = this.stateValue.asReadonly();
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for a page no longer shown. */
  private run = 0;
  /** Counts quiet reloads and sprint reads, so only the latest of each is kept. */
  private reloads = 0;
  private sprintReads = 0;
  /** Counts refused moves: a move still waiting behind a refused one is given up. */
  private epoch = 0;
  /** The moves on their way, one after another. */
  private queue: Promise<unknown> = Promise.resolve();
  private loadingMore = new Set<ListId>();
  private planning = false;
  /** The last create that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  load(key: string): Promise<void> {
    const run = ++this.run;
    this.key = key;
    this.failed = null;
    this.planning = false;
    this.loadingMore = new Set();
    this.pending = [];
    this.stateValue.set('loading');
    return trackPending(this.tasks, async () => {
      const loaded = await this.read(key, run);
      if (loaded === null) return;
      if (typeof loaded === 'string') this.stateValue.set(loaded);
      else this.show(loaded);
    });
  }

  /** The next page of a list: true when it came, false when it could not be loaded (the rows stay), null when nothing was asked (no more, or one on its way) or the page moved on. */
  more(id: ListId): Promise<boolean | null> {
    const cursor = this.cursorsValue().get(id) ?? null;
    if (cursor === null || this.loadingMore.has(id)) return Promise.resolve(null);
    const { key, run } = this;
    this.loadingMore.add(id);
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(
          `${this.listPath(key, id)}&cursor=${encodeURIComponent(cursor)}`,
          issueListSchema,
        );
        if (this.run !== run) return null;
        if (!page.ok) return false;
        // A row any list already shows is not repeated: one moved meanwhile, or a page that overlaps the last.
        const ids = new Set([...this.base.values()].flat().map((item) => item.id));
        const fresh = page.data.items.filter((item) => !ids.has(item.id));
        this.cursorsValue.update((cursors) => new Map(cursors).set(id, page.data.nextCursor));
        this.paint(new Map(this.base).set(id, [...(this.base.get(id) ?? []), ...fresh]));
        return true;
      } finally {
        if (this.run === run) this.loadingMore.delete(id);
      }
    });
  }

  /** Moves `keys` (one block, in that order) to `place` of the list `to`: at once on screen, then sent after the moves before it (plan decisions 3, 27). Nothing is sent for a block that is already there. */
  place(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome> {
    const target = this.listsValue().get(to) ?? [];
    // The last loaded row of a list with more pages is not its bottom.
    const paged = place.at === 'bottom' && (this.cursorsValue().get(to) ?? null) !== null;
    if (!paged && samePlace(target, keys, place)) return Promise.resolve({ ok: true });
    const { key, epoch } = this;
    const crosses = keys.some((moved) => !target.some((item) => item.key === moved));
    return this.enqueue(
      { keys, to, place, epoch },
      crosses,
      () =>
        this.api.post(
          `/projects/${encodeURIComponent(key)}/order`,
          { keys, sprint: to === 'backlog' ? null : to, ...place },
          orderPlacedSchema,
        ),
      (answer) => answer.move,
      (result) => ({ reason: orderRefusal(result) }),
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
    return this.enqueue(
      { keys: [key], to, place, epoch },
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
    },
  ): Promise<{ ok: true; move?: string } | { ok: false; reason: R | 'dropped'; sprint?: string }> {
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
        this.paint(this.applied(this.base, move));
        // An issue changed its sprint: the sprints' tallies count it now.
        if (crosses) void this.readSprints(run);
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

  /** Adds an issue by its title (it goes to the end of the order, so to the bottom of the backlog: plan decision 9), shown only while the same project is and the backlog's last page is loaded; the same title after a failure sends the same id again. */
  add(body: CreateIssue): Promise<ApiResult<IssueListItem>> {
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
      if (this.run !== run || this.cursorsValue().get('backlog') !== null) return answer;
      const shown = this.base.get('backlog') ?? [];
      // A repeated create answers with the issue it made first.
      if (!shown.some((existing) => existing.id === item.id))
        this.paint(new Map(this.base).set('backlog', [...shown, item]));
      return answer;
    });
  }

  /** Reads everything again without the loading state (after the New issue dialog placed an issue in a sprint). */
  refresh(): Promise<void> {
    return trackPending(this.tasks, () => this.reload(this.run));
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
    return reason === 'gone' ? { ok: false, reason: 'conflict', code } : { ok: false, reason };
  }

  /** The project, its sprints and every list's first page; a string for a missing or failed page, null when a newer load took over. */
  private async read(key: string, run: number): Promise<Loaded | 'missing' | 'failed' | null> {
    const [project, sprints, backlog] = await Promise.all([
      this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
      this.api.get(`/projects/${encodeURIComponent(key)}/sprints`, sprintListSchema),
      this.api.get(this.listPath(key, 'backlog'), issueListSchema),
    ]);
    if (this.run !== run) return null;
    if (!project.ok || !sprints.ok || !backlog.ok) {
      return [project, sprints, backlog].some((answer) => answer.status === 404)
        ? 'missing'
        : 'failed';
    }
    const pages = await this.sprintPages(key, sprints.data);
    if (this.run !== run) return null;
    if (pages === null) return 'failed';
    return {
      project: project.data,
      sprints: sprints.data,
      ...this.listsOf(backlog.data, sprints.data, pages),
    };
  }

  /** The first page of each sprint's list; the active sprint's is not read (the backlog folds it: its rows are on the board, plan P2B decision 33), so it is an empty list with nothing more to load. */
  private async sprintPages(key: string, list: SprintList): Promise<IssueList[] | null> {
    const answers = await Promise.all(
      list.sprints.map((sprint) =>
        sprint.state === 'active'
          ? Promise.resolve({ ok: true as const, data: FOLDED })
          : this.api.get(this.listPath(key, sprint.number), issueListSchema),
      ),
    );
    return answers.every((answer) => answer.ok) ? answers.map((answer) => answer.data) : null;
  }

  private listsOf(
    backlog: IssueList,
    list: SprintList,
    pages: readonly IssueList[],
  ): Pick<Loaded, 'lists' | 'cursors'> {
    const lists = new Map<ListId, IssueListItem[]>([['backlog', backlog.items]]);
    const cursors = new Map<ListId, string | null>([['backlog', backlog.nextCursor]]);
    list.sprints.forEach((sprint, i) => {
      lists.set(sprint.number, pages[i]?.items ?? []);
      cursors.set(sprint.number, pages[i]?.nextCursor ?? null);
    });
    return { lists, cursors };
  }

  private show(loaded: Loaded): void {
    this.projectValue.set(loaded.project);
    this.sprintsValue.set(loaded.sprints);
    this.cursorsValue.set(loaded.cursors);
    this.paint(loaded.lists);
    this.stateValue.set('ready');
  }

  /** Puts `base` (the server's lists) on screen with the moves still on their way applied on top: every change of the lists goes through here (set the cursors first). */
  private paint(base: Lists = this.base): void {
    this.base = base;
    this.listsValue.set(
      this.pending.reduce<Lists>((lists, move) => this.applied(lists, move), base),
    );
  }

  private applied(lists: Lists, move: Move): Lists {
    const complete = (this.cursorsValue().get(move.to) ?? null) === null;
    return applyPlace(lists, move.keys, move.to, move.place, complete);
  }

  /** Reads everything again without the loading state, so the page keeps its lists and its focus meanwhile; a page that can no longer be read says missing, one that could not be read keeps what it shows. */
  private async reload(run: number): Promise<void> {
    const mine = ++this.reloads;
    const loaded = await this.read(this.key, run);
    if (loaded === null || this.run !== run || this.reloads !== mine) return;
    if (loaded === 'missing') this.stateValue.set('missing');
    else if (loaded !== 'failed') this.show(loaded);
  }

  /** Every list's first page again, for the sprints given (after an early end moved issues). */
  private async readLists(key: string, list: SprintList, run: number): Promise<void> {
    const [backlog, pages] = await Promise.all([
      this.api.get(this.listPath(key, 'backlog'), issueListSchema),
      this.sprintPages(key, list),
    ]);
    if (this.run !== run || !backlog.ok || pages === null) return;
    const { lists, cursors } = this.listsOf(backlog.data, list, pages);
    this.cursorsValue.set(cursors);
    this.paint(lists);
  }

  /** The lists for the sprints given: those already shown kept, a new sprint's first page read, an ended sprint's dropped. */
  private async syncLists(key: string, list: SprintList, run: number): Promise<void> {
    const fresh = list.sprints.filter((sprint) => !this.base.has(sprint.number));
    const pages = await Promise.all(
      fresh.map((sprint) =>
        sprint.state === 'active'
          ? Promise.resolve({ ok: true as const, data: FOLDED })
          : this.api.get(this.listPath(key, sprint.number), issueListSchema),
      ),
    );
    if (this.run !== run) return;
    const now = this.base;
    const cursors = this.cursorsValue();
    const lists = new Map<ListId, readonly IssueListItem[]>([
      ['backlog', now.get('backlog') ?? []],
    ]);
    const nextCursors = new Map<ListId, string | null>([
      ['backlog', cursors.get('backlog') ?? null],
    ]);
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

  /** The backlog in its own page size (the API's default), a sprint's list in one page of a hundred. */
  private listPath(key: string, id: ListId): string {
    const base = `/projects/${encodeURIComponent(key)}/issues`;
    return id === 'backlog'
      ? `${base}?sprint=backlog`
      : `${base}?sprint=${id}&limit=${SPRINT_PAGE}`;
  }
}
