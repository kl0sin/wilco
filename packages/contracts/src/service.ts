import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { fixReleaseSchema, requestClockSchema, solvedWhenSchema } from './requests.js';
import { timeZoneSchema } from './settings.js';

// A project's Customer Service (Customer Service design, "Project › Settings › Customer Service" and "Keeping requests in sight"): the switch, the information for customers, request kinds, the companies with access, who hears about requests, and the response targets.

const id = z.uuid();
const hhmm = z.string().check(z.regex(/^([01]\d|2[0-3]):[0-5]\d$/));
const minutes = z.int().check(z.positive(), z.lte(366 * 1440));

// The days of the week (ISO, Monday 1), from and to (`HH:MM`), from before to.
export const workingHoursSchema = z
  .object({
    days: z.array(z.int().check(z.gte(1), z.lte(7))).check(
      z.minLength(1),
      z.maxLength(7),
      z.refine((days) => new Set(days).size === days.length),
    ),
    from: hhmm,
    to: hhmm,
  })
  .check(z.refine((hours) => hours.from < hours.to, { path: ['to'] }));
export type WorkingHours = z.infer<typeof workingHoursSchema>;

// What a customer may ask for, mapped to an issue type the customer never sees.
export const requestKindSchema = z.object({
  id,
  label: z.string(),
  description: z.string(),
  typeId: id,
});
export type RequestKind = z.infer<typeof requestKindSchema>;

// Targets in minutes; a day is one working day in working hours (`dayMinutes`), 1440 around the clock. `workingHours` null: around the clock; `timeZone` null: the organisation's.
export const serviceTargetsSchema = z.object({
  firstReplyMinutes: z.nullable(minutes),
  solveMinutes: z.nullable(minutes),
  workingHours: z.nullable(workingHoursSchema),
  timeZone: z.nullable(timeZoneSchema),
});
export type ServiceTargets = z.infer<typeof serviceTargetsSchema>;

const companyRefSchema = z.object({ id, name: z.string(), shortName: z.nullable(z.string()) });

// How the team kept pace over the last 30 days (Customer Service design, "Pace"): medians in working minutes of the requests' own clocks, and how many in ten met their target, only while the project has a target. Null under 5 requests answered or solved in the window: too few to say.
export const paceSchema = z.nullable(
  z.object({
    firstReplyMinutes: z.nullable(z.int()),
    solveMinutes: z.nullable(z.int()),
    onTimeInTen: z.nullable(z.int()),
    dayMinutes: z.int(),
  }),
);
export type Pace = z.infer<typeof paceSchema>;

export const projectServiceSchema = z.object({
  enabled: z.boolean(),
  publicName: z.nullable(z.string()),
  info: z.string(),
  supportHours: z.string(),
  contact: z.string(),
  link: z.nullable(z.string()),
  targets: serviceTargetsSchema,
  kinds: z.array(requestKindSchema),
  // The companies with access, and (for the project's Admins) the other live companies they may give it to.
  companies: z.array(companyRefSchema),
  others: z.array(companyRefSchema),
  watchers: z.array(personRefSchema),
  // Whether the caller follows new requests ("Notify me about requests").
  watching: z.boolean(),
  mailReady: z.boolean(),
  dayMinutes: z.int(),
  pace: paceSchema,
  // When the customer hears a request is solved (solved-when-shipped design, "The setting").
  solvedWhen: solvedWhenSchema,
  version: z.int(),
});
export type ProjectService = z.infer<typeof projectServiceSchema>;

const kindInputSchema = z.strictObject({
  id: z.optional(id),
  label: z.string().check(z.trim(), z.minLength(1), z.maxLength(60)),
  description: z.string().check(z.trim(), z.maxLength(160)),
  typeId: id,
});

