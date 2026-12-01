import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { ISSUE_KEY, descriptionSchema, versionSchema } from './issues.js';
import { projectKeySchema, statusCategorySchema, storable, typeIconSchema } from './projects.js';
import { dbDateTime, eachOnce } from './sprints.js';

// Code, environments and releases (design docs/superpowers/specs/2026-12-02-wilco-code-and-releases-design.md). The product word is "Release"; in code every new name says codeRelease…, because `releaseSchema` and `POST /issues/:key/release` already mean For you's "Nothing to answer". The API answers data (states, times, how a thing was found); the web builds the words.

const id = z.uuid().check(z.toLowerCase());
const issueKey = z.string().check(z.regex(ISSUE_KEY));
const sha = z.string().check(z.regex(/^[0-9a-f]{40}$/));
const count = z.int().check(z.nonnegative());
const url = z.url({ protocol: /^https?$/ });

/* ===== Keys and branch names: one function for the web's "Copy branch name", the API's read and MCP ===== */

// An issue key anywhere in a branch name, a commit message or a pull request, any case, after any prefix (`feature/tkt-1234-…`, `hotfix/TKT-1234`, `Fixes dsp-221.`). Not after a letter or digit, so `xdsp-224` names nothing; not followed by a digit, so the number is whole.
const KEY_ANYWHERE = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,9})-([1-9][0-9]{0,9})(?![0-9])/g;

/** Every key a text names, upper-cased, each once, in order. The API then keeps only keys whose project uses the repository and whose issue exists. */
export function issueKeysIn(text: string): string[] {
  const keys = [...text.matchAll(KEY_ANYWHERE)].map((m) => `${m[1]!.toUpperCase()}-${m[2]}`);
  return [...new Set(keys)].filter((key) => ISSUE_KEY.test(key));
}

// A branch name never ends on one of these.
const TRAILING = /(-(for|the|a|an|of|to|in|on|at|by|with|and|from))+$/;

/** "Copy branch name": the project's prefix, the key in lower case and the title's first five words, never ending on "for" or "the" (`feature/dsp-224-keep-the-map-tiles`). */
export function branchName(prefix: string, key: string, title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-')
    .replace(TRAILING, '');
  return `${prefix}${key.toLowerCase()}${slug ? `-${slug}` : ''}`;
}

/** The project's branch prefix: empty, or path parts git takes, each ending in `/` (`feature/`, `team/feature/`); at most 40 characters. */
export const codeBranchPrefixSchema = z.string().check(
  z.maxLength(40),
  z.regex(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/),
  z.refine((p) => !p.includes('..') && !/\.lock\/|\.\//.test(p), { message: 'git' }),
);
export const CODE_BRANCH_PREFIX_DEFAULT = 'feature/';

/** An environment's branch: a name, or a pattern where `*` stands for any characters but `/` (`main`, `release/*`). */
export const codeBranchPatternSchema = z.string().check(
  z.trim(),
  z.minLength(1),
  z.maxLength(100),
  z.regex(/^[A-Za-z0-9_*-][A-Za-z0-9._*/-]*$/),
  z.refine((b) => !b.includes('..') && !b.includes('//') && !b.endsWith('/'), {
    message: 'git',
  }),
);

/* ===== Who did it on GitHub: not a wilco person ===== */

/** A GitHub author, merger, pusher or requested reviewer as GitHub names them; `login` null for a commit whose author has no GitHub account. No avatar. */
export const codeActorSchema = z.strictObject({ login: z.nullable(z.string()), name: z.string() });
export type CodeActor = z.infer<typeof codeActorSchema>;

/* ===== The connection, as the web may see it (never a key or a secret) ===== */

/** `none`: no GitHub App; `created`: the App exists, not installed yet; `installed`; `suspended`: GitHub suspended the installation. */
export const codeConnectionStateSchema = z.enum(['none', 'created', 'installed', 'suspended']);
export type CodeConnectionState = z.infer<typeof codeConnectionStateSchema>;

/** The organisation's one GitHub connection. `account`: the GitHub organisation or user the App belongs to; `installUrl` and `manageUrl` open GitHub. */
export const codeConnectionSchema = z.strictObject({
  state: codeConnectionStateSchema,
  app: z.nullable(z.strictObject({ slug: z.string(), installUrl: url })),
  account: z.nullable(z.string()),
  since: z.nullable(dbDateTime),
  lastHeardAt: z.nullable(dbDateTime),
  manageUrl: z.nullable(url),
});
export type CodeConnection = z.infer<typeof codeConnectionSchema>;

/** `GET /api/v1/code/github/connect?project=DSP&account=dispatch-team` (organisation Owner or Admin): a page that posts the App's manifest to GitHub. `account` empty: the person's own GitHub account. */
export const codeConnectQuery = z.strictObject({
  project: projectKeySchema,
  account: z.optional(z.string().check(z.regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/))),
});
export type CodeConnectQuery = z.infer<typeof codeConnectQuery>;

