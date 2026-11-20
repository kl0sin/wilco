import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { SessionClient } from './session.client';

export type SessionStatus = 'loading' | 'signedOut' | 'ready' | 'error';

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly client = inject(SessionClient);
  private readonly router = inject(Router);
  /** undefined until the first answer. */
  private readonly answer = signal<Me | null | 'error' | undefined>(undefined);
  private readonly me = computed(() => {
    const answer = this.answer();
    return typeof answer === 'object' ? answer : null;
  });
  private first: Promise<void> | undefined;
  /** Counts refreshes and sign-outs, so that only the answer to the latest one is kept. */
  private seq = 0;

  readonly status = computed<SessionStatus>(() => {
    const answer = this.answer();
    if (answer === undefined) return 'loading';
    if (answer === null) return 'signedOut';
    return answer === 'error' ? 'error' : 'ready';
  });
  readonly person = computed(() => this.me()?.user ?? null);
  readonly role = computed(() => this.me()?.organisationRole ?? null);
  readonly rules = computed(() => this.me()?.rules ?? []);

  /** Asks once; later calls return the same promise. */
  load(): Promise<void> {
    this.first ??= this.refresh();
    return this.first;
  }

  async refresh(): Promise<void> {
    const n = ++this.seq;
    const answer = await this.client.me();
    if (n === this.seq) this.answer.set(answer);
  }

  /** Signs out once the server confirms it; otherwise leaves the person in place and returns false. */
  async signOut(): Promise<boolean> {
    if (!(await this.client.signOut())) return false;
    this.seq++;
    this.answer.set(null);
    await this.router.navigateByUrl('/sign-in');
    return true;
  }
}
