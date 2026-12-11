import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  personProjectsSchema,
  type PersonProject,
  userListItemSchema,
  userListSchema,
  type OrganisationRole,
  type UserListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What a change came to: the person as the server has them now, or why not (decision 38, R2 3.12). */
export type PersonOutcome =
  | { ok: true; person: UserListItem }
  | { ok: false; reason: 'last_owner' | 'forbidden' | 'gone' | 'failed' };

/** The organisation's people for the people screen. Provided by the page; it shows no toast and navigates nowhere (docs/design/design-system.md 7.2). Changes are never optimistic: a row keeps what the server last said until the server answers, one request per row at a time while other rows may change meanwhile, and the answer replaces the row. Requests run as pending tasks, so `whenStable()` waits for them. ponytail: the whole list in one request, filtered in the browser (decision 36); about 2,000 people, then a `q` and a cursor on `GET /users`. */
@Injectable()
export class PeopleStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly list = signal<readonly UserListItem[] | null>(null);
  private readonly failed = signal(false);
  private readonly changing = signal<ReadonlySet<string>>(new Set());
  /** Counts loads and changes: only a list asked for after the latest of them is kept. */
  private run = 0;

  readonly people = computed(() => this.list() ?? []);
  readonly state = computed<'loading' | 'ready' | 'failed'>(() =>
    this.failed() ? 'failed' : this.list() ? 'ready' : 'loading',
  );
  /** The ids of the people with a change on its way. */
  readonly busy = this.changing.asReadonly();

  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const answer = await this.api.get('/users', userListSchema);
      if (run !== this.run) return;
      this.failed.set(!answer.ok);
      if (answer.ok) this.list.set(answer.data);
    });
  }

  /** Every project of a person, with their role there, where they were active last first (Owners and Admins only); null when it could not be read. Not kept: it is asked for each time the list opens. */
  readonly projectsOf = (id: string): Promise<readonly PersonProject[] | null> =>
    trackPending(this.tasks, async () => {
      const answer = await this.api.get(`/users/${id}/projects`, personProjectsSchema);
      return answer.ok ? answer.data : null;
    });

  changeRole(id: string, role: OrganisationRole): Promise<PersonOutcome> {
    return this.change(id, () => this.api.patch(`/users/${id}/role`, { role }, userListItemSchema));
  }

  disable(id: string): Promise<PersonOutcome> {
    return this.change(id, () => this.api.post(`/users/${id}/disable`, {}, userListItemSchema));
  }

  enable(id: string): Promise<PersonOutcome> {
    return this.change(id, () => this.api.post(`/users/${id}/enable`, {}, userListItemSchema));
  }

  private change(id: string, send: () => Promise<ApiResult<UserListItem>>): Promise<PersonOutcome> {
    if (this.changing().has(id)) return Promise.resolve({ ok: false, reason: 'failed' });
    this.mark(id, true);
    return trackPending(this.tasks, async () => {
      try {
        const answer = await send();
        if (!answer.ok) return { ok: false, reason: reasonOf(answer.status, answer.error.code) };
        // A load still on its way asked before this change landed.
        this.run++;
        this.list.update((people) =>
          (people ?? []).map((person) => (person.id === id ? answer.data : person)),
        );
        return { ok: true, person: answer.data };
      } finally {
        this.mark(id, false);
      }
    });
  }

  private mark(id: string, busy: boolean): void {
    this.changing.update((ids) => {
      const next = new Set(ids);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}

function reasonOf(status: number, code: string): Exclude<PersonOutcome, { ok: true }>['reason'] {
  if (status === 409 && code === 'last_owner') return 'last_owner';
  if (status === 403 && code === 'forbidden') return 'forbidden';
  if (status === 404) return 'gone';
  return 'failed';
}
