import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Links between issues (links design, "Data"). Three stored kinds read as five wordings: the wording is derived from the row and the end it is read from, never stored. No project_id: a link's projects are its issues', joined at every read.
export function issueLinks(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // `created_by` and `created_at` say who linked it and when, `removed_by` and `removed_at` who removed it and when; the channel, credential and client are on the link's history events, not here. Nothing is hard-deleted: a remove stamps the row.
        sql`
          create table issue_link (
            id uuid primary key default uuidv7(),
            kind text not null check (kind in ('blocks', 'duplicates', 'relates')),
            from_issue_id uuid not null references issue(id),
            to_issue_id uuid not null references issue(id),
            created_by uuid not null references "user"(id),
            created_at timestamptz not null default now(),
            removed_at timestamptz,
            removed_by uuid references "user"(id),
            check (from_issue_id <> to_issue_id),
            check ((removed_at is null) = (removed_by is null))
          )
        `,
        // One live link between two issues, whatever its kind and direction: no pair twice, no symmetric relates stored both ways, no direct loop of blocks even from two requests at once.
        sql`
          create unique index issue_link_pair on issue_link
            (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null
        `,
        // An issue's links from either end, and the board's blockers by the blocked issue. Issues are never hard-deleted, so the foreign keys need no index of their own.
        sql`create index issue_link_from on issue_link (from_issue_id) where removed_at is null`,
        sql`create index issue_link_to on issue_link (to_issue_id) where removed_at is null`,
        // What a link is never changes, and a removed link is final (Undo links anew); this holds for the owner role too. It looks nothing up in public, so nothing placed there can stand in for it.
        sql`
          create function reject_link_change() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            raise exception 'A link''s kind and ends never change, and a removed link cannot be changed.';
          end $$
        `,
        sql`
          create trigger issue_link_fixed before update on issue_link
            for each row when (
              old.removed_at is not null
              or (new.kind, new.from_issue_id, new.to_issue_id, new.created_by, new.created_at)
                 is distinct from (old.kind, old.from_issue_id, old.to_issue_id, old.created_by, old.created_at)
            ) execute function reject_link_change()
        `,
        // The link an event is about. Added in place, not `not valid`: the migrator runs every pending migration in one transaction, so a later validate would hold the same lock to the same commit. No existing row has a link kind.
        sql`alter table issue_event add column link_id uuid references issue_link(id)`,
        sql`
          alter table issue_event add constraint issue_event_link_kind
            check ((kind in ('link_added', 'link_removed')) = (link_id is not null))
        `,
        sql`create index issue_event_link on issue_event (link_id) where link_id is not null`,
        // A link event is written on one of the link's two issues, never a third: a composite key cannot say "either end", so a trigger does, for link events only.
        sql`
          create function check_link_event_issue() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            if not exists (select from public.issue_link l where l.id = new.link_id
                           and new.issue_id in (l.from_issue_id, l.to_issue_id)) then
              raise exception 'A link event belongs to one of the link''s issues.';
            end if;
            return new;
          end $$
        `,
        sql`
          create trigger issue_event_link_issue before insert on issue_event
            for each row when (new.link_id is not null) execute function check_link_event_issue()
        `,
        // The default privileges (0001) granted select, insert, update and delete; truncate is revoked too, though never granted, so the statement says the whole rule. The role writes a link through named columns (created_at is the database's clock), removes it through two others, and never hard-deletes one or changes its kind, ends or creator.
        sql`revoke insert, update, delete, truncate on issue_link from ${app}`,
        sql`grant insert (id, kind, from_issue_id, to_issue_id, created_by) on issue_link to ${app}`,
        sql`grant update (removed_at, removed_by) on issue_link to ${app}`,
        // History stays insert-only (0003's trigger and grants); the role may name the link of an event it writes.
        sql`grant insert (link_id) on issue_event to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
