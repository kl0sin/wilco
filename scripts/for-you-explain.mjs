// For you's EXPLAIN (plan task 1.6), run once by hand against a throwaway database, never in CI. It migrates the database, seeds the design's instance (300 people, 40 projects, 300,000 issues, 6,000,000 events, 400,000 comments; one person involved in 4,000 issues, their look three days old), then sends the exact SQL of ForYouService's read and probe, ten times warm each, and prints the plans and the 95th percentile against the targets (read 80 ms, probe 30 ms).
//
//   pnpm --filter @wilco/api run build
//   EXPLAIN_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/<throwaway> node scripts/for-you-explain.mjs [--seed]
//
// The database must be empty or already seeded by this script. The seed turns issue_event's stamp trigger off while it writes, so history can lie in the past without being imported (imported rows reach no one), and on again after.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../apps/api/', import.meta.url));
const require = createRequire(`${api}package.json`);
const pg = require('pg');
const { migrateToLatest } = await import(`${api}dist/db/migrate.js`);
const { createDb } = await import(`${api}dist/db/create-db.js`);
const { defineAbilityFor } = await import(`${api}dist/access/ability.js`);
const { ForYouService, FOR_YOU_HORIZON_SECONDS } = await import(
  `${api}dist/for-you/for-you.service.js`
);

const url = process.env.EXPLAIN_DATABASE_URL;
if (!url || /\/(wilco|wilco_test|wilco_e2e[a-z_]*)$/.test(url))
  throw new Error('Set EXPLAIN_DATABASE_URL to a throwaway database of your own.');

const client = new pg.Client({ connectionString: url });
await client.connect();
const q = (text, values) => client.query(text, values);

