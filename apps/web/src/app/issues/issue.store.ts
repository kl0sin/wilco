import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  historyPageSchema,
  issueSchema,
  placedIssuesSchema,
  projectDetailSchema,
  projectPeopleSchema,
  sprintListSchema,
  type HistoryEntry,
  type Issue,
  type PersonRef,
  type ProjectDetail,
  type SprintList,
  type UpdateIssue,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { orderRefusal } from './placement';
import { mayWork } from '../session/project-role';

type State = 'loading' | 'ready' | 'missing' | 'failed';

/** Why a save was refused. `forbidden`: the caller's role in the project no longer lets them change issues (the project was read again). `archived`: the project was archived meanwhile, so it is read-only (the project was read again, plan M7 decision 17). `dropped`: never sent (queued behind a failure) or answered for an issue no longer shown; it has no sentence. */
export type SaveReason = 'conflict' | 'gone' | 'forbidden' | 'archived' | 'not_saved' | 'dropped';
/** `invalid`: the server refused custom values (plan M7 decisions 21, 22), by field id, each with its code word (`required`, `invalid_value`, or `unknown` when the field is no longer set here: the project and the issue were read again). */
export type SaveOutcome =
  | { ok: true }
  | { ok: false; reason: SaveReason }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

const SAVED: SaveOutcome = { ok: true };
const DROPPED: SaveOutcome = { ok: false, reason: 'dropped' };
/** The refusals after which the issue is read again, so the page shows it as it is now, and what the page is told. */
const RELOAD_ON: Readonly<Record<string, SaveReason>> = {
  version_conflict: 'conflict',
  transition_not_allowed: 'gone',
};

