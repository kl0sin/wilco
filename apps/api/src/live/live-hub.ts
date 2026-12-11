import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Kysely } from 'kysely';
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

type Stream = {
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
// The listening connection's name in pg_stat_activity.
export const LISTENER_NAME = 'wilco-live';

// The live updates of this API process: one LISTEN connection of its own outside the pool, and the open streams of `GET /live`. A NOTIFY names a project (and its issues); each stream hears it only when its person may read that project, and the page reads again through the endpoints it already uses.
@Injectable()
export class LiveHub implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly streams = new Set<Stream>();
  private beat: NodeJS.Timeout | undefined;
  private listener: pg.Client | null = null;
  private retry: NodeJS.Timeout | undefined;
  private backoff = BACKOFF_FIRST_MS;
  private closed = false;
  // Counts access NOTIFYs, so a stream whose projects were read before one came works them out again (`accessSeen`, `open`).
  private accessCount = 0;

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
      caller,
      sink,
      projects,
      chain: Promise.resolve(),
      life: setTimeout(
        () => this.close(stream),
        LIFE_MS - LIFE_SPREAD_MS + Math.random() * 2 * LIFE_SPREAD_MS,
      ).unref(),
    };
    this.streams.add(stream);
    sink.once('close', () => this.drop(stream));
    sink.write(`retry: ${3000 + Math.floor(Math.random() * 5001)}\n\n`);
    sink.write('event: ready\ndata: {}\n\n');
    if (seen !== this.accessCount) this.recheck(stream);
    this.beat ??= setInterval(() => {
      for (const each of this.streams) each.sink.write(':\n\n');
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
      else stream.projects = projects;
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

  private close(stream: Stream): void {
    this.drop(stream);
    stream.sink.end();
  }

  private drop(stream: Stream): void {
    if (!this.streams.delete(stream)) return;
    clearTimeout(stream.life);
    if (this.streams.size === 0) {
      clearInterval(this.beat);
      this.beat = undefined;
    }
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
      else this.nudge(payload ?? '');
    });
    try {
      await client.connect();
      await client.query('listen wilco_live; listen wilco_access');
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
