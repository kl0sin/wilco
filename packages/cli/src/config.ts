import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { AUTH, CliError, usage } from './errors.js';
import { dayOf } from './format.js';

// insecure: wilco login --insecure took an http:// address of another computer. auth: "browser" for a sign-in through the browser, which also keeps its client id (so the next sign-in replaces that connection), its scope and when the token ends; a pasted token has none of them.
export type Login = {
  url: string;
  token: string;
  insecure?: true;
  auth?: 'browser';
  clientId?: string;
  scope?: string;
  expiresAt?: string;
};
type Env = Record<string, string | undefined>;

// $XDG_CONFIG_HOME/wilco/config.json, ~/.config/wilco/config.json without it.
export function configPath(env: Env = process.env): string {
  return join(env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'wilco', 'config.json');
}

// wilco's address as the person gives it: https:// when no scheme is given (http:// for this computer, where wilco runs without TLS), without a trailing slash, and without /mcp or /mcp/oauth when the assistant's address was pasted. http:// to another computer would send the token in clear, so it needs `insecure`.
export function baseUrl(input: string, insecure = false): string {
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
  if (url.username !== '' || url.password !== '')
    throw usage('Leave the name and password out of the address: wilco login asks for a token.');
  url.search = '';
  url.hash = '';
  const base = url.href.replace(/\/+$/, '').replace(/\/mcp(\/oauth)?$/, '');
  if (url.protocol === 'http:' && !insecure && !LOCAL.has(url.hostname))
    throw usage(
      `${base} would send the token unencrypted. Use https://, or if you trust every network between you and wilco, wilco login --insecure (WILCO_ALLOW_HTTP=1 beside WILCO_URL).`,
    );
  return base;
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

// What wilco login kept, or null when it kept nothing. A file that cannot be read is an AUTH error.
export async function readSaved(env: Env = process.env): Promise<Login | null> {
  const path = configPath(env);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const { url, token, insecure, auth, clientId, scope, expiresAt } = (parsed ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof url !== 'string' || typeof token !== 'string')
    throw new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
  const word = (value: unknown) => (typeof value === 'string' ? value : undefined);
  return Object.fromEntries(
    Object.entries({
      url,
      token,
      insecure: insecure === true ? true : undefined,
      auth: auth === 'browser' ? auth : undefined,
      clientId: word(clientId),
      scope: word(scope),
      expiresAt: word(expiresAt),
    }).filter(([, value]) => value !== undefined),
  ) as Login;
}

// The address and the token. WILCO_TOKEN overrides the file (with WILCO_URL, or the saved address); WILCO_URL alone takes the saved token only when it is the saved address, so an address set by a cloned repository's .envrc never receives it. Not signed in, a sign-in that has ended, or a file that cannot be read is an AUTH error.
export async function readLogin(env: Env = process.env, now = new Date()): Promise<Login> {
  const saved = env['WILCO_URL'] && env['WILCO_TOKEN'] ? null : await readSaved(env);
  const typed = env['WILCO_URL'] || saved?.url;
  if (!typed) throw new CliError('You are not signed in. Run wilco login.', AUTH);
  const url = baseUrl(typed, true);
  const same = saved !== null && url === baseUrl(saved.url, true);
  const insecure = env['WILCO_ALLOW_HTTP'] === '1' || (same && saved?.insecure === true);
  baseUrl(url, insecure);
  if (env['WILCO_TOKEN']) return { url, token: env['WILCO_TOKEN'] };
  if (saved === null) throw new CliError('You are not signed in. Run wilco login.', AUTH);
  if (!same)
    throw new CliError(
      `WILCO_URL is ${url}, but the token wilco login keeps is for ${saved.url}. Set WILCO_TOKEN as well, or run wilco login --url ${url}.`,
      AUTH,
    );
  if (saved.expiresAt !== undefined && Date.parse(saved.expiresAt) <= now.getTime())
    throw new CliError(
      `Your sign-in to ${url} ended on ${dayOf(saved.expiresAt.slice(0, 10), now)}. Run wilco login again.`,
      AUTH,
    );
  return { ...saved, url };
}

// Writes the file readable by its owner only (0600) in a folder only they can open (0700): a new file, renamed over the old one, so an old file open to all is never written into, and a link at its place is replaced, not followed.
export async function saveLogin(login: Login, env: Env = process.env): Promise<string> {
  const path = configPath(env);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700);
  const fresh = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(fresh, `${JSON.stringify(login, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(fresh, path);
  } catch (error) {
    await rm(fresh, { force: true });
    throw error;
  }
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
