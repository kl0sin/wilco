import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PendingTasks,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  issueListSchema,
  issueSchema,
  orderPlacedSchema,
  sprintListSchema,
  undoneSchema,
  type ChildCounts,
  type Issue,
  type IssueListItem,
  type Sprint,
  type Status,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { newId } from '../api/new-id';
import { trackPending } from '../api/pending';
import { SEARCH_DEBOUNCE_MS } from '../commands/recent-issues';
import { ToastService } from '../toasts/toast.service';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { narrowWindow } from './details-rail';
import { undoMessage, undoNotSaved } from './backlog-messages';
import { OPEN_CAP, doneFold, openChildren, parentSaid, skeletonRows } from './epic-words';
import { IssueRow } from './issue-row';
import { isDone, undoReason } from './placement';
import { SAVE_MESSAGES } from './save-messages';
import { IssueStore } from './issue.store';

const FIRST_PAGE = 100;
const DONE_PAGE = 50;
const SEARCH_PAGE = 7;
const WIDTHS = ['46%', '38%', '52%'];
/** The most the search takes, as the command menu and the link picker cut it. */
const TEXT_MAX = 100;
const TITLE_MAX = 255;

const ADD_WORDS = $localize`Add an issue: a new title, or find one by key or words`;
/** The same in a field too narrow for it (the window under 640): an input's placeholder cannot wrap. */
const ADD_WORDS_SHORT = $localize`Add an issue: title, key or words`;
const UNDO = $localize`Undo`;
const TITLE_LONG = $localize`A title has at most 255 characters.`;
const ARCHIVED = $localize`This project is archived.`;
const NOT_CREATED = $localize`The issue was not created. Try again.`;
const added = (key: string) => $localize`${key}:key: is now in this epic.`;
const created = (key: string) => $localize`${key}:key: created in this epic.`;
const epicGone = (epic: string) =>
  $localize`${epic}:epic: was deleted or is no longer an epic. Read the page again.`;
const isEpic = (key: string) => $localize`${key}:key: is an epic, and an epic is in no epic.`;
const notAdded = (key: string) => $localize`${key}:key: was not added. Try again.`;
const gone = (key: string) => $localize`${key}:key: is no longer there.`;
/** A project with sprints off reads none (sprints switch design): its open issues are one section, as its rows carry no sprint. */
const NO_SPRINTS = { ok: true, data: { sprints: [] as readonly Sprint[] } } as const;

/** "Sprint 14, Route stability": the number, then the name unless the name is that number's default ("Sprint 14"). */
const sprintName = ({ number, name }: { number: number; name: string }): string => {
  const numbered = $localize`Sprint ${number}:number:`;
  return name === numbered ? name : `${numbered}, ${name}`;
};
const sprintHead = (sprint: Sprint, index: number, planned: number): string => {
  const name = sprintName(sprint);
  return sprint.state === 'active'
    ? $localize`${name}:sprint:, running`
    : index === planned
      ? $localize`${name}:sprint:, next`
      : $localize`${name}:sprint:, planned`;
};

/** Where an issue counts in its epic's share, by its status's category. */
export const shareKey = (status: Status): keyof ChildCounts =>
  status.category === 'done' ? 'done' : status.category === 'in_progress' ? 'inProgress' : 'todo';

interface Section {
  id: string;
  head: string;
  rows: IssueListItem[];
}
interface Option {
  key: string;
  item: IssueListItem | null;
}

let sections = 0;

