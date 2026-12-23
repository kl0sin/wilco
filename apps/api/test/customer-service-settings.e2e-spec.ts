import type { INestApplication } from '@nestjs/common';
import { type ProjectService, projectDetailSchema, projectServiceSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { seedCustomer } from './support/customers.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { client, type Person } from './support/http.js';

// Project › Settings › Customer Service (Customer Service design): read by the project's readers, changed by its Admins with its own version; on only with mail and at least one kind; anyone may hear about requests themself.
describe('customer service settings', () => {
  let app: INestApplication;
  let anna: Person; // Owner
  let piotr: Person; // Member
  const as = (who: Person) => client(app, who);
  const read = async (who: Person = anna): Promise<ProjectService> =>
    projectServiceSchema.parse((await as(who).get('/projects/DSP/service').expect(200)).body);

  beforeAll(async () => {
    await freshDatabase();
    // An install without mail first: the switch stays off.
    const bare = await startApp({ SMTP_URL: undefined, MAIL_FROM: undefined });
    const early = await signInAs(bare, 'anna@example.com', 'Anna K.');
    await client(bare, early)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
      .expect(201);
    await client(bare, early)
      .post('/projects/DSP/service/on', { version: 1, defaults: true })
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('mail_not_ready'));
    expect(
      projectServiceSchema.parse((await client(bare, early).get('/projects/DSP/service')).body)
        .mailReady,
    ).toBe(false);
    await bare.close();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  });
  afterAll(() => app?.close());

  it('reads off with its defaults, and refuses to switch on without a kind', async () => {
    expect(await read()).toMatchObject({
      enabled: false,
      kinds: [],
      targets: { firstReplyMinutes: null, solveMinutes: null, workingHours: null, timeZone: null },
      mailReady: true,
      dayMinutes: 1440,
      version: 1,
    });
    await as(anna)
      .post('/projects/DSP/service/on', { version: 1 })
      .expect(422)
      .expect((response) => expect(response.body.code).toBe('no_kinds'));
  });

  it('switches on with the three offered kinds', async () => {
    const on = projectServiceSchema.parse(
      (await as(anna).post('/projects/DSP/service/on', { version: 1, defaults: true }).expect(200))
        .body,
    );
    const detail = projectDetailSchema.parse(
      (await as(anna).get('/projects/DSP').expect(200)).body,
    );
    const typeName = (id: string) => detail.types.find((type) => type.id === id)?.name;
    expect(on.enabled).toBe(true);
    expect(on.kinds.map((kind) => [kind.label, typeName(kind.typeId)])).toEqual([
      ['Something is broken', 'Bug'],
      ['I have a question', 'Task'],
      ["I'd like something new", 'Task'],
    ]);
    // Each with the prototype's one-line help (customer review M4).
    expect(on.kinds.map((kind) => kind.description)).toEqual([
      'It worked before, or it should work and does not.',
      'How to do something, or what something means.',
      'An idea that would help your work.',
    ]);
    // Who switched it on hears about requests (team review I1).
    expect(on.watchers.map((person) => person.name)).toEqual(['Anna K.']);
    expect(on.watching).toBe(true);
    expect(detail.customerService).toBe(true);
    expect((await auditRows('customer_service_switched')).at(-1)).toMatchObject({
      outcome: 'success',
      details: { enabled: true },
    });
  });

  it('keeps targets in working hours, refuses a stale version and a Member', async () => {
    const { version } = await read();
    const saved = projectServiceSchema.parse(
      (
        await as(anna)
          .patch('/projects/DSP/service', {
            version,
            publicName: 'Dispatch app',
            targets: {
              firstReplyMinutes: 240,
              solveMinutes: 960,
              workingHours: { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
              timeZone: 'Europe/Warsaw',
            },
          })
          .expect(200)
      ).body,
    );
    expect(saved).toMatchObject({
      publicName: 'Dispatch app',
      targets: {
        firstReplyMinutes: 240,
        solveMinutes: 960,
        workingHours: { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
        timeZone: 'Europe/Warsaw',
      },
      dayMinutes: 480,
      version: version + 1,
    });
    await as(anna)
      .patch('/projects/DSP/service', { version, info: 'Old' })
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('version_conflict'));
    await as(piotr)
      .patch('/projects/DSP/service', { version: saved.version, info: 'Mine' })
      .expect(403);
    expect((await auditRows('customer_service_changed')).at(-1)).toMatchObject({
      outcome: 'denied',
      actor_id: piotr.userId,
    });
    // A Member reads it all the same.
    expect((await read(piotr)).publicName).toBe('Dispatch app');
    // Five minutes on Mondays: a year of working time would take centuries to reach.
    await as(anna)
      .patch('/projects/DSP/service', {
        version: saved.version,
        targets: {
          firstReplyMinutes: 60,
          solveMinutes: 366 * 1440,
          workingHours: { days: [1], from: '09:00', to: '09:05' },
          timeZone: null,
        },
      })
      .expect(422)
      .expect((response) =>
        expect(response.body).toMatchObject({
          code: 'validation_failed',
          fields: { 'targets.solveMinutes': 'too_long' },
        }),
      );
  });

  // Solved-when-shipped design, "The setting": When its fix ships by default, one more field of the same save and the same entry.
  it('reads When its fix ships by default and saves When it is Done as one change', async () => {
    const before = await read();
    expect(before.solvedWhen).toBe('ships');
    await as(piotr)
      .patch('/projects/DSP/service', { version: before.version, solvedWhen: 'done' })
      .expect(403);
    await as(anna)
      .patch('/projects/DSP/service', { version: before.version, solvedWhen: 'later' })
      .expect(422);
    const saved = projectServiceSchema.parse(
      (
        await as(anna)
          .patch('/projects/DSP/service', { version: before.version, solvedWhen: 'done' })
          .expect(200)
      ).body,
    );
    expect(saved).toMatchObject({ solvedWhen: 'done', version: before.version + 1 });
    expect((await read(piotr)).solvedWhen).toBe('done');
    expect((await auditRows('customer_service_changed')).at(-1)).toMatchObject({
      outcome: 'success',
      details: { fields: ['solvedWhen'] },
    });
    await as(anna)
      .patch('/projects/DSP/service', { version: saved.version, solvedWhen: 'ships' })
      .expect(200);
  });

  it('keeps at least one kind while on, each on a live type', async () => {
    const service = await read();
    await as(anna)
      .patch('/projects/DSP/service', { version: service.version, kinds: [] })
      .expect(422)
      .expect((response) => expect(response.body.code).toBe('no_kinds'));
    const bug = service.kinds[0]!;
    await one(
      sql`update issue_type set retired_at = now() where id = ${bug.typeId}::uuid returning id`,
    );
    await as(anna)
      .patch('/projects/DSP/service', { version: service.version, kinds: [bug] })
      .expect(422);
    await one(
      sql`update issue_type set retired_at = null where id = ${bug.typeId}::uuid returning id`,
    );
    // A customer's request is a standard issue, never an epic.
    const epic = projectDetailSchema
      .parse((await as(anna).get('/projects/DSP').expect(200)).body)
      .types.find((type) => type.level === 'epic')!;
    await as(anna)
      .patch('/projects/DSP/service', {
        version: service.version,
        kinds: [{ ...bug, typeId: epic.id }],
      })
      .expect(422);
    const kept = projectServiceSchema.parse(
      (
        await as(anna)
          .patch('/projects/DSP/service', {
            version: service.version,
            kinds: [
              { ...bug, label: 'Broken' },
              { label: 'Other', description: '', typeId: bug.typeId },
            ],
          })
          .expect(200)
      ).body,
    );
    expect(kept.kinds.map((kind) => kind.label)).toEqual(['Broken', 'Other']);
    expect(kept.kinds[0]!.id).toBe(bug.id);
  });

  it('lets anyone hear about requests themself, and an Admin name others', async () => {
    const mine = projectServiceSchema.parse(
      (await as(piotr).put(`/projects/DSP/service/watchers/${piotr.userId}`).expect(200)).body,
    );
    // Anna is on the list since she switched it on.
    expect(mine).toMatchObject({
      watching: true,
      watchers: [
        { id: anna.userId, name: 'Anna K.', image: null },
        { id: piotr.userId, name: 'Piotr', image: null },
      ],
    });
    await as(piotr).put(`/projects/DSP/service/watchers/${anna.userId}`).expect(403);
    await as(piotr).delete(`/projects/DSP/service/watchers/${piotr.userId}`).expect(200);
    await as(anna).put(`/projects/DSP/service/watchers/${piotr.userId}`).expect(200);
    expect((await read()).watchers.map((person) => person.id)).toEqual([anna.userId, piotr.userId]);
  });

  it('gives a company access from the project, never an archived one', async () => {
    const { companyId } = await seedCustomer({
      company: 'Northwind Logistics',
      email: 'lena@northwind.example',
      name: 'Lena P.',
    });
    expect((await read()).others).toEqual([
      { id: companyId, name: 'Northwind Logistics', shortName: null },
    ]);
    expect((await read(piotr)).others).toEqual([]);
    const given = projectServiceSchema.parse(
      (await as(anna).put(`/projects/DSP/service/companies/${companyId}`).expect(200)).body,
    );
    expect(given.companies.map((company) => company.id)).toEqual([companyId]);
    await as(piotr).delete(`/projects/DSP/service/companies/${companyId}`).expect(403);
    await rows(sql`update customer_company set archived_at = now() where id = ${companyId}::uuid`);
    await as(anna).delete(`/projects/DSP/service/companies/${companyId}`).expect(404);
  });

  it('is never switched on, nor given a company, in an Ideas project', async () => {
    await as(anna).post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' }).expect(201);
    await as(anna).post('/projects/IDEA/service/on', { version: 1, defaults: true }).expect(404);
    const { companyId } = await seedCustomer({
      company: 'Oakline Freight',
      email: 'kasia@oakline.example',
      name: 'Kasia',
    });
    await as(anna).put(`/projects/IDEA/service/companies/${companyId}`).expect(404);
    expect(
      await rows(sql`select from customer_company_project where company_id = ${companyId}::uuid`),
    ).toEqual([]);
  });

  it('switches off', async () => {
    const { version } = await read();
    const off = projectServiceSchema.parse(
      (await as(anna).post('/projects/DSP/service/off', { version }).expect(200)).body,
    );
    expect(off.enabled).toBe(false);
    expect(
      projectDetailSchema.parse((await as(anna).get('/projects/DSP').expect(200)).body)
        .customerService,
    ).toBe(false);
    const changes = (await as(anna).get('/projects/DSP/changes').expect(200)).body as {
      items: { action: string; enabled: boolean | null }[];
    };
    expect(changes.items[0]).toMatchObject({ action: 'customer_service_switched', enabled: false });
  });
});
