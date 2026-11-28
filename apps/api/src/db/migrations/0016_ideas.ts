import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The Ideas board (design 2026-11-27-wilco-ideas, "Data"), the whole feature's schema in one migration. The four check constraints replaced below are named as the catalogue has them: 0003's `project_visibility_check`, 0008's `issue_type_icon`, 0013's `issue_link_kind_check` and 0012's generated `issue_comment_check1` (the body rule). No backfill: no project is of kind ideas, no link delivers, no comment has a health.
export function ideas(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // What a project is for. Delivery projects are today's; one Ideas board per organisation, archived or not (an archived board is unarchived, never replaced).
        sql`alter table project add column kind text not null default 'delivery' check (kind in ('delivery', 'ideas'))`,
        sql`create unique index project_one_ideas on project (org_id) where kind = 'ideas'`,
        // Everyone in the organisation reads; only the people bound to it change it.
        sql`alter table project drop constraint project_visibility_check`,
        sql`alter table project add constraint project_visibility_check
          check (visibility in ('organisation', 'organisation_read', 'private'))`,
        // The idea's glyph.
        sql`alter table issue_type drop constraint issue_type_icon`,
        sql`alter table issue_type add constraint issue_type_icon check (icon in ('task', 'bug', 'epic', 'idea'))`,
        // A field drawn as a scale on this project's lists (set by the template; nothing else writes it yet).
        sql`alter table custom_field_project add column look text check (look in ('scale'))`,
        // What a template field is for, and what each Horizon option is for (set by the template; nothing else writes them). The table-level INSERT of 0008 covers the three; its UPDATE list stays enabled, required, type_ids.
        sql`alter table custom_field_project add column role text check (role in
          ('horizon', 'impact', 'effort', 'category', 'confidence', 'area', 'segments', 'customers', 'goal', 'start', 'target'))`,
        sql`alter table custom_field_project add column option_roles jsonb`,
        sql`create unique index custom_field_project_role on custom_field_project (project_id, role) where role is not null`,
        // Work that builds an idea. "One idea per issue" is the service's rule under a lock (only live ideas count), not an index.
        sql`alter table issue_link drop constraint issue_link_kind_check`,
        sql`alter table issue_link add constraint issue_link_kind_check
          check (kind in ('blocks', 'duplicates', 'relates', 'delivers'))`,
        // An idea's delivery, by the idea; and an issue's own delivers links, by the issue.
        sql`create index issue_link_delivers_to on issue_link (to_issue_id)
          where kind = 'delivers' and removed_at is null`,
        sql`create index issue_link_delivers_from on issue_link (from_issue_id)
          where kind = 'delivers' and removed_at is null`,
        // A status update is a comment with a health. A live update may have no text; a deleted one keeps its health so the stream can say what was deleted (0012's trigger already keeps a deleted comment final).
        sql`alter table issue_comment add column health text check (health in ('on_track', 'at_risk', 'off_track'))`,
        sql`alter table issue_comment drop constraint issue_comment_check1`,
        sql`alter table issue_comment add constraint issue_comment_body
          check (case when deleted_at is null then (body <> '' or health is not null) else body = '' end)`,
        sql`create index issue_comment_updates on issue_comment (issue_id)
          where health is not null and deleted_at is null`,
        // A person's view of a board, and the board's default (user_id null).
        sql`
          create table board_view (
            project_id uuid not null references project(id),
            user_id uuid references "user"(id),
            columns text[] not null check (cardinality(columns) <= 60),
            group_by text not null,
            sort_by text not null,
            updated_at timestamptz not null default now(),
            updated_by uuid not null references "user"(id),
            unique nulls not distinct (project_id, user_id)
          )
        `,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT, writes a view through named columns, changes what a view shows, and deletes a person's row on a reset (a preference, not a record: role-guard.ts leaves board_view off its list on purpose).
        sql`revoke insert, update, delete, truncate on board_view from ${app}`,
        sql`grant insert (project_id, user_id, columns, group_by, sort_by, updated_by) on board_view to ${app}`,
        sql`grant update (columns, group_by, sort_by, updated_at, updated_by) on board_view to ${app}`,
        sql`grant delete on board_view to ${app}`,
        // A health is written once, with the update; an edit changes the body only.
        sql`grant insert (health) on issue_comment to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
