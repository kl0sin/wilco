import { createHash, createHmac, createVerify, generateKeyPairSync, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { client, type Person } from './http.js';

// GitHub, simulated (code and releases plan, "How GitHub is simulated"): no test talks to GitHub. A connection is seeded through the development route, and webhooks are built from small arguments and posted signed with the seeded secret, with the App id GitHub sends in `X-GitHub-Hook-Installation-Target-ID`.

export const APP_ID = 424242;
export const INSTALLATION_ID = 7700101;
export const WEBHOOK_SECRET = 'webhook-secret-for-tests-only-0001';
export const ACCOUNT = 'dispatch-team';

/** A stub of GitHub's API holds the App's key pair: GitHub's manifest conversion (`stubConversion`) hands the private key to wilco, and the stub checks the JWTs wilco signs with it (`signedByStubApp`). */
const stubKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const STUB_APP = 990001;
export const stubConversion = {
  id: STUB_APP,
  slug: 'wilco-dispatch',
  client_id: 'Iv1.stub',
  client_secret: 'client-secret-from-github',
  webhook_secret: 'webhook-secret-from-github',
  pem: stubKeys.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
  owner: { login: ACCOUNT, type: 'Organization' },
};

/** Whether an `Authorization: Bearer <JWT>` is signed with the stub App's key and names it as the issuer. */
export function signedByStubApp(authorization: string | undefined): boolean {
  const [head, body, signature] = (authorization ?? '').replace('Bearer ', '').split('.');
  return (
    head !== undefined &&
    body !== undefined &&
    signature !== undefined &&
    createVerify('RSA-SHA256')
      .update(`${head}.${body}`)
      .verify(stubKeys.publicKey, signature, 'base64url') &&
    JSON.parse(Buffer.from(body, 'base64url').toString()).iss === String(STUB_APP)
  );
}

export type Repo = { id: number; fullName: string };
export const DISPATCH_WEB: Repo = { id: 5500101, fullName: 'dispatch-team/dispatch-web' };
export const DISPATCH_API: Repo = { id: 5500102, fullName: 'dispatch-team/dispatch-api' };

/** A stable 40-character SHA for a seed word, so a test names its commits. */
export const sha = (seed: string): string => createHash('sha1').update(seed).digest('hex');

/** Seeds the organisation's connection, its installation and repositories as `who` (an organisation Owner or Admin): each repository's wilco id by its GitHub id. */
export async function seedConnection(
  app: INestApplication,
  who: Person,
  repositories: readonly Repo[] = [DISPATCH_WEB, DISPATCH_API],
  more: { appId?: number; installationId?: number; secret?: string; account?: string } = {},
): Promise<Map<number, string>> {
  const answer = await client(app, who)
    .post('/dev/code/connection', {
      appId: more.appId ?? APP_ID,
      webhookSecret: more.secret ?? WEBHOOK_SECRET,
      account: more.account ?? ACCOUNT,
      installationId: more.installationId ?? INSTALLATION_ID,
      repositories,
    })
    .expect(201);
  return new Map(
    (answer.body as { repositories: { id: string; githubId: number }[] }).repositories.map((r) => [
      r.githubId,
      r.id,
    ]),
  );
}

const repository = (repo: Repo, pushedAt?: number | string) => ({
  id: repo.id,
  full_name: repo.fullName,
  default_branch: 'main',
  html_url: `https://github.com/${repo.fullName}`,
  ...(pushedAt === undefined ? {} : { pushed_at: pushedAt }),
});

export type CommitArg = {
  sha?: string;
  message: string;
  at?: string;
  author?: { name: string; username?: string | null };
  // GitHub's mark: false for a commit pushed before to any branch (a merge of `main` brings `main`'s commits again).
  distinct?: boolean;
};

/** A `push` of commits to a branch of a repository. `after` is the last commit's SHA unless given; `pushedAt` a Unix time or an ISO string. */
export function pushEvent(
  repo: Repo,
  branch: string,
  commits: readonly CommitArg[],
  more: {
    after?: string;
    before?: string;
    created?: boolean;
    deleted?: boolean;
    forced?: boolean;
    pushedAt?: number | string;
    installationId?: number;
  } = {},
): object {
  const shaped = commits.map((c, at) => ({
    id: c.sha ?? sha(`${repo.fullName}:${branch}:${c.message}:${at}`),
    tree_id: sha(`tree:${c.message}`),
    distinct: c.distinct ?? true,
    message: c.message,
    timestamp: c.at ?? '2026-12-01T09:00:00+01:00',
    url: `https://github.com/${repo.fullName}/commit/${c.sha ?? sha(`${repo.fullName}:${branch}:${c.message}:${at}`)}`,
    author: {
      name: c.author?.name ?? 'Jan S.',
      email: 'jan@example.com',
      ...(c.author?.username === null ? {} : { username: c.author?.username ?? 'jan-s' }),
    },
  }));
  return {
    ref: `refs/heads/${branch}`,
    before: more.before ?? '0'.repeat(40),
    after: more.deleted ? '0'.repeat(40) : (more.after ?? shaped.at(-1)?.id ?? sha(branch)),
    created: more.created ?? false,
    deleted: more.deleted ?? false,
    forced: more.forced ?? false,
    commits: shaped,
    head_commit: shaped.at(-1) ?? null,
    repository: repository(repo, more.pushedAt ?? 1764576000),
    pusher: { name: 'jan-s', email: 'jan@example.com' },
    installation: { id: more.installationId ?? INSTALLATION_ID },
  };
}

export type PullArg = {
  number: number;
  title: string;
  body?: string | null;
  head: string;
  base?: string;
  headSha?: string;
  state?: 'open' | 'closed';
  draft?: boolean;
  merged?: { at: string; by: string; sha: string } | null;
  closedAt?: string | null;
  author?: string;
  reviewers?: string[];
  openedAt?: string;
  updatedAt?: string;
  // The head's repository as GitHub sends it: another one for a fork's pull request, null once that fork is deleted. Left out, the event has no `head.repo`, as rows made before 0047 know none.
  headRepo?: Repo | null;
};

/** A `pull_request` event (`opened` unless named). */
export function pullRequestEvent(
  repo: Repo,
  pr: PullArg,
  action = 'opened',
  installationId = INSTALLATION_ID,
): object {
  const closed = pr.merged ? pr.merged.at : (pr.closedAt ?? null);
  return {
    action,
    number: pr.number,
    pull_request: {
      number: pr.number,
      title: pr.title,
      body: pr.body ?? null,
      state: pr.state ?? (closed ? 'closed' : 'open'),
      draft: pr.draft ?? false,
      html_url: `https://github.com/${repo.fullName}/pull/${pr.number}`,
      user: { login: pr.author ?? 'jan-s' },
      merged_by: pr.merged ? { login: pr.merged.by } : null,
      requested_reviewers: (pr.reviewers ?? []).map((login) => ({ login })),
      requested_teams: [],
      head: {
        ref: pr.head,
        sha: pr.headSha ?? sha(`head:${pr.head}`),
        ...(pr.headRepo === undefined
          ? {}
          : { repo: pr.headRepo && { id: pr.headRepo.id, full_name: pr.headRepo.fullName } }),
      },
      base: { ref: pr.base ?? 'main' },
      merged: pr.merged !== undefined && pr.merged !== null,
      merge_commit_sha: pr.merged?.sha ?? sha(`test-merge:${pr.number}`),
      created_at: pr.openedAt ?? '2026-12-01T08:00:00Z',
      updated_at: pr.updatedAt ?? closed ?? pr.openedAt ?? '2026-12-01T08:00:00Z',
      merged_at: pr.merged?.at ?? null,
      closed_at: closed,
    },
    repository: repository(repo, '2026-12-01T08:00:00Z'),
    sender: { login: pr.author ?? 'jan-s' },
    installation: { id: installationId },
  };
}

/** A `pull_request_review` event as GitHub documents it: the review (its `user` is the reviewer) beside the full pull request, and `sender` the person who acted. `submitted` unless named. */
export function pullRequestReviewEvent(
  repo: Repo,
  pr: PullArg,
  reviewer: string,
  action = 'submitted',
  installationId = INSTALLATION_ID,
): object {
  const {
    pull_request,
    repository: repo_,
    installation,
  } = pullRequestEvent(repo, pr, action, installationId) as Record<string, unknown>;
  return {
    action,
    review: {
      id: 9001,
      user: { login: reviewer },
      state: 'approved',
      submitted_at: pr.updatedAt ?? '2026-12-01T08:00:00Z',
    },
    pull_request,
    repository: repo_,
    sender: { login: reviewer },
    installation,
  };
}

/** An `installation` event (`created` with its repositories, `deleted`, `suspend`, `unsuspend`). */
export function installationEvent(
  action: string,
  repositories: readonly Repo[] = [],
  installationId = INSTALLATION_ID,
  account = ACCOUNT,
): object {
  return {
    action,
    installation: { id: installationId, account: { login: account, type: 'Organization' } },
    repositories: repositories.map((r) => ({ id: r.id, full_name: r.fullName, private: true })),
    sender: { login: 'anna-k' },
  };
}

/** An `installation_repositories` event. */
export function installationRepositoriesEvent(
  added: readonly Repo[],
  removed: readonly Repo[] = [],
  installationId = INSTALLATION_ID,
): object {
  const shape = (r: Repo) => ({ id: r.id, full_name: r.fullName });
  return {
    action: added.length > 0 ? 'added' : 'removed',
    installation: { id: installationId, account: { login: ACCOUNT, type: 'Organization' } },
    repositories_added: added.map(shape),
    repositories_removed: removed.map(shape),
  };
}

/** Posts an event to the webhook as GitHub does: the exact text it signs, its event name, a fresh delivery id (or the one given), the App id and the signature. `appId: null` or `signature: null` leaves that header out. */
export function sendWebhook(
  app: INestApplication,
  event: string,
  payload: object | string,
  more: {
    appId?: number | string | null;
    secret?: string;
    delivery?: string;
    signature?: string | null;
  } = {},
): request.Test {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const signature =
    more.signature === undefined
      ? `sha256=${createHmac('sha256', more.secret ?? WEBHOOK_SECRET)
          .update(text)
          .digest('hex')}`
      : more.signature;
  const appId = more.appId === undefined ? APP_ID : more.appId;
  const post = request(app.getHttpServer())
    .post('/api/v1/code/github/webhook')
    .set('Content-Type', 'application/json')
    .set('User-Agent', 'GitHub-Hookshot/test')
    .set('X-GitHub-Event', event)
    .set('X-GitHub-Delivery', more.delivery ?? randomUUID())
    .set('X-GitHub-Hook-Installation-Target-Type', 'integration');
  if (appId !== null) post.set('X-GitHub-Hook-Installation-Target-ID', String(appId));
  if (signature !== null) post.set('X-Hub-Signature-256', signature);
  return post.send(text);
}
