import { lookup as dnsLookup } from 'node:dns/promises';
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { redirectUriAllowed } from '@wilco/contracts';
import { cleanClientName } from '../mcp/text.js';

// Client ID Metadata Documents (CIMD, draft-ietf-oauth-client-id-metadata-document; MCP 2026-07-28): a client's `client_id` is an https URL that serves its metadata. wilco fetches it under these guards (design 2026-12-03-wilco-mcp-oauth, "CIMD").

export const DOCUMENT_MAX_BYTES = 5 * 1024;
export const DOCUMENT_TIMEOUT_MS = 5_000;

// `said` is the document's own name (cleaned, null for none), `host` what the fetch proved; `name` puts them together for the client's row: "Claude Code (claude.ai)".
export type ClientDocument = {
  id: string;
  name: string;
  said: string | null;
  host: string;
  redirect_uris: string[];
};

// How a fetch reaches the network: where a host is, and the request that connects there. Production uses PUBLIC_INTERNET; an e2e test hands its own through `Config.clientDocumentNet`, which no environment variable can set.
export type ClientDocumentNet = {
  resolve(hostname: string): Promise<{ address: string; family: 4 | 6 }>;
  request(options: RequestOptions, answer: (res: IncomingMessage) => void): ClientRequest;
  timeoutMs?: number;
};

export class DocumentRefused extends Error {
  override name = 'DocumentRefused';
}
const refuse = (reason: string): never => {
  throw new DocumentRefused(reason);
};

// Everything that is not a public unicast address: this host, private networks, link-local (cloud metadata), carrier NAT, documentation, benchmarking, multicast and reserved. IPv6 must be global unicast (2000::/3) outside the ranges that embed or translate an IPv4 address.
const IPV4_REFUSED: readonly [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
const IPV6_REFUSED: readonly [string, number][] = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
];
const refused = new BlockList();
for (const [address, prefix] of IPV4_REFUSED) refused.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of IPV6_REFUSED) refused.addSubnet(address, prefix, 'ipv6');
const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !refused.check(address, 'ipv4');
  if (family === 6) return globalUnicast.check(address, 'ipv6') && !refused.check(address, 'ipv6');
  return false;
}

// The production network: the host resolved once, every address it has public, the first one pinned for the connection.
export const PUBLIC_INTERNET: ClientDocumentNet = {
  async resolve(hostname) {
    const literal = isIP(hostname);
    const found =
      literal === 0
        ? await dnsLookup(hostname, { all: true, verbatim: true }).catch(() =>
            refuse('the host does not resolve'),
          )
        : [{ address: hostname, family: literal }];
    if (found.length === 0 || !found.every((entry) => isPublicAddress(entry.address)))
      refuse('the host is not a public address');
    const first = found[0]!;
    return { address: first.address, family: first.family === 6 ? 6 : 4 };
  },
  request: httpsRequest,
};

// A client id wilco would fetch: an https URL exactly as the parser writes it back (so no dot segments, nothing it would rewrite), on port 443, with a path, without user info or a fragment.
export function isClientDocumentUrl(value: string): boolean {
  if (!value.startsWith('https://') || value.length > 2000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.href === value &&
    url.port === '' &&
    url.pathname !== '/' &&
    url.username === '' &&
    url.password === '' &&
    url.hash === '' &&
    !value.includes('#')
  );
}

// Fetches and checks a client's document: https only, no redirects (only a 200 is read), the resolved address pinned (no second lookup to rebind), at most 5 KB, within 5 s in all, JSON only, its `client_id` exactly the URL, and 1 to 5 redirect URIs wilco would accept from DCR. Throws DocumentRefused with the reason.
export async function fetchClientDocument(
  url: string,
  net: ClientDocumentNet = PUBLIC_INTERNET,
): Promise<ClientDocument> {
  // Anything the network throws (a reset, a socket that closes mid-body) is a refusal too, so the consent page never answers 500.
  return read(url, net).catch((error: unknown) =>
    refuse(
      error instanceof DocumentRefused
        ? error.message
        : `the document could not be fetched (${error instanceof Error ? error.message : String(error)})`,
    ),
  );
}

