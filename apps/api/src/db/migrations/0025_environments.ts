import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Environments and releases (design 2026-12-02-wilco-code-and-releases, "What is stored", "Reached an environment", "Cutting and filling a release"): a project's environments in the order code moves, each bound to a branch or a pattern of one repository the project uses; where each issue's code has landed (the earliest arrival kept); releases cut in wilco and the issues they hold. Two additions to 0024's `code_branch_commit`, for the promotion rules and the late merge-commit lookup: `seen`, the order commits were heard in (a push's commits in their order), and `pushed_at`, the push's own time. Nothing goes into issue_event.
export function environments(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table code_environment (
            id uuid primary key default gen_random_uuid(),
            project_id uuid not null references project(id),
            name text not null check (char_length(name) between 1 and 30),
            position int not null,
            repository_id uuid not null references code_repository(id),
            branch text not null check (char_length(branch) between 1 and 100),
            url text,
            head_sha text check (head_sha ~ '^[0-9a-f]{40}$'),
            head_branch text,
            last_arrival_at timestamptz,
            created_at timestamptz not null default now()
          )
        `,
        sql`create unique index code_environment_name on code_environment (project_id, lower(name))`,
        sql`create index code_environment_repository on code_environment (repository_id)`,
        sql`
          create table issue_environment (
            issue_id uuid not null references issue(id),
            environment_id uuid not null references code_environment(id),
            reached_at timestamptz not null,
            sha text not null check (sha ~ '^[0-9a-f]{40}$'),
            how text not null check (how in ('merge_commit', 'branch_commit', 'key_in_message', 'pull_request_in_message', 'promotion')),
            pull_request_id uuid references code_pull_request(id),
            by_login text,
            primary key (issue_id, environment_id)
          )
        `,
        sql`create index issue_environment_environment on issue_environment (environment_id)`,
        sql`
          create table code_release (
            id uuid primary key default gen_random_uuid(),
            project_id uuid not null references project(id),
            name text not null check (name ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$'),
            cut_from_id uuid not null references code_environment(id),
            ships_to_id uuid not null references code_environment(id),
            from_sha text check (from_sha ~ '^[0-9a-f]{40}$'),
            to_sha text not null check (to_sha ~ '^[0-9a-f]{40}$'),
            to_branch text not null,
            cut_at timestamptz not null default now(),
            cut_by uuid references "user"(id),
            shipped_at timestamptz,
            description text not null default '',
            version int not null default 1,
            unique (project_id, name)
          )
        `,
        // At most one open release per project (design, call 3).
        sql`create unique index code_release_open on code_release (project_id) where shipped_at is null`,
        sql`create index code_release_environment on code_release (cut_from_id, ships_to_id)`,
        sql`
          create table code_release_issue (
            release_id uuid not null references code_release(id),
            issue_id uuid not null unique references issue(id),
            added text not null check (added in ('cut', 'after')),
            added_at timestamptz not null default now(),
            primary key (release_id, issue_id)
          )
        `,
        sql`alter table code_branch_commit add column seen bigint generated always as identity`,
        sql`alter table code_branch_commit add column pushed_at timestamptz`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT and writes named columns only. An environment is added, changed, reordered, moved by the pushes it hears and removed (with its arrivals) while no release points at it; an arrival only moves earlier; a release is cut once, grows while open, ships once and keeps its description; its issues are written once.
        sql`revoke insert, update, delete, truncate on code_environment, issue_environment, code_release, code_release_issue from ${app}`,
        sql`grant insert (project_id, name, position, repository_id, branch, url) on code_environment to ${app}`,
        sql`grant update (name, position, repository_id, branch, url, head_sha, head_branch, last_arrival_at) on code_environment to ${app}`,
        sql`grant delete on code_environment to ${app}`,
        sql`grant insert (issue_id, environment_id, reached_at, sha, how, pull_request_id, by_login) on issue_environment to ${app}`,
        sql`grant update (reached_at, sha, how, pull_request_id, by_login) on issue_environment to ${app}`,
        sql`grant delete on issue_environment to ${app}`,
        sql`grant insert (project_id, name, cut_from_id, ships_to_id, from_sha, to_sha, to_branch, cut_by) on code_release to ${app}`,
        sql`grant update (to_sha, to_branch, shipped_at, description, version) on code_release to ${app}`,
        sql`grant insert (release_id, issue_id, added) on code_release_issue to ${app}`,
        // Column grants only: 0024's grants on code_branch_commit stay as they are.
        sql`grant insert (pushed_at) on code_branch_commit to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
