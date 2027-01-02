import { createHash, randomBytes } from 'node:crypto';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { DB } from '../db/db.types.js';

// What an emailed link's token stands for. `magic-link` is Better Auth's own record (plugins/magic-link), written when someone asks for a link; `invitation` is wilco's, bound to one invitation. Better Auth's check takes only its own, so an invitation's link never opens the portal.
const recordSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('magic-link'), email: z.string() }),
  z.object({ type: z.literal('invitation'), email: z.string(), invitationId: z.string() }),
]);
export type LinkRecord = z.infer<typeof recordSchema>;

// Where a token's record is kept: by its hash, as the magic link plugin does with `storeToken: 'hashed'` (its default hasher), so both kinds are found the same way and no token is ever stored.
export const linkIdentifier = (token: string): string =>
  `magic-link:${createHash('sha256').update(token).digest('base64url')}`;

export function linkRecord(
  stored: { value: string; expiresAt: Date | string } | null | undefined,
): LinkRecord | null {
  if (!stored || new Date(stored.expiresAt).getTime() <= Date.now()) return null;
  try {
    return recordSchema.safeParse(JSON.parse(stored.value)).data ?? null;
  } catch {
    return null;
  }
}

// How long an invitation's link lives.
export const INVITATION_LINK_SECONDS = 7 * 24 * 60 * 60;

// A new invitation's token, stored hashed in the caller's transaction.
export async function invitationToken(
  trx: Kysely<DB>,
  { email, invitationId }: { email: string; invitationId: string },
): Promise<string> {
  const token = randomBytes(24).toString('base64url');
  const record: LinkRecord = { type: 'invitation', email, invitationId };
  await trx
    .insertInto('verification')
    .values({
      identifier: linkIdentifier(token),
      value: JSON.stringify(record),
      expires_at: new Date(Date.now() + INVITATION_LINK_SECONDS * 1000),
    })
    .execute();
  return token;
}
