import type { INestApplication } from '@nestjs/common';
import {
  type Issue,
  issueSchema,
  portalMeSchema,
  portalProjectListSchema,
  portalRequestListSchema,
  portalRequestSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { mailSite } from '../src/mail/outbox.js';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { seedCustomer, seedRequest } from './support/customers.js';
import { freshDatabase, one, rows } from './support/db.js';
import { startApp, TEST_ORIGIN } from './support/env.js';
import { client, type Person } from './support/http.js';

// The portal's reads (Customer Service design, "The portal API"): a customer of a company sees exactly that company's requests in its projects with Customer Service on, built from what the customer sent and the public conversation, never a note, a key, a status name, a label or anyone's address; a team member's preview shows the same, narrowed to what they read.
describe('portal reads', () => {
  let app: INestApplication;
  let anna: Person; // Owner
  let jan: Person; // Member: reads DSP, not DPF
  let lena: Person; // Northwind
  let northwind: { userId: string; companyId: string };
  let oakline: { userId: string; companyId: string };
  let gate: Issue; // Northwind's request 1 in DSP
  let dsp: string;
  const as = (who: Person) => client(app, who);
  const portal = (who: Person, path: string, preview?: string) => {
    const pending = request(app.getHttpServer())
      .get(`/api/v1/portal${path}`)
      .set('Cookie', who.cookie)
      .set('Origin', TEST_ORIGIN);
    return preview ? pending.set('X-Wilco-Preview', preview) : pending;
  };
  const list = async (who: Person = lena, preview?: string) =>
    portalRequestListSchema.parse((await portal(who, '/requests', preview).expect(200)).body);
  const switchOn = async (key: string) => {
    const { version } = (await as(anna).get(`/projects/${key}/service`).expect(200)).body as {
      version: number;
    };
    await as(anna).post(`/projects/${key}/service/on`, { version, defaults: true }).expect(200);
  };
  const issue = async (key: string, title: string) =>
    issueSchema.parse(
      (
        await as(anna)
          .post(`/projects/${key}/issues`, { title, labels: ['gate'] })
          .expect(201)
      ).body,
    );
  const transition = async (key: string, status: string, resolution?: string) => {
    const current = issueSchema.parse((await as(anna).get(`/issues/${key}`).expect(200)).body);
    const detail = projectDetailSchema.parse(
      (
        await as(anna)
          .get(`/projects/${key.split('-')[0]}`)
          .expect(200)
      ).body,
    );
    const target = detail.statuses.find((candidate) => candidate.name === status)!;
    await as(anna)
      .post(`/issues/${key}/transition`, {
        version: current.version,
        toStatusId: target.id,
        ...(resolution ? { resolution } : {}),
      })
      .expect(200);
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    await as(anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
      .expect(201);
    await as(anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    await as(anna)
      .post('/projects', { key: 'IDEA', name: 'Ideas board', template: 'software' })
      .expect(201);
    dsp = projectDetailSchema.parse((await as(anna).get('/projects/DSP').expect(200)).body).id;
    await switchOn('DSP');
    await switchOn('IDEA');
    const { version } = (await as(anna).get('/projects/DSP/service').expect(200)).body as {
      version: number;
    };
    await as(anna)
      .patch('/projects/DSP/service', { version, publicName: 'Dispatch app', info: 'We help.' })
      .expect(200);
    northwind = await seedCustomer({
      company: 'Northwind Logistics',
      shortName: 'Northwind',
      email: 'lena@northwind.example',
      name: 'Lena P.',
      projectKeys: ['DSP', 'DPF'],
    });
    oakline = await seedCustomer({
      company: 'Oakline Freight',
      email: 'kasia@oakline.example',
      name: 'Kasia',
      projectKeys: ['DSP'],
    });
    lena = await signInAs(app, 'lena@northwind.example', 'Lena P.');
    gate = await issue('DSP', 'Gate 3 scanner offline');
    await seedRequest({
      issueId: gate.id,
      ...northwind,
      number: 1,
      title: 'Gate 3 scanner offline',
      message: 'The scanner at gate 3 shows nothing since 7:00.',
    });
    const theirs = await issue('DSP', 'Invoices late');
    await seedRequest({
      issueId: theirs.id,
      ...oakline,
      number: 1,
      title: 'Invoices late',
      message: 'Our invoices did not come.',
    });
    const depot = await issue('DPF', 'Forklift app');
    await seedRequest({
      issueId: depot.id,
      ...northwind,
      number: 2,
      title: 'Forklift app',
      message: 'It crashes.',
    });
    // The team's side: a note and history; the description is the customer's, so the team's own text is refused there.
    await as(anna)
      .post(`/issues/${gate.key}/comments`, { body: 'Internal: the vendor owes us a part.' })
      .expect(201);
    await as(anna)
      .patch(`/issues/${gate.key}`, {
        version: issueSchema.parse((await as(anna).get(`/issues/${gate.key}`)).body).version,
        description: 'Team notes: replace the board.',
      })
      .expect(409);
    await transition(gate.key, 'In progress');
  });
  afterAll(() => app?.close());

  it("shows a customer exactly their company's requests in its products with Customer Service on", async () => {
    expect((await list()).items).toEqual([
      expect.objectContaining({
        number: 1,
        title: 'Gate 3 scanner offline',
        project: { id: dsp, name: 'Dispatch app' },
        raisedBy: 'Lena P.',
        raisedByYou: true,
        state: 'with_team',
        lastBy: 'Lena P.',
        lastByYou: true,
        lastByTeam: false,
      }),
    ]);
    const projects = portalProjectListSchema.parse(
      (await portal(lena, '/projects').expect(200)).body,
    );
    expect(projects.map((project) => project.name)).toEqual(['Dispatch app']);
    expect(projects[0]!.info).toBe('We help.');
    expect(projects[0]!.kinds.map((kind) => Object.keys(kind).sort())).toEqual(
      Array(3).fill(['description', 'id', 'label']),
    );
    const me = portalMeSchema.parse((await portal(lena, '/me').expect(200)).body);
    expect(me).toEqual({
      person: { id: northwind.userId, name: 'Lena P.', image: null },
      email: 'lena@northwind.example',
      company: { name: 'Northwind Logistics', alone: true, others: [], more: false },
      organisation: { name: expect.any(String) },
      preview: null,
      maxBytes: expect.any(Number),
      mail: true,
    });
    // An install that sends no mail says so, and the portal promises none (CS D2 review, I1).
    mailSite.ready = false;
    try {
      expect(portalMeSchema.parse((await portal(lena, '/me').expect(200)).body).mail).toBe(false);
    } finally {
      mailSite.ready = true;
    }
    await portal(lena, '/requests?project=' + dsp).expect(200);
    await portal(lena, '/requests/2').expect(404);
    await portal(lena, '/requests/7').expect(404);
    await portal(lena, '/requests/x').expect(404);
  });

  it('shows what the customer wrote and the public conversation, nothing of the team', async () => {
    await as(anna)
      .post(`/issues/${gate.key}/comments`, { body: 'We are on it.' })
      .expect(201)
      .then(({ body }) =>
        rows(sql`update issue_comment set visibility = 'public' where id = ${body.id}::uuid`),
      );
    await rows(
      sql`update service_request set waiting_since = null where issue_id = ${gate.id}::uuid`,
    );
    await as(anna)
      .patch(`/issues/${gate.key}`, {
        version: issueSchema.parse((await as(anna).get(`/issues/${gate.key}`)).body).version,
        title: 'Replace gate 3 scanner board',
      })
      .expect(409);
    const answer = (await portal(lena, '/requests/1').expect(200)).body as unknown;
    const one = portalRequestSchema.parse(answer);
    expect(one).toMatchObject({
      number: 1,
      title: 'Gate 3 scanner offline',
      raisedByYou: true,
      // Raised before requests kept their kind (0042), with no kind to read back.
      kind: null,
      follows: null,
      state: 'team_replied',
      finishedAt: null,
      messages: [
        {
          by: { name: 'Lena P.', team: false, you: true },
          text: 'The scanner at gate 3 shows nothing since 7:00.',
        },
        { by: { name: 'Anna K.', team: true, you: false }, text: 'We are on it.' },
      ],
    });
    const text = JSON.stringify(answer);
    for (const secret of [
      'DSP',
      'In progress',
      'Internal',
      'Team notes',
      'gate"',
      '@',
      'Replace',
      'Task',
    ])
      expect([secret, text.includes(secret)]).toEqual([secret, false]);
    expect((await list()).items[0]).toMatchObject({
      state: 'team_replied',
      lastBy: 'Anna K.',
      lastByYou: false,
      lastByTeam: true,
    });
    // The kind the customer chose is said whatever type the team gives the issue, and no more once the product drops it.
    const kindOf = async () =>
      portalRequestSchema.parse((await portal(lena, '/requests/1').expect(200)).body).kind;
    await rows(sql`update service_request set kind_id = (
        select id from service_request_kind where project_id = ${dsp}::uuid and label = 'I have a question')
      where issue_id = ${gate.id}::uuid`);
    expect(await kindOf()).toBe('I have a question');
    await rows(
      sql`delete from service_request_kind where project_id = ${dsp}::uuid and label = 'I have a question'`,
    );
    expect(await kindOf()).toBeNull();
  });

  it('says solved and closed in words, and since when', async () => {
    const finished = async () =>
      portalRequestSchema.parse((await portal(lena, '/requests/1').expect(200)).body).finishedAt;
    await transition(gate.key, 'Done');
    expect((await list()).items[0]!.state).toBe('solved');
    const solved = await finished();
    const { now } = await one(sql<{ now: Date }>`select now() as now`);
    expect(Math.abs(now.getTime() - Date.parse(solved!))).toBeLessThan(60_000);
    await transition(gate.key, 'Closed', "Won't do");
    expect((await list()).items[0]!.state).toBe('closed');
    expect(await finished()).toBe(solved);
    await transition(gate.key, 'To do');
    expect(await finished()).toBeNull();
  });

  it('names the company’s other people, and says “you” only of the person the portal shows', async () => {
    const marek = await seedCustomer({
      company: 'Northwind Logistics',
      email: 'marek@northwind.example',
      name: 'Marek D.',
    });
    const marekIn = await signInAs(app, 'marek@northwind.example', 'Marek D.');
    await request(app.getHttpServer())
      .post('/api/v1/portal/requests/1/replies')
      .set('Cookie', marekIn.cookie)
      .set('Origin', TEST_ORIGIN)
      .send({ text: 'Gate 4 too.' })
      .expect(201);
    const me = (who: Person, preview?: string) =>
      portal(who, '/me', preview)
        .expect(200)
        .then(({ body }) => portalMeSchema.parse(body).company);
    const ones = (who: Person, preview?: string) =>
      portal(who, '/requests/1', preview)
        .expect(200)
        .then(({ body }) => portalRequestSchema.parse(body));
    const yous = async (who: Person, preview?: string) => {
      const answer = await ones(who, preview);
      return [answer.raisedByYou, ...answer.messages.map((message) => message.by.you)];
    };
    expect(await me(lena)).toEqual({
      name: 'Northwind Logistics',
      alone: false,
      others: ['Marek D.'],
      more: false,
    });
    expect((await me(marekIn)).others).toEqual(['Lena P.']);
    // Lena's request, Anna's reply, Marek's message.
    expect(await yous(lena)).toEqual([true, true, false, false]);
    expect(await yous(marekIn)).toEqual([false, false, false, true]);
    expect((await list(marekIn)).items[0]).toMatchObject({
      raisedByYou: false,
      lastBy: 'Marek D.',
      lastByYou: true,
    });
    // A preview naming nobody shows Lena (first by name); the previewing team member's own reply is never theirs.
    expect(await yous(anna, northwind.companyId)).toEqual([true, true, false, false]);
    expect(await yous(anna, `${northwind.companyId}:${marek.userId}`)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(await me(anna, `${northwind.companyId}:${marek.userId}`)).toMatchObject({
      others: ['Lena P.'],
    });
  });

  it("previews as the customer would, narrowed to what the viewer reads; a customer's preview header is ignored", async () => {
    await switchOn('DPF');
    const own = await list();
    // Request 1 has the newest activity: the team's reply.
    expect(own.items.map((row) => row.number)).toEqual([1, 2]);
    expect(await list(anna, northwind.companyId)).toEqual(own);
    expect(
      portalMeSchema.parse((await portal(anna, '/me', northwind.companyId).expect(200)).body),
    ).toMatchObject({ person: { name: 'Lena P.' }, email: null, preview: { cut: false } });
    expect((await list(jan, northwind.companyId)).items.map((row) => row.number)).toEqual([1]);
    expect(
      portalMeSchema.parse((await portal(jan, '/me', northwind.companyId).expect(200)).body)
        .preview,
    ).toEqual({ cut: true });
    expect((await list(lena, oakline.companyId)).items.map((row) => row.number)).toEqual([1, 2]);
    await portal(anna, '/requests').expect(403);
  });

  // wilco has no move of an issue between projects yet: a request leaves the portal when its project is no longer one of the company's with Customer Service on, which is what a move would make it.
  it('answers 404 once its project switches off, or the company loses access', async () => {
    const { version } = (await as(anna).get('/projects/DSP/service').expect(200)).body as {
      version: number;
    };
    await as(anna).post('/projects/DSP/service/off', { version }).expect(200);
    await portal(lena, '/requests/1').expect(404);
    expect((await list()).items.map((row) => row.number)).toEqual([2]);
    await switchOn('DSP');
    await portal(lena, '/requests/1').expect(200);
    await as(anna).delete(`/customers/${northwind.companyId}/projects/DSP`).expect(204);
    await portal(lena, '/requests/1').expect(404);
    expect(await one(sql<{ n: number }>`select count(*)::int as n from service_request`)).toEqual({
      n: 3,
    });
  });
});
