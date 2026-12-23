import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { cookieOf, signInAs } from './support/auth.js';
import { seedCustomer } from './support/customers.js';
import { auditRows, rows, freshDatabase } from './support/db.js';
import { TEST_ORIGIN, startApp } from './support/env.js';

type Mail = { to: string; kind: string; text: string };

// Customers sign in with a link by email (Customer Service design, "Sign-in for customers"): the same answer for every address, a link only for a customer who may use the portal, 15 minutes and single use, and the session started only by a click on the page the link opens.
describe('magic-link sign-in for customers', () => {
  let app: INestApplication;
  const ask = (email: string, callbackURL?: string) =>
    request(app.getHttpServer())
      .post('/api/auth/sign-in/magic-link')
      .set('Origin', TEST_ORIGIN)
      .send({ email, ...(callbackURL === undefined ? {} : { callbackURL }) });
  const signIn = (token: string, origin = TEST_ORIGIN) =>
    request(app.getHttpServer())
      .post('/api/v1/portal/sign-in')
      .set('Origin', origin)
      .send({ token });
  const mails = (to?: string) =>
    rows(
      sql<Mail>`select "to", kind, text from mail_outbox ${to === undefined ? sql`` : sql`where "to" = ${to}`} order by created_at`,
    );
  // The token and the whole link of the newest mail to `to`.
  const linkTo = async (to: string) => {
    const text = (await mails(to)).at(-1)?.text ?? '';
    const link = /http\S+\/support\/sign-in\/link\?\S+/.exec(text)?.[0] ?? '';
    return { link, token: new URL(link).searchParams.get('token') ?? '' };
  };

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    await signInAs(app, 'anna@example.com', 'Anna K.');
    await rows(sql`update organisation set name = 'Harbor Systems'`);
    await seedCustomer({
      company: 'Northwind Logistics',
      email: 'lena@northwind.example',
      name: 'Lena P.',
    });
    await seedCustomer({
      company: 'Northwind Logistics',
      email: 'marek@northwind.example',
      name: 'Marek D.',
    });
    const disabled = await seedCustomer({
      company: 'Northwind Logistics',
      email: 'kasia@northwind.example',
      name: 'Kasia',
    });
    await rows(sql`update "user" set disabled_at = now() where id = ${disabled.userId}`);
    const archived = await seedCustomer({
      company: 'Oakline Haulage',
      email: 'marek@oakline.example',
      name: 'Marek D.',
    });
    await rows(
      sql`update customer_company set archived_at = now() where id = ${archived.companyId}`,
    );
  });
  afterAll(() => app?.close());

  it('names the organisation before anyone is signed in, and that the install sends mail', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/portal/hello').expect(200);
    expect(response.body).toEqual({ organisation: 'Harbor Systems', mail: true });
  });

  it('mails a link to an active customer only, answering every address the same', async () => {
    const answers = [];
    for (const email of [
      'lena@northwind.example',
      'nobody@northwind.example',
      'anna@example.com',
      'kasia@northwind.example',
      'marek@oakline.example',
    ])
      answers.push((await ask(email).expect(200)).body);
    expect(new Set(answers.map((body) => JSON.stringify(body))).size).toBe(1);
    expect((await mails()).map(({ to, kind }) => [to, kind])).toEqual([
      ['lena@northwind.example', 'sign_in'],
    ]);
    const { link } = await linkTo('lena@northwind.example');
    expect(link).toMatch(
      /^http:\/\/localhost:3000\/support\/sign-in\/link\?token=[^&]+&as=lena%40northwind\.example$/,
    );
    expect((await mails())[0]!.text).toContain('Hello Lena, here is your link.');
  });

  it('signs in once with the token, for 30 days, as a customer', async () => {
    await ask('marek@northwind.example').expect(200);
    const { token } = await linkTo('marek@northwind.example');
    // Stored hashed: the token itself is nowhere in the database.
    expect(
      await rows(
        sql`select 1 from verification where identifier like ${`%${token}%`} or value like ${`%${token}%`}`,
      ),
    ).toEqual([]);
    const response = await signIn(token).expect(200);
    expect(response.body).toEqual({ next: '/support' });
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((entry) => entry.includes('session_token='));
    expect(cookie).toMatch(/;\s*Max-Age=2592000(;|$)/);
    const me = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', cookieOf(response))
      .expect(403);
    expect(me.body).toMatchObject({ code: 'portal_only' });
    expect((await auditRows('sign_in')).at(-1)).toMatchObject({
      outcome: 'success',
      details: { method: 'magic_link' },
    });
    // Used once.
    expect((await signIn(token).expect(400)).body).toMatchObject({ code: 'link_expired' });
    expect((await signIn('not-a-token').expect(400)).body).toMatchObject({ code: 'link_expired' });
  });

  it('refuses a link 16 minutes old', async () => {
    await ask('marek@northwind.example').expect(200);
    const { token } = await linkTo('marek@northwind.example');
    await rows(
      sql`update verification set expires_at = now() - interval '1 minute' where identifier like 'magic-link:%'`,
    );
    expect((await signIn(token).expect(400)).body).toMatchObject({ code: 'link_expired' });
  });

  it('refuses a person disabled, or made a team member, between the mail and the click', async () => {
    await ask('marek@northwind.example').expect(200);
    const first = await linkTo('marek@northwind.example');
    await rows(sql`update "user" set disabled_at = now() where email = 'marek@northwind.example'`);
    expect((await signIn(first.token).expect(403)).body).toMatchObject({ code: 'cannot_sign_in' });
    await rows(sql`update "user" set disabled_at = null where email = 'marek@northwind.example'`);
    await ask('marek@northwind.example').expect(200);
    const second = await linkTo('marek@northwind.example');
    await rows(sql`update "user" set kind = 'internal' where email = 'marek@northwind.example'`);
    try {
      expect((await signIn(second.token).expect(403)).body).toMatchObject({
        code: 'cannot_sign_in',
      });
      expect((await auditRows('sign_in_rejected')).at(-1)).toMatchObject({
        details: { reason: 'user_disabled', method: 'magic_link' },
      });
    } finally {
      await rows(sql`update "user" set kind = 'customer' where email = 'marek@northwind.example'`);
    }
  });

  it('queues no link on an install that cannot send mail, answering the same', async () => {
    const before = (await mails()).length;
    const noMail = await startApp({ SMTP_URL: undefined, MAIL_FROM: undefined });
    try {
      const response = await request(noMail.getHttpServer())
        .post('/api/auth/sign-in/magic-link')
        .set('Origin', TEST_ORIGIN)
        .send({ email: 'marek@northwind.example' })
        .expect(200);
      expect(response.body).toEqual({ status: true });
    } finally {
      await noMail.close();
    }
    expect(await mails()).toHaveLength(before);
  });

  it('refuses a sign-in posted from another site', async () => {
    expect((await signIn('anything', 'https://evil.example').expect(403)).body).toMatchObject({
      code: 'origin_not_allowed',
    });
  });

  it("keeps Better Auth's own verify closed, so a mail scanner cannot use a link", async () => {
    await request(app.getHttpServer()).get('/api/auth/magic-link/verify?token=x').expect(404);
  });

  it('sends at most five links an hour to one address', async () => {
    await rows(sql`delete from mail_outbox`);
    const email = 'lena@northwind.example';
    // Lena already had one in this hour.
    for (let i = 0; i < 5; i++) await ask(email).expect(200);
    expect(await mails(email)).toHaveLength(4);
  });

  it('keeps a next page only inside the portal', async () => {
    await seedCustomer({
      company: 'Oakline Freight',
      email: 'kasia@oakline.example',
      name: 'Kasia',
    });
    await ask('kasia@oakline.example', '/projects').expect(200);
    expect((await linkTo('kasia@oakline.example')).link).not.toContain('next=');
    await ask('kasia@oakline.example', '/support/requests/14').expect(200);
    const { link, token } = await linkTo('kasia@oakline.example');
    expect(new URL(link).searchParams.get('next')).toBe('/support/requests/14');
    const response = await request(app.getHttpServer())
      .post('/api/v1/portal/sign-in')
      .set('Origin', TEST_ORIGIN)
      .send({ token, next: '/support/requests/14' })
      .expect(200);
    expect(response.body).toEqual({ next: '/support/requests/14' });
    await ask('kasia@oakline.example').expect(200);
    const again = await linkTo('kasia@oakline.example');
    const outside = await request(app.getHttpServer())
      .post('/api/v1/portal/sign-in')
      .set('Origin', TEST_ORIGIN)
      .send({ token: again.token, next: '//evil.example/support' })
      .expect(200);
    expect(outside.body).toEqual({ next: '/support' });
  });
});

// An install without mail sends no sign-in link (`sendPortalLink`), so the sign-in page must not promise one: the hello says so. Last in the file: starting an app sets the mail module's own flag for the process.
describe('the portal’s hello on an install without mail', () => {
  let bare: INestApplication;
  beforeAll(async () => {
    bare = await startApp({ SMTP_URL: undefined, MAIL_FROM: undefined });
  });
  afterAll(() => bare?.close());

  it('says no mail goes', async () => {
    const response = await request(bare.getHttpServer()).get('/api/v1/portal/hello').expect(200);
    expect(response.body).toEqual({ organisation: 'Harbor Systems', mail: false });
  });
});
