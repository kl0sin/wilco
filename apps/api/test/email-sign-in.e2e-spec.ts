import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { cookieOf, googleSignIn, signInAs } from './support/auth.js';
import { seedCustomer } from './support/customers.js';
import { auditRows, freshDatabase, one, rows } from './support/db.js';
import { MailOutbox } from '../src/mail/outbox.js';
import { startApp, TEST_ORIGIN } from './support/env.js';

// The team signs in with a link by email (email sign-in design): the four rules of the invitations design, run before a mail is queued and again at the click.
const NO_GOOGLE = { GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined };
const ON = { EMAIL_SIGN_IN: 'true', ...NO_GOOGLE };
const INVITE_ONLY = { ...ON, ALLOWED_EMAIL_DOMAINS: '' };

let app: INestApplication;
const start = async (env: NodeJS.ProcessEnv) => {
  await freshDatabase();
  app = await startApp(env);
};
// Another install's settings over the same database, as after a restart.
const restart = async (env: NodeJS.ProcessEnv) => {
  await app.close();
  app = await startApp(env);
};
const ask = (email: string, callbackURL?: string, from = '198.51.100.1') =>
  request(app.getHttpServer())
    .post('/api/auth/sign-in/magic-link')
    .set('Origin', TEST_ORIGIN)
    // Read only with TRUSTED_PROXIES.
    .set('X-Forwarded-For', from)
    .send({ email, ...(callbackURL === undefined ? {} : { callbackURL }) });
const click = (token: string, name?: string, origin = TEST_ORIGIN, as?: string) =>
  request(app.getHttpServer())
    .post('/api/v1/sign-in/link')
    .set('Origin', origin)
    .send({
      token,
      ...(name === undefined ? {} : { name }),
      ...(as === undefined ? {} : { as }),
    });
const portalClick = (token: string, as?: string) =>
  request(app.getHttpServer())
    .post('/api/v1/portal/sign-in')
    .set('Origin', TEST_ORIGIN)
    .send({ token, ...(as === undefined ? {} : { as }) });
type Mail = { to: string; kind: string; subject: string; text: string };
const mails = () =>
  rows(sql<Mail>`select "to", kind, subject, text from mail_outbox order by created_at`);
// The newest mail's link to `to`.
const linkTo = async (to: string) => {
  const text = (await mails()).filter((mail) => mail.to === to).at(-1)?.text ?? '';
  const link = new URL(/http\S+\/link\?\S+/.exec(text)?.[0] ?? 'http://no-mail.invalid');
  return { link, token: link.searchParams.get('token') ?? '' };
};
const join = async (email: string, name: string) => {
  await ask(email).expect(200);
  const answer = await click((await linkTo(email)).token, name).expect(204);
  return { cookie: cookieOf(answer), answer };
};
const me = (cookie: string) => request(app.getHttpServer()).get('/api/v1/me').set('Cookie', cookie);
const person = (email: string) =>
  rows(sql<{ id: string; name: string }>`select id, name from "user" where email = ${email}`);
const sessions = async () =>
  (await one(sql<{ n: number }>`select count(*)::int as n from session`)).n;
const refusals = () => auditRows('sign_in_rejected');

afterEach(() => app?.close());

