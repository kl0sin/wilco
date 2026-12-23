import { randomBytes } from 'node:crypto';
import { access, chmod, lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { AUTH, CliError, usage } from './errors.js';
import { dayOf } from './format.js';
import type { Keychain } from './keychain.js';

// What one wilco address keeps, as gh keeps hosts. `token`: the secret, when it is kept in this file; `keychain`: it is in the system keychain instead. `auth`: "browser" for a sign-in through the browser, which also keeps its client id (so the next sign-in replaces that connection) and when the token ends; "token" for a pasted one. `user` and `scope`: whom the token works as and what it may do, as wilco said at sign-in. `insecure`: wilco login --insecure took an http:// address of another computer.
export type Host = {
  token?: string;
  keychain?: true;
  auth: 'browser' | 'token';
  user?: string;
  scope?: string;
  clientId?: string;
  expiresAt?: string;
  insecure?: true;
};
// The addresses, and the one commands go to unless --url or WILCO_URL says another.
export type Config = { active: string | null; hosts: Record<string, Host> };
// What a command signs in with.
export type Login = Omit<Host, 'token' | 'keychain' | 'auth'> & {
  url: string;
  token: string;
  auth?: Host['auth'];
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

const notSignedIn = () => new CliError('You are not signed in. Run wilco login.', AUTH);
const word = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

// One host as the file has it, with only the keys it knows; null for what is no host.
function hostOf(value: unknown): Host | null {
  if (typeof value !== 'object' || value === null) return null;
  const read = value as Record<string, unknown>;
  const host: Host = { auth: read['auth'] === 'browser' ? 'browser' : 'token' };
  for (const key of ['token', 'user', 'scope', 'clientId', 'expiresAt'] as const) {
    const each = word(read[key]);
    if (each !== undefined) host[key] = each;
  }
  if (read['insecure'] === true) host.insecure = true;
  if (read['keychain'] === true) host.keychain = true;
  return host;
}

export const UNOPENABLE = 'config_unopenable';

// The file, or no addresses when there is none. The first version's file (`{ url, token }`, one address) is read as one host and written back in the new shape, once. A file that cannot be read is an AUTH error; one that cannot be opened (no permission, a folder in its place) says so and how to fix it, and wilco login changes nothing then (forLogin).
export async function readConfig(env: Env = process.env): Promise<Config> {
  const path = configPath(env);
  const broken = () => new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { active: null, hosts: {} };
    throw new CliError(
      code === 'EISDIR'
        ? `${path} is a folder, not a file: move it away, then try again.`
        : code === 'EACCES' || code === 'EPERM'
          ? `${path} cannot be opened for lack of permission: run chmod 600 ${path}, then try again.`
          : `${path} cannot be opened (${code ?? 'unknown error'}): fix or move it, then try again.`,
      AUTH,
      UNOPENABLE,
    );
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw broken();
  }
  if (typeof parsed !== 'object' || parsed === null) throw broken();
  if (typeof parsed['url'] === 'string') {
    const host = hostOf(parsed);
    if (host === null || host.token === undefined) throw broken();
    // The first version took an address with a name and password in it, which baseUrl now refuses.
    let url: string;
    try {
      url = baseUrl(parsed['url'], true);
    } catch {
      throw broken();
    }
    const config = { active: url, hosts: { [url]: host } };
    await writeConfig(config, env);
    return config;
  }
  const hosts: Record<string, Host> = {};
  for (const [url, value] of Object.entries((parsed['hosts'] ?? {}) as object)) {
    const host = hostOf(value);
    if (host === null) throw broken();
    hosts[url] = host;
  }
  const active = word(parsed['active']);
  return { active: active !== undefined && active in hosts ? active : null, hosts };
}

// Writes the file readable by its owner only (0600) in a folder only they can open (0700): a new file, renamed over the old one, so an old file open to all is never written into, and a link at its place is replaced, not followed. With no address left, the file goes.
export async function writeConfig(config: Config, env: Env = process.env): Promise<string> {
  const path = configPath(env);
  if (Object.keys(config.hosts).length === 0) {
    await rm(path, { force: true });
    return path;
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700);
  const fresh = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(fresh, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(fresh, path);
  } catch (error) {
    await rm(fresh, { force: true });
    throw error;
  }
  return path;
}

// The address and the token a command uses. The address is --url (`picked`), else WILCO_URL, else the active one. WILCO_TOKEN is sent to that address instead of what the file keeps; without it, a saved token goes only to the address it was saved for, so an .envrc in a cloned repository that sets WILCO_URL never receives one. Not signed in, a sign-in that has ended, or a file that cannot be read is an AUTH error.
export async function readLogin(
  env: Env = process.env,
  picked?: string,
  now = new Date(),
  keychain: Keychain | null = null,
): Promise<Login> {
  const typed = picked ?? (env['WILCO_URL'] || undefined);
  const fromEnv = env['WILCO_TOKEN'] || undefined;
  // Both from the environment: the file is not read at all, so a broken one does not matter.
  if (typed !== undefined && fromEnv !== undefined) {
    const url = baseUrl(typed, true);
    baseUrl(url, env['WILCO_ALLOW_HTTP'] === '1');
    return { url, token: fromEnv };
  }
  const config = await readConfig(env);
  const address = typed ?? config.active;
  if (address === null) throw notSignedIn();
  const url = baseUrl(address, true);
  const host = config.hosts[url];
  baseUrl(url, env['WILCO_ALLOW_HTTP'] === '1' || host?.insecure === true);
  if (fromEnv !== undefined) return { url, token: fromEnv };
  if (host === undefined)
    throw new CliError(
      picked !== undefined
        ? `You are not signed in to ${url}. Run wilco login --url ${url}.`
        : `WILCO_URL is ${url}, but wilco login keeps no token for it. Set WILCO_TOKEN as well, or run wilco login --url ${url}.`,
      AUTH,
    );
  if (host.expiresAt !== undefined && Date.parse(host.expiresAt) <= now.getTime())
    throw new CliError(
      `Your sign-in to ${url} ended on ${dayOf(host.expiresAt.slice(0, 10), now)}. Run wilco login again.`,
      AUTH,
    );
  const { token, keychain: inKeychain, ...rest } = host;
  if (token === undefined && !inKeychain) throw notSignedIn();
  return { ...rest, url, token: token ?? (await fromKeychain(url, keychain)) };
}

// The token of an address from the system keychain: an AUTH error that says how to sign in again when it cannot be had.
async function fromKeychain(url: string, keychain: Keychain | null): Promise<string> {
  const again = `Run wilco login --url ${url}`;
  if (keychain === null)
    throw new CliError(
      `The token for ${url} is in a keychain this computer cannot open. ${again}.`,
      AUTH,
    );
  let token: string | null;
  try {
    token = await keychain.get(url);
  } catch (error) {
    throw new CliError(
      `${capital(keychain.name)} did not give the token for ${url} (${error instanceof Error ? error.message : String(error)}). ${again}, or add --insecure-storage to keep it in a file.`,
      AUTH,
    );
  }
  if (token === null)
    throw new CliError(`The token for ${url} is not in ${keychain.name} any more. ${again}.`, AUTH);
  return token;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Where saveLogin kept the token: the keychain's name, or the file; `refused` says why the keychain did not take it. `aside`: the file could not be read and is kept there; `lost`: the other addresses it held that could not be read, signed out now.
export type Kept = {
  path: string;
  keychain: string | null;
  refused?: string;
  aside?: string;
  lost?: string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// The file for a sign-in. One that cannot be read is never written over: it is moved aside (config.json.broken, readable by its owner only, as it may hold tokens), and the addresses it holds that can be read are kept. Those that cannot be read (`unread`) are signed out: saveLogin takes their tokens out of the keychain once the new file is written, so it keeps none that no file names; an address is found in a file that is no JSON by its quoted name before a colon. A file that cannot be opened at all is refused, and nothing changes.
async function forLogin(env: Env): Promise<{ config: Config; aside?: string; unread: string[] }> {
  try {
    return { config: await readConfig(env), unread: [] };
  } catch (error) {
    if (!(error instanceof CliError) || error.exitCode !== AUTH || error.code === UNOPENABLE)
      throw error;
  }
  const path = configPath(env);
  const text = await readFile(path, 'utf8').catch(() => '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const kept = isRecord(parsed) && isRecord(parsed['hosts']) ? parsed['hosts'] : null;
  const hosts: Record<string, Host> = {};
  for (const [url, value] of Object.entries(kept ?? {})) {
    const host = hostOf(value);
    if (host !== null) hosts[url] = host;
  }
  const named = kept
    ? Object.keys(kept)
    : [...text.matchAll(/"(https?:\/\/[^"\\\s]+)"\s*:/g)].map((found) => found[1] ?? '');
  const unread = named.filter((url) => !(url in hosts));
  let aside = `${path}.broken`;
  for (
    let n = 2;
    await access(aside).then(
      () => true,
      () => false,
    );
    n++
  )
    aside = `${path}.broken-${n}`;
  await rename(path, aside);
  // A link is moved as a link, and what it points to is left as it is.
  if ((await lstat(aside)).isFile()) await chmod(aside, 0o600).catch(() => undefined);
  const active = isRecord(parsed) ? word(parsed['active']) : undefined;
  return {
    config: { active: active !== undefined && active in hosts ? active : null, hosts },
    aside,
    unread,
  };
}

// Adds the address, or replaces what it kept, and makes it the active one. The token goes to `keychain` when there is one, `inKeychain` is not false (--insecure-storage) and it takes it, else into the file (0600); a token the keychain kept for the address before is removed when the file takes the new one. A file that cannot be read is kept aside (`forLogin`).
export async function saveLogin(
  login: Login,
  env: Env = process.env,
  keychain: Keychain | null = null,
  useKeychain = true,
): Promise<Kept> {
  const { config, aside, unread } = await forLogin(env);
  const { url, token, ...rest } = login;
  const before = config.hosts[url];
  let refused: string | undefined;
  let inKeychain = false;
  if (keychain !== null && useKeychain)
    try {
      await keychain.set(url, token);
      inKeychain = true;
    } catch (error) {
      refused = error instanceof Error ? error.message : String(error);
    }
  if (!inKeychain && before?.keychain) await keychain?.remove(url).catch(() => undefined);
  config.hosts[url] = {
    ...rest,
    auth: login.auth ?? 'token',
    ...(inKeychain ? { keychain: true } : { token }),
  };
  config.active = url;
  const path = await writeConfig(config, env);
  // Only now: had the move or the write failed, the old file would still name them.
  for (const each of unread)
    if (each !== url || !inKeychain) await keychain?.remove(each).catch(() => undefined);
  return {
    path,
    keychain: inKeychain ? (keychain?.name ?? null) : null,
    ...(refused === undefined ? {} : { refused }),
    ...(aside === undefined ? {} : { aside, lost: unread.filter((each) => each !== url) }),
  };
}

// Forgets an address (the active one when none is given): the active one is then the first left, or none. Answers the address forgotten, or null when it was not kept, and the active one after.
export async function removeHost(
  picked: string | undefined,
  env: Env = process.env,
  keychain: Keychain | null = null,
): Promise<{ removed: string | null; active: string | null }> {
  const config = await readConfig(env);
  const url = picked === undefined ? config.active : baseUrl(picked, true);
  if (url === null || !(url in config.hosts)) return { removed: null, active: config.active };
  if (config.hosts[url]?.keychain) await keychain?.remove(url).catch(() => undefined);
  delete config.hosts[url];
  if (config.active === url) config.active = Object.keys(config.hosts)[0] ?? null;
  await writeConfig(config, env);
  return { removed: url, active: config.active };
}

// Makes a kept address the active one; answers what it keeps.
export async function switchHost(picked: string, env: Env = process.env): Promise<[string, Host]> {
  const config = await readConfig(env);
  const url = baseUrl(picked, true);
  const host = config.hosts[url];
  if (host === undefined)
    throw new CliError(`You are not signed in to ${url}. Run wilco login --url ${url}.`, AUTH);
  config.active = url;
  await writeConfig(config, env);
  return [url, host];
}

// Keeps `clientId` as the browser client of a kept address, or drops it (undefined), so its next sign-in registers anew.
export async function keepClient(
  url: string,
  clientId: string | undefined,
  env: Env = process.env,
): Promise<void> {
  const config = await readConfig(env);
  const host = config.hosts[url];
  if (host === undefined || host.clientId === clientId) return;
  if (clientId === undefined) delete host.clientId;
  else host.clientId = clientId;
  await writeConfig(config, env);
}
