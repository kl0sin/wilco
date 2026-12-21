import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { ideaHealthSchema } from './comments.js';
import { ISSUE_KEY } from './issues.js';
import { projectKeySchema, statusCategorySchema } from './projects.js';
import { requestClockSchema, requestMarkSchema } from './requests.js';
import { dbDateTime } from './sprints.js';

// For you (design 2026-11-30-wilco-for-you, "The API and the contracts"): what needs a person and what moved on what they follow, worked out when they look. The API answers acts as data; the words are built in the web.

/** What one act on a row is. `delivered` is only ever visible work (design open question 3); `mentioned` is a comment naming the person (with `status` when it came with a move), `mentioned_in_description` a description that came to name them. */
export const forYouActKindSchema = z.enum([
  'mentioned',
  'mentioned_in_description',
  'assigned_you',
  'created_assigned_you',
  'took_off_you',
  'took',
  'answered',
  'commented',
  'updated',
  'moved',
  'changed',
  'blocker_closed',
  'health',
  'delivered',
  'created',
  'restored',
  'late', // a customer's request passed a due time (Customer Service design): to its assignee and the project's watchers, by nobody
]);
export type ForYouActKind = z.infer<typeof forYouActKindSchema>;

// Another issue an act names by key alone: never its title, status or project.
const issueKey = z.string().check(z.regex(ISSUE_KEY));
const keyRef = z.strictObject({ key: issueKey });

/** One act. `status`: the status moved to; `field`, `value` and `was`: a changed field, its new and its old frozen display (`custom`, the value the field's name, for a custom field; `assignee`, the value the new person's name or null when it was taken off them); `person`: the person an assignment names. */
export const forYouActSchema = z.strictObject({
  kind: forYouActKindSchema,
  actor: z.nullable(personRefSchema),
  viaMcp: z.boolean(),
  viaPortal: z.optional(z.literal(true)), // a customer's act in the portal (they raised it, they wrote); absent otherwise
  at: z.iso.datetime(),
  status: z.optional(z.string()),
  field: z.optional(z.string()),
  value: z.optional(z.nullable(z.string())),
  was: z.optional(z.nullable(z.string())),
  person: z.optional(z.nullable(personRefSchema)),
  blocker: z.optional(keyRef),
  health: z.optional(ideaHealthSchema),
  delivery: z.optional(keyRef),
  target: z.optional(z.enum(['reply', 'solve'])), // a `late` act's: the first reply or the solve
  after: z.optional(z.enum(['fixed', 'solved', 'closed'])), // a customer's message on a done request (solved-when-shipped design, "For you"): after it was solved or closed, or while its fix is on its way
});
export type ForYouAct = z.infer<typeof forYouActSchema>;

/** The groups of my work (2026-12-21 For you home design, "Which group an issue is in"): In progress, Next, Waiting on someone else, Blocked, Done lately. */
export const forYouWorkGroupSchema = z.enum(['progress', 'next', 'waiting', 'blocked', 'done']);
export type ForYouWorkGroup = z.infer<typeof forYouWorkGroupSchema>;

/** What a row is held to: its open sprint's name (none in a project with sprints off) and its release's name. A request's due time is its `issue.request` clock. */
export const forYouPlanSchema = z.strictObject({
  sprint: z.nullable(z.string()),
  release: z.nullable(z.string()),
});
export type ForYouPlan = z.infer<typeof forYouPlanSchema>;

/** The fact line's data (design "Where it stands"), from exactly one fact of the issue's own group; only an issue that is mine has one. `blocked`: the newest readable open blocker; `review`: the newest open pull request asking reviewers (GitHub people by name or login); `customer`: the customer's turn; `built`: an idea's newest open delivering work, by its project's name; `no_pull_request`: in progress in a project that uses a repository; `moved_back`: sent back to a to-do status by someone else. `more`: another blocker or delivering item exists. */
export const forYouStandsSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('blocked'),
    blocker: z.strictObject({
      key: issueKey,
      status: z.string(),
      assignee: z.nullable(personRefSchema),
    }),
    more: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('review'),
    number: z.int(),
    reviewers: z.array(z.strictObject({ login: z.string(), name: z.string() })),
  }),
  z.strictObject({ kind: z.literal('customer'), company: z.string() }),
  z.strictObject({
    kind: z.literal('built'),
    project: z.string(),
    key: issueKey,
    assignee: z.nullable(personRefSchema),
    more: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('no_pull_request') }),
  z.strictObject({ kind: z.literal('moved_back'), by: personRefSchema, at: z.iso.datetime() }),
]);
export type ForYouStands = z.infer<typeof forYouStandsSchema>;

