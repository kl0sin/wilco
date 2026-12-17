import { DOCUMENT, Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  portalMeSchema,
  portalProjectListSchema,
  portalRequestListSchema,
  type PortalMe,
  type PortalProject,
  type PortalRequestRow,
} from '@wilco/contracts';
import { trackPending } from '../api/pending';
import { PortalClient } from './portal.client';
import { clearPreview, readPreview } from './preview';

export type PortalState = 'loading' | 'ready' | 'error';

/** What every page of the portal reads (Customer Service plan, Task 1): who is signed in (or whom a preview shows), the products the company may ask about, and its requests, newest activity first. Provided by the portal's shell. Never optimistic: each write's page asks again afterwards. Every request is a pending task, so `whenStable()` waits for it. */
@Injectable()
export class PortalStore {
  private readonly client = inject(PortalClient);
  private readonly tasks = inject(PendingTasks);
  private readonly document = inject(DOCUMENT);
  private readonly answer = signal<PortalMe | null>(null);
  readonly me = this.answer.asReadonly();
  readonly projects = signal<readonly PortalProject[]>([]);
  readonly requests = signal<readonly PortalRequestRow[]>([]);
  /** The next page of requests, while there is one. */
  private readonly next = signal<string | null>(null);
  readonly hasMore = computed(() => this.next() !== null);
  readonly state = signal<PortalState>('loading');
  /** A team member's preview: nothing can be sent. Unknown until the portal has answered, so no write is drawn before. */
  readonly preview = computed(() => this.answer()?.preview ?? null);
  readonly mayWrite = computed(() => this.answer() !== null && this.preview() === null);
  private seq = 0;

  /** Reads the preview from the address the tab opened (or the one kept for it), then the portal. A session that is a customer's own is no preview, whatever the address said. */
  load(): Promise<void> {
    this.client.preview.set(readPreview(this.document.location.href));
    return this.refresh();
  }

  refresh(): Promise<void> {
    const n = ++this.seq;
    return trackPending(this.tasks, async () => {
      const [me, projects, requests] = await Promise.all([
        this.client.get('/me', portalMeSchema),
        this.client.get('/projects', portalProjectListSchema),
        this.client.get('/requests', portalRequestListSchema),
      ]);
      if (n !== this.seq) return;
      if (!me.ok || !projects.ok || !requests.ok) {
        if (this.answer() === null) this.state.set('error');
        return;
      }
      if (me.data.preview === null && this.client.preview() !== null) {
        clearPreview();
        this.client.preview.set(null);
      }
      this.answer.set(me.data);
      this.projects.set(projects.data);
      this.requests.set(requests.data.items);
      this.next.set(requests.data.nextCursor);
      this.state.set('ready');
    });
  }

  /** The next page of requests. */
  more(): Promise<void> {
    const cursor = this.next();
    if (cursor === null) return Promise.resolve();
    const n = this.seq;
    return trackPending(this.tasks, async () => {
      const page = await this.client.get(
        `/requests?cursor=${encodeURIComponent(cursor)}`,
        portalRequestListSchema,
      );
      if (n !== this.seq || !page.ok) return;
      this.requests.update((rows) => [...rows, ...page.data.items]);
      this.next.set(page.data.nextCursor);
    });
  }

  /** "Back to wilco": the tab leaves the preview. */
  leavePreview(): void {
    clearPreview();
    this.client.preview.set(null);
  }
}
