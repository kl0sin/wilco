import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { ideaHealthSchema } from './comments.js';
import { ISSUE_KEY } from './issues.js';
import { projectKeySchema, statusCategorySchema } from './projects.js';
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
const keyRef = z.strictObject({ key: z.string().check(z.regex(ISSUE_KEY)) });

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
});
export type ForYouAct = z.infer<typeof forYouActSchema>;

/** One row: the issue, its newest act, whether it was opened since, the acts oldest first (at most twelve; `more` when there were others) and the newest comment's words. `waits`: the newest mention of the person on it that still waits for their answer (`WAITING_SOURCES`, rule (c)), its time, its writer and its comment; null when none waits. */
export const forYouItemSchema = z.strictObject({
  issue: z.strictObject({
    key: z.string().check(z.regex(ISSUE_KEY)),
    title: z.string(),
    kind: z.enum(['issue', 'idea']),
    type: z.strictObject({ name: z.string(), icon: z.string() }),
    status: z.strictObject({ name: z.string(), color: z.string(), category: statusCategorySchema }),
    projectKey: projectKeySchema,
    customer: z.optional(z.nullable(z.string())), // a request's company mark; optional while the web's fixtures are older
  }),
  at: z.iso.datetime(),
  opened: z.boolean(),
  waits: z.nullable(
    z.strictObject({ since: z.iso.datetime(), by: personRefSchema, commentId: z.uuid() }),
  ),
  acts: z.array(forYouActSchema),
  more: z.boolean(),
  quote: z.nullable(z.strictObject({ commentId: z.uuid(), text: z.string() })),
});
export type ForYouItem = z.infer<typeof forYouItemSchema>;

/** `GET /me/for-you`. `look`: the time the new window starts from (the stored look, or `since`); null on a first look. With `project`, `follow` is empty and `needs` uncapped. */
export const forYouSchema = z.strictObject({
  readAt: z.iso.datetime(),
  look: z.nullable(z.iso.datetime()),
  needs: z.array(forYouItemSchema),
  follow: z.array(forYouItemSchema),
  older: z.strictObject({ needs: z.boolean(), follow: z.boolean() }),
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
