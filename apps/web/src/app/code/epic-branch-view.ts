import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CodeEpicBranch, CodeEpicRepository } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { TypeIcon } from '../ui/atoms/type-icon';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';
import { Disclosure } from '../ui/molecules/disclosure';
import { CodeGlyph } from './code-glyph';
import { PR_STATE } from './code-words';
import {
  SHARE_LABEL,
  epicShare,
  headState,
  looseWhere,
  needs,
  shortRepository,
  stretches,
} from './epic-branch-words';

/**
 * The epic's branch as its page draws it under the page header (design 2026-12-18-wilco-epic-branch, "The page"; prototype H5): the branch per repository with where it stands against main, the share line (main in ink, only in the branch in the epic's colour, 0 % parts left out), "Needs action" (the branch's own pull request into main first; a face only beside the assignee who must act; the ready line in ink with a check, never orange), "History, newest first" (the lanes main in ink and the epic's branch in its colour in a 40 px gutter, headed stretches newest first, each child that skipped the branch on its own line) and folded "Commits that name no issue". Presentational: the page hands it the read; the styleguide its samples.
 */
@Component({
  selector: 'app-epic-branch-view',
  host: { '[style.--eb-ink]': 'ink()', '[style.--eb-key-chars]': 'keyChars()' },
  imports: [CodeGlyph, Disclosure, Face, Icon, IssueKey, RouterLink, TypeIcon],
  templateUrl: './epic-branch-view.html',
  styleUrls: ['./epic-branch-view.css', './epic-branch-lanes.css', './epic-branch-rows.css'],
})
export class EpicBranchView {
  /** An epic with a branch in at least one repository. */
  readonly branch = input.required<CodeEpicBranch>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** The epic's colour, its tag's ink: the lane of the epic's branch, its dots and joins, the share's "only in the branch". */
  protected readonly ink = computed(() => `var(--epic-${this.branch().epic.color}-ink)`);
  /** The longest key (or the number of the pull request into main) the rows show, in letters. */
  protected readonly keyChars = computed(() => {
    const b = this.branch();
    const numbers = b.repositories.map((r) => `#${r.intoMain?.number ?? ''}`);
    return Math.max(
      7,
      ...[...b.children.map((child) => child.key), ...numbers].map((key) => key.length),
    );
  });
  protected readonly share = computed(() => epicShare(this.branch()));
  protected readonly parts = computed(() => needs(this.branch(), this.now(), this.locale));
  protected readonly histories = computed(() => {
    const b = this.branch();
    return b.repositories.map((r) => ({
      name: shortRepository(r.repository),
      stretches: stretches(r, b, this.now(), this.locale),
    }));
  });
  /** Commits that name no issue, every repository's, newest first, each with its repository's name (said with two: "in main with" one number may be two pull requests). */
  protected readonly loose = computed(() =>
    this.branch()
      .repositories.flatMap((r) =>
        r.loose.map((c) => ({ ...c, repository: shortRepository(r.repository) })),
      )
      .sort((a, b) => b.at.localeCompare(a.at)),
  );
  /** The branch's name once when every repository uses it. */
  protected readonly sameName = computed(() => {
    const repositories = this.branch().repositories;
    return repositories.every((r) => r.branch === repositories[0]?.branch);
  });
  protected readonly prState = PR_STATE;
  protected readonly shareLabel = SHARE_LABEL;
  protected readonly short = shortRepository;
  protected readonly looseWhere = looseWhere;

  protected headState(r: CodeEpicRepository): string {
    return headState(r, this.now(), this.locale);
  }

  protected looseBy(c: CodeEpicRepository['loose'][number]): string {
    return `${c.author.name}, ${relativeTime(new Date(c.at), this.now(), this.locale)}`;
  }

  protected rowsLabel(name: string): string {
    return $localize`${name}:repository:: history, newest first`;
  }
}
