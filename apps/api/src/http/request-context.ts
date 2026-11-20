import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';
import type { RequestOrigin } from '../access/caller.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Runs before Better Auth and every Nest route, which read the address and the request id from these two headers only. Whatever the client sent in them is overwritten: the address is the socket's, or a trusted proxy's when `trust proxy` allows it.
export function requestContext(
  req: { ip?: string | undefined; headers: IncomingHttpHeaders },
  res: { setHeader(name: string, value: string): unknown },
  next: () => void,
): void {
  const requestId = randomUUID();
  req.headers['x-wilco-client-ip'] = req.ip ?? '';
  req.headers['x-request-id'] = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}

export function originOf(headers: Headers | undefined): RequestOrigin {
  const requestId = headers?.get('x-request-id') ?? '';
  const ip = headers?.get('x-wilco-client-ip') ?? '';
  return {
    via: 'web',
    // Only a plain address, so the insert into the inet column cannot fail on it.
    ip: isIP(ip) !== 0 && !ip.includes('%') ? ip : null,
    userAgent: headers?.get('user-agent')?.slice(0, 512) || null,
    requestId: UUID.test(requestId) ? requestId : randomUUID(),
    clientName: null,
  };
}
