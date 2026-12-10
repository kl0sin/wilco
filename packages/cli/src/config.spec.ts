import { mkdtempSync, statSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseUrl, configPath, readLogin, removeLogin, saveLogin } from './config.js';
import { AUTH, USAGE } from './errors.js';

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
    const path = await saveLogin({ url: 'https://wilco.example.com', token: 'wl_secret' }, env);
    expect(mode(path)).toBe(0o600);
    expect(mode(join(env.XDG_CONFIG_HOME, 'wilco'))).toBe(0o700);
    expect(await readLogin(env)).toEqual({
      url: 'https://wilco.example.com',
      token: 'wl_secret',
    });
  });

  it('takes WILCO_URL and WILCO_TOKEN over the file, each on its own', async () => {
    const env = home();
    await saveLogin({ url: 'https://wilco.example.com', token: 'saved' }, env);
    expect(await readLogin({ ...env, WILCO_TOKEN: 'from-env' })).toEqual({
      url: 'https://wilco.example.com',
      token: 'from-env',
    });
    expect(await readLogin({ ...env, WILCO_URL: 'http://localhost:3000/' })).toEqual({
      url: 'http://localhost:3000',
      token: 'saved',
    });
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

  it('is removed by logout, and logout without it says so', async () => {
    const env = home();
    await saveLogin({ url: 'https://wilco.example.com', token: 't' }, env);
    expect(await removeLogin(env)).toBe(true);
    expect(await removeLogin(env)).toBe(false);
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
  });
});
