import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ProjectsStore } from '../projects/projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';

/** The project key of a project or issue page address. */
export function projectKeyOf(url: string): string | null {
  return (
    /^\/(?:projects|issues)\/([A-Z][A-Z0-9]{1,9})(?:-[1-9][0-9]*)?(?:[/?#]|$)/.exec(url)?.[1] ??
    null
  );
}

@Component({
  selector: 'app-project-switcher',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, ButtonDirective, Icon],
  templateUrl: './project-switcher.html',
  styles: `
    /* One line in the 64 px bar whatever the name's length: the trigger shrinks with the bar and the name ends in an ellipsis (the full name stays its accessible name); the key and chevron always show. */
    :host {
      --switcher-max: 320px;
      min-inline-size: 0;
    }
    .trigger {
      max-inline-size: min(100%, var(--switcher-max));
    }
    .name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: 600;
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
  `,
})
export class ProjectSwitcher {
  private readonly router = inject(Router);
  private readonly store = inject(ProjectsStore);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly key = computed(() => projectKeyOf(this.url()));
  protected readonly projects = computed(() => this.store.projects() ?? []);
  protected readonly current = computed(
    () => this.projects().find((project) => project.key === this.key()) ?? null,
  );
  /** Under the button, aligned to its left edge; above it when there is no room below. */
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  ];
  private loaded = false;

  constructor() {
    effect(() => {
      if (this.key() === null || this.loaded) return;
      this.loaded = true;
      void this.store.load();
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
