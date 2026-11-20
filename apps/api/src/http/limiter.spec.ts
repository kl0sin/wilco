import { FAILURES_PER_ADDRESS, Limiter, PER_TOKEN } from './limiter.js';

describe('Limiter', () => {
  let clock = 0;
  const limiter = () => new Limiter(3, 60_000, () => clock);
  beforeEach(() => {
    clock = 60_000 * 1_000 + 20_000; // 20 seconds into a minute
  });
  it('lets max hits through per key, then refuses with the seconds left', () => {
    const l = limiter();
    expect([1, 2, 3].map(() => l.hit('a').allowed)).toEqual([true, true, true]);
    expect(l.hit('a')).toEqual({ allowed: false, retryAfter: 40 });
    expect(l.hit('b')).toEqual({ allowed: true, retryAfter: 0 });
  });
  it('starts again when the window turns, and forgets every key', () => {
    const l = limiter();
    for (let i = 0; i < 5; i++) l.hit('a');
    clock += 40_000;
    expect(l.hit('a')).toEqual({ allowed: true, retryAfter: 0 });
  });
  it('never answers a retry of 0 seconds at the very end of a window', () => {
    const l = limiter();
    clock += 39_999;
    for (let i = 0; i < 3; i++) l.hit('a');
    expect(l.hit('a').retryAfter).toBe(1);
  });
  it('refuses a new key once it holds maxKeys keys, keeps serving the keys it has, and starts over in the next window', () => {
    const l = new Limiter(3, 60_000, () => clock, 2);
    expect([l.hit('a').allowed, l.hit('b').allowed]).toEqual([true, true]);
    expect(l.hit('c')).toEqual({ allowed: false, retryAfter: 40 });
    expect(l.hit('a').allowed).toBe(true);
    clock += 40_000;
    expect(l.hit('c').allowed).toBe(true);
  });
  it('holds the limits of /mcp', () => {
    expect([PER_TOKEN, FAILURES_PER_ADDRESS]).toEqual([
      { max: 300, windowMs: 60_000 },
      { max: 30, windowMs: 600_000 },
    ]);
  });
});
