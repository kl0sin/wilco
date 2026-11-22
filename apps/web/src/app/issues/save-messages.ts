import type { SaveReason } from './issue.store';

/** What the issue page says for a refused save (design system 7.2); `dropped` says nothing. */
export const SAVE_MESSAGES: Readonly<Record<Exclude<SaveReason, 'dropped'>, string>> = {
  conflict: $localize`This issue changed while you were editing. Your change was not saved.`,
  gone: $localize`This move is no longer possible. The issue was updated.`,
  forbidden: $localize`You can no longer change issues in this project.`,
  archived: $localize`This project is archived.`,
  not_saved: $localize`Your change was not saved. Try again.`,
};

/** True for a toast the page showed for a refused save: a later save that worked may take it away. */
export function isSaveMessage(text: string | null): boolean {
  return text !== null && Object.values(SAVE_MESSAGES).includes(text);
}