/* ===== Repositories and the project's code settings ===== */

/** A repository of the installation. `used`: ticked for this project (only ticked repositories link keys of its issues). */
export const codeRepositorySchema = z.strictObject({
  id,
  fullName: z.string(),
  url,
  used: z.boolean(),
});
export type CodeRepository = z.infer<typeof codeRepositorySchema>;

/** One environment, in the order code moves. `headSha` and `lastArrivalAt`: its branch's last push wilco heard. */
export const codeEnvironmentSchema = z.strictObject({
  id,
  name: z.string(),
  repositoryId: id,
  repository: z.string(),
  branch: z.string(),
  url: z.nullable(url),
  headSha: z.nullable(sha),
  lastArrivalAt: z.nullable(dbDateTime),
});
export type CodeEnvironment = z.infer<typeof codeEnvironmentSchema>;

/** `GET /projects/:key/code` (every reader of the project). `repositories`: a project Admin gets every repository of the installation, others the used ones only. `version`: the project's configuration version, sent back by every command below. */
export const codeProjectSchema = z.strictObject({
  version: versionSchema,
  connection: codeConnectionSchema,
  repositories: z.array(codeRepositorySchema),
  branchPrefix: codeBranchPrefixSchema,
  environments: z.array(codeEnvironmentSchema),
});
export type CodeProject = z.infer<typeof codeProjectSchema>;

/** `PATCH /projects/:key/code` (project Admin). Answers `codeProjectSchema`. */
export const codeSettingsPatchSchema = z.strictObject({
  version: versionSchema,
  branchPrefix: codeBranchPrefixSchema,
});
export type CodeSettingsPatch = z.infer<typeof codeSettingsPatchSchema>;

/** `PUT /projects/:key/code/repositories` (project Admin): the whole set of used repositories. Answers `codeProjectSchema`. */
export const codeRepositoriesPutSchema = z.strictObject({
  version: versionSchema,
  repositoryIds: z.array(id).check(z.maxLength(100), z.refine(eachOnce, { message: 'twice' })),
});
export type CodeRepositoriesPut = z.infer<typeof codeRepositoriesPutSchema>;

const environmentName = z.string().check(z.trim(), z.minLength(1), z.maxLength(30), storable());

/** `POST /projects/:key/environments` (project Admin): added last. Answers `codeProjectSchema`. Reorder is `PUT /projects/:key/environments/order` with `reorderSchema`; remove is `DELETE /projects/:key/environments/:id` with `versionedSchema`. */
export const codeEnvironmentCreateSchema = z.strictObject({
  version: versionSchema,
  name: environmentName,
  repositoryId: id,
  branch: codeBranchPatternSchema,
  url: z.optional(z.nullable(url)),
});
export type CodeEnvironmentCreate = z.infer<typeof codeEnvironmentCreateSchema>;

/** `PATCH /projects/:key/environments/:id` (project Admin). Answers `codeProjectSchema`. */
export const codeEnvironmentPatchSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(environmentName),
  repositoryId: z.optional(id),
  branch: z.optional(codeBranchPatternSchema),
  url: z.optional(z.nullable(url)),
});
export type CodeEnvironmentPatch = z.infer<typeof codeEnvironmentPatchSchema>;

/* ===== The issue's code: GET /issues/:key/code ===== */

export const codePullRequestStateSchema = z.enum(['open', 'draft', 'merged', 'closed']);
export type CodePullRequestState = z.infer<typeof codePullRequestStateSchema>;

/** A pull request that names the issue. `waitingFor`: its requested reviewers, as the last `pull_request` event said. No checks in v1. */
export const codePullRequestSchema = z.strictObject({
  repository: z.string(),
  number: z.int().check(z.positive()),
  title: z.string(),
  state: codePullRequestStateSchema,
  headBranch: z.string(),
  baseBranch: z.string(),
  url,
  author: codeActorSchema,
  openedAt: dbDateTime,
  mergedAt: z.nullable(dbDateTime),
  mergedBy: z.nullable(codeActorSchema),
  closedAt: z.nullable(dbDateTime),
  waitingFor: z.array(codeActorSchema),
});
export type CodePullRequest = z.infer<typeof codePullRequestSchema>;

