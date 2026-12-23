import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  PROJECT_KEY,
  type Visibility,
  configChangePageSchema,
  projectSettingsSchema,
  type ConfigChangePage,
  type ProjectSettings,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What a settings command came to (plan M7 decision 31): `conflict` somebody else changed the settings first (they are read again), `refused` a rule of the server (its code; read again), `invalid` fields that do not fit (not read again: the draft stays as typed), `gone` the status, type or field is gone (read again), or the project is (the page shows missing), `forbidden` the caller may no longer change settings (read again: the controls go), `failed` nothing is known. */
export type SettingsOutcome =
  | { ok: true }
  | { ok: false; reason: 'conflict' | 'gone' | 'forbidden' | 'failed' }
  | { ok: false; reason: 'refused'; code: string; message?: string }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

type State = 'loading' | 'ready' | 'failed' | 'missing';

/** A project's settings (decision 25), provided by the settings shell and injected by its sections. Every command sends the configuration version shown and its answer replaces the settings whole; nothing is optimistic. It shows no toast and navigates nowhere (docs/design/design-system.md 7.2). Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class SettingsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly answer = signal<ProjectSettings | null>(null);
  private readonly status = signal<State>('loading');
  private readonly running = signal<ReadonlySet<string>>(new Set());
  private key = '';
  /** Counts loads and answers: only a load asked for after the latest of them is kept. */
  private run = 0;

  readonly state = this.status.asReadonly();
  readonly settings = this.answer.asReadonly();
  readonly project = computed(() => this.answer()?.project ?? null);
  /** Decision 36: a project Admin (an organisation Owner or Admin reads as one) of a project that is not archived. */
  readonly editable = computed(() => {
    const project = this.project();
    return project?.role === 'Admin' && project.archivedAt === null;
  });
  /** The commands on their way, by key: 'general', 'archive', 'type:<id>', 'types-order', 'add-type', … */
  readonly busy = this.running.asReadonly();
  /** The project as General's draft would show it to others: set by General while it is shown, so the page's aside previews it; null beside every other section. */
  readonly preview = signal<{ name: string; description: string; visibility: Visibility } | null>(
    null,
  );
  /** Set by Settings › Code and environments while its reads are on their way and while it shows its first steps (code settings setup design): the page draws no aside then. */
  readonly asideHidden = signal(false);

  /** A key that cannot exist is missing without a request. Another key drops the settings shown at once; the same key again keeps them on screen while they are read. */
  load(key: string): Promise<void> {
    if (key !== this.key) {
      this.answer.set(null);
      this.status.set('loading');
    }
    this.key = key;
    if (!PROJECT_KEY.test(key)) {
      this.run++;
      this.status.set('missing');
      return Promise.resolve();
    }
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get(
        `/projects/${encodeURIComponent(key)}/settings`,
        projectSettingsSchema,
      );
      if (run !== this.run) return;
      if (answer.ok) {
        this.answer.set(answer.data);
        this.status.set('ready');
        return;
      }
      if (answer.status === 404) {
        this.answer.set(null);
        this.status.set('missing');
      } else if (!this.answer()) this.status.set('failed');
    });
  }

  /** One settings command on the settings shown, with their version; the answer replaces them (decision 25). One command per busy key at a time. */
  send(
    busyKey: string,
    method: 'post' | 'patch' | 'put',
    path: string,
    body: object,
  ): Promise<SettingsOutcome> {
    const shown = this.answer();
    if (this.status() !== 'ready' || !shown || this.running().has(busyKey))
      return Promise.resolve({ ok: false, reason: 'failed' });
    const key = this.key;
    this.mark(busyKey, true);
    return trackPending(this.tasks, async (): Promise<SettingsOutcome> => {
      try {
        const answer = await this.api[method](
          `/projects/${encodeURIComponent(key)}${path}`,
          { ...body, version: shown.project.configVersion },
          projectSettingsSchema,
        );
        if (key !== this.key) return { ok: false, reason: 'failed' };
        if (answer.ok) {
          this.run++; // a load still on its way is older than this answer
          this.answer.set(answer.data);
          return { ok: true };
        }
        const { status, error } = answer;
        if (status === 422 && error.code === 'validation_failed')
          return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
        if (status === 409 && error.code === 'version_conflict') return this.reloaded('conflict');
        if (status === 409) return this.reloaded('refused', error.code, error.message);
        if (status === 403) return this.reloaded('forbidden');
        if (status === 404 && error.code === 'project_not_found') {
          this.run++;
          this.answer.set(null);
          this.status.set('missing');
          return { ok: false, reason: 'gone' };
        }
        if (status === 404) return this.reloaded('gone');
        return { ok: false, reason: 'failed' };
      } finally {
        this.mark(busyKey, false);
      }
    });
  }

  /** One page of the project's changes (decision 27), newest first, from a cursor the last page gave; null when it could not be read. */
  changes(cursor?: string): Promise<ConfigChangePage | null> {
    const key = this.key;
    const query = cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`;
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get(
        `/projects/${encodeURIComponent(key)}/changes${query}`,
        configChangePageSchema,
      );
      return answer.ok && key === this.key ? answer.data : null;
    });
  }

  private async reloaded(
    reason: 'conflict' | 'gone' | 'forbidden' | 'refused',
    code = '',
    message = '',
  ): Promise<SettingsOutcome> {
    await this.load(this.key);
    return reason === 'refused' ? { ok: false, reason, code, message } : { ok: false, reason };
  }

  private mark(busyKey: string, busy: boolean): void {
    this.running.update((keys) => {
      const next = new Set(keys);
      if (busy) next.add(busyKey);
      else next.delete(busyKey);
      return next;
    });
  }
}
