import {
  Injectable,
  PendingTasks,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { wilcoVersionSchema, type WilcoVersion } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from './session.store';

/** The running wilco and the newest release (update notice design, "The web"), for organisation Owners and Admins only: a Member never asks and is shown nothing. Asked once when the app opens for such a person (the sidebar's deferred line injects it), and again by the Settings section; never polled. Only lazy code reaches it (the line comes with `@defer`, the section with its route): it parses with the contracts, which must stay out of the initial bundle. */
@Injectable({ providedIn: 'root' })
export class WilcoVersionStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly answer = signal<WilcoVersion | null>(null);
  private readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  /** Counts loads: only the latest one's answer is kept. */
  private run = 0;
  /** Who it was last asked for. */
  private asked: string | null = null;

  /** The server's own rule (`GET /organisation/version`): an Owner or an Admin of the organisation. */
  readonly allowed = computed(() => {
    const role = this.session.role();
    return role === 'Owner' || role === 'Admin';
  });
  /** The last good answer, while the person may still see it. */
  readonly version = computed(() => (this.allowed() ? this.answer() : null));
  readonly state = this.status.asReadonly();

  constructor() {
    // Once for each person who may see it: the app opened, or another person signed in.
    effect(() => {
      const id = this.allowed() ? (this.session.person()?.id ?? null) : null;
      if (id !== null && id !== this.asked) untracked(() => void this.load());
    });
  }

  /** Reads the version; what is shown stays while it is read again, and a failure keeps it. */
  load(): Promise<void> {
    if (!this.allowed()) return Promise.resolve();
    this.asked = this.session.person()?.id ?? null;
    // A failure of an earlier ask is not this one's: with nothing to show yet, it reads as loading.
    if (!this.answer()) this.status.set('loading');
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get('/organisation/version', wilcoVersionSchema);
      if (run !== this.run) return;
      if (answer.ok) {
        this.answer.set(answer.data);
        this.status.set('ready');
      } else if (!this.answer()) this.status.set('failed');
    });
  }
}
