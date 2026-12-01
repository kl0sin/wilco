import { createHmac, timingSafeEqual } from 'node:crypto';

/** `X-Hub-Signature-256` as GitHub writes it: `sha256=` and the HMAC-SHA256 of the raw body in lower-case hex. */
export function signatureOf(secret: string, body: Buffer): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** Whether the header is exactly the body's signature under the secret, compared in constant time once the lengths agree (a length says nothing about the secret). Anything else, a repeated header included, is false. */
export function signedByGitHub(
  secret: string,
  body: Buffer,
  header: string | string[] | undefined,
): boolean {
  if (typeof header !== 'string') return false;
  const expected = Buffer.from(signatureOf(secret, body));
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
