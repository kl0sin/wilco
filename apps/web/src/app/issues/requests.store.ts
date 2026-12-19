import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import { type Queue, queueSchema } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';

/** A project's Customer requests queue (Customer Service design, "The Customer requests queue"): the open live requests in the API's order, for one company or all. Provided by the page. A 404 is the project's Customer Service off, or a project the person cannot see. */
@Injectable()
export class RequestsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly answer = signal<Queue | null>(null);
  private readonly failed = signal<'failed' | 'missing' | null>(null);
  /** The newest read: an older answer that lands after it is dropped. */
  private asked = 0;

  readonly queue = this.answer.asReadonly();
  readonly state = computed<'loading' | 'ready' | 'failed' | 'missing'>(
    () => this.failed() ?? (this.answer() ? 'ready' : 'loading'),
  );

  load(key: string, company: string | null): Promise<void> {
    const ask = ++this.asked;
    const query = company ? `?company=${encodeURIComponent(company)}` : '';
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get(
        `/projects/${encodeURIComponent(key)}/requests${query}`,
        queueSchema,
      );
      if (ask !== this.asked) return;
      if (answer.ok) {
        this.failed.set(null);
        this.answer.set(answer.data);
      } else this.failed.set(answer.status === 404 ? 'missing' : 'failed');
    });
  }
}
