import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  activityPageSchema,
  type Attachment,
  attachmentListSchema,
  attachmentRemovedSchema,
  attachmentSchema,
  historyPageSchema,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import request from 'supertest';
import { sweep } from '../src/attachments/sweep.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { fetchFile, fixtures, upload } from './support/attachments.js';
import { one, rows } from './support/db.js';
import { TEST_ATTACHMENTS_DIR, TEST_ORIGIN, startApp } from './support/env.js';
import { createIssue, type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person, rawPost } from './support/http.js';

// Attachments over /api/v1 (attachments plan, delivery A, task 12): every kind, the limits, the headers of every file response, Range, posters, delete and its Undo, the sweep, comments and the description taking files, and Activity.
describe('attachments over /api/v1', () => {
  let f: Fleet;
  let files: Awaited<ReturnType<typeof fixtures>>;
  const as = (who: Person) => client(f.app, who);
  const added = async (key: string, name: string, bytes: Buffer, options = {}, who?: Person) =>
    attachmentSchema.parse(
      (await upload(f.app, who ?? f.anna, key, name, bytes, options).expect(201)).body,
    );
  const newIssue = async (title: string) => (await createIssue(f, { title })).key;
  const stored = (id: string) => join(TEST_ATTACHMENTS_DIR, id);
  // The attachment lines of Activity, newest first, and a comment as "comment".
  const activity = async (key: string) =>
    activityPageSchema
      .parse((await as(f.anna).get(`/issues/${key}/activity`).expect(200)).body)
      .items.flatMap((item) =>
        item.type === 'comment'
          ? ['comment']
          : item.changes
              .filter((change) => change.kind.startsWith('attachment_'))
              .map(
                (change) =>
                  `${change.kind === 'attachment_added' ? 'added' : 'removed'} ${change.newDisplay ?? change.oldDisplay} ${change.newId ?? change.oldId}`,
              ),
      );
  const history = async (key: string) =>
    historyPageSchema
      .parse((await as(f.anna).get(`/issues/${key}/history`).expect(200)).body)
      .items.flatMap((entry) =>
        entry.changes
          .filter((change) => change.kind.startsWith('attachment_'))
          .map((change) => `${change.kind} ${change.newDisplay ?? change.oldDisplay}`),
      );
  const list = async (key: string, who: Person = f.anna) =>
    attachmentListSchema.parse((await as(who).get(`/issues/${key}/attachments`).expect(200)).body);

  beforeAll(async () => {
    f = await startFleet({ ATTACHMENT_MAX_MB: '1' });
    files = await fixtures();
  });
  afterAll(() => f?.app.close());

  it('takes every kind by its bytes and name, and lists them newest first with the limit', async () => {
    const key = await newIssue('Bay 7 pad');
    const names: [string, keyof typeof files, string][] = [
      ['pad-after-fix.png', 'png', 'image'],
      ['bay-7-photo.jpg', 'jpeg', 'image'],
      ['spinner.gif', 'gif', 'image'],
      ['tablet-8in-depot.webp', 'webp', 'image'],
      ['handover-sheet-riverside.pdf', 'pdf', 'pdf'],
      ['rotation-riverside.mp4', 'mp4', 'video'],
      ['rotation.webm', 'webm', 'video'],
      ['rotation.mov', 'quicktime', 'video'],
      ['notes.txt', 'text', 'file'],
      ['pad-sizes.csv', 'csv', 'file'],
      ['route.json', 'json', 'file'],
      ['sheets.zip', 'zip', 'file'],
      ['handover.docx', 'zip', 'file'],
      ['sketch.svg', 'svg', 'file'],
      ['page.html', 'html', 'file'],
    ];
    const answers: Attachment[] = [];
    for (const [name, kind, look] of names) {
      const answer = await added(key, name, files[kind]);
      expect(answer).toMatchObject({
        issueKey: key,
        name,
        kind: name.endsWith('.docx') ? 'office' : kind,
        look,
        thumb: look === 'image',
        inDescription: false,
        commentId: null,
        uploader: { id: f.anna.userId, name: 'Anna K.' },
        mayDelete: true,
        held: false,
      });
      expect(existsSync(stored(answer.id))).toBe(true);
      answers.push(answer);
    }
    const listed = await list(key);
    expect(listed.maxBytes).toBe(1024 * 1024);
    expect(listed.items.map((item) => item.name)).toEqual(names.map(([name]) => name).reverse());
    // The client's type never counts: the stored size is what the server counted.
    const csv = answers.find((answer) => answer.name === 'pad-sizes.csv');
    expect(csv?.size).toBe(files.csv.length);
    // Each with its Activity line.
    expect((await activity(key)).filter((line) => line.startsWith('added'))).toHaveLength(
      names.length,
    );
  });

  it('gives a picture its stored size in pixels and any other file none, in the upload’s answer and the list', async () => {
    const key = await newIssue('Bay 7 pad sizes');
    const png = await added(key, 'pad-after-fix.png', files.png);
    const pdf = await added(key, 'handover-sheet-riverside.pdf', files.pdf);
    expect([png.width, png.height, pdf.width, pdf.height]).toEqual([64, 48, null, null]);
    expect((await list(key)).items.map((item) => [item.name, item.width, item.height])).toEqual([
      ['handover-sheet-riverside.pdf', null, null],
      ['pad-after-fix.png', 64, 48],
    ]);
  });

  it('refuses by the bytes whatever the name says, and a type other than octet-stream', async () => {
    const key = await newIssue('Refusals');
    const refused = async (name: string, bytes: Buffer, type?: string) =>
      (await upload(f.app, f.anna, key, name, bytes, type ? { type } : {}).expect(415)).body;
    const body = {
      statusCode: 415,
      code: 'kind_not_allowed',
      message: 'This kind is not allowed.',
    };
    expect(await refused('pad.png', files.pdf)).toEqual(body);
    expect(await refused('pad.exe', files.png)).toEqual(body);
    expect(await refused('pad.jpg', files.png)).toEqual(body);
    expect(await refused('tool.jar', files.zip)).toEqual(body);
    expect(await refused('pad.png', files.svg)).toEqual(body);
    expect(await refused('empty.txt', Buffer.alloc(0))).toEqual(body);
    // A picture sharp cannot read.
    expect(await refused('broken.png', files.png.subarray(0, 40))).toEqual(body);
    // A .json sent as application/json, larger than Nest's JSON limit: 415, never the parser's 413.
    const big = Buffer.from(JSON.stringify({ rows: 'x'.repeat(200_000) }));
    expect(await refused('route.json', big, 'application/json')).toEqual(body);
    expect(await refused('route.json', files.json, 'application/json')).toEqual(body);
    expect((await list(key)).items).toEqual([]);
  });

  it('answers 413 by the header before reading, and cuts a chunked body at the limit', async () => {
    const key = await newIssue('Limits');
    const path = `/api/v1/issues/${key}/attachments?name=big.txt`;
    const headers = {
      Cookie: f.anna.cookie,
      Origin: TEST_ORIGIN,
      'Content-Type': 'application/octet-stream',
    };
    const big = 'a'.repeat(1024 * 1024 + 10);
    const declared = await rawPost(f.app, path, big, { headers });
    expect([declared.status, JSON.parse(declared.body)]).toEqual([
      413,
      { statusCode: 413, code: 'too_large', message: 'Too large: 1 MB at most.' },
    ]);
    const chunked = await rawPost(f.app, path, big, { headers, chunked: true, end: false });
    expect([chunked.status, JSON.parse(chunked.body).code]).toEqual([413, 'too_large']);
    expect((await list(key)).items).toEqual([]);
    // Nothing of either stays on disk.
    await sweep(f.app.get<Kysely<DB>>(KYSELY), TEST_ATTACHMENTS_DIR, Date.now() + 2 * 3600_000);
    expect((await readdir(TEST_ATTACHMENTS_DIR)).filter((name) => name.startsWith('tmp-'))).toEqual(
      [],
    );
  });

  it('answers 507 before reading a byte when the file would leave less free space than the floor', async () => {
    const key = await newIssue('Full disk');
    // A second process on the same database and directory, with a floor no disk clears (1 PB).
    const full = await startApp({ ATTACHMENTS_MIN_FREE_MB: '1000000000' });
    try {
      const before = await readdir(TEST_ATTACHMENTS_DIR);
      const response = await upload(full, f.anna, key, 'notes.txt', files.text).expect(507);
      expect([response.body, await readdir(TEST_ATTACHMENTS_DIR)]).toEqual([
        {
          statusCode: 507,
          code: 'storage_full',
          message: 'The server has no room for more files.',
        },
        before,
      ]);
    } finally {
      await full.close();
    }
    // The default floor (1 GB) lets the same file in.
    await added(key, 'notes.txt', files.text);
  });

  it('answers the stored file to the same id again, writing nothing twice', async () => {
    const key = await newIssue('Retry');
    const id = await uuidv7();
    const first = await added(key, 'pad-sizes.csv', files.csv, { id });
    const again = await upload(f.app, f.anna, key, 'pad-sizes.csv', files.csv, { id }).expect(200);
    expect(again.body).toEqual(first);
    expect(await activity(key)).toEqual([`added pad-sizes.csv ${id}`]);
  });

  it('serves every file with its headers: the view inline, the original as a download, odd names whole', async () => {
    const key = await newIssue('Headers');
    const picture = await added(key, 'bay 7 é 日本.png', files.png);
    const common = {
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cross-origin-resource-policy': 'same-origin',
      'cache-control': 'private, no-cache',
    };
    const view = await fetchFile(f.app, f.anna, `/attachments/${picture.id}`).expect(200);
    expect(view.headers).toMatchObject({ ...common, 'content-type': 'image/webp' });
    expect(view.headers['content-disposition']).toMatch(
      /^inline; filename=".+"; filename\*=UTF-8''bay%207%20%C3%A9%20%E6%97%A5%E6%9C%AC\.png$/,
    );
    const original = await fetchFile(f.app, f.anna, `/attachments/${picture.id}/download`).expect(
      200,
    );
    expect(original.headers).toMatchObject({ ...common, 'content-type': 'image/png' });
    expect(original.headers['content-disposition']).toMatch(/^attachment; /);
    expect((original.body as Buffer).subarray(0, 4)).toEqual(files.png.subarray(0, 4));
    const thumb = await fetchFile(f.app, f.anna, `/attachments/${picture.id}/thumb`).expect(200);
    expect(thumb.headers).toMatchObject({ ...common, 'content-type': 'image/webp' });
    // The ETag answers 304 with the same rules, after the read rule ran again.
    const etag = String(view.headers.etag);
    const cached = await request(f.app.getHttpServer())
      .get(`/api/v1/attachments/${picture.id}`)
      .set('Cookie', f.anna.cookie)
      .set('If-None-Match', etag)
      .expect(304);
    expect(cached.headers).toMatchObject(common);
    // SVG and HTML are only ever bytes to save, on either route.
    for (const [name, bytes] of [
      ['sketch.svg', files.svg],
      ['page.html', files.html],
    ] as const) {
      const file = await added(key, name, bytes);
      for (const path of [`/attachments/${file.id}`, `/attachments/${file.id}/download`]) {
        const served = await fetchFile(f.app, f.anna, path).expect(200);
        expect(served.headers).toMatchObject({
          ...common,
          'content-type': 'application/octet-stream',
        });
        expect(served.headers['content-disposition']).toMatch(/^attachment; /);
      }
      await fetchFile(f.app, f.anna, `/attachments/${file.id}/thumb`).expect(404);
    }
    // A text is a download too, its type from the sniff.
    const csv = await added(key, 'pad-sizes.csv', files.csv);
    const served = await fetchFile(f.app, f.anna, `/attachments/${csv.id}`).expect(200);
    expect(served.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(served.headers['content-disposition']).toMatch(/^attachment; /);
  });

  it('streams a video with Range: 206 with Content-Range, 416 past its end, the headers kept', async () => {
    const key = await newIssue('Video');
    const video = await added(key, 'rotation-riverside.mp4', files.mp4);
    const part = await fetchFile(f.app, f.anna, `/attachments/${video.id}`)
      .set('Range', 'bytes=0-99')
      .expect(206);
    expect(part.headers).toMatchObject({
      'content-range': `bytes 0-99/${files.mp4.length}`,
      'content-type': 'video/mp4',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    });
    expect(part.headers['content-disposition']).toMatch(/^inline; /);
    expect(part.body).toEqual(files.mp4.subarray(0, 100));
    const past = await fetchFile(f.app, f.anna, `/attachments/${video.id}`)
      .set('Range', `bytes=${files.mp4.length + 10}-`)
      .expect(416);
    expect(past.headers['content-range']).toBe(`bytes */${files.mp4.length}`);
  });

  it('takes a poster once from the uploader, as the thumbnail', async () => {
    const key = await newIssue('Poster');
    const pdf = await added(key, 'handover-sheet-riverside.pdf', files.pdf);
    const put = (bytes: Buffer, type = 'image/png', who: Person = f.anna) =>
      request(f.app.getHttpServer())
        .put(`/api/v1/attachments/${pdf.id}/poster`)
        .set('Cookie', who.cookie)
        .set('Origin', TEST_ORIGIN)
        .set('Content-Type', type)
        .send(bytes);
    await put(files.png, 'image/webp').expect(415);
    await put(files.pdf).expect(415);
    await put(files.png, 'image/png', f.piotr).expect(404);
    await fetchFile(f.app, f.anna, `/attachments/${pdf.id}/thumb`).expect(404);
    await put(files.png).expect(204);
    const thumb = await fetchFile(f.app, f.anna, `/attachments/${pdf.id}/thumb`).expect(200);
    expect(thumb.headers['content-type']).toBe('image/webp');
    await put(files.jpeg, 'image/jpeg').expect(204);
    const again = await fetchFile(f.app, f.anna, `/attachments/${pdf.id}/thumb`).expect(200);
    expect(again.body).toEqual(thumb.body);
    expect((await list(key)).items[0]).toMatchObject({ id: pdf.id, thumb: true });
  });

  // A poster is a write on the issue (security review A2-4): its uploader needs `update` on the issue and a project that is not archived, as an upload does.
  it('refuses a poster from an uploader who no longer writes there, or in an archived project', async () => {
    const key = await newIssue('Poster rights');
    const pdf = await added(key, 'route-card.pdf', files.pdf, {}, f.piotr);
    const put = () =>
      request(f.app.getHttpServer())
        .put(`/api/v1/attachments/${pdf.id}/poster`)
        .set('Cookie', f.piotr.cookie)
        .set('Origin', TEST_ORIGIN)
        .set('Content-Type', 'image/png')
        .send(files.png);
    // Read only by the organisation now: Piotr is a Viewer there.
    await rows(sql`update project set visibility = 'organisation_read' where key = 'FLT'`);
    try {
      expect((await put().expect(403)).body.code).toBe('forbidden');
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
    await rows(sql`update project set archived_at = now() where key = 'FLT'`);
    try {
      expect((await put().expect(409)).body.code).toBe('project_archived');
    } finally {
      await rows(sql`update project set archived_at = null where key = 'FLT'`);
    }
    expect((await list(key)).items[0]).toMatchObject({ id: pdf.id, thumb: false });
    await put().expect(204);
  });

  it('deletes with an Undo inside its time; after it, 409 and the sweep takes the bytes', async () => {
    const key = await newIssue('Delete');
    const file = await added(key, 'pad-sizes.csv', files.csv);
    const removed = attachmentRemovedSchema.parse(
      (await as(f.anna).delete(`/attachments/${file.id}`).expect(200)).body,
    );
    expect(new Date(removed.until).getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    // The same delete again answers as the first.
    expect((await as(f.anna).delete(`/attachments/${file.id}`).expect(200)).body).toEqual(removed);
    expect((await list(key)).items).toEqual([]);
    await fetchFile(f.app, f.anna, `/attachments/${file.id}/download`).expect(404);
    await as(f.anna)
      .post(`/attachments/${file.id}/restore`, { removal: await uuidv7() })
      .expect(404);
    const back = attachmentSchema.parse(
      (
        await as(f.anna)
          .post(`/attachments/${file.id}/restore`, { removal: removed.removal })
          .expect(200)
      ).body,
    );
    expect(back).toEqual(file);
    await fetchFile(f.app, f.anna, `/attachments/${file.id}/download`).expect(200);
    // A delete and its Undo leave Activity and history where they stood.
    expect(await activity(key)).toEqual([`added pad-sizes.csv ${file.id}`]);
    expect(await history(key)).toEqual(['attachment_added pad-sizes.csv']);

    // Deleted again, and the Undo time passes.
    const second = attachmentRemovedSchema.parse(
      (await as(f.anna).delete(`/attachments/${file.id}`).expect(200)).body,
    );
    expect(await activity(key)).toEqual([
      `removed pad-sizes.csv ${file.id}`,
      `added pad-sizes.csv ${file.id}`,
    ]);
    const db = f.app.get<Kysely<DB>>(KYSELY);
    await sweep(db, TEST_ATTACHMENTS_DIR);
    expect(existsSync(stored(file.id))).toBe(true);
    await rows(
      sql`update attachment set deleted_at = now() - interval '11 minutes' where id = ${file.id}::uuid`,
    );
    expect(
      (
        await as(f.anna)
          .post(`/attachments/${file.id}/restore`, { removal: second.removal })
          .expect(409)
      ).body.code,
    ).toBe('undo_expired');
    await sweep(db, TEST_ATTACHMENTS_DIR);
    expect(existsSync(stored(file.id))).toBe(false);
    expect(
      await one(
        sql<{
          purged: boolean;
        }>`select purged_at is not null as purged from attachment where id = ${file.id}::uuid`,
      ),
    ).toEqual({ purged: true });
    // The row stays: history points to it. Its Undo is still too late, and a delete finds nothing.
    await as(f.anna)
      .post(`/attachments/${file.id}/restore`, { removal: second.removal })
      .expect(409);
    await as(f.anna).delete(`/attachments/${file.id}`).expect(404);
  });

  it("sweeps a held file nobody's save took after a day, and an old temporary file", async () => {
    const key = await newIssue('Held');
    const held = await added(key, 'bay-7-photo.jpg', files.jpeg, { held: true });
    expect(held.held).toBe(true);
    expect((await list(key)).items.map((item) => item.id)).toEqual([held.id]);
    expect((await list(key, f.piotr)).items).toEqual([]);
    // A held file writes no event.
    expect(await activity(key)).toEqual([]);
    await rows(
      sql`update attachment set held_until = now() - interval '1 minute' where id = ${held.id}::uuid`,
    );
    await sweep(f.app.get<Kysely<DB>>(KYSELY), TEST_ATTACHMENTS_DIR);
    expect((await list(key)).items).toEqual([]);
    expect(await activity(key)).toEqual([]);
  });

  it('binds a comment’s files and its pasted pictures; a retry answers the stored comment; a delete takes them', async () => {
    const key = await newIssue('Comment files');
    const row = await added(key, 'pad-sizes.csv', files.csv, { held: true });
    const pasted = await added(key, 'bay-7-photo.jpg', files.jpeg, { held: true });
    const others = await added(key, 'notes.txt', files.text, { held: true }, f.piotr);
    // Another person's held file is not the caller's to send.
    await as(f.anna)
      .post(`/issues/${key}/comments`, { body: 'Sizes', attachments: [others.id] })
      .expect(422)
      .expect((response) => expect(response.body.fields).toEqual({ attachments: 'not_held' }));
    const id = await uuidv7();
    const body = {
      id,
      body: `Sizes attached ![bay-7-photo.jpg](/api/v1/attachments/${pasted.id})`,
      attachments: [row.id],
    };
    await as(f.anna).post(`/issues/${key}/comments`, body).expect(201);
    // The same post again: the stored comment, its files already taken (not 422).
    await as(f.anna).post(`/issues/${key}/comments`, body).expect(200);
    const taken = (await list(key)).items;
    expect(
      taken
        .filter((item) => item.commentId === id)
        .map((item) => `${item.name} ${item.held}`)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(['bay-7-photo.jpg false', 'pad-sizes.csv false']);
    // Activity shows the comment, not "added" lines for its files.
    expect(await activity(key)).toEqual(['comment']);
    // A picture pasted while editing is taken by the edit.
    const later = await added(key, 'tablet-8in-depot.webp', files.webp, { held: true });
    await as(f.anna)
      .patch(`/comments/${id}`, {
        body: `${body.body} ![t.webp](/api/v1/attachments/${later.id})`,
        version: 1,
      })
      .expect(200);
    expect((await list(key)).items.find((item) => item.id === later.id)).toMatchObject({
      commentId: id,
      held: false,
    });
    expect(await activity(key)).toEqual(['comment']);
    // Deleting the comment removes its files, with no Undo.
    await as(f.anna).delete(`/comments/${id}`).expect(204);
    expect((await list(key)).items.map((item) => item.id)).toEqual([]);
    expect((await activity(key)).filter((line) => line.startsWith('removed')).sort()).toEqual(
      [
        `removed bay-7-photo.jpg ${pasted.id}`,
        `removed pad-sizes.csv ${row.id}`,
        `removed tablet-8in-depot.webp ${later.id}`,
      ].sort(),
    );
    await as(f.anna)
      .post(`/attachments/${row.id}/restore`, { removal: await uuidv7() })
      .expect(404);
  });

  it("keeps a comment's picture the description also links when the comment is deleted, as the description's", async () => {
    const key = await newIssue('Comment picture in the description');
    const pasted = await added(key, 'bay-7-photo.jpg', files.jpeg, { held: true });
    const link = `![bay-7-photo.jpg](/api/v1/attachments/${pasted.id})`;
    const comment = await as(f.anna)
      .post(`/issues/${key}/comments`, { body: `Bay 7 ${link}` })
      .expect(201);
    const issue = (await as(f.anna).get(`/issues/${key}`).expect(200)).body as { version: number };
    await as(f.anna)
      .patch(`/issues/${key}`, { version: issue.version, description: `See ${link}` })
      .expect(200);
    await as(f.anna).delete(`/comments/${comment.body.id}`).expect(204);
    expect((await list(key)).items).toEqual([
      expect.objectContaining({ id: pasted.id, inDescription: true, commentId: null }),
    ]);
    expect((await activity(key)).filter((line) => line.startsWith('removed'))).toEqual([]);
  });

  it("leaves For you whole for the issue's reporter when someone else adds and removes a file", async () => {
    const key = (await createIssue(f, { title: 'Reported by Piotr' }, f.piotr)).key;
    const file = await added(key, 'pad-after-fix.png', files.png);
    await as(f.anna).delete(`/attachments/${file.id}`).expect(200);
    await as(f.piotr).get('/me/for-you').expect(200);
  });

  it("takes the description's held pictures and lets go of what it no longer links", async () => {
    const key = await newIssue('Description files');
    const held = await added(key, 'bay-7-photo.jpg', files.jpeg, { held: true });
    const strip = await added(key, 'pad-after-fix.png', files.png);
    const issue = (await as(f.anna).get(`/issues/${key}`).expect(200)).body as { version: number };
    const saved = await as(f.anna)
      .patch(`/issues/${key}`, {
        version: issue.version,
        description: `Before ![bay-7-photo.jpg](/api/v1/attachments/${held.id}) and [pad](/api/v1/attachments/${strip.id})`,
      })
      .expect(200);
    const after = (await list(key)).items;
    expect(after.map((item) => [item.name, item.inDescription, item.held])).toEqual([
      ['pad-after-fix.png', true, false],
      ['bay-7-photo.jpg', true, false],
    ]);
    // The save took the held file with its "added" line, in the description's change.
    expect(await history(key)).toEqual([
      'attachment_added bay-7-photo.jpg',
      'attachment_added pad-after-fix.png',
    ]);
    await as(f.anna)
      .patch(`/issues/${key}`, { version: saved.body.version, description: 'Plain now' })
      .expect(200);
    expect((await list(key)).items.map((item) => item.inDescription)).toEqual([false, false]);
  });

  it('takes a held file at once when the description already links it: the pictures of a new issue, sent after its create', async () => {
    const [shot, sheet, loose] = [await uuidv7(), await uuidv7(), await uuidv7()];
    const made = await createIssue(f, {
      title: 'Made with a picture',
      description: `Before ![bay-7-photo.jpg](/api/v1/attachments/${shot}) and [handover.pdf](/api/v1/attachments/${sheet})`,
    });
    // Nobody reads a file before it is sent: the text's links draw nothing till then.
    expect((await list(made.key, f.piotr)).items).toEqual([]);
    await added(made.key, 'bay-7-photo.jpg', files.jpeg, { id: shot, held: true });
    await added(made.key, 'handover.pdf', files.pdf, { id: sheet, held: true });
    await added(made.key, 'pad-sizes.csv', files.csv, { id: loose, held: true });
    expect(
      (await list(made.key)).items.map((item) => [item.name, item.inDescription, item.held]),
    ).toEqual([
      ['pad-sizes.csv', false, true],
      ['handover.pdf', true, false],
      ['bay-7-photo.jpg', true, false],
    ]);
    // Everyone reading the issue sees the two the text took; the one it does not link stays the uploader's, held till the sweep.
    expect((await list(made.key, f.piotr)).items.map((item) => item.name)).toEqual([
      'handover.pdf',
      'bay-7-photo.jpg',
    ]);
    expect(await history(made.key)).toEqual([
      'attachment_added handover.pdf',
      'attachment_added bay-7-photo.jpg',
    ]);
    // The issue keeps its first version: no save was needed to take them.
    const issue = (await as(f.anna).get(`/issues/${made.key}`).expect(200)).body as {
      version: number;
    };
    expect(issue.version).toBe(made.version);
  });

  it("takes a file into the description only from whoever wrote it: another person's upload under its linked id is refused, its writer's still lands", async () => {
    const id = await uuidv7();
    const made = await createIssue(f, {
      title: 'Anna’s picture',
      description: `See ![pad-after-fix.png](/api/v1/attachments/${id})`,
    });
    await upload(f.app, f.piotr, made.key, 'other.png', files.png, { id, held: true }).expect(404);
    const mine = await added(made.key, 'pad-after-fix.png', files.png, { id, held: true });
    expect([mine.id, mine.held, mine.inDescription]).toEqual([id, false, true]);
    // Once Piotr has written the description, his own file under a link he wrote is taken.
    const theirs = await uuidv7();
    await as(f.piotr)
      .patch(`/issues/${made.key}`, {
        version: made.version,
        description: `See ![pad-after-fix.png](/api/v1/attachments/${id}) and ![bay.png](/api/v1/attachments/${theirs})`,
      })
      .expect(200);
    const his = await added(made.key, 'bay.png', files.png, { id: theirs, held: true }, f.piotr);
    expect([his.held, his.inDescription]).toEqual([false, true]);
  });

  it("refuses an id another person's description links on another issue before the file is read, so its writer's upload still lands", async () => {
    const id = await uuidv7();
    const made = await createIssue(f, {
      title: 'Anna’s new picture',
      description: `See ![pad-before.png](/api/v1/attachments/${id})`,
    });
    // Piotr read the id in Anna's text, copies the text into an issue he writes, and sends a file under the id to another issue of his own first.
    await createIssue(f, { title: 'Piotr’s copy', description: made.description }, f.piotr);
    const his = (await createIssue(f, { title: 'Piotr’s notes' }, f.piotr)).key;
    const refused = await upload(f.app, f.piotr, his, 'copy.png', files.png, { id, held: true });
    expect([refused.status, refused.body.code]).toEqual([409, 'id_conflict']);
    expect((await list(his, f.piotr)).items).toEqual([]);
    const mine = await added(made.key, 'pad-before.png', files.png, { id, held: true });
    expect([mine.id, mine.held, mine.inDescription]).toEqual([id, false, true]);
  });

  it('takes an upload under an id only a project the uploader cannot read links, as before', async () => {
    // A private Depot floor Piotr is not in: its text is none of his business, so it refuses him nothing.
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'simple',
        visibility: 'private',
      })
      .expect(201);
    const id = await uuidv7();
    await as(f.anna)
      .post('/projects/DPF/issues', {
        title: 'Scanner drops reads',
        description: `See ![scanner.png](/api/v1/attachments/${id})`,
      })
      .expect(201);
    const his = (await createIssue(f, { title: 'Piotr’s scanner notes' }, f.piotr)).key;
    const file = await added(his, 'scanner.png', files.png, { id, held: true }, f.piotr);
    expect([file.id, file.held]).toEqual([id, true]);
  });

  it('leaves an upload held when only another issue’s description links its id', async () => {
    const id = await uuidv7();
    await createIssue(f, {
      title: 'Links it',
      description: `![bay-7-photo.jpg](/api/v1/attachments/${id})`,
    });
    const key = await newIssue('Gets it');
    const file = await added(key, 'bay-7-photo.jpg', files.jpeg, { id, held: true });
    expect([file.held, file.inDescription]).toEqual([true, false]);
  });
});
