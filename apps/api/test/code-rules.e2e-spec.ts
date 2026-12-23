import { Logger } from '@nestjs/common';
import { codeRulesSchema, codeRuleTrialsSchema, type CodeRuleDraft } from '@wilco/contracts';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import { causeOf, reopenWaitingMerges, RuleRunner, workRun } from '../src/code/rule-runs.js';
import { applyTransition } from '../src/issues/transition-step.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { auditRows, one, rows, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  DISPATCH_API,
  DISPATCH_WEB,
  pullRequestEvent,
  type PullArg,
  pushEvent,
  type Repo,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { signInAs } from './support/auth.js';
import { client, type Person } from './support/http.js';
import { seedIssue, setDeleted } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Rules that move issues with their code (design 2026-12-11-wilco-code-rules): a project moves nothing until a rule is on; each trigger through the webhook; GitHub sending an event again moves nothing; the guards (a person's move wins, forward only, Done, an epic, a key only in a body or a commit message, other open pull requests, the workflow); first rule wins; many issues in batches; Put back; retired statuses and removed environments; access, audit, Settings › Changes and MCP. Dispatch (DSP, software template) uses dispatch-web and dispatch-api; Depot floor (DPF) uses neither.

describe('code rules', () => {
  let f: Fleet;
  let tom: Person;
  let ids: Map<number, string>;
  const as = (who: Person) => client(f.app, who);
  const status = new Map<string, string>();
  // Every delivery is answered 200: a run GitHub sends again must never fail the delivery (and roll back its links).
  const send = async (event: string, payload: object) => {
    const answer = await sendWebhook(f.app, event, payload).expect(200);
    await f.app.get(RuleRunner).idle();
    return answer;
  };
  const issue = (title: string, key = 'DSP') => seedIssue(key, title, f.anna.userId);
  const statusOf = async (key: string) =>
    (
      await one(
        sql<{
          name: string;
        }>`select s.name from issue i join project p on p.id = i.project_id join status s on s.id = i.status_id where p.key || '-' || i.number = ${key}`,
      )
    ).name;
  const put = (key: string, name: string) =>
    rows(
      sql`update issue i set status_id = s.id from project p, status s where p.id = i.project_id and s.project_id = p.id and s.name = ${name} and p.key || '-' || i.number = ${key} returning i.id`,
    );
  const rules = async (key = 'DSP', who: Person = f.anna) =>
    codeRulesSchema.parse((await as(who).get(`/projects/${key}/code/rules`).expect(200)).body);
  const draft = (more: Partial<CodeRuleDraft> & { to: string }): CodeRuleDraft => {
    const { to, ...rest } = more;
    return {
      trigger: 'pr_ready',
      basePattern: null,
      environmentId: null,
      toStatusId: status.get(to)!,
      resolution: null,
      direction: 'forward',
      ...rest,
    };
  };
  const add = async (...drafts: CodeRuleDraft[]) => {
    const { version } = await rules();
    return codeRulesSchema.parse(
      (await as(f.anna).post('/projects/DSP/code/rules', { version, rules: drafts }).expect(201))
        .body,
    );
  };
  const clear = async () => {
    for (const rule of (await rules()).rules) {
      const { version } = await rules();
      await as(f.anna).delete(`/projects/DSP/code/rules/${rule.id}?version=${version}`).expect(200);
    }
  };
  const runs = () =>
    rows(
      sql<{
        key: string;
        state: string;
        reason: string | null;
      }>`select p.key || '-' || i.number as key, r.state, r.reason from code_rule_run r join issue i on i.id = r.issue_id join project p on p.id = i.project_id order by r.created_at, r.id`,
    );
  let number = 100;
  const pr = (more: Partial<PullArg> & { title: string }): PullArg => ({
    number: ++number,
    head: `feature/work-${number}`,
    ...more,
  });
  const later = (minutes = 1) => new Date(Date.now() + minutes * 60_000).toISOString();

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    for (const [key, name] of [
      ['DSP', 'Dispatch'],
      ['DPF', 'Depot floor'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'organisation' })
        .expect(201);
    for (const row of await rows(
      sql<{
        id: string;
        name: string;
      }>`select s.id, s.name from status s join project p on p.id = s.project_id where p.key = 'DSP'`,
    ))
      status.set(row.name, row.id);
    ids = await seedConnection(f.app, f.anna);
    const { version } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version,
        repositoryIds: [ids.get(DISPATCH_WEB.id), ids.get(DISPATCH_API.id)],
      })
      .expect(200);
  });
  afterAll(async () => {
    await f?.app.close();
  });
  afterEach(async () => {
    await clear();
  });

  it('moves nothing while a project has no rule, and suggests a set from its statuses', async () => {
    const item = await issue('Signature pad draws off-centre');
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, pr({ title: `${item.key} Keep the pad centred` })),
    );
    expect(await statusOf(item.key)).toBe('To do');
    expect(await runs()).toEqual([]);
    const read = await rules();
    expect(read.rules).toEqual([]);
    expect(read.suggested.map((s) => [s.trigger, s.basePattern, s.toStatusId])).toEqual([
      ['branch_pushed', null, status.get('In progress')],
      ['pr_ready', null, status.get('Code review')],
      ['pr_merged', 'main', status.get('Ready for QA')],
      ['pr_closed', null, status.get('In progress')],
    ]);
  });

  it('lets a project Admin add, change, reorder and remove rules, audited and listed under Changes; a Member reads, is refused and audited', async () => {
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    try {
      const { version } = await rules();
      const before = (await auditRows()).length;
      await as(tom)
        .post('/projects/DSP/code/rules', { version, rules: [draft({ to: 'Code review' })] })
        .expect(403);
      const added = await add(
        draft({ to: 'Code review' }),
        draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }),
      );
      expect(added.rules.map((r) => [r.name, r.toStatus.name, r.enabled, r.direction])).toEqual([
        ['Ready for review', 'Code review', true, 'forward'],
        ['Merged into main', 'Ready for QA', true, 'forward'],
      ]);
      expect(added.suggested).toEqual([]);
      // A Member reads the list, so anyone sees why an issue moved.
      expect((await rules('DSP', tom)).rules).toHaveLength(2);
      // The same trigger and condition again.
      const again = await as(f.anna)
        .post('/projects/DSP/code/rules', {
          version: added.version,
          rules: [draft({ to: 'In progress' })],
        })
        .expect(409);
      expect(again.body.code).toBe('rule_exists');
      // A merge rule names its branch; a status of another project is unknown.
      const fields = await as(f.anna)
        .post('/projects/DSP/code/rules', {
          version: added.version,
          rules: [
            {
              ...draft({ trigger: 'pr_merged', to: 'Done' }),
              toStatusId: '00000000-0000-4000-8000-000000000000',
            },
          ],
        })
        .expect(422);
      expect(fields.body.fields).toEqual({ toStatusId: 'unknown', basePattern: 'required' });
      const [first, second] = added.rules;
      const switched = codeRulesSchema.parse(
        (
          await as(f.anna)
            .patch(`/projects/DSP/code/rules/${first!.id}`, {
              version: added.version,
              enabled: false,
            })
            .expect(200)
        ).body,
      );
      expect(switched.rules[0]!.enabled).toBe(false);
      const ordered = codeRulesSchema.parse(
        (
          await as(f.anna)
            .put('/projects/DSP/code/rules/order', {
              version: switched.version,
              ids: [second!.id, first!.id],
            })
            .expect(200)
        ).body,
      );
      expect(ordered.rules.map((r) => r.name)).toEqual(['Merged into main', 'Ready for review']);
      expect(
        (await auditRows())
          .slice(before)
          .filter((e) => e.action.startsWith('code_rule'))
          .map((e) => [e.action, e.outcome, e.details]),
      ).toEqual([
        ['code_rule_added', 'denied', {}],
        ['code_rule_added', 'success', { ruleId: first!.id }],
        ['code_rule_added', 'success', { ruleId: second!.id }],
        [
          'code_rule_changed',
          'success',
          { ruleId: first!.id, fields: ['enabled'], enabled: false },
        ],
        ['code_rules_reordered', 'success', {}],
      ]);
      const changes = (await as(f.anna).get('/projects/DSP/changes').expect(200)).body as {
        items: { action: string }[];
      };
      expect(changes.items.slice(0, 4).map((c) => c.action)).toEqual([
        'code_rules_reordered',
        'code_rule_changed',
        'code_rule_added',
        'code_rule_added',
      ]);
    } finally {
      await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
    }
  });

  it('moves an issue a pull request names when it is ready for review, as the automation, once whatever GitHub sends again', async () => {
    await add(draft({ to: 'Code review' }));
    const item = await issue('Keep the pad centred after rotation');
    const opened = pr({ title: `${item.key} Keep the pad centred`, author: 'maja-w' });
    const payload = pullRequestEvent(DISPATCH_WEB, opened);
    await send('pull_request', payload);
    expect(await statusOf(item.key)).toBe('Code review');
    // The same body again, then edited and synchronize of the same pull request: one run.
    await send('pull_request', payload);
    await put(item.key, 'In progress');
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...opened, updatedAt: '2026-12-01T09:00:00Z' }, 'edited'),
    );
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...opened, updatedAt: '2026-12-01T10:00:00Z' },
        'synchronize',
      ),
    );
    expect(await statusOf(item.key)).toBe('In progress');
    expect(await runs()).toEqual([{ key: item.key, state: 'moved', reason: null }]);
    const [row] = await rows(
      sql<{
        actor_kind: string;
        actor_id: string | null;
        via: string;
        credential_kind: string | null;
        meta: { rule: { name: string }; cause: { number: number; login: string } };
      }>`select actor_kind, actor_id, via, credential_kind, meta from issue_event where issue_id = ${item.id} and kind = 'transitioned'`,
    );
    expect(row).toMatchObject({
      actor_kind: 'automation',
      actor_id: null,
      via: 'automation',
      credential_kind: null,
      meta: {
        rule: { name: 'Ready for review' },
        cause: { number: opened.number, login: 'maja-w' },
      },
    });
    const history = (await as(f.anna).get(`/issues/${item.key}/history`).expect(200)).body as {
      items: { actor: unknown; rule?: { name: string }; cause?: { number: number } }[];
    };
    expect(history.items.find((entry) => entry.rule)).toMatchObject({
      actor: null,
      rule: { name: 'Ready for review' },
      cause: { number: opened.number },
    });
    // A draft makes no "ready"; marking it ready does.
    const drafted = await issue('Route sheet prints twice');
    const draftPr = pr({ title: `${drafted.key} Print once`, draft: true });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, draftPr));
    expect(await statusOf(drafted.key)).toBe('To do');
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...draftPr, draft: false, updatedAt: '2026-12-01T11:00:00Z' },
        'ready_for_review',
      ),
    );
    expect(await statusOf(drafted.key)).toBe('Code review');
  });

  it('hears a draft opened, a review asked and a pull request closed without merging', async () => {
    await add(
      draft({ trigger: 'pr_draft', to: 'In progress' }),
      draft({ trigger: 'pr_review', to: 'Code review' }),
      draft({ trigger: 'pr_closed', to: 'In progress', direction: 'back' }),
    );
    const item = await issue('Depot clock shows the wrong zone');
    const opened = pr({ title: `${item.key} Zone`, draft: true });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, opened));
    expect(await statusOf(item.key)).toBe('In progress');
    // A review asked on a draft is no trigger; once ready, it is.
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...opened, updatedAt: later(1) }, 'review_requested'),
    );
    expect(await statusOf(item.key)).toBe('In progress');
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...opened, draft: false, reviewers: ['tom-r'], updatedAt: later(2) },
        'review_requested',
      ),
    );
    expect(await statusOf(item.key)).toBe('Code review');
    const closed = later(3);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...opened, draft: false, closedAt: closed, updatedAt: closed },
        'closed',
      ),
    );
    expect(await statusOf(item.key)).toBe('In progress');
  });

  it('leaves alone a key only in a body, an issue a person moved since, a Done issue, an epic, and one the workflow does not lead from', async () => {
    await add(draft({ to: 'Code review' }));
    const body = await issue('Depot gate stays shut');
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, pr({ title: 'Gate timing', body: `Relates to ${body.key}` })),
    );
    const moved = await issue('Scanner beeps twice');
    const { version } = (await as(f.anna).get(`/issues/${moved.key}`).expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .post(`/issues/${moved.key}/transition`, { version, toStatusId: status.get('In progress') })
      .expect(200);
    // An event older than the person's move.
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        pr({ title: `${moved.key} One beep`, updatedAt: '2026-12-01T08:00:00Z' }),
      ),
    );
    const done = await issue('Pallet labels misprint');
    await put(done.key, 'Done');
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, pr({ title: `${done.key} Labels` })));
    const epic = await issue('Depot rollout');
    await rows(
      sql`update issue set type_id = (select t.id from issue_type t where t.project_id = issue.project_id and t.level = 'epic') where id = ${epic.id}`,
    );
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, pr({ title: `${epic.key} Rollout` })),
    );
    const narrow = await issue('Map tiles load slowly');
    // The workflow leads to Code review only from In progress (the template's one transition to it, from any status, narrowed).
    const narrowTo = (from: string | null) =>
      rows(
        sql`update workflow_transition set from_status_id = ${from}::uuid where to_status_id = ${status.get('Code review')!} returning id`,
      );
    await narrowTo(status.get('In progress')!);
    try {
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, pr({ title: `${narrow.key} Tiles`, updatedAt: later() })),
      );
    } finally {
      await narrowTo(null);
    }
    expect(
      await Promise.all([body, moved, done, epic, narrow].map((i) => statusOf(i.key))),
    ).toEqual(['To do', 'In progress', 'Done', 'To do', 'To do']);
    expect((await runs()).slice(-5).map((r) => [r.key, r.state, r.reason])).toEqual([
      [body.key, 'skipped', 'weak_reference'],
      [moved.key, 'skipped', 'person_moved'],
      [done.key, 'skipped', 'in_done'],
      [epic.key, 'skipped', 'epic'],
      [narrow.key, 'skipped', 'workflow'],
    ]);
    // Recent lists the rule's lines, newest first, never "already there".
    const recent = (await rules()).rules[0]!.recent;
    expect(recent.map((line) => [line.issue.key, line.reason])).toEqual([
      [narrow.key, 'workflow'],
      [epic.key, 'epic'],
      [done.key, 'in_done'],
      [moved.key, 'person_moved'],
      [body.key, 'weak_reference'],
    ]);
    // A deleted issue leaves Recent: a reader never learns its key or title there.
    await setDeleted(body.id, f.anna.userId);
    expect((await rules()).rules[0]!.recent.map((line) => line.issue.key)).not.toContain(body.key);
  });

  it('waits on merge for the issue’s other open pull request, and moves when that one merges or closes unmerged', async () => {
    await add(
      draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }),
      draft({ trigger: 'pr_closed', to: 'In progress', direction: 'back' }),
    );
    const item = await issue('Signature pad keeps its old centre');
    await put(item.key, 'Code review');
    const first = pr({ title: `${item.key} Part one`, headSha: sha('one') });
    const second = pr({ title: `${item.key} Part two` });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, first));
    await send('pull_request', pullRequestEvent(DISPATCH_API, second));
    const at = later();
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...first, merged: { at, by: 'jan-s', sha: sha('merge-one') }, updatedAt: at },
        'closed',
      ),
    );
    expect(await statusOf(item.key)).toBe('Code review');
    expect((await runs()).at(-1)).toEqual({
      key: item.key,
      state: 'skipped',
      reason: 'other_pr_open',
    });
    // The other one is closed without merging: the waiting merge moves; the close itself stays, its code merged in the first.
    const closed = later(2);
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_API, { ...second, closedAt: closed, updatedAt: closed }, 'closed'),
    );
    expect(await statusOf(item.key)).toBe('Ready for QA');
    expect((await runs()).slice(-2).map((r) => [r.state, r.reason])).toEqual([
      ['moved', null],
      ['skipped', 'merged_elsewhere'],
    ]);
    // Two pull requests merged one after the other: the second merge moves.
    const other = await issue('Driver app forgets the depot');
    await put(other.key, 'Code review');
    const a = pr({ title: `${other.key} A` });
    const b = pr({ title: `${other.key} B` });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, a));
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, b));
    const t1 = later(3);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...a, merged: { at: t1, by: 'jan-s', sha: sha('a') }, updatedAt: t1 },
        'closed',
      ),
    );
    expect(await statusOf(other.key)).toBe('Code review');
    const t2 = later(4);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...b, merged: { at: t2, by: 'jan-s', sha: sha('b') }, updatedAt: t2 },
        'closed',
      ),
    );
    expect(await statusOf(other.key)).toBe('Ready for QA');
    // The second merge moved it and is named; the first one's merge still waits (code rules design, decision 5.7).
    const [moved] = await rows(
      sql<{
        meta: { cause: { number: number } };
      }>`select meta from issue_event where issue_id = ${other.id} and kind = 'transitioned'`,
    );
    expect(moved!.meta.cause.number).toBe(b.number);
    expect((await runs()).filter((r) => r.key === other.key)).toEqual([
      { key: other.key, state: 'skipped', reason: 'other_pr_open' },
      { key: other.key, state: 'moved', reason: null },
    ]);
  });

  it('moves an issue once per event, whichever rule comes first after a reorder; one pull request still moves it when ready and when merged', async () => {
    const added = await add(
      draft({ basePattern: 'main', to: 'Code review' }),
      draft({ to: 'In progress' }),
      draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }),
    );
    const item = await issue('Depot map loses its pins');
    const opened = pr({ title: `${item.key} Keep the pins` });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, opened));
    expect(await statusOf(item.key)).toBe('Code review');
    await put(item.key, 'To do');
    const [main, any, merged] = added.rules;
    await as(f.anna)
      .put('/projects/DSP/code/rules/order', {
        version: added.version,
        ids: [any!.id, main!.id, merged!.id],
      })
      .expect(200);
    // The same pull request marked ready again: the rule now first would hear it, but this event moved the issue once already.
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...opened, updatedAt: later() }, 'ready_for_review'),
    );
    expect(await statusOf(item.key)).toBe('To do');
    // Its merge is another event.
    const at = later(2);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...opened, merged: { at, by: 'jan-s', sha: sha('pins') }, updatedAt: at },
        'closed',
      ),
    );
    expect(await statusOf(item.key)).toBe('Ready for QA');
  });

  it('gives up on a run that keeps failing after five tries, says so in Recent, and never lets failing runs hold back the others', async () => {
    const [rule] = (await add(draft({ to: 'Code review' }))).rules;
    const stuck = await issue('Depot scale reads zero');
    const throwing = new Set<string>();
    for (let n = 0; n < 51; n++)
      throwing.add(
        (
          await one(
            sql<{
              id: string;
            }>`insert into code_rule_run (rule_id, issue_id, subject, occurred_at, cause) values (${rule!.id}, ${stuck.id}, ${`pr:${randomUUID()}`}, now(), ${JSON.stringify(causeOf('pr_ready'))}) returning id`,
          )
        ).id,
      );
    const runner = f.app.get(RuleRunner);
    const work = runner.work.bind(runner);
    const quiet = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const spy = vi.spyOn(runner, 'work').mockImplementation(async (id) => {
      if (throwing.has(id)) throw new Error('A run that always fails');
      return work(id);
    });
    try {
      const item = await issue('Depot scale rounds down');
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, pr({ title: `${item.key} Round` })),
      );
      // Fifty-one older runs that throw do not hold back the delivery's own.
      expect(await statusOf(item.key)).toBe('Code review');
      const states = async () =>
        rows(
          sql<{
            state: string;
            reason: string | null;
            n: number;
          }>`select state, reason, count(*)::int as n from code_rule_run where issue_id = ${stuck.id} group by state, reason`,
        );
      expect(await states()).toEqual([{ state: 'pending', reason: null, n: 51 }]);
      for (let n = 0; n < 4; n++)
        await send('pull_request', pullRequestEvent(DISPATCH_WEB, pr({ title: 'Unrelated work' })));
      expect(await states()).toEqual([{ state: 'skipped', reason: 'failed', n: 51 }]);
      expect((await rules()).rules[0]!.recent[0]).toMatchObject({
        issue: { key: stuck.key },
        state: 'skipped',
        reason: 'failed',
      });
    } finally {
      spy.mockRestore();
      quiet.mockRestore();
    }
  });

  it('frees a waiting merge when the other pull request is merged into a branch no rule hears', async () => {
    await add(draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }));
    const item = await issue('Route sheet drops the last stop');
    await put(item.key, 'Code review');
    const fix = pr({ title: `${item.key} Keep the last stop` });
    const backport = pr({ title: `${item.key} Keep the last stop (1.2)`, base: 'release/1.2' });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, fix));
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, backport));
    const t1 = later(1);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...fix, merged: { at: t1, by: 'jan-s', sha: sha('stop-main') }, updatedAt: t1 },
        'closed',
      ),
    );
    expect(await statusOf(item.key)).toBe('Code review');
    // The backport merges into release/1.2, which no rule hears: the merge into main that waited for it moves.
    const t2 = later(2);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...backport, merged: { at: t2, by: 'jan-s', sha: sha('stop-12') }, updatedAt: t2 },
        'closed',
      ),
    );
    expect(await statusOf(item.key)).toBe('Ready for QA');
  });

  it('frees a waiting merge whose run is judged while the other pull request closes', async () => {
    const [rule] = (
      await add(draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }))
    ).rules;
    const item = await issue('Depot gate log skips a line');
    const { id: run } = await one(
      sql<{
        id: string;
      }>`insert into code_rule_run (rule_id, issue_id, subject, occurred_at, cause) values (${rule!.id}, ${item.id}, ${`pr:${randomUUID()}`}, now(), ${JSON.stringify(causeOf('pr_merged'))}) returning id`,
    );
    const db = f.app.get<Kysely<DB>>(KYSELY);
    // The runner holds the run and is about to commit it as waiting for the other pull request, which the webhook closes meanwhile.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let judged!: () => void;
    const judging = new Promise<void>((resolve) => (judged = resolve));
    const runner = db.transaction().execute(async (trx) => {
      await trx
        .selectFrom('code_rule_run')
        .select('id')
        .where('id', '=', run)
        .forUpdate()
        .execute();
      await trx
        .updateTable('code_rule_run')
        .set({ state: 'skipped', reason: 'other_pr_open', worked_at: sql<Date>`now()` })
        .where('id', '=', run)
        .execute();
      judged();
      await held;
    });
    await judging;
    const close = db
      .transaction()
      .execute((trx) => reopenWaitingMerges(trx, [item.id], `pr:${randomUUID()}`));
    try {
      await untilWaiting(1);
    } finally {
      release();
      await Promise.all([runner, close]);
    }
    expect(
      await one(sql<{ state: string }>`select state from code_rule_run where id = ${run}`),
    ).toEqual({ state: 'pending' });
  });

  describe('while others hold the issue or the project (decision 10, the locks)', () => {
    const db = () => f.app.get<Kysely<DB>>(KYSELY);
    // A run of a branch rule for a branch named with the key a minute ago, as the webhook writes it (a branch always names its issue for real).
    const pending = async (ruleId: string, issueId: string) =>
      (
        await one(
          sql<{
            id: string;
          }>`insert into code_rule_run (rule_id, issue_id, subject, occurred_at, cause) values (${ruleId}, ${issueId}, ${`branch:${randomUUID()}`}, now() - interval '1 minute', ${JSON.stringify(causeOf('branch_pushed'))}) returning id`,
        )
      ).id;
    // A transaction that does `work`, then stays open until released.
    const holding = (work: (trx: Kysely<DB>) => Promise<unknown>) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      let ready!: () => void;
      const done = new Promise<void>((resolve) => (ready = resolve));
      const open = db()
        .transaction()
        .execute(async (trx) => {
          await work(trx);
          ready();
          await held;
        });
      return { done, release, open };
    };
    const dispatch = async () =>
      (await one(sql<{ id: string }>`select id from project where key = 'DSP'`)).id;

    it('a person’s move first: the rule waits on the issue, then sees it and stays', async () => {
      const [rule] = (await add(draft({ trigger: 'branch_pushed', to: 'Code review' }))).rules;
      const item = await issue('Depot gate opens late');
      const run = await pending(rule!.id, item.id);
      const person = holding(async (trx) => {
        await trx
          .selectFrom('project')
          .select('id')
          .where('key', '=', 'DSP')
          .forKeyShare()
          .execute();
        const row = await trx
          .selectFrom('issue')
          .select(['id', 'project_id', 'status_id', 'resolution'])
          .where('id', '=', item.id)
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        await applyTransition(
          trx,
          {
            via: 'web',
            ip: null,
            userAgent: null,
            requestId: randomUUID(),
            clientName: null,
            userId: f.anna.userId,
            credential: { kind: 'session', id: randomUUID() },
          },
          row,
          { toStatusId: status.get('In progress')! },
        );
      });
      await person.done;
      const working = f.app.get(RuleRunner).work(run);
      try {
        await untilWaiting(1);
      } finally {
        person.release();
        await person.open;
      }
      expect(await working).toBe(true);
      expect(await statusOf(item.key)).toBe('In progress');
      expect(await one(sql`select state, reason from code_rule_run where id = ${run}`)).toEqual({
        state: 'skipped',
        reason: 'person_moved',
      });
    });

    it('the rule’s move first: a person’s move waits on the issue, then is judged against the rule’s', async () => {
      const [rule] = (await add(draft({ trigger: 'branch_pushed', to: 'Code review' }))).rules;
      const item = await issue('Depot gate closes early');
      const run = await pending(rule!.id, item.id);
      const read = async () =>
        ((await as(f.anna).get(`/issues/${item.key}`).expect(200)).body as { version: number })
          .version;
      const version = await read();
      const project = await dispatch();
      const runner = holding((trx) => workRun(trx, run, project));
      await runner.done;
      // supertest sends only once something calls then(): Promise.resolve does, now.
      const answer = Promise.resolve(
        as(f.anna).post(`/issues/${item.key}/transition`, {
          version,
          toStatusId: status.get('In progress'),
        }),
      );
      try {
        await untilWaiting(1);
      } finally {
        runner.release();
        await runner.open;
      }
      // It read the issue before the rule moved it: refused as any stale edit, never lost under the rule's.
      const refused = await answer;
      expect([refused.status, refused.body.code]).toEqual([409, 'version_conflict']);
      expect(await statusOf(item.key)).toBe('Code review');
      // Read again, it moves as always.
      await as(f.anna)
        .post(`/issues/${item.key}/transition`, {
          version: await read(),
          toStatusId: status.get('In progress'),
        })
        .expect(200);
      expect(await statusOf(item.key)).toBe('In progress');
    });

    it('a Cut while a rule works: neither waits for the other', async () => {
      const [rule] = (await add(draft({ trigger: 'branch_pushed', to: 'Code review' }))).rules;
      const item = await issue('Depot gate log rolls over');
      const run = await pending(rule!.id, item.id);
      // Dispatch has no environment now: it releases by Done, so a Done issue makes the next release.
      const finished = await issue('Depot gate badge reader');
      await rows(
        sql`update issue set status_id = ${status.get('Done')!}::uuid, resolved_at = now() where id = ${finished.id}::uuid returning id`,
      );
      const next = (await as(f.anna).get('/projects/DSP/releases/next').expect(200)).body as {
        name: string;
      };
      const project = await dispatch();
      const runner = holding((trx) => workRun(trx, run, project));
      await runner.done;
      try {
        const cut = await Promise.race([
          Promise.resolve(
            as(f.anna).post(`/projects/DSP/releases/${next.name}/ship`, { unfinished: 'move' }),
          ),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('The Cut waited for the rule')), 5000),
          ),
        ]);
        expect(cut.status).toBe(200);
      } finally {
        runner.release();
        await runner.open;
      }
      expect(await statusOf(item.key)).toBe('Code review');
    });
  });

  it('makes no trigger of an event older than the pull request wilco keeps', async () => {
    await add(draft({ to: 'Code review' }));
    const item = await issue('Depot fan runs all night');
    const late = pr({ title: `${item.key} Fan timer`, updatedAt: '2026-12-01T09:00:00Z' });
    const closed = later();
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...late, closedAt: closed, updatedAt: closed }, 'closed'),
    );
    // Its `opened`, delivered after the close it came before.
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, late));
    expect(await statusOf(item.key)).toBe('To do');
    expect((await runs()).filter((r) => r.key === item.key)).toEqual([]);
  });

  it('hears a branch named with the key and code reaching an environment, never a key only in a commit message', async () => {
    const { version } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .post('/projects/DSP/environments', {
        version,
        name: 'staging',
        repositoryId: ids.get(DISPATCH_WEB.id),
        branch: 'main',
      })
      .expect(201);
    const env = await one(
      sql<{ id: string }>`select id from code_environment where name = 'staging'`,
    );
    try {
      await add(
        draft({ trigger: 'branch_pushed', to: 'In progress' }),
        draft({ trigger: 'reached', environmentId: env.id, to: 'In QA' }),
      );
      const item = await issue('Depot clock drifts');
      const branch = `feature/${item.key.toLowerCase()}-clock`;
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ message: 'Clock work', sha: sha('clock-1') }], {
          pushedAt: later(),
        }),
      );
      expect(await statusOf(item.key)).toBe('In progress');
      // The same branch pushed again moves nothing new.
      await put(item.key, 'To do');
      await send(
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ message: 'More clock work' }], { pushedAt: later() }),
      );
      expect(await statusOf(item.key)).toBe('To do');
      await put(item.key, 'Code review');
      // Its branch's commit reaches main (staging): strong, so it moves.
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'main', [{ message: 'Clock work', sha: sha('clock-1') }], {
          pushedAt: later(),
        }),
      );
      expect(await statusOf(item.key)).toBe('In QA');
      const keyed = await issue('Gate log is empty');
      await send(
        'push',
        pushEvent(DISPATCH_WEB, 'main', [{ message: `Fix ${keyed.key} on the side` }], {
          pushedAt: later(),
        }),
      );
      expect([await statusOf(keyed.key)]).toEqual(['To do']);
      expect((await runs()).slice(-1)).toEqual([
        { key: keyed.key, state: 'skipped', reason: 'weak_reference' },
      ]);
    } finally {
      await clear();
      const { version: now } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
        version: number;
      };
      await as(f.anna).delete(`/projects/DSP/environments/${env.id}?version=${now}`).expect(200);
    }
  });

  it('hears a branch named with the key deleted with no pull request open or merged from it, once, a person’s move first', async () => {
    const [rule] = (
      await add(
        draft({ trigger: 'branch_deleted', direction: 'back', to: 'To do' }),
        draft({ trigger: 'branch_pushed', to: 'In progress' }),
      )
    ).rules;
    expect(rule!.name).toBe('Branch deleted');
    // Pushed (In progress by the other rule), then deleted with no pull request: work given up, back to To do.
    const given = await issue('Depot scales read twice');
    const branch = (item: { key: string }) => `feature/${item.key.toLowerCase()}-work`;
    const pushed = (item: { key: string }) =>
      send(
        'push',
        pushEvent(DISPATCH_WEB, branch(item), [{ message: `Work on ${item.key}` }], {
          pushedAt: later(),
        }),
      );
    const deletion = (item: { key: string }, pushedAt = later()) =>
      pushEvent(DISPATCH_WEB, branch(item), [], { deleted: true, pushedAt });
    await pushed(given);
    expect(await statusOf(given.key)).toBe('In progress');
    const gone = deletion(given);
    await send('push', gone);
    expect(await statusOf(given.key)).toBe('To do');
    const [moved] = await rows(
      sql<{
        meta: { rule: { name: string }; cause: { trigger: string; branch: string } };
      }>`select meta from issue_event where issue_id = ${given.id} and kind = 'transitioned' and actor_kind = 'automation' order by occurred_at desc limit 1`,
    );
    expect(moved!.meta).toMatchObject({
      rule: { name: 'Branch deleted' },
      cause: { trigger: 'branch_deleted', branch: branch(given) },
    });
    // The same body again, and another deletion of the same branch, move nothing more.
    await put(given.key, 'In progress');
    await send('push', gone);
    await send('push', deletion(given));
    expect(await statusOf(given.key)).toBe('In progress');

    // A pull request from the branch open, or merged: not given up. Open's names its head repository, this one; merged's names none, as a row made before 0047.
    const open = await issue('Gate camera misses plates');
    const merged = await issue('Forklift log skips a shift');
    const closed = await issue('Bay labels fade');
    const forked = await issue('Yard lights stay on');
    for (const item of [open, merged, closed, forked]) await pushed(item);
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        pr({ title: 'Camera timing', head: branch(open), headRepo: DISPATCH_WEB }),
      ),
    );
    // A fork's pull request from a branch of the same name is not this branch's own: it names the issue by its head branch, so the issue stays for another pull request open, not for one from this branch.
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        pr({
          title: 'Lights timer',
          head: branch(forked),
          headRepo: { id: 5500999, fullName: 'tom-r/dispatch-web' },
        }),
      ),
    );
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        pr({
          title: 'Shift log',
          head: branch(merged),
          merged: { at: later(), by: 'jan-s', sha: sha('shift') },
        }),
        'closed',
      ),
    );
    // Closed without merging: still given up.
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        pr({ title: 'Label ink', head: branch(closed), state: 'closed', closedAt: later() }),
        'closed',
      ),
    );
    for (const item of [forked, open, merged, closed]) await send('push', deletion(item));
    expect([
      await statusOf(open.key),
      await statusOf(merged.key),
      await statusOf(closed.key),
      await statusOf(forked.key),
    ]).toEqual(['In progress', 'In progress', 'To do', 'In progress']);

    // A person's move before the deletion loses, also when the push names an older time (`repository.pushed_at` may be the last real push): the deletion's time is when wilco hears it.
    const earlier = await issue('Pallet scanner drops a beep');
    await pushed(earlier);
    const before = (await as(f.anna).get(`/issues/${earlier.key}`).expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .post(`/issues/${earlier.key}/transition`, {
        version: before.version,
        toStatusId: status.get('Code review'),
      })
      .expect(200);
    await send('push', deletion(earlier, '2026-12-01T08:00:00Z'));
    expect(await statusOf(earlier.key)).toBe('To do');

    // A person's move after the deletion was heard, before its run is worked, wins.
    const person = await issue('Dock door sensor sticks');
    await pushed(person);
    const runner = f.app.get(RuleRunner);
    const kick = vi.spyOn(runner, 'kick').mockImplementation(() => {});
    try {
      await sendWebhook(f.app, 'push', deletion(person)).expect(200);
    } finally {
      kick.mockRestore();
    }
    const { version } = (await as(f.anna).get(`/issues/${person.key}`).expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .post(`/issues/${person.key}/transition`, { version, toStatusId: status.get('Code review') })
      .expect(200);
    runner.kick();
    await runner.idle();
    expect(await statusOf(person.key)).toBe('Code review');

    // A branch first heard at its deletion (an old one cleaned up after wilco was connected, its pull request merged before) is neither pushed nor deleted for the rules: wilco never knew its work.
    const unseen = await issue('Yard map shows old bays');
    await put(unseen.key, 'Ready for QA');
    const cleaned = deletion(unseen);
    await send('push', cleaned);
    // GitHub sending it again: its links are older than that delivery now, but not than the deletion.
    await send('push', cleaned);
    expect(await statusOf(unseen.key)).toBe('Ready for QA');
    expect(await rows(sql`select id from code_rule_run where issue_id = ${unseen.id}`)).toEqual([]);
    // The dry run leaves it out too, for either trigger; a branch pushed before its deletion is still heard pushed.
    const previewed = async (rule: CodeRuleDraft) =>
      codeRuleTrialsSchema
        .parse(
          (await as(f.anna).post('/projects/DSP/code/rules/preview', { rule }).expect(200)).body,
        )
        .trials.map((t) => t.issue.key);
    const asPushed = draft({ trigger: 'branch_pushed', to: 'In progress' });
    const pushedTrials = await previewed(asPushed);
    expect([
      (
        await previewed(draft({ trigger: 'branch_deleted', direction: 'back', to: 'To do' }))
      ).includes(unseen.key),
      pushedTrials.includes(unseen.key),
      pushedTrials.includes(person.key),
    ]).toEqual([false, false, true]);
    // Made and pushed again, it is heard pushed: the first push wilco hears of it.
    const made = (item: { key: string }, created: boolean) =>
      send(
        'push',
        pushEvent(DISPATCH_WEB, branch(item), [{ message: `Work on ${item.key}` }], {
          pushedAt: later(),
          created,
        }),
      );
    await put(unseen.key, 'To do');
    await made(unseen, true);
    expect(await statusOf(unseen.key)).toBe('In progress');
    expect(await previewed(asPushed)).toContain(unseen.key);
    // A push that did not make the branch (one sent late, after the deletion) brings nothing back.
    const late = await issue('Gate camera clock drifts');
    await send('push', deletion(late));
    await made(late, false);
    expect(await statusOf(late.key)).toBe('To do');
    expect(await rows(sql`select id from code_rule_run where issue_id = ${late.id}`)).toEqual([]);
    // A branch pushed before its deletion is not heard pushed again when made again, also without its first run in the ledger.
    const known = await issue('Dock door log skips a day');
    await pushed(known);
    await send('push', deletion(known));
    expect(await statusOf(known.key)).toBe('To do');
    await rows(
      sql`delete from code_rule_run where issue_id = ${known.id} and cause->>'trigger' = 'branch_pushed'`,
    );
    await made(known, true);
    expect(await statusOf(known.key)).toBe('To do');
    expect(
      await rows(
        sql`select id from code_rule_run where issue_id = ${known.id} and cause->>'trigger' = 'branch_pushed'`,
      ),
    ).toEqual([]);

    const deleted = (await runs()).filter((r) =>
      [given, open, merged, closed, forked, person].some((i) => i.key === r.key),
    );
    expect(deleted.filter((r) => r.state === 'skipped')).toEqual([
      { key: forked.key, state: 'skipped', reason: 'other_pr_open' },
      { key: open.key, state: 'skipped', reason: 'has_pull_request' },
      { key: merged.key, state: 'skipped', reason: 'has_pull_request' },
      { key: person.key, state: 'skipped', reason: 'person_moved' },
    ]);
    // Recent says it; the dry run judges the deleted branches the same way, now.
    expect((await rules()).rules[0]!.recent.map((r) => r.reason)).toContain('has_pull_request');
    const tried = codeRuleTrialsSchema.parse(
      (
        await as(f.anna)
          .post('/projects/DSP/code/rules/preview', {
            rule: draft({ trigger: 'branch_deleted', direction: 'back', to: 'To do' }),
          })
          .expect(200)
      ).body,
    );
    expect(tried.trials.find((t) => t.issue.key === open.key)).toMatchObject({
      outcome: 'stay',
      reason: 'has_pull_request',
      cause: { trigger: 'branch_deleted', branch: branch(open) },
    });
    expect(tried.trials.find((t) => t.issue.key === given.key)).toMatchObject({
      outcome: 'move',
      from: 'In progress',
    });
    // A branch pushed before its deletion is not heard pushed again when made again, also when its link was first seen in the deletion's own millisecond, a few microseconds before it (minors line 177).
    const close = await issue('Yard gate log drops a line');
    await pushed(close);
    await send('push', deletion(close));
    await rows(sql`update code_branch set deleted_at = '2026-12-23 09:00:00.000900+00'
      where name = ${branch(close)} and deleted_at is not null`);
    await rows(sql`update code_issue_link set first_seen_at = '2026-12-23 09:00:00.000500+00'
      where issue_id = ${close.id} and source = 'branch_name'`);
    await rows(
      sql`delete from code_rule_run where issue_id = ${close.id} and cause->>'trigger' = 'branch_pushed'`,
    );
    await made(close, true);
    expect(await statusOf(close.key)).toBe('To do');
  });

  it('leaves a deleted branch’s issue while another pull request for it is open or merged, and hears its own pull request closed before or after the deletion', async () => {
    await add(draft({ trigger: 'branch_deleted', direction: 'back', to: 'To do' }));
    const branchOf = (item: { key: string }, word: string) =>
      `feature/${item.key.toLowerCase()}-${word}`;
    const pushed = (item: { key: string }, word: string) =>
      send(
        'push',
        pushEvent(DISPATCH_WEB, branchOf(item, word), [{ message: `Work on ${item.key}` }], {
          pushedAt: later(),
        }),
      );
    const deleted = (item: { key: string }, word: string) =>
      send(
        'push',
        pushEvent(DISPATCH_WEB, branchOf(item, word), [], { deleted: true, pushedAt: later() }),
      );
    const moves = async (item: { id: string }) =>
      (
        await rows(
          sql`select id from issue_event where issue_id = ${item.id} and kind = 'transitioned' and actor_kind = 'automation'`,
        )
      ).length;

    // The work moved to a new branch, its pull request open: the old branch deleted gives nothing up.
    const open = await issue('Route sheet prints twice');
    await put(open.key, 'Code review');
    await pushed(open, 'old');
    const moved = pr({ title: 'Route sheet', head: branchOf(open, 'new') });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, moved));
    await deleted(open, 'old');
    expect(await statusOf(open.key)).toBe('Code review');
    // Its code merged through another branch: done, not given up.
    const merged = await issue('Driver app loses the stop list');
    await put(merged.key, 'Code review');
    await pushed(merged, 'old');
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_API,
        pr({
          title: `${merged.key} Keep the stop list`,
          merged: { at: later(), by: 'maja-w', sha: sha('stop-list') },
        }),
        'closed',
      ),
    );
    await deleted(merged, 'old');
    expect(await statusOf(merged.key)).toBe('Code review');

    // Deleting a branch closes its open pull request: the deletion and the close arrive in either order, and the issue moves once.
    const pushFirst = await issue('Seal printer jams on labels');
    const closeFirst = await issue('Weighbridge total rounds down');
    const prs = new Map<string, PullArg>();
    for (const item of [pushFirst, closeFirst]) {
      await put(item.key, 'Code review');
      await pushed(item, 'work');
      const arg = pr({ title: 'Printer and scale', head: branchOf(item, 'work') });
      prs.set(item.key, arg);
      await send('pull_request', pullRequestEvent(DISPATCH_WEB, arg));
    }
    const close = (item: { key: string }) =>
      send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          { ...prs.get(item.key)!, state: 'closed', closedAt: later(2) },
          'closed',
        ),
      );
    await deleted(pushFirst, 'work');
    expect(await statusOf(pushFirst.key)).toBe('Code review');
    await close(pushFirst);
    expect(await statusOf(pushFirst.key)).toBe('To do');
    await close(closeFirst);
    await deleted(closeFirst, 'work');
    expect(await statusOf(closeFirst.key)).toBe('To do');
    // GitHub sending the close again moves nothing more.
    await put(pushFirst.key, 'Code review');
    await close(pushFirst);
    expect(await statusOf(pushFirst.key)).toBe('Code review');
    expect([await moves(pushFirst), await moves(closeFirst)]).toEqual([1, 1]);

    // A pull request heard before 0047 (its head repository unknown) kept the deletion; its close, which names a fork, judges the deletion again as any close does.
    const known = await issue('Yard gate stays shut');
    await put(known.key, 'Code review');
    await pushed(known, 'gate');
    const old = pr({ title: 'Gate timer', head: branchOf(known, 'gate') });
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, old));
    await deleted(known, 'gate');
    expect(await statusOf(known.key)).toBe('Code review');
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        {
          ...old,
          state: 'closed',
          closedAt: later(2),
          headRepo: { id: 5500999, fullName: 'tom-r/dispatch-web' },
        },
        'closed',
      ),
    );
    expect(await statusOf(known.key)).toBe('To do');

    const keys = [open, merged, pushFirst, closeFirst].map((i) => i.key);
    expect((await runs()).filter((r) => keys.includes(r.key))).toEqual([
      { key: open.key, state: 'skipped', reason: 'other_pr_open' },
      { key: merged.key, state: 'skipped', reason: 'merged_elsewhere' },
      { key: pushFirst.key, state: 'moved', reason: null },
      { key: closeFirst.key, state: 'moved', reason: null },
    ]);

    // The new branch's pull request closed without merging too: the old branch's deletion, which stayed for it, is judged again and gives the work up.
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...moved, state: 'closed', closedAt: later(2) }, 'closed'),
    );
    expect(await statusOf(open.key)).toBe('To do');
    expect(await moves(open)).toBe(1);
  });

  it('moves with the first rule that fits, moves eighty issues of one pull request in batches, and never a repository the project does not tick', async () => {
    await add(draft({ basePattern: 'main', to: 'Code review' }), draft({ to: 'In progress' }));
    const many = [];
    for (let n = 0; n < 80; n++) many.push(await issue(`Depot task ${n}`));
    await send(
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, pr({ title: many.map((i) => i.key).join(' ') })),
    );
    const moved = await one(
      sql<{
        n: number;
      }>`select count(*)::int as n from issue i join status s on s.id = i.status_id where s.name = 'Code review' and i.id = any(${many.map((i) => i.id)}::uuid[])`,
    );
    expect(moved.n).toBe(80);
    const other: Repo = { id: 5500999, fullName: 'dispatch-team/depot-tools' };
    await seedConnection(f.app, f.anna, [DISPATCH_WEB, DISPATCH_API, other]);
    const item = await issue('Depot tool forgets its port');
    await send('pull_request', pullRequestEvent(other, pr({ title: `${item.key} Port` })));
    expect(await statusOf(item.key)).toBe('To do');
  });

  it('puts a rule’s move back for any Member who may move the issue; the same event never moves it again, a later move refuses it', async () => {
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    // A Viewer only where the organisation does not work in the project: an organisation Member is a Member in an organisation project whatever the binding says.
    await rows(sql`update project set visibility = 'private' where key = 'DSP' returning id`);
    const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    await as(f.anna).put(`/projects/DSP/members/${olek.userId}`, { role: 'Viewer' }).expect(200);
    try {
      await add(draft({ to: 'Code review' }));
      const item = await issue('Route sheet loses its stops');
      const opened = pr({ title: `${item.key} Keep stops` });
      await send('pull_request', pullRequestEvent(DISPATCH_WEB, opened));
      const { request_id: move } = await one(
        sql<{
          request_id: string;
        }>`select request_id from issue_event where issue_id = ${item.id} and kind = 'transitioned'`,
      );
      // A Viewer may not move the issue, so may not put a rule's move back either.
      await as(olek).post('/projects/DSP/undo', { key: item.key, move }).expect(403);
      expect(await statusOf(item.key)).toBe('Code review');
      await as(tom).post('/projects/DSP/undo', { key: item.key, move }).expect(200);
      expect(await statusOf(item.key)).toBe('To do');
      // A second person's Put back of the same move reads as done, to one who may move the issue only.
      await as(olek).post('/projects/DSP/undo', { key: item.key, move }).expect(403);
      await as(f.anna).post('/projects/DSP/undo', { key: item.key, move }).expect(200);
      expect(await statusOf(item.key)).toBe('To do');
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, { ...opened, updatedAt: later() }, 'ready_for_review'),
      );
      expect(await statusOf(item.key)).toBe('To do');
      // A new pull request moves it again; a person's later move then refuses its Put back.
      await send(
        'pull_request',
        pullRequestEvent(DISPATCH_WEB, pr({ title: `${item.key} Again`, updatedAt: later() })),
      );
      expect(await statusOf(item.key)).toBe('Code review');
      const { request_id: next } = await one(
        sql<{
          request_id: string;
        }>`select request_id from issue_event where issue_id = ${item.id} and kind = 'transitioned' and actor_kind = 'automation' order by id desc limit 1`,
      );
      const { version } = (await as(f.anna).get(`/issues/${item.key}`).expect(200)).body as {
        version: number;
      };
      await as(f.anna)
        .post(`/issues/${item.key}/transition`, { version, toStatusId: status.get('In QA') })
        .expect(200);
      const refused = await as(tom)
        .post('/projects/DSP/undo', { key: item.key, move: next })
        .expect(409);
      expect(refused.body.code).toBe('moved_meanwhile');
    } finally {
      await as(f.anna).delete(`/projects/DSP/members/${tom.userId}`).expect(204);
      await as(f.anna).delete(`/projects/DSP/members/${olek.userId}`).expect(204);
      await rows(
        sql`update project set visibility = 'organisation' where key = 'DSP' returning id`,
      );
    }
  });

  it('works a run a crash left pending at the next delivery', async () => {
    const [rule] = (await add(draft({ to: 'Code review' }))).rules;
    const item = await issue('Depot printer jams');
    const opened = pr({ title: `${item.key} Unjam` });
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { ...opened, title: 'Unjam' }),
    );
    await f.app.get(RuleRunner).idle();
    const { id } = await one(
      sql<{ id: string }>`select id from code_pull_request where number = ${opened.number}`,
    );
    // As if the process stopped between the delivery's commit and its run.
    await rows(
      sql`insert into code_rule_run (rule_id, issue_id, subject, occurred_at, cause) values (${rule!.id}, ${item.id}, ${`pr:${id}`}, now(), ${JSON.stringify(causeOf('pr_ready'))}) returning id`,
    );
    await rows(
      sql`insert into code_issue_link (issue_id, pull_request_id, source) values (${item.id}, ${id}, 'title') returning id`,
    );
    expect(await statusOf(item.key)).toBe('To do');
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, pr({ title: 'Unrelated work' })));
    expect(await statusOf(item.key)).toBe('Code review');
  });

  it('switches a rule off when its status is retired or its environment removed', async () => {
    const { version } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
      version: number;
    };
    await as(f.anna)
      .post('/projects/DSP/environments', {
        version,
        name: 'production',
        repositoryId: ids.get(DISPATCH_WEB.id),
        branch: 'production',
      })
      .expect(201);
    const env = await one(
      sql<{ id: string }>`select id from code_environment where name = 'production'`,
    );
    await add(
      draft({ trigger: 'reached', environmentId: env.id, to: 'Done' }),
      draft({ to: 'In QA' }),
    );
    const { version: v2 } = (await as(f.anna).get('/projects/DSP/code').expect(200)).body as {
      version: number;
    };
    await as(f.anna).delete(`/projects/DSP/environments/${env.id}?version=${v2}`).expect(200);
    // The rules answer the project's configuration version, as the settings do.
    const settings = await rules();
    const retired = await as(f.anna).post(`/projects/DSP/statuses/${status.get('In QA')}/retire`, {
      version: settings.version,
      moveTo: status.get('In progress'),
    });
    expect(retired.status).toBe(200);
    const read = await rules();
    expect(read.rules.map((r) => [r.name, r.enabled, r.offReason, r.environment])).toEqual([
      ['Reached an environment', false, 'environment_removed', null],
      ['Ready for review', false, 'status_retired', null],
    ]);
    const item = await issue('Depot doors stay open');
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, pr({ title: `${item.key} Doors` })));
    expect(await statusOf(item.key)).toBe('To do');
  });

  it('tries a draft on recent code without storing anything, and reads rules to assistants', async () => {
    const item = await issue('Signature pad lags');
    const merged = pr({ title: `${item.key} Faster pad` });
    await put(item.key, 'Code review');
    await send('pull_request', pullRequestEvent(DISPATCH_WEB, merged));
    const at = '2026-12-02T14:02:00Z';
    await send(
      'pull_request',
      pullRequestEvent(
        DISPATCH_WEB,
        { ...merged, merged: { at, by: 'jan-s', sha: sha('pad') }, updatedAt: at },
        'closed',
      ),
    );
    const before = await runs();
    const tried = codeRuleTrialsSchema.parse(
      (
        await as(f.anna)
          .post('/projects/DSP/code/rules/preview', {
            rule: draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }),
          })
          .expect(200)
      ).body,
    );
    expect(tried.openNow).toBe(false);
    expect(tried.trials.find((t) => t.issue.key === item.key)).toMatchObject({
      outcome: 'move',
      from: 'Code review',
      to: 'Ready for QA',
      at: '2026-12-02T14:02:00.000Z',
      cause: { number: merged.number },
    });
    expect(await runs()).toEqual(before);
    await as(f.piotr)
      .post('/projects/DSP/code/rules/preview', { rule: draft({ to: 'Code review' }) })
      .expect(403);

    const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    try {
      expect((await callTool(mcp, 'get_project_schema', { project: 'DSP' })).text).toContain(
        'Rules from the code: none, wilco moves no issue by itself.',
      );
      await add(draft({ trigger: 'pr_merged', basePattern: 'main', to: 'Ready for QA' }));
      expect((await callTool(mcp, 'get_project_schema', { project: 'DSP' })).text).toContain(
        'Rules from the code:\n- When a pull request is merged into main, move it to Ready for QA. Only forward. On.',
      );
      const moving = await issue('Signature pad blinks');
      await put(moving.key, 'Code review');
      await send(
        'pull_request',
        pullRequestEvent(
          DISPATCH_WEB,
          pr({
            title: `${moving.key} No blink`,
            merged: { at: later(), by: 'maja-w', sha: sha('blink') },
          }),
          'closed',
        ),
      );
      expect((await callTool(mcp, 'get_issue_history', { key: moving.key })).text).toMatch(
        /Rule Merged into main \(#\d+ by maja-w\), automation: /,
      );
    } finally {
      await mcp.close();
    }
  });
});
