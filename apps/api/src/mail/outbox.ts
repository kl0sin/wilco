import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { INVITATION_LINK_SECONDS } from '../auth/link-token.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import type { MailText } from './mail-texts.js';
import { Sender } from './sender.js';

export type MailKind = 'sign_in' | 'welcome' | 'replied' | 'solved' | 'invitation';

// What a mail queued deep in a command needs of the settings (a request's reply or solve is queued inside applyTransition, which has no config): whether mail is set up, and the address its links start with. Set once at start. ponytail: one value per process; pass it down if two apps with other addresses ever share one.
export const mailSite = { ready: false, baseUrl: 'http://localhost:3000' };

// How long a sign-in or welcome link lives (the magic link's `expiresIn`); a mail holding an older one is given up, never sent stale.
export const LINK_SECONDS = 15 * 60;
// The mails that hold a live link, and how long it lives: given up once it has expired, and their text not kept once they are sent or given up.
const LINK_MAILS = {
  sign_in: LINK_SECONDS,
  welcome: LINK_SECONDS,
  invitation: INVITATION_LINK_SECONDS,
} satisfies Partial<Record<MailKind, number>>;
// After this many failed sends a mail is given up (`next_attempt_at` null).
const MAX_ATTEMPTS = 8;
const EVERY = 30_000;
// Rows claimed per pass; a pass runs again 30 s later.
const BATCH = 50;

// Queues a mail in the caller's transaction (Customer Service design, "Email"): it stands or falls with what it tells. One row per recipient, so no customer sees another's address.
export async function queueMail(
  trx: Kysely<DB>,
  mail: MailText & { to: string; kind: MailKind; issueId?: string },
): Promise<void> {
  await trx
    .insertInto('mail_outbox')
    .values({
      to: mail.to,
      kind: mail.kind,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      issue_id: mail.issueId ?? null,
    })
    .execute();
}

// How long after its `attempts`-th failure a mail is tried again: 2, 4, 8 … minutes, or never after the last attempt.
export function backoffMinutes(attempts: number): number | null {
  return attempts >= MAX_ATTEMPTS ? null : 2 ** attempts;
}

// What a failure is kept as: its code (an SMTP error's, with the server's answer code), else its first line with every address and link taken out. Never the recipient, nor a link that signs them in.
export function failureOf(error: unknown): string {
  const { code, responseCode, message } = (error ?? {}) as {
    code?: unknown;
    responseCode?: unknown;
    message?: unknown;
  };
  if (typeof code === 'string' && code !== '')
    return typeof responseCode === 'number' ? `${code} ${responseCode}` : code;
  const first = (typeof message === 'string' ? message : String(error)).split('\n')[0] ?? '';
  return (
    first
      .replace(/\bhttps?:\/\/\S+/gi, '<link>')
      .replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+/g, '<address>')
      .slice(0, 200) || 'failed'
  );
}

