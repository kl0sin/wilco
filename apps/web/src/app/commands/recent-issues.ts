import type { StatusCategory } from '@wilco/contracts';

/** An issue the person opened lately, as last seen on this browser: enough to draw its row without a request. The category tells the menu whether it is open. No assignee is kept: a recent row shows no face. */
export interface RecentIssue {
  key: string;
  title: string;
  status: { name: string; color: string; category: StatusCategory };
}
export const RECENT_ISSUES_MAX = 5;
/** Recent issues shown with nothing typed, in the command menu and the link picker; the fifth is found by typing. */
export const RECENT_SHOWN = 4;
/** The issue search runs this long after the last keystroke, in the command menu and the link picker. */
export const SEARCH_DEBOUNCE_MS = 150;
/** The most the issue search answers (`issueSearchQuery`): the command menu asks for all of it, since it puts the current project's matches first out of an answer ordered by the newest change in any project; the link picker asks the same. */
export const SEARCH_LIMIT = 20;

/** One key per person, so another person on the same browser starts with none (as the recent projects). */
const keyOf = (person: string) => `wilco.recent-issues.${person}`;
const CATEGORIES: readonly unknown[] = ['todo', 'in_progress', 'done'] satisfies StatusCategory[];

/** The entry as stored, or null when any part of it is missing or of another shape. */
function entryOf(stored: unknown): RecentIssue | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { key, title, status } = stored as Record<string, unknown>;
  if (typeof key !== 'string' || typeof title !== 'string') return null;
  if (typeof status !== 'object' || status === null) return null;
  const { name, color, category } = status as Record<string, unknown>;
  if (typeof name !== 'string' || typeof color !== 'string' || !CATEGORIES.includes(category))
    return null;
  return { key, title, status: { name, color, category: category as StatusCategory } };
}

/** Newest first, at most 5; nothing stored, unreadable or blocked storage is none. Key `wilco.recent-issues.<person>`. */
export function readRecentIssues(person: string | null | undefined): RecentIssue[] {
  if (!person) return [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyOf(person)) ?? '[]');
    return Array.isArray(stored)
      ? stored
          .map(entryOf)
          .filter((entry): entry is RecentIssue => entry !== null)
          .slice(0, RECENT_ISSUES_MAX)
      : [];
  } catch {
    return [];
  }
}

/** Takes `key` out (a deleted issue). */
export function forgetIssue(person: string | null | undefined, key: string): void {
  if (!person) return;
  const next = readRecentIssues(person).filter((known) => known.key !== key);
  try {
    localStorage.setItem(keyOf(person), JSON.stringify(next));
  } catch {
    // Blocked storage: the menu shows no recent issues.
  }
}

/** Puts `entry` first, replacing an older entry of the same key. */
export function rememberIssue(person: string | null | undefined, entry: RecentIssue): void {
  if (!person) return;
  const next = [entry, ...readRecentIssues(person).filter((known) => known.key !== entry.key)];
  try {
    localStorage.setItem(keyOf(person), JSON.stringify(next.slice(0, RECENT_ISSUES_MAX)));
  } catch {
    // Blocked storage: the menu shows no recent issues.
  }
}
