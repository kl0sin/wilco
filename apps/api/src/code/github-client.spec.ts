import { hookDeliveries } from './github-client.js';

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
    reply(200, [{ id: 1, guid: 'g', delivered_at: 'not a time', redelivery: false }]);
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    expect(await hookDeliveries(API, 'jwt')).toBe('unreachable');
  });
});
