import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  issueListSchema,
  issueSchema,
  projectDetailSchema,
  type Issue,
  type CreateIssue,
  type ForYouItem,
  type IssueList,
  type IssueListItem,
  type ProjectDetail,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ForYouClient } from '../session/for-you.client';
import { newId } from '../api/new-id';
import { FilterChoices } from './filter-choices';
import { filterPairs, NO_FILTERS, type Filters } from './filters';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** The row of a list made from the issue a create answers. */
export function listItemOf(issue: Issue): IssueListItem {
  const { id, key, title, type, status, assignee, priority, labels, size, updatedAt } = issue;
  const { parent, sprint, epicColor } = issue;
  return {
    id,
    key,
    title,
    type,
    status,
    assignee,
    priority,
    labels,
    size,
    updatedAt,
    parent,
    sprint,
    epicColor,
  };
}

/** One project's issue list; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueListStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly forYou = inject(ForYouClient);
  readonly project = signal<ProjectDetail | null>(null);
  /** What needs the person on the rows (For you design, "The foot line on the work"), keyed by issue, read with the rows each time they are read, an issue opened since in place (`ForYouClient.current`); empty when that read failed. */
  private readonly linesValue = signal<ReadonlyMap<string, ForYouItem>>(new Map());
  readonly lines = computed(() => this.forYou.current(this.linesValue()));
  readonly items = signal<IssueListItem[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly state = signal<State>('loading');
  /** The filters of the rows on screen: the last answer's, not the address's while a change is on its way. */
  readonly shown = signal<Filters>(NO_FILTERS);
  /** A filter change is on its way: the rows shown are the last filters' until it answers. */
  readonly refreshing = signal(false);
  /** The project's people for the assignee filter, and its labels for the label filter: null until asked for (milestone 6 decision 46). */
  private readonly choices = new FilterChoices();
  readonly people = this.choices.people.asReadonly();
  readonly labels = this.choices.labels.asReadonly();
  readonly epics = this.choices.epics;
  readonly epicsComplete = this.choices.epicsComplete.asReadonly();
  /** The project's open sprints for the sprint filter, null until asked for. */
  readonly sprints = this.choices.sprints.asReadonly();
  readonly endedSprints = this.choices.endedSprints.asReadonly();
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for a list no longer shown. */
  private run = 0;
  /** Counts the issues made here that were drawn into the list: a live read that began before one reads again, so the new row never leaves. */
  private added = 0;
  /** Counts the list's requests (a load or a refresh): a page or a refresh answering after a newer one began is dropped. */
  private listRun = 0;
  private loadingMore = false;
  /** A page of Show more on its way, which a live read waits for, and the pages on screen. */
  private moreRun: Promise<unknown> | null = null;
  /** The list's load or refresh on its way, which a live read waits for: one that began before a change may not hold it. */
  private reading: Promise<unknown> | null = null;
  private pages = 1;
  /** The last attempt that failed: the same title sends the same id again (spec section 6). */
  private failed: { id: string; title: string } | null = null;

  load(key: string, filters: Filters = NO_FILTERS): Promise<void> {
    const run = ++this.run;
    ++this.listRun;
    this.choices.use(key);
    this.key = key;
    this.failed = null;
    this.loadingMore = false;
    this.refreshing.set(false);
    this.state.set('loading');
    return this.read(async () => {
      const [project, first, lines] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
        this.api.get(this.issues(key, filters), issueListSchema),
        this.forYou.forProject(key),
      ]);
      // A sprint from the address in a project with sprints off: the list is asked again without it before any row is drawn, so its rows are the whole list, never a hidden sprint's (sprints switch design, review I1). Only this case waits for the project.
      const asked =
        project.ok && !project.data.sprints && filters.sprint.length > 0
          ? { ...filters, sprint: [] }
          : filters;
      const page =
        asked === filters ? first : await this.api.get(this.issues(key, asked), issueListSchema);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !page.ok) {
        this.state.set(project.status === 404 || page.status === 404 ? 'missing' : 'failed');
        return;
      }
      this.project.set(project.data);
      this.shown.set(asked);
      this.pages = 1;
      this.items.set(page.data.items);
      this.linesValue.set(lines);
      this.nextCursor.set(page.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** The row of `issue`, as the server answered it, patched in place (issue preview design, call 41): a change made in the preview. A row not in the list is left out. */
  patch(issue: Issue): void {
    const row = listItemOf(issue);
    this.items.update((items) => items.map((each) => (each.id === row.id ? row : each)));
  }

  /** Asks the list again for other filters, keeping the rows on screen until the answer: true when it replaced them, false when it failed (the old rows stay), null when a newer request took over. `apply` runs the change of the rows (the reorder motion after a preview's close). */
  refresh(
    filters: Filters,
    apply: (change: () => void) => unknown = (change) => change(),
  ): Promise<boolean | null> {
    const { key, run } = this;
    const list = ++this.listRun;
    this.loadingMore = false;
    this.refreshing.set(true);
    return this.read(async () => {
      const [page, lines] = await Promise.all([
        this.api.get(this.issues(key, filters), issueListSchema),
        this.forYou.forProject(key),
      ]);
      if (this.run !== run || this.listRun !== list) return null;
      this.refreshing.set(false);
      if (!page.ok) return false;
      await apply(() => {
        this.shown.set(filters);
        this.pages = 1;
        this.items.set(page.data.items);
        this.linesValue.set(lines);
        this.nextCursor.set(page.data.nextCursor);
      });
      return true;
    });
  }

  /** The project's people, once per project (for the assignee filter). */
  loadPeople(): Promise<void> {
    return this.choices.loadPeople();
  }

  /** The project's labels, once per project (for the label filter). */
  loadLabels(): Promise<void> {
    return this.choices.loadLabels();
  }

  /** The project's open sprints, once per project (for the sprint filter), and the ended one `number` names. */
  loadSprints(number?: string): Promise<void> {
    return this.choices.loadSprints(number);
  }

  /** The pages of Show more on screen beyond the first: Back draws as many again, no more (list-spot). */
  shownPages(): number {
    return this.pages - 1;
  }

  /** The project's epics, once per project (for the epic filter); `text` finds more beyond the first 100. */
  loadEpics(text?: string): Promise<void> {
    return text ? this.choices.searchEpics(text) : this.choices.loadEpics();
  }

  /** Asks once while a page is on its way, so a second press does not repeat rows; nothing while a refresh runs, whose answer replaces the rows. The next page of the rows on screen: their filters (`shown`) with their cursor, never the filters of a refresh that failed. False when the page could not be loaded, null when nothing was asked or the list moved on. */
  more(): Promise<boolean | null> {
    const cursor = this.nextCursor();
    if (cursor === null || this.loadingMore || this.refreshing()) return Promise.resolve(null);
    const { key, run, listRun } = this;
    const filters = this.shown();
    this.loadingMore = true;
    const asked = trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(this.issues(key, filters, cursor), issueListSchema);
        if (this.run !== run || this.listRun !== listRun) return null;
        if (!page.ok) return false;
        this.items.update((items) => [...items, ...page.data.items]);
        this.nextCursor.set(page.data.nextCursor);
        ++this.pages;
        return true;
      } finally {
        if (this.run === run && this.listRun === listRun) this.loadingMore = false;
      }
    });
    const done = asked.then(
      () => undefined,
      () => undefined,
    );
    this.moreRun = done;
    void done.then(() => {
      if (this.moreRun === done) this.moreRun = null;
    });
    return asked;
  }

  /** A live read (live updates design, decision 9): every page on screen read again with the filters shown, quietly (no "Updating…", no error), after the load, the filter change or the page of Show more on its way (each may have begun before the change). `apply` paints it. True when it replaced the rows, false when it could not be read (the rows stay), null when nothing was read or the list moved on. */
  async reload(
    apply: (change: () => void) => unknown = (change) => change(),
  ): Promise<boolean | null> {
    while (this.moreRun || this.reading) await (this.moreRun ?? this.reading);
    if (this.state() !== 'ready') return null;
    const { key, run, pages, added } = this;
    const list = ++this.listRun;
    const filters = this.shown();
    return trackPending(this.tasks, async () => {
      const lines = this.forYou.forProject(key);
      let items: IssueListItem[] = [];
      let cursor: string | null = null;
      for (let read = 0; read < pages; read++) {
        const answer: ApiResult<IssueList> = await this.api.get(
          this.issues(key, filters, cursor ?? undefined),
          issueListSchema,
        );
        if (this.run !== run || this.listRun !== list) return null;
        if (!answer.ok) return false;
        const shown = new Set(items.map((item) => item.id));
        items = [...items, ...answer.data.items.filter((item) => !shown.has(item.id))];
        cursor = answer.data.nextCursor;
        if (cursor === null) break;
      }
      const found = await lines;
      if (this.run !== run || this.listRun !== list) return null;
      // Show more was pressed meanwhile, or an issue made here was drawn: neither is in this answer for sure, so every page on screen is read again.
      if (this.pages !== pages || this.moreRun || this.added !== added) return this.reload(apply);
      await apply(() => {
        this.items.set(items);
        this.linesValue.set(found);
        this.nextCursor.set(cursor);
      });
      return true;
    });
  }

  /** A load or a refresh, kept in `reading` until it settles. */
  private read<T>(work: () => Promise<T>): Promise<T> {
    const reading = trackPending(this.tasks, work);
    this.reading = reading;
    const settled = () => {
      if (this.reading === reading) this.reading = null;
    };
    reading.then(settled, settled);
    return reading;
  }

  /** Inserts the new issue only while the same project is shown, and only when `show` says it belongs in the list as filtered (asked when the answer comes, so it reads the filters of that moment). */
  add(
    body: CreateIssue,
    show: (item: IssueListItem) => boolean = () => true,
  ): Promise<ApiResult<IssueListItem>> {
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
        // The role was lowered, or the project archived, while the list was open: read the project again, so New issue goes with it.
        if (result.error.code === 'forbidden' || result.error.code === 'project_archived')
          await this.reloadProject(key, run);
        return result;
      }
      if (this.run === run) this.failed = null;
      const item = listItemOf(result.data);
      const answer = { ok: true, status: result.status, data: item } as const;
      if (this.run !== run || !show(item)) return answer;
      this.added++;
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

  /** Keeps the project it had when the new answer does not come. */
  private async reloadProject(key: string, run: number): Promise<void> {
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.project.set(project.data);
  }
}
