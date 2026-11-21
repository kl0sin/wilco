import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROJECT_KEY } from '@wilco/contracts';
import * as z from 'zod';
import {
  type ChangelogPage,
  changelogPageSchema,
  type JiraHistory,
  type JiraIssue,
  type SearchPage,
  searchPageSchema,
} from './jira-types.js';

// A refusal or a stop the operator must read: one line, never a secret, an email or a header.
export class ImportRefused extends Error {
  override name = 'ImportRefused';
}

export type Credentials = { email: string; token: string };
export type FetchSummary = { issues: number; requests: number };
export type StoredRun = {
  runId: string;
  site: string;
  projectKey: string;
  sizeField: string | null;
  issues: JiraIssue[];
  changelogs: Map<string, JiraHistory[]>;
};

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export const SIZE_FIELD = /^customfield_\d{1,10}$/;
const SEARCH_FIELDS = [
  'summary',
  'description',
  'status',
  'resolution',
  'resolutiondate',
  'priority',
  'issuetype',
  'labels',
  'reporter',
  'creator',
  'assignee',
  'created',
  'updated',
  'parent',
];
// Decision 22: paging always ends.
const MAX_SEARCH_PAGES = 2000;
const MAX_CHANGELOG_PAGES = 1000;
const FAILED_BODY_LIMIT = 10_000;
// Decision 22's "50,000,000 characters", counted in bytes as the body streams in: never fewer than its UTF-16 characters, so at least as strict, and known before the body is decoded.
const BODY_LIMIT = 50_000_000;

// Decision 23: https, or http on localhost, 127.0.0.1 or [::1]; no credentials, path, query or fragment; no default.
export function siteOf(text: string | undefined): URL {
  if (text === undefined || text === '')
    throw new ImportRefused(
      '--site is required: the address of the Jira site to read, such as https://your-site.atlassian.net. There is no default.',
    );
  const bare = () =>
    new ImportRefused(
      '--site must be the bare address of a Jira site, such as https://your-site.atlassian.net.',
    );
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw bare();
  }
  const local = url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== 'https:' && !local)
    throw new ImportRefused('--site must use https (plain http only for localhost).');
  if (
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  )
    throw bare();
  return new URL(url.origin);
}

// JIRA_EMAIL and JIRA_API_TOKEN, each required; the message names the variable, never its value.
export function credentialsFrom(env: NodeJS.ProcessEnv): Credentials {
  const read = (name: 'JIRA_EMAIL' | 'JIRA_API_TOKEN') => {
    const value = env[name];
    if (value === undefined || value === '')
      throw new ImportRefused(`${name} is required in the environment.`);
    return value;
  };
  return { email: read('JIRA_EMAIL'), token: read('JIRA_API_TOKEN') };
}

// Every request: the site's origin only, Basic auth, no redirect, 30 seconds. The token is in `authorization` only, which no message, file or log ever receives. `text` is what gets written to the run folder (decision 4), `body` what gets parsed.
async function get(
  site: URL,
  authorization: string,
  path: string,
): Promise<{ status: number; headers: Headers; text: string; body: unknown }> {
  const url = new URL(path, site);
  if (url.origin !== site.origin) throw new Error('A request would leave the site.');
  const causeOf = (error: unknown) =>
    error instanceof Error && error.cause instanceof Error
      ? error.cause.message
      : error instanceof Error
        ? error.name
        : 'unknown error';
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new ImportRefused(
      `Could not read GET ${path} from Jira (${causeOf(error)}). The command follows no redirects.`,
    );
  }
  // The body is read here too, under the same timeout: a reset or a stall halfway is a stop like any other, and a body is never held past 50 MB.
  let text: string;
  try {
    text = await bodyOf(response, path);
  } catch (error) {
    if (error instanceof ImportRefused) throw error;
    throw new ImportRefused(`Could not read GET ${path} from Jira (${causeOf(error)}).`);
  }
  let body: unknown = null;
  try {
    body = text === '' ? null : JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, headers: response.headers, text, body };
}

