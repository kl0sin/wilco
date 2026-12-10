import type { Injector } from '@angular/core';
import { Router, type Params, type UrlTree } from '@angular/router';
import { ProjectsStore } from '../projects/projects.store';
import { ideasOfProject, ideasPlaces } from '../session/ideas-places';
import { signInFor } from '../session/session.guards';
import { SessionStore } from '../session/session.store';

const RECENT_KEY = 'wilco.recent-projects';
/** Recent projects are the signed-in person's own: one key per person, so another person on the same browser starts with none. A sign-out clears every list (session.store.ts). */
const recentKey = (person: string) => `${RECENT_KEY}.${person}`;
/** The project views a switch keeps: the same view in the other project (Board stays Board, Issues stays Issues); an issue or a settings section goes to the view itself. */
const VIEWS = ['issues', 'backlog', 'board', 'members', 'settings'];

/** The view an address shows, the segment after the project's key. */
const viewIn = (url: string) => /^\/projects\/[^/?#]+\/([^/?#]+)/.exec(url)?.[1];

/** Where choosing `key` goes from `url`: the same view of that project, else the project as a whole, which opens on the view the person used last in it. */
export function switchTarget(url: string, key: string): string {
  const view = viewIn(url);
  return view && VIEWS.includes(view) ? `/projects/${key}/${view}` : `/projects/${key}`;
}

/** The views a project opens on again (design 2026-12-10-wilco-project-last-view): where one works, not Members, Settings or an issue. */
export type LastView = 'issues' | 'backlog' | 'board' | 'ideas' | 'releases';
const LAST_VIEWS: readonly string[] = ['issues', 'backlog', 'board', 'ideas', 'releases'];
const LAST_KEY = 'wilco.project-views';
/** The projects whose last view this browser keeps for a person, newest first: older ones are forgotten. */
export const LAST_VIEWS_MAX = 50;
const lastKey = (person: string) => `${LAST_KEY}.${person}`;

/** The view `url` shows when it is one a project opens on again (a release's page counts as Releases). */
export function lastViewIn(url: string): LastView | null {
  const view = viewIn(url);
  return view && LAST_VIEWS.includes(view) ? (view as LastView) : null;
}

/** The person's projects (by id, so a renamed key keeps its view) with the view used last, newest first; nothing stored, something unreadable or blocked storage is none. */
function readLastViews(person: string): [string, LastView][] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(lastKey(person)) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter(
          (pair): pair is [string, LastView] =>
            Array.isArray(pair) && typeof pair[0] === 'string' && LAST_VIEWS.includes(pair[1]),
        )
      : [];
  } catch {
    return [];
  }
}

/** The view the person used last in the project with this id. */
export function lastView(id: string, person: string | null | undefined): LastView | null {
  return person ? (readLastViews(person).find(([known]) => known === id)?.[1] ?? null) : null;
}

/** Keeps `view` as the one the project opens on for the person. */
export function rememberLastView(
  id: string,
  view: LastView,
  person: string | null | undefined,
): void {
  if (!person) return;
  const views = readLastViews(person);
  if (views[0]?.[0] === id && views[0][1] === view) return;
  const next = [[id, view], ...views.filter(([known]) => known !== id)].slice(0, LAST_VIEWS_MAX);
  try {
    localStorage.setItem(lastKey(person), JSON.stringify(next));
  } catch {
    // Blocked storage: every project opens on Issues.
  }
}

/** How long the bare address waits for the project list before it opens Issues. */
const LIST_WAIT_MS = 1500;

/** Where the bare `/projects/:key` goes (design 2026-12-10-wilco-project-last-view): the view this person used last in the project, when the project still has it; else Issues. An address with a query or a fragment is an Issues address of before (filters, a preview) and keeps them. Decided before any page draws, so Issues never shows for a moment. */
export async function projectHome(
  injector: Injector,
  key: string,
  queryParams: Params,
  fragment: string | null,
): Promise<UrlTree> {
  const router = injector.get(Router);
  const issues = router.createUrlTree(['/projects', key, 'issues'], {
    queryParams,
    ...(fragment ? { fragment } : {}),
  });
  if (Object.keys(queryParams).length > 0 || fragment) return issues;
  const session = injector.get(SessionStore);
  await session.load();
  // Not signed in (a bookmark after the session ended): signing in comes back to the project as a whole, so it still opens on its view.
  if (session.status() !== 'ready') return signInFor(router, session, `/projects/${key}`);
  const person = session.person()?.id;
  // Nothing but Issues kept: no need to wait for the project list.
  if (!person || readLastViews(person).every(([, view]) => view === 'issues')) return issues;
  const store = injector.get(ProjectsStore);
  // The list in memory (Projects read it), else the one on its way, for at most LIST_WAIT_MS: a slow list never holds the project back long.
  if (store.projects() === null) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      store.ensure(),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, LIST_WAIT_MS))),
    ]);
    clearTimeout(timer);
  }
  const project = store.projects()?.find((one) => one.key === key);
  const view = project ? lastView(project.id, person) : null;
  const open =
    view === 'backlog' ||
    view === 'board' ||
    (view === 'releases' && project?.kind === 'delivery') ||
    (view === 'ideas' && ideasOfProject(ideasPlaces(session), key) !== null);
  return open && view ? router.createUrlTree(['/projects', key, view]) : issues;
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
