import {
  Injectable,
  type Signal,
  type WritableSignal,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { type PersonRef, presenceSchema } from '@wilco/contracts';
import { ApiClient, type Parser } from '../api/api-client';
import { LiveUpdates } from './live-updates';

const NOTHING: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

interface Shown {
  /** The pages of this tab showing the issue (the page and a pane over it may). */
  pages: number;
  people: WritableSignal<readonly PersonRef[]>;
  reading: boolean;
  owed: boolean;
  /** The stream (as `ready` or `reread` gave it) it was last said on. */
  on: { id: string } | null;
}

/** Presence (live updates design, "Presence"): the issues this tab shows, said on its live stream, and who else shows each. Said again after every `ready` and `reread`; let go when the last page of an issue leaves it, or with the stream. Writes go one after another, so a quick walk through issues never leaves one behind. */
@Injectable({ providedIn: 'root' })
export class Presence {
  private readonly live = inject(LiveUpdates);
  private readonly api = inject(ApiClient);
  private readonly shown = new Map<string, Shown>();
  private writes: Promise<unknown> = Promise.resolve();

  constructor() {
    effect(() => {
      const stream = this.live.stream();
      untracked(() => {
        for (const [key, shown] of this.shown)
          if (!stream) shown.people.set([]);
          else if (shown.on !== stream) this.say(key, shown, stream);
      });
    });
    this.live.onPresence((key) => void this.read(key));
  }

  /** A page shows the issue `key`: who else shows it now (never the reader), until `stop`. */
  show(key: string): { people: Signal<readonly PersonRef[]>; stop: () => void } {
    let shown = this.shown.get(key);
    if (!shown) {
      shown = { pages: 0, people: signal([]), reading: false, owed: false, on: null };
      this.shown.set(key, shown);
      const stream = untracked(this.live.stream);
      if (stream) this.say(key, shown, stream);
    }
    shown.pages++;
    const it = shown;
    let stopped = false;
    return {
      people: it.people.asReadonly(),
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (--it.pages > 0 || this.shown.get(key) !== it) return;
        this.shown.delete(key);
        const stream = untracked(this.live.stream);
        if (stream) this.write(() => this.api.delete(this.path(key, stream.id)));
      },
    };
  }

  private say(key: string, shown: Shown, stream: { id: string }): void {
    // On a new stream (the old one's life ended, or it dropped), the old one's entry is let go with it.
    const was = shown.on && shown.on.id !== stream.id ? shown.on.id : null;
    shown.on = stream;
    this.write(async () => {
      if (this.shown.get(key) !== shown) return;
      const path = this.path(key, stream.id) + (was ? `&was=${encodeURIComponent(was)}` : '');
      const said = await this.api.put(path, {}, NOTHING);
      if (said.ok) void this.read(key);
    });
  }

  private write(step: () => Promise<unknown>): void {
    this.writes = this.writes.then(step).catch(() => undefined);
  }

  private path(key: string, stream: string): string {
    return `/live/presence/${encodeURIComponent(key)}?stream=${encodeURIComponent(stream)}`;
  }

  private async read(key: string): Promise<void> {
    const shown = this.shown.get(key);
    if (!shown) return;
    if (shown.reading) {
      shown.owed = true;
      return;
    }
    shown.reading = true;
    try {
      const answer = await this.api.get(
        `/live/presence/${encodeURIComponent(key)}`,
        presenceSchema,
      );
      if (answer.ok && this.shown.get(key) === shown && untracked(this.live.stream))
        shown.people.set(answer.data.people);
    } finally {
      shown.reading = false;
      if (shown.owed) {
        shown.owed = false;
        void this.read(key);
      }
    }
  }
}
