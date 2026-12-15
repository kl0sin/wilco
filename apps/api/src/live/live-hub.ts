import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import pg from 'pg';
import { type CallerBinding, highestRole } from '../access/ability.js';
import type { Caller } from '../access/caller.js';
import { bindingsWithIdeas } from '../access/still-active.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';

// What a stream writes to: the response, or a test's stand-in.
export type LiveSink = {
  write(chunk: string): boolean;
  end(): unknown;
  once(event: 'close', listener: () => void): unknown;
  // The client left: a response whose 'close' already fired never fires it again.
  readonly destroyed?: boolean;
};

// One page of one stream showing one issue, as every process hears it.
export type PresenceEntry = {
  stream: string;
  user: string;
  key: string;
  // The project's id: only streams that may read it hear of the entry.
  project: string;
  // When the stream first showed the issue (ms), so "the first two to arrive" is the same in every process.
  since: number;
};

type Stream = {
  // Sent in `ready`: the page names it when it says which issue it shows (presence).
  id: string;
  caller: Caller;
  sink: LiveSink;
  // The ids of the projects this person may read now.
  projects: ReadonlySet<string>;
  // Nudges and access checks in the order they came, so a nudge after an access change waits for the new set.
  chain: Promise<void>;
  life: NodeJS.Timeout;
};

// Design 2026-12-11-wilco-live-updates, decisions 3, 5 and 6.
const BEAT_MS = 25_000;
const LIFE_MS = 10 * 60_000;
const LIFE_SPREAD_MS = 60_000;
const PER_PERSON = 20;
const BACKOFF_FIRST_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
// Presence: an entry not heard for this long is gone (its process, a lost "off", a stream id that is no stream); its holder says it again every beat.
const PRESENCE_STALE_MS = 60_000;
// Presence caps (review 2026-12-12), as every process counts them: a stream shows at most a page, a pane and a modal (and one spare); a person's entries live on at most `PER_PERSON` streams.
const PRESENCE_PER_STREAM = 4;
// The listening connection's name in pg_stat_activity.
export const LISTENER_NAME = 'wilco-live';

