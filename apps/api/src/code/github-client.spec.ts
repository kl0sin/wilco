import { hookDeliveries, lastFailed } from './github-client.js';

// The App webhook's deliveries as GitHub answers them (`hookDeliveries`): the list, or one state for a GitHub that refuses or fails, never a throw.
const API = 'https://api.github.example';
const reply = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body, { status }));

describe('the App webhook’s deliveries', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the last 30 with the JWT, unknown keys and a missing action taken', async () => {
    const fetch = reply(200, [
      {
        id: 12,
        guid: 'g-12',
        delivered_at: '2026-12-11T09:00:00Z',
        redelivery: false,
        status: 'OK',
        status_code: 200,
        event: 'push',
        duration: 0.2,
        throttled_at: null,
      },
    ]);
    expect(await hookDeliveries(API, 'jwt')).toEqual([
      {
        id: 12,
        guid: 'g-12',
        delivered_at: new Date('2026-12-11T09:00:00Z'),
        redelivery: false,
        status: 'OK',
        status_code: 200,
        event: 'push',
      },
    ]);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${API}/app/hook/deliveries?per_page=30`);
    expect(init!.headers).toMatchObject({ Authorization: 'Bearer jwt' });
  });

  it('says refused for 401, 403 and 404, unreachable for anything else', async () => {
    for (const status of [401, 403, 404]) {
      reply(status, { message: 'no' });
      expect(await hookDeliveries(API, 'jwt')).toBe('refused');
    }
    reply(502, { message: 'Bad gateway' });
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
    // A list with no entry that can be read: GitHub changed its shape, never "no deliveries".
    reply(200, [{ id: 1, guid: 'g', delivered_at: 'not a time', redelivery: false }]);
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
    reply(200, { deliveries: [] });
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
  });

  it('cuts an over-long status to 500 characters and drops an entry with no status code, keeping the rest', async () => {
    const entry = (id: number, more: object = {}) => ({
      id,
      guid: `g-${id}`,
      delivered_at: '2026-12-11T09:00:00Z',
      redelivery: false,
      status: 'OK',
      status_code: 200,
      event: 'push',
      ...more,
    });
    reply(200, [
      entry(1),
      entry(2, { status: 'x'.repeat(501) }),
      entry(3, { status_code: null }),
      'not an entry',
      entry(4),
    ]);
    const read = await hookDeliveries(API, 'jwt');
    expect(Array.isArray(read) && read.map((d) => [d.id, d.status.length])).toEqual([
      [1, 2],
      [2, 500],
      [4, 2],
    ]);
    reply(200, []);
    expect(await hookDeliveries(API, 'jwt')).toEqual([]);
  });
});

describe('the last failed delivery', () => {
  // Newest first, as the health lists them.
  const d = (id: string, guid: string, ok: boolean) => ({ id, guid, ok });

  it('is the newest that is not 2xx, unless a later delivery of its GUID was', () => {
    expect(lastFailed([])).toBeNull();
    expect(lastFailed([d('3', 'a', true), d('2', 'b', false), d('1', 'c', false)])?.id).toBe('2');
    // b failed, then its redelivery went through: c is the last that still failed.
    expect(
      lastFailed([d('4', 'b', true), d('3', 'a', true), d('2', 'b', false), d('1', 'c', false)])
        ?.id,
    ).toBe('1');
    expect(lastFailed([d('3', 'b', true), d('2', 'b', false)])).toBeNull();
    // Redelivered and failed again: the newest failure stands.
    expect(lastFailed([d('3', 'b', false), d('2', 'b', true), d('1', 'b', false)])?.id).toBe('3');
  });
});
