import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Me } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { type LiveRead, LiveUpdates } from './live-updates';

/** A stand-in for the browser's EventSource: the spec sends its events. */
class FakeSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static made: FakeSource[] = [];
  readyState = FakeSource.CONNECTING;
  constructor(readonly url: string) {
    super();
    FakeSource.made.push(this);
  }
  close(): void {
    this.readyState = FakeSource.CLOSED;
  }
  send(type: string, data: object = {}): void {
    this.readyState = FakeSource.OPEN;
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
  }
  refuse(): void {
    this.readyState = FakeSource.CLOSED;
    this.dispatchEvent(new Event('error'));
  }
}

const open = () => FakeSource.made.filter((s) => s.readyState !== FakeSource.CLOSED);
const last = () => FakeSource.made.at(-1) as FakeSource;

function tab(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

function setUp(person: Me['user'] | null = ANNA.user) {
  vi.useFakeTimers({ now: new Date(2026, 11, 11, 9, 0), shouldClearNativeTimers: true });
  FakeSource.made = [];
  vi.stubGlobal('EventSource', FakeSource);
  const who = signal(person);
  // What /me answers when a refused stream asks: a session, or none (401).
  const me = { signedIn: true };
  const endedIfGone = vi.fn(async () => {
    if (!me.signedIn) who.set(null);
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: SessionStore, useValue: { person: who, endedIfGone } },
      // The real one: every other spec has a fake (test-providers.ts).
      { provide: LiveUpdates, useClass: LiveUpdates },
    ],
  });
  const live = TestBed.inject(LiveUpdates);
  TestBed.tick();
  return { live, who, me, endedIfGone };
}

const reads = () => {
  const calls: LiveRead[] = [];
  return { calls, read: (live: LiveRead) => void calls.push(live) };
};

