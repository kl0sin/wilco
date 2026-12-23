import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import { type ProjectDetail, projectDetailSchema, type Queue, queueSchema } from '@wilco/contracts';
import { ApiClient, type Refusal } from '../api/api-client';
import { trackPending } from '../api/pending';
import type { ToastTone } from '../toasts/toast.service';

/** A project's Customer requests queue (Customer Service design, "The Customer requests queue"): the open live requests in the API's order, for one company or all. Provided by the page. A 404 is the project's Customer Service off, or a project the person cannot see. */
@Injectable()
export class RequestsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly answer = signal<Queue | null>(null);
  private readonly failed = signal<'failed' | 'missing' | null>(null);
  private readonly detail = signal<ProjectDetail | null>(null);
  /** The newest read: an older answer that lands after it is dropped. */
  private asked = 0;
  /** The project the role was read for: a load of the same one (a company change, the reload after Nothing to answer or its Undo) does not read it again (review d4, minor 7). */
  private readFor: string | null = null;

  readonly queue = this.answer.asReadonly();
  /** The project with the reader's role in it (for Nothing to answer); null until read, or when it could not be. */
  readonly project = this.detail.asReadonly();
  readonly state = computed<'loading' | 'ready' | 'failed' | 'missing'>(
    () => this.failed() ?? (this.answer() ? 'ready' : 'loading'),
  );

  load(key: string, company: string | null): Promise<void> {
    const ask = ++this.asked;
    const query = company ? `?company=${encodeURIComponent(company)}` : '';
    const known = this.readFor === key && this.detail() !== null;
    return trackPending(this.tasks, async () => {
      const [answer, project] = await Promise.all([
        this.api.get(`/projects/${encodeURIComponent(key)}/requests${query}`, queueSchema),
        known ? null : this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema),
      ]);
      if (ask !== this.asked) return;
      if (project) {
        this.readFor = key;
        this.detail.set(project.ok ? project.data : null);
      }
      if (answer.ok) {
        this.failed.set(null);
        this.answer.set(answer.data);
      } else this.failed.set(answer.status === 404 ? 'missing' : 'failed');
    });
  }

  /** "Nothing to answer" on a done request whose customer wrote after Done (solved-when-shipped design, decision 3): ends the wait with no mail; null when it was done, else the refusal said in plain words. */
  settle(key: string): Promise<SettleRefusal | null> {
    return this.mark(key, false);
  }

  /** Its Undo: puts the wait back; null when it was done, else the refusal in plain words. */
  unsettle(key: string): Promise<SettleRefusal | null> {
    return this.mark(key, true);
  }

  private mark(key: string, undo: boolean): Promise<SettleRefusal | null> {
    const path = `/issues/${encodeURIComponent(key)}/request/nothing-to-answer`;
    return trackPending(this.tasks, async () => {
      const answer = undo ? await this.api.delete(path) : await this.api.post(path, {}, NOTHING);
      if (answer.ok) return null;
      // A refusal may come from a changed role or an archive: the reload after it reads the project again (CS D2 review, minor 2).
      this.readFor = null;
      return settleRefusal(key, answer.error);
    });
  }
}

const NOTHING = { safeParse: () => ({ success: true as const, data: null }) };

/** A refused Nothing to answer or its Undo: its words and the toast's tone. */
export interface SettleRefusal {
  readonly text: string;
  readonly tone: ToastTone;
}

/** A refused Nothing to answer or its Undo, in plain words: someone may have answered first. An Undo the customer beat to it is good news, said in the plain tone (minors round review, minor 5): the wait is back. */
export function settleRefusal(key: string, refusal: Refusal): SettleRefusal {
  // The customer wrote again since: the wait is back by itself (review d4, minor 6).
  if (refusal.code === 'moved_meanwhile' && typeof refusal['wrote'] === 'string')
    return {
      text: $localize`${refusal['wrote']}:name: wrote again on ${key}:key:; it waits for the team.`,
      tone: 'done',
    };
  return { text: refusalWords(key, refusal), tone: 'failure' };
}

function refusalWords(key: string, refusal: Refusal): string {
  switch (refusal.code) {
    case 'nothing_waits':
      return $localize`Nothing waits on ${key}:key: any more.`;
    case 'moved_meanwhile':
      return $localize`${key}:key: moved meanwhile. The wait was not put back.`;
    case 'not_a_request':
      return $localize`${key}:key: is no longer a customer's request.`;
    case 'forbidden':
      return $localize`You may not change ${key}:key:.`;
    default:
      return refusal.message;
  }
}
