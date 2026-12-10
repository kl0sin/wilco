import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { AUTH, CliError, usage } from './errors.js';
import { dayOf } from './format.js';

// What one wilco address keeps, as gh keeps hosts. `token`: the secret, kept in this file. `auth`: "browser" for a sign-in through the browser, which also keeps its client id (so the next sign-in replaces that connection) and when the token ends; "token" for a pasted one. `user` and `scope`: whom the token works as and what it may do, as wilco said at sign-in. `insecure`: wilco login --insecure took an http:// address of another computer.
export type Host = {
  token?: string;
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
export type Login = Omit<Host, 'token' | 'auth'> & {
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
  return host;
}

// The file, or no addresses when there is none. The first version's file (`{ url, token }`, one address) is read as one host and written back in the new shape, once. A file that cannot be read is an AUTH error.
export async function readConfig(env: Env = process.env): Promise<Config> {
  const path = configPath(env);
  const broken = () => new CliError(`${path} cannot be read. Run wilco login again.`, AUTH);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { active: null, hosts: {} };
    throw broken();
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
    if (host?.token === undefined) throw broken();
    const url = baseUrl(parsed['url'], true);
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
  const { token, ...rest } = host;
  if (token === undefined) throw notSignedIn();
  return { ...rest, url, token };
}

// Adds the address, or replaces what it kept, and makes it the active one. Answers the file's path.
export async function saveLogin(login: Login, env: Env = process.env): Promise<string> {
  const config = await readConfig(env).catch(() => ({ active: null, hosts: {} }) as Config);
  const { url, ...host } = login;
  config.hosts[url] = { ...host, auth: login.auth ?? 'token' };
  config.active = url;
  return writeConfig(config, env);
}

// Forgets an address (the active one when none is given): the active one is then the first left, or none. Answers the address forgotten, or null when it was not kept, and the active one after.
export async function removeHost(
  picked: string | undefined,
  env: Env = process.env,
): Promise<{ removed: string | null; active: string | null }> {
  const config = await readConfig(env);
  const url = picked === undefined ? config.active : baseUrl(picked, true);
  if (url === null || !(url in config.hosts)) return { removed: null, active: config.active };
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

// Drops the client id kept for an address, so its next sign-in registers anew.
export async function forgetClient(url: string, env: Env = process.env): Promise<void> {
  const config = await readConfig(env);
  const host = config.hosts[url];
  if (host?.clientId === undefined) return;
  delete host.clientId;
  await writeConfig(config, env);
}
