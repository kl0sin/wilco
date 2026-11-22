import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  customFieldListSchema,
  customFieldSchema,
  type ChangeField,
  type CreateField,
  type CustomField,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What a field command came to (plan M7 Task 22): `conflict` somebody else changed the field first (the list is read again), `forbidden` the caller may no longer define fields, `gone` the field is gone (read again), `invalid` the fields that do not fit (the form stays as typed), `failed` nothing is known. */
export type FieldOutcome =
  | { ok: true; id: string }
  | { ok: false; reason: 'conflict' | 'forbidden' | 'gone' | 'failed' }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

/** The organisation's custom field definitions for `/settings/fields` (decision 19), provided by the page. As `SettingsStore`: never optimistic, one command per field at a time (`busy` by field id, `create` for a new one), the answer replaces the field, and it shows no toast and navigates nowhere (docs/design/design-system.md 7.2). The list keeps the API's order: active fields by position, then retired ones by name. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class FieldsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly list = signal<readonly CustomField[] | null>(null);
  private readonly failedToLoad = signal(false);
  private readonly running = signal<ReadonlySet<string>>(new Set());
  /** Counts loads and answers: only a load asked for after the latest of them is kept. */
  private run = 0;

  readonly fields = computed(() => this.list() ?? []);
  readonly state = computed<'loading' | 'ready' | 'failed'>(() =>
    this.list() ? 'ready' : this.failedToLoad() ? 'failed' : 'loading',
  );
  readonly busy = this.running.asReadonly();

  /** A list it had stays when reading it again fails. */
  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get('/fields', customFieldListSchema);
      if (run !== this.run) return;
      if (answer.ok) this.list.set(answer.data);
      this.failedToLoad.set(!answer.ok);
    });
  }

  create(body: CreateField): Promise<FieldOutcome> {
    return this.command('create', () => this.api.post('/fields', body, customFieldSchema));
  }

  /** Sends the version of the field shown. */
  change(id: string, body: Omit<ChangeField, 'version'>): Promise<FieldOutcome> {
    return this.command(id, (version) =>
      this.api.patch(`/fields/${id}`, { ...body, version }, customFieldSchema),
    );
  }

  retire(id: string): Promise<FieldOutcome> {
    return this.command(id, (version) =>
      this.api.post(`/fields/${id}/retire`, { version }, customFieldSchema),
    );
  }

  /** The answer does not say where the field goes back to among the active ones: the list is read again. */
  restore(id: string): Promise<FieldOutcome> {
    return this.command(
      id,
      (version) => this.api.post(`/fields/${id}/restore`, { version }, customFieldSchema),
      true,
    );
  }

  private command(
    key: string,
    send: (version: number) => Promise<ApiResult<CustomField>>,
    readAgain = false,
  ): Promise<FieldOutcome> {
    const shown = this.fields().find((field) => field.id === key);
    if (this.running().has(key) || (key !== 'create' && !shown))
      return Promise.resolve({ ok: false, reason: 'failed' });
    this.mark(key, true);
    return trackPending(this.tasks, async (): Promise<FieldOutcome> => {
      try {
        const answer = await send(shown?.version ?? 0);
        if (answer.ok) {
          this.run++; // a load still on its way is older than this answer
          this.list.update((fields) => placed(fields ?? [], answer.data));
          if (readAgain) await this.load();
          return { ok: true, id: answer.data.id };
        }
        const { status, error } = answer;
        if (status === 422 && error.code === 'validation_failed')
          return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
        if (status === 403) return { ok: false, reason: 'forbidden' };
        if (status === 409 && error.code === 'version_conflict') {
          await this.load();
          return { ok: false, reason: 'conflict' };
        }
        if (status === 404) {
          await this.load();
          return { ok: false, reason: 'gone' };
        }
        return { ok: false, reason: 'failed' };
      } finally {
        this.mark(key, false);
      }
    });
  }

  private mark(key: string, busy: boolean): void {
    this.running.update((keys) => {
      const next = new Set(keys);
      if (busy) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}

/** The list with the field put where the API would list it: a field that stays active keeps its place (a new one goes after the active ones), a retired one goes among the retired ones by name. */
function placed(fields: readonly CustomField[], field: CustomField): CustomField[] {
  const others = fields.filter((each) => each.id !== field.id);
  const kept = fields.findIndex((each) => each.id === field.id);
  const active = others.filter((each) => each.retiredAt === null);
  const retired = others.filter((each) => each.retiredAt !== null);
  if (field.retiredAt !== null)
    return [
      ...active,
      ...[...retired, field].sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      ),
    ];
  if (kept >= 0 && fields[kept]?.retiredAt === null) {
    const next = [...fields];
    next[kept] = field;
    return next;
  }
  return [...active, field, ...retired];
}
