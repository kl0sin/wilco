import { TestBed } from '@angular/core/testing';
import { fakeServer } from '../api/testing';
import { Presence } from './presence';
import { fakeLive } from './testing';

const MAJA = { id: '00000000-0000-4000-8000-000000000005', name: 'Maja W.', image: null };
const PIOTR = { id: '00000000-0000-4000-8000-000000000002', name: 'Piotr', image: null };

function setUp(people: readonly (typeof MAJA)[][] = [[MAJA]]) {
  const server = fakeServer({
    'PUT /live/presence/DSP-16?stream=s1': { status: 204 },
    'PUT /live/presence/DSP-16?stream=s2&was=s1': { status: 204 },
    'PUT /live/presence/DSP-17?stream=s1': { status: 204 },
    'DELETE /live/presence/DSP-16?stream=s1': { status: 204 },
    'GET /live/presence/DSP-16': people.map((list) => ({ status: 200, body: { people: list } })),
  });
  vi.stubGlobal('fetch', server.fetch);
  const presence = TestBed.inject(Presence);
  const live = fakeLive();
  const settle = async () => {
    TestBed.tick();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await new Promise((done) => setTimeout(done));
  };
  const calls = () => server.calls.map((call) => `${call.method} ${call.path}`);
  return { presence, live, settle, calls };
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
});
