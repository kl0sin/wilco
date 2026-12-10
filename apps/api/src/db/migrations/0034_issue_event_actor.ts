import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Projects on People (connect and people design, "Projects"): a person's projects go where they were active last first, their latest event in each project. This index makes that one probe per project binding instead of a walk through the project's whole history. It is `if not exists`, so a large instance can build it beforehand with `create index concurrently` under the same name.
export function issueEventActor(_appRole: string): Migration {
  return {
    async up(db) {
      await sql`create index if not exists issue_event_actor on issue_event (actor_id, project_id, occurred_at desc) where actor_id is not null`.execute(
        db,
      );
    },
  };
}
