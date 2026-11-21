import * as z from 'zod';

// What Jira Cloud sends, as far as the import reads it (facts §2 to §4). Loose: unknown keys are kept, never refused. A field Jira leaves empty may come as null or not at all; both read as null. The id and key patterns are decision 22: an issue id goes into a URL path and a file name, a key's number into an `integer`.
const ISSUE_ID = /^\d{1,18}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,8}$/;

const empty = <T extends z.ZodType>(schema: T) => schema.nullable().default(null);
const named = z.looseObject({ name: z.string() });

export const jiraUserSchema = z.looseObject({
  accountId: z.string(),
  displayName: z.string().nullish(),
  accountType: z.string().optional(),
});

// Jira writes "" for an empty side (facts §9): read as null, so "" never becomes an account id or a value.
const itemText = z.preprocess((value) => (value === '' ? null : value), empty(z.string()));
const jiraItemShape = z.looseObject({
  field: itemText,
  fieldtype: itemText,
  fieldId: itemText,
  from: itemText,
  fromString: itemText,
  to: itemText,
  toString: itemText,
});
// Facts §4: any of an item's strings may be null or absent. `toString` needs a hand: on an object without that key, zod would read the inherited Object.prototype.toString.
export const jiraItemSchema = z.preprocess(
  (value) =>
    typeof value === 'object' && value !== null && !Object.hasOwn(value, 'toString')
      ? { ...value, toString: null }
      : value,
  jiraItemShape,
);

export const jiraHistorySchema = z.looseObject({
  id: z.string().regex(ISSUE_ID),
  author: empty(jiraUserSchema),
  created: z.string(),
  items: z.array(jiraItemSchema),
});

export const jiraIssueSchema = z.looseObject({
  id: z.string().regex(ISSUE_ID),
  key: z.string().regex(ISSUE_KEY),
  fields: z.looseObject({
    summary: z.string(),
    description: z.unknown(),
    status: z.looseObject({ name: z.string(), statusCategory: z.looseObject({ key: z.string() }) }),
    resolution: empty(named),
    resolutiondate: empty(z.string()),
    priority: empty(named),
    issuetype: named,
    labels: z.array(z.string()).default([]),
    reporter: empty(jiraUserSchema),
    creator: empty(jiraUserSchema),
    assignee: empty(jiraUserSchema),
    created: z.string(),
    updated: z.string(),
    parent: z.looseObject({ id: z.string(), key: z.string() }).nullish(),
  }),
});

export const searchPageSchema = z.looseObject({
  issues: z.array(jiraIssueSchema),
  nextPageToken: z.string().nullish(),
  isLast: z.boolean().optional(),
});

export const changelogPageSchema = z.looseObject({
  values: z.array(jiraHistorySchema),
  isLast: z.boolean(),
  startAt: z.number(),
});

export type JiraUser = z.infer<typeof jiraUserSchema>;
export type JiraItem = z.infer<typeof jiraItemSchema>;
export type JiraHistory = z.infer<typeof jiraHistorySchema>;
export type JiraIssue = z.infer<typeof jiraIssueSchema>;
export type SearchPage = z.infer<typeof searchPageSchema>;
export type ChangelogPage = z.infer<typeof changelogPageSchema>;
