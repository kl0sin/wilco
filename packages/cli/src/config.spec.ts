import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseUrl, configPath, readConfig, readLogin, removeHost, saveLogin } from './config.js';
import { AUTH, USAGE } from './errors.js';
import type { Keychain } from './keychain.js';

const home = () => ({ XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) });
const mode = (path: string) => statSync(path).mode & 0o777;

describe('config', () => {
  it('lives under XDG_CONFIG_HOME, or ~/.config', () => {
    expect(configPath({ XDG_CONFIG_HOME: '/x' })).toBe('/x/wilco/config.json');
    expect(configPath({})).toMatch(/\.config\/wilco\/config\.json$/);
  });

  it('is written 0600 in a 0700 folder, also over a file that was open to all', async () => {
    const env = home();
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'), { mode: 0o755 });
    writeFileSync(configPath(env), '{}', { mode: 0o644 });
    chmodSync(configPath(env), 0o644);
    const { path } = await saveLogin({ url: 'https://wilco.example.com', token: 'wl_secret' }, env);
    expect(mode(path)).toBe(0o600);
    expect(mode(join(env.XDG_CONFIG_HOME, 'wilco'))).toBe(0o700);
    expect(await readLogin(env)).toEqual({
      url: 'https://wilco.example.com',
      token: 'wl_secret',
      auth: 'token',
    });
  });

  it('takes WILCO_TOKEN over the file, and the saved token only for the saved address', async () => {
    const env = home();
    await saveLogin({ url: 'https://wilco.example.com', token: 'saved' }, env);
    expect(await readLogin({ ...env, WILCO_TOKEN: 'from-env' })).toEqual({
      url: 'https://wilco.example.com',
      token: 'from-env',
    });
    expect(await readLogin({ ...env, WILCO_URL: 'https://wilco.example.com/mcp' })).toEqual({
      url: 'https://wilco.example.com',
      token: 'saved',
      auth: 'token',
    });
    // An .envrc in a cloned repository must not send the saved token to its own address.
    await expect(
      readLogin({ ...env, WILCO_URL: 'https://wilco.attacker.example.com' }),
    ).rejects.toMatchObject({
      message:
        'WILCO_URL is https://wilco.attacker.example.com, but wilco login keeps no token for it. Set WILCO_TOKEN as well, or run wilco login --url https://wilco.attacker.example.com.',
      exitCode: AUTH,
    });
    expect(
      await readLogin({ ...env, WILCO_URL: 'http://localhost:3000/', WILCO_TOKEN: 'local' }),
    ).toEqual({ url: 'http://localhost:3000', token: 'local' });
  });

  it('refuses http:// to another computer unless login was told --insecure or WILCO_ALLOW_HTTP=1', async () => {
    const env = home();
    const plain = { ...env, WILCO_URL: 'http://wilco.lan', WILCO_TOKEN: 't' };
    await expect(readLogin(plain)).rejects.toMatchObject({ exitCode: USAGE });
    expect(await readLogin({ ...plain, WILCO_ALLOW_HTTP: '1' })).toEqual({
      url: 'http://wilco.lan',
      token: 't',
    });
    await saveLogin({ url: 'http://wilco.lan', token: 'saved', insecure: true }, env);
    expect(await readLogin(env)).toEqual({
      url: 'http://wilco.lan',
      token: 'saved',
      auth: 'token',
      insecure: true,
    });
  });

  it('replaces the file in one step, and replaces a link rather than writing where it points', async () => {
    const env = home();
    const folder = join(env.XDG_CONFIG_HOME, 'wilco');
    mkdirSync(folder);
    const elsewhere = join(env.XDG_CONFIG_HOME, 'elsewhere.json');
    writeFileSync(elsewhere, 'untouched');
    symlinkSync(elsewhere, configPath(env));
    await saveLogin({ url: 'https://wilco.example.com', token: 't' }, env);
    expect(lstatSync(configPath(env)).isSymbolicLink()).toBe(false);
    expect(mode(configPath(env))).toBe(0o600);
    expect(readFileSync(elsewhere, 'utf8')).toBe('untouched');
    expect(readdirSync(folder)).toEqual(['config.json']);
  });

  it('works from the environment alone, even beside a broken file', async () => {
    const env = home();
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'));
    writeFileSync(configPath(env), 'not json');
    expect(await readLogin({ ...env, WILCO_URL: 'wilco.example.com', WILCO_TOKEN: 't' })).toEqual({
      url: 'https://wilco.example.com',
      token: 't',
    });
  });

  it('says to sign in when there is no file, and to sign in again when it is broken', async () => {
    const env = home();
    await expect(readLogin(env)).rejects.toMatchObject({
      message: 'You are not signed in. Run wilco login.',
      exitCode: AUTH,
    });
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'));
    for (const broken of ['not json', '{"url": "https://wilco.example.com"}', 'null']) {
      writeFileSync(configPath(env), broken);
      await expect(readLogin(env)).rejects.toMatchObject({
        message: `${configPath(env)} cannot be read. Run wilco login again.`,
        exitCode: AUTH,
      });
    }
  });

  it('keeps a browser sign-in, and says plainly when it has ended', async () => {
    const env = home();
    const login = {
      url: 'https://wilco.example.com',
      token: 't',
      auth: 'browser' as const,
      clientId: 'client-1',
      scope: 'issues:write',
      expiresAt: '2026-12-20T10:00:00.000Z',
    };
    await saveLogin(login, env);
    expect(await readLogin(env, undefined, new Date('2026-12-10T10:00:00Z'))).toEqual(login);
    await expect(readLogin(env, undefined, new Date('2026-12-21T10:00:00Z'))).rejects.toMatchObject(
      {
        message:
          'Your sign-in to https://wilco.example.com ended on 20 Dec. Run wilco login again.',
        exitCode: AUTH,
      },
    );
    // A token from the environment is not the one that ended.
    expect(
      await readLogin(
        { ...env, WILCO_TOKEN: 'other' },
        undefined,
        new Date('2026-12-21T10:00:00Z'),
      ),
    ).toEqual({ url: 'https://wilco.example.com', token: 'other' });
  });

  it('keeps several addresses, each with its own token, and --url picks one', async () => {
    const env = home();
    await saveLogin({ url: 'https://wilco.example.com', token: 'a' }, env);
    await saveLogin({ url: 'http://localhost:3320', token: 'b', auth: 'browser' }, env);
    expect(await readConfig(env)).toEqual({
      active: 'http://localhost:3320',
      hosts: {
        'https://wilco.example.com': { token: 'a', auth: 'token' },
        'http://localhost:3320': { token: 'b', auth: 'browser' },
      },
    });
    expect((await readLogin(env)).token).toBe('b');
    expect((await readLogin(env, 'wilco.example.com')).token).toBe('a');
    expect((await readLogin({ ...env, WILCO_URL: 'https://wilco.example.com' })).token).toBe('a');
    await expect(readLogin(env, 'https://elsewhere.example.com')).rejects.toMatchObject({
      message:
        'You are not signed in to https://elsewhere.example.com. Run wilco login --url https://elsewhere.example.com.',
      exitCode: AUTH,
    });
    // Signing in again to an address replaces what it kept.
    await saveLogin({ url: 'https://wilco.example.com', token: 'a2' }, env);
    expect((await readLogin(env)).token).toBe('a2');
  });

  it('reads the first version’s file as one address, and writes it back in the new shape', async () => {
    const env = home();
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'));
    writeFileSync(
      configPath(env),
      JSON.stringify({ url: 'http://wilco.lan', token: 'old', insecure: true }),
      { mode: 0o600 },
    );
    expect(await readLogin(env)).toEqual({
      url: 'http://wilco.lan',
      token: 'old',
      auth: 'token',
      insecure: true,
    });
    expect(JSON.parse(readFileSync(configPath(env), 'utf8'))).toEqual({
      active: 'http://wilco.lan',
      hosts: { 'http://wilco.lan': { token: 'old', auth: 'token', insecure: true } },
    });
    expect(mode(configPath(env))).toBe(0o600);
  });

  it('forgets one address, the active one by default; the file goes with the last', async () => {
    const env = home();
    await saveLogin({ url: 'https://wilco.example.com', token: 'a' }, env);
    await saveLogin({ url: 'https://other.example.com', token: 'b' }, env);
    expect(await removeHost(undefined, env)).toEqual({
      removed: 'https://other.example.com',
      active: 'https://wilco.example.com',
    });
    expect(await removeHost('other.example.com', env)).toEqual({
      removed: null,
      active: 'https://wilco.example.com',
    });
    expect(await removeHost('wilco.example.com', env)).toEqual({
      removed: 'https://wilco.example.com',
      active: null,
    });
    expect(readdirSync(join(env.XDG_CONFIG_HOME, 'wilco'))).toEqual([]);
  });
});

