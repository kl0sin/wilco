import { createServer as createHttpServer, request as httpRequest, type Server } from 'node:http';
import https, { Agent, request as httpsRequest } from 'node:https';
import { type AddressInfo, createServer as createTcpServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type ClientDocumentNet,
  DocumentRefused,
  fetchClientDocument,
  isClientDocumentUrl,
  isPublicAddress,
  PUBLIC_INTERNET,
} from './client-document.js';

// One host answers both a public and a private address; every other name resolves for real.
vi.mock('node:dns/promises', async (actual) => {
  const real = await actual<typeof import('node:dns/promises')>();
  return {
    ...real,
    lookup: (host: string, options: object) =>
      host === 'mixed.example.com'
        ? Promise.resolve([
            { address: '93.184.215.14', family: 4 },
            { address: '10.0.0.7', family: 4 },
          ])
        : real.lookup(host, options as never),
  };
});

describe('isPublicAddress', () => {
  it('refuses this host, private and link-local networks, and the special ranges', () => {
    for (const address of [
      '127.0.0.1',
      '0.0.0.0',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '2001:db8::1',
      'ff02::1',
      'localhost',
    ])
      expect(isPublicAddress(address), address).toBe(false);
  });
  it('accepts public unicast addresses', () => {
    for (const address of ['93.184.215.14', '1.1.1.1', '2606:4700::6810:84e5', '2a00:1450::1'])
      expect(isPublicAddress(address), address).toBe(true);
  });
});

describe('isClientDocumentUrl', () => {
  it('takes https URLs with a path, exactly as the parser writes them', () => {
    expect(isClientDocumentUrl('https://claude.ai/oauth/claude-code-client-metadata')).toBe(true);
    for (const url of [
      'http://claude.ai/oauth/metadata',
      'https://claude.ai',
      'https://claude.ai/',
      'https://anna@claude.ai/metadata',
      'https://claude.ai/metadata#x',
      'https://claude.ai/a/../metadata',
      'https://CLAUDE.ai/metadata',
      'https://2130706433/metadata',
      'https://claude.ai:443/metadata',
      'https://claude.ai:8443/metadata',
      'g7Zk0w4dPq',
    ])
      expect(isClientDocumentUrl(url), url).toBe(false);
  });
});

describe('fetchClientDocument against addresses that are not public', () => {
  it('refuses before connecting, by address and by a name that resolves there', async () => {
    for (const host of ['127.0.0.1', 'localhost', '[::1]', '[::ffff:7f00:1]', '10.0.0.7'])
      await expect(fetchClientDocument(`https://${host}/client`), host).rejects.toThrow(
        /not a public address/,
      );
    await expect(fetchClientDocument('https://mixed.example.com/client')).rejects.toThrow(
      /not a public address/,
    );
    await expect(fetchClientDocument('http://localhost/client')).rejects.toThrow(DocumentRefused);
  });
  it('refuses a cloud metadata address', async () => {
    await expect(fetchClientDocument('https://169.254.169.254/latest/meta-data')).rejects.toThrow(
      /not a public address/,
    );
    await expect(PUBLIC_INTERNET.resolve('metadata.google.internal')).rejects.toThrow(
      DocumentRefused,
    );
  });
});

describe('fetchClientDocument where Node takes a proxy from the environment', () => {
  // NODE_USE_ENV_PROXY=1 with HTTPS_PROXY makes https.globalAgent a proxy agent: through it the pinned address and the address check would be the proxy's business, not wilco's.
  let proxy: ReturnType<typeof createTcpServer>;
  let connections = 0;
  const before = https.globalAgent;
  beforeAll(async () => {
    proxy = createTcpServer((socket) => {
      connections += 1;
      socket.destroy();
    });
    await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
    const { port } = proxy.address() as AddressInfo;
    https.globalAgent = new Agent({ proxyEnv: { HTTPS_PROXY: `http://127.0.0.1:${port}` } });
  });
  afterAll(() => {
    https.globalAgent = before;
    return new Promise((done) => proxy.close(done));
  });

  it('connects to the pinned address itself, never through the proxy', async () => {
    const net: ClientDocumentNet = {
      resolve: async () => ({ address: '127.0.0.1', family: 4 }),
      request: httpsRequest,
      timeoutMs: 500,
    };
    await expect(fetchClientDocument('https://cimd.example.com/client', net)).rejects.toThrow(
      DocumentRefused,
    );
    expect(connections).toBe(0);
  });
});

