import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

export function projectsAndIssues(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table project (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            key text not null check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
            name text not null check (length(btrim(name)) between 1 and 100),
            visibility text not null default 'organisation' check (visibility in ('organisation', 'private')),
            next_issue_number integer not null default 1 check (next_issue_number > 0),
            archived_at timestamptz,
            created_at timestamptz not null default now(),
            created_by uuid not null references "user"(id),
            unique (org_id, key)
          )
        `,
        sql`
          create table issue_type (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            name text not null,
            icon text not null,
            level text not null check (level in ('epic', 'standard')),
            position integer not null,
            unique (project_id, name),
            unique (project_id, id)
          )
        `,
        sql`
          create table status (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            name text not null,
            category text not null check (category in ('todo', 'in_progress', 'done')),
            position integer not null,
            color text not null,
            resolutions text[] not null default '{}',
            unique (project_id, name),
            unique (project_id, id)
          )
        `,
        sql`
          create table workflow_transition (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            from_status_id uuid,
            to_status_id uuid not null,
            name text not null,
            foreign key (project_id, from_status_id) references status (project_id, id),
            foreign key (project_id, to_status_id) references status (project_id, id),
            unique nulls not distinct (project_id, from_status_id, to_status_id)
          )
        `,
        // rank keeps collate "C": fractional keys are ordered byte by byte, and the database's own collation would put a0 before Zz.
        sql`
          create table issue (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            number integer not null check (number > 0),
            type_id uuid not null,
            status_id uuid not null,
            resolution text,
            title text not null check (length(btrim(title)) between 1 and 255),
            description text not null default '',
            assignee_id uuid references "user"(id),
            reporter_id uuid not null references "user"(id),
            priority text not null default 'medium' check (priority in ('highest', 'high', 'medium', 'low', 'lowest')),
            labels text[] not null default '{}',
            size text check (size in ('XS', 'S', 'M', 'L', 'XL')),
            parent_id uuid references issue(id),
            rank text collate "C" not null,
            custom_values jsonb not null default '{}',
            version integer not null default 1,
            created_via text not null default 'web' check (created_via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
            resolved_at timestamptz,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            deleted_at timestamptz,
            deleted_by uuid references "user"(id),
            source text,
            external_id text,
            unique (project_id, number),
            unique (project_id, rank),
            unique (project_id, id),
            foreign key (project_id, type_id) references issue_type (project_id, id),
            foreign key (project_id, status_id) references status (project_id, id),
            check (resolution is null or resolved_at is not null),
            check ((source is null) = (external_id is null))
          )
        `,
        sql`create unique index issue_source_external_id on issue (source, external_id) where source is not null`,
        // No foreign key here cascades, and credential_id has none at all, because sessions are deleted.
        sql`
          create table issue_event (
            id bigint generated always as identity primary key,
            issue_id uuid not null references issue(id),
            project_id uuid not null references project(id),
            occurred_at timestamptz not null default now(),
            recorded_at timestamptz not null default now(),
            actor_id uuid references "user"(id),
            actor_kind text not null check (actor_kind in ('user', 'automation', 'system')),
            via text not null check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
            credential_kind text check (credential_kind in ('session', 'token')),
            credential_id uuid,
            client_name text,
            request_id uuid not null,
            kind text not null check (kind in ('created', 'field_changed', 'transitioned', 'commented', 'comment_edited', 'comment_deleted', 'link_added', 'link_removed', 'attachment_added', 'attachment_removed', 'moved_project', 'deleted', 'restored')),
            field_key text,
            old_value jsonb,
            new_value jsonb,
            old_display text,
            new_display text,
            visibility text not null default 'internal' check (visibility in ('internal', 'public')),
            meta jsonb not null default '{}',
            source text,
            external_id text,
            foreign key (project_id, issue_id) references issue (project_id, id),
            check ((source is null) = (external_id is null)),
            check (source is null or via = 'import'),
            check (occurred_at <= recorded_at)
          )
        `,
        sql`create index issue_event_issue on issue_event (issue_id, occurred_at, id)`,
        sql`create unique index issue_event_source_external_id on issue_event (source, external_id) where source is not null`,
        sql`
          create trigger issue_event_no_change before update or delete on issue_event
            for each row execute function reject_history_change()
        `,
        sql`
          create trigger issue_event_no_truncate before truncate on issue_event
            for each statement execute function reject_history_change()
        `,
        sql`revoke update, delete, truncate on issue_event from ${app}`,
        // Nothing that history points to is hard-deleted.
        sql`revoke delete on project, issue, issue_type, status from ${app}`,
        // The database, not the caller, numbers a history row and says when it was written; only an import (a row with a source) brings its own occurred_at.
        sql`
          create function stamp_issue_event() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            new.recorded_at := now();
            if new.source is null then
              new.occurred_at := now();
            end if;
            return new;
          end $$
        `,
        // Neither trigger function looks anything up in public, so nothing placed there can stand in for now().
        sql`alter function reject_history_change() set search_path = pg_catalog`,
        sql`
          create trigger issue_event_stamp before insert on issue_event
            for each row execute function stamp_issue_event()
        `,
        // Column grants leave out the id and the time of writing of both history tables, so the application role cannot name them, overriding system value included.
        sql`revoke insert on issue_event, audit_log from ${app}`,
        sql`grant insert (issue_id, project_id, occurred_at, actor_id, actor_kind, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, visibility, meta, source, external_id) on issue_event to ${app}`,
        sql`grant insert (org_id, actor_id, actor_kind, via, credential_kind, credential_id, ip, user_agent, action, target_type, target_id, outcome, request_id, details) on audit_log to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
