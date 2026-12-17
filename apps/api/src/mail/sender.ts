import { Inject, Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { CONFIG, type Config } from '../config/config.js';

export type Transport = { sendMail(mail: object): Promise<unknown> };

// Hands one mail to the installation's SMTP server (SMTP_URL), From MAIL_FROM: never a team member's address. `log:` and an install without mail have no transport; the outbox then sends nothing.
@Injectable()
export class Sender {
  private transport: Transport | null;
  readonly from: string | null;

  constructor(@Inject(CONFIG) config: Config) {
    this.from = config.mail?.from ?? null;
    this.transport =
      config.mail && config.mail.smtpUrl !== 'log:' ? createTransport(config.mail.smtpUrl) : null;
  }

  // Whether mail only goes to the log (`SMTP_URL=log:`, development and the flows' stack).
  get logOnly(): boolean {
    return this.transport === null;
  }

  // Tests replace the SMTP server.
  useTransport(transport: Transport): void {
    this.transport = transport;
  }

  async send(mail: { to: string; subject: string; text: string; html: string }): Promise<void> {
    if (!this.transport) return;
    await this.transport.sendMail({ from: this.from ?? undefined, ...mail });
  }
}
