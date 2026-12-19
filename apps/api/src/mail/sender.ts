import { Inject, Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { CONFIG, type Config } from '../config/config.js';

export type Transport = { sendMail(mail: object): Promise<unknown> };

// Hands one mail to the installation's SMTP server (SMTP_URL), From MAIL_FROM: never a team member's address. `log:` and an install without mail have no transport; the outbox then sends nothing. Short timeouts, so a server that hangs frees the outbox's connection soon.
@Injectable()
export class Sender {
  private transport: Transport | null;
  readonly from: string | null;
  // Whether mail only goes to the log (`SMTP_URL=log:`, development and the flows' stack).
  logOnly: boolean;

  constructor(@Inject(CONFIG) config: Config) {
    this.from = config.mail?.from ?? null;
    this.logOnly = config.mail?.smtpUrl === 'log:';
    this.transport =
      config.mail && !this.logOnly
        ? createTransport({
            url: config.mail.smtpUrl,
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 30_000,
          })
        : null;
  }

  // Tests replace the SMTP server.
  useTransport(transport: Transport): void {
    this.transport = transport;
    this.logOnly = false;
  }

  async send(mail: { to: string; subject: string; text: string; html: string }): Promise<void> {
    if (!this.transport) return;
    await this.transport.sendMail({ from: this.from ?? undefined, ...mail });
  }
}
