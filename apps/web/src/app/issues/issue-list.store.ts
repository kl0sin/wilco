import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  issueListSchema,
  issueSchema,
  projectDetailSchema,
  type IssueListItem,
  type ProjectDetail,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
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
  /** Counts loads: an answer that arrives after the next load began is for a list no longer shown. */
  private run = 0;
  private loadingMore = false;
  /** The last attempt that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  load(key: string): Promise<void> {
    const run = ++this.run;
    this.key = key;
    this.failed = null;
    this.loadingMore = false;
    this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const [project, page] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
        this.api.get(`/projects/${encodeURIComponent(key)}/issues`, issueListSchema),
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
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

  /** Asks once while a page is on its way, so a second press does not repeat rows. False when the page could not be loaded, null when nothing was asked or the list moved on. */
  more(): Promise<boolean | null> {
    const cursor = this.nextCursor();
    if (cursor === null || this.loadingMore) return Promise.resolve(null);
    const { key, run } = this;
    this.loadingMore = true;
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(
          `/projects/${encodeURIComponent(key)}/issues?cursor=${encodeURIComponent(cursor)}`,
          issueListSchema,
        );
        if (this.run !== run) return null;
        if (!page.ok) return false;
        this.items.update((items) => [...items, ...page.data.items]);
        this.nextCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run) this.loadingMore = false;
      }
    });
  }

  /** Inserts the new issue only while the same list is shown. */
  add(title: string): Promise<ApiResult<IssueListItem>> {
    const { key, run } = this;
    const id = this.failed?.title === title ? this.failed.id : newId();
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(
        `/projects/${encodeURIComponent(key)}/issues`,
        { id, title },
        issueSchema,
      );
      if (!result.ok) {
        if (this.run !== run) return result;
        this.failed = { id, title };
        // The role was lowered while the list was open: read the project again, so its role takes quick add away.
        if (result.error.code === 'forbidden') await this.reloadProject(key, run);
        return result;
      }
      if (this.run === run) this.failed = null;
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
      const answer = { ok: true, status: result.status, data: item } as const;
      if (this.run !== run) return answer;
      this.items.update((items) => {
        // A repeated create answers with the issue it made first, which a later page may have brought.
        if (items.some((existing) => existing.id === item.id)) return items;
        const done = items.findIndex((existing) => existing.status.category === 'done');
        if (done >= 0) return [...items.slice(0, done), item, ...items.slice(done)];
        // With a next page and no done item loaded, it belongs further down.
        return this.nextCursor() === null ? [...items, item] : items;
      });
      return answer;
    });
  }

  /** Keeps the project it had when the new answer does not come. */
  private async reloadProject(key: string, run: number): Promise<void> {
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.project.set(project.data);
  }
}
