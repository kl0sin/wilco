import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { expect, type Page } from '@playwright/test';

// Attachments through the stack's real routes, for the flows (attachments plan, delivery A): `page` is a signed-in page on the app, whose origin the API's Origin check wants.

const origin = (page: Page) => new URL(page.url()).origin;

/** Uploads a file to an issue through `POST /api/v1/issues/:key/attachments`, as the page's person, and answers the stored file's id once the server confirmed it (201). `file` is a path (its base name is the file's name unless `name` says otherwise) or the bytes with `name`. With `held`, the file waits for an editor's save or a comment, as a paste does. */
export async function uploadAttachment(
  page: Page,
  issueKey: string,
  file: string | Buffer,
  { name, held = false }: { name?: string; held?: boolean } = {},
): Promise<string> {
  const bytes = typeof file === 'string' ? await readFile(file) : file;
  const fileName = name ?? (typeof file === 'string' ? basename(file) : undefined);
  if (fileName === undefined) throw new Error('uploadAttachment: name the bytes.');
  const query = new URLSearchParams({
    id: uuidv7(),
    name: fileName,
    ...(held ? { held: 'true' } : {}),
  });
  const answer = await page.request.post(`/api/v1/issues/${issueKey}/attachments?${query}`, {
    data: bytes,
    headers: { origin: origin(page), 'content-type': 'application/octet-stream' },
  });
  expect(answer.status(), `the upload of ${fileName} answered ${answer.status()}`).toBe(201);
  return attachmentIdOf(await answer.json());
}

/** The id in an upload's or a list item's answer. */
export function attachmentIdOf(body: unknown): string {
  const id = (body as { id?: unknown }).id;
  if (typeof id !== 'string') throw new Error('The answer names no attachment id.');
  return id;
}

/** The ids of an issue's files as `GET /api/v1/issues/:key/attachments` lists them, newest first. */
export async function attachmentIds(page: Page, issueKey: string): Promise<string[]> {
  const answer = await page.request.get(`/api/v1/issues/${issueKey}/attachments`);
  expect(answer.status(), `the list of ${issueKey}'s files`).toBe(200);
  return ((await answer.json()) as { items: unknown[] }).items.map(attachmentIdOf);
}

/** A version 7 UUID, as the web chooses an upload's id: the time in its first 48 bits, then random bits. */
export function uuidv7(): string {
  const hex = Date.now().toString(16).padStart(12, '0') + randomUUID().replace(/-/g, '').slice(12);
  const bytes = hex.split('');
  bytes[12] = '7';
  bytes[16] = ((parseInt(bytes[16]!, 16) & 0x3) | 0x8).toString(16);
  const v = bytes.join('');
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
