import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  invitationListSchema,
  invitationSchema,
  type CreateInvitation,
  type Invitation,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What an invitation came to: the server's invitation, or why not (sign-in invitations design, "API"). */
export type InviteOutcome =
  | { ok: true; invitation: Invitation }
  | {
      ok: false;
      reason: 'already_invited' | 'already_member' | 'disabled_member' | 'forbidden' | 'failed';
    };
export type CancelOutcome = { ok: true } | { ok: false; reason: 'forbidden' | 'gone' | 'failed' };

const REFUSALS = ['already_invited', 'already_member', 'disabled_member'] as const;

/** The open invitations and the allowed domains, for People (Owners and Admins only). Provided by the page; it shows no toast. As `PeopleStore`: never optimistic, the list changes once the server answers, and requests run as pending tasks so `whenStable()` waits for them. */
@Injectable()
export class InvitationsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly list = signal<{
    invitations: readonly Invitation[];
    domains: readonly string[];
    mail: boolean;
  } | null>(null);
  private readonly failed = signal(false);
  private readonly cancelling = signal<ReadonlySet<string>>(new Set());
  private readonly sending = signal(false);
  private run = 0;

  readonly invitations = computed(() => this.list()?.invitations ?? []);
  readonly domains = computed(() => this.list()?.domains ?? []);
  /** The server mails an invitation (the team signs in with a link by email there). */
  readonly mail = computed(() => this.list()?.mail ?? false);
  readonly state = computed<'loading' | 'ready' | 'failed'>(() =>
    this.failed() ? 'failed' : this.list() ? 'ready' : 'loading',
  );
  /** The invitations a cancel is on its way for. */
  readonly busy = this.cancelling.asReadonly();
  /** An invitation is on its way. */
  readonly inviting = this.sending.asReadonly();

  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get('/invitations', invitationListSchema);
      if (run !== this.run) return;
      this.failed.set(!answer.ok);
      if (answer.ok) this.list.set(answer.data);
    });
  }

  invite(body: CreateInvitation): Promise<InviteOutcome> {
    if (this.sending()) return Promise.resolve({ ok: false, reason: 'failed' });
    this.sending.set(true);
    return trackPending(this.tasks, async () => {
      try {
        const answer = await this.api.post('/invitations', body, invitationSchema);
        if (!answer.ok) {
          const code = answer.error.code;
          const known = REFUSALS.find((refusal) => refusal === code);
          if (answer.status === 409 && known) return { ok: false, reason: known };
          if (answer.status === 403 && code === 'forbidden')
            return { ok: false, reason: 'forbidden' };
          return { ok: false, reason: 'failed' };
        }
        this.run++;
        this.list.update((list) => ({
          invitations: [...(list?.invitations ?? []), answer.data],
          domains: list?.domains ?? [],
          mail: list?.mail ?? false,
        }));
        return { ok: true, invitation: answer.data };
      } finally {
        this.sending.set(false);
      }
    });
  }

  cancel(id: string): Promise<CancelOutcome> {
    if (this.cancelling().has(id)) return Promise.resolve({ ok: false, reason: 'failed' });
    this.mark(id, true);
    return trackPending(this.tasks, async () => {
      try {
        const answer = await this.api.delete(`/invitations/${id}`);
        if (!answer.ok) {
          if (answer.status === 403 && answer.error.code === 'forbidden')
            return { ok: false, reason: 'forbidden' };
          return { ok: false, reason: answer.status === 404 ? 'gone' : 'failed' };
        }
        this.run++;
        this.list.update(
          (list) =>
            list && { ...list, invitations: list.invitations.filter((one) => one.id !== id) },
        );
        return { ok: true };
      } finally {
        this.mark(id, false);
      }
    });
  }

  private mark(id: string, busy: boolean): void {
    this.cancelling.update((ids) => {
      const next = new Set(ids);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
