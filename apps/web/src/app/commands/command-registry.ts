import { DestroyRef, Injectable, type Signal, signal, untracked } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';

/** What the page on screen offers the command menu. Labels are localised by the page. Icons are named by string, since a service may not import ui/. */
export interface PageCommands {
  /** The issue group's label; title null while loading. */
  subject?: { key: string; title: string | null };
  /** The issue page before ready: the "Loading DSP-14…" row. */
  loading?: true;
  /** In the fixed verb order; the menu sorts by id to be sure. */
  verbs: readonly CommandVerb[];
}
export type VerbId =
  'move' | 'assign' | 'sprint' | 'copy' | 'edit' | 'new-issue' | 'plan-sprint' | 'end-sprint';
export interface CommandVerb {
  id: VerbId;
  label: string;
  synonyms: readonly string[];
  icon: string;
  /** Drawn at the row's end. */
  value?: CommandValue;
  /** Only where that key works on this page. */
  keys?: 'C' | 'E';
  /** End the sprint: found only by these phrases, never in the empty list. */
  typedOnly?: { phrases: readonly string[] };
  /** Data changes only through a step. */
  step?: () => CommandStep;
  /** A dialog, an editor, the clipboard: never a save. */
  open?: (how: { title: string | null; returnTo: HTMLElement | null }) => void;
}
export type CommandValue =
  | { kind: 'status'; name: string; color: string }
  | { kind: 'person'; person: PersonRef | null }
  | { kind: 'text'; text: string };
export interface CommandStep {
  /** "Move DSP-14 to" */
  crumb: string;
  placeholder: string;
  /** "Now Code review" */
  scope: string;
  /** Shown in the message element and said on entering (End sprint, Sign out). */
  note?: string;
  groups: readonly { label: string; options: readonly CommandOption[] }[];
  /** The option id, or nothing; the menu clears a committing one when the verb (not Move) was row 1 of an empty query. */
  preselect: string | null;
  /** Said when Enter finds no selection ("Pick a status."). */
  nothingSelected: string;
}
export interface CommandOption {
  id: string;
  label: string;
  sub?: string;
  glyph?: CommandValue | { kind: 'icon'; name: string };
  meta?: string;
  /** Why, for the hidden text. */
  locked?: string;
  /** The resolution step. */
  next?: () => CommandStep;
  /** "Keep it running", "Stay signed in". */
  back?: true;
  /** The page's handler; true when saved, false when refused or already on its way. */
  commit?: () => Promise<boolean>;
  /** Announced when commit answers true. */
  said?: string;
  /** Keep the menu open, busy, until the answer (End sprint, Sign out). */
  waits?: true;
}

/** The commands of the page on screen, which the command menu reads. Pages fill it with no import of the shell: each calls `provide` in its constructor with a `computed` over its stores, so the commands follow what the page shows. */
@Injectable({ providedIn: 'root' })
export class CommandRegistry {
  private readonly current = signal<Signal<PageCommands> | null>(null);
  /** The commands of the page on screen, or null. */
  readonly page = this.current.asReadonly();

  /** Sets `page` to `commands`. On destroy it sets `page` to null only if `page()` is still that same signal, so a page destroyed after the next one provided never wipes the newer one. */
  provide(commands: Signal<PageCommands>, destroyRef: DestroyRef): void {
    this.current.set(commands);
    destroyRef.onDestroy(() => {
      if (untracked(this.current) === commands) this.current.set(null);
    });
  }
}
