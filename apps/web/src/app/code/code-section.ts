import { Clipboard } from '@angular/cdk/clipboard';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CodeBranch, CodeEpicRow, CodeIssue } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { NOW } from '../ui/format/now';
import { CodeGlyph } from './code-glyph';
import {
  PR_STATE,
  branchState,
  codeTime,
  copyBranchName,
  newestWords,
  prWords,
} from './code-words';
import { EpicBranchForm } from './epic-branch-form';
import { rowState, shortRepository } from './epic-branch-words';

let sections = 0;
/** The epic whose branch row was followed: Back to its page puts focus on the row again. */
let followed: string | null = null;

/** The issue's Code section (code-and-releases design, "The Code section"; round 2 of the prototype): one card between Linked issues and Activity, loaded with `@defer` from its own chunk. With code, its head is one line and the toggle (a real button in the heading, `aria-expanded`): the chevron, "Code", "Pull requests 2 · Commits 7" (the second known exception to "no counts", bounded by this issue and equal to the rows below; a part only when not zero) and at the right the newest pull request's state in words. It starts folded on every issue. Unfolded, under a hairline: the pull requests, then "Commits" with "Show all commits" (or "Fold all commits"), the branches by repository, each a fold of its commits, and the direct commits. A fold opens at once, its chevron turns and its body fades in (opacity only); nothing animates height. With no code: one line, "Code", "No code yet." and "Copy branch name" (the name only in the toast). Commit lines are plain text: a key in one never becomes a link. Presentational: it reads nothing; the page hands it the issue's code. */
@Component({
  selector: 'app-code-section',
  host: { class: 'wl-code-section' },
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CodeGlyph,
    EpicBranchForm,
    Icon,
    MenuItem,
    MenuPanel,
    RouterLink,
  ],
  templateUrl: './code-section.html',
  styleUrls: ['./code-section.css', './code-commits.css', './epic-branch-row.css'],
})
export class CodeSection {
  readonly code = input.required<CodeIssue>();
  /** The issue's key: the fold starts closed again on every issue. */
  readonly issueKey = input.required<string>();
  /** What "Copy branch name" copies (`branchName` of the contracts, with the project's prefix). */
  readonly branchName = input.required<string>();
  /** An epic's branch (epic branch design, "The epic page: one row"): with a branch in a repository, one row under the head, "The epic's branch", a line per repository, a link to its page. The issue's code carries it for an epic (`code.epicBranch`), so the row comes with the card; this input stands in for it (the styleguide's samples). Null on a standard issue: the card is as it was. */
  readonly epicBranch = input<CodeEpicRow | null>(null);
  protected readonly epicRow = computed(() => this.epicBranch() ?? this.code().epicBranch ?? null);
  /** Whoever may edit the epic, in a project that is not archived: the head's ⋯ offers "Set the epic's branch…" while a repository has none found, or one was set by hand. */
  readonly canSetBranch = input(false);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(ToastService);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly id = `wl-code-${++sections}`;

  /** Drawn unfolded at first (the styleguide); the page always starts folded. */
  readonly startOpen = input(false);
  protected readonly open = linkedSignal({
    source: () => ({ key: this.issueKey(), open: this.startOpen() }),
    computation: ({ open }) => open,
  });
  /** The open branch folds, by repository and name; none on another issue. */
  protected readonly folds = linkedSignal<string, ReadonlySet<string>>({
    source: () => this.issueKey(),
    computation: () => new Set(),
  });
  protected readonly empty = computed(() => {
    const { pullRequests, branches, direct } = this.code();
    return !pullRequests.length && !branches.length && !direct.length;
  });
  protected readonly newest = computed(() =>
    newestWords(this.code().pullRequests, this.now(), this.locale),
  );
  /** The branches grouped by repository, in the order the API gives. */
  protected readonly repositories = computed(() => {
    const groups = new Map<string, CodeBranch[]>();
    for (const branch of this.code().branches)
      groups.set(branch.repository, [...(groups.get(branch.repository) ?? []), branch]);
    return [...groups].map(([name, branches]) => ({ name: short(name), branches }));
  });
  protected readonly allOpen = computed(() =>
    this.code().branches.every((branch) => this.folds().has(foldKey(branch))),
  );
  /** The row's lines: the branch, the repository's name when there are two, and where it stands against main. */
  protected readonly branchLines = computed(() => {
    const repositories = this.epicRow()?.repositories ?? [];
    return repositories.map((r) => ({
      branch: r.branch,
      repository: repositories.length > 1 ? shortRepository(r.repository) : null,
      state: rowState(r, this.now(), this.locale),
    }));
  });
  protected readonly menu = computed(() => {
    const epic = this.epicRow();
    return (
      this.canSetBranch() &&
      !!epic &&
      (epic.unbranched.length > 0 || epic.repositories.some((r) => r.found === 'hand'))
    );
  });
  /** "Set the epic's branch…" open; closed again on another issue. */
  protected readonly setting = linkedSignal({
    source: () => this.issueKey(),
    computation: () => false,
  });
  protected readonly positions = MENU_POSITIONS;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly prState = PR_STATE;
  protected readonly short = short;
  protected readonly foldKey = foldKey;

  protected toggle(): void {
    this.open.set(!this.open());
  }

  protected fold(branch: CodeBranch): void {
    const next = new Set(this.folds());
    const key = foldKey(branch);
    if (!next.delete(key)) next.add(key);
    this.folds.set(next);
  }

  protected foldAll(): void {
    this.folds.set(this.allOpen() ? new Set() : new Set(this.code().branches.map(foldKey)));
  }

  constructor() {
    // Back from the branch's page (or past it): the row it was opened from takes focus again, once the card is drawn with it.
    const router = inject(Router);
    afterNextRender(() => {
      if (followed !== this.issueKey()) return;
      followed = null;
      if (router.lastSuccessfulNavigation()?.trigger === 'popstate')
        this.host.querySelector<HTMLElement>('a.branch-row')?.focus();
    });
  }

  protected follow(): void {
    followed = this.issueKey();
  }

  /** Saved: focus on the row (now there); cancelled: back on ⋯. */
  protected closeSetting(saved: boolean): void {
    this.setting.set(false);
    // Saved: focus on the row; cleared to a key no branch carries, there is no row, so on ⋯ (review M2).
    afterNextRender(
      () =>
        (
          (saved && this.host.querySelector<HTMLElement>('a.branch-row')) ||
          this.host.querySelector<HTMLElement>('button.more')
        )?.focus(),
      { injector: this.injector },
    );
  }

  protected copy(): void {
    copyBranchName(this.clipboard, this.toasts, this.branchName());
  }

  protected openLabel(n: number): string {
    return $localize`Open #${n}:number: on GitHub`;
  }

  protected time(iso: string): string {
    return codeTime(new Date(iso), this.now(), this.locale);
  }

  protected prWords(index: number): string {
    return prWords(this.code().pullRequests[index]!, this.now(), this.locale);
  }

  protected branchWords(branch: CodeBranch): string {
    const state = branchState(branch.pullRequest, branch.deleted, branch.pushedSinceMerge);
    return branch.lastCommitAt
      ? $localize`${state}:state: · last commit ${this.time(branch.lastCommitAt)}:time:`
      : state;
  }
}

const foldKey = (branch: CodeBranch) => `${branch.repository}\n${branch.name}`;
/** "dispatch-team/dispatch-web" as the section names it: "dispatch-web". */
const short = (fullName: string) => fullName.slice(fullName.indexOf('/') + 1);
