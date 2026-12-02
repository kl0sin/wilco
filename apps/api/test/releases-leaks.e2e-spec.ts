import {
  codeIssueEnvironmentsSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseSchema,
  codeReleasesSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import type request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { pushEvent, type Repo, seedConnection, sendWebhook, sha } from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue, setDeleted } from './support/links.js';

// Nobody learns environments or releases they may not read, and nobody but a project Member or Admin cuts or writes (code and releases design, "Privacy"; plan, delivery 3, task 7). Dispatch (DSP) is read by the whole organisation and Harbour (HRB) is private, binding Piotr as a Viewer; both use dispatch-web, each with its own staging (release/staging) and production; Harbour also uses harbour-api. Tom R. is an organisation Member with no binding in Harbour.
const DISPATCH_WEB: Repo = { id: 5500101, fullName: 'dispatch-team/dispatch-web' };
const HARBOUR_API: Repo = { id: 5500401, fullName: 'dispatch-team/harbour-api' };

describe('environment and release leaks', () => {
  let f: Fleet;
  let tom: Person;
  let ids: Map<number, string>;
  let hidden: { id: string; key: string };
  let ours: { id: string; key: string };
  let gone: { id: string; key: string };
  const as = (who: Person) => client(f.app, who);
  const seen = (response: request.Response) => ({
    status: response.status,
    text: response.text,
    type: response.headers['content-type'],
  });
  const code = async (key: string) =>
    codeProjectSchema.parse((await as(f.anna).get(`/projects/${key}/code`).expect(200)).body);
  const push = (branch: string, message: string) =>
    sendWebhook(
      f.app,
      'push',
      pushEvent(DISPATCH_WEB, branch, [{ sha: sha(`${branch}:${message}`), message }]),
    ).expect(200);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility })
        .expect(201);
    await as(f.anna).put(`/projects/HRB/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    ids = await seedConnection(f.app, f.anna, [DISPATCH_WEB, HARBOUR_API]);
    for (const [key, repos] of [
      ['DSP', [DISPATCH_WEB]],
      ['HRB', [DISPATCH_WEB, HARBOUR_API]],
    ] as const) {
      await as(f.anna)
        .put(`/projects/${key}/code/repositories`, {
          version: (await code(key)).version,
          repositoryIds: repos.map((r) => ids.get(r.id)),
        })
        .expect(200);
      for (const [name, branch] of [
        ['staging', 'release/staging'],
        ['production', 'production'],
      ])
        await as(f.anna)
          .post(`/projects/${key}/environments`, {
            version: (await code(key)).version,
            name,
            repositoryId: ids.get(DISPATCH_WEB.id),
            branch,
          })
          .expect(201);
    }
    hidden = await seedIssue('HRB', 'Berth plan for the night shift', f.anna.userId);
    ours = await seedIssue('DSP', 'Route sheet margins', f.anna.userId);
    gone = await seedIssue('DSP', 'Old depot list', f.anna.userId);
    // One push names a Harbour key and Dispatch keys on the branch both projects read.
    await push('release/staging', `${hidden.key} ${ours.key} ${gone.key} berths and margins`);
    await as(f.anna).post('/projects/HRB/releases', {}).expect(201);
    await as(f.anna).post('/projects/DSP/releases', {}).expect(201);
  });
  afterAll(() => f?.app.close());

  it('answers hidden environments and releases exactly as missing ones, writing nothing', async () => {
    const before = (await auditRows()).length;
    const env = (await code('HRB')).environments[0]!.id;
    const pairs = [
      [
        'get',
        `/issues/${hidden.key}/environments`,
        '/issues/HRB-9999/environments',
        '/issues/NOPE-1/environments',
      ],
      ['get', '/projects/HRB/releases', '/projects/NOPE/releases'],
      ['get', '/projects/HRB/releases/1.0', '/projects/NOPE/releases/1.0'],
      ['get', '/projects/HRB/releases/1.0/draft', '/projects/NOPE/releases/1.0/draft'],
      ['post', '/projects/HRB/releases', '/projects/NOPE/releases'],
      ['patch', '/projects/HRB/releases/1.0', '/projects/NOPE/releases/1.0'],
      ['post', '/projects/HRB/environments', '/projects/NOPE/environments'],
      ['put', '/projects/HRB/environments/order', '/projects/NOPE/environments/order'],
      ['patch', `/projects/HRB/environments/${env}`, `/projects/NOPE/environments/${env}`],
      [
        'delete',
        `/projects/HRB/environments/${env}?version=1`,
        `/projects/NOPE/environments/${env}?version=1`,
      ],
    ] as const;
    // A valid body for each route, so the answer is about the project, never the body.
    const bodyFor = (method: string, path: string): object | undefined =>
      method === 'post'
        ? path.endsWith('/releases')
          ? {}
          : { version: 1, name: 'qa', repositoryId: ids.get(DISPATCH_WEB.id), branch: 'qa' }
        : method === 'put'
          ? { version: 1, ids: [env] }
          : method === 'patch'
            ? path.includes('/releases/')
              ? { version: 1, description: 'x' }
              : { version: 1, name: 'qa' }
            : undefined;
    for (const [method, ...paths] of pairs) {
      const answers = [];
      for (const path of paths) {
        const body = bodyFor(method, path);
        answers.push(
          seen(method === 'get' ? await as(tom).get(path) : await as(tom)[method](path).send(body)),
        );
      }
      expect(answers[0]?.status, paths[0]).toBe(404);
      for (const answer of answers.slice(1)) expect(answer, paths[0]).toEqual(answers[0]);
    }
    expect((await auditRows()).length).toBe(before);
  });

  it('lets a Viewer read and only read: no cut, no description, no environment', async () => {
    const before = (await auditRows()).length;
    expect(
      codeReleasesSchema.parse((await as(f.piotr).get('/projects/HRB/releases').expect(200)).body)
        .releases,
    ).toHaveLength(1);
    expect(
      codeIssueEnvironmentsSchema.parse(
        (await as(f.piotr).get(`/issues/${hidden.key}/environments`).expect(200)).body,
      ).release,
    ).toEqual({ name: '1.0', state: 'open' });
    await as(f.piotr).post('/projects/HRB/releases', { name: '9.0' }).expect(403);
    await as(f.piotr)
      .patch('/projects/HRB/releases/1.0', { version: 1, description: 'Mine' })
      .expect(403);
    await as(f.piotr)
      .post('/projects/HRB/environments', {
        version: (await code('HRB')).version,
        name: 'qa',
        repositoryId: ids.get(DISPATCH_WEB.id),
        branch: 'qa',
      })
      .expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.details])).toEqual([
      ['code_release_cut', 'denied', {}],
      ['environment_added', 'denied', {}],
    ]);
    expect((await as(f.anna).get('/projects/HRB/releases/1.0').expect(200)).body.description).toBe(
      '',
    );
  });

  it("never puts a private project's issue in another's release, and drops a deleted issue from every release row", async () => {
    const dsp = codeReleaseSchema.parse(
      (await as(f.anna).get('/projects/DSP/releases/1.0').expect(200)).body,
    );
    expect(dsp.issues.map((i) => i.key)).toEqual([ours.key, gone.key]);
    const hrb = codeReleaseSchema.parse(
      (await as(f.anna).get('/projects/HRB/releases/1.0').expect(200)).body,
    );
    expect(hrb.issues.map((i) => i.key)).toEqual([hidden.key]);
    await setDeleted(gone.id, f.anna.userId);
    const after = codeReleaseSchema.parse(
      (await as(f.anna).get('/projects/DSP/releases/1.0').expect(200)).body,
    );
    expect(after.issues.map((i) => i.key)).toEqual([ours.key]);
    expect(
      codeReleaseDraftSchema.parse(
        (await as(f.anna).get('/projects/DSP/releases/1.0/draft').expect(200)).body,
      ).description,
    ).toBe(`### New\n- Route sheet margins (${ours.key})`);
    const list = codeReleasesSchema.parse(
      (await as(f.anna).get('/projects/DSP/releases').expect(200)).body,
    );
    expect(list.next.issues.map((i) => i.key)).toEqual([ours.key]);
    await as(f.anna).get(`/issues/${gone.key}/environments`).expect(404);
  });

  it("releases by Done only the project's own live issues, hides a private one's as missing, and lets a Viewer only read", async () => {
    // Depot floor (DPF, the organisation's) and Yard (YRD, private, Piotr a Viewer) have no environment: they release by Done.
    for (const [key, name, visibility] of [
      ['DPF', 'Depot floor', 'organisation'],
      ['YRD', 'Yard', 'private'],
    ])
      await as(f.anna)
        .post('/projects', { key, name, template: 'software', visibility })
        .expect(201);
    await as(f.anna).put(`/projects/YRD/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
    const yard = await seedIssue('YRD', 'Gate log for the night shift', f.anna.userId);
    const floor = await seedIssue('DPF', 'Label printer queue', f.anna.userId);
    const deleted = await seedIssue('DPF', 'Old forklift list', f.anna.userId);
    for (const one of [yard, floor, deleted])
      await rows(
        sql`update issue set status_id = (select s.id from status s where s.project_id = issue.project_id and s.name = 'Done'), resolved_at = now() where id = ${one.id}::uuid`,
      );
    await setDeleted(deleted.id, f.anna.userId);
    const next = async (key: string, who: Person = f.anna) =>
      codeReleasesSchema
        .parse((await as(who).get(`/projects/${key}/releases`).expect(200)).body)
        .next.issues.map((i) => i.key);
    expect(await next('DPF')).toEqual([floor.key]);
    expect(await next('YRD')).toEqual([yard.key]);
    // Tom reads Depot floor, and Yard answers as a project that does not exist.
    expect(await next('DPF', tom)).toEqual([floor.key]);
    for (const [method, path, missing] of [
      ['get', '/projects/YRD/releases', '/projects/NOPE/releases'],
      ['post', '/projects/YRD/releases', '/projects/NOPE/releases'],
    ] as const) {
      const hiddenAnswer = seen(await as(tom)[method](path).send({}));
      expect(hiddenAnswer.status).toBe(404);
      expect(hiddenAnswer).toEqual(seen(await as(tom)[method](missing).send({})));
    }
    // A Viewer reads Yard's Next release and cannot cut it.
    expect(await next('YRD', f.piotr)).toEqual([yard.key]);
    const before = (await auditRows()).length;
    await as(f.piotr).post('/projects/YRD/releases', {}).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome])).toEqual([
      ['code_release_cut', 'denied'],
    ]);
    expect(await next('YRD')).toEqual([yard.key]);
    // The cut takes only Depot floor's live Done issue.
    const cut = codeReleaseSchema.parse(
      (await as(f.anna).post('/projects/DPF/releases', {}).expect(201)).body,
    );
    expect(cut.issues.map((i) => i.key)).toEqual([floor.key]);
    expect(await next('YRD')).toEqual([yard.key]);
  });

  it('refuses an environment a repository its project does not use, another project’s included', async () => {
    const { version } = await code('DSP');
    expect(
      (
        await as(f.anna)
          .post('/projects/DSP/environments', {
            version,
            name: 'harbour',
            repositoryId: ids.get(HARBOUR_API.id),
            branch: 'main',
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ repositoryId: 'not_used' });
  });
});
