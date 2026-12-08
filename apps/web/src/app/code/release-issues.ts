import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  PendingTasks,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  epicListSchema,
  issueListSchema,
  type CodeRelease,
  type EpicSummary,
  type IssueListItem,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { NOW } from '../ui/format/now';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { CodeStore } from './code.store';
import { ReleaseMoves } from './release-moves';
import { howWords, targetDay } from './release-words';

type Row = CodeRelease['issues'][number];
const GROUPS = [
  { id: 'not_started', title: $localize`Not started` },
  { id: 'in_progress', title: $localize`In progress` },
  { id: 'done', title: $localize`Done` },
] as const;
const SEARCH_DEBOUNCE_MS = 200;
let lists = 0;

/**
 * A release's Issues (release planning design, "The release page", Issues): grouped Not started, In progress and Done by status category (a group with no rows draws no heading), each row with its status, key, title and the quiet word of how it came in ("planned", "joined on staging Fri", "moved from 2.6 by you · on staging"). On a planned release, for those who may plan: "More for DSP-244" (Move to each other planned release with its target, Take out of 2.5), "Add issues" (an adder that finds an issue by key or title and says where it is now) and "Add the epic's issues" (its issues in no release join; those planned elsewhere stay and are named). Every change toasts with Undo (`ReleaseMoves`). A kept suggestion of one of its issues is one line under the card. No count anywhere.
 */
@Component({
  selector: 'app-release-issues',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Icon,
    IssueKey,
    MenuItem,
    MenuPanel,
    RouterLink,
    StatusGlyph,
  ],
  // A press on an option: its mousedown is held, so the field keeps focus; its click chooses it, as Enter does (the epic section's adder).
  host: { '(mousedown)': 'press($event)', '(click)': 'press($event)' },
  templateUrl: './release-issues.html',
  styleUrls: ['./release-rows.css', './release-issues.css'],
})
export class ReleaseIssues {
  readonly release = input.required<CodeRelease>();
  readonly project = input.required<string>();
  readonly mayPlan = input(false);
  /** The project's planned releases, next first ("Move to", where an issue is now). */
  readonly planned = input<readonly { name: string; target: string | null }[]>([]);
  private readonly code = inject(CodeStore);
  private readonly moves = inject(ReleaseMoves);
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly uid = `wl-release-issues-${++lists}`;
  protected readonly positions = MENU_POSITIONS;
  protected readonly editable = computed(
    () => this.mayPlan() && this.release().state === 'planned',
  );
  protected readonly groups = computed(() =>
    GROUPS.map((group) => ({
      ...group,
      issues: this.release().issues.filter((one) => one.group === group.id),
    })).filter((group) => group.issues.length),
  );
  /** Where to move a row: the other planned releases. */
  protected readonly others = computed(() =>
    this.planned().filter((one) => one.name !== this.release().name),
  );
  /** A kept suggestion of this release's issues: one line under the card. */
  protected readonly kept = computed(() =>
    this.release().suggestions.filter(
      (one) => one.answer === 'keep' && one.from === this.release().name,
    ),
  );
  protected readonly adding = signal(false);
  protected readonly text = signal('');
  private readonly found = signal<readonly IssueListItem[]>([]);
  protected readonly active = signal(-1);
  protected readonly busy = signal(false);
  protected readonly epics = signal<readonly EpicSummary[] | null>(null);
  /** Each planned release's issues, as read: the adder says "in 2.7, moves here". */
  private readonly placed = computed(() => {
    const map = new Map<string, string>();
    for (const one of this.planned())
      for (const issue of this.code.release(this.project(), one.name)?.issues ?? [])
        if (issue.how.added !== 'cut' || one.name !== this.planned()[0]?.name)
          map.set(issue.key, one.name);
    return map;
  });
  protected readonly options = computed(() =>
    this.found()
      .filter(
        (one) => one.type.level !== 'epic' && this.placed().get(one.key) !== this.release().name,
      )
      .filter((one) => !this.release().issues.some((row) => row.key === one.key))
      .slice(0, 6)
      .map((one) => ({ item: one, now: this.placed().get(one.key) ?? null })),
  );
  protected readonly reader = computed(() => this.session.person()?.id ?? null);
  protected readonly env = computed(() => this.release().cutFrom?.name ?? '');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private searchRun = 0;

  protected how(row: Row): string {
    const release = this.release();
    const words = howWords(row.how, {
      env: release.cutFrom?.name ?? null,
      targetSetAt: release.targetSetAt,
      reader: this.session.person()?.id ?? null,
      now: this.now(),
      locale: this.locale,
    });
    // By environments, "· on staging" follows a planned row whose code is there.
    return release.cutFrom &&
      row.where === release.cutFrom.name &&
      row.how.added !== 'cut' &&
      row.how.added !== 'after'
      ? `${words} · ${$localize`on ${row.where}:environment:`}`
      : words;
  }

  /** By environments, a Done row of the next release whose code is not on `cutFrom` yet: Cut would leave it behind. */
  protected notThere(row: Row): string | null {
    const env = this.release().cutFrom;
    return env && row.group === 'done' && row.unfinished
      ? $localize`not on ${env.name}:environment:`
      : null;
  }

