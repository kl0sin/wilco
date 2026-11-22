import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Sprints, the sprint an issue is in, and a rank constraint one statement can rewrite (phase 2 part A). The application role plans and edits sprints and may never delete one: history points to them (spec section 7).
export function orderAndSprints(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // Days, not times: a sprint runs from start_date to end_date, both included (decision 12). One to 28 days (decision 10).
        sql`
          create table sprint (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            number integer not null check (number > 0),
            name text not null check (length(btrim(name)) between 1 and 60),
            goal text not null default '' check (length(goal) <= 200),
            start_date date not null,
            end_date date not null,
            ended_at timestamptz,
            created_at timestamptz not null default now(),
            created_by uuid not null references "user"(id),
            version integer not null default 1 check (version > 0),
            unique (project_id, number),
            unique (project_id, id),
            constraint sprint_days check (end_date >= start_date and end_date - start_date < 28)
          )
        `,
        // The default privileges granted everything; the role keeps SELECT, inserts what a person chooses (not the id, the times or the version) and updates what a planning command changes.
        sql`revoke insert, update, delete, truncate on sprint from ${app}`,
        sql`grant insert (project_id, number, name, goal, start_date, end_date, created_by) on sprint to ${app}`,
        sql`grant update (name, goal, start_date, end_date, ended_at, version) on sprint to ${app}`,
        // History names an ended sprint by its days: they stay, and it stays ended.
        sql`
          create function sprint_stays_ended() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            if old.ended_at is not null and (new.ended_at is distinct from old.ended_at or new.start_date <> old.start_date or new.end_date <> old.end_date) then
              raise exception 'an ended sprint keeps its days';
            end if;
            return new;
          end $$
        `,
        sql`create trigger sprint_stays_ended before update on sprint for each row execute function sprint_stays_ended()`,
        // An issue holds at most one sprint, and only one of its own project (decision 11).
        sql`alter table issue add column sprint_id uuid`,
        sql`alter table issue add constraint issue_sprint foreign key (project_id, sprint_id) references sprint (project_id, id)`,
        // A sprint's list in the issue list's order: open first, each group by rank (decision 18).
        sql`create index issue_sprint_list on issue (project_id, sprint_id, (resolved_at is not null), rank) where deleted_at is null`,
        // Checked at the end of each statement, so one update may hand several issues keys others are leaving (decision 5). Nothing uses ON CONFLICT on rank and no foreign key references it.
        sql`alter table issue drop constraint issue_project_id_rank_key`,
        sql`alter table issue add constraint issue_rank_unique unique (project_id, rank) deferrable initially immediate`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
