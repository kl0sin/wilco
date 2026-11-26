import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Epics and parent issues (epics design, "Data"). The parent stays the `parent_id` column of 0003; the database holds that a parent is of the same project and never the issue itself, the commands hold the rest of the rule under row locks. No grant changes: the application role updates `issue` at the table level.
export function epics(): Migration {
  return {
    async up(db) {
      const statements = [
        // The epic's colour: a palette name, as a status's colour is (never a colour value).
        sql`
          alter table issue add column epic_color text
            check (epic_color in ('indigo', 'violet', 'plum', 'olive', 'moss'))
        `,
        // A parent is an issue of the same project, never the issue itself. The composite key uses 0003's unique (project_id, id); with parent_id null it checks nothing (MATCH SIMPLE), and no row has a parent yet.
        sql`alter table issue drop constraint issue_parent_id_fkey`,
        sql`
          alter table issue add constraint issue_parent_same_project
            foreign key (project_id, parent_id) references issue (project_id, id)
        `,
        sql`alter table issue add constraint issue_parent_not_self check (parent_id <> id)`,
        // A group of the backlog, an epic's issues, the shares: an epic's live children in the one order.
        sql`
          create index issue_parent_list on issue (project_id, parent_id, (resolved_at is not null), rank)
            where deleted_at is null and parent_id is not null
        `,
        // Every existing epic gets a colour, per project in the order, the five in turn (deleted ones too, so a restore has one).
        sql`
          update issue i set epic_color = (array['indigo', 'violet', 'plum', 'olive', 'moss'])[(e.n % 5) + 1]
          from (
            select i2.id, row_number() over (partition by i2.project_id order by i2.rank) - 1 as n
            from issue i2 join issue_type t on t.id = i2.type_id
            where t.level = 'epic'
          ) e
          where i.id = e.id
        `,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