// The live updates of this API process: one LISTEN connection of its own outside the pool, and the open streams of `GET /live`. A NOTIFY names a project (and its issues); each stream hears it only when its person may read that project, and the page reads again through the endpoints it already uses.
@Injectable()
export class LiveHub implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly streams = new Set<Stream>();
  private beat: NodeJS.Timeout | undefined;
  // Presence: drops what nobody said for a minute, while the roster holds anything, streams or not.
  private sweeper: NodeJS.Timeout | undefined;
  private listener: pg.Client | null = null;
  private retry: NodeJS.Timeout | undefined;
  private backoff = BACKOFF_FIRST_MS;
  private closed = false;
  // Counts access NOTIFYs, so a stream whose projects were read before one came works them out again (`accessSeen`, `open`).
  private accessCount = 0;
  // Presence (design, "Presence"): who shows which issue, by `stream|user|key`, in every process, built only from `wilco_presence` NOTIFYs. Nothing stored.
  private readonly roster = new Map<string, PresenceEntry & { heard: number }>();

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  get size(): number {
    return this.streams.size;
  }

  // Taken before `readable` and given to `open`: an access change in between is not missed.
  get accessSeen(): number {
    return this.accessCount;
  }

  // After every module started, so an app that fails to start never leaves a connection trying.
  onApplicationBootstrap(): void {
    void this.listen();
  }

  // Before Nest closes the server, which would otherwise wait on the open streams for ever, and before the pool goes.
  async onModuleDestroy(): Promise<void> {
    this.closed = true;
    clearTimeout(this.retry);
    clearInterval(this.sweeper);
    // Deleting the entry being visited is safe in a Set's iteration.
    for (const stream of this.streams) this.close(stream);
    const listener = this.listener;
    this.listener = null;
    await listener?.end().catch(() => undefined);
  }

  // The project ids a person may read now, the way every read decides it (`visibleProjectIds`); with no `bindings`, read afresh. Null: the person is disabled or has no organisation role.
  async readable(
    caller: Caller,
    bindings?: readonly CallerBinding[],
  ): Promise<ReadonlySet<string> | null> {
    let now = bindings;
    if (now === undefined) {
      const active = await this.db
        .selectFrom('user')
        .select('id')
        .where('id', '=', caller.userId)
        .where('disabled_at', 'is', null)
        .executeTakeFirst();
      if (!active) return null;
      now = await bindingsWithIdeas(this.db, caller.userId);
    }
    if (!highestRole(now)) return null;
    const rows = await visibleProjectIds(this.db, { caller, bindings: now }).execute();
    return new Set(rows.map((row) => row.id));
  }

  // Opens a stream for a signed-in person with the projects they may read (`readable` on the bindings their request was let in on, read after `accessSeen` answered `seen`): `retry`, then `ready`. A client that left meanwhile gets nothing; an access change meanwhile works the projects out again.
  open(
    caller: Caller,
    readable: ReadonlySet<string> | null,
    sink: LiveSink,
    seen = this.accessCount,
  ): void {
    if (sink.destroyed) return;
    const projects = readable ?? new Set<string>();
    const mine = [...this.streams].filter((each) => each.caller.userId === caller.userId);
    // A Set keeps the order of insertion: the first is the oldest.
    if (mine.length >= PER_PERSON && mine[0]) this.close(mine[0]);
    const stream: Stream = {
      id: randomUUID(),
      caller,
      sink,
      projects,
      chain: Promise.resolve(),
      life: setTimeout(
        // The browser comes back on a new stream within seconds: its presence is not said to end, or everyone would see the person leave and arrive again every ten minutes. The new stream's PUT keeps the first arrival; without one the entries go stale.
        () => this.close(stream, false),
        LIFE_MS - LIFE_SPREAD_MS + Math.random() * 2 * LIFE_SPREAD_MS,
      ).unref(),
    };
    this.streams.add(stream);
    sink.once('close', () => this.drop(stream));
    sink.write(`retry: ${3000 + Math.floor(Math.random() * 5001)}\n\n`);
    sink.write(`event: ready\ndata: ${JSON.stringify({ stream: stream.id })}\n\n`);
    if (seen !== this.accessCount) this.recheck(stream);
    this.beat ??= setInterval(() => {
      for (const each of this.streams) each.sink.write(':\n\n');
      this.presenceBeat();
    }, BEAT_MS).unref();
  }

  // A NOTIFY on `wilco_live`: `{ id, project, keys }` or `{ id, project, all }`.
  nudge(payload: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || !('id' in parsed)) return;
    const { id, ...named } = parsed;
    const message = `event: nudge\ndata: ${JSON.stringify(named)}\n\n`;
    for (const stream of this.streams)
      this.queue(stream, () => {
        if (stream.projects.has(String(id))) stream.sink.write(message);
      });
  }

  // A NOTIFY on `wilco_access`: every stream works out its projects again; one that cannot (no rights left, the person disabled, the database unreachable) ends, and its reconnect checks the session.
  access(): void {
    this.accessCount++;
    for (const stream of this.streams) this.recheck(stream);
  }

  private recheck(stream: Stream): void {
    this.queue(stream, async () => {
      const projects = await this.readable(stream.caller).catch(() => null);
      if (projects === null) this.close(stream);
      else {
        stream.projects = projects;
        for (const entry of this.held(stream))
          if (!projects.has(entry.project)) this.say({ ...entry, on: false });
      }
    });
  }

  // Nudges may have been lost (the listening connection dropped): every page reads again.
  reread(): void {
    for (const stream of this.streams)
      this.queue(stream, () => {
        stream.sink.write('event: reread\ndata: {}\n\n');
      });
  }

  private queue(stream: Stream, step: () => void | Promise<void>): void {
    stream.chain = stream.chain.then(() => (this.streams.has(stream) ? step() : undefined));
  }

  private close(stream: Stream, leave = true): void {
    this.drop(stream, leave);
    stream.sink.end();
  }

  private drop(stream: Stream, leave = true): void {
    if (!this.streams.delete(stream)) return;
    clearTimeout(stream.life);
    // On shutdown the pool is going: the others let these entries go stale.
    if (leave && !this.closed)
      for (const entry of this.held(stream)) this.say({ ...entry, on: false });
    if (this.streams.size === 0) {
      clearInterval(this.beat);
      this.beat = undefined;
    }
  }

  // Presence: a page of the stream `stream` (its person's) shows the issue `key` of project `project` (its id), or no longer does. Sent to every process, this one too; whichever answered the request.
  async show(entry: Omit<PresenceEntry, 'since'>, on: boolean): Promise<void> {
    await this.send({ ...entry, since: Date.now(), on });
  }

  // The people a page of `key` shows, by first arrival, one entry per person, the reader left out.
  here(key: string, reader: string): string[] {
    const first = new Map<string, number>();
    const fresh = Date.now() - PRESENCE_STALE_MS;
    for (const entry of this.roster.values())
      if (entry.key === key && entry.user !== reader && entry.heard >= fresh)
        first.set(entry.user, Math.min(first.get(entry.user) ?? Infinity, entry.since));
    return [...first].sort((a, b) => a[1] - b[1]).map(([user]) => user);
  }

  // A `wilco_presence` NOTIFY: the roster changes, and the streams that may read the project hear the key (names only; the page reads who).
  presence(payload: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (typeof parsed !== 'object' || parsed === null) return;
    const entry = parsed as PresenceEntry & { on: boolean };
    if (typeof entry.key !== 'string' || typeof entry.stream !== 'string') return;
    const id = `${entry.stream}|${entry.user}|${entry.key}`;
    const was = this.roster.get(id);
    // The person's earliest arrival on the issue, on any of their streams: a new stream (after the old one's life, a reconnect) keeps their place.
    let since = entry.since;
    for (const other of this.roster.values())
      if (other.user === entry.user && other.key === entry.key)
        since = Math.min(since, other.since);
    // The same entry said again (a beat, a page's PUT after `ready`) keeps its first arrival, and moves to the end: the Map's order is the order last heard.
    if (entry.on) {
      this.roster.delete(id);
      if (!was) this.cap(entry);
      this.roster.set(id, {
        stream: entry.stream,
        user: entry.user,
        key: entry.key,
        project: entry.project,
        since,
        heard: Date.now(),
      });
      this.sweeper ??= setInterval(() => this.sweep(), BEAT_MS).unref();
    } else this.roster.delete(id);
    // An "off" names no project: the entry it ends does.
    if (entry.on && !was) this.told(entry);
    else if (!entry.on && was) this.told(was);
  }

  // Before a new entry joins: the person's stream holds `PRESENCE_PER_STREAM` at most and the person `PER_PERSON` streams; the least lately heard goes. Every process hears the same NOTIFYs in the same order, so all drop the same. Counted per person, so naming someone else's stream id never pushes their entries out.
  private cap(entry: PresenceEntry): void {
    const mine = [...this.roster].filter(([, each]) => each.user === entry.user);
    const stream = mine.filter(([, each]) => each.stream === entry.stream);
    if (stream.length >= PRESENCE_PER_STREAM && stream[0]) this.forget(...stream[0]);
    const streams = new Set(mine.map(([, each]) => each.stream));
    const oldest = mine[0]?.[1].stream;
    if (!streams.has(entry.stream) && streams.size >= PER_PERSON)
      for (const [id, each] of mine) if (each.stream === oldest) this.forget(id, each);
  }

  private forget(id: string, entry: PresenceEntry): void {
    this.roster.delete(id);
    this.told(entry);
  }

  // On its own interval: what nobody said for a minute goes (its process, a lost "off", a stream id that is no stream).
  private sweep(): void {
    const stale = Date.now() - PRESENCE_STALE_MS;
    for (const [id, entry] of this.roster) if (entry.heard < stale) this.forget(id, entry);
    if (this.roster.size === 0) {
      clearInterval(this.sweeper);
      this.sweeper = undefined;
    }
  }

  // Every beat: what this process's streams show is said again, with its first arrival.
  private presenceBeat(): void {
    for (const stream of this.streams)
      for (const entry of this.held(stream)) this.say({ ...entry, on: true });
  }

  // The entries of a stream this process holds, for its own person only: a stream id is never someone else's.
  private held(stream: Stream): PresenceEntry[] {
    return [...this.roster.values()]
      .filter((entry) => entry.stream === stream.id && entry.user === stream.caller.userId)
      .map(({ stream: id, user, key, project, since }) => ({
        stream: id,
        user,
        key,
        project,
        since,
      }));
  }

  private told(entry: PresenceEntry): void {
    const message = `event: presence\ndata: ${JSON.stringify({ key: entry.key })}\n\n`;
    for (const stream of this.streams)
      if (stream.caller.userId !== entry.user)
        this.queue(stream, () => {
          if (stream.projects.has(entry.project)) stream.sink.write(message);
        });
  }

  private say(entry: PresenceEntry & { on: boolean }): void {
    void this.send(entry).catch(() => undefined);
  }

  // ponytail: one NOTIFY per entry and beat; tens per process. Batch them if a process ever holds thousands.
  protected async send(entry: PresenceEntry & { on: boolean }): Promise<void> {
    await sql`select pg_notify('wilco_presence', ${JSON.stringify(entry)})`.execute(this.db);
  }

  // One LISTEN connection, opened again with backoff (1 s, doubling, at most 30 s) when it drops; once it listens again, access is worked out again and every stream reads again, as nudges sent in the gap are lost.
  private async listen(): Promise<void> {
    if (this.closed) return;
    const client = new pg.Client({
      connectionString: this.config.databaseUrl,
      application_name: LISTENER_NAME,
      connectionTimeoutMillis: 5000,
      // A connection a cloud NAT or load balancer drops without a word is noticed by TCP's probes after 30 s idle (the OS's default waits 2 h).
      keepAlive: true,
      keepAliveInitialDelayMillis: 30_000,
    });
    this.listener = client;
    client.on('error', () => this.lost(client));
    client.on('end', () => this.lost(client));
    client.on('notification', ({ channel, payload }) => {
      if (channel === 'wilco_access') this.access();
      else if (channel === 'wilco_presence') this.presence(payload ?? '');
      else this.nudge(payload ?? '');
    });
    try {
      await client.connect();
      await client.query('listen wilco_live; listen wilco_access; listen wilco_presence');
    } catch {
      this.lost(client);
      return;
    }
    if (this.listener !== client) return;
    this.backoff = BACKOFF_FIRST_MS;
    this.access();
    this.reread();
  }

  private lost(client: pg.Client): void {
    if (this.listener !== client) return;
    this.listener = null;
    void client.end().catch(() => undefined);
    if (this.closed) return;
    this.retry = setTimeout(() => void this.listen(), this.backoff).unref();
    this.backoff = Math.min(this.backoff * 2, BACKOFF_MAX_MS);
  }
}
