import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Rules that move issues with their code (design 2026-12-11-wilco-code-rules, decision 9): a project's rules, in list order, each one trigger with its condition (a base branch pattern for the pull request triggers, an environment for `reached`), one status to move to (with a resolution where that status asks one) and a direction; switched off by a person (`enabled`) or by a retired status or a removed environment (`off_reason`). `code_rule_run` is the ledger: one row per rule, issue and pull request, branch or environment, so GitHub sending an event again never moves an issue twice, and a run left pending by a crash is worked later. A rule's move itself is an ordinary `transitioned` row in issue_event.
export function codeRules(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table code_rule (
            id uuid primary key default gen_random_uuid(),
            project_id uuid not null references project(id),
            position int not null,
            trigger text not null check (trigger in ('branch_pushed', 'pr_draft', 'pr_ready', 'pr_review', 'pr_merged', 'pr_closed', 'reached')),
            base_pattern text check (char_length(base_pattern) between 1 and 100),
            environment_id uuid references code_environment(id) on delete set null,
            to_status_id uuid not null references status(id),
            resolution text,
            direction text not null default 'forward' check (direction in ('forward', 'back', 'reopen')),
            enabled boolean not null default true,
            off_reason text check (off_reason in ('status_retired', 'environment_removed')),
            created_by uuid references "user"(id),
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            check (off_reason is not null or ((environment_id is not null) = (trigger = 'reached'))),
            check (base_pattern is null or trigger in ('pr_draft', 'pr_ready', 'pr_review', 'pr_merged', 'pr_closed')),
            check (trigger <> 'pr_merged' or base_pattern is not null)
          )
        `,
        // One rule per trigger and condition among those not switched off by a removal (a removed environment's rules are switched off before its delete sets their environment to null).
        sql`create unique index code_rule_once on code_rule (project_id, trigger, coalesce(base_pattern, ''), coalesce(environment_id, '00000000-0000-0000-0000-000000000000'::uuid)) where off_reason is null`,
        sql`create index code_rule_project on code_rule (project_id, position)`,
        sql`create index code_rule_environment on code_rule (environment_id) where environment_id is not null`,
        sql`
          create table code_rule_run (
            id uuid primary key default gen_random_uuid(),
            rule_id uuid not null references code_rule(id) on delete cascade,
            issue_id uuid not null references issue(id),
            subject text not null check (subject ~ '^(pr|branch|env):[0-9a-f-]{36}$'),
            occurred_at timestamptz not null,
            cause jsonb not null,
            state text not null default 'pending' check (state in ('pending', 'moved', 'skipped')),
            reason text check (reason in ('person_moved', 'not_forward', 'in_done', 'epic', 'weak_reference', 'other_pr_open', 'workflow', 'resolution', 'rule_off', 'archived', 'deleted', 'merged_elsewhere', 'already_there')),
            from_status_id uuid references status(id),
            to_status_id uuid references status(id),
            request_id uuid,
            created_at timestamptz not null default now(),
            worked_at timestamptz,
            unique (rule_id, issue_id, subject),
            check ((state = 'skipped') = (reason is not null))
          )
        `,
        sql`create index code_rule_run_pending on code_rule_run (created_at) where state = 'pending'`,
        sql`create index code_rule_run_recent on code_rule_run (rule_id, created_at desc)`,
        sql`create index code_rule_run_issue on code_rule_run (issue_id)`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT and writes named columns only. A rule is added, changed, reordered, switched off and removed (its runs go with it); a run is written once and then only worked, or put back to pending when the pull request it waited for closes unmerged.
        sql`revoke insert, update, delete, truncate on code_rule, code_rule_run from ${app}`,
        sql`grant insert (project_id, position, trigger, base_pattern, environment_id, to_status_id, resolution, direction, enabled, created_by) on code_rule to ${app}`,
        sql`grant update (position, trigger, base_pattern, environment_id, to_status_id, resolution, direction, enabled, off_reason, updated_at) on code_rule to ${app}`,
        sql`grant delete on code_rule to ${app}`,
        sql`grant insert (rule_id, issue_id, subject, occurred_at, cause) on code_rule_run to ${app}`,
        sql`grant update (state, reason, from_status_id, to_status_id, request_id, worked_at) on code_rule_run to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
