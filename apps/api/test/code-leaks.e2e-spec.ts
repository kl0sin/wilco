import {
  codeEpicBranchSchema,
  codeIssueSchema,
  codeProjectSchema,
  issueSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import type request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  DISPATCH_WEB,
  pullRequestEvent,
  pushEvent,
  type Repo,
  seedConnection,
  sendWebhook,
  WEBHOOK_SECRET,
} from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue, setDeleted } from './support/links.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Nobody learns an issue's code they may not read (code and releases design, "Privacy"; plan, delivery 1, task 12). Dispatch (DSP) is read by the whole organisation and uses dispatch-web; Harbour (HRB) is private, uses harbour-api, and binds Jan S. as a Member and Piotr as a Viewer; Tom R. is an organisation Member with no binding in Harbour.
const HARBOUR_API: Repo = { id: 5500401, fullName: 'dispatch-team/harbour-api' };

describe('code leaks', () => {
  let f: Fleet;
  let tom: Person;
  let jan: Person;
  let ids: Map<number, string>;
  let hidden: { id: string; key: string };
  const as = (who: Person) => client(f.app, who);
  const seen = (response: request.Response) => ({
    status: response.status,
    text: response.text,
    type: response.headers['content-type'],
  });
  const version = async (key: string) =>
    codeProjectSchema.parse((await as(f.anna).get(`/projects/${key}/code`).expect(200)).body)
      .version;

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility })
        .expect(201);
    await as(f.anna).put(`/projects/HRB/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(f.anna).put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB, HARBOUR_API]);
    for (const [key, repo] of [
      ['DSP', DISPATCH_WEB],
      ['HRB', HARBOUR_API],
    ] as const)
      await as(f.anna)
        .put(`/projects/${key}/code/repositories`, {
          version: await version(key),
          repositoryIds: [ids.get(repo.id)],
        })
        .expect(200);
    hidden = await seedIssue('HRB', 'Berth plan for the night shift', f.anna.userId);
    await sendWebhook(
      f.app,
      'push',
      pushEvent(HARBOUR_API, `feature/${hidden.key}-berths`, [{ message: 'Plan the berths' }]),
    ).expect(200);
  });
  afterAll(() => f?.app.close());

  it("answers a hidden issue's code and a hidden project's code exactly as missing ones, writing nothing", async () => {
    const before = (await auditRows()).length;
    const pairs = [
      ['get', `/issues/${hidden.key}/code`, '/issues/HRB-9999/code', '/issues/NOPE-1/code'],
      ['get', '/projects/HRB/code', '/projects/NOPE/code'],
      ['patch', '/projects/HRB/code', '/projects/NOPE/code'],
      ['put', '/projects/HRB/code/repositories', '/projects/NOPE/code/repositories'],
    ] as const;
    for (const [method, ...paths] of pairs) {
      const answers = [];
      for (const path of paths)
        answers.push(
          seen(
            method === 'get'
              ? await as(tom).get(path)
              : await as(tom)[method](path, {
                  version: 1,
                  ...(method === 'patch' ? { branchPrefix: 'x/' } : { repositoryIds: [] }),
                }),
          ),
        );
      expect(answers[0]?.status, paths[0]).toBe(404);
      for (const answer of answers.slice(1)) expect(answer, paths[0]).toEqual(answers[0]);
    }
    expect((await auditRows()).length).toBe(before);
    // Its readers see it: a Viewer reads, and only reads.
    expect(
      codeIssueSchema.parse((await as(f.piotr).get(`/issues/${hidden.key}/code`).expect(200)).body)
        .branches,
    ).toHaveLength(1);
    await as(f.piotr)
      .patch('/projects/HRB/code', { version: await version('HRB'), branchPrefix: 'x/' })
      .expect(403);
    await as(jan)
      .patch('/projects/HRB/code', { version: await version('HRB'), branchPrefix: 'x/' })
      .expect(403);
  });

  it("answers a hidden epic's branch exactly as a missing one, and lets its Viewer read it", async () => {
    const epicType = projectDetailSchema
      .parse((await as(f.anna).get('/projects/HRB').expect(200)).body)
      .types.find((type) => type.level === 'epic')!.id;
    const epic = issueSchema.parse(
      (
        await as(f.anna)
          .post('/projects/HRB/issues', { title: 'Berths for the night shift', typeId: epicType })
          .expect(201)
      ).body,
    );
    const before = (await auditRows()).length;
    const body = { repository: DISPATCH_WEB.fullName, branch: 'release/berths' };
    for (const [method, suffix] of [
      ['get', ''],
      ['get', '/choices'],
      ['put', ''],
    ] as const) {
      const answers = [];
      for (const key of [epic.key, 'HRB-9999', 'NOPE-1'])
        answers.push(
          seen(
            method === 'get'
              ? await as(tom).get(`/issues/${key}/epic-branch${suffix}`)
              : await as(tom).put(`/issues/${key}/epic-branch`, body),
          ),
        );
      expect(answers[0]?.status, `${method}${suffix}`).toBe(404);
      for (const answer of answers.slice(1))
        expect(answer, `${method}${suffix}`).toEqual(answers[0]);
    }
    expect((await auditRows()).length).toBe(before);
    expect(
      codeEpicBranchSchema.parse(
        (await as(f.piotr).get(`/issues/${epic.key}/epic-branch`).expect(200)).body,
      ),
    ).toMatchObject({ connected: true, epic: { key: epic.key } });
  });

  it("never links a private project's key through a repository only Dispatch uses", async () => {
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, `feature/${hidden.key}-sneak`, [{ message: `${hidden.key} sneak` }]),
    ).expect(200);
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, { number: 9, title: hidden.key, head: hidden.key }),
    ).expect(200);
    const read = codeIssueSchema.parse(
      (await as(f.anna).get(`/issues/${hidden.key}/code`).expect(200)).body,
    );
    expect(read.branches.map((b) => b.name)).toEqual([`feature/${hidden.key}-berths`]);
    expect([read.pullRequests, read.direct]).toEqual([[], []]);
  });

  it("lets nobody read a deleted issue's code, its project's Owner included", async () => {
    const gone = await seedIssue('DSP', 'Dock 2 shutter', f.anna.userId);
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, `feature/${gone.key}-shutter`, [{ message: 'Shutter' }]),
    ).expect(200);
    await as(f.anna).get(`/issues/${gone.key}/code`).expect(200);
    await setDeleted(gone.id, f.anna.userId);
    const missing = seen(await as(f.anna).get('/issues/DSP-9999/code'));
    expect(seen(await as(f.anna).get(`/issues/${gone.key}/code`))).toEqual(missing);
  });

  it('answers get_issue through a token without the project as for a missing key, and with the code through one that has it', async () => {
    const dsp = await one(sql<{ id: string }>`select id from project where key = 'DSP'`);
    const own = await seedIssue('DSP', 'Route sheet header', f.anna.userId);
    const narrow = await tokenFor(f.app, f.anna, { projectIds: [f.fleet.id] });
    const wide = await tokenFor(f.app, f.anna, { projectIds: [dsp.id] });
    const [a, b] = [
      await mcpClient(f.app, narrow.secret, 'modern'),
      await mcpClient(f.app, wide.secret, 'modern'),
    ];
    try {
      const hiddenAnswer = await callTool(a, 'get_issue', { key: own.key });
      const missingAnswer = await callTool(a, 'get_issue', { key: 'DSP-9999' });
      expect(hiddenAnswer.isError).toBe(true);
      expect(hiddenAnswer.text).toBe(missingAnswer.text);
      const shown = await callTool(b, 'get_issue', { key: own.key });
      expect(shown.text).toContain('Code: none yet.');
      expect(shown.structured?.code).toMatchObject({ connected: true });
    } finally {
      await a.close();
      await b.close();
    }
  });

  it('never answers a secret of the connection, to an Admin or anyone else', async () => {
    const sealed = await one(
      sql<{
        text: string;
      }>`select encode(private_key, 'hex') || encode(webhook_secret, 'hex') || encode(client_secret, 'hex') as text from code_connection`,
    );
    for (const who of [f.anna, f.piotr, tom]) {
      const text = (await as(who).get('/projects/DSP/code').expect(200)).text;
      codeProjectSchema.parse(JSON.parse(text));
      expect(text).not.toContain(WEBHOOK_SECRET);
      expect(text).not.toMatch(/secret|private|pem|client/i);
      expect(text).not.toContain(sealed.text.slice(0, 24));
    }
  });

  it("refuses a repository of another organisation's installation with the unknown id's 404, writing nothing", async () => {
    const foreign = await one(sql<{ id: string }>`
      with org as (insert into organisation (name) values ('Other organisation') returning id),
      conn as (
        insert into code_connection (org_id, github_url, api_url, app_id, slug, client_id, account, private_key, webhook_secret, client_secret)
        select id, 'https://github.com', 'https://api.github.com', 515151, 'wilco-other', 'Iv1.other', 'other-team', '\\x00', '\\x00', '\\x00' from org returning id),
      inst as (insert into code_installation (connection_id, github_id, account) select id, 515152, 'other-team' from conn returning id)
      insert into code_repository (installation_id, github_id, full_name) select id, 515153, 'other-team/secret' from inst returning id`);
    try {
      const v = await version('DSP');
      const send = (repositoryId: string) =>
        as(f.anna).put('/projects/DSP/code/repositories', {
          version: v,
          repositoryIds: [repositoryId],
        });
      const theirs = seen(await send(foreign.id));
      expect(theirs.status).toBe(404);
      expect(theirs).toEqual(seen(await send('019aa0c0-0000-7000-8000-00000000dead')));
      expect(await version('DSP')).toBe(v);
    } finally {
      await rows(sql`delete from code_repository where github_id = 515153`);
      await rows(sql`delete from code_installation where github_id = 515152`);
      await rows(sql`delete from code_connection where app_id = 515151`);
      await rows(sql`delete from organisation where name = 'Other organisation'`);
    }
  });

  it("never offers nor takes a private project's branch through a repository it shares with Dispatch", async () => {
    // Harbour now uses dispatch-web too; its epic's branch there names its key and its child's pull request goes into it.
    await as(f.anna)
      .put('/projects/HRB/code/repositories', {
        version: await version('HRB'),
        repositoryIds: [ids.get(HARBOUR_API.id), ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    const epicTypeOf = async (key: string) =>
      projectDetailSchema
        .parse((await as(f.anna).get(`/projects/${key}`).expect(200)).body)
        .types.find((type) => type.level === 'epic')!.id;
    const make = async (key: string, body: object) =>
      issueSchema.parse((await as(f.anna).post(`/projects/${key}/issues`, body).expect(201)).body);
    const pricing = await make('HRB', {
      title: 'Northwind berth pricing',
      typeId: await epicTypeOf('HRB'),
    });
    const night = await make('HRB', { title: 'Price the night berths', parentId: pricing.id });
    const hiddenBranch = `feature/${pricing.key.toLowerCase()}-northwind-berth-pricing`;
    await sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, hiddenBranch, [{ message: 'Price the night berths at 40 a tonne' }]),
    ).expect(200);
    await sendWebhook(
      f.app,
      'pull_request',
      pullRequestEvent(DISPATCH_WEB, {
        number: 961,
        title: `${night.key} Price the night berths`,
        head: `feature/${night.key.toLowerCase()}-night`,
        base: hiddenBranch,
      }),
    ).expect(200);
    const offline = await make('DSP', {
      title: 'Driver app works offline',
      typeId: await epicTypeOf('DSP'),
    });
    const choices = (await as(tom).get(`/issues/${offline.key}/epic-branch/choices`).expect(200))
      .body as { repositories: { repository: string; offered: string[] }[] };
    expect(choices.repositories.flatMap((r) => r.offered)).not.toContain(hiddenBranch);
    const refused = async (branch: string) =>
      seen(
        await as(tom).put(`/issues/${offline.key}/epic-branch`, {
          repository: DISPATCH_WEB.fullName,
          branch,
        }),
      );
    const hiddenAnswer = await refused(hiddenBranch);
    expect(hiddenAnswer.status).toBe(422);
    expect(JSON.parse(hiddenAnswer.text)).toMatchObject({ fields: { branch: 'not_offered' } });
    expect(await refused('release/nobody-has-this-branch')).toEqual(hiddenAnswer);
    expect(
      codeEpicBranchSchema.parse(
        (await as(tom).get(`/issues/${offline.key}/epic-branch`).expect(200)).body,
      ).repositories,
    ).toEqual([]);
  });
});
