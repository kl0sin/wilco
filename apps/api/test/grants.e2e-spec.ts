import { sql } from 'kysely';
import { TEST_APP_URL, freshDatabase, rows } from './support/db.js';

// Every right the application role holds after the last migration, by table and by column, read from the catalog's own ACLs (information_schema repeats a table grant on every column). A table-level REVOKE in a later migration also drops the column grants an earlier one gave, so this is the one place that shows the sum of 0001 to 0023: milestone 4's importing_since, milestone 7's narrowed configuration tables, phase 2A's sprint columns, phase 2B's board_visit stamp, 0012's comments (a comment is written and cleared through named columns, never hard-deleted, and history gains its comment_id), and 0013's links (a link is written and removed through named columns, never hard-deleted nor changed in kind, ends or creator, and history gains its link_id); 0014's epics and 0015's index of deleted issues need none (the role updates issue at the table level); 0016's Ideas board gives a comment its health on insert only (a status update's health never changes) and a person's view of a board, written, changed and reset (deleted) through named columns, its board and person never changed; 0017's For you stamps a person's last look and what they opened, the time only, as board_visit; 0018's mentions are written once and never changed. 0022's saved views are written and changed through named columns and never hard-deleted. 0023's follow choice is written, changed and removed by named columns, and what a person opened gains its released_at. 0024's code tables are written through named columns: a connection made again replaces its App in place, commits, links and deliveries are written once, a project's repositories are ticked (inserted) and unticked (deleted), and the project gains its branch prefix. 0025's environments are added, changed and removed (with their arrivals) through named columns, an arrival only moves earlier, a release is cut once and then changes only its last commit, shipping, description and version, its issues are written once, and a branch's commit gains the push's time. 0027's attachments are added through named columns (a picture with its size in pixels) and then change only where they are used, whether they are held, their thumbnail, their delete and their purge: never deleted, never moved to another issue or uploader. 0028 lets a token's last client name be stamped, as its last use is. 0029's release planning inserts a release planned only and cuts, ships, renames and re-targets it by update; its issues move between releases and leave planned ones; a take-out and a suggestion are written, answered and removed through named columns. 0036's code rules are added, changed, switched off and removed through named columns; a rule's run is written once and then only worked or put back to pending. 0037 lets a run's failures be counted. 0038 needs none (its checks only widen). 0040's Customer Service tables are written through named columns, as each entry below says, and a comment's visibility and a customer's file are set on insert only. 0041 drops a request's own title and message, and their grants with them. 0044's sprints switch is changed through its own column. A change here is a change to what the API may write.
describe('the rights of the application role', () => {
  beforeAll(() => freshDatabase());

  it('holds exactly these table and column privileges', async () => {
    const found = await rows(
      sql<{ table: string; privileges: string[]; columns: Record<string, string[]> | null }>`
        with me as (select oid from pg_roles where rolname = current_user)
        select c.relname as table,
          coalesce((select array_agg(a.privilege_type::text order by a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee = (select oid from me)), '{}') as privileges,
          (select jsonb_object_agg(x.privilege, x.columns) from (
             select e.privilege_type as privilege, array_agg(att.attname::text order by att.attname) as columns
             from pg_attribute att, aclexplode(att.attacl) e
             where att.attrelid = c.oid and att.attnum > 0 and not att.attisdropped and e.grantee = (select oid from me)
             group by e.privilege_type) x) as columns
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p', 'S')
        order by c.relname`,
      TEST_APP_URL,
    );
    const shown = Object.fromEntries(
      found.map(({ table, privileges, columns }) => [
        table,
        columns === null ? privileges : { table: privileges, ...columns },
      ]),
    );
    const all = ['DELETE', 'INSERT', 'SELECT', 'UPDATE'];
    expect(shown).toEqual({
      account: all,
      code_branch: {
        table: ['SELECT'],
        INSERT: ['deleted_at', 'forced_at', 'head_sha', 'name', 'repository_id'],
        UPDATE: ['deleted_at', 'forced_at', 'head_sha'],
      },
      code_branch_commit: {
        table: ['SELECT'],
        INSERT: ['branch_id', 'commit_id', 'first_push', 'pushed_at'],
      },
      code_branch_commit_seen_seq: ['USAGE'],
      code_commit: {
        table: ['SELECT'],
        INSERT: [
          'author_login',
          'author_name',
          'authored_at',
          'first_line',
          'repository_id',
          'sha',
          'url',
        ],
      },
      code_connection: {
        table: ['SELECT'],
        INSERT: [
          'account',
          'account_type',
          'api_url',
          'app_id',
          'client_id',
          'client_secret',
          'created_by',
          'github_url',
          'org_id',
          'private_key',
          'slug',
          'webhook_secret',
        ],
        UPDATE: [
          'account',
          'account_type',
          'api_url',
          'app_id',
          'client_id',
          'client_secret',
          'created_at',
          'created_by',
          'github_url',
          'last_heard_at',
          'private_key',
          'slug',
          'webhook_secret',
        ],
      },
      code_delivery: { table: ['SELECT'], INSERT: ['connection_id', 'event', 'id'] },
      code_environment: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['branch', 'name', 'position', 'project_id', 'repository_id', 'url'],
        UPDATE: [
          'branch',
          'head_branch',
          'head_sha',
          'last_arrival_at',
          'name',
          'position',
          'repository_id',
          'url',
        ],
      },
      code_installation: {
        table: ['SELECT'],
        INSERT: ['account', 'connection_id', 'github_id', 'suspended_at'],
        UPDATE: ['account', 'connection_id', 'removed_at', 'suspended_at'],
      },
      code_issue_link: {
        table: ['SELECT'],
        INSERT: ['branch_id', 'commit_id', 'issue_id', 'pull_request_id', 'source'],
      },
      code_pull_request: {
        table: ['SELECT'],
        INSERT: [
          'author_login',
          'base_branch',
          'closed_at',
          'draft',
          'from_fork',
          'head_branch',
          'head_sha',
          'merge_commit_sha',
          'merged_at',
          'merged_by_login',
          'number',
          'opened_at',
          'repository_id',
          'requested_reviewers',
          'state',
          'title',
          'updated_at',
          'url',
        ],
        UPDATE: [
          'base_branch',
          'closed_at',
          'draft',
          'from_fork',
          'head_branch',
          'head_sha',
          'merge_commit_sha',
          'merged_at',
          'merged_by_login',
          'requested_reviewers',
          'state',
          'title',
          'updated_at',
          'url',
        ],
      },
      code_release: {
        table: ['SELECT'],
        INSERT: ['created_by', 'name', 'project_id', 'target_date', 'target_set_at'],
        UPDATE: [
          'cut_at',
          'cut_by',
          'cut_from_id',
          'description',
          'from_sha',
          'name',
          'shipped_at',
          'ships_to_id',
          'target_date',
          'target_set_at',
          'to_branch',
          'to_sha',
          'version',
        ],
      },
      code_release_exclusion: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['excluded_at', 'excluded_by', 'issue_id'],
      },
      code_release_issue: {
        table: ['DELETE', 'SELECT'],
        INSERT: [
          'added',
          'added_at',
          'added_by',
          'epic_id',
          'from_release_id',
          'issue_id',
          'release_id',
        ],
        UPDATE: ['added', 'added_at', 'added_by', 'epic_id', 'from_release_id', 'release_id'],
      },
      code_release_suggestion: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['evidence', 'issue_id', 'strength', 'to_release_id'],
        UPDATE: [
          'answer',
          'answered_at',
          'answered_by',
          'answered_client',
          'answered_via',
          'evidence',
          'first_seen_at',
          'strength',
        ],
      },
      code_rule: {
        table: ['DELETE', 'SELECT'],
        INSERT: [
          'base_pattern',
          'created_by',
          'direction',
          'enabled',
          'environment_id',
          'position',
          'project_id',
          'resolution',
          'to_status_id',
          'trigger',
        ],
        UPDATE: [
          'base_pattern',
          'direction',
          'enabled',
          'environment_id',
          'off_reason',
          'position',
          'resolution',
          'to_status_id',
          'trigger',
          'updated_at',
        ],
      },
      code_rule_run: {
        table: ['SELECT'],
        INSERT: ['cause', 'issue_id', 'occurred_at', 'rule_id', 'subject'],
        UPDATE: [
          'failures',
          'from_status_id',
          'reason',
          'request_id',
          'state',
          'to_status_id',
          'worked_at',
        ],
      },
      code_repository: {
        table: ['SELECT'],
        INSERT: ['default_branch', 'full_name', 'github_id', 'installation_id'],
        UPDATE: ['default_branch', 'full_name', 'installation_id', 'removed_at'],
      },
      api_token: {
        table: ['SELECT'],
        INSERT: [
          'expires_at',
          'name',
          'oauth_client_id',
          'org_id',
          'prefix',
          'project_ids',
          'scope',
          'secret_hash',
          'user_id',
        ],
        UPDATE: ['last_client', 'last_used_at', 'revoked_at'],
      },
      attachment: {
        table: ['SELECT'],
        INSERT: [
          'comment_id',
          'from_customer',
          'height',
          'held_until',
          'id',
          'issue_id',
          'kind',
          'name',
          'project_id',
          'sha256',
          'size',
          'thumb',
          'uploader_id',
          'width',
        ],
        UPDATE: [
          'comment_id',
          'deleted_at',
          'deleted_by',
          'held_until',
          'in_description',
          'purged_at',
          'removal_id',
          'thumb',
        ],
      },
      audit_log: {
        table: ['SELECT'],
        INSERT: [
          'action',
          'actor_id',
          'actor_kind',
          'credential_id',
          'credential_kind',
          'details',
          'ip',
          'org_id',
          'outcome',
          'request_id',
          'target_id',
          'target_type',
          'user_agent',
          'via',
        ],
      },
      audit_log_id_seq: ['USAGE'],
      board_view: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['columns', 'group_by', 'project_id', 'sort_by', 'updated_by', 'user_id'],
        UPDATE: ['columns', 'group_by', 'sort_by', 'updated_at', 'updated_by'],
      },
      board_visit: {
        table: ['SELECT'],
        INSERT: ['project_id', 'seen_at', 'user_id'],
        UPDATE: ['seen_at'],
      },
      // Customer Service (0040): a company is added, renamed and archived, never deleted, and its counter of request numbers moves; a person is added, moved to another company and removed; access, watchers and request kinds are given and taken.
      customer_company: {
        table: ['SELECT'],
        INSERT: ['email_domain', 'name', 'org_id', 'short_name'],
        UPDATE: ['archived_at', 'email_domain', 'name', 'next_request_number', 'short_name'],
      },
      customer_company_project: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['company_id', 'granted_by', 'project_id'],
      },
      customer_person: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['added_by', 'company_id', 'user_id'],
        UPDATE: ['added_by', 'company_id', 'created_at'],
      },
      custom_field: {
        table: ['SELECT'],
        INSERT: ['created_by', 'name', 'options', 'org_id', 'position', 'type'],
        UPDATE: ['name', 'options', 'position', 'retired_at', 'version'],
      },
      custom_field_project: {
        table: ['INSERT', 'SELECT'],
        UPDATE: ['enabled', 'required', 'type_ids'],
      },
      epic_branch: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['branch', 'issue_id', 'repository_id', 'set_by'],
        UPDATE: ['branch', 'set_at', 'set_by'],
      },
      for_you_look: {
        table: ['SELECT'],
        INSERT: ['seen_at', 'user_id'],
        UPDATE: ['seen_at'],
      },
      invitation: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['created_by', 'email', 'email_key', 'org_id', 'role'],
        UPDATE: ['accepted_at', 'accepted_by'],
      },
      issue: ['INSERT', 'SELECT', 'UPDATE'],
      issue_comment: {
        table: ['SELECT'],
        INSERT: ['author_id', 'body', 'health', 'id', 'issue_id', 'project_id', 'visibility'],
        UPDATE: ['body', 'deleted_at', 'deleted_by', 'edited_at', 'version'],
      },
      issue_environment: {
        table: ['DELETE', 'SELECT'],
        INSERT: [
          'by_login',
          'environment_id',
          'how',
          'issue_id',
          'pull_request_id',
          'reached_at',
          'sha',
        ],
        UPDATE: ['by_login', 'how', 'pull_request_id', 'reached_at', 'sha'],
      },
      issue_event: {
        table: ['SELECT'],
        INSERT: [
          'actor_id',
          'actor_kind',
          'client_name',
          'comment_id',
          'credential_id',
          'credential_kind',
          'external_id',
          'field_key',
          'issue_id',
          'kind',
          'link_id',
          'meta',
          'new_display',
          'new_value',
          'occurred_at',
          'old_display',
          'old_value',
          'project_id',
          'request_id',
          'source',
          'via',
          'visibility',
        ],
      },
      issue_event_id_seq: ['USAGE'],
      // 0023: a hand choice to follow or stop following, deleted when taken back.
      issue_follow: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['changed_at', 'issue_id', 'state', 'user_id'],
        UPDATE: ['changed_at', 'state'],
      },
      issue_link: {
        table: ['SELECT'],
        INSERT: ['created_by', 'from_issue_id', 'id', 'kind', 'to_issue_id'],
        UPDATE: ['removed_at', 'removed_by'],
      },
      // 0018: whom a text mentions, insert-only, its id and time the database's.
      issue_mention: {
        table: ['SELECT'],
        INSERT: [
          'author_id',
          'comment_id',
          'issue_id',
          'project_id',
          'request_id',
          'source',
          'user_id',
        ],
      },
      issue_seen: {
        table: ['SELECT'],
        INSERT: ['issue_id', 'seen_at', 'user_id'],
        UPDATE: ['released_at', 'seen_at'],
      },
      issue_type: {
        table: ['INSERT', 'SELECT'],
        UPDATE: ['icon', 'level', 'name', 'position', 'retired_at'],
      },
      kysely_migration: ['SELECT'],
      kysely_migration_lock: [],
      // A mail is queued once, then sent, retried, emptied (a sign-in link once sent) and pruned (0040).
      mail_outbox: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['html', 'issue_id', 'kind', 'subject', 'text', 'to'],
        UPDATE: ['attempts', 'html', 'last_error', 'next_attempt_at', 'sent_at', 'text'],
      },
      // MCP sign-in's clients and codes: registered, consumed and cleaned up by the app (0030).
      oauth_client: all,
      oauth_code: all,
      organisation: all,
      project: {
        table: ['INSERT', 'SELECT'],
        UPDATE: [
          'archived_at',
          'code_branch_prefix',
          'config_version',
          'description',
          'importing_since',
          'name',
          'next_issue_number',
          'sprints',
          'visibility',
        ],
      },
      project_view: {
        table: ['SELECT'],
        INSERT: ['created_by', 'name', 'page', 'position', 'project_id', 'query', 'updated_by'],
        UPDATE: ['name', 'position', 'query', 'removed_at', 'updated_at', 'updated_by', 'version'],
      },
      project_service: {
        table: ['SELECT'],
        INSERT: [
          'contact',
          'enabled',
          'first_reply_target_minutes',
          'info',
          'link',
          'project_id',
          'public_name',
          'solve_target_minutes',
          'solved_when',
          'support_hours',
          'time_zone',
          'working_hours',
        ],
        UPDATE: [
          'contact',
          'enabled',
          'first_reply_target_minutes',
          'info',
          'link',
          'public_name',
          'solve_target_minutes',
          'solved_when',
          'support_hours',
          'time_zone',
          'version',
          'working_hours',
        ],
      },
      project_service_watcher: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['added_by', 'project_id', 'user_id'],
      },
      project_repository: { table: ['DELETE', 'SELECT'], INSERT: ['project_id', 'repository_id'] },
      role_binding: { table: ['DELETE', 'INSERT', 'SELECT'], UPDATE: ['role'] },
      // A request's row is written once at arrival; afterwards only its clocks and its telling move (0040, 0045). Its words are the issue's since 0041.
      service_request: {
        table: ['SELECT'],
        INSERT: [
          'clock',
          'company_id',
          'first_reply_due_at',
          'follows_issue_id',
          'issue_id',
          'kind_id',
          'number',
          'solve_due_at',
          'waiting_since',
        ],
        UPDATE: [
          'first_replied_at',
          'first_reply_minutes',
          'hold_ended_at',
          'late_notified',
          'solve_minutes',
          'solved_at',
          'told_at',
          'told_release_id',
          'waiting_since',
        ],
      },
      service_request_kind: {
        table: ['DELETE', 'SELECT'],
        INSERT: ['description', 'issue_type_id', 'label', 'position', 'project_id'],
        UPDATE: ['description', 'issue_type_id', 'label', 'position'],
      },
      session: all,
      sprint: {
        table: ['SELECT'],
        INSERT: ['created_by', 'end_date', 'goal', 'name', 'number', 'project_id', 'start_date'],
        UPDATE: ['end_date', 'ended_at', 'goal', 'name', 'start_date', 'version'],
      },
      status: {
        table: ['INSERT', 'SELECT'],
        UPDATE: ['category', 'color', 'name', 'position', 'resolutions', 'retired_at'],
      },
      user: ['INSERT', 'SELECT', 'UPDATE'],
      verification: all,
      workflow_transition: { table: ['DELETE', 'INSERT', 'SELECT'], UPDATE: ['name'] },
    });
  });
});

