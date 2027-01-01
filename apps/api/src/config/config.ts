import { statSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, resolve } from 'node:path';
import { isLoopbackHost } from '@wilco/contracts';
import { z } from 'zod';
import type { ClientDocumentNet } from '../oauth/client-document.js';

export const CONFIG: unique symbol = Symbol('CONFIG');

export type Config = {
  databaseUrl: string;
  // The API's pool: how many connections it opens at most, and how long one statement may run before PostgreSQL ends it.
  database: { poolSize: number; statementTimeoutMs: number };
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  webDist: string | undefined;
  baseUrl: string;
  authSecret: string;
  allowedEmailDomains: string[];
  ownerEmail: string;
  google: { clientId: string; clientSecret: string } | undefined;
  devSignIn: boolean;
  // The team signs in with a link by email too (EMAIL_SIGN_IN, email sign-in design). Its own switch, never on by `mail` alone: an install with Customer Service has mail already, and an upgrade must not open a second way in for its team.
  emailSignIn: boolean;
  // The install is reachable from the internet, so Claude's servers can connect to it (Claude Desktop and claude.ai connectors, "Add to Claude"). Only the owner knows this: an https address behind a VPN looks the same.
  public: boolean;
  // Clients may name themselves by a Client ID Metadata Document (CIMD), which wilco fetches from the internet (MCP sign-in design, "CIMD"). WILCO_MCP_CIMD, or WILCO_PUBLIC when it is not set: an install on a company network often has no way out, and a client that is told CIMD works does not fall back to registering.
  clientDocuments: boolean;
  // Pictures in descriptions and comments load from any https host (WILCO_REMOTE_IMAGES): each reader's browser then asks that host, which learns who read and when. Off by default, where such a picture shows as a link.
  remoteImages: boolean;
  // The version this build is, from WILCO_VERSION, which the published image sets to its release (0.1.1) or to main; `dev` everywhere else (update notice design).
  version: string;
  // wilco asks GitHub once a day for its newer releases (update notice design). WILCO_UPDATE_CHECK, on unless set to false: an install that pulls its image from GHCR can reach the internet, and one that cannot only logs one warning a day.
  updateCheck: boolean;
  // WILCO_IMAGE, as Compose hands it on, names a full version (`ghcr.io/kl0sin/wilco:0.1.1`): the update notice then says to change the tag, since a pull gets nothing new (update notice design).
  imagePinned: boolean | undefined;
  // Test hook, never read from the environment: an e2e test's own network for fetching client documents (a local document server). Refused with NODE_ENV=production (oauth.service.ts).
  clientDocumentNet?: ClientDocumentNet;
  trustedProxies: false | number | string[];
  // Where GitHub is (code and releases design, "Security"): read only when a connection is made, then kept on it. Tests point both at a local stub.
  github: { url: string; apiUrl: string };
  // Where the files of attachments are kept, how large one may be and how much free space an upload must leave there (attachments design, "Volume and backups"): the directory absolute, the sizes in bytes.
  attachments: { dir: string; maxBytes: number; minFreeBytes: number };
  // Email for Customer Service (Customer Service design, "Email"): an SMTP address and the From of every mail, both or neither. Without it a project cannot switch Customer Service on. `log:` (development only) sends nothing and logs each mail whole: its kind, recipient, subject and text, sign-in links included, so such a log is never shared.
  mail: { smtpUrl: string; from: string } | undefined;
};

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const portError = 'must be an integer from 1 to 65535';
const maxMbError = 'must be a whole number of MB from 1 to 1024';
const poolError = 'must be a whole number from 1 to 100';
const timeoutError = 'must be a whole number of seconds from 1 to 3600';
const minFreeError = 'must be a whole number of MB from 0 to 1000000000';
const required = { error: 'is required' };

// Better Auth's public default, which signs nothing anyone could not forge.
const BETTER_AUTH_DEFAULT_SECRET = 'better-auth-secret-12345678901234567890';

// Every secret this repository publishes as an example (docker-compose.yml, docs/self-host/, the test environment): public, so refused in production. A unit test keeps this list in step with those files.
export const EXAMPLE_SECRETS: ReadonlySet<string> = new Set([
  'dev-only-secret-change-me-dev-only-secret',
  'test-only-secret-test-only-secret-0001',
  'test-client-secret',
  'GOCSPX-example',
  'wilco_app',
  'wilco_migrator',
  'postgres',
  'hunter2',
]);

// The password of a database URL as the server receives it: percent-decoded, or as written when it does not decode.
export function databasePassword(url: string | undefined): string {
  const password = URL.parse(url ?? '')?.password ?? '';
  try {
    return decodeURIComponent(password);
  } catch {
    return password;
  }
}

function baseUrlValid(value: string): boolean {
  const url = URL.parse(value);
  return (
    url !== null &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    !value.includes('?') &&
    !value.includes('#')
  );
}

