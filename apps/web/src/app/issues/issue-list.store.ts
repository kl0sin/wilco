import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  issueListSchema,
  issueSchema,
  projectDetailSchema,
  projectLabelsSchema,
  projectPeopleSchema,
  type Issue,
  type IssueListItem,
  type PersonRef,
  type ProjectDetail,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';
import { newId } from '../api/new-id';
import { filterPairs, NO_FILTERS, type Filters } from './filters';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** The row of a list made from the issue a create answers. */
export function listItemOf(issue: Issue): IssueListItem {
  const { id, key, title, type, status, assignee, priority, size, updatedAt } = issue;
  return { id, key, title, type, status, assignee, priority, size, updatedAt };
}

/** One project's issue list; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueListStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly project = signal<ProjectDetail | null>(null);
  readonly items = signal<IssueListItem[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly state = signal<State>('loading');
  /** The filters of the rows on screen: the last answer's, not the address's while a change is on its way. */
  readonly shown = signal<Filters>(NO_FILTERS);
  /** A filter change is on its way: the rows shown are the last filters' until it answers. */
  readonly refreshing = signal(false);
  /** The project's people for the assignee filter, and its labels for the label filter: null until asked for (milestone 6 decision 46). */
  readonly people = signal<readonly PersonRef[] | null>(null);
  readonly labels = signal<readonly string[] | null>(null);
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for a list no longer shown. */
  private run = 0;
  /** Counts the list's requests (a load or a refresh): a page or a refresh answering after a newer one began is dropped. */
  private listRun = 0;
  private loadingMore = false;
  private asked = { people: false, labels: false };
  /** The last attempt that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  load(key: string, filters: Filters = NO_FILTERS): Promise<void> {
    const run = ++this.run;
    ++this.listRun;
    if (key !== this.key) {
      this.people.set(null);
      this.labels.set(null);
      this.asked = { people: false, labels: false };
    }
    this.key = key;
    this.failed = null;
    this.loadingMore = false;
    this.refreshing.set(false);
    this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const [project, page] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
        this.api.get(this.issues(key, filters), issueListSchema),
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !page.ok) {
        this.state.set(project.status === 404 || page.status === 404 ? 'missing' : 'failed');
        return;
      }
      this.project.set(project.data);
      this.shown.set(filters);
      this.items.set(page.data.items);
      this.nextCursor.set(page.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** Asks the list again for other filters, keeping the rows on screen until the answer: true when it replaced them, false when it failed (the old rows stay), null when a newer request took over. */
  refresh(filters: Filters): Promise<boolean | null> {
    const { key, run } = this;
    const list = ++this.listRun;
    this.loadingMore = false;
    this.refreshing.set(true);
    return trackPending(this.tasks, async () => {
      const page = await this.api.get(this.issues(key, filters), issueListSchema);
      if (this.run !== run || this.listRun !== list) return null;
      this.refreshing.set(false);
      if (!page.ok) return false;
      this.shown.set(filters);
      this.items.set(page.data.items);
      this.nextCursor.set(page.data.nextCursor);
      return true;
    });
  }

  /** The project's people, once per project (for the assignee filter). */
  loadPeople(): Promise<void> {
    if (this.asked.people) return Promise.resolve();
    this.asked.people = true;
    return this.once(
      `/projects/${encodeURIComponent(this.key)}/people`,
      projectPeopleSchema,
      (data) => this.people.set(data),
      () => (this.asked.people = false),
    );
  }

  /** The project's labels, once per project (for the label filter). */
  loadLabels(): Promise<void> {
    if (this.asked.labels) return Promise.resolve();
    this.asked.labels = true;
    return this.once(
      `/projects/${encodeURIComponent(this.key)}/labels`,
      projectLabelsSchema,
      (data) => this.labels.set(data),
      () => (this.asked.labels = false),
    );
  }

  /** Asks once while a page is on its way, so a second press does not repeat rows; nothing while a refresh runs, whose answer replaces the rows. The next page of the rows on screen: their filters (`shown`) with their cursor, never the filters of a refresh that failed. False when the page could not be loaded, null when nothing was asked or the list moved on. */
  more(): Promise<boolean | null> {
    const cursor = this.nextCursor();
    if (cursor === null || this.loadingMore || this.refreshing()) return Promise.resolve(null);
    const { key, run, listRun } = this;
    const filters = this.shown();
    this.loadingMore = true;
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(this.issues(key, filters, cursor), issueListSchema);
        if (this.run !== run || this.listRun !== listRun) return null;
        if (!page.ok) return false;
        this.items.update((items) => [...items, ...page.data.items]);
        this.nextCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run && this.listRun === listRun) this.loadingMore = false;
      }
    });
  }

  /** Inserts the new issue only while the same project is shown, and only when `show` says it belongs in the list as filtered (asked when the answer comes, so it reads the filters of that moment). */
  add(
    title: string,
    show: (item: IssueListItem) => boolean = () => true,
  ): Promise<ApiResult<IssueListItem>> {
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
        // The role was lowered, or the project archived, while the list was open: read the project again, so quick add goes with it.
        if (result.error.code === 'forbidden' || result.error.code === 'project_archived')
          await this.reloadProject(key, run);
        return result;
      }
      if (this.run === run) this.failed = null;
      const item = listItemOf(result.data);
      const answer = { ok: true, status: result.status, data: item } as const;
      if (this.run !== run || !show(item)) return answer;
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

  /** The issues request: the filters as repeated keys in their canonical order (milestone 6 decision 42), then the cursor; no query at all without either. */
  private issues(key: string, filters: Filters, cursor?: string): string {
    const pairs = filterPairs(filters);
    if (cursor !== undefined) pairs.push(['cursor', cursor]);
    const query = pairs.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
    return `/projects/${encodeURIComponent(key)}/issues${query ? `?${query}` : ''}`;
  }

  /** Reads a list that only fills a menu: a failure leaves it null, and the menu says it has nothing to choose from until the next ask (`forget` lets it ask again). */
  private once<T>(
    path: string,
    parser: Parser<T>,
    keep: (data: T) => void,
    forget: () => void,
  ): Promise<void> {
    const { key } = this;
    return trackPending(this.tasks, async () => {
      const result = await this.api.get(path, parser);
      if (this.key !== key) return;
      if (result.ok) keep(result.data);
      else forget();
    });
  }

  /** Keeps the project it had when the new answer does not come. */
  private async reloadProject(key: string, run: number): Promise<void> {
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.project.set(project.data);
  }
}
