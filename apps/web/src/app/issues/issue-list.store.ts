import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  issueListSchema,
  issueSchema,
  projectDetailSchema,
  type IssueListItem,
  type ProjectDetail,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { newId } from '../api/new-id';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** One project's issue list; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueListStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly project = signal<ProjectDetail | null>(null);
  readonly items = signal<IssueListItem[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly state = signal<State>('loading');
  private key = '';
  private loadingMore = false;
  /** The last attempt that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  load(key: string): Promise<void> {
    this.key = key;
    this.failed = null;
    this.state.set('loading');
    return this.pending(async () => {
      const [project, page] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
        this.api.get(`/projects/${encodeURIComponent(key)}/issues`, issueListSchema),
      ]);
      // Another project was asked for meanwhile: its answer wins.
      if (this.key !== key) return;
      if (!project.ok || !page.ok) {
        this.state.set(project.status === 404 || page.status === 404 ? 'missing' : 'failed');
        return;
      }
      this.project.set(project.data);
      this.items.set(page.data.items);
      this.nextCursor.set(page.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** Asks once while a page is on its way, so a second press does not repeat rows. */
  more(): Promise<void> {
    const cursor = this.nextCursor();
    if (cursor === null || this.loadingMore) return Promise.resolve();
    const key = this.key;
    this.loadingMore = true;
    return this.pending(async () => {
      try {
        const page = await this.api.get(
          `/projects/${encodeURIComponent(key)}/issues?cursor=${encodeURIComponent(cursor)}`,
          issueListSchema,
        );
        if (!page.ok || this.key !== key) return;
        this.items.update((items) => [...items, ...page.data.items]);
        this.nextCursor.set(page.data.nextCursor);
      } finally {
        this.loadingMore = false;
      }
    });
  }

  add(title: string): Promise<IssueListItem | null> {
    const key = this.key;
    const id = this.failed?.title === title ? this.failed.id : newId();
    return this.pending(async () => {
      const result = await this.api.post(
        `/projects/${encodeURIComponent(key)}/issues`,
        { id, title },
        issueSchema,
      );
      if (!result.ok) {
        this.failed = { id, title };
        return null;
      }
      this.failed = null;
      const { type, status, assignee, priority, size, updatedAt } = result.data;
      const item: IssueListItem = {
        id: result.data.id,
        key: result.data.key,
        title: result.data.title,
        type,
        status,
        assignee,
        priority,
        size,
        updatedAt,
      };
      if (this.key !== key) return item;
      this.items.update((items) => {
        const done = items.findIndex((existing) => existing.status.category === 'done');
        if (done >= 0) return [...items.slice(0, done), item, ...items.slice(done)];
        // With a next page and no done item loaded, it belongs further down.
        return this.nextCursor() === null ? [...items, item] : items;
      });
      return item;
    });
  }

  /** `PendingTasks.run` returns nothing, so the caller gets the work's own promise. */
  private pending<T>(work: () => Promise<T>): Promise<T> {
    const done = work();
    this.tasks.run(() => done);
    return done;
  }
}
