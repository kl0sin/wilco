# Trial import findings

Fill this in after the first real trial run of `import:jira` (see [Try an import from Jira](../self-host/import-from-jira.md)). Numbers and field names only: never a name, key, summary, site or email from the adopter's Jira.

## 1. Run

| | |
|---|---|
| Date | |
| wilco commit | |
| Issues imported | |
| History items read | |
| History rows written | |
| Placeholder users | |
| Run time | |
| Pages fetched | |
| A 429 was met (and its `RateLimit-Reason`) | |

## 2. Fields

Copy the report's "Fields" table as numbers.

| Field | Mapped | Unmapped |
|---|---|---|
| Status | | |
| Resolution | | |
| Type | | |
| Priority | | |
| Size | | |
| Person | | |

## 3. Values that could not be mapped

Kinds only, for example "3 status names" or "story points 1 to 13 in 6 values". Not the values themselves when they are the adopter's words.

## 4. No home in `issue_event`

Each Jira-defined field name with its item count (Sprint, Rank, Link, Attachment, parent, and so on). Custom fields as "N custom fields, M items".

| Field | Items |
|---|---|
| | |

## 5. What looked wrong in `issue_event`

One row per observation, with its count and a verdict. One row names explicitly that app accounts (automation) were written as `actor_kind = 'user'` placeholders, with their count, so the owner can decide whether they belong to `automation`.

Verdicts: fine as is, needs a column, needs a kind, needs a field key, needs the fallback (frozen original history).

| Observation | Count | Verdict |
|---|---|---|
| App accounts written as `actor_kind = 'user'` placeholders | | |

## 6. The open questions of the research notes

One line each: what the trial showed.

- The exact text format of description changes:
- Whether `expand=changelog` truncates:
- Whether `author` is ever absent:
- The size field on the adopter's site:
- Old status ids that no longer exist:

## 7. Verdict

One of:

- The provisional `issue_event` columns are enough.
- They need these changes (each a proposed migration line):
- Field-by-field mapping fails and the fallback of spec section 13 applies.

Signed off by the owner on (date):