// An http or https address with no user, password, query or fragment, kept without its trailing slash.
const githubUrl = (fallback: string) =>
  z
    .string()
    .refine((value) => {
      const url = URL.parse(value);
      return (
        url !== null &&
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.username === '' &&
        url.password === '' &&
        !value.includes('?') &&
        !value.includes('#')
      );
    }, 'must be an http or https address, with no user, password, query or fragment')
    .transform((value) => value.replace(/\/+$/, ''))
    .default(fallback);

const domainList = (value: string): string[] =>
  value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== '');

function proxyEntryValid(entry: string): boolean {
  if (['loopback', 'linklocal', 'uniquelocal'].includes(entry) || isIP(entry) !== 0) return true;
  const [address = '', prefix = '', ...rest] = entry.split('/');
  const family = isIP(address);
  return (
    rest.length === 0 &&
    family !== 0 &&
    /^\d{1,3}$/.test(prefix) &&
    Number(prefix) <= (family === 4 ? 32 : 128)
  );
}

const hopCount = (value: string): boolean => /^\d+$/.test(value);
const proxyList = (value: string): string[] => value.split(',').map((entry) => entry.trim());

// Every message is written here so that no zod default can echo a received value.
const schema = z.object({
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^postgres(ql)?:\/\//, 'must start with postgres:// or postgresql://'),
  DATABASE_POOL_SIZE: z.coerce
    .number({ error: poolError })
    .int(poolError)
    .min(1, poolError)
    .max(100, poolError)
    .default(10),
  DATABASE_STATEMENT_TIMEOUT_SECONDS: z.coerce
    .number({ error: timeoutError })
    .int(timeoutError)
    .min(1, timeoutError)
    .max(3600, timeoutError)
    .default(15),
  PORT: z.coerce
    .number({ error: portError })
    .int(portError)
    .min(1, portError)
    .max(65535, portError)
    .default(3000),
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      error: 'must be development, test or production',
    })
    .default('development'),
  WEB_DIST: z
    .string({ error: 'must be a path' })
    .refine(
      (path) => statSync(join(path, 'index.html'), { throwIfNoEntry: false })?.isFile() === true,
      'must be a directory that contains index.html',
    )
    .optional(),
  WILCO_BASE_URL: z
    .string(required)
    .refine(
      baseUrlValid,
      'must be an http or https origin, with no user, password, path, query or fragment',
    )
    .transform((value) => new URL(value).origin),
  BETTER_AUTH_SECRET: z
    .string(required)
    .min(32, 'must be at least 32 characters long')
    .refine((value) => value !== BETTER_AUTH_DEFAULT_SECRET, "must not be Better Auth's default"),
  // Optional: unset or blank lets no domain in, only invitations and OWNER_EMAIL (sign-in invitations design).
  ALLOWED_EMAIL_DOMAINS: z
    .string()
    .optional()
    .refine(
      (value) =>
        value === undefined ||
        value.trim() === '' ||
        (domainList(value).length > 0 &&
          domainList(value).every((domain) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain))),
      'must be a comma-separated list of domains, such as example.com',
    )
    .transform((value) => domainList(value ?? '')),
  // Plain ASCII first: the address key (auth/domain-rule.ts) matches nothing else, and with no domains set an owner nobody can match would leave nobody to invite anyone.
  OWNER_EMAIL: z
    .string(required)
    .refine((value) => /^[\x21-\x7e]+$/.test(value.trim()), 'must be a plain ASCII address')
    .pipe(z.email('must be an email address'))
    .transform((value) => value.toLowerCase()),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  DEV_SIGN_IN: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default('false')
    .transform((value) => value === 'true'),
  EMAIL_SIGN_IN: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default('false')
    .transform((value) => value === 'true'),
  WILCO_PUBLIC: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default('false')
    .transform((value) => value === 'true'),
  WILCO_MCP_CIMD: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .transform((value) => value === 'true')
    .optional(),
  WILCO_REMOTE_IMAGES: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default('false')
    .transform((value) => value === 'true'),
  WILCO_VERSION: z.string().default('dev'),
  WILCO_IMAGE: z.string().optional(),
  WILCO_UPDATE_CHECK: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .transform((value) => value === 'true')
    .optional(),
  TRUSTED_PROXIES: z
    .string()
    .refine(
      (value) => hopCount(value) || proxyList(value).every(proxyEntryValid),
      'must be a hop count or a comma-separated list of loopback, linklocal, uniquelocal, addresses and address ranges',
    )
    .transform((value) => (hopCount(value) ? Number(value) : proxyList(value)))
    .optional(),
  GITHUB_URL: githubUrl('https://github.com'),
  GITHUB_API_URL: githubUrl('https://api.github.com'),
  ATTACHMENT_MAX_MB: z.coerce
    .number({ error: maxMbError })
    .int(maxMbError)
    .min(1, maxMbError)
    .max(1024, maxMbError)
    .default(25),
  ATTACHMENTS_MIN_FREE_MB: z.coerce
    .number({ error: minFreeError })
    .int(minFreeError)
    .min(0, minFreeError)
    .max(1_000_000_000, minFreeError)
    .default(1024),
  // Created at start (main.ts), relative to the API's working directory outside the image.
  ATTACHMENTS_DIR: z
    .string()
    .default('.data/attachments')
    .transform((path) => resolve(path)),
  SMTP_URL: z
    .string()
    .refine(
      (value) => value === 'log:' || /^smtps?:\/\/[^\s]+$/.test(value),
      'must start with smtp:// or smtps://, or be log: in development',
    )
    .optional(),
  MAIL_FROM: z
    .string()
    .refine(
      (value) => /^(?:[^<>@\r\n]*<[^<>\s@]+@[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+)$/.test(value.trim()),
      'must be an address, such as Support <support@example.com>',
    )
    .transform((value) => value.trim())
    .optional(),
  // The migration role's credentials stay with the migrate command.
  MIGRATION_DATABASE_URL: z.undefined({ error: 'must not be set for the API process' }).optional(),
  // Better Auth reads these on its own, past the settings: the first replaces the secret, the second adds trusted origins, the third lets telemetry send.
  BETTER_AUTH_SECRETS: z.undefined({ error: 'must not be set' }).optional(),
  BETTER_AUTH_TRUSTED_ORIGINS: z.undefined({ error: 'must not be set' }).optional(),
  BETTER_AUTH_TELEMETRY_ENDPOINT: z.undefined({ error: 'must not be set' }).optional(),
});

