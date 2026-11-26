import { DestroyRef, Injectable, PendingTasks, inject, signal } from '@angular/core';
import { ISSUE_KEY, issueSchema, issueSearchSchema, type IssueListItem } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SEARCH_DEBOUNCE_MS, SEARCH_LIMIT } from '../commands/recent-issues';

/** The most the search takes (`issueSearchQuery`'s text), as the command menu cuts it. */
const TEXT_MAX = 100;

/** The link picker's search (links plan decision 23), the command menu's own: from two characters, `GET /issues?text=…&limit=20` 150 ms after the last call and, when the text is a whole key, `GET /issues/:key` beside it, its issue first; an answer to an older text is dropped. The only part of the section that calls the API, so the styleguide can show the picker without it. Provided by the issue page. */
@Injectable()
export class LinkSearch {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly shown = signal<readonly IssueListItem[] | null>(null);
  private readonly busy = signal(false);
  /** null with nothing typed (the picker shows the recent issues); [] for an empty answer. */
  readonly results = this.shown.asReadonly();
  /** From the call until its answer, the debounce included: the picker holds Enter meanwhile. */
  readonly searching = this.busy.asReadonly();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private runs = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  /** The field's text: from two characters, the search `SEARCH_DEBOUNCE_MS` after the last call, and the exact key's lookup when the text is a whole key, its answer first; stale answers dropped. */
  query(raw: string): void {
    const text = raw.trim().replace(/\s+/g, ' ').slice(0, TEXT_MAX);
    if (text.length < 2) {
      this.clear();
      return;
    }
    clearTimeout(this.timer);
    const run = ++this.runs;
    this.busy.set(true);
    this.timer = setTimeout(() => void this.ask(run, text), SEARCH_DEBOUNCE_MS);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.runs++;
    this.shown.set(null);
    this.busy.set(false);
  }

  private async ask(run: number, text: string): Promise<void> {
    const key = text.toUpperCase();
    const exact = ISSUE_KEY.test(key);
    const [found, titles] = await Promise.all([
      exact ? trackPending(this.tasks, () => this.api.get(`/issues/${key}`, issueSchema)) : null,
      trackPending(this.tasks, () =>
        this.api.get(
          `/issues?text=${encodeURIComponent(text)}&limit=${SEARCH_LIMIT}`,
          issueSearchSchema,
        ),
      ),
    ]);
    if (run !== this.runs) return;
    this.busy.set(false);
    const first: IssueListItem[] = found?.ok ? [found.data] : [];
    // A failed search keeps the rows it had, as the command menu does.
    if (!titles.ok && first.length === 0) return;
    const rest = titles.ok ? titles.data.items : (this.shown() ?? []);
    this.shown.set([
      ...first,
      ...rest.filter((item) => !first.some((one) => one.key === item.key)),
    ]);
  }
}
