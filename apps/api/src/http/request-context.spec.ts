import { originOf, requestContext } from './request-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

it('requestContext replaces what the client sent with what the server knows', () => {
  const req = {
    ip: '203.0.113.9' as string | undefined,
    headers: { 'x-wilco-client-ip': '198.51.100.7', 'x-request-id': 'from-client' } as Record<
      string,
      string
    >,
  };
  const res = { setHeader: vi.fn() };
  const next = vi.fn();
  requestContext(req as never, res as never, next);
  expect(req.headers['x-wilco-client-ip']).toBe('203.0.113.9');
  expect(req.headers['x-request-id']).toMatch(UUID);
  expect(res.setHeader).toHaveBeenCalledWith('x-request-id', req.headers['x-request-id']);
  expect(next).toHaveBeenCalledOnce();
  req.ip = undefined;
  requestContext(req as never, res as never, next);
  expect(req.headers['x-wilco-client-ip']).toBe('');
});

it('originOf reads the address, the user agent and the request id, and copes without them', () => {
  const requestId = '019aa0c0-0000-7000-8000-0000000000c0';
  const headers = new Headers({
    'x-wilco-client-ip': '203.0.113.9',
    'user-agent': 'Fleet/1.0',
    'x-request-id': requestId,
  });
  expect(originOf(headers)).toEqual({
    via: 'web',
    ip: '203.0.113.9',
    userAgent: 'Fleet/1.0',
    requestId,
    clientName: null,
  });
  for (const missing of [
    undefined,
    new Headers({ 'x-wilco-client-ip': '', 'x-request-id': 'from-client' }),
  ]) {
    const origin = originOf(missing);
    expect(origin).toMatchObject({ via: 'web', ip: null, userAgent: null });
    expect(origin.requestId).toMatch(UUID); // a request id that is not a uuid is replaced
  }
  expect(originOf(new Headers({ 'user-agent': 'a'.repeat(2000) })).userAgent).toHaveLength(512);
});

it.each([
  ['a string that is not an address', 'not-an-address, 198.51.100.7'],
  ['an address with a zone id', 'fe80::1%eth0'],
])('originOf keeps no address for %s', (_label, value) => {
  expect(originOf(new Headers({ 'x-wilco-client-ip': value })).ip).toBeNull();
});

it('originOf keeps a plain IPv6 address', () => {
  expect(originOf(new Headers({ 'x-wilco-client-ip': '2001:db8::7' })).ip).toBe('2001:db8::7');
});