const SEED = [
  `alter table issue_event disable trigger issue_event_stamp`,
  `alter table issue_event disable trigger issue_event_link_issue`,
  // The migrations made the organisation.
  `insert into "user" (name, email) select 'Person ' || g, 'person' || g || '@example.com' from generate_series(1, 300) g`,
  `insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
     select o.id, 'user', u.id, 'organisation', o.id, case when u.email = 'person1@example.com' then 'Owner' else 'Member' end
     from "user" u cross join organisation o`,
  // 39 delivery projects, read by everyone but four private ones the person holds no binding in, and the Ideas board.
  `insert into project (org_id, key, name, created_by, visibility, kind)
     select o.id, case when g = 40 then 'IDEA' else 'P' || g end, 'Project ' || g, (select id from "user" where email = 'person1@example.com'),
       case when g % 10 = 3 then 'private' else 'organisation' end, case when g = 40 then 'ideas' else 'delivery' end
     from generate_series(1, 40) g cross join organisation o`,
  `insert into issue_type (project_id, name, icon, level, position)
     select p.id, t.name, t.icon, t.level, t.position from project p
     cross join (values ('Task', 'task', 'standard', 0), ('Epic', 'epic', 'epic', 1)) t(name, icon, level, position)`,
  `insert into status (project_id, name, category, position, color)
     select p.id, s.name, s.category, s.position, s.color from project p
     cross join (values ('To do', 'todo', 0, 'st-todo'), ('In progress', 'in_progress', 1, 'st-progress'), ('Done', 'done', 2, 'st-done')) s(name, category, position, color)`,
  `create table explain_people as select id, row_number() over (order by email) as n from "user"`,
  `create table explain_projects as select id, row_number() over (order by key) as n from project`,
  // 7,500 issues a project; a third done, resolved over two years.
  `insert into issue (project_id, number, type_id, status_id, title, reporter_id, assignee_id, rank, resolved_at, created_at)
     select p.id, g, t.id, s.id, 'Issue ' || g, r.id, a.id, 'a' || lpad(g::text, 7, '0'),
       case when s.category = 'done' then now() - (g % 730) * interval '1 day' end, now() - interval '800 days'
     from explain_projects pp join project p on p.id = pp.id
     cross join generate_series(1, 7500) g
     join issue_type t on t.project_id = p.id and t.position = 0
     join status s on s.project_id = p.id and s.position = g % 3
     join explain_people r on r.n = 1 + (g * 7 + pp.n * 13) % 300
     left join explain_people a on a.n = 1 + (g * 11 + pp.n) % 300 and g % 4 <> 0`,
  `create table explain_issues as select id, project_id, row_number() over (order by id) as n from issue`,
  // The person (Person 42): assigned 1,000 issues (a third of them open), reporter of 1,000, writer on 1,000, and assignee or reporter of about 1,700 more by the random draw: about 4,000 in all.
  `update issue set assignee_id = (select id from "user" where email = 'person42@example.com')
     where id in (select id from explain_issues where n % 300 = 1)`,
  `update issue set reporter_id = (select id from "user" where email = 'person42@example.com')
     where id in (select id from explain_issues where n % 300 = 2)`,
  `insert into issue_comment (issue_id, project_id, author_id, body)
     select i.id, i.project_id, case when g % 400 = 0 then (select id from "user" where email = 'person42@example.com') else u.id end, 'Comment ' || g
     from generate_series(1::bigint, 400000) g
     join explain_issues i on i.n = 1 + (g * 37) % 300000
     join explain_people u on u.n = 1 + g % 300`,
  // Twenty events an issue, spread over two years: moves, field changes, assignments (some to the person), comments, reorders, and about one creation an issue (5 in 100 events).
  `insert into issue_event (issue_id, project_id, occurred_at, recorded_at, actor_id, actor_kind, via, credential_kind, request_id, kind, field_key, old_value, new_value, old_display, new_display, comment_id)
     select i.id, i.project_id, at, at, u.id, 'user', 'web', 'session', gen_random_uuid(),
       case when k < 30 then 'transitioned' when k < 95 then 'field_changed' else 'created' end,
       case when k < 30 then 'status' when k < 70 then 'priority' when k < 80 then 'assignee' when k < 85 then 'rank' when k < 95 then 'title' end,
       case when k between 70 and 79 then to_jsonb(o.id::text) when k < 70 and k >= 30 then to_jsonb('medium'::text) end,
       case when k < 30 then to_jsonb(s.id::text) when k between 70 and 79 then to_jsonb(case when g % 97 = 0 then (select id from "user" where email = 'person42@example.com') else a.id end::text) when k < 70 then to_jsonb('high'::text) end,
       case when k between 30 and 69 then 'Medium' end,
       case when k < 30 then s.name when k between 30 and 69 then 'High' end,
       null
     from (select g, (g * 7919) % 100 as k, now() - ((g * 104729) % 63072000) * interval '1 second' as at from generate_series(1::bigint, 5600000) g) e
     join explain_issues i on i.n = 1 + e.g % 300000
     join explain_people u on u.n = 1 + (e.g * 3) % 300
     join explain_people a on a.n = 1 + (e.g * 5) % 300
     join explain_people o on o.n = 1 + (e.g * 17) % 300
     join status s on s.project_id = i.project_id and s.position = e.g % 3`,
  `insert into issue_event (issue_id, project_id, occurred_at, recorded_at, actor_id, actor_kind, via, credential_kind, request_id, kind, comment_id)
     select c.issue_id, c.project_id, at, at, c.author_id, 'user', 'web', 'session', gen_random_uuid(), 'commented', c.id
     from (select *, now() - ((row_number() over (order by id) * 104729) % 63072000) * interval '1 second' as at from issue_comment) c`,
  // A few blockers of the person's open work, and the ideas they own delivered by work elsewhere.
  `insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
     select 'blocks', b.id, i.id, i.reporter_id from issue i
     join explain_issues ei on ei.id = i.id
     join explain_issues b on b.n = 1 + (ei.n * 13) % 300000
     where i.assignee_id = (select id from "user" where email = 'person42@example.com') and i.resolved_at is null and ei.n % 7 = 0`,
  `insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
     select 'delivers', w.id, i.id, i.reporter_id from issue i
     join project p on p.id = i.project_id and p.kind = 'ideas'
     join explain_issues ei on ei.id = i.id
     join explain_issues w on w.n = 1 + (ei.n * 31) % 300000 and w.project_id <> p.id
     where i.assignee_id = (select id from "user" where email = 'person42@example.com')`,
  `alter table issue_event enable trigger issue_event_stamp`,
  `alter table issue_event enable trigger issue_event_link_issue`,
  `drop table explain_people, explain_projects, explain_issues`,
  `insert into for_you_look (user_id, seen_at) select id, now() - interval '3 days' from "user" where email = 'person42@example.com'`,
];

if (process.argv.includes('--seed')) {
  await migrateToLatest(url);
  for (const statement of SEED) {
    const started = Date.now();
    await q(statement);
    console.log(
      `${((Date.now() - started) / 1000).toFixed(1)} s  ${statement.slice(0, 70).replace(/\s+/g, ' ')}`,
    );
  }
  await q('vacuum analyze');
}

