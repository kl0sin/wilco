import {
  type CodeRelease,
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
  codeReleaseSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import {
  connect,
  eventRows,
  holdingProject,
  rows,
  TEST_MIGRATION_URL,
  untilWaiting,
} from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { DISPATCH_WEB, pushEvent, seedConnection, sendWebhook, sha } from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Two people planning at once (release planning design, "Locks"): every release write takes the project's row first and, by environments, staging's row after it, as arrivals take it. Depot floor (DPF) ships by Done; Dispatch (DSP) moves code from dev to staging to production on dispatch-web.
describe('release planning races', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const done = (id: string) =>
    rows(
      sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'Done'), resolved_at = now() where id = ${id}::uuid`,
    );
  const where = async (key: string) =>
    codeIssueEnvironmentsSchema.parse(
      (await as(f.anna).get(`/issues/${key}/environments`).expect(200)).body,
    );
  // Holds a row `for update` in a transaction of its own, starts the requests one by one once each waits, then lets them go.
  async function holding<T>(
    lock: ReturnType<typeof sql>,
    requests: (() => PromiseLike<T>)[],
  ): Promise<T[]> {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await lock.execute(trx);
      const answers: Promise<T>[] = [];
      for (const [at, request] of requests.entries()) {
        answers.push(Promise.resolve(request()));
        await untilWaiting(at + 1);
      }
      await trx.commit().execute();
      return await Promise.all(answers);
    } finally {
      await db.destroy();
    }
  }
  const projectRow = (key: string) => sql`select id from project where key = ${key} for update`;

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name] of [
      ['DPF', 'Depot floor'],
      ['DSP', 'Dispatch'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility: 'organisation' })
        .expect(201);
    const ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB]);
    const version = async () =>
      codeProjectSchema.parse((await as(f.anna).get('/projects/DSP/code').expect(200)).body)
        .version;
    await as(f.anna)
      .put('/projects/DSP/code/repositories', {
        version: await version(),
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    for (const [name, branch] of [
      ['dev', 'main'],
      ['staging', 'release/staging'],
      ['production', 'production'],
    ])
      await as(f.anna)
        .post('/projects/DSP/environments', {
          version: await version(),
          name,
          repositoryId: ids.get(DISPATCH_WEB.id),
          branch,
        })
        .expect(201);
  });
  afterAll(() => f?.app.close());

  it('plans two releases with the default name at once: two names', async () => {
    const answers = await holding(projectRow('DPF'), [
      () => as(f.piotr).post('/projects/DPF/releases', {}),
      () => as(f.anna).post('/projects/DPF/releases', {}),
    ]);
    expect(answers.map((a) => a.status)).toEqual([201, 201]);
    expect(answers.map((a) => (a.body as CodeRelease).name).sort()).toEqual(['1.1', '1.2']);
  });

  it('ships twice at once: one ships, the other finds it is no longer the next', async () => {
    const one = await seedIssue('DPF', 'Label printer queue', f.anna.userId);
    await done(one.id);
    const ship = () => as(f.piotr).post('/projects/DPF/releases/1.0/ship', { unfinished: 'move' });
    const answers = await holding(projectRow('DPF'), [ship, ship]);
    expect(answers.map((a) => a.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((a) => a.status === 409)?.body.code).toBe('release_not_next');
  });

  it('sets a release during a Ship: the issue ends shipped or moved, never in no release unseen', async () => {
    const late = await seedIssue('DPF', 'Forklift log', f.anna.userId);
    const finished = await seedIssue('DPF', 'Dock doors', f.anna.userId);
    await done(finished.id);
    const answers = await holding(projectRow('DPF'), [
      () => as(f.piotr).post('/projects/DPF/releases/1.1/ship', { unfinished: 'move' }),
      () => as(f.anna).put('/projects/DPF/release-issues', { release: '1.1', keys: [late.key] }),
    ]);
    // The Ship went first: 1.1 is cut, so the plan is refused and the issue is in no release, as asked of nobody.
    // Either order leaves no unseen loss: planned first, it would have been carried to 1.2.
    const [shipped, planned] = answers;
    expect(shipped?.status).toBe(200);
    if (planned?.status === 200) expect((await where(late.key)).release?.name).toBe('1.2');
    else {
      expect(planned?.body.code).toBe('release_not_planned');
      expect((await where(late.key)).release).toBeNull();
    }
    // Planned first, then the Ship: it moves with the unfinished work and its history says so.
    const second = await seedIssue('DPF', 'Gate passes', f.anna.userId);
    const third = await seedIssue('DPF', 'Yard map', f.anna.userId);
    await done(third.id);
    const [plan, ship] = await holding(projectRow('DPF'), [
      () => as(f.anna).put('/projects/DPF/release-issues', { release: '1.2', keys: [second.key] }),
      () => as(f.piotr).post('/projects/DPF/releases/1.2/ship', { unfinished: 'move' }),
    ]);
    expect([plan?.status, ship?.status]).toEqual([200, 200]);
    expect((await where(second.key)).release?.state).toBe('planned');
    expect(
      (await eventRows(second.id)).filter((e) => e.field_key === 'release').map((e) => e.meta),
    ).toEqual([
      expect.objectContaining({ before: expect.anything() }),
      expect.objectContaining({ shipped: '1.2' }),
    ]);
  });

  it('writes the suggestion of an issue planned while it arrives, whichever goes first', async () => {
    await as(f.piotr).post('/projects/DSP/releases', { name: '1.1' }).expect(201);
    const issue = await seedIssue('DSP', 'Driver breaks', f.anna.userId);
    const staging = sql`select e.id from code_environment e join project p on p.id = e.project_id where p.key = 'DSP' and e.name = 'staging' for update`;
    await holding(staging, [
      () => as(f.piotr).put('/projects/DSP/release-issues', { release: '1.1', keys: [issue.key] }),
      () =>
        sendWebhook(
          f.app,
          'push',
          pushEvent(DISPATCH_WEB, 'release/staging', [
            { sha: sha('breaks'), message: `${issue.key} driver breaks` },
          ]),
        ),
    ]);
    expect((await where(issue.key)).suggestion).toMatchObject({
      from: '1.1',
      to: '1.0',
      answer: null,
    });
  });

  // Every release write checks the caller again under the project's lock (security review A2-1): a right lost while the write waits stops it with nothing written.
  it('refuses a release write whose rights went while it waited', async () => {
    const plans = () =>
      rows(
        sql`select count(*)::int as n from code_release where project_id = (select id from project where key = 'DPF')`,
      );
    const before = await plans();
    const role = (to: string) =>
      sql`update role_binding set role = ${to} where principal_id = ${f.piotr.userId}::uuid and scope_id = (select id from project where key = 'DPF')`;
    await as(f.anna).put(`/projects/DPF/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    const lowered = await holdingProject(
      (trx) => role('Viewer').execute(trx),
      () => as(f.piotr).post('/projects/DPF/releases', {}),
      'DPF',
    );
    await as(f.anna).delete(`/projects/DPF/members/${f.piotr.userId}`).expect(204);
    expect([lowered.status, lowered.body.code]).toEqual([403, 'forbidden']);
    // Made private meanwhile, the bindings untouched: Piotr no longer reads it.
    const planned = codeReleaseSchema.parse(
      (await as(f.anna).get('/projects/DPF/releases/1.2').expect(200)).body,
    );
    const hidden = await holdingProject(
      (trx) => sql`update project set visibility = 'private' where key = 'DPF'`.execute(trx),
      () =>
        as(f.piotr).patch('/projects/DPF/releases/1.2', {
          version: planned.version,
          description: 'Raced',
        }),
      'DPF',
    );
    await rows(sql`update project set visibility = 'organisation' where key = 'DPF'`);
    expect([hidden.status, hidden.body.code]).toEqual([404, 'project_not_found']);
    const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    const revoked = await holdingProject(
      (trx) =>
        sql`update api_token set revoked_at = now() where id = ${token.token.id}::uuid`.execute(
          trx,
        ),
      () => callTool(mcp, 'create_release', { project: 'DPF' }),
      'DPF',
    );
    expect(revoked.isError).toBe(true);
    expect(await plans()).toEqual(before);
    expect(
      await rows(
        sql`select description, version from code_release where name = '1.2' and project_id = (select id from project where key = 'DPF')`,
      ),
    ).toEqual([{ description: planned.description, version: planned.version }]);
  });

  it('answers one suggestion twice at once: one answer is recorded', async () => {
    const release = codeReleaseSchema.parse(
      (await as(f.anna).get('/projects/DSP/releases/1.0').expect(200)).body,
    );
    const [s] = release.suggestions;
    const answers = await holding(projectRow('DSP'), [
      () => as(f.piotr).post(`/projects/DSP/release-suggestions/${s!.id}`, { answer: 'move' }),
      () => as(f.anna).post(`/projects/DSP/release-suggestions/${s!.id}`, { answer: 'keep' }),
    ]);
    expect(answers.map((a) => a.status)).toEqual([200, 409]);
    expect(answers[1]?.body.code).toBe('suggestion_answered');
    expect(
      await rows(sql`select answer from code_release_suggestion where id = ${s!.id}::uuid`),
    ).toEqual([{ answer: 'move' }]);
  });
});
