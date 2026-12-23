import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// A project without sprints (design 2026-12-21-wilco-sprints-switch): the project's switch. Every project made before keeps its sprints; an Ideas project never has any. Off hides the sprints, never deletes them.
export function projectSprints(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`alter table project add column sprints boolean not null default true`,
        sql`update project set sprints = false where kind = 'ideas'`,
        // 0008 grants update on named columns only.
        sql`grant update (sprints) on project to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
