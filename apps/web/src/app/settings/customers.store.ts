import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  type AddCustomerPerson,
  type CreateCustomerCompany,
  type CustomerCompanyDetail,
  type CustomerCompanyList,
  type CustomerPerson,
  type Project,
  type UpdateCustomerCompany,
  customerCompanyDetailSchema,
  customerCompanyListSchema,
  customerPersonSchema,
  projectListSchema,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';

/** What a change came to: the server's answer, or its refusal code (`failed` when nothing came back) and, for a field it refused, the field's code. */
export type CustomerOutcome<T = null> =
  | { ok: true; data: T }
  | { ok: false; code: string; status: number; fields: Readonly<Record<string, string>> };

/** A refusal of Organisation › Customers in words (Customer Service plan, Task 5), or null when the code has none of its own. */
export function customerRefusal(code: string): string | null {
  switch (code) {
    case 'team_address':
      return $localize`This address belongs to a team member or an open invitation.`;
    case 'customer_elsewhere':
      return $localize`This person is already a customer of another company.`;
    case 'company_exists':
      return $localize`A company of this name is here already.`;
    case 'mail_not_ready':
      return $localize`This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM.`;
    case 'forbidden':
      return $localize`You can no longer do this. Your role may have changed.`;
    case 'not_found':
      return $localize`This company or person is no longer here.`;
    default:
      return null;
  }
}

