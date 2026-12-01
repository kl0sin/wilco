import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Code linked to issues (design 2026-12-02-wilco-code-and-releases, "What is stored"): the organisation's one GitHub App, its installations and repositories, which repositories a project uses, the project's branch prefix, and what GitHub said about branches, commits and pull requests that name an issue. wilco only reads GitHub, so these rows are written by the webhook and the connect routes alone; nothing goes into issue_event. The App's private key, webhook secret and client secret are sealed (code/seal.ts) before they reach a row. Two additions to the design's list: `code_installation.removed_at` and `code_repository.removed_at`, since GitHub can take an installation or a repository away and the links made through it must stay; and every commit that names an issue keeps its `code_branch_commit`, so "Direct commits pushed to main" knows its branch.
export function code(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`
          create table code_connection (
            id uuid primary key default gen_random_uuid(),
            org_id uuid not null unique references organisation(id),
            github_url text not null,
            api_url text not null,
            app_id bigint not null unique,
            slug text not null,
            client_id text not null,
            account text not null,
            private_key bytea not null,
            webhook_secret bytea not null,
            client_secret bytea not null,
            created_by uuid references "user"(id),
            created_at timestamptz not null default now(),
            last_heard_at timestamptz
          )
        `,
        sql`
          create table code_installation (
            id uuid primary key default gen_random_uuid(),
            connection_id uuid not null references code_connection(id),
            github_id bigint not null unique,
            account text not null,
            suspended_at timestamptz,
            removed_at timestamptz,
            created_at timestamptz not null default now()
          )
        `,
        sql`
          create table code_repository (
            id uuid primary key default gen_random_uuid(),
            installation_id uuid not null references code_installation(id),
            github_id bigint not null unique,
            full_name text not null,
            default_branch text,
            removed_at timestamptz
          )
        `,
        sql`create index code_repository_installation on code_repository (installation_id)`,
        sql`
          create table project_repository (
            project_id uuid not null references project(id),
            repository_id uuid not null references code_repository(id),
            created_at timestamptz not null default now(),
            primary key (project_id, repository_id)
          )
        `,
        sql`create index project_repository_repository on project_repository (repository_id)`,
        sql`alter table project add column code_branch_prefix text not null default 'feature/' check (char_length(code_branch_prefix) <= 40)`,
        sql`
          create table code_branch (
            id uuid primary key default gen_random_uuid(),
            repository_id uuid not null references code_repository(id),
            name text not null,
            head_sha text,
            deleted_at timestamptz,
            forced_at timestamptz,
            created_at timestamptz not null default now(),
            unique (repository_id, name)
          )
        `,
        sql`
          create table code_commit (
            id uuid primary key default gen_random_uuid(),
            repository_id uuid not null references code_repository(id),
            sha text not null check (sha ~ '^[0-9a-f]{40}$'),
            first_line text not null,
            author_login text,
            author_name text not null,
            authored_at timestamptz not null,
            url text not null,
            unique (repository_id, sha)
          )
        `,
        sql`create index code_commit_author on code_commit (author_login, authored_at desc) where author_login is not null`,
        sql`
          create table code_branch_commit (
            branch_id uuid not null references code_branch(id),
            commit_id uuid not null references code_commit(id),
            first_seen_at timestamptz not null default now(),
            primary key (branch_id, commit_id)
          )
        `,
        sql`create index code_branch_commit_commit on code_branch_commit (commit_id)`,
        sql`
          create table code_pull_request (
            id uuid primary key default gen_random_uuid(),
            repository_id uuid not null references code_repository(id),
            number int not null check (number > 0),
            title text not null,
            state text not null check (state in ('open', 'closed')),
            draft boolean not null default false,
            head_branch text not null,
            base_branch text not null,
            head_sha text,
            merge_commit_sha text,
            author_login text not null,
            merged_by_login text,
            requested_reviewers jsonb not null default '[]',
            opened_at timestamptz not null,
            merged_at timestamptz,
            closed_at timestamptz,
            updated_at timestamptz not null,
            url text not null,
            unique (repository_id, number)
          )
        `,
        sql`create index code_pull_request_merge on code_pull_request (repository_id, merge_commit_sha) where merge_commit_sha is not null`,
        sql`create index code_pull_request_head on code_pull_request (repository_id, head_branch)`,
        sql`
          create table code_issue_link (
            id uuid primary key default gen_random_uuid(),
            issue_id uuid not null references issue(id),
            branch_id uuid references code_branch(id),
            commit_id uuid references code_commit(id),
            pull_request_id uuid references code_pull_request(id),
            source text not null check (source in ('branch_name', 'commit_message', 'title', 'body', 'head_branch')),
            first_seen_at timestamptz not null default now(),
            check (num_nonnulls(branch_id, commit_id, pull_request_id) = 1)
          )
        `,
        sql`create unique index code_issue_link_once on code_issue_link (issue_id, branch_id, commit_id, pull_request_id, source) nulls not distinct`,
        // A redelivery is answered 200 and ignored: the first statement of a delivery's transaction inserts its id.
        // ponytail: kept forever; prune rows older than GitHub's three days of redelivery if the table grows.
        sql`
          create table code_delivery (
            id text primary key check (char_length(id) <= 100),
            connection_id uuid not null references code_connection(id),
            event text not null,
            received_at timestamptz not null default now()
          )
        `,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT and writes named columns only. A connection made again replaces the App in place; commits, links and deliveries are written once and never changed; a project's repositories are ticked and unticked (deleted).
        sql`revoke insert, update, delete, truncate on code_connection, code_installation, code_repository, project_repository, code_branch, code_commit, code_branch_commit, code_pull_request, code_issue_link, code_delivery from ${app}`,
        sql`grant insert (org_id, github_url, api_url, app_id, slug, client_id, account, private_key, webhook_secret, client_secret, created_by) on code_connection to ${app}`,
        sql`grant update (github_url, api_url, app_id, slug, client_id, account, private_key, webhook_secret, client_secret, created_by, created_at, last_heard_at) on code_connection to ${app}`,
        sql`grant insert (connection_id, github_id, account, suspended_at) on code_installation to ${app}`,
        sql`grant update (connection_id, account, suspended_at, removed_at) on code_installation to ${app}`,
        sql`grant insert (installation_id, github_id, full_name, default_branch) on code_repository to ${app}`,
        sql`grant update (installation_id, full_name, default_branch, removed_at) on code_repository to ${app}`,
        sql`grant insert (project_id, repository_id) on project_repository to ${app}`,
        sql`grant delete on project_repository to ${app}`,
        sql`grant update (code_branch_prefix) on project to ${app}`,
        sql`grant insert (repository_id, name, head_sha, deleted_at, forced_at) on code_branch to ${app}`,
        sql`grant update (head_sha, deleted_at, forced_at) on code_branch to ${app}`,
        sql`grant insert (repository_id, sha, first_line, author_login, author_name, authored_at, url) on code_commit to ${app}`,
        sql`grant insert (branch_id, commit_id) on code_branch_commit to ${app}`,
        sql`grant insert (repository_id, number, title, state, draft, head_branch, base_branch, head_sha, merge_commit_sha, author_login, merged_by_login, requested_reviewers, opened_at, merged_at, closed_at, updated_at, url) on code_pull_request to ${app}`,
        sql`grant update (title, state, draft, head_branch, base_branch, head_sha, merge_commit_sha, merged_by_login, requested_reviewers, merged_at, closed_at, updated_at, url) on code_pull_request to ${app}`,
        sql`grant insert (issue_id, branch_id, commit_id, pull_request_id, source) on code_issue_link to ${app}`,
        sql`grant insert (id, connection_id, event) on code_delivery to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
