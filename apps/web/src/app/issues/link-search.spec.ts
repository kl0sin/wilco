import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SEARCH_DEBOUNCE_MS, SEARCH_LIMIT } from '../commands/recent-issues';
import { SessionClient } from '../session/session.client';
import { LinkSearch } from './link-search';
import { fleetIssue, listItem } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const hit = (key: string, title = `Keep the arrival window of ${key}`) => ({
  ...listItem(fleetIssue({ key, projectKey: 'DSP', title })),
  project: { key: 'DSP', name: 'Dispatch' },
});
const search = (text: string) =>
  `GET /issues?text=${encodeURIComponent(text)}&limit=${SEARCH_LIMIT}`;

/** `held` paths answer only when their gate is opened. */
function setup(
  routes: Record<string, Reply | readonly Reply[]>,
  held: Record<string, Promise<void>> = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const gate = Object.entries(held).find(([path]) => url.endsWith(path))?.[1];
    if (gate) await gate;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      LinkSearch,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(null) } },
    ],
  });
  return { search: TestBed.inject(LinkSearch), calls: server.calls };
}

const settle = () => vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);

describe('LinkSearch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks nothing under two characters, and answers null', async () => {
    const { search: s, calls } = setup({});
    s.query('d');
    await settle();
    s.query('  r ');
    await settle();
    expect(calls).toEqual([]);
    expect([s.results(), s.searching()]).toEqual([null, false]);
  });

  it('asks once, 150 ms after the last call, and is searching from the first call', async () => {
    const { search: s, calls } = setup({ [search('route')]: ok({ items: [hit('DSP-201')] }) });
    s.query('ro');
    expect(s.searching()).toBe(true);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1);
    s.query('rou');
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1);
    s.query('route');
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.map((call) => call.path)).toEqual([`/issues?text=route&limit=${SEARCH_LIMIT}`]);
    expect(s.results()?.map((item) => item.key)).toEqual(['DSP-201']);
    expect(s.searching()).toBe(false);
  });

  it('puts the exact key first among many that start alike, once', async () => {
    const many = Array.from({ length: SEARCH_LIMIT }, (_, n) => hit(`DSP-${210 + n}`));
    const { search: s, calls } = setup({
      [search('DSP-21')]: ok({ items: [...many.slice(0, 5), hit('DSP-21'), ...many.slice(5)] }),
      'GET /issues/DSP-21': ok(fleetIssue({ key: 'DSP-21', projectKey: 'DSP' })),
    });
    s.query(' DSP-21 ');
    await settle();
    expect(calls.map((call) => call.path).sort()).toEqual(
      ['/issues/DSP-21', `/issues?text=DSP-21&limit=${SEARCH_LIMIT}`].sort(),
    );
    const keys = s.results()?.map((item) => item.key) ?? [];
    expect(keys[0]).toBe('DSP-21');
    expect(keys.filter((key) => key === 'DSP-21')).toHaveLength(1);
    expect(keys).toHaveLength(SEARCH_LIMIT + 1);
  });

  it('answers the title search alone when the exact key is not there', async () => {
    const { search: s } = setup({ [search('DSP-9')]: ok({ items: [hit('DSP-90')] }) });
    s.query('DSP-9');
    await settle();
    expect(s.results()?.map((item) => item.key)).toEqual(['DSP-90']);
  });

  it('answers [] for an empty answer', async () => {
    const { search: s } = setup({ [search('zzq')]: ok({ items: [] }) });
    s.query('zzq');
    await settle();
    expect(s.results()).toEqual([]);
  });

  it('drops an answer to an older text', async () => {
    let open = (): void => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { search: s } = setup(
      {
        [search('route')]: ok({ items: [hit('DSP-201')] }),
        [search('call')]: ok({ items: [hit('DSP-230')] }),
      },
      { 'text=route&limit=20': gate },
    );
    s.query('route');
    await settle();
    s.query('call');
    await settle();
    open();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.results()?.map((item) => item.key)).toEqual(['DSP-230']);
    expect(s.searching()).toBe(false);
  });

  it('keeps the results it had when the search fails', async () => {
    const { search: s } = setup({
      [search('route')]: ok({ items: [hit('DSP-201')] }),
      [search('route map')]: 'offline',
    });
    s.query('route');
    await settle();
    s.query('route map');
    await settle();
    expect(s.results()?.map((item) => item.key)).toEqual(['DSP-201']);
    expect(s.searching()).toBe(false);
  });

  it('clear() forgets the text, the results and any answer on its way', async () => {
    let open = (): void => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { search: s } = setup(
      { [search('route')]: ok({ items: [hit('DSP-201')] }) },
      { 'text=route&limit=20': gate },
    );
    s.query('route');
    await settle();
    s.clear();
    open();
    await vi.advanceTimersByTimeAsync(0);
    expect([s.results(), s.searching()]).toEqual([null, false]);
  });

  it('never sends more than the search takes', async () => {
    const long = 'x'.repeat(140);
    const { search: s, calls } = setup({});
    s.query(long);
    await settle();
    expect(calls[0]?.path).toBe(`/issues?text=${'x'.repeat(100)}&limit=${SEARCH_LIMIT}`);
  });
});
