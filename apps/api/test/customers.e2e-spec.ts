import type { INestApplication } from '@nestjs/common';
import {
  customerCompanyDetailSchema,
  customerCompanyListSchema,
  customerPersonSchema,
  mentionForm,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { Sender } from '../src/mail/sender.js';
import { MailOutbox } from '../src/mail/outbox.js';
import { signInAs } from './support/auth.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { startApp } from './support/env.js';
import { client, type Person } from './support/http.js';

// Organisation › Customers (Customer Service design, "Who manages what"): Owners and Admins keep companies and their people, apart from People; one address is one kind of account.
describe('customers', () => {
  let app: INestApplication;
  let anna: Person; // Owner
  let jan: Person; // Admin
  let piotr: Person; // Member

  const as = (who: Person) => client(app, who);
  const addCompany = async (who: Person, name: string, shortName?: string) =>
    customerCompanyDetailSchema.parse(
      (
        await as(who)
          .post('/customers', { name, ...(shortName ? { shortName } : {}) })
          .expect(201)
      ).body,
    );
  const addPerson = (who: Person, companyId: string, email: string, name: string) =>
    as(who).post(`/customers/${companyId}/people`, { email, name });
  const customerLogin = (email: string, name: string) => signInAs(app, email, name);

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    jan = await signInAs(app, 'jan@example.com', 'Jan S.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId}`);
    await as(anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' })
      .expect(201);
  });
  afterAll(() => app?.close());

  let northwind: string;
  let lena: string;

  it('lets an Owner add a company and a person, and lists them with faces and no count', async () => {
    northwind = (await addCompany(anna, 'Northwind Logistics', 'Northwind')).id;
    const person = customerPersonSchema.parse(
      (await addPerson(anna, northwind, 'Lena@Northwind.example', 'Lena P.').expect(201)).body,
    );
    lena = person.id;
    expect(person).toMatchObject({ name: 'Lena P.', email: 'lena@northwind.example' });
    expect(
      await one(sql`select kind, email_verified from "user" where id = ${lena}::uuid`),
    ).toEqual({ kind: 'customer', email_verified: true });
    await as(anna).put(`/customers/${northwind}/projects/DSP`).expect(204);
    const list = customerCompanyListSchema.parse(
      (await as(anna).get('/customers').expect(200)).body,
    );
    expect(list.companies).toEqual([
      expect.objectContaining({
        name: 'Northwind Logistics',
        shortName: 'Northwind',
        people: [{ id: lena, name: 'Lena P.', image: null }],
        projects: [{ key: 'DSP', name: 'Dispatch' }],
      }),
    ]);
    expect(list.mail).toEqual({ ready: true, failing: false });
    expect(JSON.stringify(list)).not.toMatch(/count|total/i);
    await as(anna).post('/customers', { name: 'northwind logistics' }).expect(409, {
      statusCode: 409,
      code: 'company_exists',
      message: 'A company of this name exists already.',
    });
  });

  it('lets an Admin do the same, and refuses a Member on every route', async () => {
    const oakline = await addCompany(jan, 'Oakline Freight', 'Oakline');
    await addPerson(jan, oakline.id, 'kasia@oakline.example', 'Kasia').expect(201);
    const before = (await auditRows()).length;
    const unknown = '019aa0c0-0000-7000-8000-00000000dead';
    const refused = await Promise.all([
      as(piotr).get('/customers'),
      as(piotr).get(`/customers/${unknown}`),
      as(piotr).post('/customers', { name: 'Harbor Systems' }),
      as(piotr).patch(`/customers/${unknown}`, { name: 'X' }),
      as(piotr).post(`/customers/${unknown}/archive`),
      as(piotr).post(`/customers/${unknown}/people`, { email: 'x@harbor.example', name: 'X' }),
      as(piotr).post(`/customers/${unknown}/people/${unknown}/disable`),
      as(piotr).post(`/customers/${unknown}/people/${unknown}/enable`),
      as(piotr).delete(`/customers/${unknown}/people/${unknown}`),
      as(piotr).post(`/customers/${unknown}/people/${unknown}/portal-email`),
      as(piotr).put(`/customers/${unknown}/projects/DSP`),
      as(piotr).delete(`/customers/${unknown}/projects/DSP`),
    ]);
    expect(refused.map((response) => response.status)).toEqual(Array(12).fill(403));
    expect((await auditRows()).slice(before).every((row) => row.outcome === 'denied')).toBe(true);
  });

  it('keeps one address one kind of account', async () => {
    await addPerson(anna, northwind, 'Anna@Example.com', 'Anna').expect(409, {
      statusCode: 409,
      code: 'team_address',
      message: 'This address belongs to the team.',
    });
    await as(anna).post('/invitations', { email: 'maja@example.com', role: 'Member' }).expect(201);
    await addPerson(anna, northwind, 'maja@example.com', 'Maja W.')
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('team_address'));
    await as(anna)
      .post('/invitations', { email: 'lena@northwind.example', role: 'Member' })
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('customer_address'));
    const oakline = (await one(
      sql<{ id: string }>`select id from customer_company where name = 'Oakline Freight'`,
    )) as { id: string };
    await addPerson(anna, oakline.id, 'lena@northwind.example', 'Lena P.')
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('customer_elsewhere'));
  });

  it('keeps customers out of People, members, pickers and mentions', async () => {
    const users = (await as(anna).get('/users').expect(200)).body as { id: string }[];
    const people = (await as(anna).get('/projects/DSP/people').expect(200)).body as unknown;
    const members = (await as(anna).get('/projects/DSP/members').expect(200)).body as unknown;
    for (const answer of [users, people, members])
      expect(JSON.stringify(answer)).not.toContain(lena);
    const issue = (await as(anna).post('/projects/DSP/issues', { title: 'Gate 3' }).expect(201))
      .body as { key: string; id: string };
    await as(anna)
      .patch(`/issues/${issue.key}`, { assigneeId: lena, version: 1 })
      .expect(422)
      .expect((response) => expect(response.body.fields).toMatchObject({ assigneeId: 'unknown' }));
    await as(anna)
      .post(`/issues/${issue.key}/comments`, { body: `Ask ${mentionForm(lena, 'Lena P.')}` })
      .expect(201);
    expect(await rows(sql`select 1 from issue_mention where user_id = ${lena}::uuid`)).toEqual([]);
  });

  it('mails the portal address, and says when mail fails', async () => {
    await as(anna).post(`/customers/${northwind}/people/${lena}/portal-email`).expect(202);
    const mails = await rows(
      sql<{ kind: string; to: string; text: string }>`select kind, "to", text from mail_outbox`,
    );
    expect(mails).toEqual([
      expect.objectContaining({ kind: 'welcome', to: 'lena@northwind.example' }),
    ]);
    expect(mails[0]!.text).toContain('/support/sign-in/link?token=');
    app.get(Sender).useTransport({ sendMail: () => Promise.reject(new Error('refused')) });
    await app.get(MailOutbox).run();
    const list = customerCompanyListSchema.parse(
      (await as(anna).get('/customers').expect(200)).body,
    );
    expect(list.mail).toEqual({ ready: true, failing: true });
  });

  it('removes a person, who keeps their name on requests and can come back elsewhere', async () => {
    const session = await customerLogin('lena@northwind.example', 'Lena P.');
    await client(app, session).get('/me').expect(403);
    await rows(sql`update issue set reporter_id = ${lena}::uuid`);
    await as(anna).delete(`/customers/${northwind}/people/${lena}`).expect(204);
    await client(app, session).get('/me').expect(401);
    expect(
      await one(
        sql`select disabled_at is not null as disabled from "user" where id = ${lena}::uuid`,
      ),
    ).toEqual({ disabled: true });
    expect((await as(anna).get('/issues/DSP-1').expect(200)).body).toMatchObject({
      reporter: { id: lena, name: 'Lena P.' },
    });
    const oakline = (await one(
      sql<{ id: string }>`select id from customer_company where name = 'Oakline Freight'`,
    )) as { id: string };
    const back = customerPersonSchema.parse(
      (await addPerson(anna, oakline.id, 'lena@northwind.example', 'Lena P.').expect(201)).body,
    );
    expect(back).toMatchObject({ id: lena, disabledAt: null });
  });

  it('ends the sessions of an archived company', async () => {
    await addPerson(anna, northwind, 'marek@northwind.example', 'Marek D.').expect(201);
    const marek = await customerLogin('marek@northwind.example', 'Marek D.');
    await client(app, marek).get('/me').expect(403);
    const archived = customerCompanyDetailSchema.parse(
      (await as(anna).post(`/customers/${northwind}/archive`).expect(200)).body,
    );
    expect(archived.archivedAt).not.toBeNull();
    await client(app, marek).get('/me').expect(401);
    const list = customerCompanyListSchema.parse(
      (await as(anna).get('/customers').expect(200)).body,
    );
    expect(list.companies.map((company) => company.name)).toEqual([
      'Oakline Freight',
      'Northwind Logistics',
    ]);
  });

  it('records ids only', async () => {
    const entries = (await auditRows()).filter((row) => row.action.startsWith('customer_'));
    expect(entries.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'customer_company_created',
        'customer_person_added',
        'customer_access_given',
        'customer_person_removed',
        'customer_company_archived',
      ]),
    );
    for (const row of entries) expect(JSON.stringify(row.details)).not.toContain('@');
  });
});
