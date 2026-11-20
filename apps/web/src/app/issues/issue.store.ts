import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  historyPageSchema,
  issueSchema,
  projectDetailSchema,
  type HistoryEntry,
  type Issue,
  type ProjectDetail,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** One issue with its project and its history; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly issue = signal<Issue | null>(null);
  readonly project = signal<ProjectDetail | null>(null);
  readonly history = signal<HistoryEntry[]>([]);
  readonly historyCursor = signal<string | null>(null);
  readonly state = signal<State>('loading');
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for an issue no longer shown. */
  private run = 0;
  private loadingMore = false;

  load(key: string): Promise<void> {
    const run = ++this.run;
    this.key = key;
    this.loadingMore = false;
    this.issue.set(null);
    this.project.set(null);
    this.history.set([]);
    this.historyCursor.set(null);
    this.state.set('loading');
    return this.pending(async () => {
      const path = `/issues/${encodeURIComponent(key)}`;
      const issue = await this.api.get(path, issueSchema);
      if (this.run !== run) return;
      if (!issue.ok) {
        this.state.set(issue.status === 404 ? 'missing' : 'failed');
        return;
      }
      const [project, history] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(issue.data.projectKey)}`, projectDetailSchema),
        this.api.get(`${path}/history`, historyPageSchema),
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !history.ok) {
        this.state.set('failed');
        return;
      }
      this.issue.set(issue.data);
      this.project.set(project.data);
      this.history.set(history.data.items);
      this.historyCursor.set(history.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** Asks once while a page is on its way, so a second press does not repeat entries. True when the page was added, false when it could not be loaded, null when nothing was asked or the answer is for an issue no longer shown. */
  moreHistory(): Promise<boolean | null> {
    const cursor = this.historyCursor();
    if (cursor === null || this.loadingMore) return Promise.resolve(null);
    const { key, run } = this;
    this.loadingMore = true;
    return this.pending(async () => {
      try {
        const page = await this.api.get(
          `/issues/${encodeURIComponent(key)}/history?cursor=${encodeURIComponent(cursor)}`,
          historyPageSchema,
        );
        if (this.run !== run) return null;
        if (!page.ok) return false;
        this.history.update((items) => [...items, ...page.data.items]);
        this.historyCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run) this.loadingMore = false;
      }
    });
  }

  /** `PendingTasks.run` returns nothing, so the caller gets the work's own promise. */
  private pending<T>(work: () => Promise<T>): Promise<T> {
    const done = work();
    this.tasks.run(() => done);
    return done;
  }
}
