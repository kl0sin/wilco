const RECENT_KEY = 'wilco.recent-projects';
/** Recent projects are the signed-in person's own: one key per person, so another person on the same browser starts with none. A sign-out clears every list (session.store.ts). */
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