  protected day(iso: string | null): string {
    return iso === null ? $localize`no target yet` : targetDay(iso, this.locale);
  }

  protected moreLabel(key: string): string {
    return $localize`More for ${key}:key:`;
  }

  protected move(row: Row, to: string): Promise<boolean> {
    return this.leaving(row, () =>
      this.moves.set(this.project(), { release: to, keys: [row.key] }, (answer) =>
        answer.moved.length ? $localize`Moved ${row.key}:key: to ${to}:release:.` : null,
      ),
    );
  }

  protected takeOut(row: Row): Promise<boolean> {
    const from = this.release().name;
    return this.leaving(row, () =>
      this.moves.set(this.project(), { release: null, keys: [row.key] }, (answer) =>
        answer.moved.length
          ? $localize`Took ${row.key}:key: out of ${from}:release:. It stays out until someone plans it.`
          : null,
      ),
    );
  }

  /** A row that leaves takes its "More" away: focus goes to the next row's "More" (else the one before), else the Issues heading. */
  private async leaving(row: Row, change: () => Promise<boolean>): Promise<boolean> {
    const mores = () => [...this.host.querySelectorAll<HTMLElement>('.row .more')];
    const at = mores().findIndex(
      (one) => one.getAttribute('aria-label') === this.moreLabel(row.key),
    );
    const ok = await change();
    if (ok)
      refocusAfterRender(
        this.injector,
        this.host,
        () => {
          const left = mores();
          return left[at] ?? left[at - 1] ?? null;
        },
        () => this.host.querySelector<HTMLElement>(`#${this.uid}`),
      );
    return ok;
  }

  /** "Add the epic's issues": the epics, read when the menu first opens. */
  protected async openEpics(): Promise<void> {
    if (this.epics() !== null) return;
    const answer = await trackPending(this.tasks, () =>
      this.api.get(
        `/projects/${encodeURIComponent(this.project())}/epics?limit=100`,
        epicListSchema,
      ),
    );
    this.epics.set(answer.ok ? answer.data.items : []);
  }

  protected addEpic(epic: EpicSummary): Promise<boolean> {
    return this.moves.set(
      this.project(),
      { release: this.release().name, epic: epic.key },
      (answer) => {
        const stayed = answer.stayed
          .map((one) => $localize`${one.key}:key: stays in ${one.release}:release:, as planned.`)
          .join(' ');
        if (!answer.moved.length)
          return $localize`Every open issue of ${epic.title}:epic: is planned already.`;
        const added = $localize`Added the open issues of ${epic.title}:epic: that were in no release.`;
        return stayed ? `${added} ${stayed}` : added;
      },
    );
  }

  // The adder.

  protected toggleAdder(): void {
    this.adding.update((open) => !open);
    this.text.set('');
    this.found.set([]);
    if (this.adding())
      afterNextRender(() => this.host.querySelector<HTMLInputElement>('.find input')?.focus(), {
        injector: this.injector,
      });
    if (this.adding())
      for (const one of this.planned())
        if (this.code.release(this.project(), one.name) === undefined)
          void this.code.loadRelease(this.project(), one.name);
  }

  protected typed(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.text.set(value);
    this.active.set(-1);
    clearTimeout(this.timer);
    const run = ++this.searchRun;
    const text = value.trim();
    if (text.length < 2) {
      this.found.set([]);
      return;
    }
    this.timer = setTimeout(async () => {
      const answer = await trackPending(this.tasks, () =>
        this.api.get(
          `/projects/${encodeURIComponent(this.project())}/issues?text=${encodeURIComponent(text)}&limit=20`,
          issueListSchema,
        ),
      );
      if (run === this.searchRun && answer.ok) this.found.set(answer.data.items);
    }, SEARCH_DEBOUNCE_MS);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const count = this.options().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!count) return;
      event.preventDefault();
      this.active.update((now) =>
        event.key === 'ArrowDown' ? (now + 1) % count : now <= 0 ? count - 1 : now - 1,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = this.options()[Math.max(this.active(), 0)];
      if (chosen && !event.repeat) void this.add(chosen.item.key, chosen.now);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.adding.set(false);
      this.host.querySelector<HTMLElement>('.acts .add')?.focus();
    }
  }

  protected async add(key: string, from: string | null): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const to = this.release().name;
    const ok = await this.moves.set(this.project(), { release: to, keys: [key] }, (answer) =>
      !answer.moved.length
        ? null
        : from
          ? $localize`Added ${key}:key: to ${to}:release:, out of ${from}:from:.`
          : $localize`Added ${key}:key: to ${to}:release:.`,
    );
    this.busy.set(false);
    if (ok) {
      this.text.set('');
      this.found.set([]);
    }
  }

  protected press(event: MouseEvent): void {
    const option = (event.target as Element | null)?.closest<HTMLElement>('[data-option]');
    if (!option) return;
    event.preventDefault();
    const chosen = this.options()[Number(option.dataset['option'])];
    if (event.type === 'click' && chosen) void this.add(chosen.item.key, chosen.now);
  }

  protected movesWord(release: string): string {
    return $localize`in ${release}:release:, moves here`;
  }
}