const counts = (
  await q(`select (select count(*) from "user") as people, (select count(*) from project) as projects,
    (select count(*) from issue) as issues, (select count(*) from issue_event) as events, (select count(*) from issue_comment) as comments`)
).rows[0];
console.log('Instance:', counts);
const person = (await q(`select id from "user" where email = 'person42@example.com'`)).rows[0].id;
const org = (await q('select id from organisation')).rows[0].id;
const involved = (
  await q(
    `select count(*) as n from (select id from issue where assignee_id = $1 or reporter_id = $1 union select issue_id from issue_comment where author_id = $1) x`,
    [person],
  )
).rows[0].n;
console.log(`The person is involved in ${involved} issues.`);

// The exact SQL the service sends, caught on its way to the pool.
const bindings = [{ scopeType: 'organisation', scopeId: org, role: 'Member' }];
const caller = {
  userId: person,
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000b1',
  clientName: null,
};
const access = { caller, bindings, ability: defineAbilityFor(caller, bindings) };
const db = createDb(url);
const service = new ForYouService(db, { horizonSeconds: FOR_YOU_HORIZON_SECONDS });
async function caught(work) {
  const sent = [];
  const original = pg.Client.prototype.query;
  pg.Client.prototype.query = function (text, values, ...rest) {
    if (typeof text === 'string' && text.includes('with vis as')) sent.push({ text, values });
    return original.call(this, text, values, ...rest);
  };
  try {
    const result = await work();
    return { result, sent };
  } finally {
    pg.Client.prototype.query = original;
  }
}

const p95 = (times) => [...times].sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1];
async function measure(name, work, target) {
  const { result, sent } = await caught(work);
  const [query] = sent;
  for (let n = 0; n < 3; n++) await work();
  const times = [];
  let plan = '';
  // The timed runs read no clock per node (timing off): with thousands of loops, timing each node costs more than the nodes. The plan printed is one more run with the nodes timed.
  for (let n = 0; n <= 10; n++) {
    await q('begin isolation level repeatable read read only');
    // As the service's transaction does.
    await q('set local jit = off');
    const options = n < 10 ? 'analyze, buffers, timing off' : 'analyze, buffers';
    const rows = (await q(`explain (${options}) ${query.text}`, query.values)).rows;
    await q('commit');
    plan = rows.map((row) => row['QUERY PLAN']).join('\n');
    if (n < 10) times.push(Number(/Execution Time: ([\d.]+) ms/.exec(plan)?.[1]));
  }
  const seq = plan.match(/Seq Scan on (issue_event|issue_comment|issue)\b[^\n]*/g) ?? [];
  console.log(`\n=== ${name}\n${plan}`);
  console.log(
    `\n${name}: p95 ${p95(times).toFixed(1)} ms (target ${target} ms), times ${times.map((t) => t.toFixed(1)).join(' ')}; sequential scans of issue_event, issue_comment or issue: ${seq.length ? seq.join('; ') : 'none'}`,
  );
  return result;
}

await q(`delete from issue_seen where user_id = $1`, [person]);
const read = await measure('read', () => service.read(access, {}), 80);
console.log(
  `The read answered ${read.needs.length} rows under Needs you and ${read.follow.length} under On what you follow (older: ${JSON.stringify(read.older)}).`,
);
const yes = await measure('probe, yes', () => service.isNew(access), 30);
// Every issue the person is involved in, opened now: nothing is new, so the probe runs both drives to their end.
await q(
  `insert into issue_seen (user_id, issue_id, seen_at)
   select $1, id, now() from issue where assignee_id = $1 or reporter_id = $1
   union select $1, issue_id, now() from issue_comment where author_id = $1
   union select $1, l.to_issue_id, now() from issue_link l join issue i on i.id = l.to_issue_id where i.assignee_id = $1 or i.reporter_id = $1
   union select $1, (e.issue_id), now() from issue_event e where e.field_key = 'assignee' and (e.old_value #>> '{}' = $1::text or e.new_value #>> '{}' = $1::text)
   on conflict (user_id, issue_id) do update set seen_at = excluded.seen_at`,
  [person],
);
const no = await measure('probe, no', () => service.isNew(access), 30);
console.log(`\nThe probe answered ${yes} before the opens and ${no} after.`);
await q(`delete from issue_seen where user_id = $1`, [person]);
await db.destroy();
await client.end();
