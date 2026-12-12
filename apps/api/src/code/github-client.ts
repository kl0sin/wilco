import { createSign } from 'node:crypto';
import { z } from 'zod';
import { apiError } from '../http/api-error.js';

// wilco's only calls to GitHub (design, "Security"): the manifest's conversion, an installation token from a JWT signed RS256 with the App's key, the installation's repositories, and the App webhook's recent deliveries for Organisation › GitHub's health (`hookDeliveries`, which answers a state instead of throwing). Each with a 10 s timeout; any other failure answers 502 and never quotes GitHub's answer or a secret.
const TIMEOUT_MS = 10_000;
const HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const CODE = /^[A-Za-z0-9_-]{1,200}$/;

const unreachable = () =>
  apiError(502, 'github_unreachable', 'GitHub did not answer as expected. Try again.');

async function call<T>(
  schema: z.ZodType<T>,
  url: string,
  init: { method?: string; headers?: Record<string, string> } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { ...HEADERS, 'User-Agent': 'wilco', ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw unreachable();
  }
  if (!response.ok) throw unreachable();
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unreachable();
  return parsed.data;
}

export const conversionSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string().min(1).max(100),
  client_id: z.string().min(1).max(200),
  client_secret: z.string().min(1),
  webhook_secret: z.string().min(1),
  pem: z.string().min(1),
  // A person or an organisation; anything else GitHub may add is not known.
  owner: z.object({
    login: z.string().max(100),
    type: z.enum(['User', 'Organization']).nullish().catch(null),
  }),
});
export type Conversion = z.infer<typeof conversionSchema>;

/** `POST /app-manifests/{code}/conversions`: the App GitHub made from the manifest, with its key and secrets. */
export function convertManifest(apiUrl: string, code: string): Promise<Conversion> {
  if (!CODE.test(code)) return Promise.reject(unreachable());
  return call(conversionSchema, `${apiUrl}/app-manifests/${code}/conversions`, { method: 'POST' });
}

const base64url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** The App's JWT, valid ten minutes (issued a minute early, as GitHub advises for clock drift). */
export function appJwt(appId: string, pem: string, now = Math.floor(Date.now() / 1000)): string {
  const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({ iat: now - 60, exp: now + 540, iss: appId })}`;
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(pem, 'base64url')}`;
}

const repositoriesSchema = z.object({
  repositories: z.array(
    z.object({
      id: z.number().int().positive(),
      full_name: z.string().max(200),
      default_branch: z.string().max(255).nullish(),
      owner: z.object({ login: z.string().max(100) }),
    }),
  ),
});
export type InstalledRepository = z.infer<typeof repositoriesSchema>['repositories'][number];

// ponytail: the first ten pages (1,000 repositories); follow `Link` past that if an installation ever holds more.
const PAGES = 10;

/** An installation's repositories, through a token the App's JWT mints for it. */
export async function installedRepositories(
  apiUrl: string,
  appId: string,
  pem: string,
  installationId: string,
): Promise<InstalledRepository[]> {
  const { token } = await call(
    z.object({ token: z.string().min(1) }),
    `${apiUrl}/app/installations/${installationId}/access_tokens`,
    { method: 'POST', headers: { Authorization: `Bearer ${appJwt(appId, pem)}` } },
  );
  const found: InstalledRepository[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const { repositories } = await call(
      repositoriesSchema,
      `${apiUrl}/installation/repositories?per_page=100&page=${page}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    found.push(...repositories);
    if (repositories.length < 100) break;
  }
  return found;
}

const deliverySchema = z.object({
  id: z.number().int(),
  guid: z.string().max(100),
  delivered_at: z.coerce.date(),
  redelivery: z.boolean(),
  // GitHub's words, cut to 500 characters rather than lose the delivery.
  status: z.string().transform((words) => words.slice(0, 500)),
  status_code: z.number().int(),
  event: z.string().max(100),
  action: z.string().max(100).nullish(),
});
export type HookDelivery = z.infer<typeof deliverySchema>;

/** `GET /app/hook/deliveries` with the App's JWT: the App webhook's last 30 deliveries as GitHub saw them, or why not. `refused` when GitHub says no to the token (401, 403, 404); `unreachable` for no answer within the timeout, any other status, a body that is not a list, or a list none of whose entries can be read. A status over 500 characters is cut to 500; an entry that cannot be read (no status code, no time) is left out and the rest kept. Never throws. */
export async function hookDeliveries(
  apiUrl: string,
  jwt: string,
): Promise<HookDelivery[] | 'unreachable' | 'refused'> {
  try {
    const response = await fetch(`${apiUrl}/app/hook/deliveries?per_page=30`, {
      headers: { ...HEADERS, 'User-Agent': 'wilco', Authorization: `Bearer ${jwt}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if ([401, 403, 404].includes(response.status)) return 'refused';
    if (!response.ok) return 'unreachable';
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return 'unreachable';
    const read = body.flatMap((entry) => {
      const parsed = deliverySchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
    return body.length && !read.length ? 'unreachable' : read;
  } catch {
    return 'unreachable';
  }
}

/** The newest delivery that failed (not 2xx) and was not delivered with success since: a later 2xx of the same GUID (a redelivery that went through) takes it off. `deliveries` newest first. */
export function lastFailed<T extends { guid: string; ok: boolean }>(
  deliveries: readonly T[],
): T | null {
  const through = new Set<string>();
  for (const d of deliveries) {
    if (d.ok) through.add(d.guid);
    else if (!through.has(d.guid)) return d;
  }
  return null;
}
