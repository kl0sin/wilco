import {
  type CodeRelease,
  codeProjectSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  historyPageSchema,
  issueSchema,
  type ProjectDetail,
  portalRequestListSchema,
  portalRequestSchema,
  projectDetailSchema,
  projectSettingsSchema,
  queueSchema,
} from '@wilco/contracts';
import { type RawBuilder, sql } from 'kysely';
import { LateWatch } from '../src/service/late-watch.js';
import { type Desk, startDesk } from './support/customers.js';
import { eventRows, one, rows } from './support/db.js';
import { DISPATCH_WEB, pushEvent, seedConnection, sendWebhook, sha } from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue } from './support/links.js';

type Item = { id: string; key: string };

// Solved when the fix ships (solved-when-shipped design, "Telling"): a request Done while its fix is on its way is held, its customer told once, by the ship that ends the hold, by Done when nothing holds it, or by the minute pass 10 minutes after a hold ended without a ship.
describe('requests told when their fix ships', () => {
  let d: Desk;
  let watch: LateWatch;
  const projects: Record<string, ProjectDetail> = {};
  const as = (who: Person) => client(d.app, who);
  const minutesFrom = (from: Date, minutes: number) => new Date(from.getTime() + minutes * 60_000);

  const itemOf = (company: string, number: number) =>
    one(
      sql<Item>`select i.id, p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
        where r.company_id = ${company}::uuid and r.number = ${number}`,
    );
  // Raises a request in a project as `who`, its first kind, answering its issue.
  const raise = async (title: string, key = 'DSP', who: Person = d.lena): Promise<Item> => {
    const kinds = (await d.service(key)).kinds;
    const sent = await d
      .portal(who)
      .post('/requests', {
        project: projects[key]!.id,
        kind: kinds[0]!.id,
        title,
        message: `${title}, since this morning.`,
      })
      .expect(201);
    return itemOf(who === d.kasia ? d.oakline : d.northwind, sent.body.number as number);
  };
  const team = (title: string, key = 'DSP') => seedIssue(key, title, d.anna.userId);
  const status = (key: string, name: string) =>
    projects[key.split('-')[0]!]!.statuses.find((s) => s.name === name)!.id;
  // Moves the issue as Anna: the move's id.
  const move = async (key: string, name: string, resolution?: string): Promise<string> => {
    const { version } = issueSchema.parse(
      (await as(d.anna).get(`/issues/${key}`).expect(200)).body,
    );
    const answer = await as(d.anna)
      .post(`/issues/${key}/transition`, {
        version,
        toStatusId: status(key, name),
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
    return answer.headers['x-request-id'] as string;
  };
  const link = async (blocker: Item, request: Item): Promise<string> =>
    (
      await as(d.anna)
        .post(`/issues/${blocker.key}/links`, { as: 'blocks', other: request.key })
        .expect(201)
    ).body.id as string;
  // Plans (a release's name, `next`) or takes out (null): the move's id.
  const plan = async (key: string, release: string | null, keys: string[]): Promise<string> =>
    (await as(d.anna).put(`/projects/${key}/release-issues`, { release, keys }).expect(200)).body
      .move as string;
  const nextName = async (key: string) =>
    codeReleasesSchema.parse((await as(d.anna).get(`/projects/${key}/releases`).expect(200)).body)
      .next.name;
  const ship = async (key: string): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (
        await as(d.anna)
          .post(`/projects/${key}/releases/${await nextName(key)}/ship`, { unfinished: 'move' })
          .expect(200)
      ).body,
    );
  const setting = async (key: string, solvedWhen: 'ships' | 'done') =>
    as(d.anna)
      .patch(`/projects/${key}/service`, { version: (await d.service(key)).version, solvedWhen })
      .expect(200);
  // A request held Done by one blocker planned into its project's next release.
  const held = async (title: string, key = 'DSP') => {
    const request = await raise(title, key);
    const fix = await team(`Fix: ${title}`, key);
    const linkId = await link(fix, request);
    await plan(key, 'next', [fix.key]);
    await move(request.key, 'Done');
    return { request, fix, linkId };
  };
  const told = (issueId: string) =>
    one(
      sql<{
        told_at: Date | null;
        told_release_id: string | null;
        hold_ended_at: Date | null;
        resolved_at: Date | null;
      }>`select r.told_at, r.told_release_id, r.hold_ended_at, i.resolved_at from service_request r join issue i on i.id = r.issue_id where r.issue_id = ${issueId}::uuid`,
    );
  const mails = (issueId: string) =>
    rows(
      sql<{
        to: string;
        text: string;
        html: string;
      }>`select "to", text, html from mail_outbox where issue_id = ${issueId}::uuid and kind = 'solved' order by created_at, "to"`,
    );
  const numberOf = async (item: Item) =>
    (
      await one(
        sql<{
          number: number;
        }>`select number from service_request where issue_id = ${item.id}::uuid`,
      )
    ).number;
  // The portal's request and its list, as `who` reads them.
  const portalOf = async (who: Person, item: Item) => {
    const number = await numberOf(item);
    const request = portalRequestSchema.parse(
      (await d.portal(who).get(`/requests/${number}`).expect(200)).body,
    );
    const list = portalRequestListSchema.parse(
      (await d.portal(who).get('/requests').expect(200)).body,
    );
    return { request, row: list.items.find((row) => row.number === number) };
  };
  const queue = async (who: Person, key = 'DSP') =>
    queueSchema.parse((await as(who).get(`/projects/${key}/requests`).expect(200)).body);
  // Renames a project's next release and sets its target, so no other string contains them.
  const nameNext = async (key: string, name: string, target: string) => {
    const next = codeReleaseSchema.parse(
      (await as(d.anna).get(`/projects/${key}/releases/next`).expect(200)).body,
    );
    await as(d.anna)
      .patch(`/projects/${key}/releases/${next.name}`, { version: next.version, name, target })
      .expect(200);
  };
  const releaseId = async (key: string, name: string) =>
    (
      await one(
        sql<{
          id: string;
        }>`select r.id from code_release r join project p on p.id = r.project_id where p.key = ${key} and r.name = ${name}`,
      )
    ).id;
  const toldRows = async (issueId: string) =>
    (await eventRows(issueId)).filter((event) => event.kind === 'request_told');
  // Moves a request's Done and its tell back by whole days, as if both happened then: moving `told_at` alone would make it untold for its Done, so held.
  const daysBack = async (issueId: string, days: number) => {
    await rows(
      sql`update service_request set told_at = told_at - make_interval(days => ${days}) where issue_id = ${issueId}::uuid`,
    );
    await rows(
      sql`update issue set resolved_at = resolved_at - make_interval(days => ${days}) where id = ${issueId}::uuid`,
    );
  };
  // The last day to answer, as the test reads it (decision 3, the owner's call of 2026-12-22): the seventh day after the tell's own day in the zone.
  const lastDayOf = (at: Date, timeZone = 'UTC') => {
    const day = new Date(`${at.toLocaleDateString('en-CA', { timeZone })}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 7);
    return day.toISOString().slice(0, 10);
  };
  // That day as a mail says it: "Tue 29 Dec".
  const mailDay = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const zoneOf = (key: string, zone: string | null) =>
    rows(
      sql`update project_service set time_zone = ${zone} where project_id = ${projects[key]!.id}::uuid`,
    );
  const write = (item: Item, text: string) =>
    numberOf(item).then((number) => d.portal(d.lena).post(`/requests/${number}/replies`, { text }));
  const replyTo = (key: string, body: string) =>
    as(d.anna).post(`/issues/${key}/comments`, { body, visibility: 'public' }).expect(201);
  const repliedMails = (issueId: string) =>
    rows(
      sql<{
        to: string;
      }>`select "to" from mail_outbox where issue_id = ${issueId}::uuid and kind = 'replied'`,
    );

  beforeAll(async () => {
    d = await startDesk();
    watch = d.app.get(LateWatch);
    projects.DSP = d.dsp;
    projects.DPF = d.dpf;
    // The release that ships the first fix has a name no other string contains.
    const first = codeReleaseSchema.parse(
      (await as(d.anna).get('/projects/DSP/releases/next').expect(200)).body,
    );
    await as(d.anna)
      .patch(`/projects/DSP/releases/${first.name}`, { version: first.version, name: 'rc-north' })
      .expect(200);
  });
  afterAll(() => d?.app.close());

  it('holds a request Done while its blocker waits in the next release, and mails once at the ship, with the release', async () => {
    const { request, fix } = await held('Route export leaves out the last stop');
    expect(await mails(request.id)).toEqual([]);
    expect((await told(request.id)).told_at).toBeNull();
    await move(fix.key, 'Done');
    expect(await mails(request.id)).toEqual([]);

    const shipped = await ship('DSP');
    expect(shipped.name).toBe('rc-north');
    const sent = await mails(request.id);
    expect(sent.map((mail) => mail.to)).toEqual(['lena@northwind.example']);
    expect(sent[0]!.text).toContain(
      'Your request 1, “Route export leaves out the last stop”, is solved. The fix is in today’s update.',
    );
    expect(await told(request.id)).toMatchObject({
      told_at: expect.any(Date),
      told_release_id: expect.any(String),
      hold_ended_at: null,
    });
    const northId = await releaseId('DSP', 'rc-north');
    expect((await told(request.id)).told_release_id).toBe(northId);
    expect(await toldRows(request.id)).toEqual([
      expect.objectContaining({
        actor_id: d.anna.userId,
        new_value: northId,
        new_display: 'rc-north',
        meta: { people: ['Lena P.'], closed: false },
      }),
    ]);
    // Nothing tells it again: a pass, now or later.
    await watch.holds();
    await watch.holds(minutesFrom(new Date(), 11));
    expect(await mails(request.id)).toHaveLength(1);
  });

  it('tells at the second of two ships when its fix is in two releases', async () => {
    const request = await raise('Wrong depot on van WX 4420');
    const homeField = await team('Depot field reads the van’s home');
    const vanList = await team('Van list refreshes the depot');
    await link(homeField, request);
    await link(vanList, request);
    const later = codeReleaseSchema.parse(
      (await as(d.anna).post('/projects/DSP/releases', { name: 'rc-south' }).expect(201)).body,
    );
    await plan('DSP', 'next', [homeField.key]);
    await plan('DSP', later.name, [vanList.key]);
    await move(homeField.key, 'Done');
    await move(vanList.key, 'Done');
    await move(request.key, 'Done');
    await ship('DSP');
    expect(await mails(request.id)).toEqual([]);
    expect((await told(request.id)).told_at).toBeNull();
    const second = await ship('DSP');
    expect(second.name).toBe('rc-south');
    expect(await mails(request.id)).toHaveLength(1);
    expect((await told(request.id)).told_release_id).toBe(await releaseId('DSP', 'rc-south'));
  });

  it('tells at Done when nothing holds it, and with the setting When it is Done', async () => {
    const plain = await raise('Proof photos upload twice');
    await move(plain.key, 'Done');
    const sent = await mails(plain.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Your request 3, “Proof photos upload twice”, is solved.');
    expect(sent[0]!.text).not.toContain('update');
    expect(await told(plain.id)).toMatchObject({ told_release_id: null });
    expect((await told(plain.id)).told_at).toEqual((await told(plain.id)).resolved_at);
    expect(await toldRows(plain.id)).toEqual([
      expect.objectContaining({
        actor_id: null,
        new_value: null,
        new_display: null,
        meta: { people: ['Lena P.'], closed: false },
      }),
    ]);

    await setting('DSP', 'done');
    const { request } = await held('Gate 3 scanner offline');
    expect(await mails(request.id)).toHaveLength(1);
    expect((await told(request.id)).told_at).not.toBeNull();
    await setting('DSP', 'ships');
  });

  it('tells a held request moved to a won’t-do status at once, as closed', async () => {
    const { request } = await held('Dock door 4 stuck');
    expect(await mails(request.id)).toEqual([]);
    await move(request.key, 'Closed', "Won't do");
    const sent = await mails(request.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('is closed.');
    expect((await told(request.id)).told_at).not.toBeNull();
    expect((await toldRows(request.id)).map((row) => row.meta)).toEqual([
      { people: ['Lena P.'], closed: true },
    ]);
  });

  it('tells by the pass 10 minutes after a take-out, an unlink, a deleted blocker and the setting switched to Done, and never when the take-out is undone within them', async () => {
    const takenOut = await held('Yard gate log missing');
    const unlinked = await held('Night shift roster blank');
    const deleted = await held('Pallet labels blank');
    const undone = await held('Scale reads zero');
    const switched = await held('Forklift checklist prints blank', 'DPF');
    await watch.holds();
    for (const item of [takenOut, unlinked, deleted, undone, switched])
      expect(await told(item.request.id)).toMatchObject({ told_at: null, hold_ended_at: null });

    await plan('DSP', null, [takenOut.fix.key]);
    await as(d.anna).delete(`/issues/${unlinked.fix.key}/links/${unlinked.linkId}`).expect(204);
    await as(d.anna).delete(`/issues/${deleted.fix.key}`).expect(204);
    const slip = await plan('DSP', null, [undone.fix.key]);
    await setting('DPF', 'done');
    const now = new Date();
    await watch.holds(now);
    for (const item of [takenOut, unlinked, deleted, undone, switched]) {
      expect(await told(item.request.id)).toMatchObject({
        told_at: null,
        hold_ended_at: expect.any(Date),
      });
      expect(await mails(item.request.id)).toEqual([]);
    }
    // Nine minutes on: still nobody.
    await watch.holds(minutesFrom(now, 9));
    expect(await mails(takenOut.request.id)).toEqual([]);

    // The take-out undone within the 10 minutes: held again, and nobody hears.
    await as(d.anna).post('/projects/DSP/undo', { key: undone.fix.key, move: slip }).expect(200);
    expect(await watch.holds(minutesFrom(now, 11))).toBe(4);
    for (const item of [takenOut, unlinked, deleted, switched]) {
      expect(await mails(item.request.id)).toHaveLength(1);
      expect(await told(item.request.id)).toMatchObject({
        told_at: expect.any(Date),
        told_release_id: null,
        hold_ended_at: null,
      });
    }
    expect(await mails(undone.request.id)).toEqual([]);
    expect(await told(undone.request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
    await setting('DPF', 'ships');
  });

  it('tells nobody when the link is put back or the blocker restored within the 10 minutes', async () => {
    const relinked = await held('Dock door sensor stuck');
    const restored = await held('Route sheet prints twice');
    await watch.holds();
    await as(d.anna).delete(`/issues/${relinked.fix.key}/links/${relinked.linkId}`).expect(204);
    await as(d.anna).delete(`/issues/${restored.fix.key}`).expect(204);
    const now = new Date();
    await watch.holds(now);
    for (const item of [relinked, restored])
      expect(await told(item.request.id)).toMatchObject({
        told_at: null,
        hold_ended_at: expect.any(Date),
      });

    // Put back within the 10 minutes: held again, and nobody hears, then or later.
    await link(relinked.fix, relinked.request);
    await as(d.anna).post(`/issues/${restored.fix.key}/restore`).expect(200);
    await watch.holds(minutesFrom(now, 9));
    await watch.holds(minutesFrom(now, 11));
    await watch.holds(minutesFrom(now, 30));
    for (const item of [relinked, restored]) {
      expect(await mails(item.request.id)).toEqual([]);
      expect(await told(item.request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
    }
  });

  it('tells nobody in an archived project until it is unarchived', async () => {
    const { request, fix } = await held('Loading bay signage missing', 'DPF');
    await plan('DPF', null, [fix.key]);
    const version = async () =>
      (await as(d.anna).get('/projects/DPF/settings').expect(200)).body.project
        .configVersion as number;
    await as(d.anna)
      .post('/projects/DPF/archive', { version: await version() })
      .expect(200);
    const now = new Date();
    await watch.holds(now);
    await watch.holds(minutesFrom(now, 11));
    expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
    expect(await mails(request.id)).toEqual([]);

    await as(d.anna)
      .post('/projects/DPF/unarchive', { version: await version() })
      .expect(200);
    await watch.holds(now);
    await watch.holds(minutesFrom(now, 11));
    expect(await mails(request.id)).toHaveLength(1);
    expect((await told(request.id)).told_at).not.toBeNull();
  });

  it('sends nothing again on an Undo of a reopen or a restore', async () => {
    const request = await raise('Driver app logs out every hour');
    await move(request.key, 'Done');
    const first = await told(request.id);
    expect(await mails(request.id)).toHaveLength(1);
    const reopen = await move(request.key, 'In progress');
    await as(d.anna).post('/projects/DSP/undo', { key: request.key, move: reopen }).expect(200);
    expect(await told(request.id)).toEqual(first);
    await as(d.anna).delete(`/issues/${request.key}`).expect(204);
    await as(d.anna).post(`/issues/${request.key}/restore`).expect(200);
    const now = new Date();
    await watch.holds(now);
    await watch.holds(minutesFrom(now, 11));
    expect(await told(request.id)).toEqual(first);
    expect(await mails(request.id)).toHaveLength(1);
    expect(await toldRows(request.id)).toHaveLength(1);
  });

  it('stamps a request told without a mail while its company has no access', async () => {
    const request = await raise('Holiday routes do not open', 'DSP', d.kasia);
    await as(d.anna).delete(`/projects/DSP/service/companies/${d.oakline}`).expect(200);
    await move(request.key, 'Done');
    expect((await told(request.id)).told_at).not.toBeNull();
    expect(await mails(request.id)).toEqual([]);
    expect((await toldRows(request.id)).map((row) => row.meta)).toEqual([
      { people: [], closed: false },
    ]);
    await as(d.anna).put(`/projects/DSP/service/companies/${d.oakline}`).expect(200);
  });

  it('names the release in a request_told history row only to a reader of its project', async () => {
    const request = await raise('Depot door code wrong');
    const fix = await team('Door codes from the depot list', 'DPF');
    await link(fix, request);
    await plan('DPF', 'next', [fix.key]);
    await move(fix.key, 'Done');
    await move(request.key, 'Done');
    expect(await mails(request.id)).toEqual([]);
    const shipped = await ship('DPF');
    expect(await mails(request.id)).toHaveLength(1);
    const toldOf = async (who: Person) =>
      historyPageSchema
        .parse((await as(who).get(`/issues/${request.key}/history`).expect(200)).body)
        .items.flatMap((entry) => entry.changes)
        .filter((change) => change.kind === 'request_told')
        .map((change) => change.told);
    expect(await toldOf(d.anna)).toEqual([
      { release: shipped.name, people: ['Lena P.'], closed: false },
    ]);
    expect(await toldOf(d.jan)).toEqual([{ release: null, people: ['Lena P.'], closed: false }]);
    // The request page's told line: the release by name to a reader of Depot floor, hidden to Jan.
    const toldWithOf = async (who: Person) =>
      issueSchema.parse((await as(who).get(`/issues/${request.key}`).expect(200)).body).request
        ?.toldWith;
    expect(await toldWithOf(d.anna)).toEqual({
      name: shipped.name,
      target: shipped.target,
      project: 'Depot floor',
    });
    expect(await toldWithOf(d.jan)).toEqual({ hidden: true });
  });

  it('reads a request Done over an older customer message as solved, out of the queue', async () => {
    const request = await raise('Pallet scanner beeps twice');
    const number = await numberOf(request);
    await as(d.anna)
      .post(`/issues/${request.key}/comments`, {
        body: 'Which scanner is it?',
        visibility: 'public',
      })
      .expect(201);
    await d
      .portal(d.lena)
      .post(`/requests/${number}/replies`, { text: 'The one at gate 2.' })
      .expect(201);
    await move(request.key, 'Done');
    // The wait from before Done stays stamped; the Done answers it.
    expect(
      await one(
        sql<{
          waiting: boolean;
        }>`select waiting_since is not null as waiting from service_request where issue_id = ${request.id}::uuid`,
      ),
    ).toEqual({ waiting: true });
    expect(await mails(request.id)).toHaveLength(1);
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'solved',
      finishedAt: expect.any(String),
    });
    const read = await queue(d.anna);
    expect([...read.waiting, ...read.fixed, ...read.replied].map((row) => row.key)).not.toContain(
      request.key,
    );
    expect(
      issueSchema.parse((await as(d.anna).get(`/issues/${request.key}`).expect(200)).body).request,
    ).toMatchObject({ state: 'solved' });
  });

  it('holds by environments until production has the fix, and tells when the release ships there', async () => {
    await as(d.anna)
      .post('/projects', { key: 'YRD', name: 'Yard check', template: 'software' })
      .expect(201);
    await as(d.anna)
      .post('/projects/YRD/service/on', {
        version: (await d.service('YRD')).version,
        defaults: true,
      })
      .expect(200);
    await as(d.anna).put(`/projects/YRD/service/companies/${d.northwind}`).expect(200);
    projects.YRD = projectDetailSchema.parse(
      (await as(d.anna).get('/projects/YRD').expect(200)).body,
    );
    const ids = await seedConnection(d.app, d.anna, [DISPATCH_WEB]);
    const code = async () =>
      codeProjectSchema.parse((await as(d.anna).get('/projects/YRD/code').expect(200)).body);
    await as(d.anna)
      .put('/projects/YRD/code/repositories', {
        version: (await code()).version,
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    for (const [name, branch] of [
      ['dev', 'main'],
      ['staging', 'release/staging'],
      ['production', 'production'],
    ])
      await as(d.anna)
        .post('/projects/YRD/environments', {
          version: (await code()).version,
          name,
          repositoryId: ids.get(DISPATCH_WEB.id),
          branch,
        })
        .expect(201);
    const land = (branch: string, key: string, seed: string) =>
      sendWebhook(
        d.app,
        'push',
        pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message: `${key} ${seed}` }]),
      ).expect(200);

    const request = await raise('Gate barrier sensor stuck', 'YRD');
    await land('main', request.key, 'gate-dev');
    await move(request.key, 'Done');
    expect(await mails(request.id)).toEqual([]);
    // The portal names no environment.
    const onDev = JSON.stringify(await portalOf(d.lena, request));
    expect(onDev).toContain('"state":"fixed"');
    expect(onDev).not.toMatch(/\bdev\b|staging|production|release\//);
    await land('release/staging', request.key, 'gate-staging');
    const cut = await ship('YRD');
    expect(cut.state).toBe('open');
    expect(await mails(request.id)).toEqual([]);
    expect((await told(request.id)).told_at).toBeNull();
    await land('production', request.key, 'gate-staging');
    const sent = await mails(request.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('The fix is in today’s update.');
    expect((await told(request.id)).told_release_id).toBe(await releaseId('YRD', cut.name));
    expect((await toldRows(request.id))[0]).toMatchObject({
      actor_id: null,
      new_display: cut.name,
    });
  });

  // Held by an environment of a project the reader cannot read: Goes out names "work in another project", never nothing (review d2 minor), and beside what the reader sees too, as the request page and MCP say (review cs1 I1). Yard check releases by environments since the test above.
  it('says Goes out with work in another project whenever an environment the reader cannot read holds the fix', async () => {
    const onDev = async (issue: Item) => {
      await sendWebhook(
        d.app,
        'push',
        pushEvent(DISPATCH_WEB, 'main', [
          { sha: sha(`${issue.key}-dev`), message: `${issue.key} on dev` },
        ]),
      ).expect(200);
      await move(issue.key, 'Done');
    };
    const request = await raise('Gate list skips the night shift');
    const fix = await team('Gate list reads the night shift', 'YRD');
    await link(fix, request);
    await onDev(fix);
    await move(request.key, 'Done');
    expect(await mails(request.id)).toEqual([]);
    // Beside a release the reader sees: Dispatch's next.
    const withRelease = await raise('Gate list skips the late shift');
    const inRelease = await team('Gate list reads the late shift');
    await link(inRelease, withRelease);
    await plan('DSP', 'next', [inRelease.key]);
    await move(inRelease.key, 'Done');
    const hiddenBeside = await team('Gate list sorts the late shift', 'YRD');
    await link(hiddenBeside, withRelease);
    await onDev(hiddenBeside);
    await move(withRelease.key, 'Done');
    const next = await nextName('DSP');
    // Beside an environment the reader sees: Yard south, by environments on the same repository.
    await as(d.anna)
      .post('/projects', { key: 'YDS', name: 'Yard south', template: 'software' })
      .expect(201);
    projects.YDS = projectDetailSchema.parse(
      (await as(d.anna).get('/projects/YDS').expect(200)).body,
    );
    const south = async () =>
      codeProjectSchema.parse((await as(d.anna).get('/projects/YDS/code').expect(200)).body);
    const repository = (await south()).repositories.find(
      (repo) => repo.fullName === DISPATCH_WEB.fullName,
    )!.id;
    await as(d.anna)
      .put('/projects/YDS/code/repositories', {
        version: (await south()).version,
        repositoryIds: [repository],
      })
      .expect(200);
    // Three, as Yard check: a release is cut from staging, so what is only on dev is held by its environment alone.
    for (const [name, branch] of [
      ['dev', 'main'],
      ['staging', 'release/staging'],
      ['production', 'production'],
    ])
      await as(d.anna)
        .post('/projects/YDS/environments', {
          version: (await south()).version,
          name,
          repositoryId: repository,
          branch,
        })
        .expect(201);
    const withEnvironment = await raise('Gate list skips the early shift');
    const seen = await team('Gate list reads the early shift', 'YDS');
    await link(seen, withEnvironment);
    await onDev(seen);
    const hiddenToo = await team('Gate list sorts the early shift', 'YRD');
    await link(hiddenToo, withEnvironment);
    await onDev(hiddenToo);
    await move(withEnvironment.key, 'Done');
    const yard = async () =>
      (
        (await as(d.anna).get('/projects/YRD/settings').expect(200)).body as {
          project: { configVersion: number };
        }
      ).project.configVersion;
    const rowFor = async (who: Person) =>
      (await queue(who)).fixed.find((row) => row.key === request.key);
    // Another project's environment after that project's name, as the release page says it (CS D2 review, minor 4).
    expect((await rowFor(d.anna))?.goesOut).toEqual({
      releases: [],
      reopened: [],
      environment: 'Yard check dev',
    });
    await as(d.anna)
      .patch('/projects/YRD', { version: await yard(), visibility: 'private' })
      .expect(200);
    try {
      const jans = await rowFor(d.jan);
      expect(jans?.goesOut).toEqual({
        releases: [{ hidden: true }],
        reopened: [],
        environment: null,
      });
      expect(JSON.stringify(jans)).not.toMatch(/YRD|Yard|"dev"/);
      // "Goes out with 1.1 and work in another project", as the hear line says.
      const besideRelease = (await queue(d.jan)).fixed.find((row) => row.key === withRelease.key);
      expect(besideRelease?.goesOut).toEqual({
        releases: [expect.objectContaining({ name: next, project: null }), { hidden: true }],
        reopened: [],
        environment: null,
      });
      expect(JSON.stringify(besideRelease)).not.toMatch(/YRD|Yard check/);
      // "Goes out with work in another project", not "Its fix is on dev".
      const besideEnvironment = (await queue(d.jan)).fixed.find(
        (row) => row.key === withEnvironment.key,
      );
      expect(besideEnvironment?.goesOut).toEqual({
        releases: [{ hidden: true }],
        reopened: [],
        environment: 'Yard south dev',
      });
      expect(JSON.stringify(besideEnvironment)).not.toMatch(/YRD|Yard check/);
    } finally {
      await as(d.anna)
        .patch('/projects/YRD', { version: await yard(), visibility: 'organisation' })
        .expect(200);
    }
  });

  // Task 2.4: every read says fixed, held and who waits after Done.
  it('answers the portal with no release name, target, environment or key of its fix', async () => {
    await nameNext('DSP', 'rc-east', '2026-12-24');
    const { request, fix } = await held('Van WX 4411 misses its last stop');
    const before = await portalOf(d.lena, request);
    expect(before.request).toMatchObject({
      state: 'fixed',
      fixedAt: expect.any(String),
      finishedAt: null,
      closed: false,
    });
    expect(before.row?.state).toBe('fixed');
    const text = JSON.stringify(before);
    for (const leak of ['rc-east', '2026-12-24', fix.key]) expect(text).not.toContain(leak);

    await move(fix.key, 'Done');
    await ship('DSP');
    const after = await portalOf(d.lena, request);
    expect(after.request).toMatchObject({ state: 'solved', fixedAt: null, closed: false });
    expect(after.request.finishedAt).toBe((await told(request.id)).told_at?.toISOString());
    expect(after.row?.state).toBe('solved');
    expect(JSON.stringify(after)).not.toContain('rc-east');
  });

  it('lets the customer write while held, keeps the request in Waiting for the team through the ship, and takes a message within the week after the tell', async () => {
    const { request, fix } = await held('Gate 7 tablet shows yesterday’s routes');
    const number = await numberOf(request);
    await d
      .portal(d.lena)
      .post(`/requests/${number}/replies`, {
        text: 'One van still misses its **last stop** on route 4, and the driver had to call the depot to check the address.',
      })
      .expect(201);
    const quote = 'One van still misses its last stop on route 4, and the driver had to call the…';
    const waitingRow = async () => {
      const read = await queue(d.anna);
      expect(read.fixed.map((row) => row.key)).not.toContain(request.key);
      return read.waiting.find((row) => row.key === request.key);
    };
    // What the request page and MCP read (review d4, minor 5): the queue's own words.
    const after = async () =>
      issueSchema.parse((await as(d.anna).get(`/issues/${request.key}`).expect(200)).body).request
        ?.after;
    expect(await waitingRow()).toMatchObject({
      done: true,
      waitingBy: 'Lena P.',
      note: { kind: 'wrote', after: 'fixed', text: quote },
    });
    expect(await after()).toBe('fixed');
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'with_team',
      fixedAt: expect.any(String),
      finishedAt: null,
    });

    // Done three days before the ship tells it: the week counts from the tell, not from Done (design call 7).
    await rows(
      sql`update issue set resolved_at = resolved_at - interval '3 days' where id = ${request.id}::uuid`,
    );
    await move(fix.key, 'Done');
    await ship('DSP');
    expect(await mails(request.id)).toHaveLength(1);
    expect(await waitingRow()).toMatchObject({
      done: true,
      note: { kind: 'wrote', after: 'fixed', text: quote },
    });
    const { told_at } = await told(request.id);
    expect((await portalOf(d.lena, request)).request.writeUntil).toBe(lastDayOf(told_at!));
    expect(
      issueSchema.parse((await as(d.anna).get(`/issues/${request.key}`).expect(200)).body).request
        ?.writeUntil,
    ).toBe(lastDayOf(told_at!));
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'with_team',
      fixedAt: null,
      finishedAt: expect.any(String),
    });
    expect(await after()).toBe('fixed');
    // Told, and within its week: the customer can still write (a week to answer).
    await d
      .portal(d.lena)
      .post(`/requests/${number}/replies`, { text: 'Still there.' })
      .expect(201);
    // Written while held, told, then written again: the queue, the request page and MCP all say after it was solved, by the newest message.
    expect(await waitingRow()).toMatchObject({
      waitingBy: 'Lena P.',
      note: { kind: 'wrote', after: 'solved', text: 'Still there.' },
    });
    expect(await after()).toBe('solved');
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'with_team',
      withUpdate: true,
      writeUntil: expect.any(String),
    });
  });

  // A week to answer (solved-when-shipped design, decision 3): 168 hours from the tell, both stamps moved back together.
  it('takes a reply on day 6 and refuses it on day 8', async () => {
    const six = await raise('Pallet labels print twice');
    await move(six.key, 'Done');
    await daysBack(six.id, 6);
    const { told_at } = await told(six.id);
    expect((await portalOf(d.lena, six)).request).toMatchObject({
      state: 'solved',
      finishedAt: told_at?.toISOString(),
      writeUntil: lastDayOf(told_at!),
      withUpdate: false,
    });
    await write(six, 'Thanks, it works now.').then((answer) => expect(answer.status).toBe(201));
    expect((await portalOf(d.lena, six)).request).toMatchObject({
      state: 'with_team',
      writeUntil: lastDayOf(told_at!),
    });

    const eight = await raise('Yard map shows an old gate');
    await move(eight.key, 'Done');
    await daysBack(eight.id, 8);
    expect((await portalOf(d.lena, eight)).request).toMatchObject({
      state: 'solved',
      writeUntil: null,
    });
    const refused = await write(eight, 'One more thing.');
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({
      code: 'request_solved',
      message: 'This request is finished. Raise a new request.',
    });
  });

  // The zone is chosen by the hour, so its day always differs from UTC's (review d4, minor 3): Kiritimati (UTC+14) is a day ahead from 10:00 UTC, Etc/GMT+12 (UTC−12) a day behind until 12:00 UTC.
  it('ends the mail with the last day to answer, in the project’s time zone, the day the portal and the request page name', async () => {
    const zone = new Date().getUTCHours() >= 11 ? 'Pacific/Kiritimati' : 'Etc/GMT+12';
    await zoneOf('DSP', zone);
    const request = await raise('Scanner app forgets the depot');
    let day: string;
    try {
      await move(request.key, 'Done');
      const { told_at } = await told(request.id);
      day = lastDayOf(told_at!, zone);
      expect(day).not.toBe(lastDayOf(told_at!));
      expect((await portalOf(d.lena, request)).request.writeUntil).toBe(day);
      expect(
        issueSchema.parse((await as(d.anna).get(`/issues/${request.key}`).expect(200)).body).request
          ?.writeUntil,
      ).toBe(day);
    } finally {
      await zoneOf('DSP', null);
    }
    const [mail] = await mails(request.id);
    const line = `Still something wrong? Answer on the request until ${mailDay(day)}.`;
    expect(mail!.text).toContain(line);
    expect(mail!.html).toContain(`<p>${line}</p>`);
    expect(mail!.text).not.toContain('Raise a new request');
    for (const raw of ['**', '](', '<']) expect(mail!.text).not.toContain(raw);
  });

  // The week ends at midnight after its last day in the request's zone, not 168 hours after the tell (the owner's call of 2026-12-22): told at the start of the zone's day seven days ago, past 168 hours, the customer still writes today; told at the end of the day eight days ago, no more.
  it('takes a reply all through the last day in the project’s zone and refuses it the day after', async () => {
    const zone = 'Asia/Tokyo';
    await zoneOf('DSP', zone);
    try {
      const stamp = async (item: Item, at: RawBuilder<Date>) => {
        await rows(sql`update issue set resolved_at = ${at} where id = ${item.id}::uuid`);
        await rows(
          sql`update service_request set told_at = ${at} where issue_id = ${item.id}::uuid`,
        );
      };
      const today = (
        await one(sql<{ day: string }>`select ((now() at time zone ${zone})::date)::text as day`)
      ).day;

      const last = await raise('Depot clock runs a minute late');
      await move(last.key, 'Done');
      await stamp(
        last,
        sql<Date>`(((now() at time zone ${zone})::date - 7)::timestamp at time zone ${zone})`,
      );
      expect((await portalOf(d.lena, last)).request).toMatchObject({
        state: 'solved',
        writeUntil: today,
      });
      expect(
        issueSchema.parse((await as(d.anna).get(`/issues/${last.key}`).expect(200)).body).request
          ?.writeUntil,
      ).toBe(today);
      await write(last, 'Still a minute late.').then((answer) => expect(answer.status).toBe(201));

      const after = await raise('Depot clock runs two minutes late');
      await move(after.key, 'Done');
      await stamp(
        after,
        sql<Date>`(((now() at time zone ${zone})::date - 7)::timestamp at time zone ${zone}) - interval '1 minute'`,
      );
      expect((await portalOf(d.lena, after)).request).toMatchObject({
        state: 'solved',
        writeUntil: null,
      });
      const refused = await write(after, 'Two minutes now.');
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'request_solved' });
    } finally {
      await zoneOf('DSP', null);
    }
  });

  it('gives a closed request its week', async () => {
    const request = await raise('Old depot still in the list');
    await move(request.key, 'Closed', "Won't do");
    const [mail] = await mails(request.id);
    expect(mail!.text).toContain('is closed.');
    expect(mail!.text).toMatch(
      /Questions about it\? Answer on the request until \w{3} \d{1,2} \w{3}\./,
    );
    const { told_at } = await told(request.id);
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'closed',
      closed: true,
      writeUntil: lastDayOf(told_at!),
    });
    await write(request, 'Why was this closed? We still use that depot.').then((answer) =>
      expect(answer.status).toBe(201),
    );
    const row = (await queue(d.anna)).waiting.find((each) => each.key === request.key);
    expect(row).toMatchObject({
      done: true,
      note: {
        kind: 'wrote',
        after: 'closed',
        text: 'Why was this closed? We still use that depot.',
      },
    });
  });

  it('keeps an unanswered message in the queue after the week, and a team reply does not reopen the box', async () => {
    const request = await raise('Driver app shows the wrong shift');
    await move(request.key, 'Done');
    await write(request, 'It is back since this morning.').then((answer) =>
      expect(answer.status).toBe(201),
    );
    await daysBack(request.id, 8);
    expect((await queue(d.anna)).waiting.map((row) => row.key)).toContain(request.key);
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'with_team',
      writeUntil: null,
    });
    expect((await write(request, 'Anyone?')).status).toBe(409);

    await replyTo(request.key, 'We see it. A new request will follow it up.');
    expect(await repliedMails(request.id)).toEqual([{ to: 'lena@northwind.example' }]);
    expect((await queue(d.anna)).waiting.map((row) => row.key)).not.toContain(request.key);
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'solved',
      writeUntil: null,
    });
    expect((await write(request, 'Thanks.')).status).toBe(409);
  });

  it('tells again and opens a new week when reopened and Done again', async () => {
    const request = await raise('Gate 2 camera misses plates');
    await move(request.key, 'Done');
    await daysBack(request.id, 3);
    const first = await told(request.id);
    expect(await mails(request.id)).toHaveLength(1);
    await move(request.key, 'In progress');
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      finishedAt: null,
      writeUntil: null,
    });
    await move(request.key, 'Done');
    const again = await told(request.id);
    expect(again.told_at!.getTime()).toBeGreaterThan(first.told_at!.getTime());
    expect(await mails(request.id)).toHaveLength(2);
    expect((await portalOf(d.lena, request)).request).toMatchObject({
      state: 'solved',
      writeUntil: lastDayOf(again.told_at!),
    });
  });

  it('lists a held request under Fixed, not out yet with what holds it, naming only what the reader sees', async () => {
    await nameNext('DPF', 'rc-depot', '2026-12-30');
    const request = await raise('Depot gate list is out of date');
    const fix = await team('Gate list reads the depot roster', 'DPF');
    await link(fix, request);
    await plan('DPF', 'next', [fix.key]);
    await move(request.key, 'Done');
    const { resolved_at } = await told(request.id);
    const rowFor = async (who: Person) => {
      const read = await queue(who);
      expect(read.waiting.map((row) => row.key)).not.toContain(request.key);
      return read.fixed.find((row) => row.key === request.key);
    };
    expect(await rowFor(d.anna)).toMatchObject({
      done: true,
      note: { kind: 'fixed', by: [fix.key], hidden: false, doneAt: resolved_at?.toISOString() },
      goesOut: {
        releases: [{ name: 'rc-depot', target: '2026-12-30', project: 'Depot floor' }],
        environment: null,
      },
    });
    const jans = await rowFor(d.jan);
    expect(jans).toMatchObject({
      note: { kind: 'fixed', by: [], hidden: true },
      goesOut: { releases: [{ hidden: true }], environment: null },
    });
    expect(JSON.stringify(jans)).not.toMatch(/rc-depot|Depot floor|DPF/);

    // The request's page says the same, as if Done.
    const requestOf = async (who: Person) =>
      issueSchema.parse((await as(who).get(`/issues/${request.key}`).expect(200)).body).request;
    expect(await requestOf(d.anna)).toMatchObject({
      state: 'fixed',
      done: true,
      toldAt: null,
      toldWith: null,
      solvedWhen: 'ships',
      fix: [
        {
          key: fix.key,
          self: false,
          release: { name: 'rc-depot', target: '2026-12-30', project: 'Depot floor' },
          environment: null,
        },
      ],
    });
    const jansRequest = await requestOf(d.jan);
    expect(jansRequest?.fix).toEqual([{ hidden: true }]);
    expect(JSON.stringify(jansRequest)).not.toMatch(/rc-depot|Depot floor|DPF/);
  });

  // A blocker reopened after the request's Done holds it until it is Done again (owner, 2026-12-22: "hhmm, w takim razie wypadałoby to nieco poprawić"); one open at the request's Done still holds nothing (call 2).
  describe('a blocker reopened after the request’s Done', () => {
    const requestRead = async (who: Person, item: Item) =>
      issueSchema.parse((await as(who).get(`/issues/${item.key}`).expect(200)).body).request;
    const fixedRow = async (who: Person, item: Item) =>
      (await queue(who)).fixed.find((row) => row.key === item.key);
    const releaseRead = async (who: Person) =>
      codeReleaseSchema.parse((await as(who).get('/projects/DSP/releases/next').expect(200)).body);
    const undo = (key: string, move: string) =>
      as(d.anna).post('/projects/DSP/undo', { key, move }).expect(200);
    // A request held Done by one blocker in the next release by fact (by Done, the blocker Done first).
    const heldByFact = async (title: string, key = 'DSP') => {
      const request = await raise(title);
      const fix = await team(`Fix: ${title}`, key);
      await link(fix, request);
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      return { request, fix };
    };

    it('holds the request through the pass until the blocker is Done again, then tells it once at the ship', async () => {
      const { request, fix } = await heldByFact('Yard tablets show last week’s gates');
      await move(fix.key, 'In progress');
      const now = new Date();
      await watch.holds(now);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
      // Every read says it waits for that blocker, open again, and none names it as the fix.
      expect(await fixedRow(d.anna, request)).toMatchObject({
        note: { kind: 'fixed', by: [], hidden: false },
        goesOut: { releases: [], environment: null, reopened: [fix.key] },
      });
      expect((await requestRead(d.anna, request))?.fix).toEqual([
        { key: fix.key, self: false, release: null, environment: null, reopened: true },
      ]);

      await move(fix.key, 'Done');
      const next = await nextName('DSP');
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({
        releases: [{ name: next }],
        reopened: [],
      });
      await watch.holds(minutesFrom(now, 30));
      expect(await mails(request.id)).toEqual([]);
      const shipped = await ship('DSP');
      expect(await mails(request.id)).toHaveLength(1);
      expect((await told(request.id)).told_release_id).toBe(await releaseId('DSP', shipped.name));
      await watch.holds(minutesFrom(new Date(), 11));
      expect(await mails(request.id)).toHaveLength(1);
    });

    // Builder decision 1 (reopened review, minor 1): a planned blocker open again names no release; it waits to be Done before any release matters.
    it('names no release for a planned blocker open again', async () => {
      const request = await raise('Bay 9 label shows the old depot');
      const fix = await team('Bay labels read the new depot');
      await link(fix, request);
      await plan('DSP', 'next', [fix.key]);
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      await move(fix.key, 'In progress');
      expect((await requestRead(d.anna, request))?.fix).toEqual([
        { key: fix.key, self: false, release: null, environment: null, reopened: true },
      ]);
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({
        releases: [],
        environment: null,
        reopened: [fix.key],
      });
    });

    // Builder decision 2 (reopened review, minor 2): an Undo of a blocker's Done made after the request's Done is a move out of done after it, so the blocker holds the request, though it held nothing while open at that Done.
    it('counts an Undo of a blocker’s Done made after the request’s Done as a reopen', async () => {
      const request = await raise('Depot map shows the old bays');
      const held = await team('Depot map reads the bays');
      const open = await team('Bay list sorts by number');
      await link(held, request);
      await link(open, request);
      await move(held.key, 'Done');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      const done = await move(open.key, 'Done');
      await undo(open.key, done);
      expect((await requestRead(d.anna, request))?.fix).toContainEqual({
        key: open.key,
        self: false,
        release: null,
        environment: null,
        reopened: true,
      });
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({ reopened: [open.key] });
    });

    it('still tells at Done when the blocker was never Done and is in no release (call 2)', async () => {
      const request = await raise('Van WX 4430 shows two drivers');
      await link(await team('Driver list drops old shifts'), request);
      await move(request.key, 'Done');
      expect(await mails(request.id)).toHaveLength(1);
      const stamps = await told(request.id);
      expect(stamps.told_at).toEqual(stamps.resolved_at);
    });

    it('tells at Done when the blocker was reopened before it', async () => {
      const request = await raise('Gate 4 shows the night shift');
      const fix = await team('Shift list reads the gate roster');
      await link(fix, request);
      await move(fix.key, 'Done');
      await move(fix.key, 'In progress');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toHaveLength(1);
      const stamps = await told(request.id);
      expect(stamps.told_at).toEqual(stamps.resolved_at);
    });

    it('sends nothing when the reopen is undone within the 10 minutes, and the release holds it again', async () => {
      const { request, fix } = await heldByFact('Route sheet skips the ferry');
      const reopen = await move(fix.key, 'In progress');
      const now = new Date();
      await watch.holds(now);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
      await undo(fix.key, reopen);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({
        releases: [{ name: await nextName('DSP') }],
        reopened: [],
      });
    });

    it('counts a retired status that takes the blocker out of done as a reopen', async () => {
      const settings = async () =>
        projectSettingsSchema.parse(
          (await as(d.anna).get('/projects/DSP/settings').expect(200)).body,
        ).project;
      await as(d.anna)
        .post('/projects/DSP/statuses', {
          version: (await settings()).configVersion,
          name: 'Checked',
          category: 'done',
          color: 'st-done',
        })
        .expect(200);
      const checked = (await settings()).statuses.find((one) => one.name === 'Checked')!.id;
      const request = await raise('Scale at gate 2 reads in pounds');
      const fix = await team('Scale reads the depot’s units');
      await link(fix, request);
      const { version } = issueSchema.parse((await as(d.anna).get(`/issues/${fix.key}`)).body);
      await as(d.anna)
        .post(`/issues/${fix.key}/transition`, { version, toStatusId: checked })
        .expect(200);
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      await as(d.anna)
        .post(`/projects/DSP/statuses/${checked}/retire`, {
          version: (await settings()).configVersion,
          moveTo: status('DSP', 'In progress'),
        })
        .expect(200);
      const now = new Date();
      await watch.holds(now);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({ reopened: [fix.key] });
    });

    it('keeps the reopen when the done status it left is made a status in progress afterwards', async () => {
      const settings = async () =>
        projectSettingsSchema.parse(
          (await as(d.anna).get('/projects/DSP/settings').expect(200)).body,
        ).project;
      await as(d.anna)
        .post('/projects/DSP/statuses', {
          version: (await settings()).configVersion,
          name: 'Signed off',
          category: 'done',
          color: 'st-done',
        })
        .expect(200);
      const signed = (await settings()).statuses.find((one) => one.name === 'Signed off')!.id;
      const request = await raise('Bay 6 shows a van that left');
      const fix = await team('Bay list drops vans that left');
      await link(fix, request);
      const { version } = issueSchema.parse((await as(d.anna).get(`/issues/${fix.key}`)).body);
      await as(d.anna)
        .post(`/issues/${fix.key}/transition`, { version, toStatusId: signed })
        .expect(200);
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      await move(fix.key, 'In progress');
      await as(d.anna)
        .patch(`/projects/DSP/statuses/${signed}`, {
          version: (await settings()).configVersion,
          category: 'in_progress',
          color: 'st-progress',
        })
        .expect(200);
      const now = new Date();
      await watch.holds(now);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
      expect((await fixedRow(d.anna, request))?.goesOut).toMatchObject({ reopened: [fix.key] });
    });

    it('leaves the request out of a ship that holds its own issue, and lists it as waiting for that blocker', async () => {
      const request = await raise('Depot list sorts by the wrong name');
      const fix = await team('Depot names sort by the city');
      await link(fix, request);
      await plan('DSP', 'next', [request.key]);
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      await move(fix.key, 'In progress');
      // Neither as the unfinished issues move on nor as they are taken out does this ship tell it.
      expect(
        (await releaseRead(d.anna)).customers.find((c) => c.key === request.key),
      ).toMatchObject({
        self: true,
        hears: 'later',
        whenOut: null,
        reopened: fix.key,
      });
      const shipped = await ship('DSP');
      expect(await mails(request.id)).toEqual([]);
      expect((await told(request.id)).told_at).toBeNull();
      expect(shipped.customers.map((c) => c.key)).not.toContain(request.key);
    });

    it('promises no mail on a take-out while a blocker in the release is open again', async () => {
      const request = await raise('Dock 2 printer prints blank labels');
      const fix = await team('Label printer reads the dock');
      await link(fix, request);
      await plan('DSP', 'next', [fix.key]);
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      await move(fix.key, 'In progress');
      expect(
        (await releaseRead(d.anna)).customers.find((c) => c.key === request.key),
      ).toMatchObject({ hears: 'fix_open', whenOut: null });
      // Something Done goes out with it, so the ship takes something.
      await move((await team('Dock labels print the bay')).key, 'Done');
      await as(d.anna)
        .post(`/projects/DSP/releases/${await nextName('DSP')}/ship`, { unfinished: 'out' })
        .expect(200);
      const now = new Date();
      await watch.holds(now);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
    });

    it('by environments, says a request waits for a blocker reopened on staging, not that the ship tells it', async () => {
      const push = (branch: string, key: string, seed: string) =>
        sendWebhook(
          d.app,
          'push',
          pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message: `${key} ${seed}` }]),
        ).expect(200);
      const request = await raise('Gate barrier opens twice', 'YRD');
      const fix = await team('Gate barrier reads one pass', 'YRD');
      await link(fix, request);
      await push('main', fix.key, 'barrier-dev');
      await push('release/staging', fix.key, 'barrier-staging');
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      await move(fix.key, 'In progress');
      const next = codeReleaseSchema.parse(
        (await as(d.anna).get('/projects/YRD/releases/next').expect(200)).body,
      );
      expect(next.customers.find((c) => c.key === request.key)).toMatchObject({
        hears: 'later',
        whenOut: null,
        reopened: fix.key,
      });
      await push('production', fix.key, 'barrier-staging');
      expect(await mails(request.id)).toEqual([]);
      expect((await told(request.id)).told_at).toBeNull();
    });

    it('by environments, tells nothing when a cut release reaches production while its blocker is open again', async () => {
      const push = (branch: string, key: string, seed: string) =>
        sendWebhook(
          d.app,
          'push',
          pushEvent(DISPATCH_WEB, branch, [{ sha: sha(seed), message: `${key} ${seed}` }]),
        ).expect(200);
      const request = await raise('Barrier log skips the night', 'YRD');
      const fix = await team('Barrier log reads the night', 'YRD');
      await link(fix, request);
      await push('main', fix.key, 'night-dev');
      await push('release/staging', fix.key, 'night-staging');
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      expect(await mails(request.id)).toEqual([]);
      expect((await ship('YRD')).state).toBe('open');
      await move(fix.key, 'In progress');
      await push('production', fix.key, 'night-staging');
      expect(await mails(request.id)).toEqual([]);
      const now = new Date();
      await watch.holds(now);
      await watch.holds(minutesFrom(now, 11));
      expect(await mails(request.id)).toEqual([]);
      expect(await told(request.id)).toMatchObject({ told_at: null, hold_ended_at: null });
    });

    it('never names a reopened blocker of a project the reader cannot read', async () => {
      const request = await raise('Depot keys list a closed depot');
      const fix = await team('Depot keys read the open depots', 'DPF');
      await link(fix, request);
      await plan('DSP', 'next', [request.key]);
      await move(fix.key, 'Done');
      await move(request.key, 'Done');
      await move(fix.key, 'In progress');
      const next = await nextName('DSP');
      // Anna reads Depot floor: the blocker by its key, open again.
      expect(await fixedRow(d.anna, request)).toMatchObject({
        note: { kind: 'fixed', by: [], hidden: false },
        goesOut: { releases: [{ name: next }], reopened: [fix.key] },
      });
      expect((await requestRead(d.anna, request))?.fix).toEqual([
        expect.objectContaining({ key: request.key, self: true, reopened: false }),
        { key: fix.key, self: false, release: null, environment: null, reopened: true },
      ]);
      expect(
        (await releaseRead(d.anna)).customers.find((c) => c.key === request.key),
      ).toMatchObject({
        hears: 'later',
        reopened: fix.key,
      });
      // Jan cannot: work in another project, never its key or its project.
      const jans = await fixedRow(d.jan, request);
      expect(jans).toMatchObject({
        note: { kind: 'fixed', by: [], hidden: false },
        goesOut: { releases: [{ name: next }, { hidden: true }], reopened: [] },
      });
      const jansRequest = await requestRead(d.jan, request);
      expect(jansRequest?.fix).toEqual([
        expect.objectContaining({ key: request.key, self: true }),
        { hidden: true },
      ]);
      const jansRelease = (await releaseRead(d.jan)).customers.find((c) => c.key === request.key);
      expect(jansRelease).toMatchObject({ hears: 'later', later: null, reopened: null });
      for (const read of [jans, jansRequest, jansRelease])
        expect(JSON.stringify(read)).not.toMatch(new RegExp(`${fix.key}|Depot floor|DPF`));
    });
  });
});
