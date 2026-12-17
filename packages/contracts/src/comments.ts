import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { attachmentIdsSchema } from './attachments.js';
import { historyEntrySchema, versionSchema, viaSchema } from './issues.js';
import { lowerMentionIds } from './mentions.js';
import { storable } from './projects.js';

// An idea's health, said by a status update (Ideas design, "Status updates"). Not health.ts, which is the readiness probe's.
export const ideaHealthSchema = z.enum(['on_track', 'at_risk', 'off_track']);
export type IdeaHealth = z.infer<typeof ideaHealthSchema>;
// A status update's sentence: plain text, trimmed, '' for a health alone; the post's rule and the edit's.
export const UPDATE_MAX = 2000;
export const updateBodySchema = z.string().check(z.trim(), z.maxLength(UPDATE_MAX), storable());

export const COMMENT_MAX = 50_000;
// The Markdown as sent: never trimmed or normalised, except a mention's id in lower case. Blank is the contract's rule alone; the table only refuses ''.
export const commentBodySchema = z.string().check(
  z.maxLength(COMMENT_MAX),
  storable(),
  z.refine((body) => /\S/.test(body), { message: 'blank' }),
  z.overwrite(lowerMentionIds),
);
// An internal note (the team's) or a reply the customer sees (Customer Service design, "Words"). A customer's own comment is public.
export const commentVisibilitySchema = z.enum(['internal', 'public']);
export type CommentVisibility = z.infer<typeof commentVisibilitySchema>;
export const createCommentSchema = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())), // a retry with the same id and body answers the first comment
  body: commentBodySchema,
  attachments: z.optional(attachmentIdsSchema), // the caller's held files the comment carries as rows (attachments design); a pasted picture is bound by its link in the body
  visibility: z.optional(commentVisibilitySchema), // 'public': a reply to the customer, on a request only (Customer Service design); an internal note by default
});
export type CreateComment = z.infer<typeof createCommentSchema>;
export const updateCommentSchema = z.strictObject({
  body: commentBodySchema,
  version: versionSchema,
});
export type UpdateComment = z.infer<typeof updateCommentSchema>;
// What an edit takes before the comment is read (PATCH /comments/:id, edit_comment): the rule both bodies share. The service then checks the body by the comment's own rule, commentBodySchema or, for a status update, updateBodySchema (Ideas design, "The body").
export const editCommentSchema = z.strictObject({
  body: z.string().check(z.maxLength(COMMENT_MAX), storable(), z.overwrite(lowerMentionIds)),
  version: versionSchema,
});

const channel = { via: viaSchema, clientName: z.nullable(z.string()) };
export const commentSchema = z.object({
  id: z.uuid(),
  issueKey: z.string(),
  author: personRefSchema, // author_id
  occurredAt: z.iso.datetime(), // the commented event's time
  ...channel, // the commented event's channel and client
  body: z.string(), // '' when deleted
  version: z.int(),
  editedAt: z.nullable(z.iso.datetime()),
  edited: z.optional(z.object(channel)), // the newest comment_edited event's channel and client; absent on a comment never edited
  deleted: z.nullable(z.object({ at: z.iso.datetime(), by: personRefSchema, ...channel })), // the comment_deleted event
  health: z.nullable(ideaHealthSchema), // set: a status update on an idea; a deleted one keeps it
  // Optional while the web's fixtures are older; the API always sends them. `customer`: a comment by a customer, with their company's mark.
  visibility: z.optional(commentVisibilitySchema),
  customer: z.optional(z.nullable(z.object({ company: z.string() }))),
});
export type Comment = z.infer<typeof commentSchema>;

export const activityShowSchema = z.enum(['everything', 'comments', 'changes']);
export type ActivityShow = z.infer<typeof activityShowSchema>;
export const activityItemSchema = z.discriminatedUnion('type', [
  z.extend(historyEntrySchema, { type: z.literal('change') }),
  z.extend(commentSchema, { type: z.literal('comment') }),
]);
export type ActivityItem = z.infer<typeof activityItemSchema>;
export const activityPageSchema = z.object({
  items: z.array(activityItemSchema),
  nextCursor: z.nullable(z.string()),
});
export type ActivityPage = z.infer<typeof activityPageSchema>;
export const activityQuery = z
  .strictObject({
    show: z.optional(activityShowSchema), // default everything
    cursor: z.optional(z.string()),
    through: z.optional(z.string().check(z.maxLength(100))), // parsed as a UUID by the service: a malformed one is comment_not_found
  })
  .check(
    z.refine((query) => query.cursor === undefined || query.through === undefined, {
      message: 'Give cursor or through, not both.',
      path: ['through'],
    }),
  );
export type ActivityQuery = z.infer<typeof activityQuery>;
