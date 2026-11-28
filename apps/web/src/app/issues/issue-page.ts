import { Component, DestroyRef, computed, inject, input, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Issue } from '@wilco/contracts';
import { DeletedIssues } from '../api/deleted-issues';
import { CommandRegistry } from '../commands/command-registry';
import { forgetIssue, rememberIssue } from '../commands/recent-issues';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { Page } from '../ui/layout/page';
import { IssueWork } from './issue-work';

/** A link to one comment: `#comment-<uuid>`. */
const COMMENT_FRAGMENT = /^comment-([0-9a-f-]{36})$/;

/** The issue page (the route `issues/:key`): `app-issue-work` in the reading page with the crumbs, and what belongs to the address (issue preview design, "One renderer"): the route's key, a comment's fragment and its link written into the address, Recent, the command menu's verbs, and after a delete the issue list with the toast and its Undo. */
@Component({
  selector: 'app-issue-page',
  imports: [RouterLink, LinkDirective, Icon, ProjectTile, Page, IssueWork],
  template: `
    <app-page width="reading">
      <app-issue-work
        [key]="key()"
        [land]="land()"
        (shown)="remember($event)"
        (gone)="leave($event)"
        (deletedAgain)="forget($event)"
        (commentLink)="writeLink($event)"
      >
        <ng-template let-issue let-project="project" let-idea="idea">
          @if (idea) {
            <!-- An idea's crumbs (ideas design): Ideas › its title, cut with an ellipsis on one line. -->
            <nav crumb class="wl-crumbs idea-crumbs" aria-label="Breadcrumb" i18n-aria-label>
              <a appLink tone="crumb" routerLink="/ideas" i18n>Ideas</a>
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <span class="epic-crumb" [attr.aria-current]="'page'"
                ><span class="cut">{{ issue.title }}</span></span
              >
            </nav>
          } @else if (project) {
            <nav crumb class="wl-crumbs" aria-label="Breadcrumb" i18n-aria-label>
              <a appLink tone="crumb" [routerLink]="['/projects', project.key]"
                ><app-project-tile [project]="project" [size]="28" />{{ project.name }}</a
              >
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <a appLink tone="crumb" [routerLink]="['/projects', project.key]" i18n>Issues</a>
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              @if (issue.parent; as parent) {
                <!-- Its epic (epics design, "The web: the epic page"): a plain crumb, its name cut at the crumb's width. -->
                <a
                  appLink
                  tone="crumb"
                  class="epic-crumb"
                  [routerLink]="['/issues', parent.key]"
                  [title]="parent.title"
                  ><span class="cut">{{ parent.title }}</span></a
                >
                <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              }
              <span [attr.aria-current]="'page'">{{ issue.key }}</span>
            </nav>
          }
        </ng-template>
      </app-issue-work>
    </app-page>
  `,
  styles: `
    /* The epic's crumb: a long name ends in an ellipsis where the crumb strip runs out. */
    .epic-crumb {
      max-inline-size: 100%;
    }
    .idea-crumbs {
      flex-wrap: nowrap;
    }
    .idea-crumbs .epic-crumb {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .epic-crumb .cut {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  private readonly work = viewChild(IssueWork);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly toasts = inject(ToastService);
  private readonly deletedIssues = inject(DeletedIssues);
  /** The address's fragment: a link to one comment lands on it (comments design "A link to one comment"). */
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  protected readonly land = computed(
    () => COMMENT_FRAGMENT.exec(this.fragment() ?? '')?.[1] ?? null,
  );
  /** The issue last shown: its project is where a delete leads. */
  private shownIssue: Issue | null = null;

  constructor() {
    // The command menu's verbs for the issue on screen; "Loading DSP-14…" until the container is drawn.
    inject(CommandRegistry).provide(
      computed(
        () =>
          this.work()?.commands() ?? {
            subject: { key: this.key(), title: null },
            loading: true,
            verbs: [],
          },
      ),
      inject(DestroyRef),
    );
  }

  /** The command menu's Recent: the issue shown goes first, and again with what each change made of it (its title, its status). */
  protected remember(issue: Issue): void {
    this.shownIssue = issue;
    const { key, title, status } = issue;
    const { name, color, category } = status;
    rememberIssue(this.session.person()?.id, { key, title, status: { name, color, category } });
  }

  /** Deleted again by a restore's Undo: out of Recent, where the live page had put it back. */
  protected forget(key: string): void {
    forgetIssue(this.session.person()?.id, key);
  }

  /** Deleted from this page (deleted issues design, "Delete on the issue page"): out of Recent, the issue list, then the toast with Undo, which the root service runs since this page is gone by then. */
  protected async leave(key: string): Promise<void> {
    forgetIssue(this.session.person()?.id, key);
    const project = this.shownIssue?.projectKey ?? key.slice(0, key.lastIndexOf('-'));
    const left = await this.router.navigate(['/projects', project]);
    if (!left) return;
    const shownOn = this.router.url;
    const undo = this.deletedIssues;
    this.toasts.show($localize`${key}:key: deleted.`, 'done', undefined, {
      label: $localize`Undo`,
      run: () => void undo.undoDelete(key, shownOn),
    });
  }

  /** A plain click on a comment's time (plan decision 25): the address names the comment. */
  protected writeLink(id: string): void {
    this.location.replaceState(`/issues/${encodeURIComponent(this.key())}#comment-${id}`);
  }
}