// One save bar: what is sent changes, kinds are replaced as a list (at least one while on).
export const updateProjectServiceSchema = z.strictObject({
  version: z.int().check(z.positive()),
  publicName: z.optional(z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(100)))),
  info: z.optional(z.string().check(z.maxLength(4000))),
  supportHours: z.optional(z.string().check(z.trim(), z.maxLength(200))),
  contact: z.optional(z.string().check(z.trim(), z.maxLength(200))),
  link: z.optional(z.nullable(z.url({ protocol: /^https?$/ }).check(z.maxLength(2048)))),
  targets: z.optional(serviceTargetsSchema),
  kinds: z.optional(z.array(kindInputSchema).check(z.maxLength(20))),
  solvedWhen: z.optional(solvedWhenSchema),
});
export type UpdateProjectService = z.infer<typeof updateProjectServiceSchema>;

// Switching on; `defaults` makes the three offered kinds when the project has none.
export const switchServiceOnSchema = z.strictObject({
  version: z.int().check(z.positive()),
  defaults: z.optional(z.literal(true)),
});
export type SwitchServiceOn = z.infer<typeof switchServiceOnSchema>;
export const switchServiceOffSchema = z.strictObject({ version: z.int().check(z.positive()) });
export type SwitchServiceOff = z.infer<typeof switchServiceOffSchema>;

// `GET /projects/:key/requests` (Customer Service design, "The Customer requests queue"): the open live requests, those waiting for the team by one key (the shown due time, else since when they waited), earliest first, and those the team replied to by newest activity.
export const queueRowSchema = z.object({
  key: z.string(),
  title: z.string(),
  company: z.object({ id, name: z.string(), mark: z.string() }),
  requester: z.nullable(personRefSchema),
  assignee: z.nullable(personRefSchema),
  clock: z.nullable(requestClockSchema),
  lastActivityAt: z.iso.datetime(),
  // Since when and on whose message it waits (null while it does not), and whether the team replied once.
  waitingSince: z.nullable(z.iso.datetime()),
  waitingBy: z.nullable(z.string()),
  replied: z.boolean(),
  // Whether it is in the done category (a done request waits here only while its customer wrote after Done).
  done: z.boolean(),
  // The one quiet line under the title, the first that applies (solved-when-shipped design, "The queue"): the customer wrote after Done (`after`: while its fix was on its way, or after it was solved or closed; `text` the start of the newest message in whole words); the request it follows (its key only for a reader of that project, `solvedAt` once that one is solved); in Fixed, not out yet, the readable issues that block it (`hidden`: one more the reader cannot read), never one open again since its Done, and when it was Done.
  note: z.nullable(
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('wrote'),
        after: z.enum(['fixed', 'solved', 'closed']),
        text: z.string(),
      }),
      z.object({
        kind: z.literal('follows'),
        number: z.int(),
        key: z.nullable(z.string()),
        solvedAt: z.nullable(z.iso.datetime()),
      }),
      z.object({
        kind: z.literal('fixed'),
        by: z.array(z.string()),
        hidden: z.boolean(),
        doneAt: z.iso.datetime(),
      }),
    ]),
  ),
  // In Fixed, not out yet: the releases holding its fix, else (by environments) the furthest environment its fix reached; `reopened`: the readable blockers open again since its Done, which hold it until they are Done again (one the reader cannot read is a `hidden` release).
  goesOut: z.nullable(
    z.object({
      releases: z.array(fixReleaseSchema),
      environment: z.nullable(z.string()),
      reopened: z.array(z.string()),
    }),
  ),
});
export type QueueRow = z.infer<typeof queueRowSchema>;
export const queueSchema = z.object({
  waiting: z.array(queueRowSchema),
  // Done, with a fix not shipped yet and nobody waiting: the customer hears it is solved when the fix ships. Oldest Done first.
  fixed: z.array(queueRowSchema),
  replied: z.array(queueRowSchema),
  pace: paceSchema,
  companies: z.array(z.object({ id, name: z.string() })),
});
export type Queue = z.infer<typeof queueSchema>;
export const queueQuery = z.strictObject({ company: z.optional(z.uuid().check(z.toLowerCase())) });
export type QueueQuery = z.infer<typeof queueQuery>;