describe('LiveUpdates (live updates design, decisions 7 to 9)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    tab('visible');
  });

  it('opens one stream on /api/v1/live only while someone is signed in', () => {
    const { who } = setUp(null);
    expect(FakeSource.made).toEqual([]);
    who.set(ANNA.user);
    TestBed.tick();
    expect(open().map((s) => s.url)).toEqual(['/api/v1/live']);
    who.set(null);
    TestBed.tick();
    expect(open()).toEqual([]);
  });

  it('closes 30 s after the tab is hidden, keeps it over a quick switch, and opens again on return', async () => {
    setUp();
    const first = last();
    tab('hidden');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(10_000);
    tab('visible');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(open()).toEqual([first]);
    tab('hidden');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(open()).toEqual([]);
    tab('visible');
    TestBed.tick();
    expect(open()).toHaveLength(1);
    expect(last()).not.toBe(first);
  });

  it('calls every watcher on ready and reread, as a catch-up', async () => {
    const { live } = setUp();
    const board = reads();
    const issue = reads();
    live.watch({ project: 'DSP' }, board.read);
    live.watch({ project: 'DSP', keys: () => ['DSP-16'] }, issue.read);
    last().send('ready');
    await vi.advanceTimersByTimeAsync(400);
    expect(board.calls).toEqual([{ keys: new Set(), all: true, catchUp: true }]);
    expect(issue.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5000);
    last().send('reread');
    await vi.advanceTimersByTimeAsync(400);
    expect([board.calls.length, issue.calls.length]).toEqual([2, 2]);
  });

  it('sends a nudge by project and key', async () => {
    const { live } = setUp();
    const dsp = reads();
    const dsp16 = reads();
    const dpf = reads();
    const any = reads();
    live.watch({ project: 'DSP' }, dsp.read);
    live.watch({ project: 'DSP', keys: () => ['DSP-16'] }, dsp16.read);
    live.watch({ project: 'DPF' }, dpf.read);
    live.watch({ project: null }, any.read);
    last().send('nudge', { project: 'DSP', keys: ['DSP-22'] });
    await vi.advanceTimersByTimeAsync(400);
    expect(dsp.calls).toEqual([{ keys: new Set(['DSP-22']), all: false, catchUp: false }]);
    expect([dsp16.calls.length, dpf.calls.length, any.calls.length]).toEqual([0, 0, 1]);
    await vi.advanceTimersByTimeAsync(5000);
    last().send('nudge', { project: 'DSP', all: true });
    await vi.advanceTimersByTimeAsync(400);
    expect(dsp16.calls).toEqual([{ keys: new Set(), all: true, catchUp: false }]);
  });

  it('gathers nudges: 400 ms after the last, at most one read every 2 s, one more owed during a read', async () => {
    const { live } = setUp();
    let release: () => void = () => undefined;
    const calls: LiveRead[] = [];
    live.watch({ project: 'DSP' }, (read) => {
      calls.push(read);
      return new Promise<void>((done) => (release = done));
    });
    last().send('nudge', { project: 'DSP', keys: ['DSP-1'] });
    await vi.advanceTimersByTimeAsync(300);
    last().send('nudge', { project: 'DSP', keys: ['DSP-2'] });
    await vi.advanceTimersByTimeAsync(300);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([{ keys: new Set(['DSP-1', 'DSP-2']), all: false, catchUp: false }]);
    // During the read: owed, not started.
    last().send('nudge', { project: 'DSP', keys: ['DSP-3'] });
    last().send('nudge', { project: 'DSP', keys: ['DSP-4'] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    release();
    await vi.advanceTimersByTimeAsync(500);
    // 2 s after the last read began.
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(calls.at(-1)).toEqual({ keys: new Set(['DSP-3', 'DSP-4']), all: false, catchUp: false });
    expect(calls).toHaveLength(2);
  });

  it('reads within 2 s of the first nudge of a burst, however long it lasts (review 2026-12-11)', async () => {
    const { live } = setUp();
    const board = reads();
    live.watch({ project: 'DSP' }, board.read);
    // An assistant moving a card every 300 ms for 3 s.
    for (let n = 0; n < 10; n++) {
      last().send('nudge', { project: 'DSP', keys: [`DSP-${n}`] });
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(board.calls).toEqual([
      { keys: new Set([0, 1, 2, 3, 4, 5, 6].map((n) => `DSP-${n}`)), all: false, catchUp: false },
    ]);
    // The next at most 2 s after it.
    await vi.advanceTimersByTimeAsync(1000);
    expect(board.calls).toHaveLength(2);
    expect(board.calls[1]?.keys).toEqual(new Set(['DSP-7', 'DSP-8', 'DSP-9']));
  });

  it('keeps a nudge gathered with a catch-up a catch-up, which marks nobody', async () => {
    const { live } = setUp();
    const board = reads();
    live.watch({ project: 'DSP' }, board.read);
    last().send('ready');
    last().send('nudge', { project: 'DSP', keys: ['DSP-1'] });
    await vi.advanceTimersByTimeAsync(400);
    expect(board.calls).toEqual([{ keys: new Set(['DSP-1']), all: true, catchUp: true }]);
  });

  it('stops calling a watcher that stopped watching', async () => {
    const { live } = setUp();
    const board = reads();
    const stop = live.watch({ project: 'DSP' }, board.read);
    last().send('nudge', { project: 'DSP', keys: ['DSP-1'] });
    stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(board.calls).toEqual([]);
  });

  it('opens a refused stream again with backoff while it is wanted', async () => {
    setUp();
    last().refuse();
    expect(open()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(open()).toHaveLength(1);
    last().refuse();
    await vi.advanceTimersByTimeAsync(1000);
    expect(open()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(open()).toHaveLength(1);
  });

  it('stops opening a stream refused because the session ended elsewhere (review 2026-12-11)', async () => {
    const { me, endedIfGone } = setUp();
    me.signedIn = false;
    last().refuse();
    await vi.advanceTimersByTimeAsync(0);
    expect(endedIfGone).toHaveBeenCalled();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(open()).toEqual([]);
    expect(FakeSource.made).toHaveLength(1);
  });

  it('reads again on a return to the tab when the stream could not open, as a catch-up (review 2026-12-11)', async () => {
    const { live } = setUp();
    const { calls, read } = reads();
    live.watch({ project: 'DSP' }, read);
    // A proxy that refuses event streams: every attempt fails before ready.
    last().refuse();
    tab('hidden');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toEqual([]);
    tab('visible');
    TestBed.tick();
    last().refuse();
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toEqual([{ keys: new Set(), all: true, catchUp: true }]);
  });

  it('reads again on a return when the stream opened but no ready came (a proxy holding its events)', async () => {
    const { live } = setUp();
    const { calls, read } = reads();
    live.watch({ project: 'DSP' }, read);
    tab('hidden');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(10_000);
    tab('visible');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toEqual([{ keys: new Set(), all: true, catchUp: true }]);
  });

  it('does not read twice on a return when the stream works: its ready is the read', async () => {
    const { live } = setUp();
    last().send('ready');
    const { calls, read } = reads();
    live.watch({ project: 'DSP' }, read);
    tab('hidden');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(60_000);
    tab('visible');
    TestBed.tick();
    last().send('ready');
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toHaveLength(1);
  });

  it('keeps the stream’s id from ready for presence, a new one at each reread, none once closed, and passes on presence events', async () => {
    const { live } = setUp();
    const heard: string[] = [];
    const stop = live.onPresence((key) => heard.push(key));
    last().send('ready', { stream: 's1' });
    const first = live.stream();
    expect(first).toEqual({ id: 's1' });
    last().send('reread');
    expect(live.stream()).toEqual({ id: 's1' });
    expect(live.stream()).not.toBe(first);
    last().send('presence', { key: 'DSP-16' });
    last().send('presence', { nothing: true });
    expect(heard).toEqual(['DSP-16']);
    stop();
    last().send('presence', { key: 'DSP-17' });
    expect(heard).toEqual(['DSP-16']);
    last().refuse();
    expect(live.stream()).toBeNull();
  });
});
