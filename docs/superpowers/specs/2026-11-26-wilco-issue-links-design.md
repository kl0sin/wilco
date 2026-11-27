# wilco: links between issues

Status: on 2026-11-26 the owner reviewed the working prototype in `.superpowers/prototypes/issue-links/` (variants A a section, B in the Details rail, C the header line and a dialog; the board card's chip line in two ways) and decided on a section, variant A. He has not answered the prototype's other questions. This document turns his choice into a build. Where a question is still open, the conservative choice is built and listed under "Calls made while writing"; where the answer would change what gets built, it is also listed under "Open for the owner" with the alternative. The comments design (`2026-11-25-wilco-comments-design.md`) is the nearest precedent (a new table with visibility rules, history events, MCP tools and a section on the issue page built in deliveries), and its rules hold here unless this document says otherwise. The code was read on `main` at c31d155, where the project-wide Undo command (`POST /projects/:key/undo`, design `2026-11-26-wilco-undo-every-move-design.md`) is built; this design adds to it what links need (see "Other readers of `issue_event`").

## Intent and why

Issues depend on each other: one waits for another, one repeats another, two are about the same thing. wilco has no way to say so today. People write "needs DSP-212 first" in a description, where nothing follows it: the board does not show that a card is waiting, the waiting issue does not change when its blocker is done, and an assistant reading the issue has to parse prose. The product specification names links among phase 2's team work, the roles table promises Members "link", the history table already reserves `link_added` and `link_removed`, and the board's chip budget already names "blocked by" as a chip. Links make the dependency a fact both issues show, the board can draw and an assistant can read.

## Goals

1. Anyone who may change two issues can link them from the issue page, with one of five wordings (is blocked by, blocks, duplicates, is duplicated by, relates to), and can remove the link, with Undo in the toast.
2. The issue page shows its links as a "Linked issues" section between Description and Activity: grouped by wording, Blocked by first, each row drawn by the lists' row molecule.
3. A board card whose issue waits on an open blocker says so with one chip, first on the card's one chip line, and no card that already has a chip line grows (a card with none gains exactly that one line, which the owner accepted).
4. Both issues of a link record it in their history, with who, when and over which channel, and Activity shows it.
5. Assistants can read an issue's links and link and unlink over MCP, and REST says the same with the same rules.
6. Nobody learns from a link anything about an issue they cannot see: not its key, title or status, and not that a link to it exists. This holds in the section, in history, on the board, in the picker, in refusals and in MCP.
7. A person cannot close a loop of "blocks" through issues they can see.
8. Reading an issue or a board costs one more bounded query, never one per card or per row, and nothing enters the initial bundle.

## Non-goals

Link counts anywhere. A dependency graph or a chain view. Links on the backlog's or the issue list's rows. Automation on links (closing a duplicate, moving a blocked issue, notifying when a blocker is done). A "blocks" chip on the blocker's card. Kinds beyond the three stored ones (clones, custom kinds). Links to things that are not wilco issues (pull requests, documents, addresses). Several links between the same two issues. Editing a link's wording in place (remove it and link again). Live updates while a page is open. Links in the New issue dialog. Links in the issue list's filters or in `search_issues`. The epics and parent work the owner commented on in the same message ("Grouped by Epic"), which is its own design.

## Anti-goals

A key, title, status or the existence of a link to an issue the reader cannot see, anywhere: the section, Activity, `GET /history`, the board's chip or its popover, the card's last change, the changed mark, the picker, a refusal's body or its timing, an audit detail, MCP text or structured results. A refusal that answers differently for a hidden issue and a missing one. A key or title frozen into history or the audit log at write time. A link that changes an issue's version, so that linking makes somebody's open edit conflict or refuses an Undo. A card that grows because it is blocked. A count of links in a heading, a chip or a tooltip. A box inside the section's card: the picker opens in the card under a divider, not in a panel, menu or dialog. Orange on anything about links except the find field's caret, as every field of the app has it. A second look for a row of an issue. A link written on one issue's history and not the other's. A hard-deleted link row.

## Approaches considered

Three placements were built as one working prototype and reviewed in the browser.

A. A section in the main column. "Linked issues" between Description and Activity, its own card, grouped by wording, each row with the status glyph, key, title on one line and assignee; adding at the foot of the same card. Strengths: it is the only variant that shows what a linked issue is (status, title, who has it) without hovering; its rows read like the lists the owner already approved; Details stays for fields. Weak point: it pushes Activity down by the whole section (about 340 px with four links, more with many) on every issue that has links; the wording row of the picker wraps at 390 px.

B. In the Details rail, under a hairline after the fields, compact rows with two lines of title and no assignee, the picker a small panel under its button. Weak point: the 360 px rail wraps every title and grows taller than the main column; below 900 px the rail folds into the Details disclosure, so on a phone the links, and that the issue is blocked, stay hidden until Details is opened; the panel opens near the rail's foot and runs below the fold.

C. An open blocker said under the status pill in the blocked colour, the other links one quiet line of keys, and every change in a dialog. Weak point: keys without titles say little; the header grows with every open blocker; every change, even one link, opens a modal, which makes the page inert so Undo has to live inside the dialog; it is the variant furthest from the existing pages.

The owner chose A. Its cost, Activity moving down, is the honest cost of showing links at all; B hides it on a phone and C by hiding the titles.

## The owner's decisions

1. A, a "Linked issues" section in the main column between Description and Activity (2026-11-26).
2. Standing rules that apply: consistency between views is a hard rule; nothing that looks templated; no box inside a box; orange stays reserved for the mark, the main action, today and "new since your last visit"; no totals (2026-11-20); chips are outline only, with a filled tint only when something needs action (specification, "Chips"; its "at most two chips on a card" already gave way to the labels' one line of chips with "+N", 2026-11-25); in the editor, focus shown by the caret alone and no frame (2026-11-24), which the command menu's field follows too; light and dark; 390 px; reduced motion.

## The design

### Data

**The link table.** Migration `0013_issue_links` (the next free number: `main` ends at `0012_issue_comments`, and no branch or worktree holds a 0013 today; renumber if another lands first), added to `migrations/index.ts`:

```sql
create table issue_link (
  id uuid primary key default uuidv7(),
  kind text not null check (kind in ('blocks', 'duplicates', 'relates')),
  from_issue_id uuid not null references issue(id),
  to_issue_id uuid not null references issue(id),
  created_by uuid not null references "user"(id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references "user"(id),
  check (from_issue_id <> to_issue_id),
  check ((removed_at is null) = (removed_by is null))
);

-- one live link between two issues, whatever its kind and direction
create unique index issue_link_pair on issue_link
  (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null;
-- an issue's links from either end, and the board's blockers by the blocked issue
create index issue_link_from on issue_link (from_issue_id) where removed_at is null;
create index issue_link_to on issue_link (to_issue_id) where removed_at is null;

-- what a link is never changes, and a removed link is final (Undo links anew); this holds for the owner role too
create function reject_link_change() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'A link''s kind and ends never change, and a removed link cannot be changed.';
end $$;
create trigger issue_link_fixed before update on issue_link
  for each row when (
    old.removed_at is not null
    or (new.kind, new.from_issue_id, new.to_issue_id, new.created_by, new.created_at)
       is distinct from (old.kind, old.from_issue_id, old.to_issue_id, old.created_by, old.created_at)
  ) execute function reject_link_change();
```

- Three stored kinds, five wordings. A wording is always said from the issue whose page or command it is (`as`); the row stores one direction:

| Wording (`as`) | Words on the page | Stored `kind` | `from_issue_id` | `to_issue_id` |
|---|---|---|---|---|
| `blocks` | Blocks | `blocks` | this issue | the other |
| `blocked_by` | Blocked by | `blocks` | the other | this issue |
| `duplicates` | Duplicates | `duplicates` | this issue | the other |
| `duplicated_by` | Duplicated by | `duplicates` | the other | this issue |
| `relates` | Relates to | `relates` | this issue | the other |

  Read back from an issue: a `blocks` row is `blocks` from its `from` end and `blocked_by` from its `to` end; `duplicates` likewise; `relates` reads `relates` from both ends, so its direction carries no meaning. The wording is always derived this way from the row and the issue it is read from, never stored anywhere else.
- `issue_link_pair` allows one live link between two issues, in either direction and of any kind. So the same pair and kind cannot be linked twice in either direction, a symmetric `relates` cannot be stored both ways, a direct "blocks" loop (A blocks B and B blocks A) cannot be stored even by two requests at once, and contradictions such as "A blocks B" with "A duplicates B" do not arise. To change the wording a person removes the link and links again. See "Open for the owner" 4.
- `created_by` and `created_at` say who linked it and when; `removed_by` and `removed_at` who removed it and when. The channel, credential and client name are on the link's history events (below), written once per issue with the same request id, and are not columns here, as a comment's are not: they would be kept three times.
- No `project_id`: a link's projects are its issues'. Every read joins `issue` for the project, its visibility and `deleted_at`, so a later move of an issue to another project needs nothing here.
- Nothing is hard-deleted (specification section 7): removing a link stamps `removed_at` and `removed_by`, and the trigger makes that final. Undo after a remove inserts a new row (see "API"), so every row has one life, linked then perhaps removed, and history points to the row it was about.
- The foreign keys to `issue` need no index of their own for deletes, because issues are never hard-deleted. The three indexes serve the reads: an issue's links (`from = $1 or to = $1`, a bitmap OR of `issue_link_from` and `issue_link_to`), the board's blockers (`kind = 'blocks' and to = any($cards)`, `issue_link_to`) and the loop walk (`issue_link_from`).

**The events.** `issue_event.kind` already allows `link_added` and `link_removed` (migration 0003); no row of those kinds exists today. The same migration names the link:

```sql
alter table issue_event add column link_id uuid references issue_link(id);
alter table issue_event add constraint issue_event_link_kind
  check ((kind in ('link_added', 'link_removed')) = (link_id is not null));
create index issue_event_link on issue_event (link_id) where link_id is not null;

-- a link event is written on one of the link's two issues, never a third
create function check_link_event_issue() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if not exists (select from public.issue_link l where l.id = new.link_id
                 and new.issue_id in (l.from_issue_id, l.to_issue_id)) then
    raise exception 'A link event belongs to one of the link''s issues.';
  end if;
  return new;
end $$;
create trigger issue_event_link_issue before insert on issue_event
  for each row when (new.link_id is not null) execute function check_link_event_issue();
```

The comments' composite key (`issue_id, comment_id`) cannot say "either end", so a trigger does; it runs only for link events. The check and the foreign key scan `issue_event` once while the migration holds its lock. Kysely's migrator runs all pending migrations in one transaction, so adding them `not valid` and validating in the same migration would hold the same lock to the same commit and gains nothing; the scan is the upgrade's cost, as 0012's was. No existing row has a link kind (0003 to 0012 write none, and the Jira import writes only created, field changes and transitions).

Every link command writes exactly two events in its transaction, one on each issue, with `actorColumns(caller)` (the person, channel, credential, client name and request id, the same on both), the issue's own `issue_id` and `project_id`, the kind (`link_added` or `link_removed`) and `link_id`. `field_key`, `old_value`, `new_value`, `old_display` and `new_display` are null and `meta` is `{}`. Nothing readable about either issue is written to an event, not even the wording: the wording is derived when reading from the link row (whose kind and ends never change, by the trigger and the grants) and the issue the event is on, and the other end is found through `link_id`, so its current key is shown and, above all, it is shown only to a reader who may see it. An event therefore cannot state the wrong end's wording. A repeat that changes nothing (a link that already exists, a remove of a removed link) writes nothing.

**A link does not change either issue.** Linking and removing change neither `issue.version` nor `issue.updated_at` of either issue, and take no lock that an issue save waits for (`FOR KEY SHARE` on both issue rows, which the foreign keys take anyway). Why: a link belongs to two issues, so bumping versions would make an open edit of the description, the title or a field of either issue answer 409 because somebody linked it from elsewhere, and an Undo, which is refused after any later change, would be refused because a link was added. An `updated_at` bump would also reorder the lists and the command menu's search (ordered by update) for a reader who cannot see the other end, which tells them something happened. See "Open for the owner" 6.

**Other readers of `issue_event` leave link events out.** As comments did, so that nothing outside the issue page changes without a decision and so that no hidden link can show through a side channel, delivery 1 adds `link_id is null` beside the comment conditions in:
- `issues/board-cards.ts` (`cardSignals`): the card's last change, its day ticks and its changed-since-your-visit mark. Otherwise a card would say "Anna K. linked this" (the prototype drew "linked DPF-41" as a last change) and, worse, a link to an issue the viewer cannot see would light the changed mark.
- `projects/project.service.ts` (`notComment`, used three times): the project list's activity, `lastChangeAt` and its order, and `recentActors`.
- `issues/undo.service.ts`: the move's own rows and the `later` query (the issue's newest changes) gain `.where('link_id', 'is', null)` beside their `comment_id` condition. Without it, any link added after a drop makes that drop's Undo answer `changed_meanwhile`, and a link to an issue the undoer cannot see would tell them, through that refusal, that a hidden link appeared. The comment above `later` ("every writer of these rows holds the issue row's lock") is amended: link events are written under `FOR KEY SHARE` only and are left out here, so they never order a move. A link changes no status, sprint or place, so the move back stays exact. `test/undo.e2e-spec.ts` gains "a link added to the card after a drop does not refuse its Undo", with the other end in a private project the undoer cannot see.

**Grants for the application role**, in the same migration, as 0012 did:

```sql
revoke insert, update, delete, truncate on issue_link from <app>;
grant insert (id, kind, from_issue_id, to_issue_id, created_by) on issue_link to <app>;
grant update (removed_at, removed_by) on issue_link to <app>;
grant insert (link_id) on issue_event to <app>;
```

`created_at` takes the database clock and the application never sets it. The application can never hard-delete a link, never change its kind or its ends, and never revive a removed one (the trigger). `apps/api/test/grants.e2e-spec.ts` gains:

```ts
issue_link: {
  table: ['SELECT'],
  INSERT: ['created_by', 'from_issue_id', 'id', 'kind', 'to_issue_id'],
  UPDATE: ['removed_at', 'removed_by'],
},
```

and `'link_id'` in `issue_event`'s INSERT list; its header comment names 0013. `db/role-guard.ts` adds `issue_link` to the tables the role may not delete from, and refuses a role with UPDATE on any of `issue_link`'s `kind`, `from_issue_id`, `to_issue_id`, `created_by` or `created_at`, as it does for `board_visit`'s owner columns; `role-guard.e2e-spec.ts` gains both cases. `issues/write-path.spec.ts` adds `issue_link` to `writesTo(...)` with two examples each way (`insertInto('issue_link')`, `update issue_link set removed_at`), so every write of a link stays under `src/issues`. `db/db.types.ts` is regenerated with `pnpm --filter api db:types` (the `IssueLink` interface and `IssueEvent.link_id`), never edited by hand, so `db:types:verify` passes.

### API

New contracts in `packages/contracts/src/links.ts`, exported from `index.ts`, in `zod/mini`:

```ts
export const linkAsSchema = z.enum(['blocked_by', 'blocks', 'duplicates', 'duplicated_by', 'relates']);
export type LinkAs = z.infer<typeof linkAsSchema>;

// The other end, drawn as a list row draws an issue.
export const linkedIssueSchema = z.pick(issueListItemSchema, {
  id: true, key: true, title: true, type: true, status: true, assignee: true,
});
export const issueLinkSchema = z.object({
  id: z.uuid(),
  as: linkAsSchema,          // from the issue the request named
  issue: linkedIssueSchema,  // the other end
});
export type IssueLink = z.infer<typeof issueLinkSchema>;
export const issueLinksSchema = z.object({ items: z.array(issueLinkSchema) });

// Trimmed and upper-cased as `issueKeyInput` is.
export const createLinkSchema = z.strictObject({
  as: linkAsSchema,
  other: z.string().check(z.trim(), z.toUpperCase(), z.regex(ISSUE_KEY)),
});
export type CreateLink = z.infer<typeof createLinkSchema>;

// An open blocker on a board card.
export const blockerSchema = z.pick(issueListItemSchema, { key: true, title: true, status: true, assignee: true });
```

Changed contracts:
- `boardCardSchema` gains `blockedBy: z.array(blockerSchema)`: the card's open blockers the reader can see, oldest link first, empty for a done card. The web's fixtures gain `blockedBy: []`.
- `historyChangeSchema.kind` gains `'link_added'` and `'link_removed'`, and the change gains `link: z.optional(z.object({ as: linkAsSchema, issue: z.object({ key: z.string(), title: z.string() }) }))`, set on exactly those two kinds. This reaches `GET /issues/:key/history`, `GET /issues/:key/activity`, `get_issue_history`, the brief and the web's parses at once, so the contract, the API, the MCP text and the web's Activity row change in the same delivery (delivery 1); without that the first link would fail the web's `historyPageSchema` parse, as the first comment would have.
- `getIssueOutput` (MCP) gains `links: z.array(issueLinkSchema)`.

The endpoints. Errors are `apiErrorSchema` bodies with the neighbours' codes and statuses.

| Method and path | Request | Answer | Refusals |
|---|---|---|---|
| `GET /issues/:key/links` | none | 200 `IssueLinks`: the live links whose other end the reader may see and is not deleted, in the page's order (Blocked by, Blocks, Duplicates, Duplicated by, Relates to; open before done within each; then oldest link first) | 404 `issue_not_found` |
| `POST /issues/:key/links` | `CreateLink` | 201 `IssueLink`; 200 `IssueLink` when that exact link (same pair, same wording) is already live | 404 `issue_not_found` (either issue missing, deleted or hidden, one body for all); 422 `validation_failed` from the body schema (a malformed `as` or `other`); 422 `validation_failed` with `fields.other: 'self'`; 403 `forbidden` (recorded); 409 `already_linked` with `{ as }` (the pair is linked with another wording); 409 `project_archived`; 422 `link_loop` with `{ path }`; 422 `link_loop_unchecked` |
| `DELETE /issues/:key/links/:id` | none | 204; a repeat on a removed link answers 204 and writes nothing when the pair has no live link now | 404 `link_not_found` (malformed, missing, not a link of this issue, or its other end hidden or deleted, one body for all); 404 `issue_not_found`; 403 `forbidden` (recorded); 409 `link_replaced` with `{ link }`; 409 `project_archived` |

- New error bodies, worded as the neighbours': `apiError(404, 'link_not_found', 'Link not found')`; `apiError(409, 'already_linked', 'These issues are already linked.', { as })`, where `as` is the existing wording from the request's issue, which the caller may see since both ends passed the visibility check; `apiError(409, 'link_replaced', 'These issues were linked again meanwhile.', { link })`, where `link` is the live link as `GET /links` draws it, both ends being visible at that step; `apiError(422, 'link_loop', 'This link would make a loop of blockers.', { path })`, where `path` is the chain of keys along "blocks" that the new link would close, from the blocked end of the new link to its blocker, every one of them an issue the caller may see (see "Loops"); `apiError(422, 'link_loop_unchecked', 'This chain of blockers is too long to check; the link was not made.')`, with no path.
- Undo after a remove is a plain link again: the toast's Undo sends the same `POST` with the removed link's wording and the other key. The project-wide Undo command puts back moves only, and a removed link is final by design, so the re-link is an ordinary command with its own checks and its own `link_added` events. History then reads "removed a link", then "linked", which is the truth of what happened; the prototype, which popped its history line, drew what an append-only history cannot do. The 200 answer for a link that is already live makes a double Undo, or an Undo after somebody else linked the same way, harmless.
- No `version` on any link command: a link has no fields to edit, so there is nothing to conflict on. Concurrent writers are settled by the pair index, row locks on the link and the loop lock, as the order of checks says.

**The order of checks.** Every write runs in one transaction. A hidden issue, a deleted one and a missing one answer the same 404 with the same body, before anything that could tell them apart, and nothing hidden is ever recorded as refused. `mayRead(access, locked, notFound)`, today private to `comment.service.ts`, moves to `src/access/may-read.ts` and is used by both services: it calls `stillMay(…, 'read')` and turns its `project_not_found` into the caller's own 404, so a project made private while a command waited answers exactly as a missing issue. `stillMay` itself is never called on these paths.

Link (`POST /issues/:key/links`):
1. The body parsed by `createLinkSchema` (malformed: 422 `validation_failed`, from the pipe, before the service); the path key parsed (malformed: 404 `issue_not_found`).
2. Both projects locked with `lockVisibleProject(trx, access, projectKey, 'key share')`, in the order of their keys, once when both issues are in one project (undefined: 404 `issue_not_found`). Then `stillActive(trx, access, [projectA.id, projectB.id])` once, with both projects, so a role lost or lowered in either while this waited is caught (403). Then `mayRead(access, project, issueNotFound)` on each locked project.
3. Both issues read in their locked projects, `deleted_at is null`, `for key share`, in the order of their ids (none: 404 `issue_not_found`). Then `allowed(read)` on each row (404).
4. The same issue twice: 422 `validationFailed({ other: 'self' })`. It comes after the reads, so a self link of a hidden issue is a 404 like any other.
5. The ability: `update` on both issues (403 `forbidden`, recorded, see "Permissions").
6. The live link between the pair, if any, read `for share`: that lock conflicts with a remove's `for no key update`, so a remove in flight commits first and the link is then no longer live. The same wording answers 200 with it and writes nothing; another wording answers 409 `already_linked`. This comes before the archive, as `create_issue`'s repeat does, so a link that committed just before an archive and is retried gets its answer.
7. Either project archived: 409 `project_archived`.
8. For a `blocks` link: the loop lock, then the pair read again as in step 6 (so a twin or an opposite "blocks" committed while this waited is answered 200 or 409, never 422), then the loop check (see "Loops"): 422 `link_loop` or `link_loop_unchecked`.
9. `insert … on conflict (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null do nothing returning id`. When it inserts nothing, a twin committed meanwhile: the live link is read again and answered by step 6, so a double submit never becomes a 500. Then the two `link_added` events.

Remove (`DELETE /issues/:key/links/:id`):
1. The key parsed (404 `issue_not_found`); `:key`'s issue read as `IssueService.get` reads it, visible and not deleted (404 `issue_not_found`), so a hidden key answers exactly as a made-up one whatever id follows it. Then the id parsed as a UUID (404 `link_not_found`).
2. Without a lock, in one query, the link read by id with that issue as one of its ends, joined to its other end with `deleted_at is null` and `project_id in visibleProjectIds(db, access)` (nothing: 404 `link_not_found`). A made-up id and a link whose other end is hidden stop at the same query with the same body, so neither the answer nor its timing says the link exists.
3. Both projects locked as for Link, `stillActive` with both, then `mayRead` on each (`issueNotFound` for the request's issue's project, `linkNotFound` for the other end's).
4. The link read again `for no key update`, joined to both issues with `deleted_at is null` and to the locked projects, then `allowed(read)` on both (any failing: 404 `link_not_found`, or `issue_not_found` when it is the request's own issue).
5. The ability: `update` on both issues (403, recorded).
6. Already removed (after the ability, before the archive, as a comment's delete): when the pair has no live link now, 204 with nothing written; when it has one (linked again since, by an Undo in another tab or by somebody else), 409 `link_replaced` with that live link, so a page holding the old id does not drop a row that is still true.
7. Either project archived: 409.
8. `removed_at = now(), removed_by = caller` and the two `link_removed` events.

Read (`GET /issues/:key/links`): `IssueService.get` first (404), then one query of the issue's live links joined to the other end through the list's row reader (`listRows`, `toListItem`), filtered by `other.deleted_at is null` and `other.project_id in visibleProjectIds(db, access)`, then `allowed(read)` on every other end; a refusal there means the SQL and the ability drifted and fails loudly (`drifted`), as `search` does. Archived projects are read like any other.

The service is `LinkService` in `apps/api/src/issues/link.service.ts`, with `list`, `add` and `remove`; the controller is `LinksController` in the same folder. `IssueService.history` and `activity` learn the link events (below). Nothing else writes `issue_link`, and `write-path.spec.ts` guards it (see "Grants").

**History and Activity read links at read time.** `IssueService.history` and `activity` read in one `repeatable read`, read-only transaction, as the board does, so the page query, `changeEntries` and the link fill see one snapshot and an end hidden or deleted between them cannot leave an entry without its other end. `history` and `activityPageQuery` (the stream's ordering query) add one condition, so that pages stay full and no hidden link is ever an entry:

```sql
and (e.link_id is null or exists (
  select from issue_link l
  join issue o on o.id = case when l.from_issue_id = e.issue_id then l.to_issue_id else l.from_issue_id end
  where l.id = e.link_id
    and o.deleted_at is null
    and o.project_id in (<visibleProjectIds>)
))
```

The change rows of a page (`changeEntries`) then read, for the link events among them, the link row and its other end's current key and title (one query by `link_id = any($ids)`, the same join), and fill `link: { as, issue: { key, title } }`, where `as` is derived from the row's kind and whether the event's issue is its `from` or its `to` end. A link event the fill does not find in that snapshot is a drift and fails loudly, as `drifted` does. A link to an issue deleted later disappears from both issues' Activity until the issue is restored, as the link itself does. The cost is a primary-key probe of `issue_link` and `issue` for link events only.

**The board's blockers.** `BoardService` reads, for the page of cards it just read and in the same read transaction (one snapshot), one query:

```sql
select l.to_issue_id as card, b.* -- the list row's columns of the blocker
from issue_link l
join issue b on b.id = l.from_issue_id
where l.kind = 'blocks' and l.removed_at is null
  and l.to_issue_id = any($cards::uuid[])
  and b.deleted_at is null and b.resolved_at is null
  and b.project_id in (<visibleProjectIds>)
order by l.to_issue_id, l.created_at, l.id
```

as `openBlockers(db, access, ids)` beside `cardSignals`, one query per page of at most 200 cards on `issue_link_to`, never one per card, merged into each card's `blockedBy`. Done cards (the done panel, and a card whose status is in the done category) get an empty list without being asked about. `allowed(read)` on each blocker row fails loudly on a drift, as `search` does. The issue list's rows, the backlog's and `search_issues` do not change: `issueListItemSchema` is untouched (see "The board card and the rows").

**The picker's search** is the command menu's, with no new parameter: `GET /api/v1/issues?text=…&limit=20` from two characters, which finds issues by part of the title or the start of the key across every project the caller reads and leaves archived projects out, and, when the text is a whole key, `GET /issues/:key` beside it, both 150 ms after the last key. The exact key comes first, so DSP-21 is found even when DSP-210 to DSP-219 fill the title search. The exact lookup and the recent issues can return an issue of an archived project; the web marks it rather than hiding it (below). Every mark is checked again by the server on Link. See "The picker" for the marks.

### MCP and personal tokens

Kept in step with REST: every tool calls `LinkService`, so rights, refusals, history and visibility are the same. New input and output contracts go into `packages/contracts/src/mcp.ts`.

- `get_issue` (every token): its output gains `links`, the same list as `GET /issues/:key/links`. Its text gains, after the fields, a "Links:" block grouped as the page groups them ("Blocked by: DSP-212 Keep the active route when the app goes to the background (In progress)"), or "No links.". Titles go through `oneLine`.
- `get_issue_history` (every token): link entries appear, with their link, worded "linked this issue: blocked by DSP-212" and "removed a link: blocked by DSP-212"; hidden ones are absent, as in REST.
- `link_issues { key, as, other }` (`issues:write`): as `POST`. Answers the link and "DSP-214 is now blocked by DPF-41." or, for the 200 repeat, "Already linked: DSP-214 is blocked by DPF-41.". `idempotentHint: true`.
- `unlink_issues { key, other }` (`issues:write`): `other` is resolved as `POST` resolves it (hidden, deleted or made up: `link_not_found`, one body for all); the live link between the two is removed as `DELETE` removes it, answering "DSP-214 is no longer blocked by DPF-41." with `{ removed: true }`. When both issues are visible and no live link is between them, it answers "DSP-214 and DPF-41 are not linked." with `{ removed: false }`, not an error, so a retry after a lost answer is a no-op. `idempotentHint: true`, `destructiveHint: false`: a link can be linked again and both histories keep it. It names no wording, which the one-link-per-pair rule allows (see "Open for the owner" 4).
- `get_board`: its structured cards gain `blockedBy` through `boardCardSchema`; its compact text is unchanged, as it was for labels.
- The issue brief (`briefText`, used by the `issue_brief` resource, `start_issue` and the `start` prompt) gains, after the fields, "Blocked by:" with the open blockers the token may see (key, title, status, assignee), or nothing when there are none, and "Other links:" with the rest, each on one line. `docs/ideas.md` ("Start from the card") already promises linked issues in the brief.
- Error hints (`mcp/tool-result.ts`, `NEXT`): `link_not_found: 'Check the keys, or call get_issue for its links.'`, `already_linked: 'Call unlink_issues first to change how they are linked.'`, `link_loop: 'The chain of blockers in path already leads back; link the other way or not at all.'`, `link_loop_unchecked: 'The chain of blockers is too long to check; link fewer issues by blocks.'`. `link_replaced` cannot reach MCP: `unlink_issues` removes by pair, never by an old id.

What a personal token may do, over REST and MCP alike: an `issues:read` token reads links whose two ends are both in projects its owner reads and inside its project limit. An `issues:write` token also links and unlinks where its owner may change both issues, both inside its limit. An issue outside the limit is, for the token, an issue that does not exist: `visibleProjectIds` already applies the limit, so a link to it is not listed, a link to it is refused with the same 404, and a remove of a link to it answers 404 `link_not_found`. No new CASL action and no change to `TOKEN_KEEPS`: links use `read` and `update` on Issue, which tokens keep as they are.

### Permissions and visibility

No new CASL action. The rules use the ones that exist, through `allowed()` with tagged subjects:

| Who | Read links | Link | Remove a link |
|---|---|---|---|
| Cannot read this issue's project (not a member of a private project, another token's limit) | 404, as if nothing existed | 404 | 404 |
| Can read this issue but not the other | the link is not listed, not counted, not in Activity | 404 `issue_not_found` for the other, as for a made-up key | the link is not listed; its id answers 404 `link_not_found` |
| Viewer of either project | yes | 403, recorded | 403, recorded |
| Member of both (`update` on both issues) | yes | yes | yes, whoever made it |
| Project Admin, organisation Owner or Admin | yes | yes | yes |
| Either project archived | yes | 409 `project_archived` | 409 |
| Token `issues:read` | yes | 403 | 403 |
| Token `issues:write` | yes | as its owner, both ends inside its limit | as its owner, both ends inside its limit (otherwise 404 `link_not_found`) |

- The right asked for is `update` on both issues, for linking and for removing. A link appears on both issues' pages, in both histories, and as a chip on the blocked issue's board, so it changes what the other project's people see; whoever may not change an issue may not change what it says. Removing needs the same right as making, and anyone with it may remove anyone's link, as anyone who may edit a field may change anyone's value. See "Open for the owner" 1.
- A person who cannot see an issue cannot learn it exists by trying to link to it: a hidden key and a well-formed made-up key go through the same steps to the same 404 body, and the check for "self", the ability and the pair's existing link all come after both issues are known to be visible. The 403 for a Viewer is answered only when both issues are readable, so it says nothing the person could not read.
- Refusals for the role are recorded as issue commands' are, by `this.audit.refusals` with outcome `denied`: `AuditDetails` gains `issue_linked: { key, otherId, as }` and `issue_unlinked: { key, linkId }`, and `AUDIT_DETAIL_KEYS` gains `issue_linked: ['key', 'otherId', 'as']` and `issue_unlinked: ['key', 'linkId']` (without them `record()` throws and a refusal becomes a 500); `audit-log.service.spec.ts`'s key table follows. `key` is the request's own key, as other issue refusals record it; the other issue is recorded by id, never by key or title, so no key from another project is frozen into the log. No screen reads denied audit rows today; one that ever shows these must resolve `otherId` when reading, through the reader's visibility. The target is the request's issue (`{ type: 'issue', id }`). Successes are recorded in `issue_event` only, as for issue commands.
- Archived projects are read-only: their links are listed and shown on both ends, and any link or remove touching an issue of an archived project is refused. The picker marks an issue of an archived project as not linkable, and a row whose other end is in an archived project has no Remove (see "The page"). An open blocker in an archived project keeps blocking until it is done or its project is unarchived; see "Open for the owner" 13.
- Deleted issues (deletion is not built in the interface yet; the column exists): a link stays live in the table when one of its issues is deleted, and every read filters the deleted end out, so the link disappears from the other issue's section, Activity, board chip, brief and MCP; restoring the issue brings it all back unchanged. Linking to or from a deleted issue is a 404; removing a link whose other end is deleted is a 404 `link_not_found`.
- Cross-project links are allowed wherever the person may change both issues; the rows show the other issue's key, whose project part says where it lives. A project made private later hides its end of every link from people who lose access, everywhere at once, because every read checks visibility at read time.

### Loops and blocking

**Loops.** "X blocks Y" is refused when Y already blocks X, directly or through other issues, along live "blocks" links whose issues the caller may see and that are not deleted. The walk visits each issue once:

```sql
with recursive reached (id) as (
  select $y::uuid
  union
  select l.to_issue_id
  from reached r
  join issue_link l on l.from_issue_id = r.id and l.kind = 'blocks' and l.removed_at is null
  join issue o on o.id = l.to_issue_id and o.deleted_at is null and o.project_id in (<visibleProjectIds>)
  where r.id <> $x
)
select id from reached limit 10001
```

`$x` is the new link's blocker and `$y` the issue it blocks. `union`, not `union all`, and no path column, so each issue enters once and the work is bounded by the issues and links reachable from Y, never by the number of paths (a lattice of layers that each block both issues of the next has 2^n paths and 2n issues). The outer `limit` stops the recursion early. When X is not among the rows, the link passes. When it is, a second query reads the live visible "blocks" links among the reached issues and the code rebuilds one shortest path from Y to X by a breadth-first walk with one parent per issue, answered as keys in `path`.

- The direct case (Y blocks X) never reaches this query: the pair already has a link, so step 6 or its re-read in step 8 answers `already_linked`.
- A cap, since the walk runs under one lock for the organisation: past 10 000 reached issues, or past `set local statement_timeout = '2s'` (taken just before the walk, and lasting for the rest of the transaction, which is only the insert and two events after it), the link is refused with 422 `link_loop_unchecked` and no path, never a 500; the service catches the timeout's `query_canceled` and answers that code. It says nothing about hidden issues, because the walk only reads visible ones.
- Through visible issues only, on purpose: a refusal names the chain (`path`), and a chain through an issue the caller cannot see would tell them that issue and its links exist. So loops can exist: closed through an issue the linker could not see, after a deleted issue in the middle of a chain is restored, or under a token's project limit. Every reader of links must stand a loop. The board and the page read one step only, so they do; the brief reads one step only; anything that walks the graph later (a chain view, a Ready check) must keep a visited set. A reader who sees a whole loop sees every issue in it blocked; removing any link of it ends the loop. See "Open for the owner" 7.
- Serialised: a `blocks` link takes `pg_advisory_xact_lock(hashtextextended('wilco.issue_link.blocks', 0))` before the re-read and the walk, so two links that would close a loop together cannot both pass, and two opposite "blocks" links on one pair at once answer one 201 and one 409, as they would one after the other. Other kinds take no such lock. Every `blocks` link in the organisation waits for the one before it for that walk's milliseconds. One lock for the whole organisation is a known ceiling: if linking is ever measured to queue, the lock can be taken per connected group of issues instead.

**Blocked.** An issue is blocked, for a reader, when at least one live `blocks` link points to it from an issue that reader may see, that is not deleted, and that is not done (`resolved_at is null`, the done category). So:
- A blocker the reader cannot see is not shown and does not make the card blocked for them. The card then says less than the whole truth to that reader, and never anything false about what they can see; the alternative, "Blocked by an issue you cannot see", would reveal that a hidden issue and a link to it exist. See "Open for the owner" 2.
- A done blocker stops blocking: it leaves the card's chip and its popover at once, stays on the issue page under "Blocked by" (after the open ones, its title quieter), and the group label stops using the blocked colour when no open blocker is left.
- A blocker reopened (out of the done category) blocks again; nothing is stored about it.
- An open blocker in an archived project keeps blocking (Open 13).
- "Duplicates" and "relates" never block.

### The page

**Where.** In the issue page's `.body`, between `app-description-card` and `app-activity-section`, the same column. The section sits 28 under the description (the column's `gap`, `--space-28`); Activity keeps its own `margin-block-start: var(--space-8)`, so it stays 36 under whatever is above it, now the section. Activity, and the comment composer that is the first row of its card, move down by the section's height and change in nothing else. With no links, a Member sees only the heading row and the lead, so the composer moves down by that row, the lead and the gap (measured in delivery 2); a Viewer and anyone in an archived project see nothing at all when there are no links, so for them nothing moves.

**The heading row.** `h2` "Linked issues" at the start, 16/22 semibold, `--text`, as Activity's heading. At the end, for a person who may link (`mayWork(project)`), the "Link an issue" button: `appButton="ghost" size="sm"` with `app-icon name="link"` (the icon exists), and its key cap `L` beside it, not in it, as Description's Edit has its `E` (WCAG 2.5.3: the letter is not part of the name a speech user says), with `aria-keyshortcuts="L"`. While the picker is open the button reads "Done linking", its cap reads `Esc`, and it carries `aria-expanded="true"` and `aria-controls` naming the picker. No count, anywhere in the section.

**L.** A single L opens the picker from anywhere on the issue page, through `opensOnKey(event, openDialogs, 'l')`, the same guard as E and C: no modifier, not repeated, not composing, no dialog open, not in a field, editor, menu, listbox or overlay. L is free: the built single keys are C (New issue, on the lists), E (Edit the description), J (the board's next changed card) and Mod+K (the command menu, and Link inside the description editor, which owns its keys while focused); there are no G chords in the built app. The closed comment composer already swallows printed keys that land on it, so L typed there writes an "l" in the composer, as E does today. L when the picker is open moves focus to its field.

**The lead, with no links.** Under the heading, Activity's lead exactly: 13/18 `--text2`, `--space-8` above it: "What this issue waits for, blocks or repeats." No card is drawn: the section is the heading row and this line. Opening the picker then draws the card, with only the picker in it, `--space-16` under the lead, as Activity's card sits under its lead. With links there is no lead, and the card sits `--space-12` under the heading row.

**The card.** One `.wl-card` (`--radius-card`, `--card-shadow`, the card surface), padding at the foot `--space-6`, holding the groups and, when open, the picker. The card holds no `.wl-entries`, so it declares the rows' inset itself with the same values, `--entries-inset: var(--space-20)` and `var(--space-16)` under 640, and every part below uses it, so its rows line up with Activity's. No inner card, ring or fill anywhere inside it.

The card's content is one grid, so keys line up across every group and the picker's results: `grid-template-columns: 14px auto minmax(0, 1fr) auto var(--links-remove, 28px)`, with `--links-remove: 0px` when the person may not change links, `--space-10` between columns and the inset at the start. Each `h3` spans `1 / -1`; each `ul` and `li`, and the picker's listbox and its options, are `display: grid; grid-column: 1 / -1; grid-template-columns: subgrid`, so the key column (`auto`) is as wide as the widest key in the whole card, whatever its project, and a result's key lines up with a row's. Under 640 the assignee track is 0.

**The groups.** In this order, each only when it has a link: Blocked by, Blocks, Duplicates, Duplicated by, Relates to. Each is an `h3` label (12/16, semibold, `--text3`, padded `--space-14` at the top and `--space-2` at the foot, the inset at the start) and a `ul.wl-list` named by it (`aria-labelledby`). "Blocked by" is in `--chip-danger-text` (its contrast on the card is measured in delivery 2 and must reach 4.5:1 in both themes; the prototype measured the same token on the chip's fill at 6.2:1 in light and 8.2:1 in dark) while at least one of its issues is open, and `--text3` once all are done. Within a group the open issues come first and the done ones after them, each part oldest link first.

**A row** is an `li.wl-row` of the lists' molecule (`list.css`; the card draws the edge), so its hover (the row's background to `--canvas`, no underline, no lift), its inset divider (`--divider`) and its focus ring (`--focus-ring` at `--focus-offset-inset`, drawn on the row) are the issue list's, exactly. The row's name is `a[appListRow]` wrapping the key and the title, as `IssueRow`'s link does, stretched over the row; its name is "DSP-212 Keep the active route when the app goes to the background", described by the status and the assignee; it opens the issue in the same tab. The cells, from the same atoms as `IssueRow`: `app-status-glyph` (14 px) with the status named in the row's description, `app-issue-key size="sm"` (the project part quiet, the number bold), the title on one line with an ellipsis (`--fw-medium`; a done issue's title `--text3`), and the assignee as `app-person-label` (face 20, name in 13 px `--text3`; "Unassigned" with the empty face). At least 44 px high, padded `--space-4` and `--space-12` at the end. Unlike the issue list's row, this row leads with the status glyph and has no type icon, priority, size or labels, and it names the assignee instead of showing a face alone: whether a linked issue is done, and who has it, is what a link needs, as the prototype's A drew it and as the command menu's issue rows show it. This is the one deliberate difference from the list's row, and the reviewer compares the two.

**Remove** is a ghost button of 28 px (`--radius-md`) with the `close` icon in `--text3`, `--text` and `--hover` on hover, named "Remove the link to DSP-212". It is at opacity 0 until the row is hovered or the button has focus, and always shown under `(hover: none)`, so touch has it at rest. It sits above the row's stretched link (`z-index: var(--z-content)`, as the label chips do). It is drawn only where `mayWork` holds for both projects: this issue's, and the other end's, found in `ProjectsStore` by the key's project part (an archived project, or one where the person only reads, has none). A person who may not change any link here sees no Remove, and the column is 0 wide.

**The picker** opens at the foot of the same card, under the list's divider (`box-shadow: var(--divider)`, as Activity's foot), padded `--space-8` at the top, `--space-12` at the end, `--space-6` at the foot and the inset at the start; when there are no links it is the card's only content and has no divider. No layer, no panel, no box. From the top:
1. The wording, a `fieldset` whose `legend` reads "This issue" (13 px, `--text3`, on the line's start) and five radio buttons drawn as pills, 28 px high, 13 px at `--fw-ui`, in the prototype's order: "is blocked by", "blocks", "relates to", "duplicates", "is duplicated by". The chosen one wears the chosen-tab look of `.wl-segmented` (`--select-dot` fill, `--card` text, semibold), so it reads as every chosen segment in the app; the others answer hover with `--hover`. Arrows move the choice, as radios do; the group is one tab stop. The first opening chooses "is blocked by"; later openings on the same page keep the last choice. The line wraps under 640 px.
2. The find field, 40 px, the `search` icon in `--text3`, an unframed text input on the card's surface with focus shown by the caret alone (`caret-color: var(--accent)`, as the command panel's field and the description editor), named "Find an issue to link" (`aria-label`, `i18n`), placeholder "Find an issue by key or title", `role="combobox"` with `aria-controls` the list, `aria-autocomplete="list"`, `aria-expanded` and `aria-activedescendant`. Focus goes here when the picker opens.
3. The results, a `role="listbox"` named "Issues", on the card's subgrid: options of at least 36 px, `--radius-md`, with the status glyph, the key, the title on one line and, for one that cannot be linked, its reason (12 px, `--text3`) at the row's end: the title and the reason share one cell from the title's track to the row's end (`grid-column: 3 / -1`, the title ellipsizing before the reason), so a reason never widens the shared assignee track and the rows above never move as results arrive. Hover `--hover`, the active option `--press`. With nothing typed, the person's recently opened issues (`readRecentIssues`, at most 4, as the command menu shows them, without faces); from two characters, the search as the command menu runs it (see "The picker's search"), the exact key first, stale answers dropped. Each result is marked from what the page holds: a result whose project is not in `ProjectsStore` is dropped; the others are linkable, or kept after the linkable ones with `aria-disabled="true"`, their title and key in `--text3`, and their reason:
   - the issue itself: "This issue";
   - already linked (one link per pair): "Already linked: blocks", with the existing wording; a direct loop is covered by this, because the pair is linked, and a longer loop is not known to the page and is answered by the server on Enter;
   - its project is archived: "Its project is archived";
   - a project where the person may not change issues (`mayWork`): "You can only read it".
4. The note line, 12/16 `--text3`, `aria-live="polite"`: "Nothing matches “zzq”." for an empty answer, and the refusals below.
5. The key hints, 12 px `--text3`: `↑` `↓` pick, `↵` link, `Esc` close, as key caps, hidden on touch as every key cap is.

Keys in the field: ↓ and ↑ move the active option (wrapping), Enter links the active one, Escape clears the text first and closes the picker when the text is empty, with focus back on "Link an issue". Enter on an option that cannot be linked puts its reason in the note line ("DSP-214: this issue.") and sends nothing. Enter while the search is still on its way waits for the answer and acts on its first option, as the command menu holds Enter. A click on an option links it. While a link is on its way the list is `aria-busy` and further Enter or clicks are ignored.

**Linking.** `POST` with the chosen wording and the option's key. On success the row appears where the order puts it (a new link: last among the open, or the done, rows of its group), fading in over `--dur-base` (opacity and `--shift-sm`, the `wl-enter` motion), the field empties, focus stays in the field for the next one, "Linked: this issue is blocked by DSP-212." is said, and the page reads Activity again (`reloadActivity`), so the new entry shows. The page's issue is not read again: its version did not change. A 200 repeat does the same, the row being already there. Refusals keep the text and say why in the note line: 409 `already_linked`, "DSP-212 is already linked: blocks."; 422 `link_loop`, "Not linked: it would close a loop of blockers (DSP-214, DSP-209, DSP-212)." with the path's keys; 422 `link_loop_unchecked`, "Not linked: its chain of blockers is too long to check."; 404, "There is no such issue, or you cannot see it."; 403, "You cannot change both of these issues."; 409 `project_archived`, "Depot floor is archived: its issues cannot be linked."; a network failure or any other code, the toast "The link was not added. Try again." Losing the right on this issue (a 403 when the other end is in the same project, or the page's next read) turns the section read-only as the description does.

**Removing.** Remove sends `DELETE`. Under full motion the row fades out over `--dur-fast` first, by opacity alone (the global `wl-fade-out`; motion is transform and opacity only, design-system rule 4), and the rows below then close the gap at once; a smoother close would be a transform, never a height. On success the row is gone, focus goes to the next row's Remove, or the one before, or "Link an issue" when the card is empty (then the card goes and the lead shows), the page reads Activity again, and the toast says "Removed the link to DSP-212." with Undo, through `ToastService.show(text, 'done', undefined, { label: 'Undo', run })`, the board's pattern: no timer, no key; the toast stays until it is dismissed, replaced or the page is left, and any later link or remove on the page takes its Undo back (`withdraw()`, which keeps the sentence), since the Undo would then no longer put back what the person sees. When the offer is taken back while focus is on the toast's Undo, focus goes to "Link an issue", as the board moves it to the card. Refusals of the remove keep the row and focus on its Remove, and say, in the toast: 403 "You cannot change both of these issues."; 409 `project_archived` "Depot floor is archived: its links cannot be changed."; 409 `link_replaced` puts the answer's link in place of the row and says "DSP-212 was linked again meanwhile."; 404 `link_not_found` drops the row and says "That link is no longer there."; a network failure or any other code "The link was not removed. Try again.". There is no confirm dialog: Undo is the safety, and the history keeps both events.

**Undo** follows the Undo design on `main`. The row shows back at once, where the order puts it (last among the open, or the done, rows of its group, since an Undo makes a new link), and its Remove is `aria-disabled` until the answer gives the new link's id; focus goes to that Remove. The `POST` of the removed wording and key is sent. As Undo is pressed the toast says "The link to DSP-212 is back." (`done`, no action), in the board's pattern of saying the put-back sentence at once ("Moved DSP-6 back to To do."); once it is put back Activity is read again and the sentence stands. Refused: the row goes again, focus goes to "Link an issue", and the toast says "The link to DSP-212 was not put back." followed by the reason in the words of Linking (for example "The link to DSP-212 was not put back. Depot floor is archived: its issues cannot be linked."). Not saved (a network failure): "The link to DSP-212 was not put back. Try again." with the same Undo offered again; a retry that already landed answers 200 and is the same Undo.

**The Viewer and the archived project.** With links: the heading and the card with its rows, no button, no Remove, no picker; L does nothing. With none: the section is not drawn.

**Loading and failures.** The links arrive with the issue, read in the issue store's `Promise.all` beside the project, the activity and the people, so the section is drawn complete with the page and nothing jumps in later; the skeleton is unchanged. If that read fails the page fails as a whole, as it does today when Activity fails, with its built Try again. Links are not read again on their own except after the page's own link commands, which patch the list from their answers.

**Announcements**, polite, through `announcePolitely`: "Linked: this issue is blocked by DSP-212." (and "blocks", "relates to", "duplicates", "is duplicated by"), the note line's refusals (it is a live region), and nothing for opening and closing the picker, where focus says it. The toasts are already announced.

**Focus after each action**, collected: L or the button, the find field; Escape or "Done linking", the button; link, stays in the field; a refused link, stays in the field; remove, the next row's Remove, else the one before, else the button; a refused or failed remove, its Remove; Undo, the returned row's Remove; a refused Undo, the button; the Undo taken back while focused, the button.

**Activity's link rows.** A link event is a change row of the built kind in Activity (and in `GET /history`), on both issues: "<b>Anna K.</b> linked this issue: blocked by DSP-212" and "<b>Anna K.</b> removed a link: blocked by DSP-212", the wording in `--text2`, the key as a link to the issue in the mono issue-key look at the sentence's size (`app-issue-key size="sm"`, as the order sentence "moved this in the order, after DSP-6" and the section's rows draw a key), on the sentence's baseline, with no underline, under the pointer the `--canvas` fill a list row takes (`list.css`), its padding clear of the words beside it, and the title as its `title`, then the channel, as every change row. The words are the group labels from that issue's side, so the other issue's row reads "linked this issue: blocks DSP-214". Under the Activity filter they are changes.

**390 px.** The card's inset is 16; the assignee track is 0 (the description still says the assignee); the title keeps one line; the wording pills wrap onto two lines under the legend; the results drop the reason to a second line under the title (their cell `grid-column: 3`); Remove is always visible; key caps are hidden on touch; no horizontal scroll.

**Reduced motion.** The motion tokens are already near zero: rows neither fade in nor out, the picker appears at once.

**Forced colours.** The section relies on no colour alone: the blocked group is named "Blocked by" in words, and the board's chip says "Blocked by" in words. The chosen wording pill follows `.wl-segmented`'s forced-colours rule (a `Highlight` fill, `HighlightText`, `forced-color-adjust: none`), by sharing its selector or its rule. The rows' dividers and the picker's divider behave as the lists' and Activity's do, with no rule of their own. Focus rings use `--focus-ring`, which forced colours keep.

### The board card and the rows

**The blocked chip.** A new `Chip` tone `danger`: `--chip-danger-bg` fill, `--chip-danger-text` text (tokens that exist; today only the danger button uses them), no ring, 22 px, 12/16 semibold, padded `--space-8` at the end and 7 px at the start for the glyph, `--space-6` between. A filled tint, as the specification allows a chip only when something needs action; not orange. Its content: the blocked glyph (12 px, an arrow stopped at a bar: `M2 8h7.2 M6.6 5.2 9.4 8l-2.8 2.8 M12.8 3v10`, stroke 1.8, round caps), "Blocked by", the first blocker's key in the mono face (11/600, `font-stretch: 87.5%`), and " +1" (" +2" …) when there are more. The glyph is drawn inline by the chip's own component in the board's chunk, not as a new `app-icon` case, so the main chunk does not grow. (A circle with a slash was tried and dropped: it is the Bug type's glyph.) On hover the fill darkens slightly (`filter: brightness(.97) saturate(1.1)` in light, `brightness(1.12)` in dark, as drawn).

**The stuck chip's forms.** Today the stuck chip (`board-card.html`) holds a visible sentence (`aria-hidden`) and an sr-only "Stuck: …" sentence, and its id `ids.chips` is in the card link's description. It gains three forms, chosen by the card: whole (as today); short, a new ICU message "4 days here" (the first half), with `title` set to the whole visible sentence; and hidden, which hides only the visible part (`display: none` on the chip's box and its aria-hidden span) and keeps the sr-only sentence with `ids.chips` in the DOM, so the description keeps saying it. The blocked chip's sentence is its own sr-only span, `ids.blocked`, listed in the link's description after the last change and before the stuck chip: key row, last change, blocked, stuck, labels, mark.

**The one-line rule.** A card keeps one chip line. In order: the blocked chip, first and always whole; then the stuck chip, whole when the line has room for it and at least the labels' "+N" after it, and otherwise short; then the labels, as many as fit, then "+N" (`fitLabels`, as built). When even "+N" has no room (two blockers and stuck, the prototype's DSP-240), the labels give way on that card entirely; the card's description still says them. Should the whole blocked chip and the short stuck chip together still pass the line (a long key with "+9"; the styleguide's worst card checks it), the stuck chip is hidden too, its sentence kept in the description; the blocked chip never shortens. The measure is the card's: `BoardCardView` reads the chip line's width and the blocked and stuck chips' widths with a `ResizeObserver` and on fonts loaded, as `LabelChips` does, and tells the stuck chip which form to show; `LabelChips` gains the rule that "+N" hides when it does not fit either. No card that already has a chip line grows (a card with no labels that is not stuck gains the line, as it would with its first label; the owner accepted it): a 314 px column (`--board-column`) has 278 px for chips, measured in the prototype ("Blocked by DPF-41" is 144 px, the whole stuck sentence 162 px). The blocker's own card shows nothing about what it blocks.

**A click** on the blocked chip opens a popover under it, the label popover's look (`.wl-menu-panel`, `MENU_POSITIONS_START` then `MENU_POSITIONS`, pushed into the window, 300 px at most): the heading "Blocked by" (12/16, `--fw-strong`, `--text3`), then each open blocker as a link to it: status glyph, key and title (two lines at most), and under them "In progress, Anna K." in 12/16 `--text3`; then the quiet note "A blocker stops showing here once it is done." Escape or a press outside closes it; a click on a blocker opens that issue. A tap does the same.

**Out of the Tab order.** The chip is a pointer shortcut, hidden from screen readers (`aria-hidden="true"`) and `tabindex="-1"`, as the label chips are; a press never takes focus. The `ids.blocked` sentence says "Blocked by DSP-212, Keep the active route when the app goes to the background, In progress." (each open blocker, separated by semicolons), so a screen reader hears it with the card, and the keyboard reaches the blockers by opening the issue. A press that travels is the card's drag (`data-lifts`), as on a label.

**Below 600 px** the board shows one column of full-width cards; the same rule holds with more room.

**Rows of the lists and the backlog** do not show blocked in this version: `issueListItemSchema` does not change, so the issue list, the backlog, a sprint's list and `search_issues` read exactly as today. See "Later".

### Architecture in the web app

The section lives in `issues/`, in the issue page's lazy chunk; the chip in the board's. Nothing is added to the initial bundle.

- `LinksSection` (new, `links-section.ts`): the heading row with the button and its cap, the lead, the card with its grid, the groups and the picker; inputs `links`, `canLink`, `projects` (for the picker's marks and each row's Remove), `busy`; outputs `link`, `remove`. Its own styles keep under the 4 kB component style budget.
- `LinkRow` (new, `link-row.ts`, an attribute component on the `li.wl-row`): status glyph, key and title inside `a[appListRow]`, person label and Remove (only when `canRemove`, both projects passing `mayWork`), from the same atoms as `IssueRow`. `IssueRow` itself is not reused: its cells take the issue list's grid columns (type, priority, size, labels), which the link row does not have.
- `LinkPicker` (new, `link-picker.ts`): the wording radios, the find field and its listbox, the note line and the hints. Its search is the command menu's (`/issues?text=…&limit=20` from two characters and the exact key's `GET /issues/:key`, `SEARCH_DEBOUNCE_MS`, stale answers dropped), and its empty list reads `readRecentIssues`, the first 4. `SEARCH_DEBOUNCE_MS`, `SEARCH_LIMIT` and the 4 shown recent issues (`RECENT_SHOWN`) move from `shell/` to `commands/` and are exported, used by both. There is no Parent picker in the app yet, and the assignee picker is `app-select searchable`, a popup whose panel would be a box inside the card, so the find-and-pick here is its own, on the command panel's field look and the combobox pattern the command menu and the project switcher use.
- `link-words.ts` (new): the five wordings in the page's words, the group labels, the Activity sentence, the toast, refusal and announcement sentences, all `$localize`.
- `IssueStore` (`issue.store.ts`): `links` read in the load's `Promise.all` with `issueLinksSchema`, and `links.set([])` in `load()`'s reset; `addLink(as, key): Promise<LinkOutcome>` and `removeLink(link): Promise<UnlinkOutcome>`, patching `links` from the answer; stale answers dropped by the store's `run` counter; each success calls `reloadActivity()`. The outcomes:

  ```ts
  type LinkRefusal =
    | { ok: false; reason: 'already_linked'; as: LinkAs }
    | { ok: false; reason: 'link_loop'; path: string[] }
    | { ok: false; reason: 'link_loop_unchecked' | 'not_found' | 'forbidden' | 'archived' | 'failed' | 'dropped' };
  type LinkOutcome = { ok: true; link: IssueLink } | LinkRefusal;
  type UnlinkOutcome =
    | { ok: true }
    | { ok: false; reason: 'link_replaced'; link: IssueLink }
    | { ok: false; reason: 'link_not_found' | 'forbidden' | 'archived' | 'failed' | 'dropped' };
  ```
- `IssuePage`: places `app-links-section` between the description card and the Activity section; owns L, focus, the toast with Undo and its withdrawal (focus to the button when it held the toast's Undo), and the read-only turn on a lost right.
- `ActivityList`: the link change row (the sentence, the key link) beside the built change kinds.
- `issueCommands` (`issue-commands.ts`): the verb "Link DSP-214 to an issue…" (`id: 'link'`, icon `link`, keys `L`, synonyms "blocks, blocked, duplicate, relates, dependency"), an `open` verb that opens the picker and scrolls the section into view, as "Edit the description" opens the editor; only for a person who may link, and not while the picker is open.
- `BlockedChip` (new, `blocked-chip.ts`, board chunk): the chip with its inline glyph and its popover. `Chip` gains the `danger` tone. `BoardCardView`: the chip first in `.chips`, the one-line measure, the stuck chip's three forms, the `ids.blocked` sentence and its place in the description. `LabelChips`/`fitLabels`: "+N" hides when it does not fit.
- i18n: every word is `$localize` or an `i18n` attribute; "+N" and the plurals of "days here" (whole and short) are ICU; the key hints come from `shortcutCaps` and `shortcutAria`.
- The styleguide: `styleguide/issue-parts.ts` gains the section with a few links (an open and a done blocker, a cross-project row, a duplicate, a relates, a row whose other end is archived), with many, empty for a Member, the Viewer's view, the picker open with linkable and refused results, the note line's refusals, and a row's Remove at rest, on hover and on touch, beside an issue list row for comparison; `styleguide/board-parts.ts` gains cards with a blocked chip alone, with stuck short, with labels behind "+N", and the worst card with no room for labels or the stuck chip, and the popover; each in light and dark.
- `docs/design/design-system.md` gains `LinksSection`, `LinkRow`, `LinkPicker` and `BlockedChip` in its inventory, the chip's `danger` tone in 5.2, the stuck chip's forms, and the one-line rule beside the label chips' rule.

### The command menu

"Link DSP-214 to an issue…" is a verb of the issue page in the first version (above). It costs one entry in `issueCommands` and its handler, uses the key the page already has, and keeps the rule that every verb of the page has a way in from the menu. Linking from the menu itself (choosing the wording and the issue in the menu's steps) is Later.

## Calls made while writing

Defaults taken on the prototype's open questions, which the owner has not answered:
- On board cards the blocked chip shares one line with the stuck chip and the labels, as the prototype's default draws it: the blocked chip first and whole, the stuck chip short (or hidden on the worst card, its sentence kept for screen readers), labels behind "+N"; no card that already has a chip line grows, and a card without one gains exactly that line (accepted by the owner). See "Open for the owner" 3.
- A blocker does not name what it blocks on its card. See "Open for the owner" 5.
- A blocker that is done stops showing as blocking.
- The prototype's five wordings over three stored kinds (blocks, duplicates, relates); a "duplicates" link only records, it closes nothing. See "Open for the owner" 12.
- Links may cross projects only where the person can see both issues, and an issue the reader cannot see is never revealed by a link: not in reads, refusals, their timing, the audit log, Undo's refusals nor MCP.
- Removing a link offers Undo in the toast, following the Undo design on `main`: verb-first sentences, the row back at once, "was not put back" refusals, the same Undo offered again when it did not reach the server, focus moved off a withdrawn Undo.
- Two blockers read "Blocked by DSP-212 +1", as drawn.

Calls on what the prototype and the question left open or the code showed:
- One live link per pair of issues, whatever the kind (the prototype's "Already linked: …" for any kind); the database enforces it with one partial unique index on the unordered pair, which also makes a direct loop impossible under concurrency. See "Open for the owner" 4.
- Linking and removing need `update` on both issues. See "Open for the owner" 1.
- Loops are refused through the whole chain, through issues the caller may see and that are not deleted, by a walk that visits each issue once, capped at 10 000 issues and 2 s (past either, 422 `link_loop_unchecked`), serialised by one advisory lock for `blocks` links; the refusal names one shortest chain. Loops through hidden issues can still exist, and every reader of links stands them. See "Open for the owner" 7.
- "Blocked" on a card counts only open blockers the reader may see; a hidden blocker is neither shown nor hinted at. See "Open for the owner" 2.
- An open blocker in an archived project keeps blocking, and its link cannot be removed until that project is unarchived. See "Open for the owner" 13.
- A link changes neither issue's `version` nor `updated_at`. See "Open for the owner" 6.
- Link events are written on both issues with the link's id only (a new `link_id` column) and no value: the wording is derived when reading from the link row, whose kind and ends never change (a trigger for every role, the grants and the role guard for the application's), so no event can state the wrong end's wording; keys and titles are read at read time and only for readers who may see them. History and Activity filter hidden ones in SQL so pages stay full, and read in one snapshot.
- Board cards' last change, day ticks and changed mark, the project list's activity, and the project-wide Undo's guard leave link events out, as they leave comments out. See "Open for the owner" 8.
- The channel and client of a link are on its two events, not columns of the row; the row keeps who and when, linked and removed.
- A removed link is final (a trigger); Undo links anew with a new row, and history says "removed" then "linked". The project-wide Undo command is not used: it puts back moves only.
- A link racing a remove of the same pair reads the link `for share`, so the remove commits first and the link is then made anew; a `blocks` link re-reads the pair under the loop lock, so opposite links at once answer as they would one after the other.
- A remove of an id that was removed while the pair has been linked again since answers 409 `link_replaced` with the live link, and the page puts that row back, rather than 204, which would drop a true row from another tab's page.
- `unlink_issues` removes by pair and answers `{ removed: false }` when two visible issues are not linked, so a retry is a no-op; it takes no wording, which one link per pair makes unneeded.
- Refusals are audited with the other issue's id, never its key.
- A self link answers 422 `validation_failed` (`fields.other: 'self'`), as every body field refusal does in the API; a malformed `other` is the body schema's 422; only a malformed path key is a 404.
- The migration adds the event check and foreign key in place: the migrator runs in one transaction, so `not valid` and a later `validate` in it would hold the same lock.
- Undo has no key: the built toast has none, and the toast stays until dismissed, replaced or the page is left, as built, rather than the prototype's 4.2 s. See "Open for the owner" 9.
- No confirm dialog before Remove: Undo and both histories are the safety.
- The key cap L sits beside the button, not inside it, as E beside Edit.
- The button changes to "Done linking" with its Esc cap while the picker is open, as drawn.
- The picker's empty list is the built recent issues, 4 as the command menu shows them, without faces, where the prototype drew 7; the search is the command menu's: two characters, 20 results, the exact key's lookup first, 150 ms.
- The picker marks results from what the page holds (self, already linked, archived project, read-only project) and drops a result whose project the shell does not hold; the server checks everything again, and a longer loop is said after Enter. No new search parameter.
- The row is the lists' row molecule (hover, divider, focus ring), built from `IssueRow`'s atoms, not `IssueRow` itself, whose cells belong to the list's grid; it leads with the status and names the assignee, the one stated difference from the issue list's row.
- The card's content is one subgrid, so keys line up across groups and with the picker's results.
- Remove shows only where the person may change both projects, so an archived other end never offers a Remove that can only fail.
- The section's spacing is Activity's: 28 under the description, Activity 36 under the section, Activity's lead, the card 12 under the heading (16 under a lead).
- Forced colours follow the built rules (the segmented control's chosen look, the lists' dividers); the section adds none of its own.
- The find-and-pick is its own component on the command panel's field look, because the app has no Parent picker and the assignee picker's popup would be a box inside the card.
- The blocked glyph is drawn inline in the board's chunk, not added to `app-icon`, so the main chunk does not grow.
- Activity words a link "linked this issue: blocked by DSP-212" and "removed a link: blocked by DSP-212", using the group labels, where the prototype drew "linked DSP-212 as is blocked by". See "Open for the owner" 10.
- Group order Blocked by, Blocks, Duplicates, Duplicated by, Relates to; open before done; oldest link first within each, so a link put back by Undo comes back last in its part, where the order puts it.
- Every link shows, with no "Show all". See "Open for the owner" 11.
- The links load with the page and a failure fails the page as Activity's does; there is no separate failed state for the section.
- `get_issue` returns links and the brief names open blockers; `get_board`'s text is unchanged, its structured cards carry `blockedBy`. `unlink_issues` exists beside the specification's `link_issues`, not marked destructive.
- "Link DSP-214 to an issue…" is a command menu verb in the first version.
- Backlog and list rows do not show blocked in the first version.
- Migration number 0013.

## Open for the owner

1. **Who may link across projects.** Built: the right to change both issues, for linking and for removing, since a link shows on both issues and on the other project's board. The alternative: the right to change the issue the link is made from and the right to read the other, so a Member of Dispatch can say a Dispatch issue is blocked by a Depot floor issue they only read.
2. **A blocker the reader cannot see.** Built: not shown, and the card is not blocked for that reader. The alternative: "Blocked by an issue you cannot see" on the card and the page, which tells the reader that a hidden issue exists and is linked.
3. **The card's chip line.** Built: one line, blocked first and whole, stuck shortened, labels behind "+N" or gone on the worst card. The alternative, drawn in the prototype: blocked on its own line, nothing shortened, a blocked card 28 px taller.
4. **One link per pair.** Built: two issues have at most one live link; changing its wording is remove and link again. The alternative: one per pair and kind (A blocks B and A relates to B together), with the uniqueness and the picker's "Already linked" per kind; `unlink_issues` would then need a required wording (`as`) to say which link it removes.
5. **The blocker's card.** Built: it shows nothing about what it blocks. The alternative, drawn in the prototype: a quiet ringed chip "Blocks DSP-214" (+1), naming the issue, never a count.
6. **A link and "updated".** Built: a link changes neither issue's `updated_at`, so lists and search ordered by update do not move. The alternative: both issues count as updated (no version change), at the cost of reordering lists for people who cannot see the other end.
7. **Loops.** Built: a loop of "blocks" through issues the person can see is refused, naming the chain. A consequence: loops can still exist, closed through an issue the linker could not see, after a restore, or under a token's limit; a person who sees the whole loop sees every issue in it blocked until someone removes one of its links. The alternatives: only the direct loop (as the prototype draws it), which lets visible loops be made too; or through every issue whether the person can see it or not, which keeps the graph free of loops but answers with a refusal that cannot name the chain and tells the person that some hidden chain exists.
8. **Links outside the issue page.** Built: a link does not count as activity on board cards (last change, ticks, changed mark) or in the project list. The alternative: it counts, read with a visibility check per card, so "Anna K. linked this" can be a card's last change.
9. **Undo's key and time.** Built: as the board's drop toast, Undo without a key, the toast staying until dismissed or replaced. The alternative: Z on every Undo toast and a fixed time (the prototype's 4.2 s), for the board and links together.
10. **Words in Activity.** Built: "linked this issue: blocked by DSP-212" and "removed a link: blocked by DSP-212". The alternative, as drawn: "linked DSP-212 as is blocked by".
11. **Many links.** Built: every link shows. The alternative, from the prototype's notes: the first five and "Show all", which needs a decision on whether that is a total.
12. **Duplicates.** Built: "duplicates" only records. The alternative: linking a duplicate offers to close it with the resolution Duplicate.
13. **A blocker in an archived project.** Built: it keeps blocking, and nobody on the live side can remove the link until that project's Admin unarchives it, since an archived project takes no writes and its blocker cannot be closed either; the card on the live board stays blocked meanwhile. The alternatives: (a) a blocker whose project is archived stops blocking, as a done one does, and moves after the open ones under "Blocked by"; (b) Remove is allowed from the live side when only the other end's project is archived, still needing `update` on the live issue and `read` on the archived one, with both events written (history in an archived project is append-only either way). Either changes the board's query or the order of checks, and gains a test.

## Verification

API, end-to-end against PostgreSQL (`apps/api/test/links.e2e-spec.ts`, `links-leaks.e2e-spec.ts`, `mcp-links.e2e-spec.ts`, and additions to existing files):
- The permissions matrix on both ends: every row of the table in "Permissions" for list, link and remove, for sessions and both token scopes, with a token project limit that covers one end only (link 404 `issue_not_found`, remove 404 `link_not_found`), in organisation and private projects, same-project and cross-project; a Member of one project and Viewer of the other in both orders; an organisation Admin and Owner. A refused link and remove each answer 403 and leave exactly one `audit_log` row with the issue as target and only the listed keys, the other issue by id.
- Visibility: an outsider of a private project gets, for a link from a visible issue to a hidden one: no row in `GET /links`, no entry in `GET /history` or `GET /activity` of the visible issue (and pages under every filter stay full), no blocker in the board's card nor a changed mark, no line in `get_issue`, `get_issue_history`, the brief or `get_board`; `POST` with a hidden well-formed `other` answers a body byte-identical to a well-formed made-up key's (404 `issue_not_found`), a malformed `other` is 422 `validation_failed` from the body schema, and a hidden, made-up or malformed path `:key` are one 404; `DELETE` with the hidden link's id answers the body of a made-up id, in the same single query (counted with the query log); `unlink_issues` likewise; a loop through a hidden issue is not refused and a refusal's `path` never holds a hidden key; the other end's project made private while a link or a remove waits on its lock answers a body byte-identical to a made-up key's, over REST and MCP; a role lowered to Viewer in the other project while a link waits answers 403 and writes nothing; an Undo of a drop after a link to a hidden issue is applied, not refused.
- Loops: the direct loop (already linked), a chain of three refused with its shortest path, a chain through a deleted issue not refused, two concurrent links closing a loop (one succeeds, one 422, never both), opposite "blocks" links on one pair at once (one 201, one 409), a 25-layer lattice (two issues per layer, each blocking both of the next) linked from its top answers within 50 ms, a reach past the cap answers 422 `link_loop_unchecked` and a timeout answers the same, never 500; the times go in the PR.
- Races and repeats: two concurrent identical `POST`s make one link, both answer it (201 and 200), no 500; a link racing a remove of the same pair either makes it anew (201) or answers 200 with the link still live afterwards; a `DELETE` of a removed id answers 204 when the pair is unlinked and 409 `link_replaced` with the live link when it was linked again; `unlink_issues` on an unlinked visible pair answers `{ removed: false }`.
- Uniqueness: the same pair twice in either direction and any kind; a different wording on a linked pair is 409 with the existing wording; self is 422 `validation_failed` with `fields.other: 'self'`, after visibility.
- History on both issues: exactly two events per link and per remove, one on each issue, same request id and channel, `link_id` set, values null, the wording derived correctly from each end in `GET /history` (blocked by on one, blocks on the other); no key or title anywhere in the rows; nothing for a repeat; an event naming a third issue is refused by the trigger; `issue_event` and `audit_log` searched for the other issue's key and title find nothing; a history page read while the other end is deleted between statements cannot happen (one snapshot), and a fill that misses fails loudly in a unit test.
- No version change: after linking and removing, both issues' `version` and `updated_at` are as before, a description save with the version read before succeeds, and a board drop's Undo after a link to the card still applies (`undo.e2e-spec.ts`).
- Deleted and archived: a deleted end hides the link from every read on the other issue and its board; a restore (by SQL, as there is no restore command yet) brings it back; linking to a deleted issue is 404; every write touching an archived project is 409, reads are 200; a retried link after an archive gets its 200; an open blocker in an archived project still blocks.
- The board: `blockedBy` lists open visible blockers oldest first, none for a done blocker, none for a done card; one query per page (counted with the query log); the issue list, backlog and `search_issues` answers are byte-for-byte unchanged.
- The grants test with the new entries; the role guard refuses a role that may delete `issue_link` and one that may update its kind, ends or creator; the link trigger refuses any update of a removed row and any change of kind, ends, creator or creation time on a live one, with the owner role too; `write-path.spec.ts` matches both `issue_link` examples; `db:types:verify` passes.
- MCP parity: each tool against its REST twin for the same caller gives the same outcome and the same events; read tokens are not offered the write tools; error hints for `link_not_found`, `already_linked`, `link_loop` and `link_loop_unchecked`; `get_issue` and the brief show links and open blockers.
- Contracts: `createLinkSchema` trims, upper-cases and checks keys; `historyChangeSchema` round-trips both link kinds; `boardCardSchema` with `blockedBy`.

Web unit specs: `LinksSection` (groups and order, the blocked colour only while open, the empty lead, nothing for a Viewer with none, no Remove or button for a Viewer with links, no Remove on a row whose other end is archived or read-only, keys aligned on one subgrid); `LinkRow` (cells, description, done title, the list molecule's classes); `LinkPicker` (recent list of 4, two characters, debounce, the exact key first, a result of an unknown project dropped, marks and reasons including an archived project, keys, Enter on a refused option, Enter held while pending, Escape twice, the field's name); the store (links in the load and its reset, add and remove patch, each outcome, stale answers dropped, Activity re-read); the page (L and its guard, focus after each action, the toast's sentences, Undo back at once with Remove inert until the answer, a refused and a not-saved Undo, the withdrawal on a later change with focus off the toast, `link_replaced` and `link_not_found` on remove); `ActivityList` (both link sentences from both ends); `issueCommands` (the verb, hidden while open and for a Viewer); `BlockedChip` (words, "+N", popover, hidden and out of the tab order); `BoardCardView` (the one-line rule: stuck whole, stuck short with its title, labels behind "+N", labels gone, stuck hidden with its sr-only sentence kept; the description's order with `ids.blocked`); `fitLabels` ("+N" hidden without room).

Browser flows, `e2e/flows/issue-links.spec.ts` and an addition to the board flows, at 1440 and at 390 × 844 with touch: link with L and the keyboard only, each wording, and with the pointer; a cross-project link; an exact key found among many that start alike; the refusals (already linked, a three-step loop, a read-only project, an archived project); remove with focus moving on, then Undo; the Viewer's view with and without links; an archived project; Activity on both issues after link and remove; the board chip after linking a blocker, gone after the blocker is done, the popover by click and tap, the worst card's line; the command menu's verb; no horizontal scroll at 390. axe in light and dark on the section with links, the open picker with refused results, the Viewer's view, 390, and a board with blocked cards and the popover open. Reduced motion: no running animation longer than 1 ms.

Budgets: the initial bundle does not grow (its size before and after in the PR); the issue page's and the board's chunks' growth recorded; every component style under the 4 kB error budget.

A reviewer who did not build it compares the running app with the prototype's A views and its board in both themes at 1440 and 390, and the link rows with the issue list's rows side by side in the styleguide.

The merge bar, the same for each delivery and fixed before its review starts: `pnpm run ci` green on the branch (lint, types, unit, API end-to-end with the grants test, `db:types:verify`, web build with its budgets, the browser flows, axe); the delivery's own checks above written and passing, and its new flow files run first on the real stack (the API, the web and PostgreSQL running as a person uses them) before the full CI, so small differences between a spec written without the stack and the stack are fixed before review; one review by someone who did not build it, its findings fixed or answered in the PR before merge; the PR description lists what was measured. Delivery 1 can expose content, so its review covers explicitly: visibility of both ends in private projects, under token limits and for deleted issues; the 404 bodies of hidden and made-up keys and ids, including a project made private while a command waits, and remove's single query; history on both issues, its read-time filter and its snapshot; the board's blockers; the loop walk's bound and the path's keys; the races (link against remove, opposite blocks) and `link_replaced`; the Undo guard's `link_id` condition; the audit detail's ids; and the grants, the trigger and the role guard.

## Build order

Three deliveries, each with one review and one CI run.

1. **The API, MCP and Activity's words.** Migration 0013 with the table, its indexes, the link trigger, the event column with its check, index and trigger, and the grants; `db.types.ts` regenerated; the grants test, the role guard (delete and the column updates) and `write-path.spec.ts`; `mayRead` moved to `src/access/` and used by comments and links; the contracts (`links.ts`, the history change, the board card, `getIssueOutput`); `LinkService` and `LinksController`; the read-time filter, the one-snapshot read and the link fill in `history` and `activity`; `openBlockers` on the board; `link_id is null` in `cardSignals`, the project list and `undo.service.ts` (with its comment and test); the audit actions and their run-time keys; the MCP tools, `get_issue`, the brief and the hints; the web's Activity link sentence and the fixtures' `blockedBy: []`, so the page parses and words a link made through the API or MCP. No control on the page or board yet. Review focus: permissions and visibility on both ends, history, loops, races, grants.
2. **The section on the issue page.** `SEARCH_DEBOUNCE_MS`, `SEARCH_LIMIT` and `RECENT_SHOWN` moved to `commands/`; `LinksSection`, `LinkRow`, `LinkPicker`, the store with `LinkOutcome` and `UnlinkOutcome`, L, the toast with Undo, the command menu's verb, the styleguide entries and the flows for the page. Review focus: the look against the prototype's A and the lists' rows, the keyboard, focus and announcements, Undo against the Undo design.
3. **The board chip.** The `danger` tone, `BlockedChip` with its popover, the stuck chip's three forms, the one-line rule in `BoardCardView` and `fitLabels`, the card's `ids.blocked` sentence, the styleguide's board entries and the board flows; then the README, the design system and the specification's notes (the roles table's "Later: link", the board's chips paragraph, history's link kinds).

## Later

- Link counts anywhere, if the owner ever wants them (a total, against his rule).
- A dependency graph or chain view (with a visited set: loops through hidden issues can exist).
- Blocked in the backlog's and the issue list's rows, and a "Blocked" filter for the board and the list.
- The blocker naming what it blocks on its card (Open 5).
- Automation on links: closing a duplicate, a note on the blocked issue when its last blocker is done, the brief's "Ready check".
- Linking from the command menu's own steps (wording, then issue) and from the New issue dialog.
- "Show all" for an issue with many links (Open 11).
- A per-component loop lock, if linking ever queues.
- Links to pull requests and other things outside wilco, with the Git hosting integration.
- Link kinds beyond the three (clones, custom).