/** A commit: its first line only, as plain text (a key in it links nothing). */
export const codeCommitSchema = z.strictObject({
  sha,
  firstLine: z.string(),
  author: codeActorSchema,
  at: dbDateTime,
  url,
});
export type CodeCommit = z.infer<typeof codeCommitSchema>;

/** A branch whose name names the issue, newest commit first. `pullRequest`: the newest pull request from it, or null ("no pull request"). */
export const codeBranchSchema = z.strictObject({
  repository: z.string(),
  name: z.string(),
  deleted: z.boolean(),
  pullRequest: z.nullable(
    z.strictObject({ number: z.int().check(z.positive()), state: codePullRequestStateSchema }),
  ),
  lastCommitAt: z.nullable(dbDateTime),
  commits: z.array(codeCommitSchema),
});
export type CodeBranch = z.infer<typeof codeBranchSchema>;

/** Commits that name the issue, pushed to a branch that does not ("Direct commits pushed to main in dispatch-web"). */
export const codeDirectCommitsSchema = z.strictObject({
  repository: z.string(),
  branch: z.string(),
  commits: z.array(codeCommitSchema),
});
export type CodeDirectCommits = z.infer<typeof codeDirectCommitsSchema>;

/** `GET /issues/:key/code` (every reader of the issue; 404 for a deleted issue or an Ideas project's). `connected`: the project uses a repository; false, the page draws no Code section. `counts`: exactly the rows answered (each commit once, under its first branch; a merge commit GitHub made is never a direct commit); at most 500 commits, the newest. `branchName`: what "Copy branch name" copies. */
export const codeIssueSchema = z.strictObject({
  connected: z.boolean(),
  branchName: z.string(),
  counts: z.strictObject({ pullRequests: count, commits: count }),
  pullRequests: z.array(codePullRequestSchema),
  branches: z.array(codeBranchSchema),
  direct: z.array(codeDirectCommitsSchema),
});
export type CodeIssue = z.infer<typeof codeIssueSchema>;

/* ===== Where the issue is: GET /issues/:key/environments ===== */

/** How wilco knew the issue's code reached the environment: the merged pull request's merge commit, a commit of its branch, its key in a commit message, or its pull request's number ("(#128)") in one. */
export const codeReachedHowSchema = z.enum([
  'merge_commit',
  'branch_commit',
  'key_in_message',
  'pull_request_in_message',
]);
export type CodeReachedHow = z.infer<typeof codeReachedHowSchema>;

export const codeReleaseStateSchema = z.enum(['open', 'shipped']);
export type CodeReleaseState = z.infer<typeof codeReleaseStateSchema>;

/** One environment for the issue. `reached`: the earliest arrival wilco heard (null: not there yet); `by` merged it (the first environment) or pushed it there (the others). */
export const codeIssueEnvironmentSchema = z.strictObject({
  id,
  name: z.string(),
  branch: z.string(),
  url: z.nullable(url),
  reached: z.nullable(
    z.strictObject({
      at: dbDateTime,
      sha,
      how: codeReachedHowSchema,
      pullRequest: z.nullable(z.strictObject({ number: z.int().check(z.positive()), url })),
      by: z.nullable(codeActorSchema),
    }),
  ),
});
export type CodeIssueEnvironment = z.infer<typeof codeIssueEnvironmentSchema>;

/** `GET /issues/:key/environments` (every reader of the issue): every environment in order (empty when the project has none), the release that holds the issue, and its open pull requests (the hover card's last line). */
export const codeIssueEnvironmentsSchema = z.strictObject({
  environments: z.array(codeIssueEnvironmentSchema),
  release: z.nullable(z.strictObject({ name: z.string(), state: codeReleaseStateSchema })),
  openPullRequests: z.array(
    z.strictObject({
      number: z.int().check(z.positive()),
      url,
      waitingFor: z.array(codeActorSchema),
    }),
  ),
});
export type CodeIssueEnvironments = z.infer<typeof codeIssueEnvironmentsSchema>;

/* ===== Releases ===== */

/** A release's name: it stands in the address (`/projects/DSP/releases/2.4`). */
export const codeReleaseNameSchema = z
  .string()
  .check(z.trim(), z.regex(/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/));

const environmentRef = z.strictObject({ id, name: z.string(), branch: z.string() });

/** An issue on a Releases row or a release. `section`: `fixes` for a type whose icon is `bug`, `new` for the rest (epics never join a release). `reachedAt`: when it reached the environment the row is about. */
export const codeReleaseIssueSchema = z.strictObject({
  key: issueKey,
  title: z.string(),
  type: z.strictObject({ name: z.string(), icon: typeIconSchema }),
  status: z.strictObject({ name: z.string(), color: z.string(), category: statusCategorySchema }),
  section: z.enum(['new', 'fixes']),
  reachedAt: z.nullable(dbDateTime),
});
export type CodeReleaseIssue = z.infer<typeof codeReleaseIssueSchema>;

