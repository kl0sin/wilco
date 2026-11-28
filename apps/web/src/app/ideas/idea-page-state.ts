import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import { ideaStateSchema, type IdeaState, type Issue } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { IdeasStore } from './ideas.store';

/** An idea's page state (`GET /ideas/:key`, with the transparency exception) and the board's fields and statuses (`GET /ideas`, which the list keeps too), read once per visit of the page. Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class IdeaPageState {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly ideas = inject(IdeasStore);
  private readonly answer = signal<{
    key: string;
    state: IdeaState | null;
    stage: Issue['status'] | undefined;
  } | null>(null);
  readonly board = this.ideas.board;
  private run = 0;

  /** `stage`: the idea's stage the read goes with (`stageOf`). */
  open(key: string, stage?: Issue['status']): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      this.answer.set(null);
      const [result] = await Promise.all([
        this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema),
        this.ideas.state() === 'ready' ? null : this.ideas.load(),
      ]);
      if (run === this.run) this.answer.set({ key, state: result.ok ? result.data : null, stage });
    });
  }

  /** Reads the idea's state again after an attach, a detach or their Undo, keeping the one shown until the answer comes (the header and Delivered by never blank, nothing replays its fade); a failed read keeps it too. `stage`: the new stage after a move answered on the page, which the answer then goes with; without it the stage stays. */
  refresh(key: string, stage?: Issue['status']): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const result = await this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema);
      const kept = this.answer()?.key === key ? this.answer()?.stage : undefined;
      if (run === this.run && result.ok)
        this.answer.set({ key, state: result.data, stage: stage ?? kept });
    });
  }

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
