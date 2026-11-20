import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ProjectsStore } from '../projects/projects.store';

/** The project key of a project or issue page address. */
export function projectKeyOf(url: string): string | null {
  return (
    /^\/(?:projects|issues)\/([A-Z][A-Z0-9]{1,9})(?:-[1-9][0-9]*)?(?:[/?#]|$)/.exec(url)?.[1] ??
    null
  );
}

@Component({
  selector: 'app-project-switcher',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem],
  templateUrl: './project-switcher.html',
  styles: `
    .trigger {
      gap: 8px;
    }
    .name {
      font-weight: 600;
    }
    .key {
      color: var(--text3);
    }
    svg {
      stroke: var(--text2);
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
