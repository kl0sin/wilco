import {
  Component,
  PendingTasks,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { trackPending } from '../api/pending';
import { ProjectsStore } from '../projects/projects.store';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { TypeIcon } from '../ui/atoms/type-icon';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { CodeStore } from './code.store';
import { readState } from './code-words';
import { EpicBranchView } from './epic-branch-view';

/**
 * The epic's branch (design 2026-12-18-wilco-epic-branch, "The page"): a page of its own at `/issues/:key/branch`, so a link can be sent and Back works; the wide page width. The app's page header with the crumbs "Dispatch › Issues › DSP-180 › The epic's branch", the kicker (the epic's glyph, key and title) and the h1, then the view (`app-epic-branch-view`). While it reads, a skeleton holds the head and two cards; a failed read is the app's error state with Try again. Any 404 of the read (not an epic, deleted, an Ideas project's, unreadable), a project with no repository or an epic with no branch replaces the address with the issue's own, so a sent link lands where there is something to see and Back does not loop. Reads again when its tab comes back (code tables have no journal).
 */
@Component({
  selector: 'app-epic-branch-page',
  host: { '(document:visibilitychange)': 'returned()' },
  imports: [
    EpicBranchView,
    Icon,
    IssueKey,
    LinkDirective,
    Page,
    PageHeader,
    PageState,
    ProjectTile,
    RouterLink,
    TypeIcon,
  ],
  templateUrl: './epic-branch-page.html',
  styleUrl: './epic-branch-page.css',
})
export class EpicBranchPage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  private readonly code = inject(CodeStore);
  private readonly projects = inject(ProjectsStore);
  private readonly router = inject(Router);
  private readonly tasks = inject(PendingTasks);
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  /** What the page draws: an epic with a branch in at least one repository. */
  protected readonly branch = computed(() => {
    const read = this.code.epicBranch(this.key());
    return read?.connected && read.repositories.length ? read : null;
  });
  /** The project's tile in the crumbs, once the projects are read. */
  protected readonly project = computed(() => {
    const key = this.branch()?.epic.project.key;
    return this.projects.projects()?.find((one) => one.key === key) ?? null;
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        void this.projects.ensure();
        void this.load(key);
      });
    });
  }

  protected load(key = this.key()): Promise<void> {
    if (!this.branch()) this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const status = await this.code.loadEpicBranch(key);
      if (key !== this.key()) return;
      const state = readState(status, !!this.branch());
      // Nothing to see here: the issue's own page says what it says, and Back does not come back to this address.
      if (state === 'missing' || (state === 'ready' && !this.branch())) {
        await this.router.navigate(['/issues', key], { replaceUrl: true });
        return;
      }
      this.state.set(state);
    });
  }

  protected returned(): void {
    if (document.visibilityState === 'visible' && this.state() === 'ready') void this.load();
  }
}
