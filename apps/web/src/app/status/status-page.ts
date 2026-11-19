import { Component, PendingTasks, computed, inject, signal } from '@angular/core';
import type { Readiness } from '@wilco/contracts';
import { ReadinessClient } from './readiness.client';

@Component({
  selector: 'app-status-page',
  templateUrl: './status-page.html',
  styles: `
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 34px;
      line-height: 34px;
      font-weight: 800;
    }
    p {
      margin: 0;
      font-size: 16px;
      line-height: 22px;
      color: var(--text2);
    }
  `,
})
export class StatusPage {
  /** undefined while the answer is pending: the page then shows no sentence. */
  private readonly answer = signal<Readiness | null | undefined>(undefined);
  protected readonly state = computed(() => {
    const answer = this.answer();
    if (answer === undefined) return 'pending';
    if (answer === null) return 'unreachable';
    if (answer.status === 'ready') return 'ready';
    if (answer.database === 'down') return 'database';
    if (answer.migrations === 'pending') return 'migrations';
    // Any other not-ready answer (the API sends none today) is treated as the database being out of reach.
    return 'database';
  });

  constructor() {
    const client = inject(ReadinessClient);
    void inject(PendingTasks).run(async () => this.answer.set(await client.get()));
  }
}
