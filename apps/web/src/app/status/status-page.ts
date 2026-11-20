import { Component, PendingTasks, computed, inject, signal } from '@angular/core';
import type { Readiness } from '@wilco/contracts';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { ReadinessClient } from './readiness.client';

@Component({
  selector: 'app-status-page',
  imports: [Page, PageHeader],
  templateUrl: './status-page.html',
})
export class StatusPage {
  /** undefined while the answer is pending: the page then shows no sentence. */
  private readonly answer = signal<Readiness | null | undefined>(undefined);
  protected readonly state = computed(() => {
    const answer = this.answer();
    if (answer === undefined) return 'pending';
    if (answer === null) return 'unreachable';
    if (answer.status === 'ready') return 'ready';
    // A not-ready answer with the database up is about migrations, even when they are not reported as pending.
    return answer.database === 'down' ? 'database' : 'migrations';
  });

  constructor() {
    const client = inject(ReadinessClient);
    void inject(PendingTasks).run(async () => this.answer.set(await client.get()));
  }
}
