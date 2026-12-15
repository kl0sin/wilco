import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { codeGithubHealthSchema, type CodeGithubHealth } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  ACCOUNT,
  seedConnection,
  sendWebhook,
  signedByStubApp,
  stubConversion,
} from './support/github.js';
import { client, type Person } from './support/http.js';

// The GitHub connection's health (code rules design, "As built": the API, and its screen built as option B of next-020): Organisation › GitHub reads the App webhook's recent deliveries from GitHub with the App's JWT, at the connection's API address, and says in one state when it cannot. GitHub is a stub on the loopback address; no test talks to GitHub.

type Answer = 'list' | 'redelivered' | 'tied' | 'refused' | 'gone' | 'broken' | 'nonsense';
let answer: Answer = 'list';
const calls: string[] = [];
const delivery = (id: number, at: string, statusCode: number, more: object = {}) => ({
  id,
  guid: `0b6d2c10-d1a5-11ee-8000-${String(id).padStart(12, '0')}`,
  delivered_at: at,
  redelivery: false,
  duration: 0.12,
  status: statusCode === 200 ? 'OK' : `Invalid HTTP Response: ${statusCode}`,
  status_code: statusCode,
  event: 'push',
  action: null,
  installation_id: 8800101,
  repository_id: 5500101,
  url: 'https://api.github.example/app/hook/deliveries/1',
  ...more,
});
const stub: Server = createServer((req, res) => {
  calls.push(`${req.method} ${req.url}`);
  const json = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  if (req.method === 'POST' && req.url === '/api/app-manifests/good-code/conversions')
    return json(201, stubConversion);
  if (req.method === 'GET' && req.url?.startsWith('/api/app/hook/deliveries')) {
    if (!signedByStubApp(req.headers.authorization) || answer === 'refused')
      return json(401, { message: 'A JSON web token could not be decoded' });
    if (answer === 'gone') return json(404, { message: 'Not Found' });
    if (answer === 'broken') return json(500, { message: 'Server Error' });
    if (answer === 'nonsense') return json(200, { deliveries: 'none' });
    // Delivery 4 redelivered with success, beside a status over 500 characters (cut to 500) and an entry wilco cannot read (no status code: left out, the rest stands).
    if (answer === 'redelivered')
      return json(200, [
        delivery(6, '2026-12-11T12:00:00Z', 200, {
          guid: delivery(4, '', 0).guid,
          redelivery: true,
        }),
        delivery(7, '2026-12-11T07:00:00Z', 502, { status: 'x'.repeat(501) }),
        delivery(8, '2026-12-11T12:40:00Z', 200, { status_code: null }),
        delivery(4, '2026-12-11T10:00:00Z', 401, { event: 'pull_request', action: 'opened' }),
        delivery(2, '2026-12-11T08:00:00Z', 0, { status: 'timed out' }),
      ]);
    // Two in the same second, the older id first: the newer id is the newer delivery.
    if (answer === 'tied')
      return json(200, [
        delivery(20, '2026-12-11T13:00:00Z', 200),
        delivery(21, '2026-12-11T13:00:00Z', 502),
      ]);
    // Not in time order, as nothing in GitHub's docs promises one.
    return json(200, [
      delivery(3, '2026-12-11T09:00:00Z', 200, { event: 'pull_request', action: 'closed' }),
      delivery(5, '2026-12-11T11:00:00Z', 200, { redelivery: true }),
      delivery(4, '2026-12-11T10:00:00Z', 401, { event: 'pull_request', action: 'opened' }),
      delivery(2, '2026-12-11T08:00:00Z', 0, { status: 'timed out' }),
    ]);
  }
  json(404, { message: 'Not Found' });
});

