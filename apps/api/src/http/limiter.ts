// Counts hits per key in fixed windows. ponytail: in memory, so one process only (spec section 9); a second replica needs a shared store. Memory is bounded: the map is emptied when the window turns, and holds at most `maxKeys` keys; a new key when it is full makes room by forgetting the oldest key (security review A2-6: refusing it let a flood of addresses refuse everyone's first hit). ponytail: a forgotten key starts its count again, so a flood of 50,000 new keys inside one window frees the oldest key's count; a sliding window or a shared store if that is ever seen.
export class Limiter {
  private window = -1;
  private readonly counts = new Map<string, number>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  // Counts one hit. Over the limit, `retryAfter` is the whole seconds left in the window (at least 1); otherwise 0.
  hit(key: string): { allowed: boolean; retryAfter: number } {
    const now = this.now();
    const window = Math.floor(now / this.windowMs);
    if (window !== this.window) {
      this.window = window;
      this.counts.clear();
    }
    const refused = {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil(((window + 1) * this.windowMs - now) / 1000)),
    };
    const seen = this.counts.get(key);
    if (seen === undefined && this.counts.size >= this.maxKeys) {
      const oldest = this.counts.keys().next().value;
      if (oldest !== undefined) this.counts.delete(oldest); // a Map keeps the order keys came in
    }
    const count = (seen ?? 0) + 1;
    this.counts.set(key, count);
    return count <= this.max ? { allowed: true, retryAfter: 0 } : refused;
  }
}

// The limits of /mcp (decision 18): per token after a good lookup, and per client address for failed lookups only.
export const PER_TOKEN = { max: 300, windowMs: 60_000 } as const;
export const FAILURES_PER_ADDRESS = { max: 30, windowMs: 600_000 } as const;
