import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { SessionStore } from '../session/session.store';

/** What a page is told: the keys named since its last read (`all`: the whole project, or anything), and whether only a catch-up asked (`ready` after the stream opened, `reread` after the server lost nudges), which marks nobody's change. */
export interface LiveRead {
  keys: ReadonlySet<string>;
  all: boolean;
  catchUp: boolean;
}

/** What a page shows: a project by key (null: every project), and with `keys` only the issues it names. */
export interface LiveTarget {
  project: string | null;
  keys?: () => readonly string[] | null;
}

const GATHER_MS = 400;
const SPACING_MS = 2000;
const HIDDEN_MS = 30_000;
const BACKOFF_FIRST_MS = 1000;
const BACKOFF_MAX_MS = 30_000;

interface Watcher {
  target: LiveTarget;
  read: (live: LiveRead) => Promise<unknown> | unknown;
  owed: LiveRead | null;
  timer: ReturnType<typeof setTimeout> | null;
  reading: boolean;
  lastAt: number;
  /** When the first nudge it owes came: a burst never holds its read back past 2 s after it. */
  since: number;
}

/** Live updates (design 2026-12-11-wilco-live-updates, decisions 7 to 9): the one `EventSource` on `/api/v1/live`, held while someone is signed in and the tab is visible, closed 30 s after the tab is hidden and opened again on return (its `ready` is then the return-to-tab read). A page says what it shows (`watch`) and reads again through its own store when a nudge names it: 400 ms after the last nudge, at most once every 2 s, and once more after a read that a nudge arrived during. Loaded by the lazy pages and the sidebar's deferred For you mark, never by the initial bundle. */
@Injectable({ providedIn: 'root' })
export class LiveUpdates {
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(SessionStore);
  private readonly person = this.session.person;
  private readonly visible = signal(true);
  private readonly watchers = new Set<Watcher>();
  private source: EventSource | null = null;
  private hiding: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private backoff = BACKOFF_FIRST_MS;
  /** The last stream sent its `ready` and was not refused since. A proxy that refuses event streams, or answers and holds their events back, leaves it false: a return to the tab then reads by itself, as it did before live updates. */
  private heard = false;
  /** The tab was hidden: the next visible is a return. */
  private away = false;
  /** The open stream's id, a new object at each `ready` and `reread` (presence says again what the tab shows); null while no stream is open. */
  readonly stream = signal<{ id: string } | null>(null);
  private readonly presenceHeard = new Set<(key: string) => void>();