/** One row: the issue, its newest act, whether it was opened since, the acts oldest first (at most twelve; `more` when there were others) and the newest comment's words. `waits`: the newest mention of the person on it that still waits for their answer (`WAITING_SOURCES`, rule (c)), its time, its writer and its comment; null when none waits. A read without `project` also answers `since` (when the issue reached its status), `plan`, `stands` (null on an issue that is not mine, or with no fact) and `issue.request` (the list rows' request mark, null on a team issue); a read with `project` leaves them out. A row of my work tells no act: its `at` is `since`, or on Done lately when it was done, and it is `opened`. */
export const forYouItemSchema = z.strictObject({
  issue: z.strictObject({
    key: z.string().check(z.regex(ISSUE_KEY)),
    title: z.string(),
    kind: z.enum(['issue', 'idea']),
    type: z.strictObject({ name: z.string(), icon: z.string() }),
    status: z.strictObject({ name: z.string(), color: z.string(), category: statusCategorySchema }),
    projectKey: projectKeySchema,
    customer: z.optional(z.nullable(z.string())), // a request's company mark; optional while the web's fixtures are older
    request: z.optional(z.nullable(requestMarkSchema)),
  }),
  at: z.iso.datetime(),
  opened: z.boolean(),
  waits: z.nullable(
    z.strictObject({ since: z.iso.datetime(), by: personRefSchema, commentId: z.uuid() }),
  ),
  acts: z.array(forYouActSchema),
  more: z.boolean(),
  quote: z.nullable(z.strictObject({ commentId: z.uuid(), text: z.string() })),
  since: z.optional(z.iso.datetime()),
  plan: z.optional(forYouPlanSchema),
  stands: z.optional(z.nullable(forYouStandsSchema)),
});
export type ForYouItem = z.infer<typeof forYouItemSchema>;

/** My work (design "Which group an issue is in"): the issues assigned to the person, open or done in the last seven days, in projects they read and not archived, each group in its order, at most a hundred rows each. Until delivery 2 an issue may stand here and in `needs` or `follow` at once. */
export const forYouWorkSchema = z.strictObject({
  progress: z.array(forYouItemSchema),
  next: z.array(forYouItemSchema),
  waiting: z.array(forYouItemSchema),
  blocked: z.array(forYouItemSchema),
  done: z.array(forYouItemSchema),
});
export type ForYouWork = z.infer<typeof forYouWorkSchema>;

const comingProject = z.strictObject({ key: projectKeySchema, name: z.string() });

/** A running sprint holding my open work (design "The strip"): started, not ended, its last day not passed, its project with sprints on. `today`: the organisation's day, for its working days left. */
export const comingSprintSchema = z.strictObject({
  project: comingProject,
  name: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  today: z.iso.date(),
});
export type ComingSprint = z.infer<typeof comingSprintSchema>;

/** A release not shipped, with a target, holding my open work by the Release row's rule. `beforeSprint`: the running sprint of its project that ends after the target; `mine`: at most three of my open keys in it, `more` when there are others. */
export const comingReleaseSchema = z.strictObject({
  project: comingProject,
  name: z.string(),
  target: z.iso.date(),
  beforeSprint: z.nullable(z.string()),
  mine: z.array(keyRef).check(z.maxLength(3)),
  more: z.boolean(),
});
export type ComingRelease = z.infer<typeof comingReleaseSchema>;

/** A live, open request assigned to me whose first reply or solve is due. */
export const comingRequestSchema = z.strictObject({
  key: issueKey,
  title: z.string(),
  company: z.string(),
  clock: requestClockSchema,
});
export type ComingRequest = z.infer<typeof comingRequestSchema>;

