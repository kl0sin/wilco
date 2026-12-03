import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Release planning (design 2026-12-03-wilco-release-planning, "The data model", "The migration"): the next release is a stored row, planned (`cut_at` null) until Ship or Cut sets its cut columns, with a target; issues join it by plan or by fact, and how each came in is kept; a person's take-out sticks (`code_release_exclusion`); code only suggests a move (`code_release_suggestion`). Two triggers keep the facts when the service is bypassed: an open or shipped release's issues stay as they came in, and a cut release stays cut and keeps its name and target. Every delivery project gets its next row here.
// Its own copy of the name rule (releases.service.ts's `nextReleaseName`), so the migration stays as it ran.
function nextName(newest: string | undefined): string {
  const m = newest === undefined ? null : /^(\d+)(?:\.(\d+))?/.exec(newest);
  return m === null ? '1.0' : `${m[1]}.${Number(m[2] ?? 0) + 1}`;
}

export function releasePlanning(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // 1. The release: planned while `cut_at` is null; created in order (clock time, so a plan that waited on the project's lock sorts after the one before it).
        sql`
          alter table code_release
            alter column cut_at drop default,
            alter column cut_at drop not null,
            add column target_date date,
            add column target_set_at timestamptz,
            add column created_at timestamptz,
            add column created_by uuid references "user"(id)
        `,
        sql`update code_release set created_at = cut_at`,
        sql`
          alter table code_release
            alter column created_at set default clock_timestamp(),
            alter column created_at set not null,
            add constraint code_release_target check ((target_date is null) = (target_set_at is null)),
            add constraint code_release_planned_bare check (
              cut_at is not null or (cut_from_id is null and ships_to_id is null and from_sha is null
                and to_sha is null and to_branch is null and shipped_at is null and cut_by is null)
            )
        `,
        // Open means cut and not shipped; a planned row is neither.
        sql`drop index code_release_open`,
        sql`create unique index code_release_open on code_release (project_id) where cut_at is not null and shipped_at is null`,
        sql`create index code_release_planned on code_release (project_id, created_at, id) where cut_at is null`,
        // 2. How an issue is in a release.
        sql`
          alter table code_release_issue
            drop constraint code_release_issue_added_check,
            add constraint code_release_issue_added_check check (added in ('planned', 'cut', 'after', 'moved', 'carried')),
            add column added_by uuid references "user"(id),
            add column from_release_id uuid references code_release(id),
            add column epic_id uuid references issue(id)
        `,
        // 3. A person's take-out, so the issue does not join again by fact.
        sql`
          create table code_release_exclusion (
            issue_id uuid primary key references issue(id),
            excluded_by uuid references "user"(id),
            excluded_at timestamptz not null default now()
          )
        `,
        sql`
          create table code_release_suggestion (
            id uuid primary key default gen_random_uuid(),
            issue_id uuid not null references issue(id),
            to_release_id uuid not null references code_release(id),
            strength text not null check (strength in ('strong', 'weak')),
            evidence jsonb not null,
            first_seen_at timestamptz not null default now(),
            answer text check (answer in ('move', 'keep')),
            answered_by uuid references "user"(id),
            answered_at timestamptz,
            answered_via text check (answered_via in ('session', 'token')),
            answered_client text check (char_length(answered_client) between 1 and 100),
            unique (issue_id, to_release_id),
            check ((answer is null) = (answered_at is null) and (answer is null) = (answered_via is null))
          )
        `,
        sql`create index code_release_suggestion_release on code_release_suggestion (to_release_id)`,
        // The facts hold without the service: an open or shipped release keeps its issues as they came in (but the Undo of a Move, back to where it came from), takes only `after` (open) or `moved` rows; a cut release stays cut (a shipped one shipped) and keeps its name and target.
        sql`
          create function code_release_issue_fact() returns trigger language plpgsql as $$
          declare
            was text;
            now_in text;
          begin
            if tg_op in ('UPDATE', 'DELETE') then
              select case when shipped_at is not null then 'shipped' when cut_at is not null then 'open' else 'planned' end
                into was from code_release where id = old.release_id;
            end if;
            if tg_op in ('INSERT', 'UPDATE') then
              select case when shipped_at is not null then 'shipped' when cut_at is not null then 'open' else 'planned' end
                into now_in from code_release where id = new.release_id;
            end if;
            if tg_op = 'DELETE' then
              if was <> 'planned' then
                raise exception 'An open or shipped release keeps its issues.'
                  using errcode = 'check_violation', constraint = 'code_release_issue_fact';
              end if;
              return old;
            end if;
            if tg_op = 'UPDATE' and new.release_id is distinct from old.release_id and was <> 'planned'
              and not (old.added = 'moved' and new.release_id = old.from_release_id) then
              raise exception 'An open or shipped release keeps its issues.'
                using errcode = 'check_violation', constraint = 'code_release_issue_fact';
            end if;
            -- Kept as it came in: a row relabelled in place could then leave as an Undo of a Move.
            if tg_op = 'UPDATE' and new.release_id = old.release_id and was <> 'planned' and new is distinct from old then
              raise exception 'An open or shipped release keeps its issues as they came in.'
                using errcode = 'check_violation', constraint = 'code_release_issue_fact';
            end if;
            if tg_op = 'INSERT' or new.release_id is distinct from old.release_id then
              if (now_in = 'shipped' and new.added <> 'moved') or (now_in = 'open' and new.added not in ('after', 'moved')) then
                raise exception 'An issue joins an open or shipped release only by fact or a Move.'
                  using errcode = 'check_violation', constraint = 'code_release_issue_fact';
              end if;
            end if;
            return new;
          end $$
        `,
        sql`create trigger code_release_issue_fact before insert or update or delete on code_release_issue for each row execute function code_release_issue_fact()`,
        sql`
          create function code_release_cut_kept() returns trigger language plpgsql as $$
          begin
            if old.cut_at is not null and (new.name, new.target_date, new.target_set_at, new.cut_at) is distinct from (old.name, old.target_date, old.target_set_at, old.cut_at) then
              raise exception 'A cut release stays cut and keeps its name and target.'
                using errcode = 'check_violation', constraint = 'code_release_cut_kept';
            end if;
            if old.shipped_at is not null and new.shipped_at is distinct from old.shipped_at then
              raise exception 'A shipped release stays shipped.'
                using errcode = 'check_violation', constraint = 'code_release_cut_kept';
            end if;
            return new;
          end $$
        `,
        sql`create trigger code_release_cut_kept before update on code_release for each row execute function code_release_cut_kept()`,
        // Grants: a release is inserted planned only, and cut, shipped, renamed and re-targeted by update; its issues move between releases and leave a planned one.
        sql`revoke insert (cut_from_id, ships_to_id, from_sha, to_sha, to_branch, cut_by) on code_release from ${app}`,
        sql`grant insert (target_date, target_set_at, created_by) on code_release to ${app}`,
        sql`grant update (name, target_date, target_set_at, cut_at, cut_by, cut_from_id, ships_to_id, from_sha) on code_release to ${app}`,
        sql`grant insert (added_by, added_at, from_release_id, epic_id) on code_release_issue to ${app}`,
        sql`grant update (release_id, added, added_by, added_at, from_release_id, epic_id) on code_release_issue to ${app}`,
        sql`grant delete on code_release_issue to ${app}`,
        // The default privileges (0001) granted every write on the new tables: named columns only.
        sql`revoke insert, update, delete, truncate on code_release_exclusion, code_release_suggestion from ${app}`,
        sql`grant insert (issue_id, excluded_by, excluded_at) on code_release_exclusion to ${app}`,
        sql`grant delete on code_release_exclusion to ${app}`,
        sql`grant insert (issue_id, to_release_id, strength, evidence) on code_release_suggestion to ${app}`,
        sql`grant update (strength, evidence, first_seen_at, answer, answered_by, answered_at, answered_via, answered_client) on code_release_suggestion to ${app}`,
        sql`grant delete on code_release_suggestion to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);

      // 4. One planned next row for every delivery project that has none, named by the rule from its newest release (taken names skipped), no target, made by wilco.
      const { rows: projects } = await sql<{ id: string; newest: string | null; names: string[] }>`
        select p.id,
          (select r.name from code_release r where r.project_id = p.id order by r.cut_at desc nulls last, r.id desc limit 1) as newest,
          coalesce((select array_agg(r.name) from code_release r where r.project_id = p.id), '{}') as names
        from project p
        where p.kind = 'delivery'
          and not exists (select 1 from code_release r where r.project_id = p.id and r.cut_at is null)`.execute(
        db,
      );
      for (const project of projects) {
        const taken = new Set(project.names);
        let name = nextName(project.newest ?? undefined);
        while (taken.has(name)) name = nextName(name);
        await sql`insert into code_release (project_id, name) values (${project.id}, ${name})`.execute(
          db,
        );
      }
    },
  };
}
