import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { freshDatabase, rows } from './support/db.js';
import { startApp } from './support/env.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const COOKIE = 'better-auth.session_token';

// The session cookie as a browser keeps it: dropped when its Max-Age runs out by the test's clock, replaced by every Set-Cookie for it, removed by a Max-Age of 0.
class Browser {
  private cookie: { pair: string; until: number } | null = null;

  constructor(private readonly app: INestApplication) {}

  get holdsCookie(): boolean {
    return this.cookie !== null && Date.now() < this.cookie.until;
  }

  // The raw Set-Cookie of the session from the last answer, if it sent one.
  lastSet: string | undefined;

  private take(response: request.Response): void {
    const entries = ([] as string[]).concat(response.headers['set-cookie'] ?? []);
    this.lastSet = entries.find((entry) => entry.startsWith(`${COOKIE}=`));
    if (this.lastSet === undefined) return;
    const [pair = ''] = this.lastSet.split(';');
    const maxAge = /;\s*Max-Age=(\d+)/i.exec(this.lastSet)?.[1];
    this.cookie =
      pair === `${COOKIE}=` || maxAge === '0'
        ? null
        : { pair, until: maxAge === undefined ? Infinity : Date.now() + Number(maxAge) * 1000 };
  }

  async signIn(email: string, name: string): Promise<string> {
    const response = await request(this.app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email, name })
      .expect(200);
    this.take(response);
    return response.body.userId as string;
  }

  async me(): Promise<number> {
    return (await this.ask('get', '/api/v1/me')).status;
  }

  async ask(method: 'get' | 'post', path: string): Promise<request.Response> {
    const call = request(this.app.getHttpServer())[method](path);
    const response = await (this.holdsCookie ? call.set('Cookie', this.cookie!.pair) : call);
    this.take(response);
    return response;
  }
}

const sessionsOf = (userId: string) => rows(sql`select 1 from session where user_id = ${userId}`);

// Only Date is faked: the database, the sockets and the timers of the HTTP client keep real time. Better Auth and the guard read the time through Date.
describe('how long a session lives', () => {
  let app: INestApplication;
  let start: number;
  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
  });
  afterAll(() => app?.close());
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    start = Date.now();
  });
  afterEach(() => vi.useRealTimers());
  const at = (ms: number) => vi.setSystemTime(start + ms);

  it('renews a session used every day, up to 30 days after its sign-in', async () => {
    const browser = new Browser(app);
    const userId = await browser.signIn('maja@example.com', 'Maja W.');
    const answers: Record<number, number> = {};
    for (let day = 1; day <= 29; day++) {
      at(day * DAY + HOUR);
      answers[day] = await browser.me();
    }
    expect(answers).toEqual(Object.fromEntries(Object.keys(answers).map((day) => [day, 200])));
    // Each day's first request moved the session's end and sent the cookie again, as the sign-in made it, for another seven days.
    expect(browser.lastSet?.split('; ').slice(1).sort()).toEqual(
      ['HttpOnly', 'Max-Age=604800', 'Path=/', 'SameSite=Lax'].sort(),
    );
    // Day 31, though used the day before: 30 days after the sign-in it ends, and its row goes.
    at(30 * DAY - HOUR);
    expect(await browser.me()).toBe(200);
    at(31 * DAY + HOUR);
    expect(await browser.me()).toBe(401);
    expect(browser.lastSet).toBeUndefined();
    expect(await sessionsOf(userId)).toEqual([]);
  });

  it('sends no renewed cookie to a disabled person, nor with a refusal', async () => {
    const disabled = new Browser(app);
    const jan = await disabled.signIn('jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan}`);
    const noRole = new Browser(app);
    const tom = await noRole.signIn('tom@example.com', 'Tom R.');
    await rows(sql`delete from role_binding where principal_id = ${tom}`);
    const elsewhere = new Browser(app);
    await elsewhere.signIn('piotr@example.com', 'Piotr');
    // A day and an hour on, each request would renew its session.
    at(DAY + HOUR);
    expect(await disabled.me()).toBe(401);
    expect(disabled.lastSet).toBeUndefined();
    const refused = await noRole.ask('get', '/api/v1/me');
    expect([refused.status, refused.body.code]).toEqual([403, 'no_organisation_role']);
    expect(noRole.lastSet).toBeUndefined();
    // A change sent with no Origin of wilco's own.
    const foreign = await elsewhere.ask('post', '/api/v1/projects');
    expect([foreign.status, foreign.body.code]).toEqual([403, 'origin_not_allowed']);
    expect(elsewhere.lastSet).toBeUndefined();
    // A refusal does not move the session's end either: the next request that is let in renews it and sends the cookie, so the browser's cookie and the session's row end together.
    expect(await elsewhere.me()).toBe(200);
    expect(elsewhere.lastSet).toMatch(/Max-Age=604800/);
  });

  it('ends a session nobody used for seven days', async () => {
    const browser = new Browser(app);
    await browser.signIn('ewa@example.com', 'Ewa N.');
    at(3 * DAY);
    expect(await browser.me()).toBe(200);
    // Eight days after its last use the browser has dropped the cookie.
    at(11 * DAY);
    expect(browser.holdsCookie).toBe(false);
    expect(await browser.me()).toBe(401);
  });

  it('refuses a stale cookie sent after seven idle days, and removes the session', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: 'olek@example.com', name: 'Olek B.' })
      .expect(200);
    const pair = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .map((entry) => entry.split(';')[0])
      .find((entry) => entry?.startsWith(`${COOKIE}=`));
    const userId = response.body.userId as string;
    at(6 * DAY);
    await request(app.getHttpServer()).get('/api/v1/me').set('Cookie', pair!).expect(200);
    at(6 * DAY + 7 * DAY + HOUR);
    const ended = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', pair!)
      .expect(401);
    // The dead cookie is cleared.
    expect(([] as string[]).concat(ended.headers['set-cookie'] ?? [])).toContainEqual(
      expect.stringMatching(new RegExp(`^${COOKIE}=;.*Max-Age=0`)),
    );
    expect(await sessionsOf(userId)).toEqual([]);
  });
});
