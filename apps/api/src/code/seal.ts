import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// The App's private key, webhook secret and client secret, sealed with AES-256-GCM under a key derived by HKDF-SHA256 from BETTER_AUTH_SECRET (design, "Security"). Stored as IV (12) | tag (16) | ciphertext. Each value is bound to its column and row as AAD (security review A2-7), so a value copied to another column or connection does not open. Rotating BETTER_AUTH_SECRET means connecting again.
const LABEL = 'wilco code secrets';

const keyOf = (authSecret: string): Buffer =>
  Buffer.from(hkdfSync('sha256', authSecret, Buffer.alloc(0), LABEL, 32));

/** Where a sealed value lives, its AAD: `code_connection.<column>:<row id>`. */
export const sealedAt = (
  column: 'private_key' | 'webhook_secret' | 'client_secret',
  rowId: string,
): string => `code_connection.${column}:${rowId}`;

export function seal(authSecret: string, value: string, at: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(authSecret), iv);
  cipher.setAAD(Buffer.from(at, 'utf8'));
  const text = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]);
}

/** The value sealed for `at`, or a throw when any byte, the key or the place differs. The error never carries the value. */
export function openSealed(authSecret: string, sealed: Buffer, at: string): string {
  try {
    return open(authSecret, sealed, at);
  } catch {
    // ponytail: a value sealed before values were bound (no AAD) still opens, so a connection made before keeps working; it is bound when it is saved again (the App connected again). Drop this once every install has reconnected, or reseal in a migration that knows the secret.
    return open(authSecret, sealed, null);
  }
}

function open(authSecret: string, sealed: Buffer, at: string | null): string {
  const decipher = createDecipheriv('aes-256-gcm', keyOf(authSecret), sealed.subarray(0, 12), {
    authTagLength: 16,
  });
  if (at !== null) decipher.setAAD(Buffer.from(at, 'utf8'));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8');
}
