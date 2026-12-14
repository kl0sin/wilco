import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Invitations by address (design 2026-12-14-wilco-sign-in-invitations, "Data"): an Owner or Admin names an address and a role, and the person whose verified Google address has the same key joins with that role at their first sign-in. Cancelling deletes an open row; an accepted row stays, because it is what lets its person back in whatever the domains say. At most one open invitation per address key.
export function invitations(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table invitation (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            email text not null,
            email_key text not null,
            role text not null check (role in ('Owner', 'Admin', 'Member')),
            created_by uuid not null references "user"(id),
            created_at timestamptz not null default now(),
            accepted_at timestamptz,
            accepted_by uuid references "user"(id),
            check ((accepted_at is null) = (accepted_by is null))
          )
        `,
        sql`create unique index invitation_open_key on invitation (email_key) where accepted_at is null`,
        sql`create index invitation_accepted_by on invitation (accepted_by) where accepted_by is not null`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT and DELETE and writes named columns only. An invitation is made, then accepted once or cancelled.
        sql`revoke insert, update, truncate on invitation from ${app}`,
        sql`grant insert (org_id, email, email_key, role, created_by) on invitation to ${app}`,
        sql`grant update (accepted_at, accepted_by) on invitation to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