// Release planning's triggers (release planning design, "What changes in existing code"): the facts hold when the service is bypassed, for the application role and the migrator alike.
describe('the release triggers', () => {
  const as = (statement: ReturnType<typeof sql>, url = TEST_APP_URL) => rows(statement, url);
  let ids: { project: string; planned: string; open: string; shipped: string; issues: string[] };

  beforeAll(async () => {
    await freshDatabase();
    const [org] = await rows(
      sql<{ id: string }>`insert into organisation (name) values ('Dispatch') returning id`,
    );
    const [anna] = await rows(
      sql<{
        id: string;
      }>`insert into "user" (name, email, email_verified) values ('Anna K.', 'anna@example.com', true) returning id`,
    );
    const [project] = await rows(
      sql<{
        id: string;
      }>`insert into project (org_id, key, name, created_by) values (${org!.id}, 'DSP', 'Dispatch', ${anna!.id}) returning id`,
    );
    const [type] = await rows(
      sql<{
        id: string;
      }>`insert into issue_type (project_id, name, icon, level, position) values (${project!.id}, 'Task', 'task', 'standard', 0) returning id`,
    );
    const [status] = await rows(
      sql<{
        id: string;
      }>`insert into status (project_id, name, category, color, position) values (${project!.id}, 'To do', 'todo', 'st-todo', 0) returning id`,
    );
    const issues: string[] = [];
    for (const n of [1, 2, 3, 4])
      issues.push(
        (
          await rows(
            sql<{
              id: string;
            }>`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${project!.id}, ${n}, ${type!.id}, ${status!.id}, ${`Issue ${n}`}, ${anna!.id}, ${`a${n}`}) returning id`,
          )
        )[0]!.id,
      );
    const release = async (name: string) =>
      (
        await rows(
          sql<{
            id: string;
          }>`insert into code_release (project_id, name) values (${project!.id}, ${name}) returning id`,
        )
      )[0]!.id;
    ids = {
      project: project!.id,
      shipped: await release('2.4'),
      open: await release('2.5'),
      planned: await release('2.6'),
      issues,
    };
    // Rows written while each release was planned (as Ship or Cut writes them), then cut: a cut is never taken back.
    await rows(
      sql`insert into code_release_issue (release_id, issue_id, added) values (${ids.shipped}, ${issues[0]}, 'cut'), (${ids.open}, ${issues[1]}, 'cut')`,
    );
    await rows(
      sql`update code_release set cut_at = now(), shipped_at = now() where id = ${ids.shipped}`,
    );
    await rows(sql`update code_release set cut_at = now() where id = ${ids.open}`);
  });

  it('refuses a delete from a shipped release, and a move out of an open one', async () => {
    await expect(
      as(sql`delete from code_release_issue where issue_id = ${ids.issues[0]}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await expect(
      rows(sql`delete from code_release_issue where issue_id = ${ids.issues[0]}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await expect(
      as(
        sql`update code_release_issue set release_id = ${ids.planned}::uuid where issue_id = ${ids.issues[1]}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
  });

  it('refuses a relabelled row in an open or shipped release, so it cannot then leave as a Move', async () => {
    await expect(
      as(
        sql`update code_release_issue set added = 'moved', from_release_id = ${ids.planned}::uuid where issue_id = ${ids.issues[0]}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await expect(
      as(
        sql`update code_release_issue set release_id = ${ids.planned}::uuid where issue_id = ${ids.issues[0]}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await expect(
      as(
        sql`update code_release_issue set added_at = now(), epic_id = null where issue_id = ${ids.issues[1]}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
  });

  it('refuses an insert into a shipped release unless moved, and into an open one unless after or moved', async () => {
    await expect(
      as(
        sql`insert into code_release_issue (release_id, issue_id, added) values (${ids.shipped}, ${ids.issues[2]}, 'planned')`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await expect(
      as(
        sql`insert into code_release_issue (release_id, issue_id, added) values (${ids.open}, ${ids.issues[2]}, 'cut')`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_issue_fact' });
    await as(
      sql`insert into code_release_issue (release_id, issue_id, added) values (${ids.open}, ${ids.issues[2]}, 'after')`,
    );
    // A Move into the shipped release, and its Undo back where it came from: the one exemption.
    await as(
      sql`insert into code_release_issue (release_id, issue_id, added) values (${ids.planned}, ${ids.issues[3]}, 'planned')`,
    );
    await as(
      sql`update code_release_issue set release_id = ${ids.shipped}::uuid, added = 'moved', from_release_id = ${ids.planned}::uuid where issue_id = ${ids.issues[3]}::uuid`,
    );
    await as(
      sql`update code_release_issue set release_id = ${ids.planned}::uuid, added = 'planned', from_release_id = null where issue_id = ${ids.issues[3]}::uuid`,
    );
  });

  it('keeps a cut release’s name and target, and a planned row bare', async () => {
    await expect(
      as(sql`update code_release set name = '9.9' where id = ${ids.shipped}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    await expect(
      as(
        sql`update code_release set target_date = '2026-12-11', target_set_at = now() where id = ${ids.open}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    // Cut stays cut and shipped stays shipped, so a shipped release cannot be emptied and renamed.
    await expect(
      as(
        sql`update code_release set cut_at = null, cut_by = null, shipped_at = null where id = ${ids.shipped}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    await expect(
      as(
        sql`update code_release set shipped_at = now() + interval '1 day' where id = ${ids.shipped}::uuid`,
      ),
    ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    await expect(
      rows(sql`update code_release set cut_at = null where id = ${ids.open}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_cut_kept' });
    await as(sql`update code_release set name = '2.7' where id = ${ids.planned}::uuid`);
    await expect(
      rows(sql`update code_release set shipped_at = now() where id = ${ids.planned}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_planned_bare' });
    await expect(
      rows(sql`update code_release set target_date = '2026-12-11' where id = ${ids.planned}::uuid`),
    ).rejects.toMatchObject({ constraint: 'code_release_target' });
  });
});
