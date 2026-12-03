import { DestroyRef, Injectable, type Signal, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationError, NavigationStart, Router } from '@angular/router';
import type { EpicRef, PersonRef } from '@wilco/contracts';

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
  | 'move'
  | 'assign'
  | 'sprint'
  | 'add-to-release'
  | 'parent'
  | 'colour'
  | 'copy'
  | 'edit'
  | 'comment'
  | 'post-update'
  | 'link'
  | 'follow'
  | 'release'
  | 'delete'
  | 'new-issue'
  | 'new-idea'
  | 'plan-sprint'
  | 'end-sprint'
  | 'ship-release'
  | 'next-for-you';
export interface CommandVerb {
  id: VerbId;
  label: string;
  synonyms: readonly string[];
  icon: string;
  /** Drawn at the row's end. */
  value?: CommandValue;
  /** Quiet words at the row's end ("Last day"). */
  meta?: string;
  /** A running sprint's working days left, drawn in place of `meta` with the sprint card's own plural. */
  daysLeft?: number;
  /** Only where that key works on this page. */
  keys?: 'C' | 'E' | 'L' | 'F' | 'X' | 'N';
  /** End the sprint, Delete the issue: found only by these phrases, never in the empty list. */
  typedOnly?: { phrases: readonly string[] };
  /** Data changes only through a step. */
  step?: () => CommandStep;
  /** A dialog, an editor, the clipboard: never a save. */
  open?: (how: { title: string | null; returnTo: HTMLElement | null }) => void;
}
export type CommandValue =
  | { kind: 'status'; name: string; color: string }
  | { kind: 'person'; person: PersonRef | null }
  | { kind: 'epic'; epic: EpicRef }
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
  /** A running sprint's working days left, drawn in place of `meta` with the sprint card's own plural ("5 working days left"). */
  daysLeft?: number;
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
  /** Opens this address, as a page row does (Issues assigned to…). */
  link?: string;
  /** Keep the menu open, busy, until the answer (End sprint, Sign out). */
  waits?: true;
  /** What the row says while it waits, after --delay-busy ("Ending the sprint…"). */
  busy?: string;
}

/** New issue's label and synonyms, the same for a page's verb and the menu's own (design 2026-11-24, "The actions of the first version"); the synonyms are one localised list, so translators can add words. */
export function newIssueWords(): { label: string; synonyms: string[] } {
  return {
    label: $localize`New issue`,
    synonyms: $localize`create, add, bug, task, story`
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean),
  };
}

/** The commands of the page on screen, which the command menu reads. Pages fill it with no import of the shell: each calls `provide` in its constructor with a `computed` over its stores, so the commands follow what the page shows. */
@Injectable({ providedIn: 'root' })
export class CommandRegistry {
  private readonly current = signal<Signal<PageCommands> | null>(null);
  /** The commands of the page on screen, or null. */
  readonly page = this.current.asReadonly();

  /** New issue asked for from a page without the button (the issue page, Members, Settings): the Issues page of that project takes it once, and opens its dialog with the title. It survives the end of the navigation that carries it, since that page loads its project afterwards; it is cleared when that navigation is cancelled or fails, or when a later navigation starts. */
  readonly newIssueRequest = signal<{ projectKey: string; title: string | null } | null>(null);

  constructor() {
    /** The request a navigation carries, and that navigation's id. */
    let carried: { request: object; navigation: number } | null = null;
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        const request = untracked(this.newIssueRequest);
        if (event instanceof NavigationStart) {
          if (request === null) return;
          if (carried?.request !== request) carried = { request, navigation: event.id };
          else this.newIssueRequest.set(null);
        } else if (
          (event instanceof NavigationCancel || event instanceof NavigationError) &&
          carried?.navigation === event.id &&
          carried.request === request
        )
          this.newIssueRequest.set(null);
      });
  }

  /** Sets `page` to `commands`. On destroy it sets `page` to null only if `page()` is still that same signal, so a page destroyed after the next one provided never wipes the newer one. */
  provide(commands: Signal<PageCommands>, destroyRef: DestroyRef): void {
    this.current.set(commands);
    destroyRef.onDestroy(() => {
      if (untracked(this.current) === commands) this.current.set(null);
    });
  }
}
