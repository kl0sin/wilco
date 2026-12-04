import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ProjectList } from './project-list';
import { ProjectsStore } from './projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Disclosure } from '../ui/molecules/disclosure';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

/** The project list (projects mockup): a container that loads the list and picks the state; the rows are `ProjectList`'s. */
@Component({
  selector: 'app-project-list-page',
  imports: [
    RouterLink,
    ButtonDirective,
    Disclosure,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    ProjectList,
  ],
  styles: `
    /* The archived card lines up with the list above it (settings-issue-fields frames 12 and 13), not with the toggle's words. */
    .archived {
      --disclosure-indent: 0;
      margin-block-start: var(--space-24);
    }
    .archived app-project-list {
      margin-block-start: var(--space-12);
    }
  `,
  templateUrl: './project-list-page.html',
})
export class ProjectListPage {
  protected readonly store = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  protected readonly mayCreate = () => this.session.can('create', 'Project');
  protected readonly retry = new Retry();
  /** Rows fade in only when they arrive after the placeholder; a list the store already holds comes with the page (4.2). */
  protected readonly stagger = this.store.projects() === null;
  /** The delivery projects: the Ideas board is reached from Ideas in the sidebar (ideas design, "Where Ideas sits"). */
  private readonly projects = computed(
    () => this.store.projects()?.filter((project) => project.kind !== 'ideas') ?? null,
  );
  /** The projects that are not archived (null while the list is on its way); the archived ones wait in a closed disclosure after them. */
  protected readonly active = computed(
    () => this.projects()?.filter((project) => project.archivedAt === null) ?? null,
  );
  protected readonly archived = computed(
    () => this.projects()?.filter((project) => project.archivedAt !== null) ?? [],
  );
  /** None while loading, after a failure, or with no project to pick (the block under the header says it). */
  protected readonly lead = computed(() => {
    const projects = this.active();
    if (this.store.failed() || !projects?.length) return undefined;
    return $localize`Pick a project to open its issues.`;
  });
  /** Every project is archived: the block's lead, for those who may start a new one and for those who ask. */
  protected readonly archivedLead = {
    create: $localize`Open one under Archived to read it, or start a new one.`,
    ask: $localize`Open one under Archived to read it. Ask an Owner or Admin for a new one.`,
  };

  constructor() {
    void this.store.load();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }
}