// A keychain in memory; `refuse` makes it refuse to keep anything.
function memory(refuse = false): Keychain & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    name: 'the macOS keychain',
    get: async (account) => items.get(account) ?? null,
    set: async (account, secret) => {
      if (refuse) throw new Error('User interaction is not allowed.');
      items.set(account, secret);
    },
    remove: async (account) => void items.delete(account),
  };
}

describe('the token in the system keychain', () => {
  it('keeps no secret in the file when the keychain takes it', async () => {
    const env = home();
    const keychain = memory();
    expect(
      await saveLogin({ url: 'https://wilco.example.com', token: 'wl_secret' }, env, keychain),
    ).toEqual({ path: configPath(env), keychain: 'the macOS keychain' });
    expect(readFileSync(configPath(env), 'utf8')).not.toContain('wl_secret');
    expect((await readConfig(env)).hosts['https://wilco.example.com']).toEqual({
      auth: 'token',
      keychain: true,
    });
    expect((await readLogin(env, undefined, new Date(), keychain)).token).toBe('wl_secret');
  });

  it('falls back to the 0600 file, saying why, when the keychain refuses', async () => {
    const env = home();
    expect(
      await saveLogin({ url: 'https://wilco.example.com', token: 'wl_secret' }, env, memory(true)),
    ).toEqual({
      path: configPath(env),
      keychain: null,
      refused: 'User interaction is not allowed.',
    });
    expect(mode(configPath(env))).toBe(0o600);
    expect((await readLogin(env)).token).toBe('wl_secret');
  });

  it('removes the keychain item on logout, and when the file takes the next token', async () => {
    const env = home();
    const keychain = memory();
    await saveLogin({ url: 'https://wilco.example.com', token: 'a' }, env, keychain);
    await saveLogin({ url: 'https://wilco.example.com', token: 'b' }, env, keychain, false);
    expect(keychain.items.size).toBe(0);
    await saveLogin({ url: 'https://wilco.example.com', token: 'c' }, env, keychain);
    await removeHost(undefined, env, keychain);
    expect(keychain.items.size).toBe(0);
  });

  it('says to sign in again when the keychain no longer holds the token', async () => {
    const env = home();
    const keychain = memory();
    await saveLogin({ url: 'https://wilco.example.com', token: 'a' }, env, keychain);
    keychain.items.clear();
    await expect(readLogin(env, undefined, new Date(), keychain)).rejects.toMatchObject({
      exitCode: AUTH,
      message:
        'The token for https://wilco.example.com is not in the macOS keychain any more. Run wilco login --url https://wilco.example.com.',
    });
    await expect(readLogin(env)).rejects.toMatchObject({
      exitCode: AUTH,
      message:
        'The token for https://wilco.example.com is in a keychain this computer cannot open. Run wilco login --url https://wilco.example.com.',
    });
  });
});

