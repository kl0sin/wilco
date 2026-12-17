import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import { signInAs } from './auth.js';
import { one, rows } from './db.js';
import type { Person } from './http.js';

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

// A request as rows, on an issue the team already has: the issue marked as raised by the customer, and its `service_request` with what was sent and waiting since now.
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
    sql`update issue set requester_id = ${userId}::uuid, customer_company_id = ${companyId}::uuid where id = ${issueId}::uuid`,
  );
  await rows(sql`insert into service_request (issue_id, company_id, number, title, message, waiting_since)
    values (${issueId}::uuid, ${companyId}::uuid, ${number}, ${title}, ${message}, now())`);
}
