// For you's EXPLAIN (plan task 1.6; the desk, 2026-12-21 For you home plan Task 1.5), run once by hand against a throwaway database, never in CI. It migrates the database, seeds the design's instance (300 people, 40 projects, 300,000 issues, 6,000,000 events, 400,000 comments; one person involved in 4,000 issues, their look three days old) and the person's desk (300 more open issues across 10 projects, a running sprint in each, three releases a project with targets and stored rows, a used repository with 50 linked open pull requests asking reviewers (until now pull requests 1 to 50 met only 8 of the desk's issues), 20 live requests with due times, 20 blocks) and background rows of other people's (blocks, releases, pull requests) so the planner meets tables of a real size, then runs ForYouService's read (for that person, and for Person 301 at the design's size: their only work is a second desk of 300 open issues like the first) and the probe ten times warm each and prints the 95th percentile of the whole call against the targets (read 110 ms: the For you design's 80 ms and the desk's 30 ms; probe 30 ms), and the plan and EXPLAIN 95th percentile of every statement each sends.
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
  // The desk: ten projects the person reads, each with a running sprint, 30 more open issues of theirs (two in three in the sprint), three releases with targets holding four in five of them by a stored row (the rest by fact), a repository they use with 50 open pull requests asking reviewers, a request desk with 20 live requests due, and 20 open blockers.
  `create table explain_desk as select id from project where key in ('P1', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11')`,
  `insert into sprint (project_id, number, name, start_date, end_date, created_by)
     select id, 1, 'Sprint 1', current_date - 3, current_date + 10, (select id from "user" where email = 'person1@example.com') from explain_desk`,
  // A second person at the design's size ("a few hundred for the heaviest"): Person 301, whose only work is a desk like the first person's (numbers 7531 to 7560).
  `insert into "user" (name, email) values ('Person 301', 'person301@example.com')`,
  `insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
     select o.id, 'user', u.id, 'organisation', o.id, 'Member' from "user" u cross join organisation o where u.email = 'person301@example.com'`,
  `insert into for_you_look (user_id, seen_at) select id, now() - interval '3 days' from "user" where email = 'person301@example.com'`,
  `insert into issue (project_id, number, type_id, status_id, title, reporter_id, assignee_id, rank, created_at, sprint_id)
     select d.id, 7500 + g, t.id, s.id, 'Desk issue ' || g, (select id from "user" where email = 'person1@example.com'),
       (select id from "user" where email = case when g <= 30 then 'person42@example.com' else 'person301@example.com' end),
       'b' || lpad(g::text, 7, '0'), now() - ((g - 1) % 30 + 1) * interval '1 hour',
       case when g % 3 <> 0 then sp.id end
     from explain_desk d cross join generate_series(1, 60) g
     join issue_type t on t.project_id = d.id and t.position = 0
     join status s on s.project_id = d.id and s.position = g % 2
     join sprint sp on sp.project_id = d.id`,
  `insert into code_release (project_id, name, target_date, target_set_at, created_by, created_at)
     select d.id, '2.' || r, current_date + r * 7, now(), (select id from "user" where email = 'person1@example.com'), now() - (4 - r) * interval '1 day'
     from explain_desk d cross join generate_series(1, 3) r`,
  `insert into code_release_issue (release_id, issue_id, added, added_by)
     select r.id, i.id, 'planned', (select id from "user" where email = 'person1@example.com') from issue i
     join explain_desk d on d.id = i.project_id
     join code_release r on r.project_id = i.project_id and r.name = '2.' || (1 + i.number % 3)
     where i.number > 7500 and i.number % 5 <> 0`,
  `insert into code_connection (org_id, account, api_url, app_id, client_id, client_secret, github_url, private_key, slug, webhook_secret)
     select id, 'depot-team', 'https://api.github.com', 1, 'Iv1.explain', '\\x00', 'https://github.com', '\\x00', 'wilco-explain', '\\x00' from organisation`,
  `insert into code_installation (account, connection_id, github_id) select 'depot-team', id, 1 from code_connection`,
  `insert into code_repository (full_name, github_id, installation_id, default_branch) select 'depot-team/depot', 1, id, 'main' from code_installation`,
  `insert into project_repository (project_id, repository_id) select d.id, r.id from explain_desk d cross join code_repository r`,
  `insert into code_pull_request (repository_id, number, title, state, head_branch, base_branch, author_login, opened_at, updated_at, url, requested_reviewers)
     select r.id, g, 'Pull request ' || g, 'open', 'feature/' || g, 'main', 'dev-' || g % 7, now() - g * interval '1 hour', now(), 'https://github.com/depot-team/depot/pull/' || g,
       jsonb_build_array('reviewer-' || g % 5, 'reviewer-' || (g + 1) % 5)
     from code_repository r cross join generate_series(1, 100) g`,
  `insert into code_issue_link (issue_id, pull_request_id, source)
     select i.id, pr.id, 'title' from (select i.id, i.number > 7530 as second,
       row_number() over (partition by i.number > 7530 order by i.project_id, i.number) as n from issue i
       join explain_desk d on d.id = i.project_id where i.number > 7500) i
     join code_pull_request pr on pr.number = i.n / 6 + case when i.second then 50 else 0 end where i.n % 6 = 0`,
  `insert into customer_company (org_id, name, short_name) select id, 'Northwind Logistics', 'Northwind' from organisation`,
  `insert into customer_company_project (company_id, project_id, granted_by)
     select c.id, d.id, (select id from "user" where email = 'person1@example.com') from customer_company c cross join explain_desk d`,
  `insert into project_service (project_id, enabled) select id, true from explain_desk`,
  `insert into service_request (issue_id, company_id, number, waiting_since, first_reply_due_at)
     select i.id, c.id, row_number() over (order by i.id), now(), now() + (i.number - 7500) * interval '1 hour'
     from issue i join explain_desk d on d.id = i.project_id cross join customer_company c where i.number in (7503, 7509, 7533, 7539)`,
  `insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
     select 'blocks', b.id, i.id, (select id from "user" where email = 'person1@example.com') from issue i
     join explain_desk d on d.id = i.project_id
     join issue b on b.project_id = i.project_id and b.number = (i.number - 7500) * 3 + 1
     where i.number in (7501, 7502, 7531, 7532)`,
  // Background, so the planner meets these tables at a real size: 30,000 blocks between other issues, two planned releases in each other delivery project holding 18,000 of their issues, and 3,000 more pull requests (a third closed) linked to other issues of the ten projects.
  `insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
     select 'blocks', a.id, b.id, a.reporter_id from issue a join issue b on b.project_id = a.project_id and b.number = a.number + 1
     where a.number % 10 = 0 and a.number < 7500 on conflict do nothing`,
  `insert into code_release (project_id, name, target_date, target_set_at, created_by)
     select p.id, '9.' || r, current_date + r * 10, now(), p.created_by from project p cross join generate_series(1, 2) r
     where p.kind = 'delivery' and p.id not in (select id from explain_desk)`,
  `insert into code_release_issue (release_id, issue_id, added, added_by)
     select r.id, i.id, 'planned', r.created_by from code_release r
     join issue i on i.project_id = r.project_id and i.number % 25 = case when r.name = '9.1' then 3 else 4 end
     where r.name like '9.%' and i.assignee_id is distinct from (select id from "user" where email = 'person42@example.com') and i.number <= 7500`,
  `insert into code_pull_request (repository_id, number, title, state, head_branch, base_branch, author_login, opened_at, updated_at, closed_at, url, requested_reviewers)
     select r.id, 1000 + g, 'Pull request ' || g, case when g % 3 = 0 then 'closed' else 'open' end, 'feature/other-' || g, 'main', 'dev-' || g % 7,
       now() - g * interval '1 hour', now(), case when g % 3 = 0 then now() end, 'https://github.com/depot-team/depot/pull/' || (1000 + g),
       case when g % 2 = 0 then jsonb_build_array('reviewer-' || g % 5) else '[]'::jsonb end
     from code_repository r cross join generate_series(1, 3000) g`,
  `insert into code_issue_link (issue_id, pull_request_id, source)
     select i.id, pr.id, 'title' from code_pull_request pr
     join (select id, row_number() over (order by id) - 1 as n from explain_desk) d on d.n = pr.number % 10
     join issue i on i.project_id = d.id and i.number = pr.number - 999
     where pr.number > 1000`,
  `drop table explain_desk`,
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
const idOf = async (email) =>
  (await q(`select id from "user" where email = $1`, [email])).rows[0].id;
