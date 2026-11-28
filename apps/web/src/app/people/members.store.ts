import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  PROJECT_KEY,
  projectDetailSchema,
  projectMemberListSchema,
  projectMemberSchema,
  userListSchema,
  type ApiError,
  type ProjectDetail,
  type ProjectMember,
  type ProjectRole,
  type UserListItem,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What a change came to (decision 40): `forbidden` the caller may no longer administer it, `unknown` the person cannot be added (disabled meanwhile), `missing` the project is gone or hidden now. */
/** Who adds people to a project: its Admins; on the Ideas board, everyone on it (ideas design, "Permissions and visibility": a Member adds Members, the role choice stays an Admin's). */
export const mayAddTo = (project: Pick<ProjectDetail, 'role' | 'kind'> | null): boolean =>
  project?.role === 'Admin' || (project?.kind === 'ideas' && project.role === 'Member');

export type MemberOutcome =
  { ok: true } | { ok: false; reason: 'forbidden' | 'unknown' | 'missing' | 'failed' };

type State = 'loading' | 'ready' | 'failed' | 'missing';

/** A project's explicit members, the project itself (its name, visibility and the caller's role in it) and, for its Admins, the organisation's people the add picker offers. Provided by the members page; it shows no toast and navigates nowhere (docs/design/design-system.md 7.2). Changes are never optimistic and run one per person at a time. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class MembersStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly answer = signal<{
    project: ProjectDetail;
    members: readonly ProjectMember[];
  } | null>(null);
  private readonly status = signal<State>('loading');
  private readonly everyone = signal<readonly UserListItem[]>([]);
  private readonly everyoneState = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly changing = signal<ReadonlySet<string>>(new Set());
  private key = '';
  /** Counts loads and changes: only an answer asked for after the latest of them is kept. */
  private run = 0;

  readonly state = this.status.asReadonly();
  readonly project = computed(() => this.answer()?.project ?? null);
  readonly members = computed(() => this.answer()?.members ?? []);
  /** Everyone in the organisation, loaded only for a caller who may add people (`GET /users` answers them, decision 20). */
  readonly people = this.everyone.asReadonly();
  /** Whether `people` is the organisation yet: the picker says "could not be loaded" rather than "everyone is a member" when it is not. */
  readonly peopleState = this.everyoneState.asReadonly();
  readonly busy = this.changing.asReadonly();

  /** The project and its members together; the people for the picker after them, when the caller is the project's Admin. A key that cannot exist is missing without a request. Another key drops the project shown at once (nothing can be changed in it while the new one loads); the same key again keeps its rows on screen. The people are the organisation's, the same for every key, so they stay. */
  load(key: string): Promise<void> {
    if (key !== this.key) {
      this.answer.set(null);
      this.status.set('loading');
    }
    this.key = key;
    if (!PROJECT_KEY.test(key)) {
      this.run++;
      this.answer.set(null);
      this.status.set('missing');
      return Promise.resolve();
    }
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const path = `/projects/${encodeURIComponent(key)}`;
      const [project, members] = await Promise.all([
        this.api.get(path, projectDetailSchema),
        this.api.get(`${path}/members`, projectMemberListSchema),
      ]);
      if (run !== this.run) return;
      if (!project.ok || !members.ok) {
        const gone = [project, members].some((answer) => !answer.ok && answer.status === 404);
        this.status.set(gone ? 'missing' : 'failed');
        return;
      }
      this.answer.set({ project: project.data, members: members.data });
      this.status.set('ready');
      if (mayAddTo(project.data)) await this.loadPeople();
    });
  }

  /** The picker's people again (a person could not be added: they may have been disabled). */
  loadPeople(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const people = await this.api.get('/users', userListSchema);
      if (people.ok) this.everyone.set(people.data);
      this.everyoneState.set(people.ok ? 'ready' : 'failed');
    });
  }

  /** Adds the person or changes their role; the answer takes its place in name order. */
  put(userId: string, role: ProjectRole): Promise<MemberOutcome> {
    return this.change(
      userId,
      (path) => this.api.put(path, { role }, projectMemberSchema),
      (members, row) => [...members.filter((each) => each.person.id !== userId), row].sort(byName),
    );
  }

  /** Takes the person's binding away (a 204 also when there was none). */
  remove(userId: string): Promise<MemberOutcome> {
    return this.change(
      userId,
      (path) => this.api.delete(path),
      (members) => members.filter((each) => each.person.id !== userId),
    );
  }

  /** Only on the project shown (`ready`); the answer changes the rows only while that project is still the one shown, so a change sent before the address moved neither lands in nor stales the next project's load. */
  private change<T>(
    userId: string,
    send: (path: string) => Promise<ApiResult<T>>,
    apply: (members: readonly ProjectMember[], answer: T) => readonly ProjectMember[],
  ): Promise<MemberOutcome> {
    if (this.status() !== 'ready' || this.changing().has(userId))
      return Promise.resolve({ ok: false, reason: 'failed' });
    const key = this.key;
    this.mark(userId, true);
    return trackPending(this.tasks, async () => {
      try {
        const answer = await send(
          `/projects/${encodeURIComponent(key)}/members/${encodeURIComponent(userId)}`,
        );
        if (!answer.ok) return { ok: false, reason: reasonOf(answer.status, answer.error) };
        if (key === this.key) this.edit((members) => apply(members, answer.data));
        return { ok: true };
      } finally {
        this.mark(userId, false);
      }
    });
  }

  /** A local change makes a load still on its way stale: its list was asked for before the change landed. */
  private edit(change: (members: readonly ProjectMember[]) => readonly ProjectMember[]): void {
    this.run++;
    const answer = this.answer();
    if (answer) this.answer.set({ ...answer, members: change(answer.members) });
  }

  private mark(userId: string, busy: boolean): void {
    this.changing.update((ids) => {
      const next = new Set(ids);
      if (busy) next.add(userId);
      else next.delete(userId);
      return next;
    });
  }
}

const byName = (a: ProjectMember, b: ProjectMember) =>
  a.person.name.localeCompare(b.person.name) || a.person.id.localeCompare(b.person.id);

function reasonOf(status: number, error: ApiError): Exclude<MemberOutcome, { ok: true }>['reason'] {
  if (status === 403 && error.code === 'forbidden') return 'forbidden';
  if (status === 404) return 'missing';
  // The only field of the body is the role, which the select keeps to the list: a 422 is the person (`userId: unknown`).
  if (status === 422 && error.code === 'validation_failed') return 'unknown';
  return 'failed';
}
