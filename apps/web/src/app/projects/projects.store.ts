import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  projectListSchema,
  projectSchema,
  type CreateProject,
  type Project,
  type ProjectListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { SessionStore } from '../session/session.store';

interface Answer {
  /** The person the list was asked for: nobody else sees it, so a sign-out hides it at once. */
  personId: string | null;
  projects: ProjectListItem[] | null;
  failed: boolean;
}

/** The projects the person can see. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable({ providedIn: 'root' })
export class ProjectsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly personId = computed(() => this.session.person()?.id ?? null);
  private readonly answer = signal<Answer>({ personId: null, projects: null, failed: false });
  private readonly mine = computed(() => {
    const answer = this.answer();
    return answer.personId === this.personId() ? answer : null;
  });
  /** null until the first answer. */
  readonly projects = computed(() => this.mine()?.projects ?? null);
  readonly failed = computed(() => this.mine()?.failed ?? false);
  /** Counts loads: only the answer to the latest one is kept, so a slow first load cannot undo a create's. */
  private run = 0;

  /** Asks every time it is called. */
  load(): Promise<void> {
    return this.pending(async () => {
      const run = ++this.run;
      const personId = this.personId();
      const result = await this.api.get('/projects', projectListSchema);
      if (run !== this.run) return;
      const kept = this.answer().personId === personId ? this.answer().projects : null;
      this.answer.set(
        result.ok
          ? { personId, projects: result.data, failed: false }
          : { personId, projects: kept, failed: true },
      );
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
