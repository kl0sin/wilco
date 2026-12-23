import { attachmentListSchema, issueSchema, portalFileSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { fixtures, upload } from './support/attachments.js';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { TEST_ORIGIN } from './support/env.js';
import { client, type Person } from './support/http.js';

// A customer's files (Customer Service design, "The portal API", attachments): sent and read only on a request of their company, and only the customer side's files and those on a team reply; a file the team put in the description or on a note is never one.
describe('portal files', () => {
  let d: Desk;
  let key: string;
  const send = (who: Person, number: number, name: string, bytes: Buffer, message?: string) =>
    request(d.app.getHttpServer())
      .post(
        `/api/v1/portal/requests/${number}/files?${new URLSearchParams({ name, ...(message ? { message } : {}) })}`,
      )
      .set('Cookie', who.cookie)
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'application/octet-stream')
      .send(bytes);
  const fetch = (who: Person, id: string, preview?: string) =>
    request(d.app.getHttpServer())
      .get(`/api/v1/portal/files/${id}${preview ? `?preview=${preview}` : ''}`)
      .set('Cookie', who.cookie);

  beforeAll(async () => {
    d = await startDesk({ ATTACHMENT_MAX_MB: '1' });
    await d.raise(d.lena, 'Gate 3 scanner offline');
    ({ key } = await one(
      sql<{
        key: string;
      }>`select 'DSP-' || i.number as key from service_request r join issue i on i.id = r.issue_id where r.number = 1 and r.company_id = ${d.northwind}::uuid`,
    ));
  });
  afterAll(() => d?.app.close());

  it("lets the company's people read a file the customer sent, and nobody else", async () => {
    const { png } = await fixtures();
    const sent = portalFileSchema.parse((await send(d.lena, 1, 'gate.png', png).expect(201)).body);
    expect(sent).toMatchObject({ name: 'gate.png', kind: 'png' });
    expect(
      await one(sql`select from_customer, comment_id from attachment where id = ${sent.id}::uuid`),
    ).toEqual({ from_customer: true, comment_id: null });
    // On the team's side it is one of the issue's files, marked as the customer's.
    const listed = attachmentListSchema.parse(
      (await client(d.app, d.anna).get(`/issues/${key}/attachments`).expect(200)).body,
    ).items;
    expect(listed.find((file) => file.id === sent.id)).toMatchObject({
      fromCustomer: true,
      commentId: null,
      uploader: { name: 'Lena P.' },
    });
    await fetch(d.marek, sent.id).expect(200).expect('Content-Type', 'image/webp');
    // Download gives the original under its name, by the same rule.
    const original = (path: string, who: Person, preview?: string) =>
      request(d.app.getHttpServer())
        .get(`/api/v1/portal/files/${path}${preview ? `?preview=${preview}` : ''}`)
        .set('Cookie', who.cookie);
    await original(`${sent.id}/download`, d.marek)
      .expect(200)
      .expect('Content-Type', 'image/png')
      .expect('Content-Disposition', /^attachment; filename="?gate\.png"?$/);
    await original(`${sent.id}/download`, d.kasia).expect(404);
    await original(`${sent.id}/download`, d.anna, d.northwind).expect(200);
    await original(`${sent.id}/download`, d.anna).expect(403);
    await fetch(d.kasia, sent.id).expect(404);
    await fetch(d.anna, sent.id, d.northwind).expect(200);
    await fetch(d.anna, sent.id).expect(403);
    const request1 = (await d.portal(d.lena).get('/requests/1').expect(200)).body as {
      messages: { files: { id: string }[] }[];
    };
    expect(request1.messages[0]!.files.map((file) => file.id)).toEqual([sent.id]);
  });

  it("goes with the customer's own message, never with another's", async () => {
    const reply = (await d.portal(d.marek).post('/requests/1/replies', { text: 'Log attached' }))
      .body as { id: string };
    const sent = portalFileSchema.parse(
      (await send(d.marek, 1, 'log.txt', Buffer.from('Scan error 7\n'), reply.id).expect(201)).body,
    );
    expect(await one(sql`select comment_id from attachment where id = ${sent.id}::uuid`)).toEqual({
      comment_id: reply.id,
    });
    const note = (await client(d.app, d.anna).post(`/issues/${key}/comments`, { body: 'Note' }))
      .body as { id: string };
    await send(d.marek, 1, 'x.txt', Buffer.from('x\n'), note.id).expect(422);
  });

  it("hides the team's description and note files, shows a team reply's", async () => {
    const description = (
      await upload(d.app, d.anna, key, 'plan.txt', Buffer.from('Plan\n')).expect(201)
    ).body as { id: string };
    await fetch(d.lena, description.id).expect(404);
    expect(
      attachmentListSchema
        .parse((await client(d.app, d.anna).get(`/issues/${key}/attachments`).expect(200)).body)
        .items.find((file) => file.id === description.id)?.fromCustomer,
    ).toBe(false);
    const held = (
      await upload(d.app, d.anna, key, 'note.txt', Buffer.from('Note\n'), { held: true }).expect(
        201,
      )
    ).body as { id: string };
    const note = (
      await client(d.app, d.anna)
        .post(`/issues/${key}/comments`, { body: 'Internal', attachments: [held.id] })
        .expect(201)
    ).body as { id: string };
    await fetch(d.lena, held.id).expect(404);
    // A team reply, as rows until the team can write one.
    await rows(sql`update issue_comment set visibility = 'public' where id = ${note.id}::uuid`);
    await fetch(d.lena, held.id).expect(200);
  });

  it('refuses a file over the limit, which its me answer gives, and serves an HTML file as a download', async () => {
    // The forms check a chosen file against the install's limit before anything is sent.
    expect((await d.portal(d.lena).get('/me').expect(200)).body).toMatchObject({
      maxBytes: 1024 * 1024,
    });
    await send(d.lena, 1, 'big.txt', Buffer.alloc(1024 * 1024 + 10, 65)).expect(413);
    const { html } = await fixtures();
    const page = portalFileSchema.parse(
      (await send(d.lena, 1, 'page.html', html).expect(201)).body,
    );
    await fetch(d.lena, page.id)
      .expect(200)
      .expect('Content-Type', 'application/octet-stream')
      .expect('Content-Disposition', /^attachment/);
  });

  it('refuses a file on a request solved more than a week ago, as a reply is', async () => {
    const solved = await d.raise(d.lena, 'Dock door 4 stuck');
    const { key: doneKey, id } = await one(
      sql<{
        key: string;
        id: string;
      }>`select 'DSP-' || i.number as key, i.id from service_request r join issue i on i.id = r.issue_id where r.number = ${solved.number} and r.company_id = ${d.northwind}::uuid`,
    );
    const { version } = issueSchema.parse(
      (await client(d.app, d.anna).get(`/issues/${doneKey}`)).body,
    );
    await client(d.app, d.anna)
      .post(`/issues/${doneKey}/transition`, {
        version,
        toStatusId: d.dsp.statuses.find((status) => status.name === 'Done')!.id,
      })
      .expect(200);
    // Within its week a file goes, as a reply does (solved-when-shipped design, decision 3); 8 days on, it is refused.
    await send(d.lena, solved.number, 'week.txt', Buffer.from('week\n')).expect(201);
    await rows(
      sql`update service_request set told_at = told_at - interval '8 days' where issue_id = ${id}::uuid`,
    );
    await rows(
      sql`update issue set resolved_at = resolved_at - interval '8 days' where id = ${id}::uuid`,
    );
    await send(d.lena, solved.number, 'late.txt', Buffer.from('late\n'))
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('request_solved'));
  });

  it("answers 404 to another company's request and once access is gone", async () => {
    await d.raise(d.kasia, 'Invoices late');
    await send(d.kasia, 1, 'x.txt', Buffer.from('x\n')).expect(201); // Oakline's own request 1
    const { text } = await fixtures();
    const sent = portalFileSchema.parse((await send(d.lena, 1, 'a.txt', text).expect(201)).body);
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    await send(d.lena, 1, 'b.txt', text).expect(404);
    await fetch(d.lena, sent.id).expect(404);
  });
});
