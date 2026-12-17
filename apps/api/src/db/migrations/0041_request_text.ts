import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// One source for a request's words (Customer Service design, "What the customer sent is the issue's"; owner, 2026-12-17): the customer's title and description are the issue's own, which the team cannot edit on a request, and the portal reads them from the issue. The copy kept on `service_request` goes. A request raised before this has its text there and an empty description: both are copied onto the issue first, replacing what the team may have written there meanwhile (the portal now shows the issue's description, so a team text left in it would reach the customer; its earlier values stay in the issue's history).
export function requestText(_appRole: string): Migration {
  return {
    async up(db) {
      const statements = [
        sql`update issue i set title = r.title, description = r.message from service_request r where r.issue_id = i.id`,
        // The column grants of 0040 go with their columns.
        sql`alter table service_request drop column title, drop column message`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
