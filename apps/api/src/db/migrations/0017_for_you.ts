import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// For you (design 2026-11-30-wilco-for-you, "Last look, opened, carried over" and "The read, exactly"): a person's last look at the page and what they opened, each a person's own read marker as board_visit is (0010), not history: no issue_event, no audit_log. The application role stamps the time and can change nothing else. The indexes drive the read from a person's own small sets (assigned, reported, written on, assignments to and from them over the horizon); each is `if not exists`, so a large instance can build it beforehand with `create index concurrently` under the same name.
export function forYou(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table for_you_look (
            user_id uuid primary key references "user"(id),
            seen_at timestamptz not null default now()
          )
        `,
        sql`
          create table issue_seen (
            user_id uuid not null references "user"(id),
            issue_id uuid not null references issue(id),
            seen_at timestamptz not null default now(),
            primary key (user_id, issue_id)
          )
        `,
        // As board_visit's: the role keeps SELECT (an upsert reads its conflict target), inserts a stamp and re-stamps its time. Which time is written is the services' rule.
        sql`revoke insert, update, delete, truncate on for_you_look, issue_seen from ${app}`,
        sql`grant insert (user_id, seen_at) on for_you_look to ${app}`,
        sql`grant update (seen_at) on for_you_look to ${app}`,
        sql`grant insert (user_id, issue_id, seen_at) on issue_seen to ${app}`,
        sql`grant update (seen_at) on issue_seen to ${app}`,
        // resolved_at second and project_id included: a long-tenured assignee or reporter is read from the index alone, the horizon cutting the resolved ones.
        sql`create index if not exists issue_assignee on issue (assignee_id, resolved_at) include (project_id) where deleted_at is null`,
        sql`create index if not exists issue_reporter on issue (reporter_id, resolved_at) include (project_id) where deleted_at is null`,
        sql`create index if not exists issue_comment_author on issue_comment (author_id, issue_id)`,
        // A person in an assignee row is a JSON string; occurred_at second, so the horizon bounds the range.
        sql`create index if not exists issue_event_assignee_new on issue_event ((new_value #>> '{}'), occurred_at) where field_key = 'assignee'`,
        sql`create index if not exists issue_event_assignee_old on issue_event ((old_value #>> '{}'), occurred_at) where field_key = 'assignee'`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
