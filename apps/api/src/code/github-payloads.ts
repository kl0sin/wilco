import { z } from 'zod';

// The parts wilco reads of GitHub's four events (design, "What GitHub sends"). Not strict: GitHub adds fields. Everything else in a payload is never read.

const login = z.object({ login: z.string().max(100) });
const when = z.union([
  // `repository.pushed_at` is a Unix time in `push` and an ISO string elsewhere.
  z.number().transform((seconds) => new Date(seconds * 1000)),
  z.iso.datetime({ offset: true }).transform((text) => new Date(text)),
]);
const repository = z.object({
  id: z.number().int().positive(),
  full_name: z.string().max(200),
  default_branch: z.string().max(255).nullish(),
  pushed_at: when.nullish(),
});
const installation = z.object({ id: z.number().int().positive() });
const listedRepository = z.object({
  id: z.number().int().positive(),
  full_name: z.string().max(200),
});
const sha = z.string().regex(/^[0-9a-f]{40}$/);

export const pushPayload = z.object({
  ref: z.string().max(300),
  before: z.string(),
  after: z.string(),
  created: z.boolean().default(false),
  deleted: z.boolean().default(false),
  forced: z.boolean().default(false),
  repository,
  installation,
  // `pusher.name` is the pusher's login (design, "Privacy").
  pusher: z.object({ name: z.string().max(100) }).nullish(),
  commits: z
    .array(
      z.object({
        id: sha,
        // False for a commit pushed before to any branch: a merge of `main` brings `main`'s commits again (epic's branch design, "What wilco knows", 3).
        distinct: z.boolean().default(true),
        message: z.string(),
        timestamp: z.iso.datetime({ offset: true }),
        url: z.url(),
        author: z.object({
          name: z.string().max(200),
          username: z.string().max(100).nullish(),
        }),
      }),
    )
    .default([]),
});
export type PushPayload = z.infer<typeof pushPayload>;

export const pullRequestPayload = z.object({
  action: z.string(),
  repository,
  installation,
  pull_request: z.object({
    number: z.number().int().positive(),
    title: z.string(),
    body: z.string().nullish(),
    state: z.enum(['open', 'closed']),
    draft: z.boolean().default(false),
    html_url: z.url(),
    user: login,
    merged_by: login.nullish(),
    requested_reviewers: z.array(z.object({ login: z.string().max(100).optional() })).default([]),
    // `repo` is another repository for a fork's pull request, null once that fork is deleted; a payload without it, or with one wilco cannot read, says nothing and the event is still kept (0047).
    head: z.object({
      ref: z.string().max(300),
      sha,
      repo: z.object({ id: z.number().int().positive() }).nullish().catch(undefined),
    }),
    base: z.object({ ref: z.string().max(300) }),
    merge_commit_sha: sha.nullish(),
    merged: z.boolean().nullish(),
    created_at: z.iso.datetime({ offset: true }),
    updated_at: z.iso.datetime({ offset: true }),
    merged_at: z.iso.datetime({ offset: true }).nullish(),
    closed_at: z.iso.datetime({ offset: true }).nullish(),
  }),
  // Who did it: the cause a rule's move names ("#42 by maja-w").
  sender: login.nullish(),
});
export type PullRequestPayload = z.infer<typeof pullRequestPayload>;

// A review event (GitHub's `pull_request_review`): the review's `user` is the reviewer, `pull_request` the pull request as it stands. Read leniently: wilco takes only the list and the time from it, and the reviewer from `sender` if a review carries no user.
export const pullRequestReviewPayload = z.object({
  action: z.string(),
  repository,
  installation,
  review: z.object({ user: login.nullish() }).default({}),
  pull_request: z.object({
    number: z.number().int().positive(),
    requested_reviewers: z.array(z.object({ login: z.string().max(100).optional() })).optional(),
    updated_at: z.iso.datetime({ offset: true }).optional(),
  }),
  sender: login.nullish(),
});
export type PullRequestReviewPayload = z.infer<typeof pullRequestReviewPayload>;

export const installationPayload = z.object({
  action: z.string(),
  installation: installation.extend({ account: login }),
  repositories: z.array(listedRepository).nullish(),
});
export type InstallationPayload = z.infer<typeof installationPayload>;

export const installationRepositoriesPayload = z.object({
  action: z.string(),
  installation: installation.extend({ account: login }),
  repositories_added: z.array(listedRepository).default([]),
  repositories_removed: z.array(listedRepository).default([]),
});
export type InstallationRepositoriesPayload = z.infer<typeof installationRepositoriesPayload>;

/** Every event wilco reads names its installation; the rest are answered 200 and dropped. */
export const installationOf = z.object({ installation: installation.optional() });
