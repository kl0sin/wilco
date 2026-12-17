import {
  Component,
  PendingTasks,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { projectServiceSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { Router, RouterLink, isActive } from '@angular/router';
import { VIEW_WORDS, ViewsStore } from '../issues/views.store';
import { ProjectsStore } from '../projects/projects.store';
import { ideasOfProject, ideasPlaces, parentOf } from '../session/ideas-places';
import { mayWork } from '../session/project-role';
import { SessionStore } from '../session/session.store';
import { Icon } from '../ui/atoms/icon';
import { currentUrl, projectKeyOf } from './current-url';
import { projectViews } from './project-views';
import { ViewRows, viewInUrl } from './view-rows';

export { VIEWS_FOLDED } from './view-rows';

/** Whether a project page shows the project's own bar parts (the switcher, the project nav): while the person's project list is not known or could not be read, yes; once it is known, only for a project in it, so a missing project shows none (backlog-c frame 07). */
export function projectShown(
  key: string | null,
  projects: readonly { key: string }[] | null,
  failed: boolean,
): boolean {
  if (key === null) return false;
  return projects === null || failed || projects.some((project) => project.key === key);
}

/** The project an address names, unless it is the Ideas board: Ideas in the sidebar's Workspace holds the board's addresses (an idea's page, its plain list, its settings), so the shell shows no project views for them (ideas design, "Where Ideas sits"). A project's own Ideas' addresses (`DSPI`'s settings, its ideas' pages) name its project, whose Ideas row they belong to (Ideas per project design, "The web"). */
export function boardFree(key: string | null, session: SessionStore): string | null {
  if (key !== null && key === session.ideasBoard()?.key) return null;
  return parentOf(ideasPlaces(session), key) ?? key;
}

/** The open project's pages in the sidebar (design 2026-11-23): Issues (the issue list, and the issue pages of the project), Backlog, Board, Ideas (when the project has its own live Ideas: its list, its ideas' pages and its own settings; Ideas per project design), Members and Settings (its sections too), Releases after Board for every delivery project (code-and-releases design, "Releases without environments"; the rows wait for the project list), the current one marked with `aria-current="page"`, in a `nav` named "Project". Then its saved views (design 2026-11-30-wilco-views), under a quiet "Views" heading shown only when it has one: a row per view with its page's glyph, folded after five with the open view always drawn, its options (⋯) on hover or focus, Alt+ArrowUp and Alt+ArrowDown to move a focused one. A view open in the address is the current row, and its page row is then not current. Shown on the project's pages and on its issues' pages. Deferred with the switcher: it reads the person's project list, which eager code may not load. */
@Component({
  selector: 'app-project-nav',
  imports: [RouterLink, Icon, ViewRows],
  template: `
    @if (shown() && settled() ? links() : null; as links) {
      <nav class="wl-nav" aria-label="Project" i18n-aria-label>
        @for (link of links; track link.label) {
          <a
            class="wl-nav-link"
            [routerLink]="link.link"
            [queryParamsHandling]="link.here() ? 'preserve' : null"
            [attr.aria-current]="link.current() ? 'page' : null"
            [attr.data-tip]="link.label"
            ><span class="wl-box"><app-icon [name]="link.icon" [size]="16" /></span
            ><span class="wl-nav-label">{{ link.label }}</span></a
          >
        }
      </nav>
      @if (key(); as key) {
        <app-view-rows
          [key]="key"
          [place]="projectName()"
          [whose]="words.whose(projectName())"
          [mayPlan]="mayPlan()"
        />
      }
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
  private readonly session = inject(SessionStore);
  private readonly url = currentUrl();
  protected readonly words = VIEW_WORDS;
  protected readonly key = computed(() => boardFree(projectKeyOf(this.url()), this.session));
  protected readonly shown = computed(() =>
    projectShown(this.key(), this.store.projects(), this.store.failed()),
  );
  private readonly project = computed(
    () => this.store.projects()?.find((project) => project.key === this.key()) ?? null,
  );
  protected readonly projectName = computed(() => this.project()?.name ?? this.key() ?? '');
  /** Those who may plan in the project (its Members and Admins) change views; a Viewer copies their address. */
  protected readonly mayPlan = computed(() => mayWork(this.project()));
  private readonly views = inject(ViewsStore);
  /** The view the address has open, when the project's list holds it: no page row is current then. */
  private readonly openView = computed(() => {
    const id = viewInUrl(this.url());
    const key = this.key();
    return id && key && this.views.views(key)?.some((view) => view.id === id) ? id : null;
  });
  /** Each link with whether it is the page shown, by the router's `isActive` on the link's own address (as the settings nav), so a renamed route cannot lose its mark; an issue page belongs to Issues (sprint frame 19), a settings section to Settings; no page while a view is the current row. */
  protected readonly links = computed(() => {
    const key = this.key();
    if (key === null) return null;
    // The project's own Ideas: its row, and its key's addresses (its ideas' pages, its settings) belong to that row, not to Issues or Settings.
    const ideas = ideasOfProject(ideasPlaces(this.session), key);
    const inIdeas = computed(() => ideas !== null && projectKeyOf(this.url()) === ideas.key);
    const onIssue = computed(() => this.url().startsWith('/issues/') && !inIdeas());
    return projectViews(key, ideas !== null, this.releases(), this.requests()).map(
      ({ label, icon, link, paths, id }) => {
        const active = isActive(this.router.createUrlTree([...link]), this.router, {
          paths,
          queryParams: 'ignored',
          fragment: 'ignored',
          matrixParams: 'ignored',
        });
        const address = this.router.serializeUrl(this.router.createUrlTree([...link]));
        const current = computed(
          () =>
            this.openView() === null &&
            (id === 'issues'
              ? active() || onIssue()
              : id === 'ideas'
                ? active() || inIdeas()
                : active() && !inIdeas()),
        );
        return {
          label,
          icon,
          link,
          current,
          // The page shown itself (not an issue or a section under it): its link keeps the address's filters, so a second click only takes the page to its top (sidebar's `again`).
          here: computed(() => current() && this.url().split(/[?#]/)[0] === address),
        };
      },
    );
  });
  /** "Releases" for every delivery project (code-and-releases design, "Releases without environments"); undefined while the project list is unread, and off a project's pages, so the rows wait for it (`settled`) and nothing under Board moves when Releases comes. */
  private readonly releasesNow = computed(() => {
    if (this.key() === null) return undefined;
    if (this.store.failed()) return false;
    if (this.store.projects() === null) return undefined;
    return this.project()?.kind === 'delivery';
  });
  private readonly releases = computed(() => this.releasesNow() ?? false);
  /** "Customer requests" while the project has Customer Service on (Customer Service design, "The Customer requests queue"), read from its service settings once per project and again on leaving or entering its Customer Service section, where it is switched; a delivery project's rows wait for the answer too, so nothing under Board moves when the row comes. */
  private readonly serviceOn = signal<ReadonlyMap<string, boolean>>(new Map());
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly inServiceSettings = computed(() =>
    /\/settings\/service(?:[?#]|$)/.test(this.url()),
  );
  private readonly requests = computed(() => {
    const key = this.key();
    return key !== null && this.releases() && this.serviceOn().get(key) === true;
  });
  protected readonly settled = computed(() => {
    const key = this.key();
    if (this.releasesNow() === undefined) return false;
    return !this.releases() || key === null || this.serviceOn().has(key);
  });
  /** The project the list was asked for again because it did not hold it (a project made visible after the list was read): once per key. */
  private askedAgainFor: string | null = null;

  constructor() {
    effect(() => {
      const key = this.key();
      const delivery = this.releases();
      this.inServiceSettings();
      untracked(() => {
        if (key === null || !delivery) return;
        void trackPending(this.tasks, async () => {
          const answer = await this.api.get(
            `/projects/${encodeURIComponent(key)}/service`,
            projectServiceSchema,
          );
          this.serviceOn.update((known) =>
            new Map(known).set(key, answer.ok && answer.data.enabled),
          );
        });
      });
    });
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
