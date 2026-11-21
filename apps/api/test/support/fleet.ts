import type { INestApplication } from '@nestjs/common';
import {
  type Issue,
  type IssueType,
  issueSchema,
  type ProjectDetail,
  projectDetailSchema,
  type Status,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './auth.js';
import { freshDatabase, one } from './db.js';
import { startApp } from './env.js';
import { client, type Person } from './http.js';

export type Fleet = {
  app: INestApplication;
  anna: Person;
  piotr: Person;
  fleet: ProjectDetail;
  status(name: string): Status;
  type(name: string): IssueType;
};

function byName<T extends { name: string }>(list: T[], name: string): T {
  const found = list.find((item) => item.name === name);
  if (!found) throw new Error(`Fleet has no ${name}.`);
  return found;
}

// A fresh database and app, Anna K. as Owner, Piotr as Member, and Fleet (FLT) made by Anna from the software template.
export async function startFleet(): Promise<Fleet> {
  await freshDatabase();
  const app = await startApp();
  const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
  const piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  await client(app, anna)
    .post('/projects', { key: 'FLT', name: 'Fleet', template: 'software' })
    .expect(201);
  const fleet = projectDetailSchema.parse(
    (await client(app, anna).get('/projects/FLT').expect(200)).body,
  );
  return {
    app,
    anna,
    piotr,
    fleet,
    status: (name) => byName(fleet.statuses, name),
    type: (name) => byName(fleet.types, name),
  };
}

export async function createIssue(f: Fleet, body: object, who: Person = f.anna): Promise<Issue> {
  return issueSchema.parse(
    (await client(f.app, who).post('/projects/FLT/issues', body).expect(201)).body,
  );
}

// Node has no UUIDv7, so the database makes one.
export async function uuidv7(): Promise<string> {
  return (await one(sql<{ id: string }>`select uuidv7() as id`)).id;
}

// A sprint with the days a test needs, inserted as the migration role: the product plans no sprint in the past. `ended` stamps ended_at, as a settle would.
export async function pastSprint(
  f: Fleet,
  {
    number,
    start,
    end,
    ended = false,
    project = f.fleet.id,
  }: { number: number; start: string; end: string; ended?: boolean; project?: string },
): Promise<{ id: string }> {
  return one(sql<{
    id: string;
  }>`insert into sprint (project_id, number, name, start_date, end_date, created_by, ended_at)
    values (${project}::uuid, ${number}, ${`Sprint ${number}`}, ${start}::date, ${end}::date, ${f.anna.userId}::uuid, ${ended ? sql`now()` : null})
    returning id`);
}

// A day relative to the organisation's today (UTC unless a test set a zone), as `YYYY-MM-DD`.
export async function day(offset = 0): Promise<string> {
  return (
    await one(
      sql<{ day: string }>`select ((now() at time zone 'UTC')::date + ${offset}::int)::text as day`,
    )
  ).day;
}
