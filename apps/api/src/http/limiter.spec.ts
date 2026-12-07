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
  // Security review A2-6: a flood of new keys must not refuse everyone else's first hit, so the oldest key goes to make room.
  it('takes a new key once it holds maxKeys keys by forgetting the oldest, and keeps counting the rest', () => {
    const l = new Limiter(3, 60_000, () => clock, 2);
    for (let i = 0; i < 3; i++) l.hit('b');
    expect(l.hit('a').allowed).toBe(true);
    expect(l.hit('c').allowed).toBe(true);
    // 'b' was the oldest: forgotten, it starts again, while 'c' keeps its count.
    expect(l.hit('b').allowed).toBe(true);
    for (let i = 0; i < 2; i++) l.hit('c');
    expect(l.hit('c').allowed).toBe(false);
  });
  it('holds the limits of /mcp', () => {
    expect([PER_TOKEN, FAILURES_PER_ADDRESS]).toEqual([
      { max: 300, windowMs: 60_000 },
      { max: 30, windowMs: 600_000 },
    ]);
  });
});