// Sends what is queued (Customer Service design, "Email": a queued job with retries). Rows are claimed one at a time `for update skip locked` and sent while held, so two API processes never send one row twice. A sign-in, welcome or invitation row loses its text, which holds a live link, once it is sent or given up; sent rows go after 30 days, and rows given up 30 days after they were queued, whether mail is on or off.
@Injectable()
export class MailOutbox implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('MailOutbox');
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private again = false;

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly sender: Sender,
  ) {
    mailSite.ready = config.mail !== undefined;
    mailSite.baseUrl = config.baseUrl;
  }

  onApplicationBootstrap(): void {
    // The tests run a pass themselves, when they mean to. With mail off a pass only removes old mail.
    if (this.config.nodeEnv === 'test') return;
    this.pass();
    this.timer = setInterval(() => this.pass(), EVERY).unref();
  }

  // Sends what was just queued now, not at the next pass: somebody waits for a sign-in link. Behind a pass already sending, one more follows it. Returns at once.
  sendSoon(): void {
    if (this.config.nodeEnv === 'test') return;
    if (this.running) this.again = true;
    else this.pass();
  }

  // A pass still sending (a slow server) is not joined by another, which would hold a second connection.
  private pass(): void {
    if (this.running) return;
    this.running = true;
    void this.run()
      .catch((error: unknown) =>
        this.logger.error({ msg: 'mail pass failed', error: failureOf(error) }),
      )
      .finally(() => {
        this.running = false;
        if (!this.again) return;
        this.again = false;
        this.pass();
      });
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  // One pass: a mail whose link has expired given up, then the mails due by `now` (the database's clock when not given) sent, then old mail removed; answers how many were sent. With mail off, nothing is sent: a reply or a solve waits for mail to be on again.
  async run(now?: Date): Promise<number> {
    const at = now ?? null;
    for (const [kind, seconds] of Object.entries(LINK_MAILS))
      await this.db
        .updateTable('mail_outbox')
        .set({ next_attempt_at: null, text: '', html: '' })
        .where('sent_at', 'is', null)
        .where('next_attempt_at', 'is not', null)
        .where('kind', '=', kind)
        .where(
          'created_at',
          '<=',
          sql<Date>`coalesce(${at}::timestamptz, now()) - make_interval(secs => ${seconds})`,
        )
        .execute();
    if (!this.config.mail) {
      await this.prune(at);
      return 0;
    }
    let sent = 0;
    for (let claimed = 0; claimed < BATCH; claimed++) {
      const outcome = await this.db.transaction().execute(async (trx) => {
        const row = await trx
          .selectFrom('mail_outbox')
          .select(['id', 'to', 'subject', 'text', 'html', 'kind', 'attempts'])
          .where('sent_at', 'is', null)
          .where('next_attempt_at', '<=', sql<Date>`coalesce(${at}::timestamptz, now())`)
          .orderBy('next_attempt_at')
          .limit(1)
          .forUpdate()
          .skipLocked()
          .executeTakeFirst();
        if (!row) return 'none';
        const emptied = row.kind in LINK_MAILS ? { text: '', html: '' } : {};
        try {
          // The whole mail, sign-in link included, so a person on a development stack can read it here. Safe: `log:` is refused unless DEV_SIGN_IN=true (config.ts), so this never runs in production.
          if (this.sender.logOnly)
            this.logger.log({
              msg: 'mail not sent: SMTP_URL is log:',
              kind: row.kind,
              to: row.to,
              subject: row.subject,
              text: row.text,
            });
          else await this.sender.send(row);
        } catch (error) {
          const attempts = row.attempts + 1;
          const failure = failureOf(error);
          // Nobody else tells the person who waits for a link that none came.
          this.logger.warn({ msg: 'mail not sent', kind: row.kind, error: failure });
          const backoff = backoffMinutes(attempts);
          await trx
            .updateTable('mail_outbox')
            .set({
              attempts,
              last_error: failure,
              ...(backoff === null ? emptied : {}),
              next_attempt_at:
                backoff === null
                  ? null
                  : sql<Date>`coalesce(${at}::timestamptz, now()) + make_interval(mins => ${backoff})`,
            })
            .where('id', '=', row.id)
            .execute();
          return 'failed';
        }
        await trx
          .updateTable('mail_outbox')
          .set({
            sent_at: sql<Date>`coalesce(${at}::timestamptz, now())`,
            ...emptied,
          })
          .where('id', '=', row.id)
          .execute();
        return 'sent';
      });
      if (outcome === 'none') break;
      if (outcome === 'sent') sent++;
    }
    await this.prune(at);
    return sent;
  }

  private async prune(at: Date | null): Promise<void> {
    // Sent mail goes after 30 days, and so does mail given up (never sent, not tried again), counted from when it was queued: no recipient's address is kept for good.
    const kept = sql<Date>`coalesce(${at}::timestamptz, now()) - interval '30 days'`;
    await this.db
      .deleteFrom('mail_outbox')
      .where((eb) =>
        eb.or([
          eb('sent_at', '<', kept),
          eb.and([
            eb('sent_at', 'is', null),
            eb('next_attempt_at', 'is', null),
            eb('created_at', '<', kept),
          ]),
        ]),
      )
      .execute();
  }

  // "Some emails could not be sent" (Customer Service design, "Email"): an unsent mail with an error, queued in the last 7 days.
  async failing(): Promise<boolean> {
    const row = await this.db
      .selectFrom('mail_outbox')
      .select('id')
      .where('sent_at', 'is', null)
      .where('last_error', 'is not', null)
      .where('created_at', '>', sql<Date>`now() - interval '7 days'`)
      .limit(1)
      .executeTakeFirst();
    return row !== undefined;
  }
}
