import * as z from 'zod/mini';
import { attachmentNameSchema } from './attachments.js';
import { COMMENT_MAX } from './comments.js';
import { titleSchema } from './issues.js';
import { storable } from './projects.js';
import { portalFileSchema, portalStateSchema } from './requests.js';

// The support portal's contracts (Customer Service design, "The portal API"): a customer's answers are built from these alone, never from the team's.

// The page a sign-in link opens posts its token here; the session starts only on that click (design, "Sign-in for customers"). `as` is the address the page shows, refused when it is not the link's; `next` is a page of the portal to open afterwards.
export const portalSignInSchema = z.object({
  token: z.string().check(z.minLength(1), z.maxLength(200)),
  as: z.optional(z.string().check(z.maxLength(400))),
  next: z.optional(z.string().check(z.maxLength(2000))),
});
export type PortalSignIn = z.infer<typeof portalSignInSchema>;

export const portalSignedInSchema = z.object({ next: z.string() });
export type PortalSignedIn = z.infer<typeof portalSignedInSchema>;

// What the sign-in pages show before anyone is signed in; `mail`, whether the install sends mail (without it no sign-in link goes, so none is promised).
// `teamMail`, sent only when the team signs in with a link too (EMAIL_SIGN_IN): the line for team members then names no Google.
export const portalHelloSchema = z.object({
  organisation: z.string(),
  mail: z.boolean(),
  teamMail: z.optional(z.boolean()),
});
export type PortalHello = z.infer<typeof portalHelloSchema>;

const nameAndFace = { name: z.string(), image: z.nullable(z.string()) };

// Who is signed in, or whom a team member's preview shows (`preview`; `cut` when products the viewer cannot read are left out). `email` is the caller's own, null in a preview. `company.alone`: nobody else of the company can sign in ("Your requests"); `company.others`: the names of up to three others who can, by name, and `more` when there are further ones (never a count).
export const portalMeSchema = z.object({
  person: z.nullable(z.object({ id: z.uuid(), ...nameAndFace })),
  email: z.nullable(z.string()),
  company: z.object({
    name: z.string(),
    alone: z.boolean(),
    others: z.array(z.string()),
    more: z.boolean(),
  }),
  organisation: z.object({ name: z.string() }),
  preview: z.nullable(z.object({ cut: z.boolean() })),
  // The largest file the install takes (ATTACHMENT_MAX_MB), in bytes: the forms check a chosen file against it before anything is sent.
  maxBytes: z.int(),
  // Whether the install sends mail: without it the portal never promises an email (CS D2 review, I1).
  mail: z.boolean(),
});
export type PortalMe = z.infer<typeof portalMeSchema>;

// A product the company may ask about, by the name customers see; its kinds by label, never the issue type behind them.
export const portalProjectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  info: z.string(),
  supportHours: z.string(),
  contact: z.string(),
  link: z.nullable(z.string()),
  kinds: z.array(z.object({ id: z.uuid(), label: z.string(), description: z.string() })),
});
export type PortalProject = z.infer<typeof portalProjectSchema>;
export const portalProjectListSchema = z.array(portalProjectSchema);

const portalProjectRefSchema = z.object({ id: z.uuid(), name: z.string() });

// A request in the company's list: its number per company, never an issue key. `raisedByYou` and `lastByYou`: the person the portal shows opened it, or wrote last.
export const portalRequestRowSchema = z.object({
  number: z.int(),
  title: z.string(),
  project: portalProjectRefSchema,
  raisedBy: z.string(),
  raisedByYou: z.boolean(),
  state: portalStateSchema,
  lastBy: z.string(),
  lastByYou: z.boolean(),
  // The last message is a team member's reply.
  lastByTeam: z.boolean(),
  lastAt: z.iso.datetime(),
});
export type PortalRequestRow = z.infer<typeof portalRequestRowSchema>;
export const portalRequestListSchema = z.object({
  items: z.array(portalRequestRowSchema),
  nextCursor: z.nullable(z.string()),
});
export type PortalRequestList = z.infer<typeof portalRequestListSchema>;

// One message of the conversation: the customer side's, or a team member's reply (`team`), never an internal note. `you`: written by the person the portal shows.
export const portalMessageSchema = z.object({
  id: z.uuid(),
  by: z.object({ ...nameAndFace, team: z.boolean(), you: z.boolean() }),
  at: z.iso.datetime(),
  text: z.string(),
  files: z.array(portalFileSchema),
});
export type PortalMessage = z.infer<typeof portalMessageSchema>;

// One request: what the customer sent first, then the conversation. `kind`: the label of the kind the customer chose, null once the product dropped it; `finishedAt`: when it was solved or closed, null while it is not.
export const portalRequestSchema = z.object({
  number: z.int(),
  title: z.string(),
  project: portalProjectRefSchema,
  raisedBy: z.string(),
  raisedByYou: z.boolean(),
  kind: z.nullable(z.string()),
  // The earlier request of the company this one follows ("Need more help with this?").
  follows: z.nullable(z.int()),
  state: portalStateSchema,
  // When the customer was told it is finished, while it is (solved-when-shipped design); `fixedAt`: when the team fixed it, while its customer waits for the fix to reach them, whatever the state word; `closed`: finished as won't do.
  finishedAt: z.nullable(z.iso.datetime()),
  fixedAt: z.nullable(z.iso.datetime()),
  closed: z.boolean(),
  // A week to answer: the last day the customer can still write on it once told ("2026-12-29", the seventh after the tell in the request's zone; it ends at midnight there), while it has not ended, else null; `withUpdate`: a release's ship told it, never which.
  writeUntil: z.nullable(z.iso.date()),
  withUpdate: z.boolean(),
  messages: z.array(portalMessageSchema),
});
export type PortalRequest = z.infer<typeof portalRequestSchema>;

// A new request: a product and a kind of the company's, the title and the first message as the customer writes them; `follows` names an earlier request of the company ("Need more help with this?"), a number of at most nine digits as in the portal's paths.
export const createPortalRequestSchema = z.strictObject({
  project: z.uuid().check(z.toLowerCase()),
  kind: z.uuid().check(z.toLowerCase()),
  title: titleSchema,
  message: z.string().check(z.trim(), z.minLength(1), z.maxLength(COMMENT_MAX), storable()),
  follows: z.optional(z.int().check(z.positive(), z.lte(999_999_999))),
});
export type CreatePortalRequest = z.infer<typeof createPortalRequestSchema>;

export const createPortalReplySchema = z.strictObject({
  text: z.string().check(z.trim(), z.minLength(1), z.maxLength(COMMENT_MAX), storable()),
});
export type CreatePortalReply = z.infer<typeof createPortalReplySchema>;

// `POST /portal/requests/:number/files?name=…[&message=…]`, the file as the raw body (`application/octet-stream`), as the team's uploads are. `message`: the customer side's message it goes with; without it, the request's first message.
export const portalUploadQuery = z.strictObject({
  name: attachmentNameSchema,
  message: z.optional(z.uuid().check(z.toLowerCase())),
});
export type PortalUploadQuery = z.infer<typeof portalUploadQuery>;
