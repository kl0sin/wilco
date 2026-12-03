import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// MCP sign-in (design 2026-12-03-wilco-mcp-oauth, "Data"): the clients that registered themselves (DCR), the authorization codes with the choices made on the consent page, and the client a token was minted for, so a fresh consent replaces the client's earlier token (decision 8). Only hashes of codes are stored. The application role registers and cleans up clients and codes, and names a token's client when it inserts it; it never changes that client afterwards.
export function mcpOauth(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // `id` is text, so a client id document's URL fits later (CIMD).
        sql`
          create table oauth_client (
            id text primary key check (char_length(id) between 1 and 2000),
            name text not null check (char_length(name) between 1 and 100),
            redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5),
            created_at timestamptz not null default now()
          )
        `,
        sql`create index oauth_client_created on oauth_client (created_at)`,
        sql`
          create table oauth_code (
            code_hash bytea primary key check (length(code_hash) = 32),
            client_id text not null references oauth_client(id) on delete cascade,
            user_id uuid not null references "user"(id),
            session_id uuid not null,
            redirect_uri text not null,
            code_challenge text not null,
            resource text,
            name text not null check (length(btrim(name)) between 1 and 100),
            scope text not null check (scope in ('issues:read', 'issues:write')),
            project_ids uuid[] check (project_ids is null or cardinality(project_ids) between 1 and 50),
            expires_in_days int not null check (expires_in_days between 1 and 366),
            created_at timestamptz not null default now(),
            expires_at timestamptz not null,
            used_at timestamptz,
            token_id uuid references api_token(id) on delete set null
          )
        `,
        sql`create index oauth_code_client on oauth_code (client_id)`,
        sql`create index oauth_code_expires on oauth_code (expires_at)`,
        sql`alter table api_token add column oauth_client_id text references oauth_client(id) on delete set null`,
        sql`create index api_token_oauth_client on api_token (user_id, oauth_client_id) where oauth_client_id is not null`,
        // The default privileges (0001) granted select, insert, update and delete on the new tables; truncate goes.
        sql`revoke truncate on oauth_client, oauth_code from ${app}`,
        sql`grant insert (oauth_client_id) on api_token to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
