import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The rule trigger "Branch deleted" (code rules design, "As built"): a branch named with the key is deleted while no pull request from it is open or merged, so its work was given up. A run it skips because one is (`has_pull_request`) says so. No grant changes: the columns are the same.
export function branchDeleted(_appRole: string): Migration {
  return {
    async up(db) {
      const statements = [
        sql`alter table code_rule drop constraint code_rule_trigger_check`,
        sql`alter table code_rule add constraint code_rule_trigger_check check (trigger in ('branch_pushed', 'branch_deleted', 'pr_draft', 'pr_ready', 'pr_review', 'pr_merged', 'pr_closed', 'reached'))`,
        sql`alter table code_rule_run drop constraint code_rule_run_reason_check`,
        sql`alter table code_rule_run add constraint code_rule_run_reason_check check (reason in ('person_moved', 'not_forward', 'in_done', 'epic', 'weak_reference', 'other_pr_open', 'workflow', 'resolution', 'rule_off', 'archived', 'deleted', 'merged_elsewhere', 'already_there', 'failed', 'has_pull_request'))`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
