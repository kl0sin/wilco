import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ProjectsStore } from '../projects/projects.store';
import { currentUrl, projectKeyOf } from './current-url';
import { projectShown } from './project-nav';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS_START, MenuItem, MenuPanel } from '../ui/atoms/menu';

@Component({
  selector: 'app-project-switcher',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, ButtonDirective, Icon, MenuPanel, MenuItem],
  templateUrl: './project-switcher.html',
  styles: `
    /* One line in the 64 px bar whatever the name's length: the trigger shrinks with the bar and the name ends in an ellipsis (the full name stays its accessible name); the key and chevron always show. The host is no wider than the trigger may be, so the project nav after it stays beside it. */
    :host {
      --switcher-max: 320px;
      min-inline-size: 0;
      max-inline-size: var(--switcher-max);
    }
    .trigger {
      max-inline-size: min(100%, var(--switcher-max));
    }
    .name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: var(--fw-semibold);
    }
    .key {
      flex-shrink: 0;
    }
    .key {
      color: var(--text3);
    }
    app-icon {
      color: var(--text2);
    }
    /* Many projects: the panel keeps under the trigger and scrolls inside itself instead of covering it (design system 10, deferred with the menu directives). */
    .panel {
      --switcher-panel-max: min(420px, 60dvh);
      max-block-size: var(--switcher-panel-max);
      overflow-y: auto;
    }
    /* The current project, in sight as well as by aria-current: its words in --text and a check at the end, as the select's chosen option. */
    .panel [aria-current='true'] {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .current {
      margin-inline-start: auto;
      color: var(--text);
    }
  `,
})
export class ProjectSwitcher {
  private readonly router = inject(Router);
  private readonly store = inject(ProjectsStore);
  private readonly url = currentUrl();
  protected readonly key = computed(() => projectKeyOf(this.url()));
  private readonly all = computed(() => this.store.projects() ?? []);
  /** Archived projects are left out of the menu (decision 17): the project list's Archived disclosure and their addresses still reach them. */
  protected readonly projects = computed(() =>
    this.all().filter((project) => project.archivedAt === null),
  );
  /** The project shown, archived or not: one opened by its address is still named in the trigger. */
  protected readonly current = computed(
    () => this.all().find((project) => project.key === this.key()) ?? null,
  );
  protected readonly positions = MENU_POSITIONS_START;
  /** A project the person cannot see has no switcher (backlog-c frame 07): there is no project to name. */
  protected readonly shown = computed(() =>
    projectShown(this.key(), this.store.projects(), this.store.failed()),
  );

  constructor() {
    effect(() => {
      if (this.key() !== null) void untracked(() => this.store.ensure());
    });
  }

  /** A list that could not be loaded is asked for again when the menu opens. */
  protected retry(): void {
    if (this.store.failed()) void this.store.load();
  }

  protected go(url: string): void {
    void this.router.navigateByUrl(url);
  }
}
