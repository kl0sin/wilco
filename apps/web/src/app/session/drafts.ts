/**
 * Text a person typed and has not saved yet, kept in this tab's session storage so it outlives an ended session.
 * Storage can be blocked (private mode, site settings), even reading `sessionStorage` itself throws then: the draft is simply not kept.
 */
const PREFIX = 'wilco.draft:';
const keyOf = (person: string, issue: string) => `${PREFIX}${person}:${issue}`;

export function readDraft(person: string, issue: string): string | null {
  try {
    return sessionStorage.getItem(keyOf(person, issue));
  } catch {
    return null;
  }
}

export function keepDraft(person: string, issue: string, text: string): void {
  try {
    sessionStorage.setItem(keyOf(person, issue), text);
  } catch {
    // Not kept: see above.
  }
}

export function dropDraft(person: string, issue: string): void {
  try {
    sessionStorage.removeItem(keyOf(person, issue));
  } catch {
    // Nothing was kept.
  }
}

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
