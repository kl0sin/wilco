import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The epic's branch (design 2026-12-18-wilco-epic-branch, "What is stored"): a branch a person set by hand as an epic's, per repository (found by the epic's key otherwise, nothing stored), and which commits were first pushed to a branch (GitHub's `distinct`), so a merge of `main` back into the epic's branch does not fill its "Commits that name no issue". Rows written before carry no mark (null).
export function epicBranch(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table epic_branch (
            issue_id uuid not null references issue(id) on delete cascade,
            repository_id uuid not null references code_repository(id),
            branch text not null check (char_length(branch) between 1 and 255),
            set_by uuid not null references "user"(id),
            set_at timestamptz not null default now(),
            primary key (issue_id, repository_id)
          )
        `,
        // The webhook asks whether a pushed branch is some epic's.
        sql`create index epic_branch_branch on epic_branch (repository_id, branch)`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT and DELETE (a setting cleared) and writes named columns only.
        sql`revoke insert, update, truncate on epic_branch from ${app}`,
        sql`grant insert (issue_id, repository_id, branch, set_by) on epic_branch to ${app}`,
        sql`grant update (branch, set_by, set_at) on epic_branch to ${app}`,
        // The read's rebase-copy check looks a commit up by its author time in its repository ("copyElsewhere"): without this it read every commit of the repository once per commit on the epic's branch.
        sql`create index code_commit_authored on code_commit (repository_id, authored_at)`,
        sql`alter table code_branch_commit add column first_push boolean`,
        sql`grant insert (first_push) on code_branch_commit to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
