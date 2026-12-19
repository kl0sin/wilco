import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Customer Service (design 2026-12-16-wilco-customer-service, "Data"): customer companies and their people, which projects each company may use, a project's Customer Service settings and targets, the requests raised through the portal, a comment's visibility, a customer's files, and mail sent through an outbox.
export function customerService(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // A client of the organisation; its people see every request of the company. `next_request_number` is the per-company counter (no team numbering reaches a customer), taken under a row lock.
        sql`
          create table customer_company (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            name text not null check (length(btrim(name)) between 1 and 100),
            short_name text check (length(btrim(short_name)) between 1 and 24),
            email_domain text check (length(email_domain) between 1 and 253 and email_domain = lower(email_domain) and position('@' in email_domain) = 0),
            next_request_number integer not null default 1 check (next_request_number > 0),
            created_at timestamptz not null default now(),
            archived_at timestamptz
          )
        `,
        sql`create unique index customer_company_name on customer_company (org_id, lower(name)) where archived_at is null`,
        // A customer person: a user of kind customer in exactly one company. Removing deletes the row and disables the user, so their requests keep their name.
        sql`
          create table customer_person (
            user_id uuid primary key references "user"(id),
            company_id uuid not null references customer_company(id),
            added_by uuid not null references "user"(id),
            created_at timestamptz not null default now()
          )
        `,
        sql`create index customer_person_company on customer_person (company_id)`,
        // Which projects a company may ask about; the portal's allowlist starts here.
        sql`
          create table customer_company_project (
            company_id uuid not null references customer_company(id),
            project_id uuid not null references project(id),
            granted_by uuid not null references "user"(id),
            granted_at timestamptz not null default now(),
            primary key (company_id, project_id)
          )
        `,
        sql`create index customer_company_project_project on customer_company_project (project_id)`,
        // A project's Customer Service: off by default, its information for customers, and its response targets (minutes; a day is one working day in working hours, null working hours is around the clock).
        sql`
          create table project_service (
            project_id uuid primary key references project(id),
            enabled boolean not null default false,
            public_name text check (length(btrim(public_name)) between 1 and 100),
            info text not null default '' check (length(info) <= 4000),
            support_hours text not null default '' check (length(support_hours) <= 200),
            contact text not null default '' check (length(contact) <= 200),
            link text check (length(link) between 1 and 2048),
            first_reply_target_minutes integer check (first_reply_target_minutes > 0),
            solve_target_minutes integer check (solve_target_minutes > 0),
            working_hours jsonb,
            time_zone text,
            version integer not null default 1 check (version > 0)
          )
        `,
        // Who hears about a project's requests: each follows every new request when it arrives.
        sql`
          create table project_service_watcher (
            project_id uuid not null references project(id),
            user_id uuid not null references "user"(id),
            added_by uuid not null references "user"(id),
            added_at timestamptz not null default now(),
            primary key (project_id, user_id)
          )
        `,
        // What a customer may ask for in a project, each mapped to an issue type the customer never sees.
        sql`
          create table service_request_kind (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            label text not null check (length(btrim(label)) between 1 and 60),
            description text not null default '' check (length(description) <= 160),
            issue_type_id uuid not null,
            position integer not null,
            foreign key (project_id, issue_type_id) references issue_type (project_id, id)
          )
        `,
        sql`create index service_request_kind_project on service_request_kind (project_id, position)`,
        // A request is an issue raised by a customer person of a company; a team issue has neither.
        sql`alter table issue add column requester_id uuid references "user"(id)`,
        sql`alter table issue add column customer_company_id uuid references customer_company(id)`,
        sql`alter table issue add constraint issue_requester check ((requester_id is null) = (customer_company_id is null))`,
        sql`create index issue_customer_company on issue (customer_company_id) where customer_company_id is not null`,
        sql`alter table issue drop constraint issue_created_via_check`,
        sql`alter table issue add constraint issue_created_via_check check (created_via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import', 'portal'))`,
        sql`alter table issue_event drop constraint issue_event_via_check`,
        sql`alter table issue_event add constraint issue_event_via_check check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import', 'portal'))`,
        sql`alter table issue_event drop constraint issue_event_kind_check`,
        sql`alter table issue_event add constraint issue_event_kind_check check (kind in ('created', 'field_changed', 'transitioned', 'commented', 'comment_edited', 'comment_deleted', 'link_added', 'link_removed', 'attachment_added', 'attachment_removed', 'moved_project', 'deleted', 'restored', 'request_late'))`,
        // A customer's sign-in and portal writes are audited through the same channel as their events.
        sql`alter table audit_log drop constraint audit_log_via_check`,
        sql`alter table audit_log add constraint audit_log_via_check check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import', 'portal'))`,
        // What the customer sent, kept as sent (the portal never reads the issue's title or description), its per-company number, and its clocks: due times fixed at arrival in the clock of that moment (`clock`), the minutes each target took once met, and which late entries were sent.
        sql`
          create table service_request (
            issue_id uuid primary key references issue(id),
            company_id uuid not null references customer_company(id),
            number integer not null check (number > 0),
            title text not null check (length(btrim(title)) between 1 and 255),
            message text not null check (length(message) <= 50000),
            created_at timestamptz not null default now(),
            waiting_since timestamptz,
            first_reply_due_at timestamptz,
            solve_due_at timestamptz,
            first_replied_at timestamptz,
            first_reply_minutes integer check (first_reply_minutes >= 0),
            solved_at timestamptz,
            solve_minutes integer check (solve_minutes >= 0),
            late_notified text[] not null default '{}',
            clock jsonb,
            follows_issue_id uuid references issue(id),
            unique (company_id, number)
          )
        `,
        // A team comment is an internal note unless written as a reply; a customer's comment is always public.
        sql`alter table issue_comment add column visibility text not null default 'internal' check (visibility in ('internal', 'public'))`,
        // The files a customer sent; the portal shows these and the files on a team reply, never one the team put in the description or on a note.
        sql`alter table attachment add column from_customer boolean not null default false`,
        // Mail waiting to be sent, one row per recipient, written in the transaction of what it tells. `next_attempt_at` null: given up.
        sql`
          create table mail_outbox (
            id uuid primary key default uuidv7(),
            "to" text not null,
            subject text not null,
            text text not null,
            html text not null,
            kind text not null check (kind in ('sign_in', 'welcome', 'replied', 'solved')),
            issue_id uuid references issue(id),
            attempts integer not null default 0,
            next_attempt_at timestamptz default now(),
            sent_at timestamptz,
            last_error text,
            created_at timestamptz not null default now()
          )
        `,
        sql`create index mail_outbox_due on mail_outbox (next_attempt_at) where sent_at is null`,
        // The default privileges (0001) granted select, insert, update and delete: the role keeps SELECT (and DELETE where a row is removed) and writes named columns only. A company is never deleted (archived); a person is removed by deleting their row; access, watchers and kinds are given and taken; a request's row is written once and then only its clocks move; a mail is sent, retried, emptied and pruned.
        sql`revoke insert, update, delete, truncate on customer_company, customer_person, customer_company_project, project_service, project_service_watcher, service_request_kind, service_request, mail_outbox from ${app}`,
        sql`grant insert (org_id, name, short_name, email_domain) on customer_company to ${app}`,
        sql`grant update (name, short_name, email_domain, next_request_number, archived_at) on customer_company to ${app}`,
        sql`grant insert (user_id, company_id, added_by) on customer_person to ${app}`,
        sql`grant update (company_id, added_by, created_at) on customer_person to ${app}`,
        sql`grant delete on customer_person to ${app}`,
        sql`grant insert (company_id, project_id, granted_by) on customer_company_project to ${app}`,
        sql`grant delete on customer_company_project to ${app}`,
        sql`grant insert (project_id, enabled, public_name, info, support_hours, contact, link, first_reply_target_minutes, solve_target_minutes, working_hours, time_zone) on project_service to ${app}`,
        sql`grant update (enabled, public_name, info, support_hours, contact, link, first_reply_target_minutes, solve_target_minutes, working_hours, time_zone, version) on project_service to ${app}`,
        sql`grant insert (project_id, user_id, added_by) on project_service_watcher to ${app}`,
        sql`grant delete on project_service_watcher to ${app}`,
        sql`grant insert (project_id, label, description, issue_type_id, position) on service_request_kind to ${app}`,
        sql`grant update (label, description, issue_type_id, position) on service_request_kind to ${app}`,
        sql`grant delete on service_request_kind to ${app}`,
        sql`grant insert (issue_id, company_id, number, title, message, waiting_since, first_reply_due_at, solve_due_at, clock, follows_issue_id) on service_request to ${app}`,
        sql`grant update (waiting_since, first_replied_at, first_reply_minutes, solved_at, solve_minutes, late_notified) on service_request to ${app}`,
        sql`grant insert ("to", subject, text, html, kind, issue_id) on mail_outbox to ${app}`,
        sql`grant update (attempts, next_attempt_at, sent_at, last_error, text, html) on mail_outbox to ${app}`,
        sql`grant delete on mail_outbox to ${app}`,
        sql`grant insert (visibility) on issue_comment to ${app}`,
        sql`grant insert (from_customer) on attachment to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
