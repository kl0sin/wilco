import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  projectListSchema,
  projectSchema,
  type CreateProject,
  type Project,
  type ProjectListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';

/** The projects the person can see. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable({ providedIn: 'root' })
export class ProjectsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly list = signal<ProjectListItem[] | null>(null);
  private readonly failure = signal(false);
  /** null until the first answer. */
  readonly projects = this.list.asReadonly();
  readonly failed = this.failure.asReadonly();

  /** Asks every time it is called. */
  load(): Promise<void> {
    return this.pending(async () => {
      const result = await this.api.get('/projects', projectListSchema);
      this.failure.set(!result.ok);
      if (result.ok) this.list.set(result.data);
    });
  }

  /** Loads the list again after a success. */
  create(input: CreateProject): Promise<ApiResult<Project>> {
    return this.pending(async () => {
      const result = await this.api.post('/projects', input, projectSchema);
      if (result.ok) await this.load();
      return result;
    });
  }

  /** `PendingTasks.run` returns nothing, so the caller gets the work's own promise. */
  private pending<T>(work: () => Promise<T>): Promise<T> {
    const done = work();
    this.tasks.run(() => done);
    return done;
  }
}
