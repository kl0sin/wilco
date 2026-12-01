import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Following (For you design, "Following"; call 50): a person's hand choice to follow an issue or to stop following it, one row per person and issue, written only by that choice and deleted when they take it back (`default`); not history, not audited, like board_visit (0010). And `issue_seen.released_at`, a person's "Nothing to answer", first written by the waits delivery: the role may set it, as it sets `seen_at`. It depends on no table of 0018 to 0022.
export function issueFollow(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table issue_follow (
            user_id uuid not null references "user"(id),
            issue_id uuid not null references issue(id),
            state text not null check (state in ('follow', 'stop')),
            changed_at timestamptz not null default now(),
            primary key (user_id, issue_id)
          )
        `,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT, writes a choice through named columns, changes its state and time, and deletes it (a person's preference, not a record, as board_view's reset).
        sql`revoke insert, update, delete, truncate on issue_follow from ${app}`,
        sql`grant insert (user_id, issue_id, state, changed_at) on issue_follow to ${app}`,
        sql`grant update (state, changed_at) on issue_follow to ${app}`,
        sql`grant delete on issue_follow to ${app}`,
        // A column grant only: 0017's grants on issue_seen stay as they are.
        sql`alter table issue_seen add column released_at timestamptz`,
        sql`grant update (released_at) on issue_seen to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
