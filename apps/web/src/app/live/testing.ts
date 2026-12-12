import { Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type LiveRead, type LiveTarget, LiveUpdates } from './live-updates';

/** Every spec's `LiveUpdates` (test-providers.ts): no stream; a spec tells the pages what a stream would, at once. */
@Injectable()
export class FakeLive {
  /** No stream unless a spec opens one (presence). */
  readonly stream = signal<{ id: string } | null>(null);
  private readonly presenceHeard = new Set<(key: string) => void>();

  onPresence(heard: (key: string) => void): () => void {
    this.presenceHeard.add(heard);
    return () => this.presenceHeard.delete(heard);
  }

  /** A `presence` event naming `key`. */
  presence(key: string): void {
    for (const heard of this.presenceHeard) heard(key);
  }
  private readonly watchers = new Set<{ target: LiveTarget; read: (live: LiveRead) => unknown }>();

  watch(target: LiveTarget, read: (live: LiveRead) => unknown): () => void {
    const watcher = { target, read };
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  }

  /** A nudge for `project` naming `keys` (every project's watchers, and as a catch-up, with no project): each watcher it names reads, and this answers when they all read. */
  async tell(nudge: { project?: string; keys?: readonly string[] } = {}): Promise<void> {
    const { project, keys } = nudge;
    const read: LiveRead = {
      keys: new Set(keys ?? []),
      all: keys === undefined,
      catchUp: project === undefined,
    };
    await Promise.all(
      [...this.watchers]
        .filter(({ target }) => {
          if (project === undefined || target.project === null) return true;
          if (target.project !== project) return false;
          const mine = target.keys?.();
          return !mine || !keys || keys.some((key) => mine.includes(key));
        })
        .map(({ read: run }) => run(read)),
    );
  }
}

/** The spec's fake stream. */
export const fakeLive = (): FakeLive => TestBed.inject(LiveUpdates) as unknown as FakeLive;
