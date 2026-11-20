import { createHash, randomBytes } from 'node:crypto';

// `wilco_` and 64 lower-case hex characters: whose secret it is shows at a glance, and hex selects whole with one double-click.
export const TOKEN_PATTERN = /^wilco_[0-9a-f]{64}$/;

export const hashToken = (secret: string): Buffer => createHash('sha256').update(secret).digest();

// A new secret, the prefix the list shows (`wilco_` and 8 hex characters), and the hash that is stored. The secret itself is never stored.
export function newTokenSecret(): { secret: string; prefix: string; hash: Buffer } {
  const secret = `wilco_${randomBytes(32).toString('hex')}`;
  return { secret, prefix: secret.slice(0, 14), hash: hashToken(secret) };
}

// The token of an `Authorization: Bearer <token>` header (the scheme in any case, RFC 6750), or null for anything else, a token of the wrong shape included, so no database is asked about it.
export function bearerToken(header: string | undefined): string | null {
  const token = /^bearer ([^\s]+)$/i.exec(header ?? '')?.[1];
  return token !== undefined && TOKEN_PATTERN.test(token) ? token : null;
}