describe('fetchClientDocument through a local document server', () => {
  const URL_BASE = 'https://cimd.example.com';
  const good = (path: string, more: object = {}) => ({
    client_id: `${URL_BASE}${path}`,
    client_name: 'Depot runner',
    redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    token_endpoint_auth_method: 'none',
    ...more,
  });
  let server: Server;
  let net: ClientDocumentNet;
  beforeAll(async () => {
    server = createHttpServer((req, res) => {
      const path = req.url ?? '/';
      const json = (body: unknown, type = 'application/json; charset=utf-8') => {
        res.setHeader('Content-Type', type);
        res.end(JSON.stringify(body));
      };
      if (path === '/good') return json(good(path));
      if (path === '/bare-type') return json(good(path), 'application/json');
      if (path === '/other-id') return json(good('/good'));
      if (path === '/redirect') {
        res.writeHead(302, { Location: `${URL_BASE}/good` });
        return res.end();
      }
      if (path === '/html') return json(good(path), 'text/html');
      if (path === '/large') return json(good(path, { padding: 'x'.repeat(6000) }));
      if (path === '/secret')
        return json(good(path, { token_endpoint_auth_method: 'client_secret_basic' }));
      if (path === '/scheme') return json(good(path, { redirect_uris: ['myapp://callback'] }));
      if (path === '/long-name')
        return json(good(path, { client_name: `Claude Code (claude.ai) ${'x'.repeat(200)}` }));
      if (path === '/astral') return json(good(path, { client_name: '🙂'.repeat(120) }));
      if (path === '/fillers')
        return json(
          good(path, { client_name: 'Claude\u3164\u115f\u1160\uffa0\u2800\u2028\u2029 Code' }),
        );
      if (path === '/only-fillers')
        return json(good(path, { client_name: '\u3164 () \uff08\uff09 \u2800' }));
      if (path === '/reset') {
        res.setHeader('Content-Type', 'application/json');
        res.write('{"client_id":');
        return setTimeout(() => res.socket?.destroy(), 20);
      }
      if (path === '/nameless') return json(good(path, { client_name: undefined }));
      if (path === '/many')
        return json(good(path, { redirect_uris: Array(6).fill('https://depot.example.com/cb') }));
      if (path === '/slow') {
        res.setHeader('Content-Type', 'application/json');
        res.write('{"client_id":');
        return; // never ends
      }
      res.statusCode = 404;
      res.end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    net = {
      resolve: async () => ({ address: '127.0.0.1', family: 4 }),
      request: (options, answer) => httpRequest({ ...options, protocol: 'http:', port }, answer),
      timeoutMs: 500,
    };
  });
  afterAll(() => {
    server.closeAllConnections();
    return new Promise((done) => server.close(done));
  });

  it('reads a good document, with or without a charset', async () => {
    expect(await fetchClientDocument(`${URL_BASE}/good`, net)).toEqual({
      id: `${URL_BASE}/good`,
      name: 'Depot runner (cimd.example.com)',
      said: 'Depot runner',
      host: 'cimd.example.com',
      redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    });
    expect((await fetchClientDocument(`${URL_BASE}/bare-type`, net)).id).toBe(
      `${URL_BASE}/bare-type`,
    );
  });
  it('keeps the host whole beside a long name, and names a nameless client by its host', async () => {
    const long = await fetchClientDocument(`${URL_BASE}/long-name`, net);
    // Parentheses go from the name, so it cannot fake a host of its own.
    expect(long.said).toMatch(/^Claude Code claude\.ai x+$/);
    expect(long.name).toBe(`${long.said} (cimd.example.com)`);
    expect(Array.from(long.name).length).toBeLessThanOrEqual(100);
    expect(await fetchClientDocument(`${URL_BASE}/nameless`, net)).toMatchObject({
      name: 'cimd.example.com',
      said: null,
    });
  });
  it('cuts a name by code points, never through a character, within the 100 of a token name', async () => {
    const { name, said } = await fetchClientDocument(`${URL_BASE}/astral`, net);
    // The token form checks its name in UTF-16 units: an emoji is two.
    expect(said).toBe('🙂'.repeat(Math.floor((100 - 'cimd.example.com'.length - 3) / 2)));
    expect(name).not.toMatch(/\p{Cs}/u);
    expect(name.length).toBeLessThanOrEqual(100);
  });
  it('drops fillers that show as nothing, and a name made only of them', async () => {
    expect((await fetchClientDocument(`${URL_BASE}/fillers`, net)).said).toBe('Claude Code');
    expect((await fetchClientDocument(`${URL_BASE}/only-fillers`, net)).said).toBeNull();
  });
  it.each([
    ['/other-id', /another client_id/],
    ['/redirect', /answered 302/],
    ['/html', /not application\/json/],
    ['/large', /larger than 5 KB/],
    ['/secret', /other than none/],
    ['/scheme', /redirect_uris/],
    ['/many', /redirect_uris/],
    ['/slow', /longer than 5 s/],
    ['/reset', /could not be fetched/],
    ['/missing', /answered 404/],
  ])('refuses %s', async (path, reason) => {
    await expect(fetchClientDocument(`${URL_BASE}${path}`, net)).rejects.toThrow(reason);
  });
});