// Whether WILCO_IMAGE names a full version (`…:0.1.1`, also with a digest after it): a pull then gets nothing new. Unknown (undefined) when it is not set (0.1.0's compose.yml does not hand it on) or is a bare digest, which names no version to change.
function pinnedImage(image: string | undefined): boolean | undefined {
  if (!image) return undefined;
  const [named = '', digest] = image.split('@');
  if (/:\d+\.\d+\.\d+$/.test(named)) return true;
  return digest === undefined ? false : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // An empty value counts as unset, so a blank compose or shell variable gets the default.
  const raw = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = schema.safeParse(raw);
  const lines = new Map<PropertyKey, string>();
  const add = (name: PropertyKey, message: string): void => {
    if (!lines.has(name)) lines.set(name, `${String(name)}: ${message}`);
  };
  for (const issue of result.error?.issues ?? [])
    add(issue.path[0] ?? 'environment', issue.message);

  // Rules that span variables read the raw strings, so they are reported even when another variable is wrong.
  const production = raw.NODE_ENV === 'production';
  if (production && raw.DEV_SIGN_IN === 'true') {
    add('DEV_SIGN_IN', 'must not be true when NODE_ENV=production');
  }
  if (production && raw.WILCO_BASE_URL && URL.parse(raw.WILCO_BASE_URL)?.protocol !== 'https:') {
    add('WILCO_BASE_URL', 'must use https when NODE_ENV=production');
  }
  // Any address but plain http on this computer marks a real host, which others can reach: nobody may sign in there by typing an address, and no published secret is taken there.
  const base = URL.parse(raw.WILCO_BASE_URL ?? '');
  const thisComputer = base?.protocol === 'http:' && isLoopbackHost(base.hostname);
  if (raw.DEV_SIGN_IN === 'true' && raw.WILCO_BASE_URL && !thisComputer) {
    add(
      'DEV_SIGN_IN',
      'must not be true unless WILCO_BASE_URL is http on localhost, 127.0.0.1 or [::1]',
    );
  }
  // The test suites start real hosts with the test settings; the API process itself refuses NODE_ENV=test (main.ts).
  if (production || (!thisComputer && raw.NODE_ENV !== 'test')) {
    const where =
      'when NODE_ENV=production or WILCO_BASE_URL is not http on localhost, 127.0.0.1 or [::1]';
    const example = `must not be an example value from this repository ${where}`;
    if (EXAMPLE_SECRETS.has(raw.BETTER_AUTH_SECRET ?? '')) add('BETTER_AUTH_SECRET', example);
    if (EXAMPLE_SECRETS.has(raw.GOOGLE_CLIENT_SECRET ?? '')) add('GOOGLE_CLIENT_SECRET', example);
    if (EXAMPLE_SECRETS.has(databasePassword(raw.DATABASE_URL))) {
      add('DATABASE_URL', `must not use an example password from this repository ${where}`);
    }
  }
  if (raw.GOOGLE_CLIENT_ID && !raw.GOOGLE_CLIENT_SECRET) {
    add('GOOGLE_CLIENT_SECRET', 'is required when GOOGLE_CLIENT_ID is set');
  }
  if (raw.GOOGLE_CLIENT_SECRET && !raw.GOOGLE_CLIENT_ID) {
    add('GOOGLE_CLIENT_ID', 'is required when GOOGLE_CLIENT_SECRET is set');
  }
  if (
    raw.DEV_SIGN_IN !== 'true' &&
    raw.EMAIL_SIGN_IN !== 'true' &&
    !(raw.GOOGLE_CLIENT_ID && raw.GOOGLE_CLIENT_SECRET)
  ) {
    add(
      'DEV_SIGN_IN',
      'no sign-in method is on: set EMAIL_SIGN_IN=true with SMTP_URL and MAIL_FROM, both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or DEV_SIGN_IN=true',
    );
  }
  if (raw.SMTP_URL && !raw.MAIL_FROM) add('MAIL_FROM', 'is required when SMTP_URL is set');
  if (raw.MAIL_FROM && !raw.SMTP_URL) add('SMTP_URL', 'is required when MAIL_FROM is set');
  if (raw.EMAIL_SIGN_IN === 'true' && !(raw.SMTP_URL && raw.MAIL_FROM))
    add('EMAIL_SIGN_IN', 'needs SMTP_URL and MAIL_FROM');
  // With a link the address's own domain counts, and these give anyone an address. ponytail: the two that wilco knows by name; the page on sign-in says never to list any public mail domain.
  if (
    raw.EMAIL_SIGN_IN === 'true' &&
    domainList(raw.ALLOWED_EMAIL_DOMAINS ?? '').some((domain) =>
      ['gmail.com', 'googlemail.com'].includes(domain),
    )
  )
    add(
      'ALLOWED_EMAIL_DOMAINS',
      'must not list gmail.com or googlemail.com while EMAIL_SIGN_IN=true: anyone can get an address there, and would get in',
    );
  if (raw.SMTP_URL === 'log:' && raw.DEV_SIGN_IN !== 'true')
    add('SMTP_URL', 'must not be log: unless DEV_SIGN_IN=true');
  // Only when domains are set: without them, OWNER_EMAIL is any address.
  if (raw.OWNER_EMAIL && raw.ALLOWED_EMAIL_DOMAINS?.trim()) {
    const domain = raw.OWNER_EMAIL.slice(raw.OWNER_EMAIL.lastIndexOf('@') + 1).toLowerCase();
    if (!domainList(raw.ALLOWED_EMAIL_DOMAINS).includes(domain)) {
      add('OWNER_EMAIL', 'must have a domain listed in ALLOWED_EMAIL_DOMAINS');
    }
  }

  if (!result.success || lines.size > 0) throw new ConfigError([...lines.values()].join('\n'));
  const data = result.data;
  return {
    databaseUrl: data.DATABASE_URL,
    database: {
      poolSize: data.DATABASE_POOL_SIZE,
      statementTimeoutMs: data.DATABASE_STATEMENT_TIMEOUT_SECONDS * 1000,
    },
    port: data.PORT,
    nodeEnv: data.NODE_ENV,
    webDist: data.WEB_DIST,
    baseUrl: data.WILCO_BASE_URL,
    authSecret: data.BETTER_AUTH_SECRET,
    allowedEmailDomains: data.ALLOWED_EMAIL_DOMAINS,
    ownerEmail: data.OWNER_EMAIL,
    google:
      data.GOOGLE_CLIENT_ID && data.GOOGLE_CLIENT_SECRET
        ? { clientId: data.GOOGLE_CLIENT_ID, clientSecret: data.GOOGLE_CLIENT_SECRET }
        : undefined,
    devSignIn: data.DEV_SIGN_IN,
    emailSignIn: data.EMAIL_SIGN_IN,
    public: data.WILCO_PUBLIC,
    clientDocuments: data.WILCO_MCP_CIMD ?? data.WILCO_PUBLIC,
    remoteImages: data.WILCO_REMOTE_IMAGES,
    version: data.WILCO_VERSION,
    updateCheck: data.WILCO_UPDATE_CHECK ?? true,
    imagePinned: pinnedImage(data.WILCO_IMAGE),
    trustedProxies: data.TRUSTED_PROXIES ?? false,
    github: { url: data.GITHUB_URL, apiUrl: data.GITHUB_API_URL },
    attachments: {
      dir: data.ATTACHMENTS_DIR,
      maxBytes: data.ATTACHMENT_MAX_MB * 1024 * 1024,
      minFreeBytes: data.ATTACHMENTS_MIN_FREE_MB * 1024 * 1024,
    },
    mail:
      data.SMTP_URL && data.MAIL_FROM
        ? { smtpUrl: data.SMTP_URL, from: data.MAIL_FROM }
        : undefined,
  };
}