// Read chunk by chunk and given up past BODY_LIMIT bytes, before the whole body is in memory. Decoded as `Response.text()` does.
async function bodyOf(response: Response, path: string): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) {
      await reader.cancel().catch(() => undefined);
      throw new ImportRefused(`Jira answered GET ${path} with a body over 50 MB.`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

// Decision 4: the import never reads an email, so none is kept. Only the value changes; the rest of the text stays as Jira sent it.
const withoutEmails = (text: string) =>
  text.replace(/"emailAddress"\s*:\s*"(?:[^"\\]|\\.)*"/g, '"emailAddress":null');

// Never overwritten, readable by the operator only.
const store = (dir: string, name: string, text: string) =>
  writeFile(join(dir, name), text, { mode: 0o600, flag: 'wx' });

// A header value Jira chose, as one short line.
const headerText = (headers: Headers, name: string) =>
  headers
    .get(name)
    ?.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .slice(0, 100) ?? null;

type Answer = Awaited<ReturnType<typeof get>>;

// Decision 3 and 22: /myself, every search page, every changelog page, each body written to `dir` (decision 4). Throws ImportRefused on the first answer that is not 2xx, on a redirect, a timeout or a body that is not what Jira sends.
export async function fetchProject(input: {
  site: URL;
  credentials: Credentials;
  projectKey: string;
  sizeField: string | null;
  dir: string;
  runId: string;
}): Promise<FetchSummary> {
  const { site, credentials, projectKey, sizeField, dir, runId } = input;
  // The key goes into JQL and the size field into `fields`: neither may carry anything else.
  if (!PROJECT_KEY.test(projectKey))
    throw new ImportRefused('--project must be a project key such as FLT.');
  if (sizeField !== null && !SIZE_FIELD.test(sizeField))
    throw new ImportRefused('--size-field must be a field id such as customfield_10016.');

  await mkdir(dir, { recursive: true, mode: 0o700 });
  await store(
    dir,
    'run.json',
    JSON.stringify({
      runId,
      site: site.origin,
      projectKey,
      sizeField,
      startedAt: new Date().toISOString(),
    }),
  );
  const basic = Buffer.from(`${credentials.email}:${credentials.token}`).toString('base64');
  const authorization = `Basic ${basic}`;
  // What is stored: emails blanked, and the credentials as such, should a proxy echo the request, never kept.
  const secrets = [basic, credentials.token, credentials.email].filter((secret) => secret !== '');
  const scrub = (text: string) =>
    secrets.reduce((kept, secret) => kept.replaceAll(secret, '[redacted]'), withoutEmails(text));
  const issueIds = new Set<string>();
  let searchPages = 0;
  let changelogs = 0;
  let requests = 0;
  const progress = () =>
    `after ${searchPages} search pages and ${changelogs} of ${issueIds.size} changelogs`;

  // Every stop leaves failed.json (decision 4) and no fetched.json.
  const stop = async (path: string, answer: Answer | null, message: string): Promise<never> => {
    const failed = {
      request: `GET ${path}`,
      status: answer?.status ?? null,
      retryAfter: answer ? headerText(answer.headers, 'retry-after') : null,
      reason: answer ? headerText(answer.headers, 'ratelimit-reason') : null,
      body:
        answer && (answer.status < 200 || answer.status > 299)
          ? scrub(answer.text).slice(0, FAILED_BODY_LIMIT)
          : null,
    };
    await store(dir, 'failed.json', JSON.stringify(failed));
    throw new ImportRefused(message);
  };
  const request = async (path: string): Promise<Answer> => {
    requests++;
    let answer: Answer;
    try {
      answer = await get(site, authorization, path);
    } catch (error) {
      if (error instanceof ImportRefused) return stop(path, null, error.message);
      throw error;
    }
    if (answer.status >= 200 && answer.status <= 299) return answer;
    if (answer.status === 401)
      return stop(
        path,
        answer,
        `Jira refused the credentials (401) on GET ${path}. Check JIRA_EMAIL and JIRA_API_TOKEN.`,
      );
    if (answer.status === 429) {
      const retry = headerText(answer.headers, 'retry-after') ?? '-';
      const reason = headerText(answer.headers, 'ratelimit-reason') ?? '-';
      return stop(
        path,
        answer,
        `Jira answered 429 on GET ${path} (Retry-After ${retry}, ${reason}) ${progress()}. Nothing was written to wilco; run again later.`,
      );
    }
    return stop(
      path,
      answer,
      `Jira answered ${answer.status} on GET ${path} ${progress()}. Nothing was written to wilco.`,
    );
  };
  const parse = async <T extends z.ZodType>(
    schema: T,
    path: string,
    answer: Answer,
  ): Promise<z.infer<T>> => {
    const parsed = schema.safeParse(answer.body);
    if (parsed.success) return parsed.data;
    return stop(
      path,
      answer,
      `Jira answered GET ${path} with a body this command does not understand.`,
    );
  };
  const stuck = (path: string, answer: Answer) =>
    stop(
      path,
      answer,
      `Jira answered GET ${path} without moving on ${progress()}. Nothing was written to wilco.`,
    );

  // Facts §1: search answers an anonymous request with 200, so the credentials are proved first. This body (the token owner's account and email) is never stored.
  const myself = '/rest/api/3/myself';
  const me = await request(myself);
  const account = me.body as { accountId?: unknown } | null;
  if (typeof account?.accountId !== 'string')
    await stop(
      myself,
      me,
      `Jira answered GET ${myself} without an account: the credentials were not applied.`,
    );

  const tokens = new Set<string>();
  let token: string | undefined;
  for (;;) {
    const query = new URLSearchParams({
      jql: `project = ${projectKey} ORDER BY key ASC`,
      fields: [...SEARCH_FIELDS, ...(sizeField === null ? [] : [sizeField])].join(','),
      maxResults: '50',
    });
    if (token !== undefined) query.set('nextPageToken', token);
    const path = `/rest/api/3/search/jql?${query}`;
    const answer = await request(path);
    await store(dir, `search-${String(searchPages + 1).padStart(4, '0')}.json`, scrub(answer.text));
    const page = await parse(searchPageSchema, path, answer);
    searchPages++;
    for (const issue of page.issues) issueIds.add(issue.id);
    if (page.isLast === true || page.nextPageToken == null) break;
    if (tokens.has(page.nextPageToken) || searchPages >= MAX_SEARCH_PAGES)
      await stuck(path, answer);
    tokens.add(page.nextPageToken);
    token = page.nextPageToken;
  }

  for (const id of issueIds) {
    // Only a parsed issue id (digits) builds a path or a file name.
    for (let startAt = 0, pages = 0; ; pages++) {
      const path = `/rest/api/3/issue/${id}/changelog?${new URLSearchParams({ startAt: String(startAt), maxResults: '100' })}`;
      const answer = await request(path);
      await store(dir, `changelog-${id}-${startAt}.json`, scrub(answer.text));
      const page = await parse(changelogPageSchema, path, answer);
      if (page.isLast) break;
      if (page.values.length === 0 || pages + 1 >= MAX_CHANGELOG_PAGES) await stuck(path, answer);
      startAt += page.values.length;
    }
    changelogs++;
  }

  await store(
    dir,
    'fetched.json',
    JSON.stringify({ issues: issueIds.size, requests, finishedAt: new Date().toISOString() }),
  );
  return { issues: issueIds.size, requests };
}

// A hand-edited run.json is a trust boundary on replay: the site names the import's source.
const isSite = (text: string) => {
  try {
    return siteOf(text).origin === text;
  } catch {
    return false;
  }
};
const runSchema = z.object({
  runId: z.uuid(), // the request id of the run's audit entry
  site: z.string().refine(isSite),
  projectKey: z.string().regex(PROJECT_KEY),
  sizeField: z.string().regex(SIZE_FIELD).nullable(),
});

// Reads a run folder back. Refuses one without fetched.json (decision 3).
export async function readRun(dir: string): Promise<StoredRun> {
  const files = await readdir(dir);
  if (!files.includes('fetched.json'))
    throw new ImportRefused(`${dir} did not finish fetching: fetch again.`);
  const read = async <T extends z.ZodType>(schema: T, file: string): Promise<z.infer<T>> => {
    const refused = () =>
      new ImportRefused(`${join(dir, file)} is not what Jira sends: fetch again.`);
    const text = await readFile(join(dir, file), 'utf8');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw refused();
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw refused();
    return parsed.data;
  };
  const numbered = (pattern: RegExp) =>
    files
      .flatMap((file) => {
        const match = pattern.exec(file);
        return match ? [{ file, groups: match.slice(1) }] : [];
      })
      .sort((a, b) => Number(a.groups.at(-1)) - Number(b.groups.at(-1)));

  const run = await read(runSchema, 'run.json');
  const fetched = await read(z.looseObject({ issues: z.number() }), 'fetched.json');
  // A missing page would drop issues or history silently: search pages run 1..n and end on the last, each changelog runs from 0 by its pages' lengths and ends on the last, and the issues are as many as were fetched.
  const missingSearch = () => new ImportRefused(`${dir} misses a search page: fetch again.`);
  const missingChangelog = () =>
    new ImportRefused(`${dir} misses the changelog of an issue: fetch again.`);
  // An issue Jira listed twice (search is eventually consistent) is read once, as fetchProject fetched it once.
  const issues = new Map<string, JiraIssue>();
  let last: SearchPage | undefined;
  for (const [index, { file, groups }] of numbered(/^search-(\d{4,})\.json$/).entries()) {
    if (Number(groups[0]) !== index + 1) throw missingSearch();
    last = await read(searchPageSchema, file);
    for (const issue of last.issues) if (!issues.has(issue.id)) issues.set(issue.id, issue);
  }
  if (last === undefined || (last.isLast !== true && last.nextPageToken != null))
    throw missingSearch();
  if (issues.size !== fetched.issues) throw missingSearch();
  const pages = new Map<string, { startAt: number; page: ChangelogPage }[]>();
  for (const { file, groups } of numbered(/^changelog-(\d{1,18})-(\d+)\.json$/)) {
    const id = groups[0] ?? '';
    pages.set(id, [
      ...(pages.get(id) ?? []),
      { startAt: Number(groups[1]), page: await read(changelogPageSchema, file) },
    ]);
  }
  const changelogs = new Map<string, JiraHistory[]>();
  for (const id of issues.keys()) {
    const stored = pages.get(id) ?? [];
    if (stored.length === 0) throw missingChangelog();
    let next = 0;
    stored.forEach(({ startAt, page }, index) => {
      if (startAt !== next || page.isLast !== (index === stored.length - 1))
        throw missingChangelog();
      next += page.values.length;
    });
    changelogs.set(
      id,
      stored.flatMap(({ page }) => page.values),
    );
  }
  return { ...run, issues: [...issues.values()], changelogs };
}
