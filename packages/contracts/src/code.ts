import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { ISSUE_KEY, descriptionSchema, epicColorSchema, versionSchema } from './issues.js';
import { projectKeySchema, statusCategorySchema, storable, typeIconSchema } from './projects.js';
import { dbDateTime, eachOnce, isoDateSchema } from './sprints.js';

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

/** A GitHub author, merger, pusher or requested reviewer. Only a commit's git author carries a real name; pull request authors, mergers, reviewers and pushers come as logins, so their `name` is the newest stored commit author name with that login, otherwise the login itself. `login` null for a commit whose author has no GitHub account. No avatar. */
export const codeActorSchema = z.strictObject({ login: z.nullable(z.string()), name: z.string() });
export type CodeActor = z.infer<typeof codeActorSchema>;

/* ===== The connection, as the web may see it (never a key or a secret) ===== */

/** `none`: no GitHub App; `created`: the App exists, not installed yet; `installed`; `suspended`: GitHub suspended the installation. */
export const codeConnectionStateSchema = z.enum(['none', 'created', 'installed', 'suspended']);
export type CodeConnectionState = z.infer<typeof codeConnectionStateSchema>;

/** The organisation's one GitHub connection. `account`: the GitHub organisation or user the App belongs to. `accountType`: GitHub's kind of that account (`Organization`, or `User` for a person's own), null without an App or for one made before wilco kept it. `installUrl`: wilco's own `GET /api/v1/code/github/install` (absolute, from `WILCO_BASE_URL`; organisation Owner or Admin), which mints the one-use `state` bound to the person and answers 302 to `https://github.com/apps/<slug>/installations/new?state=…`, since GitHub passes `state` on to the setup URL only when the installation URL had one. `manageUrl` opens GitHub. `startedBy`: the name of the person who created the App from wilco, null without an App or when that is not known. */
export const codeConnectionSchema = z.strictObject({
  state: codeConnectionStateSchema,
  app: z.nullable(z.strictObject({ slug: z.string(), installUrl: url })),
  account: z.nullable(z.string()),
  accountType: z.nullable(z.enum(['User', 'Organization'])),
  startedBy: z.nullable(z.string()),
  since: z.nullable(dbDateTime),
  lastHeardAt: z.nullable(dbDateTime),
  manageUrl: z.nullable(url),
});
export type CodeConnection = z.infer<typeof codeConnectionSchema>;

/** `GET /api/v1/code/github/connect?account=dispatch-team` (organisation Owner or Admin): a page that posts the App's manifest to GitHub. `account` empty: the person's own GitHub account. `project`: an address from before GitHub moved to the organisation (code rules design, "GitHub moves to the organisation"), taken and ignored: every return lands on Organisation › GitHub. */
export const codeConnectQuery = z.strictObject({
  project: z.optional(projectKeySchema),
  account: z.optional(z.string().check(z.regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/))),
});
export type CodeConnectQuery = z.infer<typeof codeConnectQuery>;

/* ===== Repositories and the project's code settings ===== */

/** A repository of the installation. `used`: ticked for this project (only ticked repositories link keys of its issues). `usedBy`: for the project's Admin, the other live (not archived) projects that tick it, by name, oldest tick first, null for one the reader cannot read; empty for everyone else. */
export const codeRepositorySchema = z.strictObject({
  id,
  fullName: z.string(),
  url,
  used: z.boolean(),
  usedBy: z.array(z.nullable(z.string())),
});
export type CodeRepository = z.infer<typeof codeRepositorySchema>;

/** A repository of the organisation's connection, as Organisation › GitHub lists it: `usedBy` the live (not archived) projects that tick it, by name, oldest tick first, null for one the reader cannot read. */
export const codeGithubRepositorySchema = z.strictObject({
  id,
  fullName: z.string(),
  url,
  usedBy: z.array(z.nullable(z.string())),
});
export type CodeGithubRepository = z.infer<typeof codeGithubRepositorySchema>;

/** `GET /code/github` (organisation Owner or Admin; anyone else 403): the organisation's GitHub connection and every repository wilco hears, for Organisation › GitHub. */
export const codeGithubSchema = z.strictObject({
  connection: codeConnectionSchema,
  repositories: z.array(codeGithubRepositorySchema),
});
export type CodeGithub = z.infer<typeof codeGithubSchema>;

/** One webhook delivery as GitHub saw it (`GET /app/hook/deliveries`). `id`: GitHub's delivery id; `guid`: the delivery's GUID, which GitHub's "Recent deliveries" lists and redelivers by. `statusCode`: the answer GitHub got from wilco (0 when it got none, a timeout or no connection), `status` GitHub's words for it ("OK", "Invalid HTTP Response: 401"). `ok`: `statusCode` is 2xx. `action` null for an event without one (`push`). */
export const codeDeliverySchema = z.strictObject({
  id: z.string(),
  guid: z.string(),
  deliveredAt: dbDateTime,
  event: z.string(),
  action: z.nullable(z.string()),
  statusCode: z.int(),
  status: z.string(),
  redelivery: z.boolean(),
  ok: z.boolean(),
});
export type CodeDelivery = z.infer<typeof codeDeliverySchema>;

/** `none`: no GitHub App; `ok`: GitHub answered its delivery list; `unreachable`: GitHub did not answer in time or answered nonsense; `refused`: GitHub refused the App's token (401, 403, 404: the App was removed, or its key changed), or wilco cannot sign it (its key no longer opens). */
export const codeGithubHealthStateSchema = z.enum(['none', 'ok', 'unreachable', 'refused']);
export type CodeGithubHealthState = z.infer<typeof codeGithubHealthStateSchema>;

