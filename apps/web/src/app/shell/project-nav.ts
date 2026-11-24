import { Component, computed, effect, inject, untracked } from '@angular/core';
import { Router, RouterLink, isActive } from '@angular/router';
import { ProjectsStore } from '../projects/projects.store';
import { Icon, type IconName } from '../ui/atoms/icon';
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

/** The open project's views in the sidebar (design 2026-11-23): Issues (the issue list, and the issue pages of the project), Backlog, Board, Members and Settings (its sections too), the current one marked with `aria-current="page"`, in a `nav` named "Project". Shown on the project's pages and on its issues' pages. Deferred with the switcher: it reads the person's project list, which eager code may not load. */
@Component({
  selector: 'app-project-nav',
  imports: [RouterLink, Icon],
  template: `
    @if (shown() ? links() : null; as links) {
      <nav class="wl-nav" aria-label="Project" i18n-aria-label>
        @for (link of links; track link.label) {
          <a
            class="wl-nav-link"
            [routerLink]="link.link"
            [attr.aria-current]="link.current() ? 'page' : null"
            [attr.data-tip]="link.label"
            ><app-icon [name]="link.icon" [size]="16" /><span class="wl-nav-label">{{
              link.label
            }}</span></a
          >
        }
      </nav>
    }
  `,
  styles: `
    :host {
      display: contents;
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
  /** Each link with whether it is the page shown, by the router's `isActive` on the link's own address (as the settings nav), so a renamed route cannot lose its mark; an issue page belongs to Issues (sprint frame 19), a settings section to Settings. */
  protected readonly links = computed(() => {
    const key = this.key();
    if (key === null) return null;
    const entry = (
      label: string,
      icon: IconName,
      link: readonly string[],
      paths: 'exact' | 'subset' = 'exact',
    ) => ({
      label,
      icon,
      link,
      current: isActive(this.router.createUrlTree([...link]), this.router, {
        paths,
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }),
    });
    const issues = entry($localize`Issues`, 'issues', ['/projects', key]);
    const onIssue = computed(() => this.url().startsWith('/issues/'));
    return [
      { ...issues, current: computed(() => issues.current() || onIssue()) },
      entry($localize`Backlog`, 'tray', ['/projects', key, 'backlog']),
      entry($localize`Board`, 'board', ['/projects', key, 'board']),
      entry($localize`Members`, 'members', ['/projects', key, 'members']),
      entry($localize`Settings`, 'settings', ['/projects', key, 'settings'], 'subset'),
    ];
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
