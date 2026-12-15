import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  ideasBoardSchema,
  issueSchema,
  orderPlacedSchema,
  projectSchema,
  statusUpdateSchema,
  type CustomValue,
  type ForYouItem,
  type IdeaHealth,
  type IdeaRow,
  type IdeasBoard,
  type Issue,
  type Project,
  type StatusUpdate,
  viewFallback,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { OwnChanges } from '../live/own-changes';
import { ForYouClient } from '../session/for-you.client';
import { SessionStore } from '../session/session.store';

/** The groups folded closed in this browser (ideas design, "Groups"): option ids or built-in keys. */
export const CLOSED_KEY = 'wilco:ideas:closed';
/** Shipped and Not doing start closed, until the person opens them. */
const CLOSED_AT_FIRST: readonly string[] = ['shipped', 'not_doing'];

function readClosed(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? 'null');
    if (Array.isArray(stored)) return new Set(stored.filter((key) => typeof key === 'string'));
  } catch {
    // Blocked or unreadable storage: the defaults, for this visit.
  }
  return new Set(CLOSED_AT_FIRST);
}

/** Where the board stands: on its way, read, there is none (404 `ideas_board_not_found`), the project is not there for this person (404 `project_not_found`, a project's own Ideas only), or the read failed. */
export type BoardState = 'loading' | 'ready' | 'none' | 'missing' | 'failed';

interface Answer {
  /** The person the board was read for: a sign-out hides it at once. */
  personId: string | null;
  /** The place it was read for (`at`). */
  at: string | null;
  board: IdeasBoard | null;
  state: BoardState;
  /** What needs the person on its ideas, read with it by the board's own key (For you design, "The foot line on the work"). */
  lines: ReadonlyMap<string, ForYouItem>;
}

const NO_LINES: ReadonlyMap<string, ForYouItem> = new Map();

/** A change made in place on a row (ideas design, "Editing in place"): the owner, field values (null clears one). */
export interface IdeaChange {
  assigneeId?: string | null;
  customValues?: Readonly<Record<string, CustomValue | null>>;
}
/** A save in place: done, or why not. `conflict`: someone changed the idea meanwhile (the board was read again); `dropped`: queued behind a refusal and never sent; any other refusal by its code. */
export type EditOutcome = { ok: true } | { ok: false; reason: string };
const DROPPED: EditOutcome = { ok: false, reason: 'dropped' };

/** A row the list was left from by `openIdea`, and the page's scroll then, for Back. */
interface Spot {
  key: string;
  scrollY: number;
}