/** Organisation › Customers for its two pages (Customer Service design, "Who manages what"): the companies, and one company with its people and the projects it may be given. Provided by each page; no toast, no navigation. Never optimistic: a change shows once the server answered it. */
@Injectable()
export class CustomersStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly listed = signal<CustomerCompanyList | null>(null);
  /** The list's read failed: `refused` (403) for a reader who may not see it, a Member (as Organisation › GitHub says it), else `failed`. */
  private readonly listFailed = signal<'failed' | 'refused' | null>(null);
  private readonly shown = signal<CustomerCompanyDetail | null>(null);
  private readonly companyFailed = signal<'failed' | 'missing' | null>(null);
  private readonly delivery = signal<readonly Project[]>([]);

  readonly companies = computed(() => this.listed()?.companies ?? []);
  readonly mail = computed(() => this.listed()?.mail ?? { ready: true, failing: false });
  readonly state = computed<'loading' | 'ready' | 'failed' | 'refused'>(
    () => this.listFailed() ?? (this.listed() ? 'ready' : 'loading'),
  );
  readonly company = this.shown.asReadonly();
  readonly companyState = computed<'loading' | 'ready' | 'failed' | 'missing'>(
    () => this.companyFailed() ?? (this.shown() ? 'ready' : 'loading'),
  );
  /** The live delivery projects the company does not have yet: what "Give access" offers. */
  readonly givable = computed(() => {
    const has = new Set(this.shown()?.projects.map((project) => project.key));
    return this.delivery().filter((project) => !has.has(project.key));
  });

  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const answer = await this.api.get('/customers', customerCompanyListSchema);
      this.listFailed.set(answer.ok ? null : answer.status === 403 ? 'refused' : 'failed');
      if (answer.ok) this.listed.set(answer.data);
    });
  }

  /** The company, and the organisation's projects for "Give access" (`mail` too, for its lines). */
  loadCompany(id: string): Promise<void> {
    return trackPending(this.tasks, async () => {
      const [company, projects] = await Promise.all([
        this.api.get(`/customers/${id}`, customerCompanyDetailSchema),
        this.api.get('/projects', projectListSchema),
        this.listed() ? Promise.resolve() : this.load(),
      ]);
      if (projects.ok)
        this.delivery.set(
          projects.data.filter((project) => project.kind === 'delivery' && !project.archivedAt),
        );
      if (company.ok) {
        this.companyFailed.set(null);
        this.shown.set(company.data);
        // A company a Member may not open reads as one that is not there (review minor 14).
      } else
        this.companyFailed.set(
          company.status === 404 || company.status === 403 ? 'missing' : 'failed',
        );
    });
  }

  create(body: CreateCustomerCompany): Promise<CustomerOutcome<CustomerCompanyDetail>> {
    return this.send(() => this.api.post('/customers', body, customerCompanyDetailSchema));
  }

  update(id: string, body: UpdateCustomerCompany): Promise<CustomerOutcome<CustomerCompanyDetail>> {
    return this.change(() => this.api.patch(`/customers/${id}`, body, customerCompanyDetailSchema));
  }

  archive(id: string): Promise<CustomerOutcome<CustomerCompanyDetail>> {
    return this.change(() =>
      this.api.post(`/customers/${id}/archive`, {}, customerCompanyDetailSchema),
    );
  }

  async addPerson(id: string, body: AddCustomerPerson): Promise<CustomerOutcome<CustomerPerson>> {
    const outcome = await this.send(() =>
      this.api.post(`/customers/${id}/people`, body, customerPersonSchema),
    );
    if (outcome.ok) this.putPerson(outcome.data);
    return outcome;
  }

  async disable(id: string, userId: string): Promise<CustomerOutcome<CustomerPerson>> {
    const outcome = await this.send(() =>
      this.api.post(`/customers/${id}/people/${userId}/disable`, {}, customerPersonSchema),
    );
    if (outcome.ok) this.putPerson(outcome.data);
    return outcome;
  }

  async enable(id: string, userId: string): Promise<CustomerOutcome<CustomerPerson>> {
    const outcome = await this.send(() =>
      this.api.post(`/customers/${id}/people/${userId}/enable`, {}, customerPersonSchema),
    );
    if (outcome.ok) this.putPerson(outcome.data);
    return outcome;
  }

  async remove(id: string, userId: string): Promise<CustomerOutcome> {
    const outcome = await this.send(() => this.api.delete(`/customers/${id}/people/${userId}`));
    if (outcome.ok)
      this.shown.update(
        (company) =>
          company && {
            ...company,
            people: company.people.filter((person) => person.id !== userId),
          },
      );
    return outcome;
  }

  portalEmail(id: string, userId: string): Promise<CustomerOutcome> {
    return this.send(() =>
      this.api.post(`/customers/${id}/people/${userId}/portal-email`, {}, NOTHING),
    );
  }

  /** Gives or takes a project, then reads the company again (the answer has no body). */
  async access(id: string, key: string, on: boolean): Promise<CustomerOutcome> {
    const path = `/customers/${id}/projects/${encodeURIComponent(key)}`;
    const outcome = await this.send(() =>
      on ? this.api.put(path, {}, NOTHING) : this.api.delete(path),
    );
    if (outcome.ok) await this.loadCompany(id);
    return outcome;
  }

  private async change(
    send: () => Promise<ApiResult<CustomerCompanyDetail>>,
  ): Promise<CustomerOutcome<CustomerCompanyDetail>> {
    const outcome = await this.send(send);
    if (outcome.ok)
      // The answer has every person; the list's "a few faces" are read again on the way back.
      this.shown.set(outcome.data);
    return outcome;
  }

  private send<T>(send: () => Promise<ApiResult<T>>): Promise<CustomerOutcome<T>> {
    return trackPending(this.tasks, async () => {
      const answer = await send();
      if (answer.ok) return { ok: true, data: answer.data };
      const fields = answer.error.fields ?? {};
      return { ok: false, code: answer.error.code, status: answer.status, fields };
    });
  }

  private putPerson(person: CustomerPerson): void {
    this.shown.update((company) => {
      if (!company) return company;
      const there = company.people.some((each) => each.id === person.id);
      return {
        ...company,
        people: there
          ? company.people.map((each) => (each.id === person.id ? person : each))
          : [...company.people, person],
      };
    });
  }
}

/** An answer with no body (202, 204). */
const NOTHING = { safeParse: () => ({ success: true as const, data: null }) };
