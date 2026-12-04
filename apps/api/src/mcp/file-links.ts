import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { fromNodeHeaders } from 'better-auth/node';
import { defineAbilityFor, highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller } from '../access/caller.js';
import { CONFIG, type Config } from '../config/config.js';
import { originOf } from '../http/request-context.js';
import { type FoundToken, TokenService } from '../tokens/token.service.js';

// MCP's file links (attachments design, "Over MCP"): a short-lived address a client with a shell can curl, to put one file on an issue (`up`) or fetch one (`down`). The address is signed, not stored: it names the token, the file and the time it ends, and at use the token is read again and the file goes through the routes' own rules, so a link never does more than its token may do now.

export const LINK_MINUTES = 10;
export const LINK_PATH = '/api/v1/mcp-files/';

export type Ticket = {
  p: 'up' | 'down';
  t: string; // the token's id
  f: string; // the file's id: an upload's own id, chosen here, so the link can make one file only
  x: number; // when it ends, in seconds since 1970
  k?: string; // up: the issue's key
  n?: string; // up: the file's name
  s?: number; // up: the most bytes it takes, the size declared
  h?: 1; // up: held, for a comment or the description to take
  c?: string; // up: the client's name, for history
};

const MAC = (key: Buffer, body: string) => createHmac('sha256', key).update(body).digest();

/** `<payload>.<mac>`, both base64url: the payload is the ticket's JSON. */
export function sign(key: Buffer, ticket: Ticket): string {
  const body = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return `${body}.${MAC(key, body).toString('base64url')}`;
}

/** The ticket of a value signed with `key` for `purpose` and not yet ended; null for anything else, a value of the wrong shape included. */
export function verify(
  key: Buffer,
  value: string,
  purpose: Ticket['p'],
  now = Date.now(),
): Ticket | null {
  const [body, mac, extra] = value.split('.');
  if (!body || !mac || extra !== undefined) return null;
  const given = Buffer.from(mac, 'base64url');
  const expected = MAC(key, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let ticket: Ticket;
  try {
    ticket = JSON.parse(Buffer.from(body, 'base64url').toString()) as Ticket;
  } catch {
    return null;
  }
  if (ticket.p !== purpose || typeof ticket.x !== 'number' || ticket.x * 1000 <= now) return null;
  return ticket;
}

/** A version 7 uuid, as Postgres's `uuidv7()` makes them: an upload's id before its row exists. */
export function uuidv7(now = Date.now()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(now, 0, 6);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The access of a live token, as /mcp builds it for each request: through MCP, with the token's scope and project limit. */
export function tokenAccess(
  found: FoundToken,
  headers: IncomingHttpHeaders,
  clientName: string | null,
): Access {
  const caller: Caller = {
    ...originOf(fromNodeHeaders(headers)),
    via: 'mcp',
    clientName,
    userId: found.userId,
    credential: {
      kind: 'token',
      id: found.tokenId,
      scope: found.scope,
      projectIds: found.projectIds,
    },
  };
  return { caller, ability: defineAbilityFor(caller, found.bindings), bindings: found.bindings };
}

export type FileLink = { url: string; expiresAt: string };

@Injectable()
export class FileLinkService {
  private readonly key: Buffer;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly tokens: TokenService,
  ) {
    // A key of its own, from the auth secret: changing that secret ends every link.
    this.key = MAC(Buffer.from(config.authSecret), 'wilco mcp file links');
  }

  private link(ticket: Omit<Ticket, 'x'>, now: number): FileLink {
    const x = Math.floor(now / 1000) + LINK_MINUTES * 60;
    const value = sign(this.key, { ...ticket, x } as Ticket);
    return {
      url: new URL(`${LINK_PATH}${value}`, this.config.baseUrl).href,
      expiresAt: new Date(x * 1000).toISOString(),
    };
  }

  /** A download link of a file the caller has just read. */
  download(access: Access, fileId: string, now = Date.now()): FileLink {
    return this.link({ p: 'down', t: tokenOf(access), f: fileId }, now);
  }

  /** An upload link for one file of the declared name and at most the declared size. */
  upload(
    access: Access,
    file: { key: string; id: string; name: string; size: number; held: boolean },
    now = Date.now(),
  ): FileLink {
    return this.link(
      {
        p: 'up',
        t: tokenOf(access),
        f: file.id,
        k: file.key,
        n: file.name,
        s: file.size,
        ...(file.held ? { h: 1 as const } : {}),
        ...(access.caller.clientName === null ? {} : { c: access.caller.clientName }),
      },
      now,
    );
  }

  /** The ticket and its token's access now; null when the link is not this server's, has ended, or its token no longer works. */
  async open(
    value: string,
    purpose: Ticket['p'],
    headers: IncomingHttpHeaders,
  ): Promise<{ ticket: Ticket; access: Access } | null> {
    const ticket = verify(this.key, value, purpose);
    if (!ticket) return null;
    const found = await this.tokens.byId(ticket.t);
    if (!found || !highestRole(found.bindings)) return null;
    return { ticket, access: tokenAccess(found, headers, ticket.c ?? null) };
  }
}

function tokenOf(access: Access): string {
  const { credential } = access.caller;
  if (credential.kind !== 'token') throw new Error('A file link is made for a token only.');
  return credential.id;
}
