import { PendingTasks, inject, signal } from '@angular/core';
import { projectLabelsSchema, projectPeopleSchema, type PersonRef } from '@wilco/contracts';
import { ApiClient, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What the filter bar's assignee and label menus choose from (milestone 6 decision 46): the project's people and its labels, each read once per project when first asked for, null until then. A failure leaves it null, and the menu says it has nothing to choose from until the next ask. Made in a store's injection context (the issue list's, the board's); `use(key)` points it at another project. */
export class FilterChoices {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  readonly people = signal<readonly PersonRef[] | null>(null);
  readonly labels = signal<readonly string[] | null>(null);
  private key = '';
  private asked = { people: false, labels: false };

  /** Another project forgets the last one's lists. */
  use(key: string): void {
    if (key === this.key) return;
    this.key = key;
    this.people.set(null);
    this.labels.set(null);
    this.asked = { people: false, labels: false };
  }

  loadPeople(): Promise<void> {
    if (this.asked.people) return Promise.resolve();
    this.asked.people = true;
    return this.once('people', projectPeopleSchema, (data) => this.people.set(data));
  }

  loadLabels(): Promise<void> {
    if (this.asked.labels) return Promise.resolve();
    this.asked.labels = true;
    return this.once('labels', projectLabelsSchema, (data) => this.labels.set(data));
  }

  private once<T>(
    what: 'people' | 'labels',
    parser: Parser<T>,
    keep: (data: T) => void,
  ): Promise<void> {
    const { key } = this;
    return trackPending(this.tasks, async () => {
      const result = await this.api.get(`/projects/${encodeURIComponent(key)}/${what}`, parser);
      if (this.key !== key) return;
      if (result.ok) keep(result.data);
      else this.asked[what] = false;
    });
  }
}
