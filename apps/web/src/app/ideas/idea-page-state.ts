import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import { ideaStateSchema, type IdeaState } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { IdeasStore } from './ideas.store';

/** An idea's page state (`GET /ideas/:key`, with the transparency exception) and the board's fields and statuses (`GET /ideas`, which the list keeps too), read once per visit of the page. Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class IdeaPageState {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly ideas = inject(IdeasStore);
  private readonly answer = signal<{ key: string; state: IdeaState | null } | null>(null);
  readonly board = this.ideas.board;
  private run = 0;

  open(key: string): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      this.answer.set(null);
      const [result] = await Promise.all([
        this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema),
        this.ideas.state() === 'ready' ? null : this.ideas.load(),
      ]);
      if (run === this.run) this.answer.set({ key, state: result.ok ? result.data : null });
    });
  }

  /** Reads the idea's state again after an attach, a detach or their Undo, keeping the one shown until the answer comes (the header and Delivered by never blank, nothing replays its fade); a failed read keeps it too. */
  refresh(key: string): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const result = await this.api.get(`/ideas/${encodeURIComponent(key)}`, ideaStateSchema);
      if (run === this.run && result.ok) this.answer.set({ key, state: result.data });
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

  /** The idea's state once read (null when the read failed), undefined while it is on its way. */
  stateOf(key: string): IdeaState | null | undefined {
    const answer = this.answer();
    return answer?.key === key ? answer.state : undefined;
  }
}
