import { Injectable, inject } from '@angular/core';
import type { ForYouItem, ForYouWork } from '@wilco/contracts';
import { SessionStore } from './session.store';

/** The groups as a page drew them: Needs you, Moved on what you follow, and my work's (2026-12-21 For you home design, "The desk"). */
export type ForYouParts = { needs: ForYouItem[]; follow: ForYouItem[] } & ForYouWork;

const GROUPS = ['needs', 'progress', 'next', 'waiting', 'blocked', 'done', 'follow'] as const;

interface Held {
  look: string | null;
  /** When the visit began: its first read's own time. */
  began: string;
  drawn: ForYouParts | null;
  /** The rows the person opened during the visit, each with the line of their last act on it (null: opened only). */
  touched: Map<string, string | null>;
  /** "Show all your next work" was pressed during the visit. */
  showAll: boolean;
  /** The key of the row whose issue was open (in the pane, or on its own page) and its top in the window when the person left For you. */
  left: { key: string; top: number } | null;
}

/** For you's visit, kept for the life of the loaded app as `BoardVisits` keeps a board's (design calls 35 and 52): the look the first entry found, so later entries read since it and a return from an issue never empties On what you follow; and the rows as last drawn, so a return keeps their order (design "Needs you, On what you follow, and their order"). A reload starts a new visit from the stamped look. Keyed by the person, because signing out does not reload the app. Only lazy code imports it. */
@Injectable({ providedIn: 'root' })
export class ForYouVisit {
  private readonly session = inject(SessionStore);
  private readonly held = new Map<string | null, Held>();

  /** The visit's look (null: a first look), `undefined` when this person has not entered For you in this app session. */
  since(): string | null | undefined {
    return this.held.get(this.key())?.look;
  }

  /** When this person's visit began (its first read's `readAt`), `undefined` before it: later reads send it, so a carried-over row opened during the visit stays. */
  began(): string | undefined {
    return this.held.get(this.key())?.began;
  }

  /** Holds `look` and the read's time as this visit's, only when none is held. */
  remember(look: string | null, readAt: string): void {
    if (!this.held.has(this.key()))
      this.held.set(this.key(), {
        look,
        began: readAt,
        drawn: null,
        touched: new Map(),
        showAll: false,
        left: null,
      });
  }

  /** The rows opened or acted on during this visit (For you plan 2b.2): a return draws them as they were left. */
  touched(): ReadonlyMap<string, string | null> {
    return this.held.get(this.key())?.touched ?? new Map();
  }

  /** `key` was opened during the visit, and `line` says the person's act on it (kept when none is given; null takes it away, as an Undo does). */
  touch(key: string, line?: string | null): void {
    const touched = this.held.get(this.key())?.touched;
    touched?.set(key, line === undefined ? (touched.get(key) ?? null) : line);
  }

  /** `key` is no longer touched during the visit: Undo of an act on a row that was not opened. */
  forget(key: string): void {
    this.held.get(this.key())?.touched.delete(key);
  }

  /** Next shows all its rows for the rest of the visit once "Show all your next work" was pressed. */
  showAll(): boolean {
    return this.held.get(this.key())?.showAll ?? false;
  }

  showAllNext(): void {
    const held = this.held.get(this.key());
    if (held) held.showAll = true;
  }

  /** The rows to draw for a read during the visit, per group: a row drawn before keeps its group and its place, with what the read now says of it, wherever the read now places it (nothing jumps, moves group or leaves under the hand); rows new to the visit go at the end of their group, in the read's order; a row the read no longer holds leaves (one that can no longer be read: a carried-over one opened during the visit stays, the read keeps it). The result is held as drawn. */
  keep(read: ForYouParts): ForYouParts {
    const held = this.held.get(this.key());
    const before = held?.drawn;
    const parts = before ? arranged(before, read) : read;
    if (held) held.drawn = parts;
    return parts;
  }

  /** The person leaves For you with `key` open in the pane, or for its issue's page, its row `top` px from the window's top: Back puts the row there again. */
  leave(key: string, top: number): void {
    const held = this.held.get(this.key());
    if (held) held.left = { key, top };
  }

  /** The row's key and where it stood when the person last left for its issue, once: every entry takes it, Back alone uses it. */
  takeLeft(): { key: string; top: number } | null {
    const held = this.held.get(this.key());
    const left = held?.left ?? null;
    if (held) held.left = null;
    return left;
  }

  private key(): string | null {
    return this.session.person()?.id ?? null;
  }
}

function arranged(before: ForYouParts, read: ForYouParts): ForYouParts {
  const fresh = new Map(GROUPS.flatMap((name) => read[name]).map((item) => [item.issue.key, item]));
  const shown = new Set(GROUPS.flatMap((name) => before[name]).map((item) => item.issue.key));
  const part = (name: (typeof GROUPS)[number]) => [
    // A row the read no longer holds is not drawn again: the read alone knows whether it was opened or can no longer be read, and what cannot be read must look like what does not exist.
    ...before[name].flatMap((item) => fresh.get(item.issue.key) ?? []),
    ...read[name].filter((item) => !shown.has(item.issue.key)),
  ];
  return Object.fromEntries(GROUPS.map((name) => [name, part(name)])) as ForYouParts;
}
