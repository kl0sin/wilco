import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import { tokenListSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from './session.store';

/** Whether the signed-in person has an assistant connected (a connection that is neither revoked nor ended), for the empty states' "Or ask your assistant" (empty-states prototype, take A): read once per person and app session, the first time a page asks, from the list the Connect page reads. `connected` is null until the answer comes, and stays null when it does not come, so the page shows neither the prompt nor the way to connect; `failed` says it will not come. */
@Injectable({ providedIn: 'root' })
export class AssistantKnown {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  /** `connected` null: the list could not be read. */
  private readonly answer = signal<{ personId: string; connected: boolean | null } | null>(null);
  private asked: string | null = null;
  private readonly mine = computed(() => {
    const answer = this.answer();
    return answer && answer.personId === this.session.person()?.id ? answer : null;
  });
  readonly connected = computed(() => this.mine()?.connected ?? null);
  /** The list was asked for and could not be read: no place is kept for the answer. */
  readonly failed = computed(() => this.mine()?.connected === null);

  /** Asks once for the signed-in person; nothing for nobody. */
  ensure(): void {
    const personId = this.session.person()?.id;
    if (!personId || this.asked === personId) return;
    this.asked = personId;
    void trackPending(this.tasks, async () => {
      const list = await this.api.get('/tokens', tokenListSchema);
      if (!list.ok) return this.answer.set({ personId, connected: null });
      const now = Date.now();
      this.answer.set({
        personId,
        connected: list.data.items.some(
          (token) => token.revokedAt === null && Date.parse(token.expiresAt) > now,
        ),
      });
    });
  }
}
