import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  historyPageSchema,
  issueSchema,
  projectDetailSchema,
  userListSchema,
  type HistoryEntry,
  type Issue,
  type ProjectDetail,
  type UpdateIssue,
  type UserListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { ToastService } from '../toasts/toast.service';

type State = 'loading' | 'ready' | 'missing' | 'failed';

const CONFLICT = $localize`This issue changed while you were editing. Your change was not saved.`;
const NOT_SAVED = $localize`Your change was not saved. Try again.`;
const GONE = $localize`This move is no longer possible. The issue was updated.`;
/** The refusals after which the issue is read again, so the page shows it as it is now, and what the toast says. */
const RELOAD_ON: Readonly<Record<string, string>> = {
  version_conflict: CONFLICT,
  transition_not_allowed: GONE,
};
/** The toasts a failed save shows; the page takes them away once a save worked and no refused draft is open. */
export const SAVE_TOASTS: readonly string[] = [CONFLICT, NOT_SAVED, GONE];

/** One issue with its project and its history; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  readonly issue = signal<Issue | null>(null);
  readonly project = signal<ProjectDetail | null>(null);
  readonly history = signal<HistoryEntry[]>([]);
  readonly historyCursor = signal<string | null>(null);
  /** The people who are not disabled: who an issue can be assigned to. */
  readonly people = signal<UserListItem[]>([]);
  readonly state = signal<State>('loading');
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for an issue no longer shown. */
  private run = 0;
  private loadingMore = false;
  /** Counts first-page reloads: a page of earlier changes asked before one belongs to a list no longer shown. */
  private historyLoads = 0;
  /** The last issue the server sent: what a failure puts back, and whose version the next change sends. */
  private confirmed: Issue | null = null;
  /** Changes are sent one after another; a failure or a load raises the generation, which drops the ones still waiting. */
  private queue: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private waiting = 0;

  load(key: string): Promise<void> {
    const run = ++this.run;
    this.key = key;
    this.loadingMore = false;
    this.generation++;
    this.queue = Promise.resolve();
    this.waiting = 0;
    this.confirmed = null;
    this.issue.set(null);
    this.project.set(null);
    this.history.set([]);
    this.historyCursor.set(null);
    this.people.set([]);
    this.state.set('loading');
    return this.pending(async () => {
      // Asked first and awaited last, so the issue's own requests stay in their order.
      const asking = this.api.get('/users', userListSchema);
      const path = `/issues/${encodeURIComponent(key)}`;
      const issue = await this.api.get(path, issueSchema);
      if (this.run !== run) return;
      if (!issue.ok) {
        this.state.set(issue.status === 404 ? 'missing' : 'failed');
        return;
      }
      const [project, history, people] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(issue.data.projectKey)}`, projectDetailSchema),
        this.api.get(`${path}/history`, historyPageSchema),
        asking,
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !history.ok) {
        this.state.set('failed');
        return;
      }
      this.confirmed = issue.data;
      this.issue.set(issue.data);
      this.project.set(project.data);
      this.history.set(history.data.items);
      this.historyCursor.set(history.data.nextCursor);
      // Without the people the page still works: the assignee menu offers "Unassigned" only.
      this.people.set(people.ok ? people.data.filter((person) => person.disabledAt === null) : []);
      this.state.set('ready');
    });
  }

  /** Asks once while a page is on its way, so a second press does not repeat entries. True when the page was added, false when it could not be loaded, null when nothing was asked or the answer is for an issue no longer shown. */
  moreHistory(): Promise<boolean | null> {
    const cursor = this.historyCursor();
    if (cursor === null || this.loadingMore) return Promise.resolve(null);
    const { key, run, historyLoads } = this;
    this.loadingMore = true;
    return this.pending(async () => {
      try {
        const page = await this.api.get(
          `/issues/${encodeURIComponent(key)}/history?cursor=${encodeURIComponent(cursor)}`,
          historyPageSchema,
        );
        if (this.run !== run || this.historyLoads !== historyLoads) return null;
        if (!page.ok) return false;
        this.history.update((items) => [...items, ...page.data.items]);
        this.historyCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run) this.loadingMore = false;
      }
    });
  }

  /** Shows the change at once and saves it after the changes before it. False when it was not saved, or the issue is no longer shown. */
  update(change: Omit<UpdateIssue, 'version'>): Promise<boolean> {
    this.issue.update((issue) => issue && this.applied(issue, change));
    const path = `/issues/${encodeURIComponent(this.key)}`;
    return this.enqueue((version) => this.api.patch(path, { version, ...change }, issueSchema));
  }

  /** A move goes only through the transition route, by the target status's id. */
  move(toStatusId: string, extra: { resolution?: string; note?: string }): Promise<boolean> {
    const target = this.project()?.statuses.find((status) => status.id === toStatusId);
    this.issue.update((issue) =>
      issue && target ? { ...issue, status: target, resolution: extra.resolution ?? null } : issue,
    );
    const path = `/issues/${encodeURIComponent(this.key)}/transition`;
    return this.enqueue((version) =>
      this.api.post(path, { version, toStatusId, ...extra }, issueSchema),
    );
  }

  private applied(issue: Issue, change: Omit<UpdateIssue, 'version'>): Issue {
    const { typeId, assigneeId, ...fields } = change;
    // A key sent as undefined changes nothing, as JSON leaves it out.
    const sent = Object.entries(fields).filter(([, value]) => value !== undefined);
    const next: Issue = { ...issue, ...(Object.fromEntries(sent) as Partial<Issue>) };
    if (typeId !== undefined) {
      next.type = this.project()?.types.find((type) => type.id === typeId) ?? issue.type;
    }
    if (assigneeId !== undefined) {
      const person = this.people().find((candidate) => candidate.id === assigneeId);
      next.assignee = person ? { id: person.id, name: person.name, image: person.image } : null;
    }
    return next;
  }

  private enqueue(send: (version: number) => Promise<ApiResult<Issue>>): Promise<boolean> {
    const { generation, run } = this;
    this.waiting++;
    const step = this.queue.then(async () => {
      try {
        if (generation !== this.generation || this.confirmed === null) return false;
        const result = await send(this.confirmed.version);
        // The page moved to another issue meanwhile: nothing here is about it.
        if (this.run !== run) return false;
        if (result.ok) {
          this.confirmed = result.data;
          const answer = result.data;
          if (this.waiting === 1) this.issue.set(answer);
          else this.issue.update((issue) => issue && { ...issue, version: answer.version });
          await this.reloadHistory(run);
          return true;
        }
        this.generation++;
        const reloaded = RELOAD_ON[result.error.code];
        if (reloaded !== undefined && (await this.refresh(run))) {
          this.toasts.show(reloaded);
        } else if (this.run === run) {
          this.issue.set(this.confirmed);
          this.toasts.show(NOT_SAVED);
        }
        return false;
      } finally {
        if (this.run === run) this.waiting--;
      }
    });
    this.queue = step;
    return this.pending(() => step);
  }

  /** Reads the issue and its history again without leaving the page, so open editors keep what was typed. True when it did. */
  private async refresh(run: number): Promise<boolean> {
    const path = `/issues/${encodeURIComponent(this.key)}`;
    const issue = await this.api.get(path, issueSchema);
    if (this.run !== run || !issue.ok) return false;
    this.confirmed = issue.data;
    this.issue.set(issue.data);
    await this.reloadHistory(run);
    return this.run === run;
  }

  private async reloadHistory(run: number): Promise<void> {
    const history = await this.api.get(
      `/issues/${encodeURIComponent(this.key)}/history`,
      historyPageSchema,
    );
    if (this.run !== run || !history.ok) return;
    this.historyLoads++;
    this.history.set(history.data.items);
    this.historyCursor.set(history.data.nextCursor);
  }

  /** `PendingTasks.run` returns nothing, so the caller gets the work's own promise. */
  private pending<T>(work: () => Promise<T>): Promise<T> {
    const done = work();
    this.tasks.run(() => done);
    return done;
  }
}
