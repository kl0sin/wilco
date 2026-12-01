import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// The App's private key, webhook secret and client secret, sealed with AES-256-GCM under a key derived by HKDF-SHA256 from BETTER_AUTH_SECRET (design, "Security"). Stored as IV (12) | tag (16) | ciphertext. Rotating BETTER_AUTH_SECRET means connecting again.
const LABEL = 'wilco code secrets';

const keyOf = (authSecret: string): Buffer =>
  Buffer.from(hkdfSync('sha256', authSecret, Buffer.alloc(0), LABEL, 32));

export function seal(authSecret: string, value: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(authSecret), iv);
  const text = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]);
}

/** The sealed value, or a throw when any byte or the key differs. The error never carries the value. */
export function openSealed(authSecret: string, sealed: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', keyOf(authSecret), sealed.subarray(0, 12), {
    authTagLength: 16,
  });
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8');
}
