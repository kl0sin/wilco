import { Logger, type INestApplication } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { signInMail } from '../src/mail/mail-texts.js';
import { MailOutbox, queueMail } from '../src/mail/outbox.js';
import { Sender, type Transport } from '../src/mail/sender.js';
import { freshDatabase, rows } from './support/db.js';
import { startApp } from './support/env.js';

type Row = {
  to: string;
  kind: string;
  text: string;
  html: string;
  attempts: number;
  sent_at: Date | null;
  next_attempt_at: Date | null;
  last_error: string | null;
};

// Mail through the outbox (Customer Service design, "Email"): queued in the transaction of what it tells, sent once by a pass however many run at once, retried with backoff after a failure, and a sent sign-in link not kept.
describe('the mail outbox', () => {
  let app: INestApplication;
  let outbox: MailOutbox;
  let db: Kysely<DB>;
  const sent: { to: string; from: string; subject: string; text: string }[] = [];
  const working: Transport = {
    sendMail: async (mail) => {
      // A slow server, so two passes at once overlap.
      await new Promise((resolve) => setTimeout(resolve, 50));
      sent.push(mail as (typeof sent)[number]);
    },
  };
  const outboxRows = () =>
    rows(
      sql<Row>`select "to", kind, text, html, attempts, sent_at, next_attempt_at, last_error from mail_outbox order by created_at`,
    );
  const queue = (to: string, kind: 'sign_in' | 'replied' | 'invitation' = 'sign_in') =>
    db.transaction().execute((trx) =>
      queueMail(trx, {
        to,
        kind,
        ...signInMail({ org: 'Harbor Systems', name: 'Lena P.', link: 'http://localhost:3000/x' }),
      }),
    );

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    outbox = app.get(MailOutbox);
    db = app.get<Kysely<DB>>(KYSELY);
    app.get(Sender).useTransport(working);
  });
  beforeEach(async () => {
    sent.length = 0;
    await rows(sql`delete from mail_outbox`);
  });
  afterAll(() => app?.close());

  it('sends a queued mail once, from MAIL_FROM, when two passes run together, and empties a sign-in link', async () => {
    await queue('lena@northwind.example');
    const passes = await Promise.all([outbox.run(), outbox.run()]);
    expect(passes.sort((a, b) => a - b)).toEqual([0, 1]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: 'lena@northwind.example',
      from: 'Harbor Systems support <support@example.com>',
      subject: 'Your link to sign in',
    });
    expect(sent[0]!.text).toContain('http://localhost:3000/x');
    const [row] = await outboxRows();
    expect(row).toMatchObject({ text: '', html: '', attempts: 0 });
    expect(row!.sent_at).not.toBeNull();
    expect(await outbox.run()).toBe(0);
  });

  it('with SMTP_URL=log:, logs the whole mail as one entry, link included, and sends nothing', async () => {
    const sender = app.get(Sender);
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    sender.logOnly = true;
    let logged: unknown[][] = [];
    try {
      await queue('lena@northwind.example');
      expect(await outbox.run()).toBe(1);
      logged = [...log.mock.calls];
    } finally {
      sender.logOnly = false;
      log.mockRestore();
    }
    expect(sent).toHaveLength(0);
    expect(logged).toEqual([
      [
        expect.objectContaining({
          msg: 'mail not sent: SMTP_URL is log:',
          to: 'lena@northwind.example',
          subject: 'Your link to sign in',
          text: expect.stringContaining('http://localhost:3000/x'),
        }),
      ],
    ]);
  });

  it('keeps the text of a reply once sent', async () => {
    await queue('marek@northwind.example', 'replied');
    expect(await outbox.run()).toBe(1);
    expect((await outboxRows())[0]!.text).toContain('Sign in to Harbor Systems support');
  });

  it('retries a failed send later, keeps no address of the failure, and says so', async () => {
    expect(await outbox.failing()).toBe(false);
    app.get(Sender).useTransport({
      sendMail: () =>
        Promise.reject(
          Object.assign(new Error('Can not send to lena@northwind.example'), {
            code: 'EENVELOPE',
            responseCode: 550,
          }),
        ),
    });
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      await queue('lena@northwind.example');
      // A moment ahead, so the row (stamped by the database's clock) is surely due.
      const before = new Date(Date.now() + 1000);
      expect(await outbox.run(before)).toBe(0);
      const [row] = await outboxRows();
      expect(row).toMatchObject({ attempts: 1, sent_at: null, last_error: 'EENVELOPE 550' });
      expect(row!.next_attempt_at!.getTime()).toBe(before.getTime() + 2 * 60_000);
      expect(await outbox.failing()).toBe(true);
      // For whoever runs the server: what kind of mail and why, never whose or its link.
      expect(warn.mock.calls).toEqual([
        [{ msg: 'mail not sent', kind: 'sign_in', error: 'EENVELOPE 550' }],
      ]);
      // Not due again until then.
      expect(await outbox.run(before)).toBe(0);
      expect((await outboxRows())[0]!.attempts).toBe(1);
    } finally {
      warn.mockRestore();
      app.get(Sender).useTransport(working);
    }
    // Due later, and the server works again.
    expect(await outbox.run(new Date(Date.now() + 3 * 60_000))).toBe(1);
    expect(sent).toHaveLength(1);
    expect(await outbox.failing()).toBe(false);
  });

  it('gives a mail up after its eighth failure', async () => {
    app.get(Sender).useTransport({ sendMail: () => Promise.reject(new Error('down')) });
    try {
      await queue('lena@northwind.example');
      await rows(sql`update mail_outbox set attempts = 7`);
      expect(await outbox.run()).toBe(0);
      expect((await outboxRows())[0]).toMatchObject({
        attempts: 8,
        next_attempt_at: null,
        last_error: 'down',
        // Nobody will send it, so its live link is not kept.
        text: '',
        html: '',
      });
    } finally {
      app.get(Sender).useTransport(working);
    }
    expect(await outbox.run(new Date(Date.now() + 365 * 86_400_000))).toBe(0);
  });

  it('gives up a sign-in mail once its link has expired, and still sends a reply that old', async () => {
    await queue('lena@northwind.example');
    await queue('marek@northwind.example', 'replied');
    expect(await outbox.run(new Date(Date.now() + 16 * 60_000))).toBe(1);
    expect(sent.map((mail) => mail.to)).toEqual(['marek@northwind.example']);
    expect((await outboxRows())[0]).toMatchObject({
      kind: 'sign_in',
      text: '',
      html: '',
      sent_at: null,
      next_attempt_at: null,
    });
  });

  // Email sign-in design, "Invitations": the link lives 7 days, so the mail is worth sending that long.
  it('still sends an invitation days later, empties it, and gives it up once its link has expired', async () => {
    await queue('tom@example.com', 'invitation');
    expect(await outbox.run(new Date(Date.now() + 6 * 86_400_000))).toBe(1);
    expect((await outboxRows())[0]).toMatchObject({ text: '', html: '' });
    await queue('ewa.n@example.com', 'invitation');
    expect(await outbox.run(new Date(Date.now() + 8 * 86_400_000))).toBe(0);
    expect((await outboxRows()).at(-1)).toMatchObject({ text: '', next_attempt_at: null });
  });

  it('never sends a mail whose transaction rolled back', async () => {
    await expect(
      db.transaction().execute(async (trx) => {
        await queueMail(trx, {
          to: 'lena@northwind.example',
          kind: 'replied',
          subject: 's',
          text: 't',
          html: 'h',
        });
        throw new Error('the reply failed');
      }),
    ).rejects.toThrow('the reply failed');
    expect(await outbox.run()).toBe(0);
    expect(await outboxRows()).toEqual([]);
  });

  it('removes mail given up 30 days after it was queued, and keeps mail still to be tried', async () => {
    await queue('lena@northwind.example', 'replied');
    await rows(
      sql`update mail_outbox set next_attempt_at = null, attempts = 8, last_error = 'down'`,
    );
    await queue('marek@northwind.example', 'replied');
    await rows(
      sql`update mail_outbox set next_attempt_at = now() + interval '60 days' where "to" = 'marek@northwind.example'`,
    );
    await outbox.run(new Date(Date.now() + 29 * 86_400_000));
    expect((await outboxRows()).map((row) => row.to)).toEqual([
      'lena@northwind.example',
      'marek@northwind.example',
    ]);
    await outbox.run(new Date(Date.now() + 31 * 86_400_000));
    expect((await outboxRows()).map((row) => row.to)).toEqual(['marek@northwind.example']);
  });

  it('removes sent mail after 30 days', async () => {
    await queue('lena@northwind.example', 'replied');
    expect(await outbox.run()).toBe(1);
    await outbox.run(new Date(Date.now() + 29 * 86_400_000));
    expect(await outboxRows()).toHaveLength(1);
    await outbox.run(new Date(Date.now() + 31 * 86_400_000));
    expect(await outboxRows()).toEqual([]);
  });

  it('with mail turned off, still gives up a sign-in mail whose link expired, removes sent and given-up mail after 30 days, sends nothing and keeps mail still to be tried', async () => {
    await queue('anna@example.com', 'replied');
    expect(await outbox.run()).toBe(1);
    await queue('piotr@example.com', 'replied');
    await rows(
      sql`update mail_outbox set next_attempt_at = null, attempts = 8, last_error = 'down' where "to" = 'piotr@example.com'`,
    );
    await queue('jan@example.com', 'replied');
    // Waiting when mail went off: its link dies after 15 minutes, so its address and link go 30 days after it was queued.
    await queue('ewa@example.com');
    const off = await startApp({ SMTP_URL: undefined, MAIL_FROM: undefined });
    try {
      const pass = off.get(MailOutbox);
      expect(await pass.run(new Date(Date.now() + 16 * 60_000))).toBe(0);
      expect((await outboxRows()).find((row) => row.to === 'ewa@example.com')).toMatchObject({
        text: '',
        html: '',
        sent_at: null,
        next_attempt_at: null,
      });
      expect(await pass.run(new Date(Date.now() + 31 * 86_400_000))).toBe(0);
    } finally {
      await off.close();
    }
    expect(await outboxRows()).toMatchObject([{ to: 'jan@example.com', sent_at: null }]);
  });
});
