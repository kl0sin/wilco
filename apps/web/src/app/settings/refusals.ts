import type { Injector } from '@angular/core';
import { refocusAfterRender } from '../ui/atoms/refocus';
import type { SettingsOutcome } from './settings.store';

/** Decision 31's sentence for a version conflict: the settings were read again, and what the person typed is kept. */
export const CONFLICT = $localize`Somebody else changed these settings. Your change was not saved; check it and save again.`;

/** What a name the server refused says under the field (a project's or the organisation's: one rule for both). */
export const nameErrorText = (code: string): string =>
  code === 'too_small'
    ? $localize`Enter a name.`
    : code === 'too_big'
      ? $localize`At most 100 characters.`
      : $localize`The name has a character that cannot be kept. Remove it.`;

/** The rules of the server every section can meet (decisions 17, 30). */
const RULES: Readonly<Record<string, string>> = {
  project_archived: $localize`This project is archived.`,
  project_importing: $localize`This project is being imported. Try again once the import has ended.`,
};

/** What the toast says for a refusal that is not a field's: `failed` for a failure on the way, `gone` when the thing changed is gone (null: the page says it itself), and the section's own `rules` before the shared ones. */
export function refusalText(
  outcome: Exclude<SettingsOutcome, { ok: true }>,
  words: { failed: string; gone?: string | null; rules?: Readonly<Record<string, string>> },
): string | null {
  switch (outcome.reason) {
    case 'conflict':
      return CONFLICT;
    case 'forbidden':
      return $localize`You can no longer do this. Your role may have changed.`;
    case 'gone':
      return words.gone ?? null;
    case 'refused':
      // "End Sprint 14 first.": the server's sentence names the running sprint, which the page does not know (as an Undo's `sprint_ended`).
      if (outcome.code === 'sprint_running' && outcome.message) return outcome.message;
      return words.rules?.[outcome.code] ?? RULES[outcome.code] ?? words.failed;
    default:
      return words.failed;
  }
}

/** After a change that may have taken the focused control away (the settings were read again on a refusal, the project was archived): focus goes to Unarchive when the archived banner offers it, the next thing the person can do, otherwise to the page's h1. Focus that is still somewhere stays. */
export function refocusInSettings(injector: Injector, section: HTMLElement): void {
  const page = section.closest<HTMLElement>('app-settings-page') ?? section;
  refocusAfterRender(injector, page, () => page.querySelector<HTMLElement>('[data-unarchive]'));
}

/** The refusals after which the store read the settings again, so the controls may have changed under the person. */
export const reloaded = (outcome: Exclude<SettingsOutcome, { ok: true }>): boolean =>
  outcome.reason !== 'failed' && outcome.reason !== 'invalid';