/** `GET /code/github/health` (organisation Owner or Admin; anyone else 403): the connection's webhook deliveries as GitHub saw them, read from GitHub at each request, nothing kept. `deliveries`: the last 30 at most, newest first (empty unless `ok`). `lastHeardAt`: the last delivery wilco accepted (its own record, so also when GitHub is not reached). `lastFailed`: the newest of those 30 that is not 2xx and was not delivered with success since (a later 2xx of its GUID), null when none is. `redeliverUrl`: the App's settings on GitHub where "Recent deliveries" lists each by its GUID with "Redeliver" (wilco never redelivers itself); null without an App. */
export const codeGithubHealthSchema = z.strictObject({
  state: codeGithubHealthStateSchema,
  lastHeardAt: z.nullable(dbDateTime),
  lastFailed: z.nullable(codeDeliverySchema),
  deliveries: z.array(codeDeliverySchema),
  redeliverUrl: z.nullable(url),
});
export type CodeGithubHealth = z.infer<typeof codeGithubHealthSchema>;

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

/** `GET /projects/:key/code` (every reader of the project). `repositories`: a project Admin gets every repository of the installation, others the used ones only. `hiddenTicks`: the project ticks a repository GitHub no longer lets wilco read (taken from the app, or its installation removed), kept hidden and unheard until GitHub gives it back; never which one. `version`: the project's configuration version, sent back by every command below. `nextIssueNumber`: the number the project's next issue takes, so the page's example names an issue past the last. */
export const codeProjectSchema = z.strictObject({
  version: versionSchema,
  connection: codeConnectionSchema,
  repositories: z.array(codeRepositorySchema),
  hiddenTicks: z.boolean(),
  branchPrefix: codeBranchPrefixSchema,
  environments: z.array(codeEnvironmentSchema),
  nextIssueNumber: z.int().check(z.positive()),
});
export type CodeProject = z.infer<typeof codeProjectSchema>;

/** `PATCH /projects/:key/code` (project Admin). Answers `codeProjectSchema`. */
export const codeSettingsPatchSchema = z.strictObject({
  version: versionSchema,
  branchPrefix: codeBranchPrefixSchema,
});
export type CodeSettingsPatch = z.infer<typeof codeSettingsPatchSchema>;

/** `PUT /projects/:key/code/repositories` (project Admin): the whole set of used repositories. An id outside the installations of the project's organisation's connection is 404, as an unknown id; unticking a repository an environment reads is 409 `repository_in_use`. Answers `codeProjectSchema`. */
export const codeRepositoriesPutSchema = z.strictObject({
  version: versionSchema,
  repositoryIds: z.array(id).check(z.maxLength(100), z.refine(eachOnce, { message: 'twice' })),
});
export type CodeRepositoriesPut = z.infer<typeof codeRepositoriesPutSchema>;

const environmentName = z.string().check(z.trim(), z.minLength(1), z.maxLength(30), storable());

/** `POST /projects/:key/environments` (project Admin): added last. A `repositoryId` the project does not use is 422 `{ repositoryId: 'not_used' }`, a name the project has 422 `{ name: 'taken' }`. Answers `codeProjectSchema`. Reorder is `PUT /projects/:key/environments/order` with `reorderSchema`; remove is `DELETE /projects/:key/environments/:id` with `versionedSchema`. */
export const codeEnvironmentCreateSchema = z.strictObject({
  version: versionSchema,
  name: environmentName,
  repositoryId: id,
  branch: codeBranchPatternSchema,
  url: z.optional(z.nullable(url)),
});
export type CodeEnvironmentCreate = z.infer<typeof codeEnvironmentCreateSchema>;

/** `PATCH /projects/:key/environments/:id` (project Admin): the same refusals as the create. Answers `codeProjectSchema`. `DELETE` of an environment a release points at is 409 `environment_in_use`. */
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

/** A branch whose name names the issue, with its commits, or a branch that does not, with only its commits that name the issue; newest commit first. `pullRequest`: the newest pull request from it, or null ("no pull request"), with the branch it goes into (`base`). `pushedSinceMerge`: that pull request is merged, and commits of the issue were first pushed to the branch after its last merge into `base` (a merge takes what reached the branch before it, as the epic's branch counts "in main"): they are not in `base` yet. */
export const codeBranchSchema = z.strictObject({
  repository: z.string(),
  name: z.string(),
  deleted: z.boolean(),
  pullRequest: z.nullable(
    z.strictObject({
      number: z.int().check(z.positive()),
      state: codePullRequestStateSchema,
      base: z.string(),
    }),
  ),
  pushedSinceMerge: z.boolean(),
  lastCommitAt: z.nullable(dbDateTime),
  commits: z.array(codeCommitSchema),
});
export type CodeBranch = z.infer<typeof codeBranchSchema>;

/** Commits that name the issue, pushed straight to a main branch: the repository's default branch or a branch one of the project's environments reads ("Direct commits pushed to main in dispatch-web"). */
export const codeDirectCommitsSchema = z.strictObject({
  repository: z.string(),
  branch: z.string(),
  commits: z.array(codeCommitSchema),
});
export type CodeDirectCommits = z.infer<typeof codeDirectCommitsSchema>;

/** `GET /issues/:key/code` (every reader of the issue; 404 for a deleted issue or an Ideas project's). `connected`: the project uses a repository; false, the page draws no Code section. `counts`: exactly the rows answered (each commit once, under its first branch); at most 500 commits, the newest. Never a direct commit: a merge commit GitHub made, a commit whose SHA is a pull request's `merge_commit_sha` in the same repository (a squash or merge of a pull request; a join at read time, so it holds when the push arrived first), or a copy of a branch commit of the same issue (same author, first line and author time: a rebase merge). `branchName`: what "Copy branch name" copies. */
/** An epic's Code card row (epic branch design, "The epic page: one row"), read with the epic's code so the row comes with the card: per used repository where the epic has a branch, its name, how it was found, its open or draft pull request into the default branch and its newest merge into it (`merges`, at most one); `unbranched`, the used repositories without one, for the card's ⋯. */
export const codeEpicRowSchema = z.strictObject({
  repositories: z.array(
    z.strictObject({
      repository: z.string(),
      branch: z.string(),
      found: z.enum(['key', 'hand']),
      intoMain: z.nullable(
        z.strictObject({
          number: z.int().check(z.positive()),
          state: z.enum(['open', 'draft']),
        }),
      ),
      merges: z.array(
        z.strictObject({ number: z.int().check(z.positive()), mergedAt: dbDateTime }),
      ),
    }),
  ),
  unbranched: z.array(z.string()),
});
export type CodeEpicRow = z.infer<typeof codeEpicRowSchema>;

