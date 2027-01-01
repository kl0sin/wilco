import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Invitations by mail (design 2027-01-01-wilco-email-sign-in, "Invitations"): the outbox takes a kind of its own, whose link lives longer than a sign-in's.
export function invitationMail(): Migration {
  return {
    async up(db) {
      await sql`alter table mail_outbox drop constraint mail_outbox_kind_check`.execute(db);
      await sql`alter table mail_outbox add constraint mail_outbox_kind_check check (kind in ('sign_in', 'welcome', 'replied', 'solved', 'invitation'))`.execute(
        db,
      );
    },
  };
}
