import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import { organisationSchema, type Organisation, type UpdateOrganisation } from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import type { SettingsOutcome } from './settings.store';

/** The organisation's name and time zone (`/api/v1/organisation`), provided by the organisation's General section. As `SettingsStore`: a change sends the version shown and its answer replaces the organisation; a conflict or a refusal reads it again; nothing is optimistic, no toast, no navigation. Requests run as pending tasks. */
@Injectable()
export class OrganisationStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly answer = signal<Organisation | null>(null);
  private readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly running = signal(false);
  /** Counts loads and answers: only a load asked for after the latest of them is kept. */
  private run = 0;

  readonly state = this.status.asReadonly();
  readonly organisation = this.answer.asReadonly();
  readonly busy = this.running.asReadonly();

  /** Reads the organisation; what is shown stays on screen while it is read again. */
  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get('/organisation', organisationSchema);
      if (run !== this.run) return;
      if (answer.ok) {
        this.answer.set(answer.data);
        this.status.set('ready');
      } else if (!this.answer()) this.status.set('failed');
    });
  }

  /** Changes the name, the time zone or both, with the version shown; one change at a time. */
  change(changes: Omit<UpdateOrganisation, 'version'>): Promise<SettingsOutcome> {
    const shown = this.answer();
    if (!shown || this.running()) return Promise.resolve({ ok: false, reason: 'failed' });
    this.running.set(true);
    return trackPending(this.tasks, async (): Promise<SettingsOutcome> => {
      try {
        const answer = await this.api.patch(
          '/organisation',
          { ...changes, version: shown.version },
          organisationSchema,
        );
        if (answer.ok) {
          this.run++; // a load still on its way is older than this answer
          this.answer.set(answer.data);
          return { ok: true };
        }
        const { status, error } = answer;
        if (status === 422 && error.code === 'validation_failed')
          return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
        if (status === 409 && error.code === 'version_conflict') {
          await this.load();
          return { ok: false, reason: 'conflict' };
        }
        if (status === 403) {
          await this.load();
          return { ok: false, reason: 'forbidden' };
        }
        return { ok: false, reason: 'failed' };
      } finally {
        this.running.set(false);
      }
    });
  }
}