async function read(url: string, net: ClientDocumentNet): Promise<ClientDocument> {
  if (!isClientDocumentUrl(url)) refuse('the client id is not an https URL with a path');
  const target = new URL(url);
  const hostname = target.hostname.replace(/^\[(.*)\]$/, '$1');
  const deadline = AbortSignal.timeout(net.timeoutMs ?? DOCUMENT_TIMEOUT_MS);
  const timedOut = new Promise<never>((_, reject) =>
    deadline.addEventListener('abort', () =>
      reject(new DocumentRefused('the document took longer than 5 s')),
    ),
  );
  timedOut.catch(() => undefined);
  const { address, family } = await Promise.race([net.resolve(hostname), timedOut]);
  // `all: true` is how Node asks when it tries address families in turn.
  const pinned = ((_host, options, done) =>
    options.all
      ? done(null, [{ address, family }])
      : done(null, address, family)) as LookupFunction;
  const body = await new Promise<string>((resolve, reject) => {
    const req = net.request(
      {
        protocol: 'https:',
        hostname,
        port: target.port || 443,
        path: target.pathname + target.search,
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'wilco' },
        lookup: pinned,
        // Its own connection, never the global agent: with NODE_USE_ENV_PROXY that is a proxy, which would make the pin and the address check moot.
        agent: false,
        signal: deadline,
      },
      (res) => {
        const type = res.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new DocumentRefused(`the document answered ${res.statusCode}`));
        }
        if (type !== 'application/json') {
          res.resume();
          return reject(new DocumentRefused('the document is not application/json'));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > DOCUMENT_MAX_BYTES) {
            req.destroy();
            return reject(new DocumentRefused('the document is larger than 5 KB'));
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        res.on('error', reject);
      },
    );
    req.on('error', (error) =>
      reject(
        deadline.aborted
          ? new DocumentRefused('the document took longer than 5 s')
          : new DocumentRefused(`the document could not be fetched (${error.message})`),
      ),
    );
    req.end();
  });
  let document: unknown;
  try {
    document = JSON.parse(body);
  } catch {
    refuse('the document is not JSON');
  }
  const fields = (document ?? {}) as Record<string, unknown>;
  if (fields.client_id !== url) refuse('the document names another client_id');
  const redirects = fields.redirect_uris;
  if (
    !Array.isArray(redirects) ||
    redirects.length < 1 ||
    redirects.length > 5 ||
    !redirects.every((uri) => typeof uri === 'string' && redirectUriAllowed(uri))
  )
    refuse('the document needs 1 to 5 redirect_uris wilco accepts');
  // wilco issues no client secrets: a document that asks for one is a client wilco cannot serve.
  const method = fields.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none')
    refuse('the document asks for a token_endpoint_auth_method other than none');
  // The name is the document's own word, the host is what the fetch proved: the page shows them apart, the row as "Claude Code (claude.ai)". Brackets of every kind go from the name, so it cannot fake a host of its own. The name is cut at a code point, never the host, so a long name cannot push the host out of the 100 characters.
  const host = target.hostname;
  if (host.length > 90) refuse('the client id has a host longer than 90 characters');
  // Whole code points, as many as fit in UTF-16 units, which the token form's 100 counts.
  let said = '';
  for (const point of cleanClientName(fields.client_name)?.replace(/[\p{Ps}\p{Pe}]/gu, '') ?? '') {
    if (said.length + point.length > 100 - host.length - 3) break;
    said += point;
  }
  said = said.trim();
  return {
    id: url,
    name: said ? `${said} (${host})` : host,
    said: said || null,
    host,
    redirect_uris: redirects as string[],
  };
}
