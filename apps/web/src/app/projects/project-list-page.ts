import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ProjectsStore } from './projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

@Component({
  selector: 'app-project-list-page',
  imports: [RouterLink, ButtonDirective, Page, PageHeader, PageState, EmptyState],
  templateUrl: './project-list-page.html',
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
    }
    a.card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 16px 18px;
      color: var(--text);
      text-decoration: none;
    }
    .name {
      font-size: 16px;
      font-weight: 600;
    }
    .meta {
      display: flex;
      gap: 8px;
      color: var(--text2);
    }
  `,
})
export class ProjectListPage {
  protected readonly store = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  protected readonly mayCreate = () => this.session.can('create', 'Project');
  protected readonly retry = new Retry();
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
