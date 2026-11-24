import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { currentUrl, projectKeyOf } from './current-url';
import { projectShown } from './project-nav';

const RECENT_KEY = 'wilco.recent-projects';
/** Recent projects are the signed-in person's own: one key per person, so another person on the same browser starts with none (and nobody's list is cleared). */
const recentKey = (person: string) => `${RECENT_KEY}.${person}`;
/** The project views a switch keeps: the same view in the other project (Board stays Board); an issue or a settings section goes to the view itself. */
const VIEWS = ['backlog', 'board', 'members', 'settings'];

/** Where choosing `key` goes from `url`: the same view of that project, else its issues. */
export function switchTarget(url: string, key: string): string {
  const view = /^\/projects\/[^/?#]+\/([^/?#]+)/.exec(url)?.[1];
  return view && VIEWS.includes(view) ? `/projects/${key}/${view}` : `/projects/${key}`;
}
/** The recent projects the switcher keeps, and the most matches it lists: it stays short however many projects there are. */
export const RECENT_MAX = 5;
export const MATCHES_MAX = 8;

/** The keys of the projects this browser visited last, newest first; nothing stored, something unreadable or blocked storage is none. */
export function readRecent(person: string | null | undefined): string[] {
  if (!person) return [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentKey(person)) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((key): key is string => typeof key === 'string').slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

/** Puts a visited project first among the recent ones. */
export function rememberRecent(key: string, person: string | null | undefined): void {
  if (!person) return;
  const next = [key, ...readRecent(person).filter((known) => known !== key)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(recentKey(person), JSON.stringify(next));
  } catch {
    // Blocked storage: the switcher falls back to the first projects of the list.
  }
}

interface Choice {
  readonly key: string;
  readonly name: string;
}

/** What the switcher lists: with no query the recent projects (those the person still sees and that are not archived, newest first), topped up from the list when fewer are known; with a query every project whose name or key holds it, at most `MATCHES_MAX`. */
export function switcherRows<T extends Choice>(
  projects: readonly T[],
  recent: readonly string[],
  query: string,
): T[] {
  const words = query.trim().toLowerCase();
  if (words)
    return projects
      .filter(
        (project) =>
          project.name.toLowerCase().includes(words) || project.key.toLowerCase().includes(words),
      )
      .slice(0, MATCHES_MAX);
  const known = recent
    .map((key) => projects.find((project) => project.key === key))
    .filter((project): project is T => project !== undefined);
  return [...known, ...projects.filter((project) => !known.includes(project))].slice(0, RECENT_MAX);
}

/** Under the trigger, its width or wider; above it when there is no room below. */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
];

/** The project switcher at the top of the sidebar (design 2026-11-23, overlays mockup): a button with the project's tile, name and key that opens a popover with "Find a project" (a combobox: arrows move, Enter opens, Escape closes and gives focus back, typing on the button opens it with that letter), the recent projects of this browser with the current one checked, the matches of a search, and "All projects". Archived projects are left out (decision 17): the project list's Archived disclosure and their addresses still reach them. */
@Component({
  selector: 'app-project-switcher',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, RouterLink, Icon, ProjectTile],
  templateUrl: './project-switcher.html',
  styleUrl: './project-switcher.css',
})
export class ProjectSwitcher {
  private readonly router = inject(Router);
  private readonly store = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  private readonly person = computed(() => this.session.person()?.id ?? null);
  private readonly url = currentUrl();
  protected readonly key = computed(() => projectKeyOf(this.url()));
  private readonly all = computed(() => this.store.projects() ?? []);
  private readonly projects = computed(() =>
    this.all().filter((project) => project.archivedAt === null),
  );
  /** The project shown, archived or not: one opened by its address is still named on the button. */
  protected readonly current = computed(
    () => this.all().find((project) => project.key === this.key()) ?? null,
  );
  /** A project the person cannot see is no project to name (backlog-c frame 07): the button then reads as outside a project. */
  protected readonly inProject = computed(() =>
    projectShown(this.key(), this.store.projects(), this.store.failed()),
  );
  protected readonly positions = POSITIONS;
  protected readonly open = signal(false);
  protected readonly query = signal('');
  private readonly recent = signal<string[]>([]);
  protected readonly rows = computed(() =>
    switcherRows(this.projects(), this.recent(), this.query()),
  );
  protected readonly active = signal(0);
  protected readonly listId = `wl-switcher-${++switchers}`;
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    effect(() => {
      if (this.key() !== null) void untracked(() => this.store.ensure());
    });
    effect(() => {
      const key = this.key();
      const person = this.person();
      untracked(() => {
        if (key !== null && this.inProject()) rememberRecent(key, person);
        this.recent.set(readRecent(person));
      });
    });
    // The matches change: the first one is the keyboard's.
    effect(() => {
      this.rows();
      this.active.set(0);
    });
  }

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  /** Opens the popover, with the letter typed on the button already in the field; a list that could not be loaded is asked for again. */
  protected show(query = ''): void {
    void (this.store.failed() ? this.store.load() : this.store.ensure());
    this.query.set(query);
    this.recent.set(readRecent(this.person()));
    this.open.set(true);
  }

  protected focusField(): void {
    const field = this.field()?.nativeElement;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }

  protected close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }

  /** A printable key on the closed button opens the search with it. */
  protected typeOnTrigger(event: KeyboardEvent): void {
    if (
      event.key.length !== 1 ||
      event.key === ' ' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    this.show(event.key);
  }

  protected keydown(event: KeyboardEvent): void {
    const count = this.rows().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set((this.active() + step + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = this.rows()[this.active()];
      if (row) this.go(row.key);
    }
  }

  protected go(key: string): void {
    this.open.set(false);
    void this.router.navigateByUrl(switchTarget(this.url(), key));
  }
}

let switchers = 0;