const person = await idOf('person42@example.com');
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
const accessOf = (userId) => {
  const caller = {
    userId,
    credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
    via: 'web',
    ip: null,
    userAgent: null,
    requestId: '019aa0c0-0000-7000-8000-0000000000b1',
    clientName: null,
  };
  return { caller, bindings, ability: defineAbilityFor(caller, bindings) };
};
const access = accessOf(person);
const db = createDb(url);
const service = new ForYouService(db, { horizonSeconds: FOR_YOU_HORIZON_SECONDS });
// Every statement a call sends (not its transaction's begin, set or commit), caught on its way to the pool.
async function caught(work) {
  const sent = [];
  const original = pg.Client.prototype.query;
  pg.Client.prototype.query = function (text, values, ...rest) {
    if (typeof text === 'string' && /^\s*(with|select)\b/i.test(text)) sent.push({ text, values });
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
const SEQ =
  /Seq Scan on (issue_event|issue_comment|issue_link|code_issue_link|code_pull_request|code_release_issue|issue)\b[^\n]*/g;
async function measure(name, work, target) {
  const { result, sent } = await caught(work);
  for (let n = 0; n < 3; n++) await work();
  // The whole call, as the page waits for it: its transaction and every statement.
  const calls = [];
  for (let n = 0; n < 10; n++) {
    const started = performance.now();
    await work();
    calls.push(performance.now() - started);
  }
  const seq = [];
  // Each statement's plan, the same way: ten runs without a clock per node (with thousands of loops, timing each node costs more than the nodes), then one more printed with the nodes timed.
  for (const [i, query] of sent.entries()) {
    const times = [];
    let plan = '';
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
    seq.push(...(plan.match(SEQ) ?? []));
    console.log(
      `\n=== ${name}, statement ${i + 1} of ${sent.length}: p95 ${p95(times).toFixed(1)} ms\n${query.text.slice(0, 160).replace(/\s+/g, ' ')}\n${plan}`,
    );
  }
  console.log(
    `\n${name}: p95 of the whole call ${p95(calls).toFixed(1)} ms (target ${target} ms), times ${calls.map((t) => t.toFixed(1)).join(' ')}; ${sent.length} statements; sequential scans of issue, issue_event, issue_comment, issue_link, code_issue_link, code_pull_request or code_release_issue: ${seq.length ? seq.join('; ') : 'none'}`,
  );
  return result;
}

const said = (read) =>
  console.log(
    `The read answered ${read.needs.length} rows under Needs you, ${read.follow.length} under On what you follow, ${Object.entries(
      read.work ?? {},
    )
      .map(([group, items]) => `${items.length} under ${group}`)
      .join(
        ', ',
      )}, and a strip of ${read.coming?.sprints.length} sprints, ${read.coming?.releases.length} releases and ${read.coming?.requests.length} requests (older: ${JSON.stringify(read.older)}).`,
  );
await q(`delete from issue_seen where user_id = $1`, [person]);
said(await measure('read, the heavy person (Person 42)', () => service.read(access, {}), 110));
// The design's size, against which the 30 ms the desk may add is judged.
const designSize = accessOf(await idOf('person301@example.com'));
said(
  await measure(
    'read, a person at the design size (Person 301, 300 open issues)',
    () => service.read(designSize, {}),
    110,
  ),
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