/** "Issues in this epic" on an epic's page (epics design, "The web: the epic page"; plan Tasks 4.1 and 4.2), loaded with `@defer` only on an epic's page. One card: a sub-head for each open sprint the epic has issues in, in the sprints' order (running, next, planned), then "Backlog, not planned yet", each over the list's rows (the status glyph leading, no tag: the page names the epic); then "Show what is done", a disclosure continuing the same cursor; then the adder, one writing field whose focus is its caret alone. Every open section is complete before it shows: the cursor is followed to the first done row, up to 500 open issues, beyond which the card says so and links the issue list filtered by this epic. No count anywhere. It reads, adds, creates and undoes by itself, and tells the page by `counted` how the epic's share moved. */
@Component({
  selector: 'app-epic-section',
  // A press on an option, delegated: the options are not focusable (the field keeps focus through aria-activedescendant), so a press never takes focus from it.
  host: {
    class: 'wl-epic-section',
    // A reading place (issue preview plan, call 5): Space or Alt-click on a row previews it, J and K walk its rows as drawn.
    'data-peek-list': '',
    '(mousedown)': 'press($event)',
    '(click)': 'press($event)',
  },
  imports: [IssueRow, IssueKey, KeyCap, Icon, LinkDirective, RouterLink, StatusGlyph, TypeIcon],
  template: `
    <div class="head"><h2 [id]="uid" tabindex="-1" i18n>Issues in this epic</h2></div>
    <div
      class="wl-card kids"
      role="group"
      [attr.aria-labelledby]="uid"
      [attr.aria-busy]="state() === 'loading' || null"
    >
      @switch (state()) {
        @case ('loading') {
          @if (skeletonHead()) {
            <div class="sk-head" aria-hidden="true"></div>
          }
          <div class="wl-list list-grid compact" aria-hidden="true">
            @for (width of placeholders(); track $index) {
              <div class="wl-row list-row sk-row">
                <span class="wl-skeleton sk-type"></span>
                <span class="wl-skeleton sk-key"></span>
                <span class="wl-skeleton sk-title" [style.--w]="width"></span>
                <span class="wl-skeleton sk-face"></span>
              </div>
            }
          </div>
          @if (skeletonFold()) {
            <div class="sk-fold" aria-hidden="true"><span class="wl-skeleton"></span></div>
          }
        }
        @case ('failed') {
          <div class="failed">
            <p i18n>The issues of this epic did not load.</p>
            <button type="button" appLink (click)="retry()" i18n>Try again</button>
          </div>
        }
        @default {
          @for (section of sections(); track section.id) {
            <h3 [id]="section.id">{{ section.head }}</h3>
            <ul class="wl-list list-grid compact" role="list" [attr.aria-labelledby]="section.id">
              @for (item of section.rows; track item.id) {
                <li class="wl-row list-row">
                  <app-issue-row [item]="item" [showStatus]="false" compact statusLead peek />
                </li>
              }
            </ul>
          }
          @if (capped()) {
            <p class="cap" i18n>
              Showing the first 500 open issues.
              <a
                appLink
                [routerLink]="['/projects', epic().projectKey, 'issues']"
                [queryParams]="{ epic: epic().key }"
                >The issue list has them all.</a
              >
            </p>
          } @else if (!sections().length && !done().length) {
            <p class="empty" i18n>No issues in this epic yet.</p>
          }
          @if (done().length) {
            <button
              type="button"
              class="fold"
              [attr.aria-expanded]="doneOpen()"
              [attr.aria-controls]="uid + '-done'"
              (click)="doneOpen.set(!doneOpen())"
            >
              <app-icon name="chevron-down" [size]="14" /><ng-container i18n
                >Show what is done</ng-container
              >
            </button>
            @if (doneOpen()) {
              <ul
                class="wl-list list-grid compact done-list"
                role="list"
                [id]="uid + '-done'"
                [attr.aria-label]="doneName"
              >
                @for (item of done(); track item.id) {
                  <li class="wl-row list-row">
                    <app-issue-row [item]="item" [showStatus]="false" compact statusLead peek />
                  </li>
                }
              </ul>
              @if (doneCursor()) {
                <div class="more">
                  <button
                    type="button"
                    appLink
                    [attr.aria-busy]="moreBusy() || null"
                    (click)="more()"
                    i18n
                  >
                    Show more
                  </button>
                </div>
              }
            }
          }
        }
      }
      @if (canAdd()) {
        <!-- Outside the states, so the field and what is typed in it stay while the rows are read again. -->
        <div class="adder">
          <div class="find">
            <app-icon name="plus" />
            <input
              #field
              type="text"
              role="combobox"
              autocomplete="off"
              spellcheck="false"
              [attr.aria-autocomplete]="'list'"
              [attr.aria-label]="addWords"
              [placeholder]="narrow() ? addWordsShort : addWords"
              [attr.aria-controls]="uid + '-options'"
              [attr.aria-expanded]="options().length > 0"
              [attr.aria-activedescendant]="active() >= 0 ? uid + '-option-' + active() : null"
              [value]="text()"
              (input)="typed($event)"
              (keydown)="keydown($event)"
            />
            <app-key-cap class="enter" aria-hidden="true" [key]="'↵'" />
          </div>
          <ul
            class="options"
            role="listbox"
            aria-label="Add to this epic"
            i18n-aria-label
            [id]="uid + '-options'"
            [hidden]="!options().length"
          >
            @for (option of options(); track option.key) {
              <li
                role="option"
                [id]="uid + '-option-' + $index"
                [attr.data-key]="option.key"
                [attr.aria-selected]="$index === active()"
                [attr.data-option]="$index"
              >
                @if (option.item; as item) {
                  <app-status-glyph [color]="item.status.color" />
                  <app-type-icon
                    [icon]="item.type.icon"
                    [name]="item.type.name"
                    [color]="item.epicColor"
                  />
                  <!-- Out of sight in the key column, as the rows have it: the key column as wide as the rows' (the project key and four digits), so the titles stand on the rows' titles. -->
                  <app-issue-key class="sizer" size="sm" aria-hidden="true" [key]="sizerKey()" />
                  <app-issue-key class="key" size="sm" [key]="item.key" />
                  <span class="title"
                    >{{ item.title }}<span class="tw:sr-only">, {{ item.status.name }}</span></span
                  >
                } @else {
                  <app-icon class="make" name="plus" [size]="14" />
                  <span class="title" i18n>Create “{{ text().trim() }}” in this epic</span>
                }
              </li>
            }
          </ul>
          <p class="adder-note" [attr.aria-live]="'polite'">{{ note() }}</p>
        </div>
      }
    </div>
  `,
  styleUrls: ['./issue-list.css', './issue-list-skeleton.css', './epic-section.css'],
})
export class EpicSection {
  readonly epic = input.required<Issue>();
  /** The person may change issues of this project (`mayWork`): the adder shows. */
  readonly canAdd = input(false);
  /** False in a project with sprints off: no sprint is read and the open issues have one head with no sprint word (sprints switch design). */
  readonly sprints = input(true);
  /** The epic's share moved: an issue joined or left it, by its status's category. */
  readonly counted = output<{ category: keyof ChildCounts; by: 1 | -1 }>();

  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  protected readonly uid = `wl-epic-section-${++sections}`;
  protected readonly addWords = ADD_WORDS;
  protected readonly addWordsShort = ADD_WORDS_SHORT;
  protected readonly narrow = narrowWindow();
  protected readonly doneName = $localize`Done`;
  /** A skeleton row for each open issue the epic counts (`skeletonRows`), so the card arrives near its height. */
  protected readonly placeholders = computed(() =>
    Array.from({ length: skeletonRows(this.epic().children) }, (_, i) => WIDTHS[i % WIDTHS.length]),
  );
  protected readonly skeletonHead = computed(() => openChildren(this.epic().children) > 0);
  protected readonly skeletonFold = computed(() => doneFold(this.epic().children));
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly sprintList = signal<readonly Sprint[]>([]);
  private readonly open = signal<readonly IssueListItem[]>([]);
  protected readonly done = signal<readonly IssueListItem[]>([]);
  protected readonly doneCursor = signal<string | null>(null);
  protected readonly doneOpen = signal(false);
  protected readonly moreBusy = signal(false);
  protected readonly capped = signal(false);
  private readonly key = computed(() => this.epic().key);
  protected readonly sizerKey = computed(() => `${this.projectKey()}-0000`);
  private readonly projectKey = computed(() => this.epic().projectKey);
  private run = 0;

