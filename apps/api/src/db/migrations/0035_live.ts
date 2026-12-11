import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Live updates (design 2026-12-11-wilco-live-updates, decision 2), each function's search path pinned as 0003's are: triggers that tell every API process, through LISTEN/NOTIFY, which project and which issues changed. A NOTIFY goes out only when its transaction commits, so a rolled-back write says nothing. The payload names; it never carries a row: `{ id, project, keys }`, or `{ id, project, all: true }` past 40 issues or for a sprint. `id` is for the server's filter and never reaches a browser.
export function live(): Migration {
  return {
    async up(db) {
      const statements = [
        // One NOTIFY per project an `issue_event` statement touches (a link writes a row in each project, each naming that project's own issue). An issue's key is its project's key and its number.
        sql`
          create function live_issue_event() returns trigger language plpgsql set search_path = pg_catalog as $$
          declare r record;
          begin
            for r in
              select e.project_id, p.key, array_agg(distinct ip.key || '-' || i.number) as keys
              from fresh e
              join public.project p on p.id = e.project_id
              join public.issue i on i.id = e.issue_id
              join public.project ip on ip.id = i.project_id
              group by e.project_id, p.key
            loop
              perform pg_notify('wilco_live', case
                when cardinality(r.keys) > 40 then json_build_object('id', r.project_id, 'project', r.key, 'all', true)::text
                else json_build_object('id', r.project_id, 'project', r.key, 'keys', r.keys)::text
              end);
            end loop;
            return null;
          end $$`,
        sql`
          create trigger live_issue_event after insert on issue_event
          referencing new table as fresh for each statement execute function live_issue_event()`,
        // Sprints are the one thing the backlog draws with no journal row: the whole project is read again. PostgreSQL takes a transition table on a trigger of one event only, so insert and update each have their own.
        sql`
          create function live_sprint() returns trigger language plpgsql set search_path = pg_catalog as $$
          declare r record;
          begin
            for r in select distinct s.project_id, p.key from fresh s join public.project p on p.id = s.project_id loop
              perform pg_notify('wilco_live', json_build_object('id', r.project_id, 'project', r.key, 'all', true)::text);
            end loop;
            return null;
          end $$`,
        sql`
          create trigger live_sprint_insert after insert on sprint
          referencing new table as fresh for each statement execute function live_sprint()`,
        sql`
          create trigger live_sprint_update after update on sprint
          referencing new table as fresh for each statement execute function live_sprint()`,
        // Who may read what changed: every open stream works out its projects again. A new project counts, since one the whole organisation reads needs no binding.
        sql`
          create function live_access() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            perform pg_notify('wilco_access', '');
            return null;
          end $$`,
        sql`
          create trigger live_access after insert or update or delete on role_binding
          for each statement execute function live_access()`,
        sql`
          create trigger live_access after insert or update of visibility, archived_at on project
          for each statement execute function live_access()`,
        sql`
          create trigger live_access after update of disabled_at on "user"
          for each statement execute function live_access()`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
