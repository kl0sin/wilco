import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Code rules' ledger after its review (design 2026-12-11-wilco-code-rules, decisions 9 and 10). One run per issue and event (the issue, the pull request, branch or environment, and the trigger, kept in the run's cause), no longer per rule: after a reorder the rule now first never moves an issue again for an event another rule already took. A run that keeps failing is counted, and after five tries it stays skipped as `failed`, so it never holds the queue.
export function codeRuleRuns(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // Runs written per rule before this one: of one issue and event, the one that moved stays, else the oldest.
        sql`
          delete from code_rule_run d using (
            select id, row_number() over (partition by issue_id, subject, cause->>'trigger' order by (state = 'moved') desc, created_at, id) as n
            from code_rule_run
          ) o
          where d.id = o.id and o.n > 1
        `,
        sql`alter table code_rule_run drop constraint code_rule_run_rule_id_issue_id_subject_key`,
        sql`create unique index code_rule_run_once on code_rule_run (issue_id, subject, (cause->>'trigger'))`,
        sql`alter table code_rule_run add column failures int not null default 0`,
        sql`alter table code_rule_run drop constraint code_rule_run_reason_check`,
        sql`alter table code_rule_run add constraint code_rule_run_reason_check check (reason in ('person_moved', 'not_forward', 'in_done', 'epic', 'weak_reference', 'other_pr_open', 'workflow', 'resolution', 'rule_off', 'archived', 'deleted', 'merged_elsewhere', 'already_there', 'failed'))`,
        sql`grant update (failures) on code_rule_run to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