  /** The open issues by sprint, in the sprints' order, then the backlog; a section only where there are issues. */
  protected readonly sections = computed<Section[]>(() => {
    const sprints = this.sprintList();
    const planned = sprints.findIndex((sprint) => sprint.state === 'planned');
    const rows = (number: number | null) =>
      this.open().filter((item) => (item.sprint?.number ?? null) === number);
    const shown: Section[] = sprints.map((sprint, index) => ({
      id: `${this.uid}-s${sprint.number}`,
      head: sprintHead(sprint, index, planned),
      rows: rows(sprint.number),
    }));
    // A sprint the list names that the sprints' read did not (opened meanwhile): after the known ones, as a planned one.
    const known = new Set(sprints.map((sprint) => sprint.number));
    for (const item of this.open()) {
      const sprint = item.sprint;
      if (!sprint || known.has(sprint.number)) continue;
      known.add(sprint.number);
      shown.push({
        id: `${this.uid}-s${sprint.number}`,
        head: $localize`${sprintName(sprint)}:sprint:, planned`,
        rows: rows(sprint.number),
      });
    }
    shown.push({
      id: `${this.uid}-backlog`,
      head: this.sprints() ? $localize`Backlog, not planned yet` : $localize`Not done yet`,
      rows: rows(null),
    });
    return shown.filter((section) => section.rows.length > 0);
  });