  constructor() {
    const follow = () => this.visible.set(this.document.visibilityState !== 'hidden');
    follow();
    this.document.addEventListener('visibilitychange', follow);
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => {
      this.document.removeEventListener('visibilitychange', follow);
      this.close();
      for (const watcher of this.watchers) if (watcher.timer) clearTimeout(watcher.timer);
    });
    effect(() => {
      const wanted = this.person() !== null;
      const visible = this.visible();
      untracked(() => {
        if (this.hiding) clearTimeout(this.hiding);
        this.hiding = null;
        if (!wanted) this.close();
        else if (visible) {
          if (this.away && !this.heard) this.tellAll({ keys: new Set(), all: true, catchUp: true });
          this.open();
        }
        // A quick switch away and back keeps the stream.
        else this.hiding = setTimeout(() => this.close(), HIDDEN_MS);
        this.away = !visible;
      });
    });
  }

  /** Calls `read` when a nudge names what `target` shows, and after every catch-up; answers the function that stops it. */
  watch(target: LiveTarget, read: Watcher['read']): () => void {
    const watcher: Watcher = {
      target,
      read,
      owed: null,
      timer: null,
      reading: false,
      lastAt: 0,
      since: 0,
    };
    this.watchers.add(watcher);
    return () => {
      this.watchers.delete(watcher);
      if (watcher.timer) clearTimeout(watcher.timer);
    };
  }

  /** Calls `heard` with an issue's key when who else shows it changed (presence: names only, then a read); answers the function that stops it. */
  onPresence(heard: (key: string) => void): () => void {
    this.presenceHeard.add(heard);
    return () => this.presenceHeard.delete(heard);
  }

  private open(): void {
    if (this.source || typeof EventSource === 'undefined') return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const source = new EventSource('/api/v1/live');
    this.source = source;
    this.heard = false;
    const catchUp = () => {
      this.backoff = BACKOFF_FIRST_MS;
      this.heard = true;
      this.tellAll({ keys: new Set(), all: true, catchUp: true });
    };
    source.addEventListener('ready', (event) => {
      const id = parsed(event, 'stream');
      this.stream.set(id ? { id } : null);
      catchUp();
    });
    source.addEventListener('reread', () => {
      const now = this.stream();
      if (now) this.stream.set({ ...now });
      catchUp();
    });
    source.addEventListener('presence', (event) => {
      const key = parsed(event, 'key');
      if (key) for (const heard of this.presenceHeard) heard(key);
    });
    source.addEventListener('nudge', (event) => this.nudged((event as MessageEvent<string>).data));
    // The browser retries a dropped stream itself; a refused one (a proxy's 502 during a restart, a 401) is closed for good, so it is opened again here, with backoff, while it is still wanted. A 401 is a session that ended elsewhere: the session is read, and once it says nobody is signed in the stream is no longer wanted.
    source.addEventListener('error', () => {
      if (source.readyState !== EventSource.CLOSED || this.source !== source) return;
      this.source = null;
      this.stream.set(null);
      this.heard = false;
      void this.session.endedIfGone();
      this.retry = setTimeout(() => {
        this.retry = null;
        if (this.person() !== null && this.visible()) this.open();
      }, this.backoff);
      this.backoff = Math.min(this.backoff * 2, BACKOFF_MAX_MS);
    });
  }

  private close(): void {
    this.source?.close();
    this.source = null;
    this.stream.set(null);
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
  }

  private nudged(data: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof parsed !== 'object' || parsed === null) return;
    const { project, keys, all } = parsed as { project?: unknown; keys?: unknown; all?: unknown };
    if (typeof project !== 'string') return;
    const named = Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : [];
    for (const watcher of this.watchers) {
      const { target } = watcher;
      if (target.project !== null && target.project !== project) continue;
      const mine = target.keys?.();
      if (mine && all !== true && !named.some((key) => mine.includes(key))) continue;
      this.owe(watcher, { keys: new Set(named), all: all === true, catchUp: false });
    }
  }

  private tellAll(live: LiveRead): void {
    for (const watcher of this.watchers) this.owe(watcher, live);
  }

  /** Gathers what a watcher owes and starts its read: 400 ms after the last nudge but at most 2 s after the first it owes, 2 s after its last read began, never two at once. */
  private owe(watcher: Watcher, live: LiveRead): void {
    const owed = watcher.owed;
    if (!owed) watcher.since = Date.now();
    watcher.owed = owed
      ? {
          keys: new Set([...owed.keys, ...live.keys]),
          all: owed.all || live.all,
          // A nudge right after a catch-up marks nothing: the catch-up also reads what changed while away.
          catchUp: owed.catchUp || live.catchUp,
        }
      : live;
    if (watcher.reading) return;
    this.schedule(watcher);
  }

  private schedule(watcher: Watcher): void {
    if (watcher.timer) clearTimeout(watcher.timer);
    const now = Date.now();
    // An assistant moving a card every 300 ms would otherwise put the read off until it stops.
    const gather = Math.min(GATHER_MS, watcher.since + SPACING_MS - now);
    const wait = Math.max(gather, watcher.lastAt + SPACING_MS - now, 0);
    watcher.timer = setTimeout(() => void this.run(watcher), wait);
  }

  private async run(watcher: Watcher): Promise<void> {
    watcher.timer = null;
    const live = watcher.owed;
    if (!live || !this.watchers.has(watcher)) return;
    watcher.owed = null;
    watcher.reading = true;
    watcher.lastAt = Date.now();
    try {
      await watcher.read(live);
    } catch {
      // A failed live read says nothing; the next nudge or the return reads again.
    } finally {
      watcher.reading = false;
      if (watcher.owed) this.schedule(watcher);
    }
  }
}

/** A string field of an event's JSON data, or null. */
function parsed(event: Event, field: string): string | null {
  try {
    const value: unknown = JSON.parse((event as MessageEvent<string>).data)?.[field];
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}
