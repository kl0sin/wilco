import type { Kysely } from 'kysely';
import pg from 'pg';
import type { Caller } from '../access/caller.js';
import type { Config } from '../config/config.js';
import type { DB } from '../db/db.types.js';
import { LiveHub, type LiveSink, type PresenceEntry } from './live-hub.js';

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
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('starts with a random retry of 3 to 8 s and `ready`', async () => {
    const sink = await open('anna', ['p1']);
    const retry = Number(/^retry: (\d+)$/m.exec(sink.text)?.[1]);
    expect(retry).toBeGreaterThanOrEqual(3000);
    expect(retry).toBeLessThanOrEqual(8000);
    const [ready] = sink.events();
    expect(ready?.event).toBe('ready');
    expect(JSON.parse(ready?.data ?? '')).toEqual({
      stream: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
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

  describe('presence', () => {
    // What a NOTIFY on wilco_presence would bring back to this process.
    let sent: (PresenceEntry & { on: boolean })[];
    beforeEach(() => {
      sent = [];
      vi.spyOn(hub as unknown as { send: LiveHub['show'] }, 'send').mockImplementation(
        async (entry) => {
          sent.push(entry as PresenceEntry & { on: boolean });
          hub.presence(JSON.stringify(entry));
        },
      );
    });
    const streamOf = (sink: Sink) =>
      (JSON.parse(sink.events()[0]?.data ?? '{}') as { stream: string }).stream;
    const shows = (sink: Sink, user: string, key = 'DSP-16', project = 'p1') =>
      hub.show({ stream: streamOf(sink), user, key, project }, true);
    const presence = (sink: Sink) =>
      sink
        .events()
        .filter((e) => e.event === 'presence')
        .map((e) => e.data);

    it('tells the others who may read the project, never the person; lists by first arrival, once per person, without the reader', async () => {
      const anna = await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      const majaAgain = await open('maja', ['p1']);
      const piotr = await open('piotr', ['p1']);
      const ewa = await open('ewa', ['p2']);
      await shows(maja, 'maja');
      await vi.advanceTimersByTimeAsync(5);
      await shows(piotr, 'piotr');
      await vi.advanceTimersByTimeAsync(5);
      await shows(majaAgain, 'maja');
      await shows(anna, 'anna');
      await vi.advanceTimersByTimeAsync(1);
      // Maja's second tab is told too (one more read, the same face).
      expect(presence(anna)).toEqual(Array(3).fill('{"key":"DSP-16"}'));
      expect(presence(maja)).toEqual(['{"key":"DSP-16"}', '{"key":"DSP-16"}']);
      expect(presence(ewa)).toEqual([]);
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja', 'piotr']);
      expect(hub.here('DSP-16', 'maja')).toEqual(['piotr', 'anna']);
      expect(hub.here('DSP-17', 'anna')).toEqual([]);
    });

    it('lets go when the page leaves, the stream ends or the project can no longer be read', async () => {
      const anna = await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      const piotr = await open('piotr', ['p1']);
      await shows(maja, 'maja');
      await shows(piotr, 'piotr');
      await shows(piotr, 'piotr', 'DSP-17');
      await hub.show({ stream: streamOf(maja), user: 'maja', key: 'DSP-16', project: '' }, false);
      expect(hub.here('DSP-16', 'anna')).toEqual(['piotr']);
      piotr.end();
      expect(hub.here('DSP-16', 'anna')).toEqual([]);
      expect(hub.here('DSP-17', 'anna')).toEqual([]);
      await shows(maja, 'maja');
      readable.mockImplementation(
        async (who: Caller) => new Set(who.userId === 'maja' ? [] : ['p1']),
      );
      hub.access();
      await vi.advanceTimersByTimeAsync(1);
      expect(hub.here('DSP-16', 'anna')).toEqual([]);
      expect(maja.ended).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(presence(anna).length).toBeGreaterThanOrEqual(3);
    });

    it('says its own entries again every beat with their first arrival, and drops another process’s after a minute unheard', async () => {
      const anna = await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      await shows(maja, 'maja');
      const since = sent[0]?.since;
      // Another process's stream: heard once, never again.
      hub.presence(
        JSON.stringify({
          stream: 'elsewhere',
          user: 'tom',
          key: 'DSP-16',
          project: 'p1',
          since: Date.now(),
          on: true,
        }),
      );
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja', 'tom']);
      sent.length = 0;
      await vi.advanceTimersByTimeAsync(25_000);
      expect(sent).toEqual([expect.objectContaining({ user: 'maja', since, on: true })]);
      await vi.advanceTimersByTimeAsync(50_000);
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja']);
      expect(presence(anna).length).toBe(3);
    });

    it('keeps a person in place across the end of a stream’s life: no “off”, their first arrival kept on the new stream, and gone only if no new stream says it', async () => {
      // Every stream lives the shortest life: 9 minutes.
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      await vi.advanceTimersByTimeAsync(5);
      const piotr = await open('piotr', ['p1']);
      await shows(maja, 'maja');
      await vi.advanceTimersByTimeAsync(5);
      await shows(piotr, 'piotr');
      sent.length = 0;
      // Past the streams' life; the beats said the entries again meanwhile.
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      expect(maja.ended && piotr.ended).toBe(true);
      expect(sent.filter((each) => !each.on)).toEqual([]);
      // Maja's browser comes back on a new stream; Piotr's does not.
      const again = await open('maja', ['p1']);
      await vi.advanceTimersByTimeAsync(5);
      await shows(again, 'maja');
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja', 'piotr']);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja']);
    });

    it('never holds an entry for a stream of someone else', async () => {
      await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      // Piotr names Maja's stream: his entry is not hers to say again or to end with her stream.
      await shows(maja, 'piotr');
      sent.length = 0;
      await vi.advanceTimersByTimeAsync(25_000);
      expect(sent).toEqual([]);
      maja.end();
      expect(hub.here('DSP-16', 'anna')).toEqual(['piotr']);
      await vi.advanceTimersByTimeAsync(50_000);
      expect(hub.here('DSP-16', 'anna')).toEqual([]);
    });

    it('ignores a payload that is not an entry', () => {
      hub.presence('not json');
      hub.presence('{}');
      hub.presence('null');
      hub.presence('"DSP-16"');
      expect(hub.here('DSP-16', 'anna')).toEqual([]);
    });

    // Another process's PUT, as its NOTIFY reaches this one.
    const heard = (stream: string, user: string, key: string) =>
      hub.presence(
        JSON.stringify({ stream, user, key, project: 'p1', since: Date.now(), on: true }),
      );

    it('holds at most four issues per stream and twenty streams per person, dropping the oldest heard, and tells the others (review 2026-12-12)', async () => {
      const anna = await open('anna', ['p1']);
      for (const n of [1, 2, 3, 4]) heard('s1', 'tom', `DSP-${n}`);
      // Heard again: no longer the oldest.
      heard('s1', 'tom', 'DSP-1');
      await vi.advanceTimersByTimeAsync(1);
      const told = presence(anna).length;
      heard('s1', 'tom', 'DSP-5');
      await vi.advanceTimersByTimeAsync(1);
      expect(['DSP-1', 'DSP-2', 'DSP-5'].map((key) => hub.here(key, 'anna'))).toEqual([
        ['tom'],
        [],
        ['tom'],
      ]);
      expect(presence(anna).slice(told)).toEqual(['{"key":"DSP-2"}', '{"key":"DSP-5"}']);
      // Someone else naming the stream counts on their own: Tom's entries stay.
      heard('s1', 'piotr', 'DSP-6');
      expect(hub.here('DSP-3', 'anna')).toEqual(['tom']);

      for (let n = 2; n <= 20; n++) heard(`s${n}`, 'tom', 'DSP-7');
      expect(hub.here('DSP-1', 'anna')).toEqual(['tom']);
      heard('s21', 'tom', 'DSP-7');
      // The 21st stream: every entry of the oldest stream goes.
      expect(['DSP-1', 'DSP-3', 'DSP-4', 'DSP-5'].map((key) => hub.here(key, 'anna'))).toEqual([
        [],
        [],
        [],
        [],
      ]);
      expect(hub.here('DSP-7', 'anna')).toEqual(['tom']);
      expect(hub.here('DSP-6', 'anna')).toEqual(['piotr']);
    });

    it('keeps a person’s first arrival on their new stream once the old stream’s entry has gone (minors line 123)', async () => {
      await open('anna', ['p1']);
      const maja = await open('maja', ['p1']);
      const piotr = await open('piotr', ['p1']);
      await shows(maja, 'maja');
      await vi.advanceTimersByTimeAsync(5);
      await shows(piotr, 'piotr');
      await vi.advanceTimersByTimeAsync(5);
      const again = await open('maja', ['p1']);
      await shows(again, 'maja');
      // The page's PUT on the new stream lets the old entry go (`was`).
      await hub.show({ stream: streamOf(maja), user: 'maja', key: 'DSP-16', project: '' }, false);
      expect(hub.here('DSP-16', 'anna')).toEqual(['maja', 'piotr']);
    });

    it('lists a person by their earliest arrival when another process says it after a later one (minors line 123)', () => {
      const at = Date.now();
      const said = (stream: string, user: string, since: number) =>
        hub.presence(
          JSON.stringify({ stream, user, key: 'DSP-16', project: 'p1', since, on: true }),
        );
      said('s1', 'tom', at + 5);
      said('s2', 'piotr', at + 3);
      said('s3', 'tom', at);
      expect(hub.here('DSP-16', 'anna')).toEqual(['tom', 'piotr']);
    });

    it('lists no one unheard for a minute, before the sweep takes them (minors line 123)', async () => {
      heard('elsewhere', 'tom', 'DSP-16');
      const roster = (hub as unknown as { roster: Map<string, unknown> }).roster;
      await vi.advanceTimersByTimeAsync(61_000);
      expect([hub.here('DSP-16', 'anna'), roster.size]).toEqual([[], 1]);
    });

    it('sweeps entries nobody said for a minute on its own, in a process with no streams', async () => {
      heard('elsewhere', 'tom', 'DSP-16');
      const roster = (hub as unknown as { roster: Map<string, unknown> }).roster;
      expect(roster.size).toBe(1);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(roster.size).toBe(0);
    });
  });

  it('ends every stream on shutdown', async () => {
    const anna = await open('anna', ['p1']);
    const piotr = await open('piotr', ['p1']);
    await hub.onModuleDestroy();
    expect([anna.ended, piotr.ended]).toEqual([true, true]);
    expect(hub.size).toBe(0);
  });
});