  // The adder.
  protected readonly text = signal('');
  protected readonly note = signal<string | null>(null);
  private readonly found = signal<readonly IssueListItem[]>([]);
  /** The chosen option's place; -1 while nothing is chosen, so Enter creates. */
  protected readonly active = signal(-1);
  private busy = false;
  private draft = newId();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private searchRun = 0;

  /** The found issues that may join (standard, not in this epic already), then "Create “…” in this epic" while something is typed. */
  protected readonly options = computed<Option[]>(() => {
    if (!this.text().trim()) return [];
    const epic = this.key();
    const found = this.found()
      .filter((item) => item.type.level === 'standard' && item.parent?.key !== epic)
      .map((item) => ({ key: item.key, item }));
    return [...found, { key: 'new', item: null }];
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        this.doneOpen.set(false);
        this.clearField();
        void this.load(key, false);
      });
    });
    // The page read its epic again for a change made in a pane over it (issue preview plan, call 13): the rows too, quietly.
    const page = inject(IssueStore, { optional: true });
    effect(() => {
      if (page?.readsAgain()) untracked(() => void this.load(this.key(), true));
    });
    inject(DestroyRef).onDestroy(() => {
      this.run++;
      this.stopSearch();
    });
  }

  /** Try again goes with the failed state: focus goes to the section's heading. */
  protected retry(): void {
    void this.load(this.key(), false);
    refocusAfterRender(this.injector, this.host, () => this.host.querySelector('h2'));
  }

  /** Reads the sprints and the epic's issues: the cursor followed to the first done row (or the end, or 500 open), so every section is complete when it shows. Quietly (after an add, a create or an Undo, a live read) the rows shown stay until the answer, and a failure keeps them. Every read takes the sprints too: a quiet one may take over the first read's answer, and a sprint may have started since. */
  private load(key: string, quiet: boolean): Promise<void> {
    const run = ++this.run;
    if (!quiet) this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const [sprints, walked] = await Promise.all([
        this.sprints()
          ? this.api.get(
              `/projects/${encodeURIComponent(this.projectKey())}/sprints`,
              sprintListSchema,
            )
          : NO_SPRINTS,
        this.walk(key, run),
      ]);
      if (run !== this.run) return;
      if (!sprints.ok || walked === null) {
        // A quiet read that took over the first one has nothing shown to keep.
        if (!quiet || this.state() === 'loading') this.state.set('failed');
        return;
      }
      this.sprintList.set(sprints.data.sprints);
      this.open.set(walked.open);
      this.done.set(walked.done);
      this.capped.set(walked.capped);
      this.doneCursor.set(walked.capped ? null : walked.cursor);
      this.state.set('ready');
    });
  }

  private async walk(
    key: string,
    run: number,
  ): Promise<{
    open: IssueListItem[];
    done: IssueListItem[];
    cursor: string | null;
    capped: boolean;
  } | null> {
    const open: IssueListItem[] = [];
    const done: IssueListItem[] = [];
    let cursor: string | null = null;
    do {
      const answer: ApiResult<{ items: IssueListItem[]; nextCursor: string | null }> =
        await this.api.get(this.listPath(key, FIRST_PAGE, cursor), issueListSchema);
      if (run !== this.run || !answer.ok) return null;
      for (const item of answer.data.items) (isDone(item) ? done : open).push(item);
      cursor = answer.data.nextCursor;
    } while (cursor !== null && done.length === 0 && open.length < OPEN_CAP);
    // ponytail: exactly 500 open issues with done ones after them read as capped; a sixth read would tell, for a sentence that is still true.
    return { open, done, cursor, capped: done.length === 0 && cursor !== null };
  }

  private listPath(key: string, limit: number, cursor: string | null): string {
    const base = `/projects/${encodeURIComponent(this.projectKey())}/issues?epic=${encodeURIComponent(key)}&limit=${limit}`;
    return cursor === null ? base : `${base}&cursor=${encodeURIComponent(cursor)}`;
  }

  /** "Show more" of what is done: the same cursor, 50 at a time; focus goes to the first row that arrived when the button leaves. */
  protected async more(): Promise<void> {
    const cursor = this.doneCursor();
    if (cursor === null || this.moreBusy()) return;
    const run = this.run;
    const before = this.done().length;
    this.moreBusy.set(true);
    const answer = await trackPending(this.tasks, () =>
      this.api.get(this.listPath(this.key(), DONE_PAGE, cursor), issueListSchema),
    );
    this.moreBusy.set(false);
    if (run !== this.run || !answer.ok) return;
    this.done.update((rows) => [...rows, ...answer.data.items]);
    this.doneCursor.set(answer.data.nextCursor);
    refocusAfterRender(
      this.injector,
      this.host,
      () => this.host.querySelectorAll<HTMLAnchorElement>('.done-list > li a')[before] ?? null,
    );
  }

  // The adder.

  protected typed(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.text.set(value);
    this.active.set(-1);
    this.note.set(null);
    this.query(value);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!count) return;
        event.preventDefault();
        this.active.update((now) =>
          event.key === 'ArrowDown' ? (now + 1) % count : now <= 0 ? count - 1 : now - 1,
        );
        return;
      case 'Enter':
        event.preventDefault();
        if (!event.repeat) void this.enter(this.active());
        return;
      case 'Escape':
        if (!this.text()) return;
        event.preventDefault();
        event.stopPropagation();
        this.clearField();
        return;
    }
  }

  /** A press on an option: its mousedown is held, so the field keeps focus; its click chooses it, as Enter does. */
  protected press(event: MouseEvent): void {
    const option = (event.target as Element | null)?.closest<HTMLElement>('[data-option]');
    if (!option) return;
    event.preventDefault();
    if (event.type === 'click') void this.enter(Number(option.dataset['option']));
  }

  /** Enter: a chosen issue joins; the chosen "Create…", or nothing chosen, creates an issue with the typed text as its title (a typed key too: the design's rule). */
  private async enter(index: number): Promise<void> {
    if (this.busy) return;
    const title = this.text().trim();
    if (!title) return;
    this.busy = true;
    try {
      const chosen = this.options()[index];
      if (chosen?.item) return await this.add(chosen.item);
      await this.create(title);
    } finally {
      this.busy = false;
    }
  }

  private async add(item: IssueListItem): Promise<void> {
    this.note.set(null);
    const result = await trackPending(this.tasks, () =>
      this.api.post(
        `/projects/${encodeURIComponent(this.projectKey())}/order`,
        { keys: [item.key], parent: this.key() },
        orderPlacedSchema,
      ),
    );
    if (!result.ok) {
      this.note.set(this.addRefusal(result, item.key));
      return;
    }
    this.clearField();
    const move = result.data.move;
    const undo = move ? { label: UNDO, run: () => void this.undo(item, move) } : undefined;
    this.toasts.show(added(item.key), 'done', undefined, undo);
    if (move) this.counted.emit({ category: shareKey(item.status), by: 1 });
    void this.load(this.key(), true);
  }

  private async create(title: string): Promise<void> {
    this.note.set(null);
    if (title.length > TITLE_MAX) {
      this.note.set(TITLE_LONG);
      return;
    }
    const result = await trackPending(this.tasks, () =>
      this.api.post(
        `/projects/${encodeURIComponent(this.projectKey())}/issues`,
        { id: this.draft, title, parentId: this.epic().id },
        issueSchema,
      ),
    );
    if (!result.ok) {
      this.note.set(this.createRefusal(result));
      return;
    }
    this.draft = newId();
    this.clearField();
    const key = result.data.key;
    this.toasts.show(created(key), 'done', ['/issues', key]);
    this.counted.emit({ category: shareKey(result.data.status), by: 1 });
    void this.load(this.key(), true);
  }

  /** The toast's Undo of an add: the server puts back the epic the issue had (or none); said in a toast either way, the rows read again, focus back in the field when the toast took it. */
  private async undo(item: IssueListItem, move: string): Promise<void> {
    const result = await trackPending(this.tasks, () =>
      this.api.post(
        `/projects/${encodeURIComponent(this.projectKey())}/undo`,
        { key: item.key, move },
        undoneSchema,
      ),
    );
    if (result.ok) {
      this.toasts.show(parentSaid(item.key, result.data.parent?.title ?? null), 'done');
      this.counted.emit({ category: shareKey(item.status), by: -1 });
    } else {
      const why = undoReason(result);
      this.toasts.show(
        why.reason === 'not_saved'
          ? undoNotSaved(item.key)
          : undoMessage(why.reason, 'issue', item.key, { epic: why.epic ?? '' }),
      );
    }
    void this.load(this.key(), true);
    refocusAfterRender(this.injector, this.host, () => this.field()?.nativeElement ?? null);
  }

  private addRefusal(result: Extract<ApiResult<unknown>, { ok: false }>, key: string): string {
    const fields = result.status === 422 ? result.error.fields : undefined;
    if (result.error.code === 'project_archived') return ARCHIVED;
    if (result.status === 403 || result.status === 404) return SAVE_MESSAGES.forbidden;
    if (fields?.['parent']) return epicGone(this.key());
    if (fields?.['keys'] === 'epic') return isEpic(key);
    if (result.status === 409 || result.status === 422) return gone(key);
    return notAdded(key);
  }

  private createRefusal(result: Extract<ApiResult<unknown>, { ok: false }>): string {
    const fields = result.status === 422 ? result.error.fields : undefined;
    if (result.error.code === 'project_archived') return ARCHIVED;
    if (result.status === 403 || result.status === 404) return SAVE_MESSAGES.forbidden;
    if (fields?.['title']) return TITLE_LONG;
    if (fields?.['parentId']) return epicGone(this.key());
    return NOT_CREATED;
  }

  /** The project's issues by part of the title or the start of the key, from two characters, 150 ms after the last change; an older answer is dropped, a failed one keeps what was found. */
  private query(raw: string): void {
    const text = raw.trim().replace(/\s+/g, ' ').slice(0, TEXT_MAX);
    this.stopSearch();
    const run = ++this.searchRun;
    if (text.length < 2) {
      this.found.set([]);
      return;
    }
    this.timer = setTimeout(async () => {
      const answer = await trackPending(this.tasks, () =>
        this.api.get(
          `/projects/${encodeURIComponent(this.projectKey())}/issues?text=${encodeURIComponent(text)}&limit=${SEARCH_PAGE}`,
          issueListSchema,
        ),
      );
      if (run === this.searchRun && answer.ok) this.found.set(answer.data.items);
    }, SEARCH_DEBOUNCE_MS);
  }

  private stopSearch(): void {
    clearTimeout(this.timer);
    this.searchRun++;
  }

  private clearField(): void {
    this.stopSearch();
    const field = this.field()?.nativeElement;
    // Also the field itself: an answer before the typed text was drawn would leave the binding unchanged.
    if (field) field.value = '';
    this.text.set('');
    this.found.set([]);
    this.active.set(-1);
  }
}
