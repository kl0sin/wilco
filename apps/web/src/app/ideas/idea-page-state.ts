import { DestroyRef, Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  ideaStateSchema,
  ideasBoardSchema,
  type IdeaState,
  type IdeasBoard,
  type Issue,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ideasPlaces, parentOf } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { IdeasStore } from './ideas.store';

/** An idea's page state (`GET /ideas/:key`, with the transparency exception) and the board's fields and statuses (`GET /ideas`, or a project's own Ideas' `GET /projects/:key/ideas`, which the list keeps too), read once per visit of the page. Requests run as pending tasks. Provided by each `app-issue-work` (issue preview design, call 15), so an idea's page and a preview over it each have their own read, their own `run` and their own composer. */
@Injectable()
export class IdeaPageState {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly ideas = inject(IdeasStore);
  private readonly session = inject(SessionStore);
  private readonly answer = signal<{
    key: string;
    state: IdeaState | null;
    stage: Issue['status'] | undefined;
  } | null>(null);
  /** The board of an idea of another place than the list's (a pasted `?peek` across places): read here, so the list's store is never pointed at it and the rows under the pane stay the list's. */
  private readonly other = signal<{ board: IdeasBoard | null } | null>(null);
  readonly board = computed(() => {
    const other = this.other();
    return other ? other.board : this.ideas.board();
  });
  private run = 0;
  /** Counts opens apart from reads: only the newest open writes the board, and a read again waits for it (`opening`), so the idea never shows without its board (minors round 5). */
  private opens = 0;
  private opening: Promise<void> = Promise.resolve();
  /** The idea last opened: a read again for another (an Undo answered after a walk) is not made, so it never takes the place of the one shown. */
  private opened: string | null = null;
  /** Every write on the idea on its way (an update posted or edited, work attached or detached), with what follows its answer (the read again, the toast and its Undo), until it is done, failures included: a frame's walk and close wait for them (issue preview design, call 29). */
  private readonly writes = new Set<Promise<unknown>>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.focusWait?.abort());
  }

  /** `stage`: the idea's stage the read goes with (`stageOf`). */
  open(key: string, stage?: Issue['status']): Promise<void> {
    return (this.opening = trackPending(this.tasks, async () => {
      const run = ++this.run;
      const mine = ++this.opens;
      this.opened = key;
      this.answer.set(null);
      // The idea's own board: a project's Ideas by its key, the organisation's at `/ideas` (Ideas per project design, "The page").
      const project = key.replace(/-[0-9]+$/, '');
      const at = parentOf(ideasPlaces(this.session), project) === null ? null : project;
      // The list's store when it is of the idea's place; else the board read for this page alone.
      const same = this.ideas.at() === at;
      if (!same) this.other.set({ board: null });
      const [result, other] = await Promise.all([
        this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema),
        same
          ? null
          : this.api.get(
              at === null ? '/ideas' : `/projects/${encodeURIComponent(at)}/ideas`,
              ideasBoardSchema,
            ),
        same && this.ideas.state() !== 'ready' ? this.ideas.load(at) : null,
      ]);
      if (mine !== this.opens) return;
      // A read again begun meanwhile (a live read's catch-up on the first load) answers the idea's state, not its board: the board read here stands (minors round 5).
      this.other.set(other ? { board: other.ok ? other.data : null } : null);
      if (run !== this.run) return;
      this.answer.set({ key, state: result.ok ? result.data : null, stage });
    }));
  }

  /** Reads the idea's state again after an attach, a detach or their Undo, keeping the one shown until the answer comes (the header and Delivered by never blank, nothing replays its fade); a failed read keeps it too. `stage`: the new stage after a move answered on the page, which the answer then goes with; without it the stage stays. A failed read after a saved move does not keep it: the state shown is the old stage's (an open form under a done pill), so the idea's part says it could not be read, with Try again, and the state is read once more when the page is next focused. */
  refresh(key: string, stage?: Issue['status']): Promise<void> {
    if (key !== this.opened) return Promise.resolve();
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const result = await this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema);
      // Never the idea without its board: the open on its way publishes it first.
      await this.opening.catch(() => undefined);
      const kept = this.answer()?.key === key ? this.answer()?.stage : undefined;
      if (run !== this.run) return;
      if (result.ok) this.answer.set({ key, state: result.data, stage: stage ?? kept });
      else if (stage !== undefined || this.answer()?.state === null) {
        this.answer.set({ key, state: null, stage: stage ?? kept });
        this.againOnFocus(key);
      }
    });
  }

  /** Keeps `work`, a write on the idea and what follows its answer, until it is done (`drain`). */
  write<T>(work: Promise<T>): Promise<T> {
    this.writes.add(work);
    const done = () => this.writes.delete(work);
    work.then(done, done);
    return work;
  }

  /** A write on the idea is on its way. */
  busy(): boolean {
    return this.writes.size > 0;
  }

  /** Resolves once every write kept so far, and any kept meanwhile, is done. */
  async drain(): Promise<void> {
    while (this.writes.size > 0) await Promise.allSettled([...this.writes]);
  }

  /** One read more when the window is next focused, while the idea's state is still not read; one such wait at a time, gone with the app. */
  private againOnFocus(key: string): void {
    this.focusWait?.abort();
    const wait = (this.focusWait = new AbortController());
    window.addEventListener(
      'focus',
      () => {
        const answer = this.answer();
        if (answer?.key === key && answer.state === null) void this.refresh(key);
      },
      { once: true, signal: wait.signal },
    );
  }
  private focusWait: AbortController | null = null;

  /** What "Post an update", "Post the first update", Details' Health and the command menu call: the shown Status updates puts the caret in its composer. */
  private composer: (() => void) | null = null;
  composeWith(focus: (() => void) | null): void {
    this.composer = focus;
  }
  focusComposer(): void {
    this.composer?.();
  }

  /** The idea's stage as of its state's last read: a move made on the page (the move panel) shows in the header, Details' Health and Status updates together once the state is read again after the move's answer, not while the pill already shows the new stage and the move is on its way, so nothing collapses and comes back. Undefined until read. */
  stageOf(key: string): Issue['status'] | undefined {
    const answer = this.answer();
    return answer?.key === key ? answer.stage : undefined;
  }

  /** The idea's state once read (null when the read failed), undefined while it is on its way. */
  stateOf(key: string): IdeaState | null | undefined {
    const answer = this.answer();
    return answer?.key === key ? answer.state : undefined;
  }
}
