import type { ActivityShow } from '@wilco/contracts';

/** The filter is the person's own: one key per person, so another person on the same browser starts at Everything (as `shell/recent-projects.ts` keeps recent projects). */
const showKey = (person: string) => `wilco.activity-show.${person}`;
const SHOWS: readonly string[] = ['everything', 'comments', 'changes'] satisfies ActivityShow[];

/** The filter this person last chose in this browser; Everything when nothing valid is stored or storage is blocked. Key `wilco.activity-show.<person>`. */
export function readShow(person: string | null | undefined): ActivityShow {
  if (!person) return 'everything';
  try {
    const stored = localStorage.getItem(showKey(person));
    return stored !== null && SHOWS.includes(stored) ? (stored as ActivityShow) : 'everything';
  } catch {
    return 'everything';
  }
}

/** Never throws. */
export function rememberShow(person: string | null | undefined, show: ActivityShow): void {
  if (!person) return;
  try {
    localStorage.setItem(showKey(person), show);
  } catch {
    // Blocked storage: the filter starts at Everything next time.
  }
}