/** One issue with its project and its history; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly issue = signal<Issue | null>(null);
  readonly project = signal<ProjectDetail | null>(null);
  readonly history = signal<HistoryEntry[]>([]);
  readonly historyCursor = signal<string | null>(null);
  /** Who an issue can be assigned to: the project's people, as the server answers them (people who can read it, none disabled). */
  readonly people = signal<PersonRef[]>([]);
  /** The project's open sprints, for the Details rail's Sprint row (plan Task 15): read after the page is shown, and only for a person who may plan; null until then, and for everyone else. */
  readonly sprints = signal<SprintList | null>(null);
  readonly state = signal<State>('loading');
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for an issue no longer shown. */
  private run = 0;
  /** A page of earlier changes is on its way: one at a time, and the page says so. */
  readonly loadingMore = signal(false);
  /** Counts first-page reloads: a page of earlier changes asked before one belongs to a list no longer shown. */
  private historyLoads = 0;
  /** The last issue the server sent: what a failure puts back, and whose version the next change sends. */
  private confirmed: Issue | null = null;
  /** Changes are sent one after another; a failure or a load raises the generation, which drops the ones still waiting. */
  private queue: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private waiting = 0;

  load(key: string): Promise<void> {
    const run = ++this.run;
    this.key = key;
    this.loadingMore.set(false);
    this.generation++;
    this.queue = Promise.resolve();
    this.waiting = 0;
    this.confirmed = null;
    this.issue.set(null);
    this.project.set(null);
    this.history.set([]);
    this.historyCursor.set(null);
    this.people.set([]);
    this.sprints.set(null);
    this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const path = `/issues/${encodeURIComponent(key)}`;
      const issue = await this.api.get(path, issueSchema);
      if (this.run !== run) return;
      if (!issue.ok) {
        if (issue.status === 404) await this.findProjectOf(key, run);
        if (this.run !== run) return;
        this.state.set(issue.status === 404 ? 'missing' : 'failed');
        return;
      }
      const projectPath = `/projects/${encodeURIComponent(issue.data.projectKey)}`;
      const [project, history, people] = await Promise.all([
        this.api.get(projectPath, projectDetailSchema),
        this.api.get(`${path}/history`, historyPageSchema),
        this.api.get(`${projectPath}/people`, projectPeopleSchema),
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !history.ok) {
        this.state.set('failed');
        return;
      }
      this.confirmed = issue.data;
      this.issue.set(issue.data);
      this.project.set(project.data);
      this.history.set(history.data.items);
      this.historyCursor.set(history.data.nextCursor);
      // Without the people the page still works: the assignee menu offers "Unassigned" only.
      this.people.set(people.ok ? people.data : []);
      this.state.set('ready');
      // A Viewer sees the issue's sprint as text and needs no list; without the list the row stays text too.
      if (mayWork(project.data)) await this.readSprints(run);
    });
  }

  private async readSprints(run: number): Promise<void> {
    const key = this.project()?.key;
    if (key === undefined) return;
    const sprints = await this.api.get(
      `/projects/${encodeURIComponent(key)}/sprints`,
      sprintListSchema,
    );
    if (this.run === run && sprints.ok) this.sprints.set(sprints.data);
  }

  /** A missing issue whose key names a project the person sees: the page leads back to that project's issues (issue-c-states frame 04). Any refusal leaves `project` empty, and the page leads to all projects (frame 08). */
  private async findProjectOf(key: string, run: number): Promise<void> {
    const dash = key.lastIndexOf('-');
    if (dash <= 0) return;
    const project = await this.api.get(
      `/projects/${encodeURIComponent(key.slice(0, dash))}`,
      projectDetailSchema,
    );
    if (this.run === run && project.ok) this.project.set(project.data);
  }

  /** Asks once while a page is on its way, so a second press does not repeat entries. True when the page was added, false when it could not be loaded, null when nothing was asked or the answer is for an issue no longer shown. */
  moreHistory(): Promise<boolean | null> {
    const cursor = this.historyCursor();
    if (cursor === null || this.loadingMore()) return Promise.resolve(null);
    const { key, run, historyLoads } = this;
    this.loadingMore.set(true);
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(
          `/issues/${encodeURIComponent(key)}/history?cursor=${encodeURIComponent(cursor)}`,
          historyPageSchema,
        );
        if (this.run !== run || this.historyLoads !== historyLoads) return null;
        if (!page.ok) return false;
        this.history.update((items) => [...items, ...page.data.items]);
        this.historyCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run) this.loadingMore.set(false);
      }
    });
  }

  /** Shows the change at once and saves it after the changes before it, and answers what happened to it. `basedOn`: the version the change was written against when that is older than the issue shown (a description draft kept across a reload), so a change made meanwhile answers as a conflict instead of being overwritten. */
  update(change: Omit<UpdateIssue, 'version'>, basedOn?: number): Promise<SaveOutcome> {
    this.issue.update((issue) => issue && this.applied(issue, change));
    const path = `/issues/${encodeURIComponent(this.key)}`;
    return this.enqueue((version) =>
      this.api.patch(path, { version: basedOn ?? version, ...change }, issueSchema),
    );
  }

  /** A move goes only through the transition route, by the target status's id. */
  move(toStatusId: string, extra: { resolution?: string; note?: string }): Promise<SaveOutcome> {
    const target = this.project()?.statuses.find((status) => status.id === toStatusId);
    this.issue.update((issue) =>
      issue && target ? { ...issue, status: target, resolution: extra.resolution ?? null } : issue,
    );
    const path = `/issues/${encodeURIComponent(this.key)}/transition`;
    return this.enqueue((version) =>
      this.api.post(path, { version, toStatusId, ...extra }, issueSchema),
    );
  }

  /** Puts the issue into an open sprint, or the backlog (null), keeping its place in the order (plan decision 35): shown at once, sent after the changes before it, then its history is read again. A refusal the server explains (a sprint that ended, a done issue, a lost right, an archive) reads the issue and the sprints again. A move needs no version (decision 19). */
  plan(sprint: number | null): Promise<SaveOutcome> {
    const named = this.sprints()?.sprints.find((each) => each.number === sprint);
    const shown = sprint === null ? null : { number: sprint, name: named?.name ?? '' };
    this.issue.update((issue) => issue && { ...issue, sprint: shown });
    const { generation, run } = this;
    this.waiting++;
    const step = this.queue.then(async (): Promise<SaveOutcome> => {
      try {
        if (generation !== this.generation || this.confirmed === null) return DROPPED;
        const projectKey = this.confirmed.projectKey;
        const result = await this.api.post(
          `/projects/${encodeURIComponent(projectKey)}/order`,
          { keys: [this.confirmed.key], sprint },
          placedIssuesSchema,
        );
        if (this.run !== run) return DROPPED;
        if (result.ok) {
          const placed = result.data.issues[0]?.sprint ?? null;
          this.confirmed = { ...this.confirmed, sprint: placed };
          this.issue.update((issue) => issue && { ...issue, sprint: placed });
          await this.reloadHistory(run);
          return SAVED;
        }
        this.generation++;
        const reason = orderRefusal(result);
        if (reason === 'not_saved') {
          this.issue.set(this.confirmed);
          return { ok: false, reason };
        }
        if (reason !== 'gone') await this.reloadProject(run);
        await this.readSprints(run);
        if (!(await this.refresh(run))) {
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
        }
        return { ok: false, reason };
      } finally {
        if (this.run === run) this.waiting--;
      }
    });
    this.queue = step;
    return trackPending(this.tasks, () => step);
  }

  private applied(issue: Issue, change: Omit<UpdateIssue, 'version'>): Issue {
    const { typeId, assigneeId, customValues, ...fields } = change;
    // A key sent as undefined changes nothing, as JSON leaves it out.
    const sent = Object.entries(fields).filter(([, value]) => value !== undefined);
    const next: Issue = { ...issue, ...(Object.fromEntries(sent) as Partial<Issue>) };
    if (typeId !== undefined) {
      next.type = this.project()?.types.find((type) => type.id === typeId) ?? issue.type;
    }
    if (assigneeId !== undefined) {
      next.assignee = this.people().find((candidate) => candidate.id === assigneeId) ?? null;
    }
    if (customValues !== undefined) {
      // A patch of the fields it names: a value sets one, null clears it (decision 21).
      const values = { ...issue.customValues };
      for (const [id, value] of Object.entries(customValues)) {
        if (value === null) delete values[id];
        else values[id] = value;
      }
      next.customValues = values;
    }
    return next;
  }

  private enqueue(send: (version: number) => Promise<ApiResult<Issue>>): Promise<SaveOutcome> {
    const { generation, run } = this;
    this.waiting++;
    const step = this.queue.then(async (): Promise<SaveOutcome> => {
      try {
        if (generation !== this.generation || this.confirmed === null) return DROPPED;
        const result = await send(this.confirmed.version);
        // The page moved to another issue meanwhile: nothing here is about it.
        if (this.run !== run) return DROPPED;
        if (result.ok) {
          this.confirmed = result.data;
          const answer = result.data;
          if (this.waiting === 1) this.issue.set(answer);
          else this.issue.update((issue) => issue && { ...issue, version: answer.version });
          await this.reloadHistory(run);
          return SAVED;
        }
        this.generation++;
        if (result.error.code === 'forbidden' || result.error.code === 'project_archived') {
          // The role was lowered, or the project archived, while the page was open: read the project again, so it takes the controls away.
          await this.reloadProject(run);
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
          return {
            ok: false,
            reason: result.error.code === 'forbidden' ? 'forbidden' : 'archived',
          };
        }
        const refusedValues = customRefusals(result.error);
        if (refusedValues !== null) {
          // A field switched off, retired or no longer for this type: read the project and the issue again, so the rail shows what is set here now.
          if (Object.values(refusedValues).includes('unknown')) {
            await this.reloadProject(run);
            if (await this.refresh(run))
              return { ok: false, reason: 'invalid', fields: refusedValues };
          }
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
          return { ok: false, reason: 'invalid', fields: refusedValues };
        }
        const reason = RELOAD_ON[result.error.code];
        if (reason !== undefined && (await this.refresh(run))) return { ok: false, reason };
        if (this.run !== run) return DROPPED;
        this.issue.set(this.confirmed);
        return { ok: false, reason: 'not_saved' };
      } finally {
        if (this.run === run) this.waiting--;
      }
    });
    this.queue = step;
    return trackPending(this.tasks, () => step);
  }

  /** Reads the issue and its history again without leaving the page, so open editors keep what was typed. True when it did. */
  private async refresh(run: number): Promise<boolean> {
    const path = `/issues/${encodeURIComponent(this.key)}`;
    const issue = await this.api.get(path, issueSchema);
    if (this.run !== run || !issue.ok) return false;
    this.confirmed = issue.data;
    this.issue.set(issue.data);
    await this.reloadHistory(run);
    return this.run === run;
  }

  /** Keeps the project it had when the new answer does not come. */
  private async reloadProject(run: number): Promise<void> {
    const key = this.project()?.key;
    if (key === undefined) return;
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.project.set(project.data);
  }

  private async reloadHistory(run: number): Promise<void> {
    const history = await this.api.get(
      `/issues/${encodeURIComponent(this.key)}/history`,
      historyPageSchema,
    );
    if (this.run !== run || !history.ok) return;
    this.historyLoads++;
    this.history.set(history.data.items);
    this.historyCursor.set(history.data.nextCursor);
  }
}

/** The custom values a 422 refused, by field id (`fields` keys `customValues.<id>`), or null when it refused something else. */
function customRefusals(error: {
  code: string;
  fields?: Readonly<Record<string, string>> | undefined;
}): Record<string, string> | null {
  if (error.code !== 'validation_failed' || !error.fields) return null;
  const refused = Object.entries(error.fields).flatMap(([key, code]) =>
    key.startsWith('customValues.') ? [[key.slice('customValues.'.length), code] as const] : [],
  );
  return refused.length ? Object.fromEntries(refused) : null;
}
