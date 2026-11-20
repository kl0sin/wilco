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
    this.answer.set(await this.client.me());
  }

  async signOut(): Promise<void> {
    await this.client.signOut();
    this.answer.set(null);
    await this.router.navigateByUrl('/sign-in');
  }
}
