import { attachmentRemovedSchema, attachmentSchema, historyPageSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import sharp from 'sharp';
import request from 'supertest';
import { fetchFile, fixtures, textPdf, upload } from './support/attachments.js';
import { auditRows, rows } from './support/db.js';
import { TEST_ORIGIN } from './support/env.js';
import { signInAs } from './support/auth.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Nobody who cannot read an issue learns that a file exists, by any route: a hidden, held-by-someone-else, deleted or made-up file answers exactly as a missing one (attachments plan, delivery A, task 12, the leak cases).
describe('attachment leaks', () => {
  let f: Fleet;
  let jan: Person;
  let files: Awaited<ReturnType<typeof fixtures>>;
  const as = (who: Person) => client(f.app, who);
  const NOT_FOUND = {
    statusCode: 404,
    code: 'attachment_not_found',
    message: 'Attachment not found',
  };
  const added = async (who: Person, key: string, name: string, bytes: Buffer, options = {}) =>
    attachmentSchema.parse((await upload(f.app, who, key, name, bytes, options).expect(201)).body);
  // Every route a file id reaches, as the person: what a client can compare.
  const routes = (who: Person, id: string) => [
    as(who).get(`/attachments/${id}`),
    as(who).get(`/attachments/${id}/download`),
    as(who).get(`/attachments/${id}/thumb`),
    as(who).delete(`/attachments/${id}`),
    as(who).post(`/attachments/${id}/restore`, { removal: '019ad2c0-0000-7000-8000-000000000001' }),
    request(f.app.getHttpServer())
      .put(`/api/v1/attachments/${id}/poster`)
      .set('Cookie', who.cookie)
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'image/png')
      .send(files.png),
  ];
  const answers = async (who: Person, id: string) => {
    const seen = [];
    for (const route of routes(who, id)) {
      const response = await route;
      seen.push({ status: response.status, body: JSON.parse(response.text || '{}') });
    }
    return seen;
  };
  const allMissing = async (who: Person, id: string) =>
    expect(await answers(who, id)).toEqual(
      routes(who, id).map(() => ({ status: 404, body: NOT_FOUND })),
    );

  let hidden: string; // a file of DPF-1, a private project Piotr is not in
  let held: string; // Anna's held file on DSP-1
  let ofDeleted: string; // a file of DSP-2, an issue deleted since

  beforeAll(async () => {
    f = await startFleet();
    files = await fixtures();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'simple',
        visibility: 'private',
      })
      .expect(201);
    await as(f.anna)
      .post('/projects/DSP/issues', { title: 'Route sheet prints twice' })
      .expect(201);
    await as(f.anna).post('/projects/DSP/issues', { title: 'Old route sheet' }).expect(201);
    await as(f.anna).post('/projects/DPF/issues', { title: 'Scanner drops reads' }).expect(201);
    // Jan reads Depot floor as a Viewer; Piotr is not in it.
    await as(f.anna).put(`/projects/DPF/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    hidden = (await added(f.anna, 'DPF-1', 'pad-after-fix.png', files.png)).id;
    held = (await added(f.anna, 'DSP-1', 'bay-7-photo.jpg', files.jpeg, { held: true })).id;
    ofDeleted = (await added(f.anna, 'DSP-2', 'old-sheet.pdf', files.pdf)).id;
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId}::uuid where id = (select issue_id from attachment where id = ${ofDeleted}::uuid)`,
    );
  });
  afterAll(() => f?.app.close());

  it("answers an outsider the same 404 for a private project's file as for a made-up and a malformed id, on every route", async () => {
    await allMissing(f.piotr, hidden);
    await allMissing(f.piotr, await uuidv7());
    for (const malformed of ['not-a-file', hidden.replace(/-/g, ''), '..%2F..%2Fetc%2Fpasswd'])
      await allMissing(f.piotr, malformed);
    // The list of an issue they cannot read is the missing issue's answer.
    const missing = await as(f.piotr).get('/issues/DPF-9/attachments');
    const hiddenList = await as(f.piotr).get('/issues/DPF-1/attachments');
    expect([hiddenList.status, hiddenList.text]).toEqual([404, missing.text]);
    // Nothing hidden is recorded as refused.
    expect(await auditRows('attachment_deleted')).toEqual([]);
  });

  it('answers a held file only to its uploader: 404 to everyone else, and out of their list', async () => {
    await allMissing(f.piotr, held);
    expect((await as(f.piotr).get('/issues/DSP-1/attachments').expect(200)).body.items).toEqual([]);
    await fetchFile(f.app, f.anna, `/attachments/${held}/download`).expect(200);
  });

  it("answers a deleted issue's files with 404 to everyone, an Owner included", async () => {
    for (const who of [f.anna, f.piotr, jan]) {
      await as(who).get(`/attachments/${ofDeleted}`).expect(404, NOT_FOUND);
      await as(who).delete(`/attachments/${ofDeleted}`).expect(404, NOT_FOUND);
    }
    await upload(f.app, f.anna, 'DSP-2', 'late.csv', files.csv).expect(404);
  });

  it('answers a deleted file inside its Undo time with 404 to every read, its deleter included', async () => {
    const file = await added(f.anna, 'DSP-1', 'pad-sizes.csv', files.csv);
    await as(f.anna).delete(`/attachments/${file.id}`).expect(200);
    for (const who of [f.anna, f.piotr]) {
      for (const path of ['', '/download', '/thumb'])
        await as(who).get(`/attachments/${file.id}${path}`).expect(404, NOT_FOUND);
      expect(
        (await as(who).get('/issues/DSP-1/attachments').expect(200)).body.items.map(
          (item: { id: string }) => item.id,
        ),
      ).not.toContain(file.id);
    }
    // A second delete by anyone else is a missing file.
    await as(f.piotr).delete(`/attachments/${file.id}`).expect(404, NOT_FOUND);
  });

  it("refuses a Member deleting another's file with 403 and records it", async () => {
    const file = await added(f.anna, 'DSP-1', 'route.json', files.json);
    await as(f.piotr).delete(`/attachments/${file.id}`).expect(403);
    expect(
      (await auditRows('attachment_deleted')).map((entry) => [
        entry.actor_id,
        entry.outcome,
        entry.target_type,
        entry.details,
      ]),
    ).toEqual([[f.piotr.userId, 'denied', 'issue', { key: 'DSP-1', attachmentId: file.id }]]);
    await fetchFile(f.app, f.piotr, `/attachments/${file.id}/download`).expect(200);
    // Piotr's own file is his to delete.
    const own = await added(f.piotr, 'DSP-1', 'notes.txt', files.text);
    await as(f.piotr).delete(`/attachments/${own.id}`).expect(200);
  });

  it('lets nobody but the deleter undo, though the removal reaches every reader in history', async () => {
    const file = await added(f.anna, 'DPF-1', 'handover.pdf', files.pdf);
    const removed = attachmentRemovedSchema.parse(
      (await as(f.anna).delete(`/attachments/${file.id}`).expect(200)).body,
    );
    const page = historyPageSchema.parse(
      (await as(jan).get('/issues/DPF-1/history').expect(200)).body,
    );
    expect(page.items.map((entry) => entry.requestId)).toContain(removed.removal);
    await as(jan)
      .post(`/attachments/${file.id}/restore`, { removal: removed.removal })
      .expect(404, NOT_FOUND);
    await as(f.piotr)
      .post(`/attachments/${file.id}/restore`, { removal: removed.removal })
      .expect(404, NOT_FOUND);
    await as(f.anna)
      .post(`/attachments/${file.id}/restore`, { removal: removed.removal })
      .expect(200);
  });

  it("lets the uploader not undo an Admin's delete of their file, and shows who may delete in the list", async () => {
    const own = await added(f.piotr, 'DSP-1', 'bay-7-sizes.csv', files.csv);
    const annas = await added(f.anna, 'DSP-1', 'route-print.pdf', files.pdf);
    const mayDelete = new Map(
      (
        (await as(f.piotr).get('/issues/DSP-1/attachments').expect(200)).body.items as {
          id: string;
          mayDelete: boolean;
        }[]
      ).map((item) => [item.id, item.mayDelete]),
    );
    expect([mayDelete.get(own.id), mayDelete.get(annas.id)]).toEqual([true, false]);
    const removed = attachmentRemovedSchema.parse(
      (await as(f.anna).delete(`/attachments/${own.id}`).expect(200)).body,
    );
    await as(f.piotr)
      .post(`/attachments/${own.id}/restore`, { removal: removed.removal })
      .expect(404, NOT_FOUND);
    await as(f.anna)
      .post(`/attachments/${own.id}/restore`, { removal: removed.removal })
      .expect(200);
  });

  it('lets a deleter made a Viewer since not undo their own delete', async () => {
    // Depot floor is private: there the project's role is all Tom has.
    const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await as(f.anna).put(`/projects/DPF/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const file = await added(tom, 'DPF-1', 'dock-door.txt', files.text);
    const removed = attachmentRemovedSchema.parse(
      (await as(tom).delete(`/attachments/${file.id}`).expect(200)).body,
    );
    await as(f.anna).put(`/projects/DPF/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(tom)
      .post(`/attachments/${file.id}/restore`, { removal: removed.removal })
      .expect(404, NOT_FOUND);
  });

  it("refuses an upload that reuses another file's id, and leaves that file whole", async () => {
    await upload(f.app, f.piotr, 'DSP-1', 'mine.png', files.png, { id: held }).expect(
      404,
      NOT_FOUND,
    );
    await upload(f.app, f.anna, 'DSP-1', 'again.png', files.png, { id: hidden }).expect(
      404,
      NOT_FOUND,
    );
    const original = await fetchFile(f.app, f.anna, `/attachments/${hidden}/download`).expect(200);
    expect(original.headers['content-disposition']).toContain('pad-after-fix.png');
    await fetchFile(f.app, f.anna, `/attachments/${held}/download`).expect(200);
  });

  it('refuses a name with a path in it, and a Viewer adding a file', async () => {
    await upload(f.app, f.anna, 'DSP-1', '../escape.png', files.png).expect(400);
    await upload(f.app, f.anna, 'DSP-1', 'a\\b.png', files.png).expect(400);
    await upload(f.app, jan, 'DPF-1', 'viewer.png', files.png).expect(403);
    expect(
      await rows(sql`select 1 from attachment where name like '%escape%' or name = 'viewer.png'`),
    ).toEqual([]);
  });

  it('reads files over MCP only within the token: a token without the project gets "not found"', async () => {
    const picture = await added(f.anna, 'DSP-1', 'tablet-8in-depot.png', files.png);
    const sizes = await added(f.anna, 'DSP-1', 'pad-sizes.csv', files.csv);
    const sheets = await added(f.anna, 'DSP-1', 'sheets.zip', files.zip);
    const dsp = (await as(f.anna).get('/projects/DSP').expect(200)).body.id as string;
    const token = await tokenFor(f.app, f.anna, { projectIds: [dsp] });
    const mcp = await mcpClient(f.app, token.secret, 'modern');
    try {
      const outside = await callTool(mcp, 'get_attachment', { id: hidden });
      const madeUp = await callTool(mcp, 'get_attachment', { id: await uuidv7() });
      expect(outside.isError).toBe(true);
      expect(outside).toEqual(madeUp);
      expect((await callTool(mcp, 'get_issue', { key: 'DPF-1' })).isError).toBe(true);
      const issue = await callTool(mcp, 'get_issue', { key: 'DSP-1' });
      // Held files are left out of get_issue; the others are listed with their ids.
      expect(issue.text).not.toContain(held);
      // A file under 1 KB is said in bytes, as it is (live test: 318 bytes read "1 KB").
      // Each with its download link (attachments design, "Over MCP").
      const link = String.raw`  http://localhost:3000/api/v1/mcp-files/[\w-]+\.[\w-]+`;
      expect(issue.text).toMatch(
        new RegExp(
          String.raw`Files \(each download link works until [\d-]+ [\d:]+ UTC\):\nsheets\.zip  file  ${files.zip.length} bytes  Anna K\.  ${sheets.id}${link}\npad-sizes\.csv  file  ${files.csv.length} bytes  Anna K\.  ${sizes.id}${link}\ntablet-8in-depot\.png  image  `,
        ),
      );
      expect(
        ((issue.structured?.attachments ?? []) as { id: string }[]).map((file) => file.id),
      ).not.toContain(held);
      const image = await mcp.callTool({ name: 'get_attachment', arguments: { id: picture.id } });
      expect(image.content.map((block) => block.type)).toEqual(['text', 'image']);
      // A text file's start is in the structured part too, which Claude Code hands the model.
      const csv = await callTool(mcp, 'get_attachment', { id: sizes.id });
      expect(csv.text).toContain('bay,size\n7,40');
      expect(csv.structured).toMatchObject({
        attachment: { id: sizes.id, name: 'pad-sizes.csv', size: files.csv.length },
        text: 'bay,size\n7,40\n',
        textContinues: false,
      });
      const zip = await callTool(mcp, 'get_attachment', { id: sheets.id });
      expect(zip.text).toEqual(
        expect.stringMatching(
          /^sheets\.zip: file, 106 bytes, added by Anna K\. .*\. Its contents are not shown here\.\n\nDownload, until [^\n]+:\nhttp\S+$/,
        ),
      );
      expect(zip.structured).toMatchObject({ text: null, textContinues: false, picture: null });
      expect((await callTool(mcp, 'get_attachment', { id: picture.id })).structured).toMatchObject({
        picture: 'image',
      });
      // A PDF is read on the server (live test 2, S05): page one 1024 px wide and the text of its first three pages, in the structured part too.
      const spec = await added(
        f.anna,
        'DSP-1',
        'route-import-spec.pdf',
        textPdf(['Route import spec', 'Depot codes', 'Bay sizes', 'Appendix']),
      );
      const pdf = await mcp.callTool({ name: 'get_attachment', arguments: { id: spec.id } });
      const [, page] = pdf.content;
      expect(pdf.content.map((block) => block.type)).toEqual(['text', 'image']);
      const drawn = await sharp(
        Buffer.from(page?.type === 'image' ? page.data : '', 'base64'),
      ).metadata();
      expect(drawn.width).toBe(1024);
      expect(pdf.structuredContent).toMatchObject({
        text: 'Route import spec\n\nDepot codes\n\nBay sizes',
        textContinues: true,
        picture: 'page',
      });
      // One pdf.js cannot read, with no poster: its kind and size only, said plainly.
      const broken = await added(f.anna, 'DSP-1', 'broken.pdf', files.pdf);
      const unread = await callTool(mcp, 'get_attachment', { id: broken.id });
      expect(unread.text).toMatch(
        /^broken\.pdf: pdf, .*\. Its contents are not shown here\.\n\nDownload, until [^\n]+:\nhttp\S+$/,
      );
      expect(unread.structured).toMatchObject({ text: null, picture: null });
    } finally {
      await mcp.close();
    }
  });
});
