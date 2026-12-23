import { PendingTasks, computed, inject, signal } from '@angular/core';
import {
  epicListSchema,
  projectLabelsSchema,
  projectPeopleSchema,
  sprintListSchema,
  type EpicRef,
  type ProjectPerson,
  type Sprint,
} from '@wilco/contracts';
import { ApiClient, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What the filter bar's assignee, label, sprint and epic menus choose from (milestone 6 decision 46): the project's people, its labels, its open sprints and its epics (the first 100 of `GET /projects/:key/epics`, with those found by their words when there are more: epics design, page sizes), each read once per project when first asked for, null until then. A failure leaves it null, and the menu says it has nothing to choose from until the next ask. Made in a store's injection context (the issue list's, the board's); `use(key)` points it at another project. */
export class FilterChoices {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly people = signal<readonly ProjectPerson[] | null>(null);
  readonly labels = signal<readonly string[] | null>(null);
  readonly sprints = signal<readonly Sprint[] | null>(null);
  /** The ended sprint the address keeps, read with the open ones by its number: only to name it (the Sprint pill). */
  readonly endedSprints = signal<readonly Pick<Sprint, 'number' | 'name'>[]>([]);
  private readonly firstEpics = signal<readonly EpicRef[] | null>(null);
  private readonly foundEpics = signal<readonly EpicRef[]>([]);
  /** The epics loaded, then those found by words that the first page did not hold. */
  readonly epics = computed(() => {
    const first = this.firstEpics();
    if (first === null) return null;
    const keys = new Set(first.map((epic) => epic.key));
    return [...first, ...this.foundEpics().filter((epic) => !keys.has(epic.key))];
  });
  /** The first page held every epic, so the menu's own search is enough. */
  readonly epicsComplete = signal(true);
  private key = '';
  private asked = { people: false, labels: false, sprints: false, epics: false };
  /** The sprint number the last sprints read asked to name if ended. */
  private endedAsked: string | undefined;
  private searched = '';

  /** Another project forgets the last one's lists. */
  use(key: string): void {
    if (key === this.key) return;
    this.key = key;
    this.people.set(null);
    this.labels.set(null);
    this.sprints.set(null);
    this.endedSprints.set([]);
    this.firstEpics.set(null);
    this.foundEpics.set([]);
    this.epicsComplete.set(true);
    this.searched = '';
    this.asked = { people: false, labels: false, sprints: false, epics: false };
    this.endedAsked = undefined;
  }

  loadPeople(): Promise<void> {
    if (this.asked.people) return Promise.resolve();
    this.asked.people = true;
    // With the disabled people who still hold issues here, so their issues can still be found (flow fixes 2026-12-18).
    return this.once(
      'people?holders=1',
      projectPeopleSchema,
      (data) => this.people.set(data),
      () => {
        this.asked.people = false;
      },
    );
  }

  loadLabels(): Promise<void> {
    if (this.asked.labels) return Promise.resolve();
    this.asked.labels = true;
    return this.once(
      'labels',
      projectLabelsSchema,
      (data) => this.labels.set(data),
      () => {
        this.asked.labels = false;
      },
    );
  }

  /** The open sprints, once per project; `number`, a sprint the address keeps that is not among them, asks again to name it if it has ended (minors round 3: the server names only the ended sprints asked for). Meanwhile the pill reads its number, never "(not found)"; only the answer to the last number asked is kept. */
  loadSprints(number?: string): Promise<void> {
    const open = this.sprints()?.some((sprint) => String(sprint.number) === number) ?? false;
    if (this.asked.sprints && (number === undefined || number === this.endedAsked || open))
      return Promise.resolve();
    this.asked.sprints = true;
    this.endedAsked = number;
    this.sprints.set(null);
    return this.once(
      number === undefined ? 'sprints' : `sprints?ended=${number}`,
      sprintListSchema,
      (data) => {
        if (this.endedAsked !== number) return;
        this.sprints.set(data.sprints);
        this.endedSprints.set(data.ended ?? []);
      },
      () => {
        if (this.endedAsked !== number) return;
        this.asked.sprints = false;
        this.endedAsked = undefined;
      },
    );
  }

  loadEpics(): Promise<void> {
    if (this.asked.epics) return Promise.resolve();
    this.asked.epics = true;
    return this.once(
      'epics?limit=100',
      epicListSchema,
      (data) => {
        this.firstEpics.set(data.items);
        this.epicsComplete.set(data.nextCursor === null);
      },
      () => {
        this.asked.epics = false;
      },
    );
  }

  /** The epics whose title or key match `text`, beyond the first page; only the answer to the last words asked is kept. */
  searchEpics(text: string): Promise<void> {
    this.searched = text;
    const query = new URLSearchParams({ text, limit: '100' });
    return this.once(`epics?${query}`, epicListSchema, (data) => {
      if (this.searched === text) this.foundEpics.set(data.items);
    });
  }

  /** The epics read again (one was deleted or is no longer an epic): the list shown stays until the answer. */
  reloadEpics(): Promise<void> {
    this.asked.epics = false;
    this.foundEpics.set([]);
    return this.loadEpics();
  }

  /** Reads `/projects/<key>/<what>`; an answer for a project left meanwhile is dropped, a failure lets the next ask try again. */
  private once<T>(
    what: string,
    parser: Parser<T>,
    keep: (data: T) => void,
    failed: () => void = () => undefined,
  ): Promise<void> {
    const { key } = this;
    return trackPending(this.tasks, async () => {
      const result = await this.api.get(`/projects/${encodeURIComponent(key)}/${what}`, parser);
      if (this.key !== key) return;
      if (result.ok) keep(result.data);
      else failed();
    });
  }
}
