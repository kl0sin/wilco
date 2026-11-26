import * as z from 'zod/mini';
import { ISSUE_KEY, issueListItemSchema, linkAsSchema } from './issues.js';

// Links between issues (links design, "API"). A wording is always said from the issue the request names; `linkAsSchema` lives in issues.ts, whose history change names it (plan decision 19).
export { linkAsSchema, type LinkAs } from './issues.js';

// The other end, drawn as a list row draws an issue.
export const linkedIssueSchema = z.pick(issueListItemSchema, {
  id: true,
  key: true,
  title: true,
  type: true,
  status: true,
  assignee: true,
});
export const issueLinkSchema = z.object({
  id: z.uuid(),
  as: linkAsSchema, // from the issue the request named
  issue: linkedIssueSchema, // the other end
});
export type IssueLink = z.infer<typeof issueLinkSchema>;
export const issueLinksSchema = z.object({ items: z.array(issueLinkSchema) });
export type IssueLinks = z.infer<typeof issueLinksSchema>;

// Trimmed and upper-cased as `issueKeyInput` is.
export const createLinkSchema = z.strictObject({
  as: linkAsSchema,
  other: z.string().check(z.trim(), z.toUpperCase(), z.regex(ISSUE_KEY)),
});
export type CreateLink = z.infer<typeof createLinkSchema>;

// An open blocker on a board card.
export const blockerSchema = z.pick(issueListItemSchema, {
  key: true,
  title: true,
  status: true,
  assignee: true,
});
export type Blocker = z.infer<typeof blockerSchema>;
