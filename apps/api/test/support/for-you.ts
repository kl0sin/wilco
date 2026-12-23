import type { INestApplication } from '@nestjs/common';
import {
  type ForYou,
  type ForYouItem,
  type ForYouWorkGroup,
  forYouNewSchema,
  forYouSchema,
  type Issue,
  issueSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { expect } from 'vitest';
import { FOR_YOU_SETTINGS, type ForYouSettings } from '../../src/for-you/for-you.service.js';
import { client, type Person } from './http.js';

// For you through its routes, as the web reads it, with the probe checked against the read on every read without `since` (design call 38: the probe is true exactly when a part has a row new since the look and not opened).

export async function probe(app: INestApplication, who: Person): Promise<boolean> {
  return forYouNewSchema.parse((await client(app, who).get('/me/for-you/new').expect(200)).body)
    .new;
}

export async function forYou(app: INestApplication, who: Person, query = ''): Promise<ForYou> {
  const answer = forYouSchema.parse(
    (await client(app, who).get(`/me/for-you${query}`).expect(200)).body,
  );
  if (query === '') {
    const rows = [...answer.needs, ...answer.follow, ...Object.values(answer.work ?? {}).flat()];
    const fresh = rows.some(
      (item) => !item.opened && (answer.look === null || item.at > answer.look),
    );
    expect(await probe(app, who), 'the probe agrees with the read').toBe(fresh);
  }
  return answer;
}

/** The row of `key` and its part (Needs you, a group of my work, or Moved on what you follow), or null. */
export function rowOf(
  answer: ForYou,
  key: string,
): { part: 'needs' | 'follow' | ForYouWorkGroup; item: ForYouItem } | null {
  const needs = answer.needs.find((item) => item.issue.key === key);
  if (needs) return { part: 'needs', item: needs };
  const group = workGroupOf(answer, key);
  if (group) return { part: group, item: workRowOf(answer, key)! };
  const follow = answer.follow.find((item) => item.issue.key === key);
  return follow ? { part: 'follow', item: follow } : null;
}

/** The group of my work that holds `key`, or null. */
export function workGroupOf(answer: ForYou, key: string): ForYouWorkGroup | null {
  const groups = Object.entries(answer.work ?? {}) as [ForYouWorkGroup, ForYouItem[]][];
  return groups.find(([, items]) => items.some((item) => item.issue.key === key))?.[0] ?? null;
}

/** The row of `key` in my work, or null. */
export function workRowOf(answer: ForYou, key: string): ForYouItem | null {
  for (const items of Object.values(answer.work ?? {}))
    for (const item of items) if (item.issue.key === key) return item;
  return null;
}

/** The part and the kinds of the acts of `key`'s row, or null. */
export async function reached(
  app: INestApplication,
  who: Person,
  key: string,
): Promise<[string, string[]] | null> {
  const row = rowOf(await forYou(app, who), key);
  return row && [row.part, row.item.acts.map((act) => act.kind)];
}

/** Reads For you and stamps the look with its readAt, as the page does after drawing it. */
export async function lookAt(app: INestApplication, who: Person): Promise<ForYou> {
  const answer = await forYou(app, who);
  await client(app, who).post('/me/for-you/look', { readAt: answer.readAt }).expect(204);
  return answer;
}

export async function opened(app: INestApplication, who: Person, key: string): Promise<void> {
  await client(app, who).post(`/issues/${key}/seen`).expect(204);
}

export function settings(app: INestApplication): ForYouSettings {
  return app.get<ForYouSettings>(FOR_YOU_SETTINGS);
}

export async function issueAs(app: INestApplication, who: Person, key: string): Promise<Issue> {
  return issueSchema.parse((await client(app, who).get(`/issues/${key}`).expect(200)).body);
}

/** Moves the issue to the status of that name in its project, as `who`. */
export async function moveTo(
  app: INestApplication,
  who: Person,
  key: string,
  status: string,
): Promise<void> {
  const issue = await issueAs(app, who, key);
  const project = projectDetailSchema.parse(
    (await client(app, who).get(`/projects/${issue.projectKey}`).expect(200)).body,
  );
  const toStatusId = project.statuses.find((s) => s.name === status)?.id;
  await client(app, who)
    .post(`/issues/${key}/transition`, { version: issue.version, toStatusId })
    .expect(200);
}

/** Changes the issue as `who` (the version read first). */
export async function change(
  app: INestApplication,
  who: Person,
  key: string,
  body: object,
): Promise<void> {
  const { version } = await issueAs(app, who, key);
  await client(app, who)
    .patch(`/issues/${key}`, { version, ...body })
    .expect(200);
}

export async function comment(
  app: INestApplication,
  who: Person,
  key: string,
  body: string,
): Promise<string> {
  return (
    (await client(app, who).post(`/issues/${key}/comments`, { body }).expect(201)).body as {
      id: string;
    }
  ).id;
}
