import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { AUTH, CliError, usage } from './errors.js';

export type Login = { url: string; token: string };
type Env = Record<string, string | undefined>;

// $XDG_CONFIG_HOME/wilco/config.json, ~/.config/wilco/config.json without it.
export function configPath(env: Env = process.env): string {
  return join(env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'wilco', 'config.json');
}

// wilco's address as the person gives it: https:// when no scheme is given (http:// for this computer, where wilco runs without TLS), without a trailing slash, and without /mcp or /mcp/oauth when the assistant's address was pasted.
export function baseUrl(input: string): string {
  const typed = input.trim();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(typed);
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `${local ? 'http' : 'https'}://${typed}`,
    );
  } catch {
    throw usage(`"${typed}" is not an address. Give it as https://wilco.example.com.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw usage(`"${typed}" is not an address. Give it as https://wilco.example.com.`);
  url.search = '';
  url.hash = '';
  return url.href.replace(/\/+$/, '').replace(/\/mcp(\/oauth)?$/, '');
}

// The address and the token: WILCO_URL and WILCO_TOKEN override the file, each on its own. Not signed in, or a file that cannot be read, is an AUTH error.
export async function readLogin(env: Env = process.env): Promise<Login> {
  const path = configPath(env);
  let saved: Partial<Login> = {};
  if (!(env['WILCO_URL'] && env['WILCO_TOKEN'])) {
    let text: string | null = null;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        throw new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
    }
    if (text !== null) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const { url, token } = (parsed ?? {}) as Record<string, unknown>;
      if (typeof url !== 'string' || typeof token !== 'string')
        throw new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
      saved = { url, token };
    }
  }
  const url = env['WILCO_URL'] || saved.url;
  const token = env['WILCO_TOKEN'] || saved.token;
  if (!url || !token) throw new CliError('You are not signed in. Run wilco login.', AUTH);
  return { url: baseUrl(url), token };
}

// Writes the file readable by its owner only (0600) in a folder only they can open (0700). Modes are set again after writing: a file or folder that was already there keeps its old mode otherwise.
export async function saveLogin(login: Login, env: Env = process.env): Promise<string> {
  const path = configPath(env);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700);
  await writeFile(path, `${JSON.stringify(login, null, 2)}\n`, { mode: 0o600 });
  await chmod(path, 0o600);
  return path;
}

// Removes the file; false when there was none.
export async function removeLogin(env: Env = process.env): Promise<boolean> {
  const path = configPath(env);
  try {
    await rm(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}
