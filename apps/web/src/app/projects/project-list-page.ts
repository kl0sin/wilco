import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ProjectList } from './project-list';
import { ProjectsStore } from './projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

/** The project list (projects mockup): a container that loads the list and picks the state; the rows are `ProjectList`'s. */
@Component({
  selector: 'app-project-list-page',
  imports: [RouterLink, ButtonDirective, Page, PageHeader, PageState, EmptyState, ProjectList],
  templateUrl: './project-list-page.html',
})
export class ProjectListPage {
  protected readonly store = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  protected readonly mayCreate = () => this.session.can('create', 'Project');
  protected readonly retry = new Retry();
  /** Rows fade in only when they arrive after the placeholder; a list the store already holds comes with the page (4.2). */
  protected readonly stagger = this.store.projects() === null;
  /** None while loading or after a failure: what to say depends on the answer. */
  protected readonly lead = computed(() => {
    const projects = this.store.projects();
    if (this.store.failed() || projects === null) return undefined;
    return projects.length === 0
      ? $localize`Nothing here yet.`
      : $localize`Pick a project to open its issues.`;
  });

  constructor() {
    void this.store.load();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }
}
