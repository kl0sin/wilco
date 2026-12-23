import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from '@modelcontextprotocol/client';
import {
  attachmentListSchema,
  COMMENT_MAX,
  type CreatedToken,
  projectSettingsSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { IssueService } from '../src/issues/issue.service.js';
import { FileLinkService, tokenAccess } from '../src/mcp/file-links.js';
import { TokenService } from '../src/tokens/token.service.js';
import { fetchFile, fixtures, textPdf, upload } from './support/attachments.js';
import { signInAs } from './support/auth.js';
import { auditRows, rows } from './support/db.js';
import { TEST_ATTACHMENTS_DIR } from './support/env.js';
import { type Fleet, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// The file tools over MCP (attachments design, "Over MCP"): a file added inline or through an upload link lands as a browser upload does, a download link reads only what its token may, and delete keeps the app's rules and its Undo.
describe('MCP file tools', () => {
  let f: Fleet;
  let files: Awaited<ReturnType<typeof fixtures>>;
  let anna: Client; // Anna's write token, every project
  let limited: Client; // Anna's write token, Dispatch only
  let piotr: Client; // Piotr's write token
  let annaToken: CreatedToken;
  let limitedToken: CreatedToken;
  let hidden: string; // a file of DPF-1, a private project Piotr is not in
  let dsp: string; // Dispatch's id, the limited token's project
  const as = (who: Person) => client(f.app, who);
  const b64 = (bytes: Buffer) => bytes.toString('base64');
  const pathOf = (url: string) => new URL(url).pathname;
  const list = async (key: string) =>
    attachmentListSchema.parse(
      (await as(f.anna).get(`/issues/${key}/attachments`).expect(200)).body,
    ).items;
  const put = (url: string, bytes: Buffer, type?: string) => {
    // The bytes as they are, whatever the type (superagent would encode a form type's body).
    const sent = request(f.app.getHttpServer())
      .put(pathOf(url))
      .serialize((body: unknown) => body as string);
    return (type ? sent.set('Content-Type', type) : sent).send(bytes);
  };
  const tokenOf = async (token: CreatedToken) => {
    const found = await f.app.get(TokenService).byId(token.token.id);
    if (!found) throw new Error('The token does not work.');
    return tokenAccess(found, {}, null);
  };

  beforeAll(async () => {
    f = await startFleet();
    files = await fixtures();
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
    for (const title of ['Bay 7 pad is short', 'Route sheet prints twice', 'Scanner drops reads'])
      await as(f.anna).post('/projects/DSP/issues', { title }).expect(201);
    await as(f.anna).post('/projects/DPF/issues', { title: 'Depot floor map' }).expect(201);
    hidden = (await upload(f.app, f.anna, 'DPF-1', 'floor-map.png', files.png).expect(201)).body
      .id as string;
    dsp = (await as(f.anna).get('/projects/DSP').expect(200)).body.id as string;
    annaToken = await tokenFor(f.app, f.anna, { scope: 'issues:write' });
    limitedToken = await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [dsp] });
    anna = await mcpClient(f.app, annaToken.secret, 'modern', 'claude-code');
    limited = await mcpClient(f.app, limitedToken.secret, 'modern');
    piotr = await mcpClient(
      f.app,
      (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
      'legacy',
    );
  });
  afterAll(async () => {
    await Promise.all([anna, limited, piotr].map((mcp) => mcp?.close()));
    await f?.app.close();
  });

  it('adds a PNG, a text and a PDF inline, as a browser upload, with history via MCP', async () => {
    const png = await callTool(anna, 'add_attachment', {
      key: 'dsp-1',
      name: 'pad-after-fix.png',
      content: `data:image/png;base64,${b64(files.png)}`,
    });
    expect(png.isError).toBe(false);
    expect(png.text).toMatch(/^Added pad-after-fix\.png \(image, .*\) to DSP-1\.$/);
    expect(png.structured).toMatchObject({
      created: true,
      comment: null,
      issueVersion: null,
      attachment: { name: 'pad-after-fix.png', look: 'image', issueKey: 'DSP-1', commentId: null },
    });
    const id = (png.structured!.attachment as { id: string }).id;
    expect(png.structured?.markdown).toBe(`![pad-after-fix.png](/api/v1/attachments/${id})`);
    const text = await callTool(anna, 'add_attachment', {
      key: 'DSP-1',
      name: 'console.txt',
      content: 'Bay 7 pad is 4 mm short.\n',
      encoding: 'text',
    });
    expect(text.structured?.attachment).toMatchObject({ look: 'file', kind: 'text', size: 25 });
    const pdf = await callTool(anna, 'add_attachment', {
      key: 'DSP-1',
      name: 'handover-sheet.pdf',
      content: b64(textPdf(['Handover sheet'])),
    });
    expect(pdf.structured?.attachment).toMatchObject({ look: 'pdf' });
    const read = await callTool(anna, 'get_attachment', {
      id: (pdf.structured!.attachment as { id: string }).id,
    });
    expect(read.structured).toMatchObject({ text: 'Handover sheet' });
    // The issue's strip, newest first, and the history of each: added, over MCP, by the client's name.
    expect((await list('DSP-1')).map((file) => file.name)).toEqual([
      'handover-sheet.pdf',
      'console.txt',
      'pad-after-fix.png',
    ]);
    expect(
      await rows(
        sql`select new_display, via, client_name from issue_event where kind = 'attachment_added' and via = 'mcp' order by id`,
      ),
    ).toEqual(
      ['pad-after-fix.png', 'console.txt', 'handover-sheet.pdf'].map((name) => ({
        new_display: name,
        via: 'mcp',
        client_name: 'claude-code',
      })),
    );
    // The same id again answers the first file and stores nothing.
    const again = { key: 'DSP-1', name: 'retry.csv', content: 'bay,size\n', encoding: 'text' };
    const retryId = await newId();
    const first = await callTool(anna, 'add_attachment', { ...again, id: retryId });
    expect(first.structured).toMatchObject({ created: true, attachment: { id: retryId } });
    const repeat = await callTool(anna, 'add_attachment', { ...again, id: retryId });
    expect(repeat.structured).toMatchObject({ created: false });
    expect(repeat.text).toMatch(/^Already added by your earlier call with this id: retry\.csv/);
  });

  it('puts a picture into a new comment, and any other file under it', async () => {
    const picture = await callTool(anna, 'add_attachment', {
      key: 'DSP-2',
      name: 'route-sheet.png',
      content: b64(files.png),
      to: 'comment',
      comment: 'It prints twice, see the sheet.',
    });
    const comment = picture.structured?.comment as { id: string; body: string };
    const file = picture.structured?.attachment as { id: string };
    expect(comment.body).toBe(
      `It prints twice, see the sheet.\n\n![route-sheet.png](/api/v1/attachments/${file.id})`,
    );
    const sizes = await callTool(anna, 'add_attachment', {
      key: 'DSP-2',
      name: 'pad-sizes.csv',
      content: 'bay,size\n7,40\n',
      encoding: 'text',
      to: 'comment',
      comment: 'The sizes we measured.',
    });
    const second = sizes.structured?.comment as { id: string; body: string };
    expect(second.body).toBe('The sizes we measured.');
    const byName = new Map((await list('DSP-2')).map((item) => [item.name, item]));
    expect(byName.get('route-sheet.png')).toMatchObject({ commentId: comment.id, held: false });
    expect(byName.get('pad-sizes.csv')).toMatchObject({ commentId: second.id, held: false });
    // A comment needs its text; text without to: comment is refused too. Nothing is stored.
    const bare = await callTool(anna, 'add_attachment', {
      key: 'DSP-2',
      name: 'bare.png',
      content: b64(files.png),
      to: 'comment',
    });
    expect(bare.structured).toMatchObject({ error: { fields: { comment: 'required' } } });
    const stray = await callTool(anna, 'add_attachment', {
      key: 'DSP-2',
      name: 'stray.png',
      content: b64(files.png),
      comment: 'Where does this go?',
    });
    expect(stray.isError).toBe(true);
    // A text that the picture's link would take past the comment's limit: refused before the file is stored.
    const long = await callTool(anna, 'add_attachment', {
      key: 'DSP-2',
      name: 'long.png',
      content: b64(files.png),
      to: 'comment',
      comment: 'x'.repeat(COMMENT_MAX - 10),
    });
    expect(long.structured).toMatchObject({ error: { fields: { comment: 'too_long' } } });
    expect(
      await rows(sql`select 1 from attachment where name in ('bare.png', 'stray.png', 'long.png')`),
    ).toEqual([]);
    expect(byName.size).toBe((await list('DSP-2')).length);
  });

  it('puts a picture at the end of the description', async () => {
    await as(f.anna).patch('/issues/DSP-3', { description: 'Reads drop at bay 7.', version: 1 });
    const added = await callTool(anna, 'add_attachment', {
      key: 'DSP-3',
      name: 'scanner.jpg',
      content: b64(files.jpeg),
      to: 'description',
    });
    const file = added.structured?.attachment as { id: string };
    const issue = await callTool(anna, 'get_issue', { key: 'DSP-3' });
    expect((issue.structured!.issue as { description: string }).description).toBe(
      `Reads drop at bay 7.\n\n![scanner.jpg](/api/v1/attachments/${file.id})`,
    );
    expect(added.structured?.issueVersion).toBe(
      (issue.structured!.issue as { version: number }).version,
    );
    expect((await list('DSP-3')).find((item) => item.id === file.id)).toMatchObject({
      inDescription: true,
      held: false,
    });
  });

  it('takes 256 KB inline at most, and refuses a name that does not match the bytes', async () => {
    const exact = await callTool(anna, 'add_attachment', {
      key: 'DSP-1',
      name: 'big.txt',
      content: 'a'.repeat(256 * 1024),
      encoding: 'text',
    });
    expect(exact.structured?.attachment).toMatchObject({ size: 256 * 1024 });
    const over = await callTool(anna, 'add_attachment', {
      key: 'DSP-1',
      name: 'bigger.txt',
      content: b64(Buffer.alloc(256 * 1024 + 1, 'a')),
    });
    expect(over).toMatchObject({
      isError: true,
      text: 'Too large to send in a call: 256 KB at most. Call request_upload for a larger file.',
    });
    const renamed = await callTool(anna, 'add_attachment', {
      key: 'DSP-1',
      name: 'notes.txt',
      content: b64(files.png),
    });
    expect(renamed).toMatchObject({
      isError: true,
      structured: { error: { code: 'kind_not_allowed' } },
    });
    const described = new Map(
      (await anna.listTools()).tools.map((tool) => [tool.name, tool.description ?? '']),
    );
    expect(described.get('request_upload')).toContain(
      "up to 25 MB, the server's limit for a file.",
    );
    expect(described.get('get_issue')).toContain('its files, each with a download link');
    const exe = await callTool(anna, 'request_upload', { key: 'DSP-1', name: 'tool.exe', size: 9 });
    expect(exe.structured).toMatchObject({ error: { code: 'kind_not_allowed' } });
    expect((await list('DSP-1')).map((file) => file.name)).not.toContain('bigger.txt');
  });

  it('takes one file through an upload link, raw PUT, single use, under its declared size', async () => {
    const pdf = textPdf(['Route import spec', 'Depot codes']);
    const asked = await callTool(anna, 'request_upload', {
      key: 'DSP-1',
      name: 'route-import-spec.pdf',
      size: pdf.length,
    });
    const answer = asked.structured as { id: string; url: string; curl: string; next: null };
    expect(answer.url.startsWith('http://localhost:3000/api/v1/mcp-files/')).toBe(true);
    expect(answer.curl).toBe(`curl --fail-with-body -T <file> '${answer.url}'`);
    expect(asked.text).toContain(answer.curl);
    // curl --data-binary sends a form type: the body is still the file.
    const stored = await put(answer.url, pdf, 'application/x-www-form-urlencoded').expect(201);
    expect(stored.body).toMatchObject({
      id: answer.id,
      name: 'route-import-spec.pdf',
      size: pdf.length,
    });
    const again = await put(answer.url, files.png).expect(200);
    expect(again.body.id).toBe(answer.id);
    expect((await list('DSP-1')).filter((file) => file.id === answer.id)).toHaveLength(1);
    const original = await fetchFile(f.app, f.anna, `/attachments/${answer.id}/download`).expect(
      200,
    );
    expect(Buffer.compare(original.body as Buffer, pdf)).toBe(0);
    expect(
      await rows(
        sql`select via, client_name from issue_event where kind = 'attachment_added' and new_display = 'route-import-spec.pdf'`,
      ),
    ).toEqual([{ via: 'mcp', client_name: 'claude-code' }]);
    // Larger than declared: 413, nothing stored.
    const small = await callTool(anna, 'request_upload', { key: 'DSP-1', name: 'a.csv', size: 4 });
    const smallUrl = (small.structured as { url: string }).url;
    const refused = await put(smallUrl, Buffer.from('bay,size\n')).expect(413);
    expect(refused.body).toMatchObject({ code: 'too_large' });
    // A changed link, one for downloading, and one that has ended: the same 403.
    const notValid = { code: 'link_not_valid' };
    const changed = await put(`${smallUrl.slice(0, -2)}xx`, Buffer.from('a,b\n')).expect(403);
    expect(changed.body).toMatchObject(notValid);
    expect(changed.body.message).toBe(
      'This link has ended or is not valid. Ask your assistant for a new one (call get_attachment or request_upload again).',
    );
    const links = f.app.get(FileLinkService);
    const access = await tokenOf(annaToken);
    const ended = links.upload(
      access,
      { key: 'DSP-1', id: await newId(), name: 'late.csv', size: 9, held: false },
      Date.now() - 11 * 60_000,
    );
    expect((await put(ended.url, Buffer.from('bay,size\n')).expect(403)).body).toMatchObject(
      notValid,
    );
    const down = links.download(access, answer.id);
    expect((await put(down.url, Buffer.from('a,b\n')).expect(403)).body).toMatchObject(notValid);
    expect((await list('DSP-1')).map((file) => file.name)).not.toContain('late.csv');
  });

  it('refuses a file for a comment under an id the description links, before anything is stored (minors line 28)', async () => {
    const id = await uuidv7();
    const made = (
      await as(f.anna)
        .post('/projects/DSP/issues', {
          title: 'Handover sheet for the night shift',
          description: `The sheet: [handover.pdf](/api/v1/attachments/${id})`,
        })
        .expect(201)
    ).body as { key: string };
    const answer = await callTool(anna, 'add_attachment', {
      key: made.key,
      name: 'handover.pdf',
      content: b64(files.pdf),
      to: 'comment',
      comment: 'The handover sheet, signed.',
      id,
    });
    expect(await rows(sql`select 1 from attachment where id = ${id}`)).toEqual([]);
    expect(existsSync(join(TEST_ATTACHMENTS_DIR, id))).toBe(false);
    expect(answer.structured).toMatchObject({ error: { code: 'id_conflict' } });
    expect(
      await rows(sql`select 1 from issue_comment where body = 'The handover sheet, signed.'`),
    ).toEqual([]);
  });

  it('answers a repeat of its own call first, when the description came to link the file meanwhile (minors line 28)', async () => {
    const made = (
      await as(f.anna).post('/projects/DSP/issues', { title: 'Night shift tally' }).expect(201)
    ).body as { key: string };
    const call = {
      key: made.key,
      name: 'night-tally.csv',
      content: 'bay,count\n7,12\n',
      encoding: 'text',
      to: 'comment',
      comment: 'The night tally.',
      id: await newId(),
    };
    const first = await callTool(anna, 'add_attachment', call);
    expect(first.structured).toMatchObject({ created: true });
    await as(f.anna)
      .patch(`/issues/${made.key}`, {
        description: `The tally: [night-tally.csv](/api/v1/attachments/${call.id})`,
        version: 1,
      })
      .expect(200);
    const repeat = await callTool(anna, 'add_attachment', call);
    expect(repeat.structured).toMatchObject({ created: false, attachment: { id: call.id } });
    expect(repeat.text).toMatch(
      /^Already added by your earlier call with this id: night-tally\.csv/,
    );
    expect(
      await rows(sql`select 1 from issue_comment where body = 'The night tally.'`),
    ).toHaveLength(1);
  });

  it('holds an upload for a comment until add_comment links it', async () => {
    const asked = await callTool(anna, 'request_upload', {
      key: 'DSP-2',
      name: 'bay-7-photo.png',
      size: files.png.length,
      to: 'comment',
    });
    const { url, id, markdown, next } = asked.structured as Record<string, string>;
    expect(next).toBe(`After the upload, call add_comment on DSP-2 with ${markdown} in its body.`);
    await put(url!, files.png).expect(201);
    // Held: out of the issue's files until the comment takes it.
    expect((await callTool(anna, 'get_issue', { key: 'DSP-2' })).text).not.toContain(id);
    const comment = await callTool(anna, 'add_comment', {
      key: 'DSP-2',
      body: `Bay 7 after the fix.\n\n${markdown}`,
    });
    const commentId = (comment.structured!.comment as { id: string }).id;
    expect((await list('DSP-2')).find((file) => file.id === id)).toMatchObject({
      commentId,
      held: false,
    });
  });

  it('gives a download link that reads only what its token may, and dies with the token', async () => {
    const [file] = await list('DSP-1');
    const read = await callTool(anna, 'get_attachment', { id: file!.id });
    const link = (read.structured!.attachment as { download: { url: string; expiresAt: string } })
      .download;
    expect(read.text).toMatch(/\n\nDownload, until [\d-]+ [\d:]+ UTC:\nhttp:\S+$/);
    expect(read.text).toContain(link.url);
    expect(Date.parse(link.expiresAt) - Date.now()).toBeLessThanOrEqual(10 * 60_000);
    const got = await request(f.app.getHttpServer()).get(pathOf(link.url)).buffer(true).expect(200);
    expect(got.headers['content-disposition']).toMatch(/^attachment; filename=/);
    expect(got.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    // A link is a bearer capability: nothing on the way keeps a copy.
    expect(got.headers['cache-control']).toBe('no-store');
    // get_issue lists every file with its link, in the text and the structured part.
    const issue = await callTool(anna, 'get_issue', { key: 'DSP-1' });
    const listed = issue.structured?.attachments as { download: { url: string } }[];
    expect(listed.every((item) => issue.text.includes(item.download.url))).toBe(true);
    expect(issue.text).toMatch(/Files \(each download link works until .* UTC\):/);
    // A link of the limited token for a file of Depot floor: refused, as a missing file.
    const outside = f.app.get(FileLinkService).download(await tokenOf(limitedToken), hidden);
    const refused = await request(f.app.getHttpServer()).get(pathOf(outside.url)).expect(404);
    expect(refused.body).toMatchObject({ code: 'attachment_not_found' });
    // Its owner revokes the token: the link stops working.
    const before = f.app.get(FileLinkService).download(await tokenOf(limitedToken), file!.id);
    await request(f.app.getHttpServer()).get(pathOf(before.url)).expect(200);
    await as(f.anna).post(`/tokens/${limitedToken.token.id}/revoke`, {}).expect(200);
    await request(f.app.getHttpServer()).get(pathOf(before.url)).expect(403);
    limitedToken = await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [dsp] });
    await limited.close();
    limited = await mcpClient(f.app, limitedToken.secret, 'modern');
  });

  it('keeps a limited token to its projects: the same not-found words as a missing issue', async () => {
    const outside = await callTool(limited, 'add_attachment', {
      key: 'DPF-1',
      name: 'x.png',
      content: b64(files.png),
    });
    const missing = await callTool(limited, 'add_attachment', {
      key: 'DSP-99',
      name: 'x.png',
      content: b64(files.png),
    });
    expect(outside.isError).toBe(true);
    expect(outside.text).toBe(missing.text.replace('DSP-99', 'DPF-1'));
    expect(outside.text).toContain("outside this token's projects");
    const upload = await callTool(limited, 'request_upload', {
      key: 'DPF-1',
      name: 'x.png',
      size: 9,
    });
    expect(upload.text).toBe(outside.text);
    const read = await callTool(limited, 'get_attachment', { id: hidden });
    const deleted = await callTool(limited, 'delete_attachment', { id: hidden });
    expect(deleted).toEqual(read);
  });

  it("deletes only the token's own files, with the app's Undo; others are refused and audited", async () => {
    const mine = await callTool(piotr, 'add_attachment', {
      key: 'DSP-1',
      name: 'piotr-note.txt',
      content: 'from Piotr\n',
      encoding: 'text',
    });
    const piotrsFile = (mine.structured!.attachment as { id: string }).id;
    const [annasFile] = (await list('DSP-1')).filter((file) => file.uploader.id === f.anna.userId);
    const refused = await callTool(piotr, 'delete_attachment', { id: annasFile!.id });
    expect(refused).toMatchObject({ isError: true, structured: { error: { code: 'forbidden' } } });
    expect(await auditRows('attachment_deleted')).toEqual([
      expect.objectContaining({ outcome: 'denied', via: 'mcp' }),
    ]);
    const removed = await callTool(piotr, 'delete_attachment', { id: piotrsFile });
    const { removal, until } = removed.structured as { removal: string; until: string };
    expect(removed.text).toMatch(
      new RegExp(`^Deleted piotr-note\\.txt from DSP-1\\. Until .* UTC restore_attachment`),
    );
    // `until` is the database's deleted_at plus ten minutes, so the database's clock can run a little ahead of this machine's: a second of leeway.
    expect(Date.parse(until) - Date.now()).toBeLessThanOrEqual(10 * 60_000 + 1_000);
    expect((await list('DSP-1')).map((file) => file.id)).not.toContain(piotrsFile);
    // Only the one who deleted it brings it back.
    expect((await callTool(anna, 'restore_attachment', { id: piotrsFile, removal })).isError).toBe(
      true,
    );
    const back = await callTool(piotr, 'restore_attachment', { id: piotrsFile, removal });
    expect(back.text).toBe('Brought back piotr-note.txt on DSP-1.');
    expect((await list('DSP-1')).map((file) => file.id)).toContain(piotrsFile);
    // A token never administers (access/ability.ts): over MCP the Owner too deletes only her own files, refused and audited as any refusal.
    expect(await callTool(anna, 'delete_attachment', { id: piotrsFile })).toMatchObject({
      isError: true,
      structured: { error: { code: 'forbidden' } },
    });
    expect(await auditRows('attachment_deleted')).toHaveLength(2);
  });

  it('offers a read token none of the file tools that write', async () => {
    const reader = await mcpClient(f.app, (await tokenFor(f.app, f.anna)).secret, 'modern');
    try {
      const names = (await reader.listTools()).tools.map((tool) => tool.name);
      expect(names).toContain('get_attachment');
      for (const name of [
        'add_attachment',
        'request_upload',
        'delete_attachment',
        'restore_attachment',
      ])
        expect(names).not.toContain(name);
    } finally {
      await reader.close();
    }
  });

  it('checks the description it writes on the text it writes, and a conflict says to call again', async () => {
    const issues = f.app.get(IssueService);
    const real = issues.get.bind(issues);
    const long = 'a'.repeat(49_990);
    // Someone writes between the tool's first and second read of DSP-3.
    let reads = 0;
    const spy = vi.spyOn(issues, 'get').mockImplementation(async (...args) => {
      const answer = await real(...args);
      if (++reads === 1)
        await as(f.anna)
          .patch('/issues/DSP-3', { description: long, version: answer.version })
          .expect(200);
      return answer;
    });
    try {
      const tooLong = await callTool(anna, 'add_attachment', {
        key: 'DSP-3',
        name: 'late.png',
        content: b64(files.png),
        to: 'description',
      });
      expect(tooLong).toMatchObject({
        isError: true,
        structured: { error: { code: 'validation_failed', fields: { description: 'too_long' } } },
      });
      expect((await as(f.anna).get('/issues/DSP-3').expect(200)).body.description).toBe(long);
    } finally {
      spy.mockRestore();
    }
    await as(f.anna)
      .patch('/issues/DSP-3', {
        description: 'Reads drop at bay 7.',
        version: (await as(f.anna).get('/issues/DSP-3').expect(200)).body.version,
      })
      .expect(200);
    // A change after the second read: the file is stored, held, and the same id puts it in.
    reads = 0;
    const again = vi.spyOn(issues, 'get').mockImplementation(async (...args) => {
      const answer = await real(...args);
      if (++reads === 2)
        await as(f.anna)
          .patch('/issues/DSP-3', {
            title: 'Scanner drops reads at bay 7',
            version: answer.version,
          })
          .expect(200);
      return answer;
    });
    let conflict: Awaited<ReturnType<typeof callTool>>;
    try {
      conflict = await callTool(anna, 'add_attachment', {
        key: 'DSP-3',
        name: 'bay-7-scan.png',
        content: b64(files.png),
        to: 'description',
      });
    } finally {
      again.mockRestore();
    }
    expect(conflict).toMatchObject({
      isError: true,
      structured: { error: { code: 'version_conflict' } },
    });
    expect(conflict.text).not.toContain('apply your change');
    const id = /add_attachment again with the same id \(([0-9a-f-]{36})\)/.exec(conflict.text)?.[1];
    expect(id).toBeDefined();
    const retried = await callTool(anna, 'add_attachment', {
      key: 'DSP-3',
      name: 'bay-7-scan.png',
      content: b64(files.png),
      to: 'description',
      id,
    });
    expect(retried.structured).toMatchObject({ created: false, attachment: { id } });
    const description = (await as(f.anna).get('/issues/DSP-3').expect(200)).body
      .description as string;
    expect(description.split(`/api/v1/attachments/${id}`)).toHaveLength(2);
  });

  it("refuses an upload link where the token's person may not add a file", async () => {
    // Jan S. reads Depot floor as a Viewer, with a write token.
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna).put(`/projects/DPF/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    const viewer = await mcpClient(
      f.app,
      (await tokenFor(f.app, jan, { scope: 'issues:write' })).secret,
      'modern',
    );
    try {
      expect((await callTool(viewer, 'get_issue', { key: 'DPF-1' })).isError).toBe(false);
      const refused = await callTool(viewer, 'request_upload', {
        key: 'DPF-1',
        name: 'floor.png',
        size: 9,
      });
      expect(refused).toMatchObject({
        isError: true,
        structured: { error: { code: 'forbidden' } },
      });
      expect(refused.text).toContain('Your token or your role does not allow this.');
    } finally {
      await viewer.close();
    }
    // An archived project takes nothing: no link is made.
    await as(f.anna)
      .post('/projects', { key: 'ARC', name: 'Dispatch archive', template: 'simple' })
      .expect(201);
    await as(f.anna).post('/projects/ARC/issues', { title: 'Old route sheets' }).expect(201);
    const { configVersion } = projectSettingsSchema.parse(
      (await as(f.anna).get('/projects/ARC/settings').expect(200)).body,
    ).project;
    await as(f.anna).post('/projects/ARC/archive', { version: configVersion }).expect(200);
    const archived = await callTool(anna, 'request_upload', {
      key: 'ARC-1',
      name: 'sheet.png',
      size: 9,
    });
    expect(archived).toMatchObject({
      isError: true,
      structured: { error: { code: 'project_archived' } },
    });
  });

  it("stamps a link's token when used and counts the use under the token's limit", async () => {
    const fresh = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
    const lastUsed = async () =>
      (
        await rows(
          sql<{
            at: Date | null;
          }>`select last_used_at as at from api_token where id = ${fresh.token.id}::uuid`,
        )
      )[0]!.at;
    expect(await lastUsed()).toBeNull();
    const [file] = await list('DSP-1');
    const links = f.app.get(FileLinkService);
    const link = links.download(await tokenOf(fresh), file!.id);
    await request(f.app.getHttpServer()).get(pathOf(link.url)).expect(200);
    // The stamp is fired and forgotten, as /mcp's.
    for (let i = 0; i < 50 && (await lastUsed()) === null; i++)
      await new Promise((done) => setTimeout(done, 20));
    expect(await lastUsed()).not.toBeNull();
    // The same budget as the token's /mcp calls.
    for (let i = 0; i < 300; i++) links.perToken.hit(`token:${fresh.token.id}`);
    const limited = await request(f.app.getHttpServer()).get(pathOf(link.url)).expect(429);
    expect(limited.body).toMatchObject({ code: 'rate_limited' });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });
});

async function newId(): Promise<string> {
  const [row] = await rows(sql<{ id: string }>`select uuidv7()::text as id`);
  return row!.id;
}
