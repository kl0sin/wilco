import * as z from 'zod/mini';
import { personRefSchema } from './access.js';

// A customer's request as the team and the portal both see parts of it (Customer Service design, "Keeping requests in sight"). A leaf: issues.ts and for-you.ts read it, so it imports nothing of theirs.

// The state of a request in words, never a workflow's status names (design, "The state in words"). `fixed`: Done, and its customer not told yet because its fix is on its way (solved-when-shipped design).
export const portalStateSchema = z.enum(['fixed', 'solved', 'closed', 'team_replied', 'with_team']);
export type PortalState = z.infer<typeof portalStateSchema>;

export const portalFileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.string(),
  size: z.number(),
});
export type PortalFile = z.infer<typeof portalFileSchema>;

const at = z.iso.datetime();

// When a project tells a customer their request is solved (solved-when-shipped design, "The setting"): when its fix ships (the default), or when it is Done.
export const solvedWhenSchema = z.enum(['ships', 'done']);
export type SolvedWhen = z.infer<typeof solvedWhenSchema>;

// A release that holds a request's fix, as the team reads it: its name and target, and its project's name when it is not the request's own; a release of a project the reader cannot read is only `hidden` (settled 4).
export const fixReleaseSchema = z.union([
  z.object({ name: z.string(), target: z.nullable(z.iso.date()), project: z.nullable(z.string()) }),
  z.object({ hidden: z.literal(true) }),
]);
export type FixRelease = z.infer<typeof fixReleaseSchema>;

// The one time a request shows: the due time of the target not yet met (orange from `soonAt`), or, without one, since when it has waited.
export const requestClockSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('waiting'), since: at }),
  z.object({ kind: z.literal('due'), target: z.enum(['reply', 'solve']), at, soonAt: at }),
]);
export type RequestClock = z.infer<typeof requestClockSchema>;

// A request's mark on the team's rows: its company (short name, else name), its state in words, its time (null when nothing is due and nobody waits, or once the request is no longer live).
export const requestMarkSchema = z.object({
  company: z.string(),
  state: portalStateSchema,
  clock: z.nullable(requestClockSchema),
});
export type RequestMark = z.infer<typeof requestMarkSchema>;

// A request on the team's issue page: who raised it for which company, who hears of it, and its times (its words are the issue's title and description, which the team cannot edit; its files are the issue's attachments marked `fromCustomer`). `live` false once its project's Customer Service is off or its company has no access; then no clock. Minutes are working minutes of the request's own clock; `dayMinutes` is its day.
export const issueRequestSchema = z.object({
  number: z.int(),
  // The kind the customer chose, by its label; null once the project dropped it.
  kind: z.nullable(z.string()),
  state: portalStateSchema,
  requester: z.nullable(personRefSchema),
  company: z.object({ id: z.uuid(), name: z.string(), mark: z.string() }),
  // Who a reply is emailed to: the requester and every active person of the company who wrote on it, by name (the mail's own rule).
  emailed: z.array(personRefSchema),
  // Who reads it in the portal while it is live: the company's active people, at most four by name (more: "and the rest of" the company); empty once it is not live.
  seenBy: z.array(personRefSchema).check(z.maxLength(4)),
  sentAt: at,
  // The request it follows, and those that follow it (by number), each by its key and title only for a reader of that project; `solvedAt` while the earlier one is solved.
  follows: z.nullable(
    z.object({
      number: z.int(),
      key: z.nullable(z.string()),
      title: z.nullable(z.string()),
      solvedAt: z.nullable(at),
    }),
  ),
  followedBy: z.array(
    z.object({ number: z.int(), key: z.nullable(z.string()), title: z.nullable(z.string()) }),
  ),
  clock: z.nullable(requestClockSchema),
  waitingSince: z.nullable(at),
  // Whose message the request waits on since `waitingSince`: the author of the oldest unanswered customer message, the requester when it is the request itself; null when neither can be read.
  waitingBy: z.nullable(z.string()),
  firstReplyDueAt: z.nullable(at),
  firstRepliedAt: z.nullable(at),
  firstReplyMinutes: z.nullable(z.int()),
  firstReplyTargetMinutes: z.nullable(z.int()),
  solveDueAt: z.nullable(at),
  // What solving took and the target it had, in the request's own clock, once solved.
  solveMinutes: z.nullable(z.int()),
  solveTargetMinutes: z.nullable(z.int()),
  dayMinutes: z.int(),
  live: z.boolean(),
  // Solved-when-shipped design: whether it is in the done category; when its customer was told it is finished for its current Done, and the release whose ship told it (null when told at Done, or hidden); the project's setting; and the issues of its fix (the request and those that block it) that are on their way, as if the request were Done, each with what holds it (a release, else by environments the furthest environment reached; `reopened`: a blocker that left done after the request's Done, which holds it until it is Done again, with neither), one of a project the reader cannot read only `hidden`.
  done: z.boolean(),
  toldAt: z.nullable(at),
  toldWith: z.nullable(fixReleaseSchema),
  // Who got the email when it was told, by name, as the told row says it (empty until told, or when nobody got it): a told request keeps its past whatever the mail can do now.
  toldTo: z.array(z.string()),
  solvedWhen: solvedWhenSchema,
  fix: z.array(
    z.union([
      z.object({
        key: z.string(),
        self: z.boolean(),
        release: z.nullable(fixReleaseSchema),
        environment: z.nullable(z.string()),
        reopened: z.boolean(),
      }),
      z.object({ hidden: z.literal(true) }),
    ]),
  ),
  // A week to answer (solved-when-shipped design, decision 3): the last day its customer can still write on it ("2026-12-29"), the seventh after the tell of its current Done in the request's zone, while it has not ended; null otherwise. A day, never converted into the reader's zone.
  writeUntil: z.nullable(z.iso.date()),
  // What its customer wrote after, while a message of theirs after its current Done waits for the team: by their newest such message, after the tell (`solved`, `closed` with a won't-do resolution) or before it, while its fix was on its way (`fixed`); null otherwise. The queue's note says the same.
  after: z.nullable(z.enum(['fixed', 'solved', 'closed'])),
});
export type IssueRequest = z.infer<typeof issueRequestSchema>;
