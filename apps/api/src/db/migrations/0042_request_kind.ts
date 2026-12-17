import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// After 0041 (reviews of 2026-12-17): a request keeps the kind its customer chose, the default kinds their one-line help, and no team file stays marked as drawn by a description that is now the customer's.
export function requestKind(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // 0041 replaced a request's description with the customer's words, which never link a file: a team file the old description drew would stay out of the strip and out of the text.
        sql`update attachment a set in_description = false from service_request r where r.issue_id = a.issue_id and a.in_description`,
        // The kind the customer chose, kept as chosen (the issue's type may change); null once the project drops that kind.
        sql`alter table service_request add column kind_id uuid references service_request_kind(id) on delete set null`,
        sql`grant insert (kind_id) on service_request to ${app}`,
        // An earlier request's kind where exactly one kind of its project maps its issue's type, as the portal used to read it.
        sql`
          update service_request r set kind_id = k.id
          from issue i, service_request_kind k
          where i.id = r.issue_id and k.project_id = i.project_id and k.issue_type_id = i.type_id
            and (select count(*) from service_request_kind o where o.project_id = i.project_id and o.issue_type_id = i.type_id) = 1
        `,
        // The default kinds' one-line help (the prototype's words), where a project kept a default kind without one.
        sql`
          update service_request_kind k set description = d.description
          from (values
            ('Something is broken', 'It worked before, or it should work and does not.'),
            ('I have a question', 'How to do something, or what something means.'),
            ('I''d like something new', 'An idea that would help your work.')
          ) as d(label, description)
          where k.label = d.label and k.description = ''
        `,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
