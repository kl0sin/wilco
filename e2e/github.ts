import { createHash, createHmac, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';

// GitHub, simulated for the flows (code and releases plan, "How GitHub is simulated"), the twin of apps/api/test/support/github.ts: a connection seeded through the development route, then `push` and `pull_request` events posted to the stack's webhook, signed with the seeded secret and carrying the seeded App id. `request` is a signed-in page's (`page.request`) for the seed, any context for the webhook.

export const WEBHOOK_SECRET = 'webhook-secret-for-flows-only-0001';

export type Repo = { id: number; fullName: string };

/** A stable 40-character SHA for a seed word. */
export const sha = (seed: string): string => createHash('sha1').update(seed).digest('hex');

// One App, installation and pair of repositories for every run: seeding again replaces the App in place, and every run's keys, branches and commits carry its stamp, so runs never meet.
export const APP_ID = 424242;
export const INSTALLATION_ID = 7700101;
export const DISPATCH_WEB: Repo = { id: 5500101, fullName: 'dispatch-team/dispatch-web' };
export const DISPATCH_API: Repo = { id: 5500102, fullName: 'dispatch-team/dispatch-api' };

/** Seeds the organisation's connection as the signed-in person (an organisation Owner or Admin): answers each repository's wilco id by its GitHub id. */
export async function seedConnection(
  request: APIRequestContext,
  origin: string,
  {
    appId = APP_ID,
    installationId = INSTALLATION_ID,
    account = 'dispatch-team',
    repositories = [DISPATCH_WEB, DISPATCH_API],
  }: {
    appId?: number;
    installationId?: number;
    account?: string;
    repositories?: readonly Repo[];
  } = {},
): Promise<Map<number, string>> {
  const answer = await request.post('/api/v1/dev/code/connection', {
    data: { appId, webhookSecret: WEBHOOK_SECRET, account, installationId, repositories },
    headers: { origin },
  });
  expect(answer.status(), 'the development seed of a GitHub connection').toBe(201);
  const body = (await answer.json()) as { repositories: { id: string; githubId: number }[] };
  return new Map(body.repositories.map((r) => [r.githubId, r.id]));
}

const repository = (repo: Repo, pushedAt: number | string) => ({
  id: repo.id,
  full_name: repo.fullName,
  default_branch: 'main',
  pushed_at: pushedAt,
});

/** A `push` of commits to a branch; each commit `{ message, at?, author?, distinct? }` (`distinct` false: pushed before to another branch, as a merge of `main` brings `main`'s commits again). */
export function pushEvent(
  repo: Repo,
  branch: string,
  commits: readonly {
    sha?: string;
    message: string;
    at?: string;
    author?: { name: string; username?: string };
    distinct?: boolean;
  }[],
  installationId = INSTALLATION_ID,
  // `after`: the branch's new head when it is not the last commit given (a branch created at a commit heard elsewhere comes with no commits).
  more: {
    pushedAt?: number | string;
    forced?: boolean;
    created?: boolean;
    after?: string;
    deleted?: boolean;
  } = {},
): object {
  const shaped = commits.map((c, at) => {
    const id = c.sha ?? sha(`${repo.fullName}:${branch}:${c.message}:${at}`);
    return {
      id,
      distinct: c.distinct ?? true,
      message: c.message,
      timestamp: c.at ?? new Date().toISOString(),
      url: `https://github.com/${repo.fullName}/commit/${id}`,
      author: {
        name: c.author?.name ?? 'Jan S.',
        email: 'jan@example.com',
        username: c.author?.username ?? 'jan-s',
      },
    };
  });
  return {
    ref: `refs/heads/${branch}`,
    before: '0'.repeat(40),
    after: more.deleted ? '0'.repeat(40) : (more.after ?? shaped.at(-1)?.id ?? sha(branch)),
    created: more.created ?? false,
    deleted: more.deleted ?? false,
    forced: more.forced ?? false,
    commits: shaped,
    repository: repository(repo, more.pushedAt ?? Math.floor(Date.now() / 1000)),
    pusher: { name: 'jan-s' },
    installation: { id: installationId },
  };
}

/** A `pull_request` event (`opened` unless named); `merged` closes it merged. */
export function pullRequestEvent(
  repo: Repo,
  pr: {
    number: number;
    title: string;
    body?: string;
    head: string;
    base?: string;
    draft?: boolean;
    author?: string;
    reviewers?: string[];
    merged?: { at: string; by: string; sha: string };
    closedAt?: string;
    openedAt?: string;
    updatedAt?: string;
  },
  installationId = INSTALLATION_ID,
  action = 'opened',
): object {
  const closed = pr.merged?.at ?? pr.closedAt ?? null;
  const opened = pr.openedAt ?? new Date().toISOString();
  return {
    action,
    pull_request: {
      number: pr.number,
      title: pr.title,
      body: pr.body ?? null,
      state: closed ? 'closed' : 'open',
      draft: pr.draft ?? false,
      html_url: `https://github.com/${repo.fullName}/pull/${pr.number}`,
      user: { login: pr.author ?? 'jan-s' },
      merged_by: pr.merged ? { login: pr.merged.by } : null,
      requested_reviewers: (pr.reviewers ?? []).map((login) => ({ login })),
      head: { ref: pr.head, sha: sha(`head:${pr.head}:${pr.number}`) },
      base: { ref: pr.base ?? 'main' },
      merged: pr.merged !== undefined,
      merge_commit_sha: pr.merged?.sha ?? null,
      created_at: opened,
      updated_at: pr.updatedAt ?? closed ?? opened,
      merged_at: pr.merged?.at ?? null,
      closed_at: closed,
    },
    repository: repository(repo, opened),
    installation: { id: installationId },
  };
}

/** Posts an event to the stack's webhook as GitHub does, signing the exact text it sends; expects the 200 GitHub would see. */
export async function postWebhook(
  request: APIRequestContext,
  event: string,
  payload: object,
  appId = APP_ID,
): Promise<void> {
  const text = JSON.stringify(payload);
  const answer = await request.post('/api/v1/code/github/webhook', {
    data: text,
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': event,
      'X-GitHub-Delivery': randomUUID(),
      'X-GitHub-Hook-Installation-Target-ID': String(appId),
      'X-GitHub-Hook-Installation-Target-Type': 'integration',
      'X-Hub-Signature-256': `sha256=${createHmac('sha256', WEBHOOK_SECRET).update(text).digest('hex')}`,
    },
  });
  expect(answer.status(), `the ${event} webhook`).toBe(200);
}
