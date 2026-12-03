import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The name the last MCP client on a token called itself (MCP connect, delivery A1): the 2025 handshake's clientInfo name, or the 2026-07-28 envelope's, cleaned as history keeps client names (at most 100 code points, no control or format characters). Untrusted, shown as a detail only, so the connect page can say which assistant is connected. The application role may set it, as it stamps the last use, and nothing else changes.
export function tokenLastClient(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`alter table api_token add column last_client text check (char_length(last_client) between 1 and 100)`,
        sql`grant update (last_client) on api_token to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
