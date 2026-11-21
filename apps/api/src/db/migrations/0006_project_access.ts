import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Project roles and the issue list's order (milestone 6). No new table or column: `role_binding` already allows the project scope (0002) and `project.visibility` exists (0003); the application role keeps 0001's default privileges on it, except that of its columns it may update `role` only. No backfill of bindings (decision 8).
export function projectAccess(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // The three project roles, as organisation bindings are checked since 0002.
        sql`alter table role_binding add constraint role_binding_project_role check (scope_type <> 'project' or role in ('Admin', 'Member', 'Viewer'))`,
        // A project's members (the members screen, readersOf, the removal's checks). No foreign key: scope_id is polymorphic, and projects are archived, never deleted.
        sql`create index role_binding_by_project on role_binding (scope_id) where scope_type = 'project'`,
        // The issue list's order, with or without filters: the expression and the row comparison of IssueService.search, so the planner walks it and stops after a page.
        // ponytail: no index for the filters yet. Add, when measured slow: issue (project_id, assignee_id) where deleted_at is null (a rare assignee); a pg_trgm GIN index on title (text that matches little); issue (project_id, updated_at desc, id desc) where deleted_at is null (search_issues in one project).
        sql`create index issue_project_list on issue (project_id, (resolved_at is not null), rank) where deleted_at is null`,
        // Only `role` is ever changed (MembershipService, the members screen): an SQL bug cannot move a binding to another person, scope or organisation. The column grant still lets `stillActive` read bindings `for share`.
        sql`revoke update on role_binding from ${app}`,
        sql`grant update (role) on role_binding to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
