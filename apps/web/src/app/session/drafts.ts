import { PREFIX } from './drafts-sweep';

/**
 * Text a person typed and has not saved yet, kept in this tab's session storage so it outlives an ended session.
 * Storage can be blocked (private mode, site settings), even reading `sessionStorage` itself throws then: the draft is simply not kept.
 */
const keyOf = (person: string, issue: string) => `${PREFIX}${person}:${issue}`;

export function readDraft(person: string, issue: string): string | null {
  try {
    return sessionStorage.getItem(keyOf(person, issue));
  } catch {
    return null;
  }
}

/** True when the draft was kept. */
export function keepDraft(person: string, issue: string, text: string): boolean {
  try {
    sessionStorage.setItem(keyOf(person, issue), text);
    return true;
  } catch {
    // Not kept: see above.
    return false;
  }
}

/** A kept draft closed by Escape carries `closed: true` in its JSON: it waits for Edit (or Write a comment) and never reopens its editor by itself. Anything else, a draft kept before this rule or as plain text, reads as left open. */
export function wasClosed(kept: string | null): boolean {
  if (kept === null) return false;
  try {
    return (JSON.parse(kept) as { closed?: unknown } | null)?.closed === true;
  } catch {
    return false;
  }
}

export function dropDraft(person: string, issue: string): void {
  try {
    sessionStorage.removeItem(keyOf(person, issue));
  } catch {
    // Nothing was kept.
  }
}

export { keepOnlyDraftsOf } from './drafts-sweep';
