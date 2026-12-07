import { createSign } from 'node:crypto';
import { z } from 'zod';
import { apiError } from '../http/api-error.js';

// wilco's only calls to GitHub (design, "Security"): the manifest's conversion, an installation token from a JWT signed RS256 with the App's key, and the installation's repositories. Each with a 10 s timeout; a failure answers 502 and never quotes GitHub's answer or a secret.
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