/** A row of "Every release". `firstLine`: the description's first line of words, null when none is written. */
export const codeReleaseRowSchema = z.strictObject({
  name: z.string(),
  firstLine: z.nullable(z.string()),
  state: codeReleaseStateSchema,
  cutAt: dbDateTime,
  shippedAt: z.nullable(dbDateTime),
});
export type CodeReleaseRow = z.infer<typeof codeReleaseRowSchema>;

/** `GET /projects/:key/releases` (every reader). With fewer than two environments `cutFrom`, `shipsTo` and `next` are null and `earlier` empty. `next`: on `cutFrom`, not on `shipsTo` (what ships if `shipsTo` is promoted now), newest arrival first, with the open release when one is cut. `earlier`: for each environment before `cutFrom`, nearest first, what is on it and not on the next one. `releases`: newest first, at most 100. */
export const codeReleasesSchema = z.strictObject({
  cutFrom: z.nullable(environmentRef),
  shipsTo: z.nullable(environmentRef),
  next: z.nullable(
    z.strictObject({
      open: z.nullable(z.strictObject({ name: z.string() })),
      issues: z.array(codeReleaseIssueSchema),
    }),
  ),
  earlier: z.array(
    z.strictObject({ environment: environmentRef, issues: z.array(codeReleaseIssueSchema) }),
  ),
  releases: z.array(codeReleaseRowSchema),
});
export type CodeReleases = z.infer<typeof codeReleasesSchema>;

/** What the release page warns about: an issue Done whose pull request is still open, and an issue on the last environment that is not Done. */
export const codeReleaseWarningSchema = z.strictObject({
  kind: z.enum(['done_pull_request_open', 'shipped_not_done']),
  issues: z.array(
    z.strictObject({
      key: issueKey,
      title: z.string(),
      status: z.strictObject({
        name: z.string(),
        color: z.string(),
        category: statusCategorySchema,
      }),
      pullRequest: z.nullable(
        z.strictObject({
          number: z.int().check(z.positive()),
          waitingFor: z.array(codeActorSchema),
        }),
      ),
    }),
  ),
});
export type CodeReleaseWarning = z.infer<typeof codeReleaseWarningSchema>;

/** `GET /projects/:key/releases/:name` (every reader). `description`: Markdown, '' when none is written. `from`: the previous release and its last commit; `to`: the last commit of the cut environment it holds. `compareUrl`: GitHub's compare of the range, null without a previous release. `issues`: each with the furthest environment it reached (`where`). `version`: sent back by the description patch. */
export const codeReleaseSchema = z.strictObject({
  name: z.string(),
  version: versionSchema,
  state: codeReleaseStateSchema,
  cutFrom: environmentRef,
  shipsTo: environmentRef,
  cutAt: dbDateTime,
  cutBy: z.nullable(personRefSchema),
  shippedAt: z.nullable(dbDateTime),
  from: z.nullable(z.strictObject({ release: z.string(), sha })),
  to: sha,
  compareUrl: z.nullable(url),
  description: z.string(),
  issues: z.array(z.extend(codeReleaseIssueSchema, { where: z.nullable(z.string()) })),
  warnings: z.array(codeReleaseWarningSchema),
});
export type CodeRelease = z.infer<typeof codeReleaseSchema>;

/** `POST /projects/:key/releases` (project Member or Admin): cuts from `cutFrom`'s head. Without `name`, the newest release's name with its second number raised and the rest dropped (2.3.1 → 2.4; none → 1.0). Refused while a release is open or when nothing waits. Answers `codeReleaseSchema` with 201. */
export const codeReleaseCutSchema = z.strictObject({ name: z.optional(codeReleaseNameSchema) });
export type CodeReleaseCut = z.infer<typeof codeReleaseCutSchema>;

/** `PATCH /projects/:key/releases/:name` (project Member or Admin): the whole description. Answers `codeReleaseSchema`; 409 on a stale version. */
export const codeReleasePatchSchema = z.strictObject({
  version: versionSchema,
  description: descriptionSchema,
});
export type CodeReleasePatch = z.infer<typeof codeReleasePatchSchema>;

/** `GET /projects/:key/releases/:name/draft` (every reader): "Draft from the issues", nothing saved: an empty first line, then `### New` and `### Fixes` with `- Title (DSP-230)`, a heading only when it has issues. */
export const codeReleaseDraftSchema = z.strictObject({ description: z.string() });
export type CodeReleaseDraft = z.infer<typeof codeReleaseDraftSchema>;