describe('the team signs in with a link by email', () => {
  it('lets the first Owner in on an install with mail and OWNER_EMAIL only', async () => {
    await start(INVITE_ONLY);
    const methods = await request(app.getHttpServer()).get('/api/v1/auth/methods');
    expect(methods.body).toEqual({ google: false, email: true, dev: true });
    expect((await ask('Anna@Example.com').expect(200)).body).toEqual({ status: true });
    const { link, token } = await linkTo('anna@example.com');
    expect(link.origin + link.pathname).toBe('http://localhost:3000/sign-in/link');
    expect([...link.searchParams.keys()]).toEqual(['token', 'as', 'new']);
    expect(link.searchParams.get('as')).toBe('anna@example.com');
    expect((await mails())[0]).toMatchObject({ kind: 'sign_in', subject: 'Your link to sign in' });
    // Stored hashed.
    expect(
      await rows(
        sql`select 1 from verification where identifier like ${`%${token}%`} or value like ${`%${token}%`}`,
      ),
    ).toEqual([]);

    const answer = await click(token, '  Anna   K. ').expect(204);
    const body = (await me(cookieOf(answer)).expect(200)).body;
    expect(body).toMatchObject({ organisationRole: 'Owner', user: { name: 'Anna K.' } });
    expect((await auditRows('sign_in')).at(-1)).toMatchObject({
      outcome: 'success',
      details: { method: 'magic_link' },
    });
    // As after Google: a cookie of seven days.
    expect(String(answer.headers['set-cookie'])).toMatch(/session_token=[^;]+;[^,]*Max-Age=604800/);
  });

  it('greets a returning person by name, asks for no name, and lets a Google person in too', async () => {
    await start({ EMAIL_SIGN_IN: 'true' });
    await googleSignIn(app, {
      sub: 'g-jan',
      email: 'jan@example.com',
      name: 'Jan S.',
      hd: 'example.com',
    });
    await ask('jan@example.com').expect(200);
    const { link, token } = await linkTo('jan@example.com');
    expect(link.searchParams.has('new')).toBe(false);
    expect((await mails())[0]!.text).toContain('Hello Jan, here is your link.');
    const answer = await click(token, 'Somebody Else').expect(204);
    expect((await me(cookieOf(answer)).expect(200)).body.user.name).toBe('Jan S.');
    // The Google account stays theirs.
    expect(await rows(sql`select provider_id from account`)).toEqual([{ provider_id: 'google' }]);
  });

  it('gives a person from an allowed domain the Member role', async () => {
    await start(ON);
    await join('anna@example.com', 'Anna K.');
    const { cookie } = await join('piotr@example.org', 'Piotr');
    expect((await me(cookie).expect(200)).body.organisationRole).toBe('Member');
  });

  // Review focus 1.
  it('answers a refused address as an allowed one, mails nothing, and logs it without the address', async () => {
    await start(ON);
    const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    const tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    const answers = [];
    for (const email of ['anna@example.com', 'olek@elsewhere.example', 'tom@example.com']) {
      const { status, body, headers } = await ask(email);
      answers.push(JSON.stringify([status, body, Object.keys(headers).sort()]));
    }
    expect(new Set(answers).size).toBe(1);
    expect((await mails()).map(({ to }) => to)).toEqual(['anna@example.com']);
    const logged = await refusals();
    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatchObject({
      outcome: 'denied',
      target_id: null,
      details: { reason: 'not_invited', method: 'magic_link' },
    });
    expect(logged[1]).toMatchObject({
      target_id: tom.userId,
      details: { reason: 'user_disabled', method: 'magic_link' },
    });
    expect(JSON.stringify(await rows(sql`select * from audit_log`))).not.toMatch(
      /elsewhere|@|token=/,
    );
    expect(anna.userId).toBeDefined();
  });

  // Review focus 2.
  it('refuses at the click what changed since the mail, leaving no session and nobody stored', async () => {
    await start(ON);
    const anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    await ask('piotr@example.org').expect(200);
    await ask('tom@example.com').expect(200);
    const domain = await linkTo('piotr@example.org');
    const disabled = await linkTo('tom@example.com');
    const tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    await rows(sql`delete from session`);
    await restart({ ...ON, ALLOWED_EMAIL_DOMAINS: 'example.com' });
    for (const { token } of [domain, disabled])
      expect((await click(token, 'Piotr').expect(403)).body).toMatchObject({
        code: 'cannot_sign_in',
      });
    expect(await person('piotr@example.org')).toEqual([]);
    expect(await sessions()).toBe(0);
    expect((await refusals()).map(({ details }) => details)).toEqual([
      { reason: 'not_invited', method: 'magic_link' },
      { reason: 'user_disabled', method: 'magic_link' },
    ]);

    // A returning person too, once their domain is gone.
    await restart(ON);
    await join('ewa.n@example.org', 'Ewa N.');
    await rows(sql`delete from session`);
    await ask('ewa.n@example.org').expect(200);
    const returning = await linkTo('ewa.n@example.org');
    await restart({ ...ON, ALLOWED_EMAIL_DOMAINS: 'example.com' });
    await click(returning.token).expect(403);
    expect(await sessions()).toBe(0);
    expect(anna.userId).toBeDefined();
  });

  // Review focus 3.
  it('asks a new person for a name, and the same link still works', async () => {
    await start(ON);
    await ask('ewa.n@example.com').expect(200);
    const { token } = await linkTo('ewa.n@example.com');
    for (const name of [undefined, '', '   ', '\u00a0\u200b'])
      expect((await click(token, name).expect(400)).body).toMatchObject({ code: 'name_required' });
    expect(await person('ewa.n@example.com')).toEqual([]);
    await click(token, 'Ewa N.').expect(204);
    expect(await person('ewa.n@example.com')).toMatchObject([{ name: 'Ewa N.' }]);
  });

  // Review focus 4.
  it('takes two clicks of one link at once as one: one session, one person', async () => {
    await start(ON);
    await ask('ewa.n@example.com').expect(200);
    const { token } = await linkTo('ewa.n@example.com');
    const answers = await Promise.all([click(token, 'Ewa N.'), click(token, 'Ewa N.')]);
    expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([204, 400]);
    expect(answers.find(({ status }) => status === 400)?.body.code).toBe('link_expired');
    expect([await sessions(), (await person('ewa.n@example.com')).length]).toEqual([1, 1]);
    expect((await click(token, 'Ewa N.').expect(400)).body.code).toBe('link_expired');
  });

  it('keeps one person for two links clicked at once', async () => {
    await start(ON);
    await ask('ewa.n@example.com').expect(200);
    const first = await linkTo('ewa.n@example.com');
    await ask('ewa.n@example.com').expect(200);
    const second = await linkTo('ewa.n@example.com');
    const answers = await Promise.all([
      click(first.token, 'Ewa N.'),
      click(second.token, 'Ewa N.'),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    expect(await person('ewa.n@example.com')).toHaveLength(1);
  });

  // Review focus 5.
  it('keeps the page asked for in the link, and never another site', async () => {
    await start(ON);
    const next = async (callbackURL: string) => {
      await rows(sql`delete from mail_outbox`);
      const { status } = await ask('anna@example.com', callbackURL);
      return [status, (await linkTo('anna@example.com')).link.searchParams.get('next')];
    };
    const consent = '/connect/authorize?client_id=c&redirect_uri=http%3A%2F%2F127.0.0.1%3A1%2F';
    expect(await next(consent)).toEqual([200, consent]);
    // The portal's page is no page of the team's.
    expect(await next('/support/requests/14')).toEqual([200, null]);
    expect(await next('/sign-in?next=%2F')).toEqual([200, null]);
    // Better Auth refuses another site outright, whoever the address is; no mail goes.
    for (const evil of ['https://evil.example/x', '//evil.example/x', '/\\evil.example'])
      expect(await next(evil)).toEqual([403, null]);
  });

  it('refuses an expired or unknown link and a click from another site', async () => {
    await start(ON);
    await ask('anna@example.com').expect(200);
    const { token } = await linkTo('anna@example.com');
    expect((await click(token, 'Anna K.', 'https://evil.example').expect(403)).body.code).toBe(
      'origin_not_allowed',
    );
    await rows(sql`update verification set expires_at = now() - interval '1 second'`);
    expect((await click(token, 'Anna K.').expect(400)).body.code).toBe('link_expired');
    expect((await click('made-up', 'Anna K.').expect(400)).body.code).toBe('link_expired');
    expect(await sessions()).toBe(0);
  });

  it('keeps its own check closed over HTTP', async () => {
    await start(ON);
    for (const path of ['/team-link/verify', '/magic-link/verify'])
      await request(app.getHttpServer())
        .post(`/api/auth${path}`)
        .set('Origin', TEST_ORIGIN)
        .send({ token: 'x' })
        .expect(404);
  });

  // With a trusted proxy, so each request names its client address.
  const PROXIED = { ...ON, TRUSTED_PROXIES: 'loopback' };
  const from = (n: number) => `198.51.100.${n}`;

  it('sends five links an hour to one address for one client, its +tags counted with it', async () => {
    await start(PROXIED);
    for (let i = 0; i < 7; i++) {
      await ask(i % 2 ? `anna+${i}@example.com` : 'anna@example.com').expect(200);
      await ask(i % 2 ? `olek+${i}@elsewhere.example` : 'olek@elsewhere.example').expect(200);
    }
    expect(await mails()).toHaveLength(5);
    expect(await refusals()).toHaveLength(5);
    // Somebody elsewhere who used those up takes none from Anna.
    await ask('anna@example.com', undefined, from(2)).expect(200);
    expect(await mails()).toHaveLength(6);
  });

  it('sends twenty links an hour to one address in all, counting only what each client may ask', async () => {
    await start(PROXIED);
    for (let client = 1; client <= 5; client++)
      for (let i = 0; i < 6; i++)
        await ask('anna@example.com', undefined, from(client)).expect(200);
    // Five from each of four clients: the sixth of each was refused before it counted here.
    expect(await mails()).toHaveLength(20);
  });

  it('takes sixty requests an hour from one client', async () => {
    await start(PROXIED);
    for (let i = 0; i < 62; i++) await ask(`person${i}@example.com`).expect(200);
    expect(await mails()).toHaveLength(60);
    await ask('person61@example.com', undefined, from(2)).expect(200);
    expect(await mails()).toHaveLength(61);
  });

  // A disabled person would otherwise come back by a plus address, which reaches the same mailbox.
  it('lets no +tag of a stored address in by its domain, at the request and at the click', async () => {
    await start(ON);
    await signInAs(app, 'anna@example.com', 'Anna K.');
    await ask('tom+2@example.com').expect(200);
    const early = await linkTo('tom+2@example.com');
    const tom = await signInAs(app, 'tom@example.com', 'Tom R.');
    await signInAs(app, 'piotr+work@example.com', 'Piotr');
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    await rows(sql`delete from mail_outbox`);
    // Both sides are compared without their tag.
    for (const email of ['tom+1@example.com', 'piotr@example.com', 'Piotr+Home@Example.com'])
      expect((await ask(email).expect(200)).body).toEqual({ status: true });
    expect(await mails()).toEqual([]);
    expect((await click(early.token, 'Tom R.').expect(403)).body.code).toBe('cannot_sign_in');
    expect(await person('tom+2@example.com')).toEqual([]);
    expect((await refusals()).map(({ details }) => details)).toEqual(
      Array.from({ length: 4 }, () => ({ reason: 'not_invited', method: 'magic_link' })),
    );
    // Another person's address at the domain, and the stored address itself, as before.
    await ask('tomasz@example.com').expect(200);
    await ask('piotr+work@example.com').expect(200);
    expect((await mails()).map(({ to }) => to)).toEqual([
      'tomasz@example.com',
      'piotr+work@example.com',
    ]);
  });

  it('lets a +tag of a stored address in when that very address is invited', async () => {
    await start(ON);
    const { cookie } = await signInAs(app, 'anna@example.com', 'Anna K.');
    await request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set({ Cookie: cookie, Origin: TEST_ORIGIN })
      .send({ email: 'anna+depot@example.com', role: 'Admin' })
      .expect(201);
    const joined = await join('anna+depot@example.com', 'Anna at the depot');
    expect((await me(joined.cookie).expect(200)).body.organisationRole).toBe('Admin');
  });

  it('refuses a link whose page shows another address, and does not use it up', async () => {
    await start(ON);
    await ask('ewa.n@example.com').expect(200);
    const { token } = await linkTo('ewa.n@example.com');
    const shown = (as: string) => click(token, 'Ewa N.', TEST_ORIGIN, as);
    expect((await shown('anna@example.com').expect(400)).body.code).toBe('link_expired');
    expect([await person('ewa.n@example.com'), await sessions()]).toEqual([[], 0]);
    await shown('Ewa.N@example.com').expect(204);
  });

  // The link counts as a verified address only for somebody new: for a stored person, what Google said of it stands.
  it('lets no named owner in by a link whose address Google never verified', async () => {
    const google = { EMAIL_SIGN_IN: 'true' };
    await start(google);
    await googleSignIn(app, {
      sub: 'g-anna',
      email: 'anna@example.com',
      name: 'Anna K.',
      hd: 'example.com',
      email_verified: false,
    });
    await rows(sql`delete from session`);
    await ask('anna@example.com').expect(200);
    const { token } = await linkTo('anna@example.com');
    await rows(sql`delete from mail_outbox`);
    await restart({ ...google, ALLOWED_EMAIL_DOMAINS: '' });
    await ask('anna@example.com').expect(200);
    expect(await mails()).toEqual([]);
    expect((await click(token).expect(403)).body.code).toBe('cannot_sign_in');
    expect(await sessions()).toBe(0);
  });

  it('has the outbox send a link at once, and wakes it for nobody refused', async () => {
    await start(ON);
    const soon = vi.spyOn(app.get(MailOutbox), 'sendSoon');
    await ask('olek@elsewhere.example').expect(200);
    expect(soon).not.toHaveBeenCalled();
    await ask('anna@example.com').expect(200);
    expect(soon).toHaveBeenCalledTimes(1);
  });

  it('finds a Gmail person however the dots are typed, and makes no second one', async () => {
    await start({ ...INVITE_ONLY, OWNER_EMAIL: 'annak@gmail.com' });
    await join('anna.k@gmail.com', 'Anna K.');
    await ask('a.n.n.a.k@googlemail.com').expect(200);
    const { link, token } = await linkTo('a.n.n.a.k@googlemail.com');
    expect(link.searchParams.has('new')).toBe(false);
    const answer = await click(token).expect(204);
    expect((await me(cookieOf(answer)).expect(200)).body.organisationRole).toBe('Owner');
    expect(await rows(sql`select 1 from "user"`)).toHaveLength(1);
  });

  // Better Auth's own check would remove the linked accounts of a person whose address is not marked verified.
  it('signs in a person Google never verified by their domain, touching neither their account nor the mark', async () => {
    await start({ EMAIL_SIGN_IN: 'true' });
    await googleSignIn(app, {
      sub: 'g-jan',
      email: 'jan@example.com',
      name: 'Jan S.',
      hd: 'example.com',
      email_verified: false,
    });
    const stored = () =>
      rows(
        sql`select u.email_verified, a.account_id from "user" u join account a on a.user_id = u.id`,
      );
    const before = await stored();
    expect(before).toEqual([{ email_verified: false, account_id: 'g-jan' }]);
    await ask('jan@example.com').expect(200);
    const { token } = await linkTo('jan@example.com');
    // Nor does the portal's door, where the link stays unused.
    await portalClick(token).expect(403);
    await click(token).expect(204);
    expect(await stored()).toEqual(before);
  });

  it('refuses Google for a person who joined by a link, as an address tied to another way in', async () => {
    await start({ EMAIL_SIGN_IN: 'true' });
    await join('jan@example.com', 'Jan S.');
    const answer = await googleSignIn(app, {
      sub: 'g-jan',
      email: 'jan@example.com',
      hd: 'example.com',
    });
    expect(answer.headers.location).toMatch(/^\/sign-in\?error=account_not_linked/);
  });
});

describe('a customer and the team at either door', () => {
  beforeEach(async () => {
    await start(ON);
    await signInAs(app, 'anna@example.com', 'Anna K.');
    await seedCustomer({
      company: 'Northwind Logistics',
      email: 'lena@northwind.example',
      name: 'Lena P.',
    });
    await rows(sql`delete from session`);
  });

  it('mails each the link of their own kind, whatever page asked', async () => {
    await ask('lena@northwind.example', '/projects').expect(200);
    await ask('anna@example.com', '/support').expect(200);
    expect((await linkTo('lena@northwind.example')).link.pathname).toBe('/support/sign-in/link');
    expect((await linkTo('anna@example.com')).link.pathname).toBe('/sign-in/link');
  });

  it("never gives one the other's session, and a wrong door does not use the link up", async () => {
    await ask('lena@northwind.example').expect(200);
    await ask('anna@example.com').expect(200);
    const lena = await linkTo('lena@northwind.example');
    const anna = await linkTo('anna@example.com');
    expect((await click(lena.token, 'Lena').expect(403)).body.code).toBe('cannot_sign_in');
    expect((await portalClick(anna.token).expect(403)).body.code).toBe('cannot_sign_in');
    expect(await sessions()).toBe(0);
    expect((await refusals()).map(({ details }) => details)).toEqual([
      { reason: 'customer_account', method: 'magic_link' },
      { reason: 'user_disabled', method: 'magic_link' },
    ]);
    const customer = cookieOf(await portalClick(lena.token).expect(200));
    expect((await me(customer).expect(403)).body.code).toBe('portal_only');
    await me(cookieOf(await click(anna.token).expect(204))).expect(200);
  });

  it('refuses a portal link whose page shows another address, and does not use it up', async () => {
    const lena = 'lena@northwind.example';
    await ask(lena).expect(200);
    const { token } = await linkTo(lena);
    expect((await portalClick(token, 'marek@northwind.example').expect(400)).body.code).toBe(
      'link_expired',
    );
    expect(await sessions()).toBe(0);
    await portalClick(token, lena).expect(200);
  });

  it('opens no portal and stores nobody for a new team member’s link', async () => {
    await ask('ewa.n@example.com').expect(200);
    const { token } = await linkTo('ewa.n@example.com');
    expect((await portalClick(token).expect(400)).body.code).toBe('link_expired');
    expect([await sessions(), await person('ewa.n@example.com')]).toEqual([0, []]);
    // Nor is the link used up: it still opens the team's door.
    await click(token, 'Ewa N.').expect(204);
  });

  it('says on the portal’s hello that the team has links too', async () => {
    const hello = await request(app.getHttpServer()).get('/api/v1/portal/hello').expect(200);
    expect(hello.body).toMatchObject({ mail: true, teamMail: true });
  });
});

// Email sign-in design, "Invitations": the mail's link lasts 7 days, works once, and only while the invitation is open.
describe('an invitation by mail', () => {
  let owner: string;
  const api = (method: 'get' | 'post' | 'delete', path: string, body?: object) =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Cookie', owner)
      .set('Origin', TEST_ORIGIN)
      .send(body);
  const invite = async (email: string, role = 'Admin') =>
    (await api('post', '/invitations', { email, role }).expect(201)).body as { id: string };
  beforeEach(async () => {
    await start(INVITE_ONLY);
    owner = (await join('anna@example.com', 'Anna K.')).cookie;
    await rows(sql`update organisation set name = 'Harbor Systems'`);
    await rows(sql`delete from mail_outbox`);
  });

  it('joins with the role and the name typed at the link, once', async () => {
    await invite('Ewa.N@elsewhere.example');
    expect((await api('get', '/invitations').expect(200)).body.mail).toBe(true);
    const [mail] = await mails();
    expect(mail).toMatchObject({
      to: 'Ewa.N@elsewhere.example',
      kind: 'invitation',
      subject: 'Anna K. invited you to Harbor Systems',
    });
    expect(mail!.text).toContain('ask for a new one at localhost:3000/sign-in.');
    const { link, token } = await linkTo('Ewa.N@elsewhere.example');
    expect(link.searchParams.get('as')).toBe('ewa.n@elsewhere.example');
    expect(link.searchParams.get('new')).toBe('1');
    const [{ days }] = (await rows(
      sql`select round(extract(epoch from expires_at - now()) / 86400)::int as days from verification where value like '%invitation%'`,
    )) as [{ days: number }];
    expect(days).toBe(7);
    // The portal takes no invitation.
    await portalClick(token).expect(400);
    expect((await click(token).expect(400)).body.code).toBe('name_required');
    const cookie = cookieOf(await click(token, 'Ewa N.').expect(204));
    expect((await me(cookie).expect(200)).body).toMatchObject({
      organisationRole: 'Admin',
      user: { name: 'Ewa N.', email: 'ewa.n@elsewhere.example' },
    });
    expect((await click(token, 'Ewa N.').expect(400)).body.code).toBe('link_expired');
    expect(JSON.stringify(await rows(sql`select * from audit_log`))).not.toMatch(
      /elsewhere|token=/,
    );
  });

  // Review focus 2.
  it('opens nothing once cancelled: no session, nobody stored; and an unsent mail does not go', async () => {
    const { id } = await invite('tom@elsewhere.example');
    const { token } = await linkTo('tom@elsewhere.example');
    await ask('tom@elsewhere.example').expect(200);
    const asked = await linkTo('tom@elsewhere.example');
    await api('delete', `/invitations/${id}`).expect(204);
    expect((await mails()).map(({ kind }) => kind)).toEqual(['sign_in']);
    const before = await sessions();
    for (const each of [token, asked.token])
      expect((await click(each, 'Tom R.').expect(403)).body.code).toBe('cannot_sign_in');
    expect([await person('tom@elsewhere.example'), await sessions()]).toEqual([[], before]);
    // Invited again, the old link still belongs to the cancelled invitation.
    await invite('tom@elsewhere.example', 'Member');
    expect((await click(token, 'Tom R.').expect(400)).body.code).toBe('link_expired');
  });

  it('is no second way in for a person who joined with another link', async () => {
    await invite('tom@elsewhere.example');
    const invited = await linkTo('tom@elsewhere.example');
    await join('tom@elsewhere.example', 'Tom R.');
    expect((await click(invited.token).expect(400)).body.code).toBe('link_expired');
  });

  it('lets a person ask for a link after the invitation’s own has expired', async () => {
    await invite('tom@elsewhere.example', 'Member');
    await rows(sql`update verification set expires_at = now() - interval '1 second'`);
    const { cookie } = await join('tom@elsewhere.example', 'Tom R.');
    expect((await me(cookie).expect(200)).body.organisationRole).toBe('Member');
  });
});

describe('with EMAIL_SIGN_IN off', () => {
  it('mails no invitation', async () => {
    await start({});
    const { cookie } = await signInAs(app, 'anna@example.com', 'Anna K.');
    await request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set({ Cookie: cookie, Origin: TEST_ORIGIN })
      .send({ email: 'tom@elsewhere.example', role: 'Member' })
      .expect(201);
    expect(await mails()).toEqual([]);
  });

  it('mails no team member, logs nothing and has no route for the click', async () => {
    await start({});
    await signInAs(app, 'anna@example.com', 'Anna K.');
    await ask('anna@example.com').expect(200);
    await ask('olek@elsewhere.example').expect(200);
    expect([await mails(), await refusals()]).toEqual([[], []]);
    expect((await click('anything', 'Anna K.').expect(404)).body.code).toBe('not_found');
  });

  it('opens nothing with a team link sent before it was turned off', async () => {
    await start(ON);
    const { userId } = await signInAs(app, 'anna@example.com', 'Anna K.');
    // A person Google never verified, whose Google account Better Auth's own check would remove.
    await rows(sql`update "user" set email_verified = false where id = ${userId}`);
    await rows(
      sql`insert into account (user_id, provider_id, account_id) values (${userId}, 'google', 'g-anna')`,
    );
    await rows(sql`delete from session`);
    await ask('anna@example.com').expect(200);
    const { token } = await linkTo('anna@example.com');
    await restart({});
    await click(token).expect(404);
    await portalClick(token).expect(403);
    expect(await sessions()).toBe(0);
    expect(await rows(sql`select account_id from account`)).toEqual([{ account_id: 'g-anna' }]);
  });
});
