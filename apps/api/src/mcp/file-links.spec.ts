import { randomBytes } from 'node:crypto';
import { type Ticket, sign, uuidv7, verify } from './file-links.js';
import { inlineBytes } from './tools.js';

const key = randomBytes(32);
const now = Date.UTC(2026, 11, 4, 10, 0);
const ticket: Ticket = {
  p: 'up',
  t: '019ad2c0-0000-7000-8000-000000000001',
  f: '019ad2c0-0000-7000-8000-000000000002',
  x: now / 1000 + 600,
  k: 'DSP-12',
  n: 'pad-after-fix.png',
  s: 2048,
};

describe('MCP file links', () => {
  it('reads back what it signed, for its purpose, until it ends', () => {
    const value = sign(key, ticket);
    expect(value).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(verify(key, value, 'up', now)).toEqual(ticket);
    expect(verify(key, value, 'up', now + 599_000)).toEqual(ticket);
    expect(verify(key, value, 'up', now + 600_000)).toBeNull();
  });

  it('refuses another purpose, another key, a changed payload or signature, and other shapes', () => {
    const value = sign(key, ticket);
    const [body, mac] = value.split('.') as [string, string];
    expect(verify(key, value, 'down', now)).toBeNull();
    expect(verify(randomBytes(32), value, 'up', now)).toBeNull();
    const larger = Buffer.from(JSON.stringify({ ...ticket, s: 25_000_000 })).toString('base64url');
    expect(verify(key, `${larger}.${mac}`, 'up', now)).toBeNull();
    const flipped = `${mac.slice(0, -1)}${mac.endsWith('A') ? 'B' : 'A'}`;
    expect(verify(key, `${body}.${flipped}`, 'up', now)).toBeNull();
    for (const bad of ['', '.', body, `${value}.x`, `${body}.`, 'not a link'])
      expect(verify(key, bad, 'up', now)).toBeNull();
  });

  it('takes only the exact signature: no extra characters, padding or unused bits', () => {
    const value = sign(key, ticket);
    const [body, mac] = value.split('.') as [string, string];
    // The last of 43 letters carries 4 bits of the 32 bytes; its 2 low bits decode to nothing.
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const spare = letters[letters.indexOf(mac.at(-1)!) ^ 1]!;
    for (const bad of [`${mac}=`, `${mac}A`, `${mac.slice(0, -1)}${spare}`, ` ${mac}`, `${mac}\n`])
      expect(verify(key, `${body}.${bad}`, 'up', now)).toBeNull();
  });

  it('makes version 7 uuids that start with the time', () => {
    const id = uuidv7(now);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id.replace(/-/g, '').slice(0, 12)).toBe(now.toString(16).padStart(12, '0'));
    expect(uuidv7(now)).not.toBe(id);
  });
});

describe('add_attachment content', () => {
  it('takes base64 with white space or a data: prefix, URL-safe letters, and text as UTF-8', () => {
    expect(inlineBytes('QmF5IDc=', 'base64').toString()).toBe('Bay 7');
    expect(inlineBytes('data:text/plain;base64,QmF5\n IDc=', 'base64').toString()).toBe('Bay 7');
    expect(inlineBytes('-_8', 'base64')).toEqual(Buffer.from([0xfb, 0xff]));
    expect(inlineBytes('Zażółć', 'text').toString()).toBe('Zażółć');
  });

  it('refuses malformed base64, an empty file and more than 256 KB', () => {
    const fields = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return (error as { getResponse(): { code: string; fields?: unknown } }).getResponse();
      }
      return null;
    };
    expect(fields(() => inlineBytes('not base64!', 'base64'))).toMatchObject({
      fields: { content: 'not_base64' },
    });
    expect(fields(() => inlineBytes('QUJDR', 'base64'))).toMatchObject({
      fields: { content: 'not_base64' },
    });
    expect(fields(() => inlineBytes('', 'text'))).toMatchObject({ fields: { content: 'empty' } });
    expect(inlineBytes('a'.repeat(256 * 1024), 'text')).toHaveLength(256 * 1024);
    expect(fields(() => inlineBytes('a'.repeat(256 * 1024 + 1), 'text'))).toMatchObject({
      code: 'too_large',
    });
  });
});
