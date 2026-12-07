import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { openSealed, seal, sealedAt } from './seal.js';

const SECRET = 'test-only-secret-test-only-secret-0001';
const AT = sealedAt('webhook_secret', '019aef00-0000-7000-8000-000000000001');

// A value as wilco sealed it before AAD (2026-12-07): the same key, nothing bound.
function legacySeal(value: string): Buffer {
  const key = Buffer.from(hkdfSync('sha256', SECRET, Buffer.alloc(0), 'wilco code secrets', 32));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const text = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), text]);
}

describe('sealed secrets', () => {
  it('opens what it sealed, under the same auth secret only', () => {
    const sealed = seal(SECRET, '-----BEGIN RSA PRIVATE KEY-----\nabc\n', AT);
    expect(openSealed(SECRET, sealed, AT)).toBe('-----BEGIN RSA PRIVATE KEY-----\nabc\n');
    expect(() => openSealed(`${SECRET}x`, sealed, AT)).toThrow();
  });

  it('refuses a sealed value with any byte changed', () => {
    const sealed = seal(SECRET, 'webhook secret', AT);
    for (let at = 0; at < sealed.length; at++) {
      const changed = Buffer.from(sealed);
      changed[at] = changed[at]! ^ 1;
      expect(() => openSealed(SECRET, changed, AT), `byte ${at}`).toThrow();
    }
  });

  it('seals one value differently each time, and never holds it in the clear', () => {
    const [a, b] = [seal(SECRET, 'webhook secret', AT), seal(SECRET, 'webhook secret', AT)];
    expect(a.equals(b)).toBe(false);
    expect(a.toString('latin1')).not.toContain('webhook secret');
  });

  // Security review A2-7: a value opens only in the column and row it was sealed for, so one copied to another column or connection is refused.
  it('binds a value to its column and row', () => {
    const sealed = seal(SECRET, 'webhook secret', AT);
    expect(() =>
      openSealed(SECRET, sealed, sealedAt('client_secret', '019aef00-0000-7000-8000-000000000001')),
    ).toThrow();
    expect(() =>
      openSealed(
        SECRET,
        sealed,
        sealedAt('webhook_secret', '019aef00-0000-7000-8000-000000000002'),
      ),
    ).toThrow();
    expect(AT).toBe('code_connection.webhook_secret:019aef00-0000-7000-8000-000000000001');
  });

  it('still opens a value sealed before values were bound, until it is sealed again', () => {
    expect(openSealed(SECRET, legacySeal('webhook secret'), AT)).toBe('webhook secret');
    expect(() => openSealed(`${SECRET}x`, legacySeal('webhook secret'), AT)).toThrow();
  });
});
