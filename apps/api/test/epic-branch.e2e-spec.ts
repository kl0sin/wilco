import { type Issue, issueSchema, projectDetailSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import {
  type CommitArg,
  DISPATCH_API,
  DISPATCH_WEB,
  pushEvent,
  type Repo,
  seedConnection,
  sendWebhook,
  sha,
} from './support/github.js';
import { client, type Person } from './support/http.js';

// The epic's branch (design 2026-12-18-wilco-epic-branch; plan tasks 1 to 3): what is stored for it, the read GET /issues/:key/epic-branch, and setting it by hand. Dispatch (DSP) uses dispatch-web and dispatch-api; its epic DSP-180 "Driver app works offline in tunnels and car parks" has the children DSP-221 onwards.

const EPIC = 'Driver app works offline in tunnels and car parks';

describe("the epic's branch", () => {
  let f: Fleet;
  let ids: Map<number, string>;
  let epicTypeId: string;
  let epic: Issue;
  const as = (who: Person) => client(f.app, who);
  const push = (repo: Repo, branch: string, commits: readonly CommitArg[]) =>
    sendWebhook(f.app, 'push', pushEvent(repo, branch, commits)).expect(200);
  const create = async (body: object, key = 'DSP'): Promise<Issue> =>
    issueSchema.parse((await as(f.anna).post(`/projects/${key}/issues`, body).expect(201)).body);
  // The next issue of the project is numbered `n`.
  const numberFrom = (n: number, key = 'DSP') =>
    rows(sql`update project set next_issue_number = ${n} where key = ${key}`);
  const firstPushes = (branch: string, shas: readonly string[]) =>
    rows(sql<{ sha: string; first_push: boolean | null }>`
      select c.sha, bc.first_push from code_branch_commit bc
      join code_branch b on b.id = bc.branch_id join code_commit c on c.id = bc.commit_id
      where b.name = ${branch} and c.sha = any(${shas}::text[])`);

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', {
        key: 'DSP',
        name: 'Dispatch',
        template: 'software',
        visibility: 'organisation',
      })
      .expect(201);
    epicTypeId = projectDetailSchema
      .parse((await as(f.anna).get('/projects/DSP').expect(200)).body)
      .types.find((type) => type.level === 'epic')!.id;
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
    await numberFrom(180);
    epic = await create({ title: EPIC, typeId: epicTypeId });
    expect(epic.key).toBe('DSP-180');
  });
  afterAll(() => f?.app.close());

  describe('what is stored', () => {
    it('a push records which commits were first pushed', async () => {
      const commits = ['one', 'two', 'three'].map((word) => ({
        sha: sha(`first-push:${word}`),
        message: `Offline queue, ${word}`,
      }));
      await sendWebhook(
        f.app,
        'push',
        pushEvent(DISPATCH_WEB, 'feature/dsp-180-offline', [
          commits[0]!,
          commits[1]!,
          { ...commits[2]!, distinct: false },
        ]),
      ).expect(200);
      const stored = await firstPushes(
        'feature/dsp-180-offline',
        commits.map((c) => c.sha),
      );
      expect(commits.map((c) => stored.find((row) => row.sha === c.sha)?.first_push)).toEqual([
        true,
        true,
        false,
      ]);
    });

    it('a branch set by hand keeps every commit from then on', async () => {
      await rows(sql`
        insert into epic_branch (issue_id, repository_id, branch, set_by)
        values (${epic.id}::uuid, ${ids.get(DISPATCH_WEB.id)!}::uuid, 'release/offline-sync', ${f.anna.userId}::uuid)`);
      const commits = (branch: string) =>
        ['Tidy the sync worker', 'Bump the map library'].map((message) => ({
          sha: sha(`${branch}:${message}`),
          message,
        }));
      await push(DISPATCH_WEB, 'release/offline-sync', commits('release/offline-sync'));
      await push(DISPATCH_WEB, 'release/other', commits('release/other'));
      expect(
        await firstPushes(
          'release/offline-sync',
          commits('release/offline-sync').map((c) => c.sha),
        ),
      ).toHaveLength(2);
      const elsewhere = commits('release/other').map((c) => c.sha);
      expect(
        await rows(sql`select sha from code_commit where sha = any(${elsewhere}::text[])`),
      ).toEqual([]);
      expect(await rows(sql`select id from code_branch where name = 'release/other'`)).toEqual([]);
      await rows(sql`delete from epic_branch`);
    });
  });
});
