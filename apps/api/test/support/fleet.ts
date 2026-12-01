import type { INestApplication } from '@nestjs/common';
import {
  type Board,
  boardSchema,
  type Issue,
  type IssueType,
  issueSchema,
  type PlacedIssues,
  placedIssuesSchema,
  type ProjectDetail,
  projectDetailSchema,
  type ProjectSettings,
  projectSettingsSchema,
  type SprintList,
  sprintListSchema,
  type Status,
} from '@wilco/contracts';
import { sql } from 'kysely';
import type request from 'supertest';
import { type CallerBinding, defineAbilityFor } from '../../src/access/ability.js';
import type { Access } from '../../src/access/access.js';
import type { Caller } from '../../src/access/caller.js';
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

// A fresh database and app, Anna K. as Owner, Piotr as Member, and Fleet (FLT) made by Anna from the software template. `env` overrides the app's settings (testEnv).
export async function startFleet(env?: NodeJS.ProcessEnv): Promise<Fleet> {
  await freshDatabase();
  const app = await startApp(env);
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

// Moves FLT's issues as the person (Anna unless named) and answers where they are.
export async function place(f: Fleet, body: object, who: Person = f.anna): Promise<PlacedIssues> {
  return placedIssuesSchema.parse(
    (await client(f.app, who).post('/projects/FLT/order', body).expect(200)).body,
  );
}

// Plans FLT's next sprint as Anna and answers the open sprints.
export async function planSprint(f: Fleet, body: object = {}): Promise<SprintList> {
  return sprintListSchema.parse(
    (await client(f.app, f.anna).post('/projects/FLT/sprints', body).expect(201)).body,
  );
}

// An Owner's ability and bindings, for a test that calls a service directly: the only reason left to refuse is what the command reads from the database.
export async function ownerAccess(userId: string): Promise<Access> {
  const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
  const owner: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }];
  const caller: Caller = {
    userId,
    credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
    via: 'web',
    ip: null,
    userAgent: null,
    requestId: await uuidv7(),
    clientName: null,
  };
  return { caller, ability: defineAbilityFor(caller, owner), bindings: owner };
}

// A board move in FLT as the person (Anna unless named), unchecked: the test reads the answer.
export function moveCard(f: Fleet, body: object, who: Person = f.anna): request.Test {
  return client(f.app, who).post('/projects/FLT/board/move', body);
}

// FLT's board as the person (Anna unless named), with `query` as sent (`?scope=open&…`), parsed.
export async function board(f: Fleet, query = '', who: Person = f.anna): Promise<Board> {
  return boardSchema.parse(
    (await client(f.app, who).get(`/projects/FLT/board${query}`).expect(200)).body,
  );
}