/** `epicBranch`: an epic's row, only on an epic of a connected project. */
export const codeIssueSchema = z.strictObject({
  connected: z.boolean(),
  branchName: z.string(),
  counts: z.strictObject({ pullRequests: count, commits: count }),
  pullRequests: z.array(codePullRequestSchema),
  branches: z.array(codeBranchSchema),
  direct: z.array(codeDirectCommitsSchema),
  epicBranch: z.optional(codeEpicRowSchema),
});
export type CodeIssue = z.infer<typeof codeIssueSchema>;

/* ===== The epic's branch: GET /issues/:key/epic-branch (design 2026-12-18-wilco-epic-branch) ===== */

/** A child's standing in one repository, the first that holds: `in` (a pull request naming it merged into the epic's branch), `pushed` (a commit naming it first pushed to the epic's branch), `skipped` (a pull request naming it merged straight into the default branch), `way` (an open or draft pull request into the epic's branch), `branch` (a branch named with it, no pull request from it), `closed` (a pull request into the epic's branch closed without merging), `outside` (its own code goes elsewhere: a pull request into another branch, or a commit on another branch with no pull request; `branchName` says where). A pull request whose head is the epic's branch or the default branch is never a child's, nor is such a pull request's merge commit. */
export const codeEpicStandingSchema = z.enum([
  'in',
  'pushed',
  'skipped',
  'way',
  'branch',
  'closed',
  'outside',
]);
export type CodeEpicStanding = z.infer<typeof codeEpicStandingSchema>;

/** A child's part in one repository. `at`: the merge (in, skipped), the push (pushed), the opening (way), the branch's last commit (branch), the closing (closed), or the pull request's last change or the commit's push (outside). `pullRequest`: the one the standing names (`mergedBy` for a merged one: "Straight into main with #139 · 14 Dec by Olek B."), `commit` for `pushed` (and `outside` with no pull request), `branchName` for `branch` (and for `outside`: the pull request's base or the commit's branch). `inMain`: for `in` and `pushed`, the number of the first merge of the epic's branch into the default branch at or after `at`, or null (only in the branch). */
export const codeEpicPartSchema = z.strictObject({
  key: issueKey,
  standing: codeEpicStandingSchema,
  at: dbDateTime,
  pullRequest: z.nullable(
    z.strictObject({
      number: z.int().check(z.positive()),
      state: codePullRequestStateSchema,
      url,
      waitingFor: z.array(codeActorSchema),
      mergedBy: z.nullable(codeActorSchema),
    }),
  ),
  commit: z.nullable(z.strictObject({ sha, url })),
  branchName: z.nullable(z.string()),
  inMain: z.nullable(z.int().check(z.positive())),
});
export type CodeEpicPart = z.infer<typeof codeEpicPartSchema>;

/** The epic's branch in one repository the project uses. `found`: by the epic's key in its name, or set by hand. `startedAt`: when wilco first heard of it (else the first pull request into it), or null. `defaultBranch`: the repository's (`main` when GitHub has not said). `intoMain`: the open or draft pull request from it into the default branch; `merges`: the merged ones, newest first. `parts`: the children's parts here. `loose`: commits first pushed to it that name no issue ("Commits that name no issue"), newest first, at most 100. */
export const codeEpicRepositorySchema = z.strictObject({
  repository: z.string(),
  branch: z.string(),
  found: z.enum(['key', 'hand']),
  deleted: z.boolean(),
  startedAt: z.nullable(dbDateTime),
  defaultBranch: z.string(),
  intoMain: z.nullable(
    z.strictObject({
      number: z.int().check(z.positive()),
      state: z.enum(['open', 'draft']),
      url,
      openedAt: dbDateTime,
      waitingFor: z.array(codeActorSchema),
    }),
  ),
  merges: z.array(
    z.strictObject({
      number: z.int().check(z.positive()),
      url,
      mergedAt: dbDateTime,
      mergedBy: z.nullable(codeActorSchema),
    }),
  ),
  parts: z.array(codeEpicPartSchema),
  loose: z.array(
    z.strictObject({
      sha,
      firstLine: z.string(),
      author: codeActorSchema,
      at: dbDateTime,
      url,
      inMain: z.nullable(z.int().check(z.positive())),
    }),
  ),
});
export type CodeEpicRepository = z.infer<typeof codeEpicRepositorySchema>;

/** `GET /issues/:key/epic-branch` (every reader of the issue; 404 for a standard issue, a deleted one or an Ideas project's, as the issue's code). `connected` false (the project uses no repository): every array empty and the web draws nothing. `repositories`: one per used repository where the epic has a branch; `unbranched`: the used repositories where it has none. `children`: every live child in the epic list's order; `named`: something in a used repository names it ("No code yet" is a child not named). The API answers data; the web builds the words and the share. */
export const codeEpicBranchSchema = z.strictObject({
  connected: z.boolean(),
  epic: z.strictObject({
    key: issueKey,
    title: z.string(),
    color: epicColorSchema,
    project: z.strictObject({ key: projectKeySchema, name: z.string() }),
  }),
  repositories: z.array(codeEpicRepositorySchema),
  unbranched: z.array(z.string()),
  children: z.array(
    z.strictObject({
      key: issueKey,
      title: z.string(),
      done: z.boolean(),
      named: z.boolean(),
      assignee: z.nullable(personRefSchema),
    }),
  ),
});
export type CodeEpicBranch = z.infer<typeof codeEpicBranchSchema>;

