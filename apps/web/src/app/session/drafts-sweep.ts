/** The drafts' key prefix and the sweep the session runs when the person changes, in their own file: the eager session store imports only this, so the rest of drafts.ts stays out of the initial bundle. */
export const PREFIX = 'wilco.draft:';

/** Drops every draft that is not this person's; null drops them all. */
export function keepOnlyDraftsOf(person: string | null): void {
  try {
    const mine = person === null ? null : `${PREFIX}${person}:`;
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX) && (mine === null || !key.startsWith(mine))) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Nothing was kept.
  }
}
