import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

export function auth(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // Better Auth's four tables, with every column mapped to snake_case. Its schema check accepts exactly these columns.
        sql`
          create table "user" (
            id uuid primary key default uuidv7(),
            name text not null,
            email text not null unique,
            email_verified boolean not null default false,
            image text,
            kind text not null default 'internal' check (kind in ('internal','customer')),
            disabled_at timestamptz,
            avatar text,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
          )
        `,
        sql`
          create table session (
            id uuid primary key default uuidv7(),
            user_id uuid not null references "user"(id) on delete cascade,
            token text not null unique,
            expires_at timestamptz not null,
            ip_address text,
            user_agent text,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
          )
        `,
        sql`create index session_user_id_idx on session(user_id)`,
        sql`
          create table account (
            id uuid primary key default uuidv7(),
            user_id uuid not null references "user"(id) on delete cascade,
            account_id text not null,
            provider_id text not null,
            access_token text,
            refresh_token text,
            id_token text,
            access_token_expires_at timestamptz,
            refresh_token_expires_at timestamptz,
            scope text,
            password text,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            unique (provider_id, account_id)
          )
        `,
        sql`create index account_user_id_idx on account(user_id)`,
        sql`
          create table verification (
            id uuid primary key default uuidv7(),
            identifier text not null,
            value text not null,
            expires_at timestamptz not null,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
          )
        `,
        sql`create index verification_identifier_idx on verification(identifier)`,
        sql`
          create table role_binding (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            principal_type text not null check (principal_type = 'user'),
            principal_id uuid not null,
            scope_type text not null check (scope_type in ('organisation', 'project')),
            scope_id uuid not null,
            role text not null,
            created_at timestamptz not null default now(),
            created_by uuid,
            unique (principal_type, principal_id, scope_type, scope_id),
            check (scope_type <> 'organisation' or role in ('Owner', 'Admin', 'Member'))
          )
        `,
        // No foreign key here cascades, and credential_id has none at all, because sessions are deleted.
        sql`
          create table audit_log (
            id bigint generated always as identity primary key,
            occurred_at timestamptz not null default now(),
            org_id uuid not null references organisation(id),
            actor_id uuid references "user"(id),
            actor_kind text not null check (actor_kind in ('user', 'automation', 'system')),
            via text not null check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
            credential_kind text check (credential_kind in ('session', 'token')),
            credential_id uuid,
            ip inet,
            user_agent text,
            action text not null,
            target_type text,
            target_id uuid,
            outcome text not null check (outcome in ('success', 'denied', 'failed')),
            request_id uuid,
            details jsonb not null default '{}'
          )
        `,
        // Written once, so that every history table (issue_event from milestone 3) reuses it.
        sql`
          create function reject_history_change() returns trigger language plpgsql as $$
          begin
            raise exception '% is append-only', tg_table_name;
          end $$
        `,
        // The triggers stop whoever owns the table; the REVOKE below takes the right away from the application role, which the default privileges granted it.
        sql`
          create trigger audit_log_no_change before update or delete on audit_log
            for each row execute function reject_history_change()
        `,
        sql`
          create trigger audit_log_no_truncate before truncate on audit_log
            for each statement execute function reject_history_change()
        `,
        sql`revoke update, delete, truncate on audit_log from ${app}`,
        // Nothing that history points to is hard-deleted: a person is disabled instead.
        sql`revoke delete on "user" from ${app}`,
        sql`insert into organisation (name) select 'wilco' where not exists (select 1 from organisation)`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
