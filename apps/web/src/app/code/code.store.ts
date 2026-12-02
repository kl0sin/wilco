import {
  Injectable,
  PendingTasks,
  computed,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import {
  codeIssueEnvironmentsSchema,
  codeIssueSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  type CodeEnvironmentCreate,
  type CodeEnvironmentPatch,
  type CodeIssue,
  type CodeIssueEnvironments,
  type CodeProject,
  type CodeRelease,
  type CodeReleases,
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

/** A refused command in the settings' words (`SettingsOutcome`). */
function outcomeOf({
  status,
  error,
}: Extract<ApiResult<unknown>, { ok: false }>): Exclude<CodeOutcome, { ok: true }> {
  if (status === 422 && error.code === 'validation_failed')
    return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
  if (status === 409 && error.code === 'version_conflict') return { ok: false, reason: 'conflict' };
  if (status === 409) return { ok: false, reason: 'refused', code: error.code };
  if (status === 403) return { ok: false, reason: 'forbidden' };
  if (status === 404) return { ok: false, reason: 'gone' };
  return { ok: false, reason: 'failed' };
}

/** An answer with the person it was read for: nobody else sees it (as `ProjectsStore`), so a sign-out hides it at once and the next person on the tab reads afresh. */
interface Read<T> {
  personId: string | null;
  value: T | null;
}

/** Code linked to issues (code-and-releases design): a project's code settings (`GET /projects/:key/code`), read once per project when an issue page or Settings › Code opens, so "Copy branch name" writes the clipboard in the click itself; and an issue's code (`GET /issues/:key/code`), read each time its page opens; where an issue's code has landed (`GET /issues/:key/environments`), a project's Releases and a release, and Settings' environments commands (delivery 4). Root-provided, so Settings' answers reach the issue page. `undefined` while not read for the person signed in; `null` when the read was refused or failed (the page then draws no Code section). Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class CodeStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly personId = computed(() => this.session.person()?.id ?? null);
  private readonly projects = signal<ReadonlyMap<string, Read<CodeProject>>>(new Map());
  private readonly issues = signal<ReadonlyMap<string, Read<CodeIssue>>>(new Map());
  private readonly whereabouts = signal<ReadonlyMap<string, Read<CodeIssueEnvironments>>>(
    new Map(),
  );
  private readonly releaseLists = signal<ReadonlyMap<string, Read<CodeReleases>>>(new Map());
  /** Keyed `DSP 2.4`. */
  private readonly releaseOnes = signal<ReadonlyMap<string, Read<CodeRelease>>>(new Map());
  /** Projects asked for, per person. */
  private readonly asked = new Set<string>();

  project(key: string): CodeProject | null | undefined {
    return this.mine(this.projects, key);
  }

  issue(key: string): CodeIssue | null | undefined {
    return this.mine(this.issues, key);
  }

  /** Where the issue's code is (`GET /issues/:key/environments`): the Details row and the hover card. */
  environments(key: string): CodeIssueEnvironments | null | undefined {
    return this.mine(this.whereabouts, key);
  }

  releases(project: string): CodeReleases | null | undefined {
    return this.mine(this.releaseLists, project);
  }

  release(project: string, name: string): CodeRelease | null | undefined {
    return this.mine(this.releaseOnes, `${project} ${name}`);
  }

  /** The issue page reads it each time it opens; a hover card on a list's row once per page (`once`). */
  loadEnvironments(key: string, once = false): Promise<number> {
    if (once && this.environments(key) !== undefined) return Promise.resolve(200);
    return this.read(this.whereabouts, key, () =>
      this.api.get(`/issues/${path(key)}/environments`, codeIssueEnvironmentsSchema),
    );
  }

  /** The answer's status: a page tells a refused read (403, 404: what cannot be read answers as what does not exist) from a failed one. */
  loadReleases(project: string): Promise<number> {
    return this.read(this.releaseLists, project, () =>
      this.api.get(`/projects/${path(project)}/releases`, codeReleasesSchema),
    );
  }

  loadRelease(project: string, name: string): Promise<number> {
    return this.read(this.releaseOnes, `${project} ${name}`, () =>
      this.api.get(`/projects/${path(project)}/releases/${path(name)}`, codeReleaseSchema),
    );
  }

  /** "Draft from the issues" and "Copy as Markdown" without a description: null when it could not be read. */
  async draft(project: string, name: string): Promise<string | null> {
    const answer = await trackPending(this.tasks, () =>
      this.api.get(
        `/projects/${path(project)}/releases/${path(name)}/draft`,
        codeReleaseDraftSchema,
      ),
    );
    return answer.ok ? answer.data.description : null;
  }

  /** "Cut release": the new release once cut (the Releases list read again), else why not. */
  cut(
    project: string,
  ): Promise<{ ok: true; release: CodeRelease } | Exclude<CodeOutcome, { ok: true }>> {
    const personId = this.personId();
    return trackPending(this.tasks, async () => {
      const answer = await this.api.post(
        `/projects/${path(project)}/releases`,
        {},
        codeReleaseSchema,
      );
      void this.loadReleases(project);
      if (!answer.ok) return outcomeOf(answer);
      if (personId === this.personId())
        this.put(this.releaseOnes, `${project} ${answer.data.name}`, {
          personId,
          value: answer.data,
        });
      // A release may hold the project's issues now: an issue's page opened again waits for its fresh read, so its Release row never comes in late.
      this.whereabouts.update(
        (map) =>
          new Map([...map].filter(([key]) => key.slice(0, key.lastIndexOf('-')) !== project)),
      );
      return { ok: true, release: answer.data };
    });
  }

  /** The release's whole description, with the version shown; a stale version reads the release again. */
  saveDescription(project: string, name: string, description: string): Promise<CodeOutcome> {
    const shown = this.release(project, name);
    if (!shown) return Promise.resolve({ ok: false, reason: 'failed' });
    const at = `${project} ${name}`;
    const personId = this.personId();
    return trackPending(this.tasks, async (): Promise<CodeOutcome> => {
      const answer = await this.api.patch(
        `/projects/${path(project)}/releases/${path(name)}`,
        { version: shown.version, description },
        codeReleaseSchema,
      );
      if (answer.ok) {
        if (personId === this.personId())
          this.put(this.releaseOnes, at, { personId, value: answer.data });
        return { ok: true };
      }
      if (answer.status === 409 || answer.status === 404) await this.loadRelease(project, name);
      return outcomeOf(answer);
    });
  }

  /** Settings' environments (project Admin): each answers the project's code settings. */
  addEnvironment(
    key: string,
    environment: Omit<CodeEnvironmentCreate, 'version'>,
  ): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.post(
        `/projects/${path(key)}/environments`,
        { version, ...environment },
        codeProjectSchema,
      ),
    );
  }

  changeEnvironment(
    key: string,
    id: string,
    change: Omit<CodeEnvironmentPatch, 'version'>,
  ): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.patch(
        `/projects/${path(key)}/environments/${id}`,
        { version, ...change },
        codeProjectSchema,
      ),
    );
  }

  removeEnvironment(key: string, id: string): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.delete(`/projects/${path(key)}/environments/${id}`, { version }, codeProjectSchema),
    );
  }

  reorderEnvironments(key: string, ids: readonly string[]): Promise<CodeOutcome> {
    return this.command(key, (version) =>
      this.api.put(
        `/projects/${path(key)}/environments/order`,
        { version, ids },
        codeProjectSchema,
      ),
    );
  }

  /** Once per project and person, unless `again` (Settings reads it fresh for its version). A read that failed is asked again next time. */
  loadProject(key: string, again = false): Promise<number> {
    const asked = `${this.personId()} ${key}`;
    if (!again && (this.asked.has(asked) || this.project(key))) return Promise.resolve(200);
    this.asked.add(asked);
    return this.read(this.projects, key, () =>
      this.api.get(`/projects/${path(key)}/code`, codeProjectSchema).then((answer) => {
        if (!answer.ok) this.asked.delete(asked);
        return answer;
      }),
    );
  }

  /** The issue's code; what was read before stays on screen while it is read again. */
  loadIssue(key: string): Promise<number> {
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
  ): Promise<number> {
    const personId = this.personId();
    return trackPending(this.tasks, async () => {
      const answer = await ask();
      if (personId !== this.personId()) return answer.status;
      const refused = !answer.ok && (answer.status === 403 || answer.status === 404);
      const value = answer.ok ? answer.data : refused ? null : (this.mine(map, key) ?? null);
      this.put(map, key, { personId, value });
      return answer.status;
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
      if ([403, 404, 409].includes(answer.status)) await this.loadProject(key, true);
      return outcomeOf(answer);
    });
  }

  private put<T>(map: WritableSignal<ReadonlyMap<string, T>>, key: string, value: T): void {
    map.update((was) => new Map(was).set(key, value));
  }
}
