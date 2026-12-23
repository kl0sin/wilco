# wilco: custom values and delete over MCP

Status: for release 0.1.1. The owner asked for both after the first real install (2026-12-09). Small enough that the build follows this page directly; there is no plan file.

## Why

wilco is built so an assistant keeps the tracker up to date. On the first real install two holes showed:

1. An assistant could not set custom field values (known limits: "Custom field values cannot be set over MCP, nor when an issue is created"). Filling an Ideas board over MCP left every idea's Horizon, Impact, Effort and Area empty.
2. An assistant could not delete an issue, so a duplicate it made by mistake stayed until a person deleted it by hand.

## Custom values

`create_issue` and `update_issue` take an optional `fields`: an object from a field's name to its value.

- The name is the field's name as the project shows it (`get_project_schema` lists them), in any case. Only the fields shown for the issue's type count: on create the type sent, or the project's first standard type; on update the type sent, or the issue's own.
- The value, by kind: a select takes an option's label; a multi-select a list of labels (one label alone is taken as a list of one); a person field `me`, a person's whole name, an email or an id from `find_users`, as `assignee` takes them; a number a number; a date `YYYY-MM-DD`; a text a text; a checkbox `true` or `false`. `null` clears; so do `""` and `[]`.
- Labels match in any case. A label is looked up among the field's live options first, then among its retired ones the one the issue holds (two retired options may share a label: the issue's own is the one the service keeps), then its other retired ones (a live option may share its label with a retired one), and the service decides: a retired option the issue already holds stays (and can stand beside a new one in a multi-select), any other retired option is refused.

The tool turns names into ids and hands them to the one write path, `IssueService` (`customChanges`), which `PATCH /api/v1/issues/<key>` uses. So the checks are the web's: the ability to change the issue, the field shown for the type, the value's shape, retired options, a required field that cannot be cleared, a person who can read the project. History writes one `field_changed` row per changed value, as the web's save does; the audit log records a refused change as it does for the web.

`POST /api/v1/projects/<key>/issues` takes `customValues` (field id to value, as `PATCH` takes them), checked by the same `customChanges` against the type the issue is made with, in the create's transaction. Values set when an issue is made are part of its `created` row, as its title and priority are: no `field_changed` rows. A required field is still not enforced on create (known limits), so an existing flow is never blocked.

`get_project_schema` already lists each field with its kind, its live options, whether it is required and the types it is shown for. Its description now says so.

### Errors

Each is a tool error in the existing style, saying what to send instead:

- A name the project does not show for the type: `Dispatch has no field "Cost" for the type Task. Its fields there: Platforms, Due.` (`unknown_field`).
- A name sent twice (two spellings of one field): `Horizon is named twice.` (`unknown_field`).
- A label that is no option: `"Soon" is not an option of Horizon. Horizon takes one of: Now, Next, Later.` (`invalid_field_value`). A field with no options yet says so: `Area has no options yet. Add them in the app first.` One whose options are all retired says that instead: `Every option of Area is retired. An Owner or Admin can restore one or add one in the app.` (minors round 5).
- A value the service refuses: one sentence per field naming what it takes, for example `Horizon takes one of: Now, Next, Later.`, `Start takes a date as YYYY-MM-DD.`, `Horizon is required on this issue and cannot be cleared.` (`validation_failed`, the field names as keys). A built-in field refused beside them follows in one sentence (`Also not valid: assignee.`), and each field is named once: no "Check these fields" list repeats them; the service's own `Some fields are not valid.` keeps that list, which names them. The CLI prints only the message, so it names the fields after that bare sentence itself (`Some fields are not valid: assignee, parent.`) (minors round 3).
- A person who cannot be found: `assignee`'s own `unknown_person` or `ambiguous_person` answer.

## delete_issue

`delete_issue { key, version }` deletes an issue as the web's Delete does (deleted issues design, 2026-11-27): a soft delete through `IssueService.remove`, restorable in Settings › Deleted issues by the project's Admins. It writes the same `deleted` history row and, when refused, the same `issue_deleted` denied audit entry. `version` is the one read with `get_issue`; a changed issue answers `version_conflict` with the current version, as `transition_issue` does. A repeat after the issue is gone answers as the first call did, so a retry is safe (`idempotentHint: true`, `destructiveHint: true`). `DELETE /api/v1/issues/<key>` keeps working without a version.

### Who may

The web's rule: a project's Admins, and the organisation's Owners and Admins. With a token that may change issues (`issues:write`), inside its project limit.

This changes the deleted issues design's "MCP. Unchanged" paragraph and its anti-goal "Deleting or restoring through MCP or a personal token": deleting through MCP is now in; restoring stays in the app. It also changes "a token never administers": a token still never administers, but the delete is no longer checked as `administer` on the project. It is an issue action of its own, `delete` on `Issue`, granted exactly where `administer` on the project is (Owners and Admins everywhere, a Member's Admin bindings), and an `issues:write` token keeps it as it keeps `create`, `update` and `transition`. Restore keeps the `administer` check, so no token restores.

Existing write tokens of project Admins can delete from the upgrade on; nothing needs to be renewed. Tokens reach `/mcp` only (`/api/v1` takes no bearer), so `delete_issue` is the one way a token deletes. When a refusal is `forbidden` for any reason (a disabled person included), `delete_issue` words it as "Only the project's Admins can delete its issues."

## Not done

- No restore tool: restoring stays in Settings › Deleted issues.
- No listing or reading of deleted issues over MCP.
- No bulk delete.
- Required fields are not enforced on create.
- Fields are named by their name, not their id: ids are not part of any MCP answer.