/** The Ideas board as `GET /ideas` answers it (ideas design, "The board read"): one read per visit of the list, every filter, group and sort then done in the browser. It outlives the page, so Back draws the rows at once and can put the scroll and the focused row back (`focusedKey`). Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class IdeasStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly forYou = inject(ForYouClient);
  private readonly personId = computed(() => this.session.person()?.id ?? null);
  private readonly answer = signal<Answer>({
    personId: null,
    at: null,
    board: null,
    state: 'loading',
    lines: NO_LINES,
  });
  /** The board's place (Ideas per project design, "The page"): null for the organisation's Ideas (`/ideas…`), else the key its routes go by (`/projects/:key/ideas…`, a project's own Ideas' key once the session names it). An answer for another place is never drawn. */
  readonly at = signal<string | null>(null);
  /** The routes of the board's place: `/ideas` or `/projects/:key/ideas`, before `/view`, `/fields` … */
  readonly base = computed(() => {
    const at = this.at();
    return at === null ? '/ideas' : `/projects/${encodeURIComponent(at)}/ideas`;
  });
  private readonly mine = computed(() => {
    const answer = this.answer();
    return answer.personId === this.personId() && answer.at === this.at() ? answer : null;
  });
  /** The board, its view as the list can draw it: a stored view never breaks the list (ideas design, "A stored view never breaks the list"). */
  readonly board = computed(() => {
    const board = this.mine()?.board ?? null;
    if (!board) return null;
    const view = viewFallback(board.view, board.fields, board.boardView);
    return { ...board, view: { ...view, mine: board.view.mine } };
  });
  readonly state = computed<BoardState>(() => this.mine()?.state ?? 'loading');
  /** The foot lines of the ideas shown, keyed by idea, an idea opened since in place (`ForYouClient.current`); empty while none were read or that read failed. */
  readonly lines = computed(() => this.forYou.current(this.mine()?.lines ?? NO_LINES));
  private readonly spot = signal<(Spot & { personId: string | null }) | null>(null);
  /** The row the list was left from, until Back takes it. */
  readonly focusedKey = computed(() => {
    const spot = this.spot();
    return spot && spot.personId === this.personId() ? spot.key : null;
  });
  private readonly closedKeys = signal(readClosed());
  /** The groups folded closed, kept per browser. */
  readonly closed = this.closedKeys.asReadonly();
  /** How many pages of twelve each group shows beyond its first ("Show more"): kept while Back can come to the list, dropped on any other way in. */
  readonly pages = signal<Readonly<Record<string, number>>>({});
  /** Only the answer to the latest read is kept. */
  private run = 0;
  /** One chain of saves per row, so each is sent with the version the one before it answered. */
  private readonly queues = new Map<string, { chain: Promise<unknown>; generation: number }>();
  /** The board's read on its way. */
  private reading: Promise<void> | null = null;
  /** One’s own reorders, which carry no version: a live read that began before one, or answered while it was on its way, drops its answer, which the move's own nudge reads again, so the row never flickers back. (A save carries one: `newest`.) */
  private readonly own = new OwnChanges<object>();
  /** Counts the views the page drew or a view command answered (`patchBoard`): a read that began before one keeps the view shown, never the older one it read (night CI 2026-12-13). */
  private views = 0;

  /** Reads the board of `at` (the place read last when not given). `quiet`: a live read (live updates design), which keeps the board as it is when the read fails. */
  async load(at: string | null = this.at(), quiet = false): Promise<void> {
    // A live read never takes over the page's own read, which waits on its answer (after an add): it reads after it.
    if (quiet) while (this.reading) await this.reading;
    this.at.set(at);
    const reading = trackPending(this.tasks, async () => {
      const run = ++this.run;
      const mark = this.own.mark();
      const views = this.views;
      const personId = this.personId();
      // The foot lines are read beside the board by the Ideas' own key: the place's, else the organisation's as the session names it. The address's key may be the parent project's, so an answer for another key than the board's own is dropped and read again by the board's.
      const asked = at ?? this.session.ideasBoard()?.key ?? null;
      const [result, early] = await Promise.all([
        this.api.get(this.base(), ideasBoardSchema),
        asked === null ? null : this.forYou.forProject(asked),
      ]);
      if (run !== this.run) return;
      const newer = this.own.since(mark).length > 0;
      if (quiet && (!result.ok || newer)) return;
      const before = this.answer();
      const kept = before.personId === personId && before.at === at ? before : null;
      if (result.ok) {
        const own = result.data.project.key;
        const lines = own === asked && early ? early : await this.forYou.forProject(own);
        if (run !== this.run) return;
        let board = quiet ? this.newest(result.data) : result.data;
        const shown = this.answer();
        if (views !== this.views && shown.board && shown.personId === personId && shown.at === at)
          board = { ...board, view: shown.board.view, boardView: shown.board.boardView };
        this.answer.set({ personId, at, board, state: 'ready', lines });
      } else if (result.error.code === 'ideas_board_not_found')
        this.answer.set({ personId, at, board: null, state: 'none', lines: NO_LINES });
      else if (result.error.code === 'project_not_found')
        this.answer.set({ personId, at, board: null, state: 'missing', lines: NO_LINES });
      else
        this.answer.set({
          personId,
          at,
          board: kept?.board ?? null,
          state: 'failed',
          lines: kept?.lines ?? NO_LINES,
        });
    });
    this.reading = reading;
    try {
      await reading;
    } finally {
      if (this.reading === reading) this.reading = null;
    }
  }

  /** "Start the Ideas board": the project from the template, named Ideas with the key IDEA as the design proposes; then the session again (its `ideasBoard` marks the sidebar) and the board. */
  start(): Promise<ApiResult<Project>> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(
        '/projects',
        { key: 'IDEA', name: 'Ideas', template: 'ideas' },
        projectSchema,
      );
      if (result.ok) {
        await this.session.refresh();
        await this.load();
      }
      return result;
    });
  }

  /** Opens or closes a group, and keeps it in this browser when it can. */
  fold(key: string, open: boolean): void {
    const closed = new Set(this.closedKeys());
    if (open) closed.delete(key);
    else closed.add(key);
    this.closedKeys.set(closed);
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]));
    } catch {
      // Not kept: the fold holds for this visit.
    }
  }

  /** Puts an idea in (`POST /projects/IDEA/issues`: the board's one type and first stage, no fields), then reads the board again, the rows kept meanwhile, so the new row is the server's. */
  add(idea: { title: string; description: string }): Promise<ApiResult<Issue>> {
    return trackPending(this.tasks, async () => {
      const at = this.at();
      const key =
        this.board()?.project.key ?? (at === null ? this.session.ideasBoard()?.key : at) ?? 'IDEA';
      const result = await this.api.post(`/projects/${key}/issues`, idea, issueSchema);
      if (result.ok) await this.load();
      return result;
    });
  }

  /** Notes the row `openIdea` opened from the list and the page's scroll then. */
  leaveFrom(key: string, scrollY: number): void {
    this.spot.set({ key, scrollY, personId: this.personId() });
  }

  /** The row and scroll the list was left from, once: Back puts them back; any other visit drops them. */
  takeSpot(): Spot | null {
    const spot = this.spot();
    this.spot.set(null);
    return spot && spot.personId === this.personId()
      ? { key: spot.key, scrollY: spot.scrollY }
      : null;
  }

  /** Posts a status update (`POST /issues/:key/updates`) with the id the composer made, so a retry is the same update; the row then shows the update as the server answered it, never before. */
  postUpdate(
    key: string,
    draft: { id: string; health: IdeaHealth; body: string },
  ): Promise<ApiResult<StatusUpdate>> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(
        `/issues/${encodeURIComponent(key)}/updates`,
        draft,
        statusUpdateSchema,
      );
      if (result.ok) {
        const { id, health, body, author, occurredAt, editedAt } = result.data;
        this.patchRow(key, () => ({
          latestUpdate: { id, health, body, author, occurredAt, editedAt },
        }));
      }
      return result;
    });
  }

  /** The toast's Undo of a post: the update deleted (`DELETE /comments/:id`, so the stream says someone took a word back), then the board read again, whose answer holds the health before it, whatever was posted meanwhile. */
  takeBack(id: string): Promise<ApiResult<null>> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.delete(`/comments/${encodeURIComponent(id)}`);
      if (result.ok) await this.load();
      return result;
    });
  }

  /** Saves an owner or field values in place (`PATCH /issues/:key` with the row's version), queued behind the row's earlier saves; the row takes the answer's owner, values and version. A 409 reads the board again, so the row shows the other person's change; any other refusal leaves the row as it was and drops the saves queued behind it. */
  edit(key: string, change: IdeaChange, basedOn?: number): Promise<EditOutcome> {
    const queue = this.queues.get(key) ?? { chain: Promise.resolve(), generation: 0 };
    const { generation } = queue;
    const step = queue.chain.then(async (): Promise<EditOutcome> => {
      if (generation !== queue.generation) return DROPPED;
      const row = this.board()?.items.find((item) => item.key === key);
      if (!row) return DROPPED;
      const result = await this.api.patch(
        `/issues/${encodeURIComponent(key)}`,
        { version: basedOn ?? row.version, ...change },
        issueSchema,
      );
      if (result.ok) {
        const issue = result.data;
        this.patchRow(key, () => ({
          owner: issue.assignee,
          customValues: issue.customValues,
          version: issue.version,
          updatedAt: issue.updatedAt,
        }));
        return { ok: true };
      }
      queue.generation++;
      if (result.error.code === 'version_conflict') {
        await this.load();
        return { ok: false, reason: 'conflict' };
      }
      return { ok: false, reason: result.error.code };
    });
    queue.chain = step;
    this.queues.set(key, queue);
    return trackPending(this.tasks, () => step);
  }

  /** The moves in our order, one after the other, so each lands after the one before it. */
  private moves: Promise<unknown> = Promise.resolve();

  /** Moves an idea in our order (`POST /projects/IDEA/order` with `before` or `after` its neighbour; ideas design, "Sort"): `change` puts the row in its new place on screen at once (the order's answer carries no rank), the caller wrapping it in the reorder motion; then the request, queued after the moves before it. A refusal reads the board again, so the order shown is the server's. Answers the refusal's code, or null. */
  move(
    key: string,
    place: { before: string } | { after: string },
    change: (apply: () => void) => Promise<void>,
  ): Promise<string | null> {
    const mine = { key, place };
    this.own.add(mine);
    return trackPending(this.tasks, async () => {
      await change(() =>
        this.answer.update((answer) => {
          if (!answer.board) return answer;
          const items = answer.board.items.filter((item) => item.key !== key);
          const moved = answer.board.items.find((item) => item.key === key);
          const other = 'before' in place ? place.before : place.after;
          const at = items.findIndex((item) => item.key === other);
          if (!moved || at < 0) return answer;
          items.splice('before' in place ? at : at + 1, 0, moved);
          return { ...answer, board: { ...answer.board, items } };
        }),
      );
      const project = this.board()?.project.key ?? 'IDEA';
      const step = this.moves.then(() =>
        this.api.post(
          `/projects/${encodeURIComponent(project)}/order`,
          { keys: [key], ...place },
          orderPlacedSchema,
        ),
      );
      this.moves = step;
      const result = await step;
      if (result.ok) {
        this.own.saved(mine);
        return null;
      }
      this.own.drop(mine);
      await this.load();
      return result.error.code;
    });
  }

  /** A change made in the issue preview's pane (issue preview design call 41): the row takes the idea's title, owner, fields and version as the server answered them, at once; the state zone waits for the board's read on close. */
  patch(issue: Issue): void {
    this.patchRow(issue.key, () => ({
      title: issue.title,
      owner: issue.assignee,
      customValues: issue.customValues,
      version: issue.version,
      updatedAt: issue.updatedAt,
    }));
  }

  /** A live answer with each idea shown at a newer version kept as shown: one's own save (in place, or in the pane, or the pane's read after a refused one) answered while the read was on its way, and the save's own nudge reads again. */
  private newest(board: IdeasBoard): IdeasBoard {
    const shown = new Map((this.answer().board?.items ?? []).map((item) => [item.key, item]));
    const items = board.items.map((item) => {
      const kept = shown.get(item.key);
      return kept && kept.version > item.version ? kept : item;
    });
    return { ...board, items };
  }

  /** The person's view or the board's default as drawn or as a view command answered it (`IdeaViews`). */
  patchBoard(change: Partial<Pick<IdeasBoard, 'view' | 'boardView'>>): void {
    this.views++;
    this.answer.update((answer) =>
      answer.board ? { ...answer, board: { ...answer.board, ...change } } : answer,
    );
  }

  /** Changes one row of the board in place. */
  private patchRow(key: string, change: (row: IdeaRow) => Partial<IdeaRow>): void {
    this.answer.update((answer) =>
      answer.board
        ? {
            ...answer,
            board: {
              ...answer.board,
              items: answer.board.items.map((item) =>
                item.key === key ? { ...item, ...change(item) } : item,
              ),
            },
          }
        : answer,
    );
  }
}