/** What is coming for my open work: sprints by their last day, releases by their target, at most three requests by their due time, late ones first. Bounded by the projects that hold my work; no count anywhere. `today`: the organisation's day, for a release's "due" or "was due". */
export const forYouComingSchema = z.strictObject({
  today: z.iso.date(),
  sprints: z.array(comingSprintSchema),
  releases: z.array(comingReleaseSchema),
  requests: z.array(comingRequestSchema).check(z.maxLength(3)),
});
export type ForYouComing = z.infer<typeof forYouComingSchema>;

/** `GET /me/for-you`. `look`: the time the new window starts from (the stored look, or `since`); null on a first look. With `project`, `follow` is empty and `needs` uncapped, and `work` and `coming` are left out. `older.work`: a group of my work was cut at a hundred rows. */
export const forYouSchema = z.strictObject({
  readAt: z.iso.datetime(),
  look: z.nullable(z.iso.datetime()),
  needs: z.array(forYouItemSchema),
  follow: z.array(forYouItemSchema),
  work: z.optional(forYouWorkSchema),
  coming: z.optional(forYouComingSchema),
  older: z.strictObject({
    needs: z.boolean(),
    follow: z.boolean(),
    work: z.optional(z.boolean()),
  }),
});
export type ForYou = z.infer<typeof forYouSchema>;

/** `since`: the look the new window starts from, in place of the stored one. `visit`: when the page's visit began (its first read's `readAt`); a Needs-you act carried over from before the look and opened since then stays for the visit, so a row never leaves under the person's hand. */
export const forYouQuery = z.strictObject({
  since: z.optional(dbDateTime),
  visit: z.optional(dbDateTime),
  project: z.optional(projectKeySchema),
});
export type ForYouQuery = z.infer<typeof forYouQuery>;

/** `GET /me/for-you/new`, the sidebar's probe. */
export const forYouNewSchema = z.strictObject({ new: z.boolean() });
export type ForYouNew = z.infer<typeof forYouNewSchema>;

/** `POST /me/for-you/look`: the read's own `readAt`. */
export const forYouLookSchema = z.strictObject({ readAt: dbDateTime });
export type ForYouLook = z.infer<typeof forYouLookSchema>;

/** Why a person follows an issue by default, or by hand (For you design, "Involvement"): the assignee (`assigned`) or an idea's owner (`owner`), the reporter (`reported`) or an idea's raiser (`raised`), a writer on it (`wrote`), mentioned on it (`mentioned`, from the waits delivery), a hand follow (`chosen`). */
export const followWhySchema = z.enum([
  'assigned',
  'owner',
  'reported',
  'raised',
  'wrote',
  'mentioned',
  'chosen',
]);
export type FollowWhy = z.infer<typeof followWhySchema>;

/** `PUT /issues/:key/follow`: a hand choice, or `default`, which takes the hand choice away. */
export const followBodySchema = z.strictObject({
  state: z.enum(['follow', 'stop', 'default']),
});
export type FollowBody = z.infer<typeof followBodySchema>;

/** `GET` and `PUT /issues/:key/follow`: whether the person follows the issue and why (null when they do not); `hand`, their stored hand choice (null without one), which Undo puts back exactly; `waiting`, the comment whose mention of them still waits (rule (c)), or null. */
export const followSchema = z.strictObject({
  following: z.boolean(),
  why: z.nullable(followWhySchema),
  hand: z.nullable(z.enum(['follow', 'stop'])),
  waiting: z.nullable(z.strictObject({ commentId: z.uuid(), since: z.iso.datetime() })),
});
export type Follow = z.infer<typeof followSchema>;

/** `POST /issues/:key/release` answers it, and `POST /issues/:key/release/undo` takes it back: the person's previous "Nothing to answer" time on the issue, to the microsecond (the database's own text), or null; Undo writes exactly it back (design call 50). */
export const releaseSchema = z.strictObject({ previous: z.nullable(dbDateTime) });
export type Release = z.infer<typeof releaseSchema>;
