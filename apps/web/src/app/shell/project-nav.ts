import { Component, computed, effect, inject, untracked } from '@angular/core';
import { Router, RouterLink, isActive } from '@angular/router';
import { ProjectsStore } from '../projects/projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { currentUrl, projectKeyOf } from './current-url';

/** Whether a project page shows the project's own bar parts (the switcher, the project nav): while the person's project list is not known or could not be read, yes; once it is known, only for a project in it, so a missing project shows none (backlog-c frame 07). */
export function projectShown(
  key: string | null,
  projects: readonly { key: string }[] | null,
  failed: boolean,
): boolean {
  if (key === null) return false;
  return projects === null || failed || projects.some((project) => project.key === key);
}

/** The open project's pages in the top bar (plan 2A decision 33, backlog-c frame 01): "Issues" (the issue list, and the issue pages that belong to it: sprint frame 19), "Board" (plan P2B decision 34, board-c frame 01) and "Backlog", the current one ink with `aria-current="page"`, in a `nav` named "Project"; on the project's other pages (members, settings) none is current. Under 900 it takes its own line under the bar (backlog-c frame 24). Deferred with the switcher: it reads the person's project list, which eager code may not load. */
@Component({
  selector: 'app-project-nav',
  imports: [RouterLink, ButtonDirective],
  template: `
    @if (shown() ? links() : null; as links) {
      <nav aria-label="Project" i18n-aria-label>
        <a
          appButton="ghost"
          size="md"
          [routerLink]="links.issues.link"
          [attr.aria-current]="links.issues.current() ? 'page' : null"
          i18n
          >Issues</a
        >
        <a
          appButton="ghost"
          size="md"
          [routerLink]="links.board.link"
          [attr.aria-current]="links.board.current() ? 'page' : null"
          i18n
          >Board</a
        >
        <a
          appButton="ghost"
          size="md"
          [routerLink]="links.backlog.link"
          [attr.aria-current]="links.backlog.current() ? 'page' : null"
          i18n
          >Backlog</a
        >
      </nav>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    nav {
      display: flex;
      gap: var(--space-4);
      font-weight: var(--fw-medium);
      color: var(--text2);
    }
    /* Its own line under the bar's first line (top-bar.ts), after the face. */
    @media (width < 900px) {
      nav {
        order: 1;
        flex-basis: 100%;
        padding-block-end: var(--space-12);
      }
    }
  `,
})
export class ProjectNav {
  private readonly store = inject(ProjectsStore);
  private readonly router = inject(Router);
  private readonly url = currentUrl();
  protected readonly key = computed(() => projectKeyOf(this.url()));
  protected readonly shown = computed(() =>
    projectShown(this.key(), this.store.projects(), this.store.failed()),
  );
  /** Each link with whether it is the page shown, by the router's `isActive` on the link's own address (as the settings nav), so a renamed route cannot lose its mark; an issue page belongs to Issues (sprint frame 19). */
  protected readonly links = computed(() => {
    const key = this.key();
    if (key === null) return null;
    const entry = (link: readonly string[]) => ({
      link,
      current: isActive(this.router.createUrlTree([...link]), this.router, {
        paths: 'exact',
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }),
    });
    const issues = entry(['/projects', key]);
    const onIssue = computed(() => this.url().startsWith('/issues/'));
    return {
      issues: { ...issues, current: computed(() => issues.current() || onIssue()) },
      board: entry(['/projects', key, 'board']),
      backlog: entry(['/projects', key, 'backlog']),
    };
  });
  /** The project the list was asked for again because it did not hold it (a project made visible after the list was read): once per key. */
  private askedAgainFor: string | null = null;

  constructor() {
    effect(() => {
      const key = this.key();
      const projects = this.store.projects();
      const failed = this.store.failed();
      untracked(() => {
        if (key === null) return;
        void this.store.ensure();
        if (projects === null || failed || this.askedAgainFor === key) return;
        if (projects.some((project) => project.key === key)) return;
        this.askedAgainFor = key;
        void this.store.load();
      });
    });
  }
}
