import {
  Injectable,
  PendingTasks,
  computed,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import {
  codeEpicBranchChoicesSchema,
  codeEpicBranchSchema,
  codeGithubHealthSchema,
  codeGithubSchema,
  codeRulesSchema,
  codeRuleTrialsSchema,
  type CodeRuleDraft,
  type CodeRules,
  type CodeRuleTrials,
  codeIssueEnvironmentsSchema,
  codeIssueSchema,
  codeProjectSchema,
  codeReleaseDraftSchema,
  codeReleaseIssuesAnswerSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  codeSuggestionAnsweredSchema,
  type CodeEpicBranch,
  type CodeEpicBranchChoices,
  type CodeEpicBranchSet,
  type CodeEnvironmentCreate,
  type CodeEnvironmentPatch,
  type CodeGithub,
  type CodeGithubHealth,
  type CodeIssue,
  type CodeIssueEnvironments,
  type CodeProject,
  type CodeRelease,
  type CodeReleaseIssues,
  type CodeReleaseIssuesAnswer,
  type CodeReleasePatch,
  type CodeReleasePlan,
  type CodeReleaseShip,
  type CodeReleases,
  type CodeSuggestionAnswer,
  type CodeSuggestionAnswered,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';

/** A release command's answer, or why not (as `CodeOutcome`). */
export type Answered<T> = { ok: true; value: T } | Exclude<CodeOutcome, { ok: true }>;

/** What a code settings command came to, as the settings' other commands say it (`SettingsOutcome`): `invalid` the fields refused (the field keeps what was typed), `refused` a 409 code (`codeRefusalSchema`, or `version_conflict`: the settings were read again), `forbidden`, `gone`, `failed`. */
export type CodeOutcome =
  | { ok: true }
  | { ok: false; reason: 'conflict' | 'gone' | 'forbidden' | 'failed' }
  | { ok: false; reason: 'refused'; code: string }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

const path = (key: string) => encodeURIComponent(key);
/** An answer only its status matters for. */
const IGNORED: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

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
  /** A project's code rules (`GET /projects/:key/code/rules`, code rules design). */
  private readonly ruleLists = signal<ReadonlyMap<string, Read<CodeRules>>>(new Map());
  /** Organisation › GitHub (`GET /code/github`), under the one key `''`. */
  private readonly githubs = signal<ReadonlyMap<string, Read<CodeGithub>>>(new Map());
  /** Organisation › GitHub's health (`GET /code/github/health`), under the one key `''`. */
  private readonly healths = signal<ReadonlyMap<string, Read<CodeGithubHealth>>>(new Map());
  /** An epic's branch (`GET /issues/:key/epic-branch`, epic branch design). */
  private readonly epicBranches = signal<ReadonlyMap<string, Read<CodeEpicBranch>>>(new Map());
  /** Projects asked for, per person. */
  private readonly asked = new Set<string>();
  /** Each project's code command still on its way, answering the version it saved (null when it did not): the next one waits for it (`command`). */
  private readonly queues = new Map<string, Promise<number | null>>();

  project(key: string): CodeProject | null | undefined {
    return this.mine(this.projects, key);
  }

  github(): CodeGithub | null | undefined {
    return this.mine(this.githubs, '');
  }

  /** Organisation › GitHub reads it each time it opens. */
  loadGithub(): Promise<number> {
    return this.read(this.githubs, '', () => this.api.get('/code/github', codeGithubSchema));
  }

  githubHealth(): CodeGithubHealth | null | undefined {
    return this.mine(this.healths, '');
  }

  /** Organisation › GitHub reads the connection's health once the connection answered, each time it opens (GitHub may take seconds to answer it), and again on Try again; never on a timer. A read that failed forgets the health read before, so older deliveries never show as current. */
  loadGithubHealth(): Promise<number> {
    return this.read(
      this.healths,
      '',
      () => this.api.get('/code/github/health', codeGithubHealthSchema),
      true,
    );
  }

  rules(key: string): CodeRules | null | undefined {
    return this.mine(this.ruleLists, key);
  }

  /** Settings › Code and environments reads the rules each time it opens. */
  loadRules(key: string): Promise<number> {
    return this.read(this.ruleLists, key, () =>
      this.api.get(`/projects/${path(key)}/code/rules`, codeRulesSchema),
    );
  }

  /** Adds one rule or several (the ticked suggestions). */
  addRules(key: string, rules: readonly CodeRuleDraft[]): Promise<CodeOutcome> {
    return this.ruleCommand(key, (version) =>
      this.api.post(`/projects/${path(key)}/code/rules`, { version, rules }, codeRulesSchema),
    );
  }

  /** Changes a rule as written, or only its switch. */
  changeRule(
    key: string,
    id: string,
    change: { rule?: CodeRuleDraft; enabled?: boolean },
  ): Promise<CodeOutcome> {
    return this.ruleCommand(key, (version) =>
      this.api.patch(
        `/projects/${path(key)}/code/rules/${path(id)}`,
        { version, ...change },
        codeRulesSchema,
      ),
    );
  }

  removeRule(key: string, id: string): Promise<CodeOutcome> {
    return this.ruleCommand(key, (version) =>
      this.api.delete(
        `/projects/${path(key)}/code/rules/${path(id)}?version=${version}`,
        codeRulesSchema,
      ),
    );
  }

  reorderRules(key: string, ids: readonly string[]): Promise<CodeOutcome> {
    return this.ruleCommand(key, (version) =>
      this.api.put(`/projects/${path(key)}/code/rules/order`, { version, ids }, codeRulesSchema),
    );
  }

  /** "On recent code": a draft tried on what wilco stored; null when the read failed. */
  async previewRule(key: string, rule: CodeRuleDraft): Promise<CodeRuleTrials | null> {
    const answer = await trackPending(this.tasks, () =>
      this.api.post(`/projects/${path(key)}/code/rules/preview`, { rule }, codeRuleTrialsSchema),
    );
    return answer.ok ? answer.data : null;
  }

  /** A rule command with the rules' version (the project's configuration version); the answer is the rules as they are now. A conflict or a refusal reads them again. */
  private ruleCommand(
    key: string,
    send: (version: number) => Promise<ApiResult<CodeRules>>,
  ): Promise<CodeOutcome> {
    const shown = this.rules(key);
    if (!shown) return Promise.resolve({ ok: false, reason: 'failed' });
    const personId = this.personId();
    return trackPending(this.tasks, async (): Promise<CodeOutcome> => {
      const answer = await send(shown.version);
      if (answer.ok) {
        if (personId === this.personId())
          this.put(this.ruleLists, key, { personId, value: answer.data });
        return { ok: true };
      }
      if ([403, 404, 409].includes(answer.status)) await this.loadRules(key);
      return outcomeOf(answer);
    });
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

  /** An epic's branch (epic branch design): what of the epic is in main, in its branch, on its way. `null` when refused (a standard issue, a deleted one, one the person cannot read: 404) or failed. */
  epicBranch(key: string): CodeEpicBranch | null | undefined {
    return this.mine(this.epicBranches, key);
  }

  /** The epic page's Code card and the page `/issues/:key/branch` read it each time they open; the answer's status. */
  loadEpicBranch(key: string): Promise<number> {
    return this.read(this.epicBranches, key, () =>
      this.api.get(`/issues/${path(key)}/epic-branch`, codeEpicBranchSchema),
    );
  }

  /** "Set the epic's branch…": the repositories the project uses, each with its set branch and the branches offered; null when it could not be read. */
  async epicBranchChoices(key: string): Promise<CodeEpicBranchChoices | null> {
    const answer = await trackPending(this.tasks, () =>
      this.api.get(`/issues/${path(key)}/epic-branch/choices`, codeEpicBranchChoicesSchema),
    );
    return answer.ok ? answer.data : null;
  }

  /** Sets the epic's branch in a repository, or clears it (`branch: null`); the answer is the epic's branch as it is now, else why not in the settings' words (`refused` `project_archived` in an archived project). The epic's code is read again before it answers. */
  setEpicBranch(key: string, body: CodeEpicBranchSet): Promise<Answered<CodeEpicBranch>> {
    const personId = this.personId();
    return trackPending(this.tasks, async (): Promise<Answered<CodeEpicBranch>> => {
      const answer = await this.api.put(
        `/issues/${path(key)}/epic-branch`,
        body,
        codeEpicBranchSchema,
      );
      if (!answer.ok) return outcomeOf(answer);
      if (personId === this.personId())
        this.put(this.epicBranches, key, { personId, value: answer.data });
      // The epic's Code card draws its row from the epic's code: read again, so the row is there when the form closes.
      await this.loadIssue(key);
      return { ok: true, value: answer.data };
    });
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

  /** "Plan a later release" (`POST /projects/:key/releases`): the planned release, else why not. */
  plan(project: string, body: CodeReleasePlan): Promise<Answered<CodeRelease>> {
    return this.write(project, () =>
      this.api.post(`/projects/${path(project)}/releases`, body, codeReleaseSchema),
    );
  }

  /** A planned release's name or target, with the version shown (`PATCH`); a rename drops the old address's read. */
  change(
    project: string,
    name: string,
    change: Pick<CodeReleasePatch, 'name' | 'target'>,
  ): Promise<Answered<CodeRelease>> {
    const shown = this.release(project, name);
    if (!shown) return Promise.resolve({ ok: false, reason: 'failed' });
    return this.write(project, async () => {
      const answer = await this.api.patch(
        `/projects/${path(project)}/releases/${path(name)}`,
        { version: shown.version, ...change },
        codeReleaseSchema,
      );
      if (answer.ok && answer.data.name !== name)
        this.releaseOnes.update(
          (map) => new Map([...map].filter(([key]) => key !== `${project} ${name}`)),
        );
      return answer;
    });
  }

  /** Ship (by Done) or Cut (by environments) the next release by its real name, never `next`: a retried click must not ship the one after it. */
  ship(
    project: string,
    name: string,
    unfinished: CodeReleaseShip['unfinished'],
  ): Promise<Answered<CodeRelease>> {
    return this.write(project, () =>
      this.api.post(
        `/projects/${path(project)}/releases/${path(name)}/ship`,
        { unfinished },
        codeReleaseSchema,
      ),
    );
  }

  /** Membership (`PUT /projects/:key/release-issues`): keys or an epic into a planned release, or out of any (`null`). */
  setIssues(project: string, body: CodeReleaseIssues): Promise<Answered<CodeReleaseIssuesAnswer>> {
    return this.write(project, () =>
      this.api.put(
        `/projects/${path(project)}/release-issues`,
        body,
        codeReleaseIssuesAnswerSchema,
      ),
    );
  }

  /** A suggestion's Move or Keep. */
  answer(
    project: string,
    id: string,
    answer: CodeSuggestionAnswer['answer'],
  ): Promise<Answered<CodeSuggestionAnswered>> {
    return this.write(project, () =>
      this.api.post(
        `/projects/${path(project)}/release-suggestions/${id}`,
        { answer },
        codeSuggestionAnsweredSchema,
      ),
    );
  }

  /** Keep's Undo: the suggestion waits again. */
  unanswer(project: string, id: string): Promise<Answered<CodeSuggestionAnswered>> {
    return this.write(project, () =>
      this.api.delete(
        `/projects/${path(project)}/release-suggestions/${id}/answer`,
        codeSuggestionAnsweredSchema,
      ),
    );
  }

  /** Undo of one issue's release change, by the request that wrote it (`POST /projects/:key/undo`, undo design). */
  undo(project: string, key: string, move: string): Promise<Answered<null>> {
    return this.write(project, () =>
      this.api.post(`/projects/${path(project)}/undo`, { key, move }, IGNORED),
    );
  }

  /** A release write, then every read of the project shown (its Releases, its releases, its issues' Details) read again before the write is done, so a page never shows the old membership after the toast. */
  private write<T>(project: string, send: () => Promise<ApiResult<T>>): Promise<Answered<T>> {
    return trackPending(this.tasks, async (): Promise<Answered<T>> => {
      const answer = await send();
      const ofProject = (key: string) => key.slice(0, key.lastIndexOf('-')) === project;
      await Promise.all([
        this.releaseLists().has(project) ? this.loadReleases(project) : null,
        ...[...this.releaseOnes().keys()]
          .filter((key) => key.startsWith(`${project} `))
          .map((key) => this.loadRelease(project, key.slice(project.length + 1))),
        ...[...this.whereabouts().keys()]
          .filter(ofProject)
          .map((key) => this.loadEnvironments(key)),
      ]);
      return answer.ok ? { ok: true, value: answer.data } : outcomeOf(answer);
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
      this.api.delete(
        `/projects/${path(key)}/environments/${id}?version=${version}`,
        codeProjectSchema,
      ),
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

  /** An answer for someone who has since signed out is dropped. A refused read (403, 404: the person can no longer read it) puts null in place of what was shown; a failed one (offline, 5xx) keeps it, unless `forget`. */
  private read<T>(
    map: WritableSignal<ReadonlyMap<string, Read<T>>>,
    key: string,
    ask: () => Promise<ApiResult<T>>,
    forget = false,
  ): Promise<number> {
    const personId = this.personId();
    return trackPending(this.tasks, async () => {
      const answer = await ask();
      if (personId !== this.personId()) return answer.status;
      const refused = !answer.ok && (answer.status === 403 || answer.status === 404);
      const value = answer.ok
        ? answer.data
        : refused || forget
          ? null
          : (this.mine(map, key) ?? null);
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

  /** A project's code commands run one after another: one asked while another is on its way sends the version that one saved (a prefix saved on blur and the repositories' Save in the same click are not each other's conflict), or, when that one did not save, the version shown when it was asked, so a set read again after a refusal is never saved over. */
  private command(
    key: string,
    send: (version: number) => Promise<ApiResult<CodeProject>>,
  ): Promise<CodeOutcome> {
    const shown = this.project(key);
    if (!shown) return Promise.resolve({ ok: false, reason: 'failed' });
    const personId = this.personId();
    const ahead = this.queues.get(key) ?? Promise.resolve(null);
    const done = ahead.then(async (saved): Promise<[CodeOutcome, number | null]> => {
      const answer = await send(saved ?? shown.version);
      if (answer.ok) {
        if (personId === this.personId())
          this.put(this.projects, key, { personId, value: answer.data });
        return [{ ok: true }, answer.data.version];
      }
      if ([403, 404, 409].includes(answer.status)) await this.loadProject(key, true);
      return [outcomeOf(answer), null];
    });
    const tail = done.then(
      ([, saved]) => saved,
      () => null,
    );
    this.queues.set(key, tail);
    void tail.then(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return trackPending(this.tasks, () => done.then(([outcome]) => outcome));
  }

  private put<T>(map: WritableSignal<ReadonlyMap<string, T>>, key: string, value: T): void {
    map.update((was) => new Map(was).set(key, value));
  }
}
