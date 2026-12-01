import { openSealed, seal } from './seal.js';

const SECRET = 'test-only-secret-test-only-secret-0001';

describe('sealed secrets', () => {
  it('opens what it sealed, under the same auth secret only', () => {
    const sealed = seal(SECRET, '-----BEGIN RSA PRIVATE KEY-----\nabc\n');
    expect(openSealed(SECRET, sealed)).toBe('-----BEGIN RSA PRIVATE KEY-----\nabc\n');
    expect(() => openSealed(`${SECRET}x`, sealed)).toThrow();
  });

  it('refuses a sealed value with any byte changed', () => {
    const sealed = seal(SECRET, 'webhook secret');
    for (let at = 0; at < sealed.length; at++) {
      const changed = Buffer.from(sealed);
      changed[at] = changed[at]! ^ 1;
      expect(() => openSealed(SECRET, changed), `byte ${at}`).toThrow();
    }
  });

  it('seals one value differently each time, and never holds it in the clear', () => {
    const [a, b] = [seal(SECRET, 'webhook secret'), seal(SECRET, 'webhook secret')];
    expect(a.equals(b)).toBe(false);
    expect(a.toString('latin1')).not.toContain('webhook secret');
  });
});