/** `PUT /issues/:key/epic-branch` (whoever may edit the epic; 409 `project_archived` in an archived project): sets the epic's branch in a repository the project uses, or clears the setting (`branch: null`) so it is found by the key again. Refused 422 `validation_failed` with `repository: 'not_used'`, `branch: 'default_branch'`, or `branch: 'not_offered'` (a branch the choices do not offer, unless it is the one already set). Answers `codeEpicBranchSchema`. */
export const codeEpicBranchSetSchema = z.strictObject({
  repository: z.string().check(z.minLength(1), z.maxLength(200)),
  branch: z.nullable(
    z.string().check(
      z.minLength(1),
      z.maxLength(255),
      z.regex(/^\S+$/),
      z.refine((b) => !b.includes('..'), { message: 'git' }),
    ),
  ),
});
export type CodeEpicBranchSet = z.infer<typeof codeEpicBranchSetSchema>;

/** `GET /issues/:key/epic-branch/choices` (every reader of the epic): per repository the project uses, the branch set by hand or null, and the branches the form offers: the base branches of its pull requests that name an issue of the epic's own project, other than its default branch, newest pull request first, at most 50. */
export const codeEpicBranchChoicesSchema = z.strictObject({
  repositories: z.array(
    z.strictObject({
      repository: z.string(),
      set: z.nullable(z.string()),
      offered: z.array(z.string()),
    }),
  ),
});
export type CodeEpicBranchChoices = z.infer<typeof codeEpicBranchChoicesSchema>;

/* ===== Where the issue is: GET /issues/:key/environments ===== */

/** How wilco knew the issue's code reached the environment: the merged pull request's merge commit (also when the push came before the `pull_request` closed event), a commit of its branch, its key in a commit message, its pull request's number ("(#128)") in one, or a promotion from the environment before (a merged pull request from that environment's branch into this one's, or a branch created at a commit already seen there). */
export const codeReachedHowSchema = z.enum([
  'merge_commit',
  'branch_commit',
  'key_in_message',
  'pull_request_in_message',
  'promotion',
]);
export type CodeReachedHow = z.infer<typeof codeReachedHowSchema>;

/** A release's state (release planning design, "A release's states"), derived: `planned` (not cut), `open` (cut by environments, not shipped), `shipped`. */
export const codeReleaseStateSchema = z.enum(['planned', 'open', 'shipped']);
export type CodeReleaseState = z.infer<typeof codeReleaseStateSchema>;

/** One environment for the issue. `reached`: the earliest arrival wilco heard (null: not there yet); `by`: on the first environment, who merged its pull request (`pullRequest` set) or pushed it there straight (none); on the others, who pushed or promoted it there. */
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

/* ===== Releases (release planning design, docs/superpowers/specs/2026-12-03-wilco-release-planning-design.md) ===== */

/** A release's name: it stands in the address (`/projects/DSP/releases/2.4`). `next` and `none` are words of the API (`GET …/releases/next`, `set_release`'s `none`), refused as names with 422 `name: 'reserved'` by the service, since this schema's refusal would only say `invalid_format`. */
export const codeReleaseNameSchema = z
  .string()
  .check(z.trim(), z.regex(/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/));
export const RESERVED_RELEASE_NAMES: readonly string[] = ['next', 'none'];
export const isReservedReleaseName = (name: string): boolean =>
  RESERVED_RELEASE_NAMES.includes(name.toLowerCase());

/** `branch`: the environment's branch or pattern as set (`release/*`). */
const environmentRef = z.strictObject({ id, name: z.string(), branch: z.string() });

/** How a release ships: by Done (fewer than two environments) or by environments. */
export const codeReleaseModeSchema = z.enum(['done', 'environments']);
export type CodeReleaseMode = z.infer<typeof codeReleaseModeSchema>;

/** The status counts of a release's issues, which the web draws only as the share bar (floored percentages), never as numbers. */
export const codeReleaseCountsSchema = z.strictObject({
  todo: count,
  inProgress: count,
  done: count,
});
export type CodeReleaseCounts = z.infer<typeof codeReleaseCountsSchema>;

/** How an issue came into a release (design, "How an issue is in a release"): `planned` by a person, `cut` by fact at Ship or Cut (also the next release's computed fact set, with `at` null), `after` by fact into an open release, `moved` by a suggestion's Move, `carried` as unfinished work at Ship or Cut. `by`: who added it (null for wilco); `at`: when; `from`: the release it came from; `epic`: added with that epic's issues; `joinedAt`: when it became Done (by Done) or reached `cutFrom` (by environments). */
export const codeReleaseAddedSchema = z.enum(['planned', 'cut', 'after', 'moved', 'carried']);
export type CodeReleaseAdded = z.infer<typeof codeReleaseAddedSchema>;
export const codeReleaseHowSchema = z.strictObject({
  added: codeReleaseAddedSchema,
  by: z.nullable(personRefSchema),
  at: z.nullable(dbDateTime),
  from: z.nullable(z.string()),
  epic: z.nullable(z.strictObject({ key: issueKey, title: z.string() })),
  joinedAt: z.nullable(dbDateTime),
});
export type CodeReleaseHow = z.infer<typeof codeReleaseHowSchema>;

/** A release's row group, by status category. */
export const codeReleaseGroupSchema = z.enum(['not_started', 'in_progress', 'done']);
export type CodeReleaseGroup = z.infer<typeof codeReleaseGroupSchema>;

/** An issue on a Releases row or a release. `section`: `fixes` for a type whose icon is `bug`, `new` for the rest (epics never join a release). `reachedAt`: when it reached the environment the row is about; in a project releasing by Done, when it reached Done. */
export const codeReleaseIssueSchema = z.strictObject({
  key: issueKey,
  title: z.string(),
  type: z.strictObject({ name: z.string(), icon: typeIconSchema }),
  status: z.strictObject({ name: z.string(), color: z.string(), category: statusCategorySchema }),
  section: z.enum(['new', 'fixes']),
  reachedAt: z.nullable(dbDateTime),
});
export type CodeReleaseIssue = z.infer<typeof codeReleaseIssueSchema>;

