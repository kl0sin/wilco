import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Solved when the fix ships (design 2026-12-21-wilco-cs-solved-when-shipped, "The data"): when each project tells its customers a request is solved, and when each request's customer was told. Every request already Done counts as told at its Done, whatever its project, company or issue is now (deleted, archived, without access), so nothing is mailed again; those solved in the last week keep the rest of it.
export function requestTold(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`alter table project_service add column solved_when text not null default 'ships' check (solved_when in ('ships', 'done'))`,
        sql`alter table service_request add column told_at timestamptz`,
        sql`alter table service_request add column told_release_id uuid references code_release(id)`,
        sql`alter table service_request add column hold_ended_at timestamptz`,
        sql`update service_request r set told_at = coalesce(i.resolved_at, now())
          from issue i join status s on s.id = i.status_id
          where i.id = r.issue_id and s.category = 'done'`,
        sql`alter table issue_event drop constraint issue_event_kind_check`,
        sql`alter table issue_event add constraint issue_event_kind_check check (kind in ('created', 'field_changed', 'transitioned', 'commented', 'comment_edited', 'comment_deleted', 'link_added', 'link_removed', 'attachment_added', 'attachment_removed', 'moved_project', 'deleted', 'restored', 'request_late', 'request_told', 'request_settled'))`,
        // 0040 grants insert and update on named columns only.
        sql`grant insert (solved_when) on project_service to ${app}`,
        sql`grant update (solved_when) on project_service to ${app}`,
        sql`grant update (told_at, told_release_id, hold_ended_at) on service_request to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
