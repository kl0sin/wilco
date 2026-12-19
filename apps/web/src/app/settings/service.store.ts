import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  type PersonRef,
  type ProjectService,
  type UpdateProjectService,
  projectPeopleSchema,
  projectServiceSchema,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ProjectsStore } from '../projects/projects.store';

/** What a change came to: done, or the server's refusal (its code, and the fields it refused). */
export type ServiceOutcome =
  | { ok: true }
  | { ok: false; code: string; status: number; fields: Readonly<Record<string, string>> };

/** A project's Customer Service for its settings section (Customer Service design, "Project › Settings › Customer Service"): read fresh on entering, every change answered with the whole of it. Provided by the section. On a version conflict the settings are read again and the caller keeps its draft. */
@Injectable()
export class ServiceStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly projects = inject(ProjectsStore);
  private readonly answer = signal<ProjectService | null>(null);
  private readonly failed = signal<'failed' | 'missing' | null>(null);
  private readonly team = signal<readonly PersonRef[]>([]);
  private key = '';

  readonly service = this.answer.asReadonly();
  readonly people = this.team.asReadonly();
  readonly state = computed<'loading' | 'ready' | 'failed' | 'missing'>(
    () => this.failed() ?? (this.answer() ? 'ready' : 'loading'),
  );

  private get path(): string {
    return `/projects/${encodeURIComponent(this.key)}/service`;
  }

  load(key: string): Promise<void> {
    this.key = key;
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get(this.path, projectServiceSchema);
      if (answer.ok) {
        this.failed.set(null);
        this.answer.set(answer.data);
      } else this.failed.set(answer.status === 404 ? 'missing' : 'failed');
    });
  }

  /** The people who read the project: whom an Admin may add to "Who hears about requests". */
  loadPeople(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get(
        `/projects/${encodeURIComponent(this.key)}/people`,
        projectPeopleSchema,
      );
      if (answer.ok) this.team.set(answer.data);
    });
  }

  save(body: Omit<UpdateProjectService, 'version'>): Promise<ServiceOutcome> {
    return this.send(() =>
      this.api.patch(this.path, { ...body, version: this.version() }, projectServiceSchema),
    );
  }

  switchOn(defaults: boolean): Promise<ServiceOutcome> {
    return this.send(() =>
      this.api.post(
        `${this.path}/on`,
        { version: this.version(), ...(defaults ? { defaults: true } : {}) },
        projectServiceSchema,
      ),
    );
  }

  switchOff(): Promise<ServiceOutcome> {
    return this.send(() =>
      this.api.post(`${this.path}/off`, { version: this.version() }, projectServiceSchema),
    );
  }

  company(id: string, on: boolean): Promise<ServiceOutcome> {
    const path = `${this.path}/companies/${id}`;
    return this.send(() =>
      on
        ? this.api.put(path, {}, projectServiceSchema)
        : this.api.delete(path, projectServiceSchema),
    );
  }

  watcher(userId: string, on: boolean): Promise<ServiceOutcome> {
    const path = `${this.path}/watchers/${userId}`;
    return this.send(() =>
      on
        ? this.api.put(path, {}, projectServiceSchema)
        : this.api.delete(path, projectServiceSchema),
    );
  }

  private version(): number {
    return this.answer()?.version ?? 1;
  }

  private send(send: () => Promise<ApiResult<ProjectService>>): Promise<ServiceOutcome> {
    return trackPending(this.tasks, async () => {
      const answer = await send();
      if (answer.ok) {
        this.answer.set(answer.data);
        this.projects.markService(this.key, answer.data.enabled);
        return { ok: true };
      }
      // Someone else changed the settings: read them again; the section keeps what was typed.
      if (answer.status === 409 && answer.error.code === 'version_conflict')
        await this.load(this.key);
      return {
        ok: false,
        code: answer.error.code,
        status: answer.status,
        fields: answer.error.fields ?? {},
      };
    });
  }
}
