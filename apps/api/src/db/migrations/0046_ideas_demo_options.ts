import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// An Ideas board made on 0.1.0 got its template's demo options in Area and Customer segments; the template has started them empty since 0.1.1 (minors list, "Ideas boards made on 0.1.0"). Each of those options goes from a field that has the role on an Ideas board, found by the role whatever the field is called now, when its label and colour are still the demo's (every demo option was `st-todo`; a rename or a recolour is audited with no option id, decision 26), no issue holds it or ever held it (deleted ones and history included), no person added, retired or restored it (the audit's `optionIds`), no saved view names it (removed ones included: a view's query holds `f-<field>=<option>`), and no board gives it a role (`option_roles`). Nothing else stores an option's id: board views name fields, rules set statuses, fields have no defaults. Every other option stays, in its order; a field that changes gets a new version. Options are org fields' (decision 19), so every issue counts, not only ideas. No grant changes.
export function ideasDemoOptions(_appRole: string): Migration {
  return {
    async up(db) {
      await sql`
        with demo(role, label) as (
          values ('area', 'Driver app'), ('area', 'Customer portal'), ('area', 'Planning'), ('area', 'Billing'), ('area', 'Depot'),
            ('segments', 'Parcel carriers'), ('segments', 'Grocery'), ('segments', 'Retail'), ('segments', 'Pharma')
        ),
        gone as (
          select f.id as field_id, o->>'id' as option_id
          from custom_field f
          join (select distinct s.field_id, s.role from custom_field_project s join project p on p.id = s.project_id
                where p.kind = 'ideas' and s.role in ('area', 'segments')) r on r.field_id = f.id
          cross join jsonb_array_elements(f.options) o
          join demo d on d.role = r.role and d.label = o->>'label'
          where o->>'color' = 'st-todo'
            and not exists (select 1 from issue i where i.custom_values -> f.id::text @> to_jsonb(o->>'id'))
            and not exists (select 1 from issue_event e where e.field_key = f.id::text
              and (e.old_value @> to_jsonb(o->>'id') or e.new_value @> to_jsonb(o->>'id')))
            and not exists (select 1 from audit_log a where a.target_id = f.id and a.action = 'custom_field_changed'
              and a.details->'optionIds' ? (o->>'id'))
            and not exists (select 1 from project_view v where strpos(v.query, o->>'id') > 0)
            and not exists (select 1 from custom_field_project s where s.field_id = f.id and s.option_roles ? (o->>'id'))
        )
        update custom_field f set
          options = (
            select coalesce(jsonb_agg(o order by n), '[]'::jsonb) from jsonb_array_elements(f.options) with ordinality t(o, n)
            where o->>'id' not in (select g.option_id from gone g where g.field_id = f.id)
          ),
          version = f.version + 1
        where f.id in (select field_id from gone)`.execute(db);
    },
  };
}
