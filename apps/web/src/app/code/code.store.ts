import {
  Injectable,
  PendingTasks,
  computed,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import {
  codeIssueSchema,
  codeProjectSchema,
  type CodeIssue,
  type CodeProject,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';

/** What a code settings command came to, as the settings' other commands say it (`SettingsOutcome`): `invalid` the fields refused (the field keeps what was typed), `refused` a 409 code (`codeRefusalSchema`, or `version_conflict`: the settings were read again), `forbidden`, `gone`, `failed`. */
export type CodeOutcome =
  | { ok: true }
  | { ok: false; reason: 'conflict' | 'gone' | 'forbidden' | 'failed' }
  | { ok: false; reason: 'refused'; code: string }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

const path = (key: string) => encodeURIComponent(key);

/** An answer with the person it was read for: nobody else sees it (as `ProjectsStore`), so a sign-out hides it at once and the next person on the tab reads afresh. */
interface Read<T> {
  personId: string | null;
  value: T | null;
}

/** Code linked to issues (code-and-releases design): a project's code settings (`GET /projects/:key/code`), read once per project when an issue page or Settings › Code opens, so "Copy branch name" writes the clipboard in the click itself; and an issue's code (`GET /issues/:key/code`), read each time its page opens. Root-provided, so Settings' answers reach the issue page. `undefined` while not read for the person signed in; `null` when the read was refused or failed (the page then draws no Code section). Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class CodeStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly personId = computed(() => this.session.person()?.id ?? null);
  private readonly projects = signal<ReadonlyMap<string, Read<CodeProject>>>(new Map());
  private readonly issues = signal<ReadonlyMap<string, Read<CodeIssue>>>(new Map());
  /** Projects asked for, per person. */
  private readonly asked = new Set<string>();

  project(key: string): CodeProject | null | undefined {
    return this.mine(this.projects, key);
  }

  issue(key: string): CodeIssue | null | undefined {
    return this.mine(this.issues, key);
  }

  /** Once per project and person, unless `again` (Settings reads it fresh for its version). A read that failed is asked again next time. */
  loadProject(key: string, again = false): Promise<void> {
    const asked = `${this.personId()} ${key}`;
    if (!again && (this.asked.has(asked) || this.project(key))) return Promise.resolve();
    this.asked.add(asked);
    return this.read(this.projects, key, () =>
      this.api.get(`/projects/${path(key)}/code`, codeProjectSchema).then((answer) => {
        if (!answer.ok) this.asked.delete(asked);
        return answer;
      }),
    );
  }

  /** The issue's code; what was read before stays on screen while it is read again. */
  loadIssue(key: string): Promise<void> {
    return this.read(this.issues, key, () =>
      this.api.get(`/issues/${path(key)}/code`, codeIssueSchema),
    );
  }

  private mine<T>(map: WritableSignal<ReadonlyMap<string, Read<T>>>, key: string) {
    const read = map().get(key);
    return read && read.personId === this.personId() ? read.value : undefined;
  }

  /** An answer for someone who has since signed out is dropped. A refused read (403, 404: the person can no longer read it) puts null in place of what was shown; a failed one (offline, 5xx) keeps it. */
  private read<T>(
    map: WritableSignal<ReadonlyMap<string, Read<T>>>,
    key: string,
    ask: () => Promise<ApiResult<T>>,
  ): Promise<void> {
    const personId = this.personId();
    return trackPending(this.tasks, async () => {
      const answer = await ask();
      if (personId !== this.personId()) return;
      const refused = !answer.ok && (answer.status === 403 || answer.status === 404);
      const value = answer.ok ? answer.data : refused ? null : (this.mine(map, key) ?? null);
      this.put(map, key, { personId, value });
    });
  }

  /** `PATCH /projects/:key/code`: the branch prefix, with the version shown. */
  savePrefix(key: string, branchPrefix: string): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.patch(`/projects/${path(key)}/code`, { version, branchPrefix }, codeProjectSchema),
    );
  }

  /** `PUT /projects/:key/code/repositories`: the whole set of used repositories. */
  saveRepositories(key: string, repositoryIds: readonly string[]): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.put(
        `/projects/${path(key)}/code/repositories`,
        { version, repositoryIds },
        codeProjectSchema,
      ),
    );
  }

  private command(
    key: string,
    send: (version: number) => Promise<ApiResult<CodeProject>>,
  ): Promise<CodeOutcome> {
    const shown = this.project(key);
    if (!shown) return Promise.resolve({ ok: false, reason: 'failed' });
    const personId = this.personId();
    return trackPending(this.tasks, async (): Promise<CodeOutcome> => {
      const answer = await send(shown.version);
      if (answer.ok) {
        if (personId === this.personId())
          this.put(this.projects, key, { personId, value: answer.data });
        return { ok: true };
      }
      const { status, error } = answer;
      if (status === 422 && error.code === 'validation_failed')
        return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
      if (status === 403 || status === 404 || status === 409) await this.loadProject(key, true);
      if (status === 409 && error.code === 'version_conflict')
        return { ok: false, reason: 'conflict' };
      if (status === 409) return { ok: false, reason: 'refused', code: error.code };
      if (status === 403) return { ok: false, reason: 'forbidden' };
      if (status === 404) return { ok: false, reason: 'gone' };
      return { ok: false, reason: 'failed' };
    });
  }

  private put<T>(map: WritableSignal<ReadonlyMap<string, T>>, key: string, value: T): void {
    map.update((was) => new Map(was).set(key, value));
  }
}
