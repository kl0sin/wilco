import { Injectable, inject } from '@angular/core';
import type { ForYouItem } from '@wilco/contracts';
import { SessionStore } from './session.store';

/** The two parts as a page drew them. */
export interface ForYouParts {
  needs: ForYouItem[];
  follow: ForYouItem[];
}

interface Held {
  look: string | null;
  /** When the visit began: its first read's own time. */
  began: string;
  drawn: ForYouParts | null;
  /** The rows the person opened during the visit, each with the line of their last act on it (null: opened only). */
  touched: Map<string, string | null>;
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
      this.held.set(this.key(), { look, began: readAt, drawn: null, touched: new Map() });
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

  /** The rows to draw for a read during the visit: those drawn before keep their places, with what the read now says of them; rows new to the visit go after them, in the read's order; a row the read no longer holds leaves (one that can no longer be read: a carried-over one opened during the visit stays, the read keeps it). The result is held as drawn. */
  keep(read: ForYouParts): ForYouParts {
    const held = this.held.get(this.key());
    const before = held?.drawn;
    const parts = before ? arranged(before, read) : read;
    if (held) held.drawn = parts;
    return parts;
  }

  private key(): string | null {
    return this.session.person()?.id ?? null;
  }
}

function arranged(before: ForYouParts, read: ForYouParts): ForYouParts {
  const fresh = new Map([...read.needs, ...read.follow].map((item) => [item.issue.key, item]));
  const shown = new Set([...before.needs, ...before.follow].map((item) => item.issue.key));
  const part = (name: keyof ForYouParts) => [
    // A row the read no longer holds is not drawn again: the read alone knows whether it was opened or can no longer be read, and what cannot be read must look like what does not exist.
    ...before[name].flatMap((item) => fresh.get(item.issue.key) ?? []),
    ...read[name].filter((item) => !shown.has(item.issue.key)),
  ];
  return { needs: part('needs'), follow: part('follow') };
}
