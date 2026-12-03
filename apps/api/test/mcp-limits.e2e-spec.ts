import { Logger } from '@nestjs/common';
import { FAILURES_PER_ADDRESS, PER_TOKEN } from '../src/http/limiter.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { LIST_TOOLS, mcpPost, tokenFor } from './support/mcp.js';

// Waits for a fresh window when less than `margin` is left of the current one, so a burst never straddles two windows.
const freshWindow = async (windowMs: number, margin: number) => {
  const left = windowMs - (Date.now() % windowMs);
  if (left < margin) await new Promise((resolve) => setTimeout(resolve, left + 50));
};

describe('rate limits on /mcp', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('answers 429 past 30 bad bearers from one address, and still takes a good token', async () => {
    await freshWindow(FAILURES_PER_ADDRESS.windowMs, 15_000);
    const good = await tokenFor(f.app, f.anna);
    for (let n = 1; n <= FAILURES_PER_ADDRESS.max; n++)
      await mcpPost(f.app)
        .set('Authorization', `Bearer wilco_${String(n).padStart(64, '0')}`)
        .send(LIST_TOOLS)
        .expect(401);
    const refused = await mcpPost(f.app)
      .set('Authorization', `Bearer wilco_${'f'.repeat(64)}`)
      .send(LIST_TOOLS)
      .expect(429);
    // The address window is ten minutes: the answer says the minutes left, as Retry-After says the seconds (live test 2).
    const retryAfter = Number(refused.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(600);
    const minutes = Math.ceil(retryAfter / 60);
    expect(refused.body).toEqual({
      statusCode: 429,
      code: 'rate_limited',
      message: `Too many requests. Try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
    });
    expect(refused.headers['x-request-id']).toBeDefined();
    // A malformed bearer and no bearer at all are failures too, and are refused alike.
    await mcpPost(f.app).set('Authorization', 'Bearer nope').send(LIST_TOOLS).expect(429);
    await mcpPost(f.app).send(LIST_TOOLS).expect(429);
    await mcpPost(f.app).set('Authorization', `Bearer ${good.secret}`).send(LIST_TOOLS).expect(200);
  }, 40_000);
  it('answers 429 past 300 requests of one token in a minute, and not to another token', async () => {
    await freshWindow(PER_TOKEN.windowMs, 20_000);
    const [busy, other] = [await tokenFor(f.app, f.piotr), await tokenFor(f.app, f.piotr)];
    for (let n = 1; n <= PER_TOKEN.max; n++)
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${busy.secret}`)
        .send(LIST_TOOLS)
        .expect(200);
    const refused = await mcpPost(f.app)
      .set('Authorization', `Bearer ${busy.secret}`)
      .send(LIST_TOOLS)
      .expect(429);
    expect(refused.body).toEqual({
      statusCode: 429,
      code: 'rate_limited',
      message: 'Too many requests. Try again in a minute.',
    });
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(60);
    await mcpPost(f.app)
      .set('Authorization', `Bearer ${other.secret}`)
      .send(LIST_TOOLS)
      .expect(200);
    await client(f.app, f.piotr).get('/projects').expect(200); // the web session is never limited
  }, 60_000);
  it('counts each call of a batch against the token, so a batch cannot multiply the limit', async () => {
    await freshWindow(PER_TOKEN.windowMs, 20_000);
    const token = await tokenFor(f.app, f.anna);
    const log = vi.spyOn(Logger.prototype, 'warn');
    // The SDK takes at most 100 messages in a batch (checked: 101 answer 400 "Batch must not exceed 100 messages"), so the attack is four batches of 100 calls: four hits on token:<id>, far under its 300, and 400 hits on call:<id>.
    const batchOf = (size: number) =>
      Array.from({ length: size }, (_, i) => ({
        jsonrpc: '2.0',
        id: i + 1,
        method: 'tools/call',
        params: { name: 'list_projects', arguments: {} },
      }));
    const send = (batch: object[]) =>
      mcpPost(f.app).set('Authorization', `Bearer ${token.secret}`).send(batch);
    // The refused count of each batch's answers, read from its event stream.
    const refusedIn = (response: { text: string }) => {
      const answers = response.text
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map(
          (line) =>
            JSON.parse(line.slice(6)) as {
              result: { structuredContent?: { error?: { code: string } } };
            },
        );
      expect(answers).toHaveLength(100);
      return answers.filter(
        (answer) => answer.result.structuredContent?.error?.code === 'rate_limited',
      ).length;
    };
    try {
      const tooBig = await send(batchOf(101)).expect(400);
      expect(tooBig.body).toMatchObject({ error: { message: expect.stringContaining('100') } });
      const refused = [];
      for (let n = 0; n < 4; n++) refused.push(refusedIn(await send(batchOf(100)).expect(200)));
      expect(refused).toEqual([0, 0, 0, 100]);
      expect(log.mock.calls.map(([line]) => line as Record<string, unknown>)).toContainEqual(
        expect.objectContaining({
          msg: 'mcp rate limited',
          limiter: 'calls',
          tokenId: token.token.id,
        }),
      );
    } finally {
      log.mockRestore();
    }
  }, 60_000);
});
