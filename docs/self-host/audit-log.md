# The audit log

<!-- also: audit trail, history of changes, who changed what, compliance, logs, console logs, retention -->

The `audit_log` table records, with who, when, from which address and with which outcome:

- sign-ins (one by an emailed link, a customer's or a team member's, as `magic_link`), rejected sign-ins (with the reason, such as `not_invited`, or `customer_account` for a customer's address at the team's sign-in; a team member's request for a link that was refused counts as one too, never with the address) and sign-outs;
- organisation role changes, disables and enables (a disable with the number of tokens it revoked);
- invitations made and cancelled (`invitation_created`, `invitation_cancelled`), by the invitation's id and role, never its address;
- changes of the organisation's name or time zone (`organisation_updated`, saying which of the two changed, never the values);
- project creations and project member changes (a removal with the number of tokens it revoked);
- project configuration changes: settings, sprints switched on or off (`project_sprints_changed`, with the old and the new setting), archiving, types, statuses, the workflow, the fields a project shows, the rules that move issues with their code (`code_rule_added`, `code_rule_changed`, `code_rule_removed`), and Customer Service: switched on or off, its settings saved, a company given or denied access, a person added to or taken off who hears about requests (`customer_service_switched`, `customer_service_changed`, `customer_access_given`, `customer_access_taken`, `request_watcher_added`, `request_watcher_removed`);
- an epic's branch set or cleared by hand (`epic_branch_set`, with the repository's id and the branch, or nothing when cleared);
- customer companies and their people (`customer_company_created`, `customer_company_changed`, `customer_company_archived`, `customer_person_added`, `customer_person_disabled`, `customer_person_enabled`, `customer_person_removed`);
- custom field definitions;
- token creations and revocations;
- refusals for lack of permission: of project creation, role changes, disabling and enabling, member changes, configuration changes, the organisation's settings, and issue commands (create, edit, move, delete as `issue_deleted`, restore as `issue_restored`).

People appear only by id, never by address or name.

A change an assistant makes over MCP is in the issue's history (the person, "over MCP", the token and the client's name), not in `audit_log`.

It is append-only: the application role cannot update, delete or truncate it, a trigger refuses the same to the table's owner, and the API refuses to start as a role that could change it. Whoever controls the database (the table's owner or a superuser) can still disable the trigger; only a signed export stored elsewhere would close that, and it is not built.

## The API's console logs

Better Auth prints unexpected errors in its own routes to the console, with the whole error. A database error's detail can echo an email address, so treat the API's console logs as personal data.
