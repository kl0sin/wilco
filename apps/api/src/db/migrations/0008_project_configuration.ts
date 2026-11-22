import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Project configuration (milestone 7): one version for a project's configuration, statuses and types retired instead of deleted, the rules the code relied on made checks, custom fields and where a project switches them on, an index for a project's configuration history, and the application role's update rights narrowed to the columns the product changes (decision 34).
export function projectConfiguration(appRole: string): Migration {
  const app = sql.ref(appRole);
  const colours = sql`('st-todo', 'st-reopened', 'st-progress', 'st-review', 'st-readyqa', 'st-inqa', 'st-done', 'st-closed')`;
  return {
    async up(db) {
      const statements = [
        // Compared and bumped by every settings command (decision 3).
        sql`alter table project add column config_version integer not null default 1 check (config_version > 0)`,
        // Retired, never deleted: issues, history and frozen names still point at them (decision 6).
        sql`alter table issue_type add column retired_at timestamptz`,
        sql`alter table status add column retired_at timestamptz`,
        // Names unique among active rows in any case: REST, MCP and search match names case-insensitively (decision 12). A migration on data with two names differing only in case fails here, loudly; nothing through the API could make such data.
        sql`alter table issue_type drop constraint issue_type_project_id_name_key`,
        sql`alter table status drop constraint status_project_id_name_key`,
        sql`create unique index issue_type_active_name on issue_type (project_id, lower(name)) where retired_at is null`,
        sql`create unique index status_active_name on status (project_id, lower(name)) where retired_at is null`,
        sql`alter table issue_type add constraint issue_type_name_length check (length(btrim(name)) between 1 and 50)`,
        sql`alter table status add constraint status_name_length check (length(btrim(name)) between 1 and 50)`,
        // The three icons the interface draws, the eight palette tokens the glyph is drawn from (decision 14).
        sql`alter table issue_type add constraint issue_type_icon check (icon in ('task', 'bug', 'epic'))`,
        sql`alter table status add constraint status_color check (color in ${colours})`,
        // Resolutions belong to done statuses (spec 5); a list on an open status made every move into it a 500 (M3 carried forward).
        sql`alter table status add constraint status_resolutions check ((category = 'done' or cardinality(resolutions) = 0) and cardinality(resolutions) <= 20)`,
        sql`alter table workflow_transition add constraint workflow_transition_not_to_itself check (from_status_id is distinct from to_status_id)`,
        // Defined once for the organisation (spec 5, 7). Options only for the two select types, as [{ id, label, color, retired }] (decision 19); the service checks their shape, SQL only that each one is an object.
        sql`
          create table custom_field (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            name text not null constraint custom_field_name_length check (length(btrim(name)) between 1 and 60),
            type text not null constraint custom_field_type check (type in ('text', 'number', 'date', 'checkbox', 'select', 'multi_select', 'user')),
            options jsonb not null default '[]' constraint custom_field_options check (
              jsonb_typeof(options) = 'array'
              and jsonb_array_length(options) <= 50
              and (type in ('select', 'multi_select') or options = '[]'::jsonb)
              and not jsonb_path_exists(options, '$[*] ? (@.type() != "object")')
            ),
            position integer not null,
            version integer not null default 1 check (version > 0),
            created_at timestamptz not null default now(),
            created_by uuid not null references "user"(id),
            retired_at timestamptz
          )
        `,
        sql`create unique index custom_field_active_name on custom_field (org_id, lower(name)) where retired_at is null`,
        // A field switched on (or off, keeping its values) in a project (decision 20). type_ids null: every type.
        sql`
          create table custom_field_project (
            project_id uuid not null references project(id),
            field_id uuid not null references custom_field(id),
            enabled boolean not null,
            required boolean not null default false,
            type_ids uuid[] check (type_ids is null or cardinality(type_ids) between 1 and 50),
            primary key (project_id, field_id)
          )
        `,
        // The changes list of a project's settings (decision 27). A plain create index inside the migration's transaction blocks audit writes while it builds: fine at self-hosted sizes; a large instance would build it concurrently outside the transaction.
        sql`create index audit_log_project on audit_log (target_id, id desc) where target_type = 'project'`,
        // Update rights narrowed to what the product changes; a key, an owner, a parent project or a field's type never changes (decision 34). Deletes: statuses, types and projects lost theirs in 0003; fields and switches never had a reason to. PostgreSQL's table-level revoke also drops column grants, so the project list carries 0007's `importing_since` (the trial import).
        sql`revoke update on project, issue_type, status, workflow_transition, custom_field, custom_field_project from ${app}`,
        sql`revoke delete on custom_field, custom_field_project from ${app}`,
        sql`grant update (name, description, visibility, archived_at, next_issue_number, config_version, importing_since) on project to ${app}`,
        sql`grant update (name, icon, level, position, retired_at) on issue_type to ${app}`,
        sql`grant update (name, category, color, position, resolutions, retired_at) on status to ${app}`,
        sql`grant update (name) on workflow_transition to ${app}`,
        sql`grant update (name, options, position, version, retired_at) on custom_field to ${app}`,
        sql`grant update (enabled, required, type_ids) on custom_field_project to ${app}`,
        // Inserts too: the id, the version and the times come from the database (as api_token's in 0005).
        sql`revoke insert on custom_field from ${app}`,
        sql`grant insert (org_id, name, type, options, position, created_by) on custom_field to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