describe('baseUrl', () => {
  it('reads the address as people paste it', () => {
    expect(baseUrl('wilco.example.com')).toBe('https://wilco.example.com');
    expect(baseUrl('localhost:3000/mcp')).toBe('http://localhost:3000');
    expect(baseUrl('127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(baseUrl('localhost.example.com')).toBe('https://localhost.example.com');
    expect(baseUrl(' https://wilco.example.com/ ')).toBe('https://wilco.example.com');
    expect(baseUrl('https://wilco.example.com/mcp')).toBe('https://wilco.example.com');
    expect(baseUrl('https://wilco.example.com/mcp/oauth')).toBe('https://wilco.example.com');
    expect(baseUrl('https://example.com/wilco/?x=1')).toBe('https://example.com/wilco');
  });

  it('refuses what is no web address', () => {
    expect(() => baseUrl('ftp://wilco.example.com')).toThrow(
      expect.objectContaining({ exitCode: USAGE }),
    );
    expect(() => baseUrl('http://')).toThrow(expect.objectContaining({ exitCode: USAGE }));
    expect(() => baseUrl('https://anna:secret@wilco.example.com')).toThrow(
      'Leave the name and password out of the address: wilco login asks for a token.',
    );
  });

  it('takes http:// only for this computer, unless told otherwise', () => {
    expect(baseUrl('http://localhost:3000')).toBe('http://localhost:3000');
    expect(baseUrl('http://[::1]:3000')).toBe('http://[::1]:3000');
    expect(() => baseUrl('http://wilco.example.com')).toThrow(
      'http://wilco.example.com would send the token unencrypted. Use https://, or if you trust every network between you and wilco, wilco login --insecure (WILCO_ALLOW_HTTP=1 beside WILCO_URL).',
    );
    expect(baseUrl('http://wilco.example.com', true)).toBe('http://wilco.example.com');
  });
});