/** A row of "Every release" (open and shipped only). `firstLine`: the description's first line of words, null when none is written. */
export const codeReleaseRowSchema = z.strictObject({
  name: z.string(),
  firstLine: z.nullable(z.string()),
  state: codeReleaseStateSchema,
  cutAt: dbDateTime,
  shippedAt: z.nullable(dbDateTime),
});
export type CodeReleaseRow = z.infer<typeof codeReleaseRowSchema>;

/** A planned release as Releases shows it: the next one's card and each later one. `target`: its target day; `targetSetAt`: when it was set. */
export const codeReleaseSummarySchema = z.strictObject({
  name: z.string(),
  firstLine: z.nullable(z.string()),
  target: z.nullable(isoDateSchema),
  targetSetAt: z.nullable(dbDateTime),
  counts: codeReleaseCountsSchema,
});
export type CodeReleaseSummary = z.infer<typeof codeReleaseSummarySchema>;

/** `GET /projects/:key/releases` (every reader). `next`: the next release, always one in a delivery project. `takes`: Ship or Cut of it would take something now (false while another release is open by environments), so the web shows the button only then. `open`: the open release by environments. `later`: the other planned releases, oldest first. `earlier` ("On dev"): for each environment before `cutFrom`, nearest first, what is on it and not on the next one, with the planned release that holds each (`release`). `releases`: the open and shipped ones, newest cut first, at most 100. By Done, `cutFrom`, `shipsTo` and `open` are null and `earlier` empty. */
export const codeReleasesSchema = z.strictObject({
  mode: codeReleaseModeSchema,
  cutFrom: z.nullable(environmentRef),
  shipsTo: z.nullable(environmentRef),
  next: codeReleaseSummarySchema,
  takes: z.boolean(),
  open: z.nullable(codeReleaseSummarySchema),
  later: z.array(codeReleaseSummarySchema),
  earlier: z.array(
    z.strictObject({
      environment: environmentRef,
      issues: z.array(z.extend(codeReleaseIssueSchema, { release: z.nullable(z.string()) })),
    }),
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

/** What a suggestion rests on (design, "What counts as evidence"), a snapshot taken when it was written: the branch whose name holds the key, the pull request from it, and the commit that names the issue with how it matched. `commit.environment` is where the code is now (`cutFrom`); when it came there by promotion, the commit is the one that matched on an earlier environment, named by `matchedOn` (null when it matched on `environment` itself). `message`: the commit's first line, null when wilco never saw it. */
export const codeReleaseEvidenceSchema = z.strictObject({
  branch: z.nullable(z.strictObject({ repository: z.string(), name: z.string() })),
  pullRequest: z.nullable(
    z.strictObject({
      repository: z.string(),
      number: z.int().check(z.positive()),
      url,
      base: z.string(),
      mergedAt: z.nullable(dbDateTime),
      mergedBy: z.nullable(z.string()),
    }),
  ),
  commit: z.nullable(
    z.strictObject({
      sha,
      how: codeReachedHowSchema,
      environment: z.string(),
      matchedOn: z.nullable(z.string()),
      message: z.nullable(z.string()),
      at: dbDateTime,
    }),
  ),
});
export type CodeReleaseEvidence = z.infer<typeof codeReleaseEvidenceSchema>;

/** A suggestion from the code (design, "Suggestions and the keep rule"): the issue is planned for `from`, but its code goes out with `to` (`toState` that release's state now). `strong`: a branch or a pull request names the issue; `weak`: only a commit message does ("This may be a stray reference"). `answer` null while pending; `keep` kept by `answeredBy`. */
export const codeReleaseSuggestionSchema = z.strictObject({
  id,
  issue: z.strictObject({
    key: issueKey,
    title: z.string(),
    status: z.strictObject({ name: z.string(), color: z.string(), category: statusCategorySchema }),
  }),
  from: z.string(),
  to: z.string(),
  toState: codeReleaseStateSchema,
  strength: z.enum(['strong', 'weak']),
  evidence: codeReleaseEvidenceSchema,
  answer: z.nullable(z.enum(['move', 'keep'])),
  answeredBy: z.nullable(personRefSchema),
  answeredAt: z.nullable(dbDateTime),
});
export type CodeReleaseSuggestion = z.infer<typeof codeReleaseSuggestionSchema>;

/** A customer's request a release names (solved-when-shipped design, "The release page and the Ship dialog"): on a planned or open release, a request not told yet whose fix has an issue in it; on a shipped one, a request it told (`told_release_id`). `mark`: the company's short name, else its name. `people`: who gets the mail by its own rule (none once the request is not live); on a shipped release, who got it. `fixedBy`: the issues of its fix in this release, the request itself left out (`self`: it is in it). `hears`, the first that applies: `told` (a shipped release), `at_done` (its project tells at Done), `fix_open` (an issue of its fix in this release is not Done), `request_open`, `later` (another release, `later` by name, or work the reader cannot read, null; `reopened`: the key of a readable blocker open again since the request's Done, which it waits for first), `nobody` (no one to mail), `ship`; `hears` reads as if the unfinished issues move on (the Ship dialog's default). `whenOut`, by Done on a release not shipped: whether the ship tells it when they are taken out of any release instead, `ship` (by its own telling) or `pass` (taken out, they hold nothing, so the minute pass tells it about 10 minutes later), null when it still waits. `laterEnvironment`: `later` names an environment (another project's, after its name), not a release. `toldAt`: when it was told, on a shipped release; `closed`: it was told as closed (a won't-do request). */
export const codeReleaseCustomerSchema = z.strictObject({
  key: issueKey,
  title: z.string(),
  number: z.int(),
  company: z.strictObject({ name: z.string(), mark: z.string() }),
  people: z.array(z.string()),
  fixedBy: z.array(issueKey),
  self: z.boolean(),
  hears: z.enum(['ship', 'later', 'fix_open', 'request_open', 'at_done', 'nobody', 'told']),
  whenOut: z.nullable(z.enum(['ship', 'pass'])),
  later: z.nullable(z.string()),
  laterEnvironment: z.boolean(),
  reopened: z.nullable(issueKey),
  toldAt: z.nullable(dbDateTime),
  closed: z.boolean(),
});
export type CodeReleaseCustomer = z.infer<typeof codeReleaseCustomerSchema>;

/** `GET /projects/:key/releases/:name` (every reader; `:name` may be `next`). `next`: it is the project's next release. `target`/`targetSetAt` and `plannedBy` (null: wilco made it). `cutFrom`/`shipsTo`: where it is cut from and ships to; a planned release by environments names the project's environments now. `cutAt` null while planned. `from`: the previous cut release and its last commit; `to`, `toBranch`, `compareUrl` as before. `counts`: its issues' status counts (the share bar). `issues`: each with the furthest environment it reached (`where`), how it came in (`how`), its group and, on the next release, whether Ship or Cut would leave it behind (`unfinished`: not Done by Done, not on `cutFrom` by environments). The next release's issues include its computed fact set. `suggestions`: pending and kept ones in both directions (to this release, and for its issues to another), by environments only. `customers`: the customers' requests it names, those of a project the reader cannot read left out, `customersHidden` true when any was; `hiddenHear`: whether someone hears at this ship among those left out, as the unfinished issues move on and as they are taken out (by Done, a release not shipped). `version`: sent back by the patch. */
export const codeReleaseSchema = z.strictObject({
  name: z.string(),
  version: versionSchema,
  state: codeReleaseStateSchema,
  next: z.boolean(),
  target: z.nullable(isoDateSchema),
  targetSetAt: z.nullable(dbDateTime),
  plannedBy: z.nullable(personRefSchema),
  cutFrom: z.nullable(environmentRef),
  shipsTo: z.nullable(environmentRef),
  cutAt: z.nullable(dbDateTime),
  cutBy: z.nullable(personRefSchema),
  shippedAt: z.nullable(dbDateTime),
  from: z.nullable(z.strictObject({ release: z.string(), sha })),
  to: z.nullable(sha),
  toBranch: z.nullable(z.string()),
  compareUrl: z.nullable(url),
  description: z.string(),
  counts: codeReleaseCountsSchema,
  issues: z.array(
    z.extend(codeReleaseIssueSchema, {
      where: z.nullable(z.string()),
      how: codeReleaseHowSchema,
      group: codeReleaseGroupSchema,
      unfinished: z.boolean(),
    }),
  ),
  suggestions: z.array(codeReleaseSuggestionSchema),
  warnings: z.array(codeReleaseWarningSchema),
  customers: z.array(codeReleaseCustomerSchema),
  customersHidden: z.boolean(),
  hiddenHear: z.strictObject({ move: z.boolean(), out: z.boolean() }),
});
export type CodeRelease = z.infer<typeof codeReleaseSchema>;

/** `POST /projects/:key/releases` (project Member or Admin): plans a later release. Without `name`, the rule's next name after the newest planned release (else the newest cut one), skipping taken names. Refused with 409 `release_name_taken`, 422 `name: 'reserved'`. Answers `codeReleaseSchema` with 201. */
export const codeReleasePlanSchema = z.strictObject({
  name: z.optional(codeReleaseNameSchema),
  target: z.optional(z.nullable(isoDateSchema)),
});
export type CodeReleasePlan = z.infer<typeof codeReleasePlanSchema>;

/** `PATCH /projects/:key/releases/:name` (project Member or Admin), with the release's version: the whole description, and while it is planned its name and target (`null` clears it). A name or target of a cut release is 409 `release_not_planned`; a taken name 409 `release_name_taken`. Answers `codeReleaseSchema`; 409 `version_conflict` on a stale version. */
export const codeReleasePatchSchema = z.strictObject({
  version: versionSchema,
  description: z.optional(descriptionSchema),
  name: z.optional(codeReleaseNameSchema),
  target: z.optional(z.nullable(isoDateSchema)),
});
export type CodeReleasePatch = z.infer<typeof codeReleasePatchSchema>;

/** `POST /projects/:key/releases/:name/ship` (project Member or Admin; the real name only, never `next`): Ship by Done or Cut by environments. `unfinished`: what happens to the planned issues it leaves behind, moved to the release after it (made when there is none) or taken out of any release. Refused with 409 `release_not_next`, `release_open`, `nothing_to_cut`. Answers `codeReleaseSchema`. */
export const codeReleaseShipSchema = z.strictObject({ unfinished: z.enum(['move', 'out']) });
export type CodeReleaseShip = z.infer<typeof codeReleaseShipSchema>;

/** `PUT /projects/:key/release-issues` (project Member or Admin): puts issues into a planned release (`next` for the next one) or takes them out of theirs (`null`, they then stay out until planned). Exactly one of `keys` and `epic` (the epic's open issues in no release; those planned elsewhere stay and are named). Idempotent. */
export const codeReleaseIssuesSchema = z
  .strictObject({
    release: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(40))),
    keys: z.optional(
      z
        .array(issueKey)
        .check(z.minLength(1), z.maxLength(100), z.refine(eachOnce, { message: 'twice' })),
    ),
    epic: z.optional(issueKey),
  })
  .check(
    z.refine((body) => (body.keys === undefined) !== (body.epic === undefined), {
      message: 'one',
      path: ['keys'],
    }),
  );
export type CodeReleaseIssues = z.infer<typeof codeReleaseIssuesSchema>;
/** Its answer: the keys whose release changed, with the request that changed them (`move`: Undo names it once per issue), and those that stayed where they were planned (the epic add only). */
export const codeReleaseIssuesAnswerSchema = z.strictObject({
  moved: z.array(issueKey),
  stayed: z.array(z.strictObject({ key: issueKey, release: z.string() })),
  move: z.uuid(), // the request that wrote it, which Undo names (`POST /projects/:key/undo`), as a planning move answers it
});
export type CodeReleaseIssuesAnswer = z.infer<typeof codeReleaseIssuesAnswerSchema>;

/** `POST /projects/:key/release-suggestions/:id` (project Member or Admin): Move or Keep, idempotent for the same answer; a different answer to an answered suggestion is 409 `suggestion_answered`. `DELETE …/release-suggestions/:id/answer` is Keep's Undo. Both answer the suggestion. */
export const codeSuggestionAnswerSchema = z.strictObject({ answer: z.enum(['move', 'keep']) });
export type CodeSuggestionAnswer = z.infer<typeof codeSuggestionAnswerSchema>;
export const codeSuggestionAnsweredSchema = z.strictObject({
  suggestion: codeReleaseSuggestionSchema,
  move: z.uuid(), // the request that wrote it, which Undo names (`POST /projects/:key/undo`), as a planning move answers it
});
export type CodeSuggestionAnswered = z.infer<typeof codeSuggestionAnsweredSchema>;

/** `GET /projects/:key/releases/:name/draft` (every reader): "Draft from the issues", nothing saved: only `### New` and `### Fixes` with `- Title (DSP-230)`, a heading only when it has issues. No empty first line (Markdown drops it): the editor adds the hinted first line itself (`leadLine`). */
export const codeReleaseDraftSchema = z.strictObject({ description: z.string() });
export type CodeReleaseDraft = z.infer<typeof codeReleaseDraftSchema>;

/** The risk word (design, "The risk word"): on the next release only, from two calendar days before its target through the target day, while an issue has not started. `today` and `target` are calendar days (`YYYY-MM-DD`): the viewer's in the web, UTC in MCP. Answers how far ahead the target is (0 today, 1 tomorrow, 2), or null. */
export function releaseRisk(
  target: string | null,
  counts: { todo: number },
  today: string,
): 0 | 1 | 2 | null {
  if (target === null || counts.todo === 0) return null;
  const days = Math.round(
    (Date.parse(`${target}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  return days === 0 || days === 1 || days === 2 ? days : null;
}

/** `GET /issues/:key/environments` (every reader of the issue): every environment in order (empty when the project has none), the release that holds the issue (`next`: it is the project's next release; `target` its target day; `byFact`: no stored row holds it, it is in the next release's fact set, by Done or on `cutFrom`, as the release page lists it: release planning design, "Plan versus fact"), the planned releases for the Details picker (oldest first, the next one first), the issue's pending or kept suggestion (by environments only), and its open pull requests (the hover card's last line). */
export const codeIssueEnvironmentsSchema = z.strictObject({
  environments: z.array(codeIssueEnvironmentSchema),
  release: z.nullable(
    z.strictObject({
      name: z.string(),
      state: codeReleaseStateSchema,
      next: z.boolean(),
      target: z.nullable(isoDateSchema),
      byFact: z.boolean(),
    }),
  ),
  planned: z.array(
    z.strictObject({ name: z.string(), target: z.nullable(isoDateSchema), next: z.boolean() }),
  ),
  suggestion: z.nullable(codeReleaseSuggestionSchema),
  openPullRequests: z.array(
    z.strictObject({
      number: z.int().check(z.positive()),
      url,
      waitingFor: z.array(codeActorSchema),
    }),
  ),
});
export type CodeIssueEnvironments = z.infer<typeof codeIssueEnvironmentsSchema>;

/* ===== Refusals: the 409 codes the web turns into words ===== */

/** 409 `{ code }` of the code, environment and release commands. Field refusals are 422 `validation_failed` with one code per field, as elsewhere: `name: 'taken'` and `repositoryId: 'not_used'` (environments), `branchPrefix` with zod's code (`invalid_format`, `too_big` or `custom`; all read "A prefix is empty or ends in /, with letters, digits, . _ - only."). `nothing_to_cut` is not For you's `nothing_waits`. */
export const codeRefusalSchema = z.enum([
  'release_open',
  'nothing_to_cut',
  'release_not_next', // "Only the next release ships."
  'release_not_planned', // "Only a planned release changes its name or target."
  'suggestion_answered',
  'release_name_taken',
  'environment_in_use', // "A release uses it."
  'repository_in_use', // "An environment reads it."
  'rule_exists', // "Another rule already does this."
  'too_many_rules', // at most CODE_RULES_MAX a project
]);
export type CodeRefusal = z.infer<typeof codeRefusalSchema>;

/* ===== Rules that move issues with their code (design 2026-12-11-wilco-code-rules) ===== */

/** What a rule hears (decision 3): a branch named with the key first pushed, or deleted while no pull request from it is open or merged (work given up); a pull request opened as a draft, ready for review, asked to review, merged, closed without merging; the code reaching an environment. */
export const codeRuleTriggerSchema = z.enum([
  'branch_pushed',
  'branch_deleted',
  'pr_draft',
  'pr_ready',
  'pr_review',
  'pr_merged',
  'pr_closed',
  'reached',
]);
export type CodeRuleTrigger = z.infer<typeof codeRuleTriggerSchema>;
/** The pull request triggers, which may name the base branch (pattern) they hear. */
export const CODE_RULE_PULL_TRIGGERS: readonly CodeRuleTrigger[] = [
  'pr_draft',
  'pr_ready',
  'pr_review',
  'pr_merged',
  'pr_closed',
];
/** `forward` "Only forward" (the default), `back` "Forward or back, never out of Done", `reopen` "Also out of Done" (decision 5). */
export const codeRuleDirectionSchema = z.enum(['forward', 'back', 'reopen']);
export type CodeRuleDirection = z.infer<typeof codeRuleDirectionSchema>;
/** Why a rule left an issue where it was (decision 5's guards, in their order; `has_pull_request`: a deleted branch has a pull request open or merged, so its work was not given up), or `failed`: wilco could not work the run after its tries (decision 10). */
export const codeRuleReasonSchema = z.enum([
  'person_moved',
  'not_forward',
  'in_done',
  'epic',
  'weak_reference',
  'other_pr_open',
  'workflow',
  'resolution',
  'rule_off',
  'archived',
  'deleted',
  'merged_elsewhere',
  'already_there',
  'failed',
  'has_pull_request',
]);
export type CodeRuleReason = z.infer<typeof codeRuleReasonSchema>;
/** At most this many rules a project (decision 9). */
export const CODE_RULES_MAX = 20;

/** What made a rule work, as it was then (kept in the move's history row, so a rule renamed or removed later still reads as it did): the trigger, the pull request (`number`, `url`) or branch or environment, and the GitHub login who did it. */
export const codeRuleCauseSchema = z.object({
  trigger: codeRuleTriggerSchema,
  repository: z.nullable(z.string()),
  number: z.nullable(z.int()),
  title: z.nullable(z.string()),
  url: z.nullable(z.string()),
  login: z.nullable(z.string()),
  branch: z.nullable(z.string()),
  environment: z.nullable(z.string()),
  sha: z.nullable(z.string()),
});
export type CodeRuleCause = z.infer<typeof codeRuleCauseSchema>;

/** A rule as it is written (add, change, the suggested set, the dry run). `basePattern`: the pull request triggers only, null for any branch (required for `pr_merged`); `environmentId`: `reached` only. `resolution`: when the status asks one. */
export const codeRuleDraftSchema = z.strictObject({
  trigger: codeRuleTriggerSchema,
  basePattern: z.nullable(codeBranchPatternSchema),
  environmentId: z.nullable(id),
  toStatusId: id,
  resolution: z.nullable(z.string().check(z.minLength(1), z.maxLength(60))),
  direction: codeRuleDirectionSchema,
});
export type CodeRuleDraft = z.infer<typeof codeRuleDraftSchema>;

/** One of a rule's last lines ("Recent"): `moved` from one status to another, or `skipped` with the reason; `already_there` is never listed. */
export const codeRuleRunSchema = z.strictObject({
  issue: z.strictObject({ key: issueKey, title: z.string() }),
  state: z.enum(['moved', 'skipped']),
  reason: z.nullable(codeRuleReasonSchema),
  from: z.nullable(z.string()),
  to: z.nullable(z.string()),
  cause: codeRuleCauseSchema,
  at: dbDateTime,
});
export type CodeRuleRun = z.infer<typeof codeRuleRunSchema>;

/** A project's rule, in list order. `name`: its short name, as Activity quotes it ("Merged into main"). `offReason`: switched off by a retired status or a removed environment (then `enabled` is false). `recent`: its last five lines, newest first. */
export const codeRuleSchema = z.strictObject({
  id,
  position: count,
  name: z.string(),
  trigger: codeRuleTriggerSchema,
  basePattern: z.nullable(z.string()),
  environment: z.nullable(z.strictObject({ id, name: z.string() })),
  toStatus: z.strictObject({ id, name: z.string() }),
  resolution: z.nullable(z.string()),
  direction: codeRuleDirectionSchema,
  enabled: z.boolean(),
  offReason: z.nullable(z.enum(['status_retired', 'environment_removed'])),
  recent: z.array(codeRuleRunSchema),
});
export type CodeRule = z.infer<typeof codeRuleSchema>;

/** `GET /projects/:key/code/rules` (every reader of a delivery project) and every rule command's answer. `suggested`: while the project has no rule, the set built from its statuses and environments (decision 7), each off until ticked. `version`: the project's configuration version, sent back by every command. */
export const codeRulesSchema = z.strictObject({
  version: versionSchema,
  rules: z.array(codeRuleSchema),
  suggested: z.array(codeRuleDraftSchema),
});
export type CodeRules = z.infer<typeof codeRulesSchema>;

/** `POST /projects/:key/code/rules` (project Admin): one rule or several (the ticked suggestions), each added last and on. The same trigger and condition twice is 409 `rule_exists`; past CODE_RULES_MAX 409 `too_many_rules`; a status not the project's 422 `{ toStatusId: 'unknown' }`, an environment 422 `{ environmentId: 'unknown' }`, a resolution its status does not offer 422 `{ resolution: 'invalid_value' }` (or `required`). */
export const addCodeRulesSchema = z.strictObject({
  version: versionSchema,
  rules: z.array(codeRuleDraftSchema).check(z.minLength(1), z.maxLength(10)),
});
export type AddCodeRules = z.infer<typeof addCodeRulesSchema>;

/** `PATCH /projects/:key/code/rules/:id` (project Admin): the rule as written now, or only its switch. Switching on a rule a removal switched off asks for its status or environment again (the same 422s). */
export const changeCodeRuleSchema = z.strictObject({
  version: versionSchema,
  rule: z.optional(codeRuleDraftSchema),
  enabled: z.optional(z.boolean()),
});
export type ChangeCodeRule = z.infer<typeof changeCodeRuleSchema>;

/** `POST /projects/:key/code/rules/preview` (project Admin): "On recent code", a draft rule judged against what wilco stored, now; nothing is stored. */
export const codeRulePreviewSchema = z.strictObject({ rule: codeRuleDraftSchema });
export type CodeRulePreview = z.infer<typeof codeRulePreviewSchema>;

/** One line of "On recent code": the event (`at` null for a pull request open now, whose readiness wilco has no time for) and what the rule would do to one issue now: `move` from one status to another, `stay` with the reason, `there` already. */
export const codeRuleTrialSchema = z.strictObject({
  cause: codeRuleCauseSchema,
  at: z.nullable(dbDateTime),
  issue: z.strictObject({ key: issueKey, title: z.string() }),
  outcome: z.enum(['move', 'stay', 'there']),
  reason: z.nullable(codeRuleReasonSchema),
  from: z.string(),
  to: z.string(),
});
export type CodeRuleTrial = z.infer<typeof codeRuleTrialSchema>;
/** The dry run's answer: up to ten lines, newest first. `openNow`: the lines are the pull requests open now ("ready for review" and "review asked", which wilco keeps no time for). */
export const codeRuleTrialsSchema = z.strictObject({
  openNow: z.boolean(),
  trials: z.array(codeRuleTrialSchema),
});
export type CodeRuleTrials = z.infer<typeof codeRuleTrialsSchema>;
