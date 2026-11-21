import type { INestApplication } from '@nestjs/common';
import {
  type Issue,
  type IssueType,
  issueSchema,
  type ProjectDetail,
  projectDetailSchema,
  type ProjectSettings,
  projectSettingsSchema,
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
  // FLT's settings as `who` reads them (Anna by default), and its configuration version now.
  settings(who?: Person): Promise<ProjectSettings>;
  version(): Promise<number>;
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
  const settings = async (who: Person = anna) =>
    projectSettingsSchema.parse(
      (await client(app, who).get('/projects/FLT/settings').expect(200)).body,
    );
  return {
    app,
    anna,
    piotr,
    fleet,
    status: (name) => byName(fleet.statuses, name),
    type: (name) => byName(fleet.types, name),
    settings,
    version: async () => (await settings()).project.configVersion,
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
