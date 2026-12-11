import type { Kysely } from 'kysely';
import pg from 'pg';
import type { Caller } from '../access/caller.js';
import type { Config } from '../config/config.js';
import type { DB } from '../db/db.types.js';
import { LiveHub, type LiveSink } from './live-hub.js';

class Sink implements LiveSink {
  text = '';
  ended = false;
  private onClose: (() => void) | null = null;
  write(chunk: string): boolean {
    this.text += chunk;
    return true;
  }
  end(): this {
    if (!this.ended) {
      this.ended = true;
      this.onClose?.();
    }
    return this;
  }
  once(_event: 'close', listener: () => void): this {
    this.onClose = listener;
    return this;
  }
  // The events written, by name (`message` for a comment-free data line), each with its data.
  events(): { event: string; data: string }[] {
    return this.text
      .split('\n\n')
      .filter((block) => /^(event|data):/m.test(block))
      .map((block) => ({
        event: /^event: (.*)$/m.exec(block)?.[1] ?? 'message',
        data: /^data: (.*)$/m.exec(block)?.[1] ?? '',
      }));
  }
}

const caller = (userId: string): Caller => ({
  userId,
  credential: { kind: 'session', id: `s-${userId}` },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: 'r',
  clientName: null,
});

const nudge = (id: string, body: object) => JSON.stringify({ id, ...body });

describe('LiveHub', () => {
  let hub: LiveHub;
  let readable: ReturnType<typeof vi.fn<LiveHub['readable']>>;
  const open = async (userId: string, projects: string[]) => {
    const sink = new Sink();
    hub.open(caller(userId), new Set(projects), sink);
    return sink;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    hub = new LiveHub({} as Kysely<DB>, { databaseUrl: 'postgres://nowhere' } as Config);
    readable = vi.fn<LiveHub['readable']>();
    vi.spyOn(hub, 'readable').mockImplementation(readable);
  });
  afterEach(async () => {
    await hub.onModuleDestroy();
    vi.useRealTimers();
  });

  it('starts with a random retry of 3 to 8 s and `ready`', async () => {
    const sink = await open('anna', ['p1']);
    const retry = Number(/^retry: (\d+)$/m.exec(sink.text)?.[1]);
    expect(retry).toBeGreaterThanOrEqual(3000);
    expect(retry).toBeLessThanOrEqual(8000);
    expect(sink.events()).toEqual([{ event: 'ready', data: '{}' }]);
  });

  it('sends a nudge only to the streams that may read its project, without the id', async () => {
    const anna = await open('anna', ['p1', 'p2']);
    const piotr = await open('piotr', ['p2']);
    hub.nudge(nudge('p1', { project: 'DSP', keys: ['DSP-16'] }));
    hub.nudge(nudge('p2', { project: 'DPF', all: true }));
    hub.nudge('not json');
    await vi.advanceTimersByTimeAsync(1);
    expect(anna.events().slice(1)).toEqual([
      { event: 'nudge', data: '{"project":"DSP","keys":["DSP-16"]}' },
      { event: 'nudge', data: '{"project":"DPF","all":true}' },
    ]);
    expect(piotr.events().slice(1)).toEqual([
      { event: 'nudge', data: '{"project":"DPF","all":true}' },
    ]);
  });

  it('writes a comment line every 25 s', async () => {
    const sink = await open('anna', []);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(sink.text.endsWith(':\n\n')).toBe(true);
  });

  it('ends a stream after 9 to 11 minutes', async () => {
    const sink = await open('anna', []);
    await vi.advanceTimersByTimeAsync(9 * 60_000 - 1);
    expect(sink.ended).toBe(false);
    await vi.advanceTimersByTimeAsync(2 * 60_000 + 1);
    expect(sink.ended).toBe(true);
    expect(hub.size).toBe(0);
  });

  it('ends the oldest of a person’s streams when the 21st opens', async () => {
    const first = await open('anna', []);
    for (let i = 0; i < 19; i++) await open('anna', []);
    const other = await open('piotr', []);
    expect(first.ended).toBe(false);
    await open('anna', []);
    expect(first.ended).toBe(true);
    expect(other.ended).toBe(false);
    expect(hub.size).toBe(21);
  });

  it('works out every stream’s projects again on an access change, and ends a stream with no rights left', async () => {
    const anna = await open('anna', ['p1']);
    const piotr = await open('piotr', ['p1']);
    readable.mockImplementation(async (who: Caller) => (who.userId === 'anna' ? new Set() : null));
    hub.access();
    // Sent right after the change: it waits for the new sets.
    hub.nudge(nudge('p1', { project: 'DSP', keys: ['DSP-1'] }));
    await vi.advanceTimersByTimeAsync(1);
    expect(anna.events().map((e) => e.event)).toEqual(['ready']);
    expect(anna.ended).toBe(false);
    expect(piotr.ended).toBe(true);
  });

  it('ends a stream whose projects cannot be read again', async () => {
    const anna = await open('anna', ['p1']);
    readable.mockRejectedValue(new Error('database gone'));
    hub.access();
    await vi.advanceTimersByTimeAsync(1);
    expect(anna.ended).toBe(true);
  });

  it('tells every stream to read again', async () => {
    const anna = await open('anna', ['p1']);
    hub.reread();
    await vi.advanceTimersByTimeAsync(1);
    expect(anna.events().map((e) => e.event)).toEqual(['ready', 'reread']);
  });

  it('works out a stream’s projects again when access changed between reading them and opening it (review 2026-12-11)', async () => {
    const seen = hub.accessSeen;
    hub.access();
    readable.mockResolvedValue(new Set());
    const anna = new Sink();
    hub.open(caller('anna'), new Set(['p1']), anna, seen);
    hub.nudge(nudge('p1', { project: 'DSP', keys: ['DSP-1'] }));
    await vi.advanceTimersByTimeAsync(1);
    expect(anna.events().map((e) => e.event)).toEqual(['ready']);
  });

  it('opens no stream for a client that left while its projects were read (review 2026-12-11)', () => {
    const gone = Object.assign(new Sink(), { destroyed: true });
    hub.open(caller('anna'), new Set(['p1']), gone);
    expect(hub.size).toBe(0);
    expect(gone.text).toBe('');
  });

  it('listens on a connection with TCP keepalive, so a silently dropped one is noticed (review 2026-12-11)', () => {
    const made: pg.ClientConfig[] = [];
    vi.spyOn(pg, 'Client').mockImplementation(function (
      this: unknown,
      config?: string | pg.ClientConfig,
    ) {
      made.push(config as pg.ClientConfig);
      return {
        on: () => undefined,
        connect: () => new Promise(() => undefined),
        end: () => Promise.resolve(),
      } as unknown as pg.Client;
    } as unknown as typeof pg.Client);
    hub.onApplicationBootstrap();
    expect(made[0]).toMatchObject({ keepAlive: true });
    expect(made[0]?.keepAliveInitialDelayMillis).toBeLessThanOrEqual(60_000);
  });

  it('ends every stream on shutdown', async () => {
    const anna = await open('anna', ['p1']);
    const piotr = await open('piotr', ['p1']);
    await hub.onModuleDestroy();
    expect([anna.ended, piotr.ended]).toEqual([true, true]);
    expect(hub.size).toBe(0);
  });
});
