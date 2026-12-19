import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  projectListSchema,
  projectSchema,
  type CreateProject,
  type Project,
  type ProjectListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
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
  /** The person `ensure` last asked for (undefined: nobody yet). */
  private askedFor: string | null | undefined = undefined;
  /** The load on its way and the person it asks for: `ensure` joins it instead of asking again. */
  private asking: { personId: string | null; done: Promise<void> } | null = null;

  /** Asks every time it is called. */
  load(): Promise<void> {
    const done = this.ask();
    const asking = { personId: this.personId(), done };
    this.asking = asking;
    const over = () => {
      if (this.asking === asking) this.asking = null;
    };
    done.then(over, over);
    return done;
  }

  private ask(): Promise<void> {
    return trackPending(this.tasks, async () => {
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

  /** A project's Customer Service as its settings answered it: the list says so at once, and the sidebar's "Customer requests" with it, without a read (review I6). */
  markService(key: string, on: boolean): void {
    const answer = this.answer();
    const projects = answer.projects;
    if (!projects?.some((project) => project.key === key && !!project.customerService !== on))
      return;
    this.answer.set({
      ...answer,
      projects: projects.map((project) =>
        project.key === key ? { ...project, customerService: on } : project,
      ),
    });
  }

  /** Asks once per person: the top bar's switcher and project nav both need the list, and neither asks a second time. */
  ensure(): Promise<void> {
    const personId = this.personId();
    const onItsWay = this.asking?.personId === personId ? this.asking.done : null;
    if (this.askedFor === personId) return onItsWay ?? Promise.resolve();
    this.askedFor = personId;
    return onItsWay ?? this.load();
  }

  /** Loads the list again after a success. */
  create(input: CreateProject): Promise<ApiResult<Project>> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post('/projects', input, projectSchema);
      if (result.ok) await this.load();
      return result;
    });
  }
}
