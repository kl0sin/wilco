import { Component, PendingTasks, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CreateProject, TemplateName, Visibility } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import {
  CreateProjectForm,
  DESCRIPTION_RULE,
  KEY_RULE,
  NAME_RULE,
  type ProjectErrors,
} from './create-project-form';
import { ProjectsStore } from './projects.store';
import { TEMPLATES, TEMPLATE_NAMES } from './templates';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { TypeIcon } from '../ui/atoms/type-icon';
import { Page } from '../ui/layout/page';
import { Split } from '../ui/layout/split';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { SessionStore } from '../session/session.store';

/** The new-project page (new-project mockup): a container that sends what the form gives, puts the server's answer next to the field it is about, says in a toast what no field explains, and opens the new project. The aside says what the chosen template brings and who will see the project. A person who may not create projects (a Member) reads that only Owners and Admins do, with the way back to Projects, instead of a form the server would refuse. */
@Component({
  selector: 'app-new-project-page',
  imports: [
    RouterLink,
    CreateProjectForm,
    Icon,
    LinkDirective,
    TypeIcon,
    Page,
    Split,
    PageHeader,
    PageState,
  ],
  templateUrl: './new-project-page.html',
  styles: `
    aside {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      color: var(--text2);
    }
    h2 {
      margin-block-end: var(--space-10);
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--space-8);
    }
    li > span {
      display: flex;
    }
    p {
      margin: 0;
    }
  `,
})
export class NewProjectPage {
  private readonly store = inject(ProjectsStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  /** A signed-in person without the create rule (a Member). Only while the session is read: on the way out (sign-out, a lapsed session) it has no rules for a moment, and an Owner must not see the refusal flash. */
  protected readonly refused = computed(
    () => this.session.status() === 'ready' && !this.session.can('create', 'Project'),
  );
  /** One Ideas board an organisation (ideas design, "One per organisation"): its template is offered only while there is none, archived or not. */
  protected readonly templateNames = computed(() =>
    this.session.ideasBoard() ? TEMPLATE_NAMES.filter((name) => name !== 'ideas') : TEMPLATE_NAMES,
  );
  protected readonly template = signal<TemplateName>('software');
  protected readonly visibility = signal<Visibility>('organisation');
  protected readonly summary = computed(() => TEMPLATES[this.template()]);
  protected readonly brings = computed(
    () => $localize`With the ${this.summary().heading}:template: template`,
  );
  protected readonly errors = signal<ProjectErrors>({});
  /** A create is on its way: a second submit (a double click, Enter again) sends nothing. */
  protected readonly busy = signal(false);

  protected create(project: CreateProject): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errors.set({});
    // The last try's failure is old news once a new one is on its way.
    this.toasts.dismiss();
    this.tasks.run(async () => {
      try {
        const result = await this.store.create(project);
        if (result.ok) {
          this.toasts.dismiss();
          // The organisation has its Ideas board now: the session says so, as "Start the Ideas board" does, so New project stops offering it.
          if (project.template === 'ideas') await this.session.refresh();
          await this.router.navigateByUrl(`/projects/${result.data.key}`);
          return;
        }
        const { error } = result;
        const fields = error.fields ?? {};
        if (error.code === 'project_key_taken')
          this.errors.set({ key: $localize`This key is already used by another project.` });
        else if (fields['key'] || fields['name'] || fields['description'])
          this.errors.set({
            ...(fields['name'] ? { name: NAME_RULE } : {}),
            ...(fields['key'] ? { key: KEY_RULE } : {}),
            ...(fields['description'] ? { description: DESCRIPTION_RULE } : {}),
          });
        else if (result.status === 403)
          this.toasts.show($localize`Only Owners and Admins create projects.`);
        // One Ideas board an organisation: a retry never helps (flow scan 2026-12-18).
        else if (error.code === 'ideas_board_exists')
          this.toasts.show(
            $localize`The organisation already has its Ideas board. Pick another template.`,
          );
        else this.toasts.show($localize`The project could not be created. Try again.`);
      } finally {
        this.busy.set(false);
      }
    });
  }
}
