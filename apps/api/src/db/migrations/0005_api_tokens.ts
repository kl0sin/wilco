import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Personal tokens for assistants on /mcp. The application role may insert and read a token, and stamp its last use and its revocation, nothing else: it can never change a token's hash, scope, projects, owner or expiry, delete one, or bring a revoked one back.
export function apiTokens(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table api_token (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            user_id uuid not null references "user"(id),
            name text not null check (length(btrim(name)) between 1 and 100),
            secret_hash bytea not null unique check (length(secret_hash) = 32),
            prefix text not null check (prefix ~ '^wilco_[0-9a-f]{8}$'),
            scope text not null check (scope in ('issues:read', 'issues:write')),
            project_ids uuid[] check (project_ids is null or cardinality(project_ids) between 1 and 50),
            created_at timestamptz not null default now(),
            expires_at timestamptz not null,
            last_used_at timestamptz,
            revoked_at timestamptz,
            check (expires_at > created_at and expires_at <= created_at + interval '366 days')
          )
        `,
        sql`create index api_token_user on api_token (user_id, created_at desc)`,
        // The default privileges granted the application role everything; it keeps SELECT, may insert every column but the id and the three times the database writes (the 366-day check counts from created_at, so choosing it would choose any expiry), and may update two columns only.
        sql`revoke insert, update, delete, truncate on api_token from ${app}`,
        sql`grant insert (org_id, user_id, name, secret_hash, prefix, scope, project_ids, expires_at) on api_token to ${app}`,
        sql`grant update (last_used_at, revoked_at) on api_token to ${app}`,
        // The column grant must not bring a revoked token back, nor re-date its revocation.
        sql`
          create function api_token_stays_revoked() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
              raise exception 'a revoked token stays revoked';
            end if;
            return new;
          end $$
        `,
        sql`
          create trigger api_token_stays_revoked before update of revoked_at on api_token
            for each row execute function api_token_stays_revoked()
        `,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
