import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// A project's own Ideas (design 2026-11-30-wilco-ideas-per-project, "The data"): a project of kind ideas with a parent, the delivery project whose readers read it. Its visibility and name are the parent's, written only by the triggers below in the same statement as the parent's; the application role cannot change `parent_id` (0008's update column list does not name it). No data moves: the organisation's Ideas keeps `parent_id` null. It depends on no table of 0017 to 0020.
export function ideasPerProject(): Migration {
  return {
    async up(db) {
      const statements = [
        sql`alter table project add column parent_id uuid references project(id)`,
        sql`alter table project add constraint project_parent_ideas check (parent_id is null or kind = 'ideas')`,
        // The organisation's own Ideas under 0016's name, so create's catch stays; one per project, archived or not.
        sql`drop index project_one_ideas`,
        sql`create unique index project_one_ideas on project (org_id) where kind = 'ideas' and parent_id is null`,
        // Not partial: `parent_id` is set only on an Ideas (the check above) and nulls never clash, so it holds the same rule and serves every `parent_id =` lookup (the bindings join each request reads, the token limit, the children's locks, the trigger below).
        sql`create unique index project_one_ideas_of_project on project (parent_id)`,
        // A child's visibility and name are its parent's, whatever the statement says; a parent must be a delivery project, so Ideas never nests.
        sql`
          create function project_follow_parent() returns trigger language plpgsql as $$
          declare parent record;
          begin
            select kind, visibility, name into parent from project where id = new.parent_id;
            if parent.kind is distinct from 'delivery' then
              raise exception 'the parent of a project''s Ideas must be a delivery project'
                using errcode = 'check_violation', constraint = 'project_parent_delivery';
            end if;
            new.visibility := parent.visibility;
            new.name := parent.name;
            return new;
          end $$`,
        sql`
          create trigger project_follow_parent before insert or update of visibility, name, parent_id on project
          for each row when (new.parent_id is not null) execute function project_follow_parent()`,
        // A parent's change reaches its Ideas in the same statement.
        sql`
          create function project_lead_children() returns trigger language plpgsql as $$
          begin
            update project set visibility = new.visibility, name = new.name where parent_id = new.id;
            return null;
          end $$`,
        sql`
          create trigger project_lead_children after update of visibility, name on project
          for each row when (new.parent_id is null and (old.visibility, old.name) is distinct from (new.visibility, new.name))
          execute function project_lead_children()`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
