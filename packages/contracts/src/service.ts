import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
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
