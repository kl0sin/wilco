import type { INestApplication } from '@nestjs/common';
import {
  type PortalRequest,
  portalRequestSchema,
  type ProjectDetail,
  projectDetailSchema,
  type ProjectService,
  projectServiceSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './auth.js';
import { freshDatabase, one, rows } from './db.js';
import { startApp, TEST_ORIGIN } from './env.js';
import { client, type Person } from './http.js';

// A customer person in a company (Customer Service design, "Data"), written as rows: the company found by name or added, the `user` row as Organisation › Customers makes it (kind customer, the address lower-cased, verified), the person's row, and the company's access to `projectKeys`. The organisation and a team member to stand as the one who added them must exist (sign Anna in first).
export async function seedCustomer({
  company,
  shortName,
  email,
  name,
  projectKeys = [],
}: {
  company: string;
  shortName?: string;
  email: string;
  name: string;
  projectKeys?: readonly string[];
}): Promise<{ userId: string; companyId: string }> {
  const { id: by } = await one(
    sql<{ id: string }>`select id from "user" where kind = 'internal' order by created_at limit 1`,
  );
  const found = await rows(
    sql<{
      id: string;
    }>`select id from customer_company where lower(name) = lower(${company}) and archived_at is null`,
  );
  const companyId =
    found[0]?.id ??
    (
      await one(
        sql<{ id: string }>`insert into customer_company (org_id, name, short_name)
          select id, ${company}, ${shortName ?? null} from organisation returning id`,
      )
    ).id;
  const { id: userId } = await one(
    sql<{ id: string }>`insert into "user" (email, name, email_verified, kind)
      values (${email.trim().toLowerCase()}, ${name}, true, 'customer') returning id`,
  );
  await rows(
    sql`insert into customer_person (user_id, company_id, added_by) values (${userId}, ${companyId}, ${by})`,
  );
  for (const key of projectKeys)
    await rows(sql`insert into customer_company_project (company_id, project_id, granted_by)
      select ${companyId}::uuid, id, ${by}::uuid from project where key = ${key}
      on conflict do nothing`);
  return { userId, companyId };
}

// A seeded customer signed in through the development route, which lets a stored customer in as that customer.
export async function customerSession(
  app: INestApplication,
  email: string,
  name: string,
  company = 'Northwind Logistics',
): Promise<Person> {
  await seedCustomer({ company, email, name });
  return signInAs(app, email, name);
}

// A request as rows, on an issue the team already has: the issue marked as raised by the customer, its title and description the customer's words, and its `service_request` waiting since now.
export async function seedRequest({
  issueId,
  userId,
  companyId,
  number,
  title,
  message,
}: {
  issueId: string;
  userId: string;
  companyId: string;
  number: number;
  title: string;
  message: string;
}): Promise<void> {
  await rows(
    sql`update issue set requester_id = ${userId}::uuid, customer_company_id = ${companyId}::uuid, title = ${title}, description = ${message} where id = ${issueId}::uuid`,
  );
  await rows(sql`insert into service_request (issue_id, company_id, number, waiting_since)
    values (${issueId}::uuid, ${companyId}::uuid, ${number}, now())`);
}

export type Desk = {
  app: INestApplication;
  anna: Person; // Owner
  piotr: Person; // Member, hears about DSP's requests
  jan: Person; // Member: reads DSP, not DPF
  lena: Person; // Northwind
  marek: Person; // Northwind
  kasia: Person; // Oakline
  northwind: string;
  oakline: string;
  dsp: ProjectDetail;
  dpf: ProjectDetail;
  service(key: string): Promise<ProjectService>;
  // The portal's routes as `who`, from wilco's own origin, a preview header when given.
  portal(
    who: Person,
    preview?: string,
  ): { get(path: string): request.Test; post(path: string, body?: object): request.Test };
  // Raises a request in DSP (the kind by its index) as `who`, answering it as the portal does.
  raise(who: Person, title: string, message?: string, kind?: number): Promise<PortalRequest>;
};

// A help desk: Anna, Piotr (who hears about DSP's requests) and Jan S.; Dispatch (DSP, open to the organisation) and Depot floor (DPF, private), both with Customer Service on and its three offered kinds; Northwind Logistics (Lena P., Marek D.) with access to both, Oakline Freight (Kasia) to DSP. `env` overrides the app's settings.
export async function startDesk(env?: NodeJS.ProcessEnv): Promise<Desk> {
  await freshDatabase();
  const app = await startApp(env);
  const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
  const piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  const jan = await signInAs(app, 'jan@example.com', 'Jan S.');
  const as = client(app, anna);
  await as.post('/projects', { key: 'DSP', name: 'Dispatch', template: 'software' }).expect(201);
  await as
    .post('/projects', {
      key: 'DPF',
      name: 'Depot floor',
      template: 'software',
      visibility: 'private',
    })
    .expect(201);
  const service = async (key: string) =>
    projectServiceSchema.parse((await as.get(`/projects/${key}/service`).expect(200)).body);
  for (const key of ['DSP', 'DPF'])
    await as
      .post(`/projects/${key}/service/on`, {
        version: (await service(key)).version,
        defaults: true,
      })
      .expect(200);
  await client(app, piotr).put(`/projects/DSP/service/watchers/${piotr.userId}`).expect(200);
  const { companyId: northwind } = await seedCustomer({
    company: 'Northwind Logistics',
    shortName: 'Northwind',
    email: 'lena@northwind.example',
    name: 'Lena P.',
    projectKeys: ['DSP', 'DPF'],
  });
  await seedCustomer({
    company: 'Northwind Logistics',
    email: 'marek@northwind.example',
    name: 'Marek D.',
  });
  const { companyId: oakline } = await seedCustomer({
    company: 'Oakline Freight',
    shortName: 'Oakline',
    email: 'kasia@oakline.example',
    name: 'Kasia',
    projectKeys: ['DSP'],
  });
  const detail = async (key: string) =>
    projectDetailSchema.parse((await as.get(`/projects/${key}`).expect(200)).body);
  const dsp = await detail('DSP');
  const portal = (who: Person, preview?: string) => {
    const send = (method: 'get' | 'post', path: string, body?: object) => {
      const pending = request(app.getHttpServer())
        [method](`/api/v1/portal${path}`)
        .set('Cookie', who.cookie)
        .set('Origin', TEST_ORIGIN);
      if (preview) pending.set('X-Wilco-Preview', preview);
      return body === undefined ? pending : pending.send(body);
    };
    return {
      get: (path: string) => send('get', path),
      post: (path: string, body?: object) => send('post', path, body ?? {}),
    };
  };
  const kinds = (await service('DSP')).kinds;
  return {
    app,
    anna,
    piotr,
    jan,
    lena: await signInAs(app, 'lena@northwind.example', 'Lena P.'),
    marek: await signInAs(app, 'marek@northwind.example', 'Marek D.'),
    kasia: await signInAs(app, 'kasia@oakline.example', 'Kasia'),
    northwind,
    oakline,
    dsp,
    dpf: await detail('DPF'),
    service,
    portal,
    raise: async (who, title, message = `${title}, since this morning.`, kind = 0) =>
      portalRequestSchema.parse(
        (
          await portal(who)
            .post('/requests', { project: dsp.id, kind: kinds[kind]!.id, title, message })
            .expect(201)
        ).body,
      ),
  };
}
