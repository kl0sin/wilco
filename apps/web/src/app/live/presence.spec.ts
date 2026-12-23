import { TestBed } from '@angular/core/testing';
import { fakeServer } from '../api/testing';
import { Presence } from './presence';
import { fakeLive } from './testing';

const MAJA = { id: '00000000-0000-4000-8000-000000000005', name: 'Maja W.', image: null };
const PIOTR = { id: '00000000-0000-4000-8000-000000000002', name: 'Piotr', image: null };

/** An answer the spec lets through when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** `held`: requests ("PUT /live/…") answered only once their gate opens; `sent` lists every request as it leaves, held or not. */
function setUp(
  people: readonly (typeof MAJA)[][] = [[MAJA]],
  held: Record<string, Promise<void>> = {},
) {
  const server = fakeServer({
    'PUT /live/presence/DSP-16?stream=s1': { status: 204 },
    'PUT /live/presence/DSP-16?stream=s2&was=s1': { status: 204 },
    'PUT /live/presence/DSP-17?stream=s1': { status: 204 },
    'DELETE /live/presence/DSP-16?stream=s1': { status: 204 },
    'GET /live/presence/DSP-16': people.map((list) => ({ status: 200, body: { people: list } })),
  });
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const call = `${(init?.method ?? 'GET').toUpperCase()} ${url.replace('/api/v1', '')}`;
    sent.push(call);
    await held[call];
    return server.fetch(input, init);
  });
  const presence = TestBed.inject(Presence);
  const live = fakeLive();
  const settle = async () => {
    TestBed.tick();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await new Promise((done) => setTimeout(done));
  };
  const calls = () => server.calls.map((call) => `${call.method} ${call.path}`);
  return { presence, live, settle, calls, sent };
}

describe('Presence (live updates design, "Presence")', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says nothing while no stream is open, then says what the tab shows and reads who else does', async () => {
    const { presence, live, settle, calls } = setUp();
    const shown = presence.show('DSP-16');
    await settle();
    expect(calls()).toEqual([]);
    live.stream.set({ id: 's1' });
    await settle();
    expect(calls()).toEqual(['PUT /live/presence/DSP-16?stream=s1', 'GET /live/presence/DSP-16']);
    expect(shown.people()).toEqual([MAJA]);
  });

  it('reads again when a presence event names the key, and only then', async () => {
    const { presence, live, settle, calls } = setUp([[MAJA], [MAJA, PIOTR]]);
    live.stream.set({ id: 's1' });
    const shown = presence.show('DSP-16');
    await settle();
    live.presence('DSP-99');
    await settle();
    expect(calls().filter((c) => c.startsWith('GET'))).toHaveLength(1);
    live.presence('DSP-16');
    await settle();
    expect(shown.people()).toEqual([MAJA, PIOTR]);
  });

  it('says it again on a new stream, and forgets who was there while none is open', async () => {
    const { presence, live, settle, calls } = setUp();
    live.stream.set({ id: 's1' });
    const shown = presence.show('DSP-16');
    await settle();
    live.stream.set(null);
    await settle();
    expect(shown.people()).toEqual([]);
    live.stream.set({ id: 's2' });
    await settle();
    // The old stream's entry goes with the new one's, not a minute later.
    expect(calls()).toContain('PUT /live/presence/DSP-16?stream=s2&was=s1');
    expect(shown.people()).toEqual([MAJA]);
  });

  it('says an issue once for a page and a pane on it, and lets go when the last leaves, in order', async () => {
    const { presence, live, settle, calls } = setUp();
    live.stream.set({ id: 's1' });
    const page = presence.show('DSP-16');
    const pane = presence.show('DSP-16');
    const other = presence.show('DSP-17');
    page.stop();
    page.stop();
    await settle();
    expect(calls().filter((c) => !c.startsWith('GET'))).toEqual([
      'PUT /live/presence/DSP-16?stream=s1',
      'PUT /live/presence/DSP-17?stream=s1',
    ]);
    pane.stop();
    other.stop();
    await settle();
    expect(calls().filter((c) => c.startsWith('DELETE'))).toEqual([
      'DELETE /live/presence/DSP-16?stream=s1',
      'DELETE /live/presence/DSP-17?stream=s1',
    ]);
  });

  it('sends its writes one after another: a leave waits for the say before it to answer (minors line 123)', async () => {
    const said = gate();
    const { presence, live, settle, sent } = setUp([[MAJA]], {
      'PUT /live/presence/DSP-16?stream=s1': said.promise,
    });
    live.stream.set({ id: 's1' });
    const page = presence.show('DSP-16');
    await settle();
    page.stop();
    await settle();
    expect(sent).toEqual(['PUT /live/presence/DSP-16?stream=s1']);
    said.open();
    await settle();
    expect(sent).toEqual([
      'PUT /live/presence/DSP-16?stream=s1',
      'DELETE /live/presence/DSP-16?stream=s1',
    ]);
  });

  it('skips the say of an issue the page left before its turn came (minors line 123)', async () => {
    const first = gate();
    const { presence, live, settle, sent } = setUp([[MAJA]], {
      'PUT /live/presence/DSP-17?stream=s1': first.promise,
    });
    live.stream.set({ id: 's1' });
    presence.show('DSP-17');
    presence.show('DSP-16').stop();
    first.open();
    await settle();
    expect(sent.filter((call) => call.includes('DSP-16'))).toEqual([
      'DELETE /live/presence/DSP-16?stream=s1',
    ]);
  });

  it('keeps who was there forgotten when a read answers after the stream closed (minors line 123)', async () => {
    const read = gate();
    const { presence, live, settle, sent } = setUp([[MAJA]], {
      'GET /live/presence/DSP-16': read.promise,
    });
    live.stream.set({ id: 's1' });
    const shown = presence.show('DSP-16');
    await settle();
    expect(sent).toContain('GET /live/presence/DSP-16');
    live.stream.set(null);
    await settle();
    read.open();
    await settle();
    expect(shown.people()).toEqual([]);
  });
});