describe('the GitHub connection’s health', () => {
  let f: Fleet;
  let stubUrl: string;
  const as = (who: Person) => client(f.app, who);
  const health = async (): Promise<CodeGithubHealth> =>
    codeGithubHealthSchema.parse((await as(f.anna).get('/code/github/health').expect(200)).body);

  beforeAll(async () => {
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));
    stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
    f = await startFleet({ GITHUB_URL: stubUrl, GITHUB_API_URL: `${stubUrl}/api` });
  });
  afterAll(async () => {
    await f?.app.close();
    if (stub.listening) await new Promise((resolve) => stub.close(resolve));
  });

  it('is an organisation Owner’s or Admin’s only, and says when nothing is connected', async () => {
    await as(f.piotr).get('/code/github/health').expect(403);
    expect(await health()).toEqual({
      state: 'none',
      lastHeardAt: null,
      lastFailed: null,
      deliveries: [],
      redeliverUrl: null,
    });
  });

  it('says it is refused, not a 500, when wilco cannot sign for the App, and still knows when it last heard', async () => {
    // The development seed stores no real key.
    await seedConnection(f.app, f.anna, []);
    await sendWebhook(f.app, 'ping', { zen: 'Keep it logically awesome.' }).expect(200);
    const read = await health();
    expect(read).toMatchObject({ state: 'refused', lastFailed: null, deliveries: [] });
    expect(read.lastHeardAt).not.toBeNull();
    expect(calls.filter((c) => c.includes('/hook/deliveries'))).toEqual([]);
  });

  it('answers the last deliveries as GitHub saw them, newest first, with the last failed and where to redeliver', async () => {
    const page = await as(f.anna).get('/code/github/connect?account=dispatch-team').expect(200);
    const state = /state=([A-Za-z0-9_-]{32})/.exec(page.text)?.[1] ?? '';
    await as(f.anna).get(`/code/github/manifest-return?code=good-code&state=${state}`).expect(302);
    const audit = (await auditRows()).length;
    calls.length = 0;
    const read = await health();
    // One call, with the App's JWT (the stub checks its signature), at the connection's API address, for the last 30.
    expect(calls).toEqual(['GET /api/app/hook/deliveries?per_page=30']);
    expect(read.state).toBe('ok');
    // Connected again, the App is new: wilco has not heard it yet.
    expect(read.lastHeardAt).toBeNull();
    expect(read.deliveries.map((d) => [d.id, d.statusCode, d.ok])).toEqual([
      ['5', 200, true],
      ['4', 401, false],
      ['3', 200, true],
      ['2', 0, false],
    ]);
    expect(read.deliveries[0]).toEqual({
      id: '5',
      guid: '0b6d2c10-d1a5-11ee-8000-000000000005',
      deliveredAt: '2026-12-11T11:00:00.000Z',
      event: 'push',
      action: null,
      statusCode: 200,
      status: 'OK',
      redelivery: true,
      ok: true,
    });
    expect(read.lastFailed).toMatchObject({
      id: '4',
      event: 'pull_request',
      action: 'opened',
      status: 'Invalid HTTP Response: 401',
    });
    expect(read.redeliverUrl).toBe(
      `${stubUrl}/organizations/${ACCOUNT}/settings/apps/wilco-dispatch/advanced`,
    );
    // A person's App is under their own settings; the App's page while its owner's kind is not known.
    await rows(sql`update code_connection set account_type = 'User' returning id`);
    expect((await health()).redeliverUrl).toBe(`${stubUrl}/settings/apps/wilco-dispatch/advanced`);
    await rows(sql`update code_connection set account_type = null returning id`);
    expect((await health()).redeliverUrl).toBe(`${stubUrl}/apps/wilco-dispatch`);
    await rows(sql`update code_connection set account_type = 'Organization' returning id`);
    // A read: nothing audited.
    expect((await auditRows()).length).toBe(audit);
    // Heard since: "last heard" is wilco's own.
    await sendWebhook(
      f.app,
      'ping',
      {},
      { appId: stubConversion.id, secret: stubConversion.webhook_secret },
    ).expect(200);
    expect((await health()).lastHeardAt).not.toBeNull();
  });

  it('leaves out a delivery redelivered since with success from the last failed, cuts an over-long status and drops an entry it cannot read', async () => {
    answer = 'redelivered';
    const read = await health();
    answer = 'list';
    expect(read.state).toBe('ok');
    expect(read.deliveries.map((d) => [d.id, d.ok, d.status.length])).toEqual([
      ['6', true, 2],
      ['4', false, 26],
      ['2', false, 9],
      ['7', false, 500],
    ]);
    expect(read.lastFailed).toMatchObject({ id: '2', statusCode: 0, status: 'timed out' });
  });

  it('puts the newer of two deliveries in the same second first, by GitHub’s id', async () => {
    answer = 'tied';
    const read = await health();
    answer = 'list';
    expect(read.deliveries.map((d) => d.id)).toEqual(['21', '20']);
    expect(read.lastFailed?.id).toBe('21');
  });

  it('says refused or unreachable in one state when GitHub says no, fails, answers nonsense or is not there', async () => {
    const stateWhen = async (given: Answer) => {
      answer = given;
      const read = await health();
      expect(read.deliveries).toEqual([]);
      expect(read.lastFailed).toBeNull();
      expect(read.lastHeardAt).not.toBeNull();
      return read.state;
    };
    expect(await stateWhen('refused')).toBe('refused');
    expect(await stateWhen('gone')).toBe('refused');
    expect(await stateWhen('broken')).toBe('unreachable');
    expect(await stateWhen('nonsense')).toBe('unreachable');
    answer = 'list';
    await new Promise((resolve) => stub.close(resolve));
    const read = await health();
    expect(read.state).toBe('unreachable');
    expect(read.redeliverUrl).toBe(
      `${stubUrl}/organizations/${ACCOUNT}/settings/apps/wilco-dispatch/advanced`,
    );
  });
});
