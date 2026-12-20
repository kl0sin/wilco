import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  CreateCustomerCompany,
  CustomerCompany,
  CustomerCompanyDetail,
} from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { ProjectTile } from '../ui/atoms/project-tile';
import { SearchField } from '../ui/atoms/search-field';
import { LastChangePipe } from '../ui/format/last-change';
import { DialogCard, openDialogCard, type DialogIds } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { PageState } from '../ui/molecules/page-state';
import { Retry } from '../ui/atoms/retry';
import { OrganisationStore } from './organisation.store';
import { nameErrorText } from './refusals';
import { CustomersStore, customerRefusal, type CustomerOutcome } from './customers.store';

/** Whether a company matches what was typed: its name, its domain, or a shown person's name. */
export function companyMatches(company: CustomerCompany, typed: string): boolean {
  const find = typed.trim().toLowerCase();
  return (
    !find ||
    company.name.toLowerCase().includes(find) ||
    (company.domain ?? '').includes(find) ||
    company.people.some((person) => person.name.toLowerCase().includes(find))
  );
}

/** The portal's address on this install, as customers type it. */
export const portalAddress = (origin: string) => `${origin}/support`;

/** Organisation › Customers (Customer Service prototype, screen 6; plan Task 5), for the organisation's Owners and Admins: the lead, the mail lines, "Find a company or a person" over the loaded list, "Add a company", the companies as a table (name and domain or "A person on their own", a few people, the projects as tiles, the last request; archived ones last, marked) and where customers sign in. No count anywhere. Anyone else at its address (a Member: the read answers 403) reads one quiet line, as Organisation › GitHub says it. */
@Component({
  selector: 'app-org-customers-section',
  imports: [
    ButtonDirective,
    Chip,
    CustomerFace,
    Icon,
    LastChangePipe,
    PageState,
    ProjectTile,
    RouterLink,
    SearchField,
  ],
  providers: [CustomersStore, OrganisationStore],
  template: `
    <section aria-labelledby="customers-heading">
      <h2 id="customers-heading" class="wl-heading-section" i18n>Customers</h2>
      <p class="lead" i18n>
        Companies that ask for help in the customer portal. Everyone in a company sees its requests,
        never another company’s. Customers are not people of {{ orgName() }}: they see only the
        portal.
      </p>
      @if (!store.mail().ready) {
        <p class="mail" role="note">
          <app-icon name="warning" [size]="14" /><span i18n
            >This install cannot send email yet. Its administrator sets SMTP_URL and
            MAIL_FROM.</span
          >
        </p>
      } @else if (store.mail().failing) {
        <p class="mail" role="note">
          <app-icon name="warning" [size]="14" /><span i18n>Some emails could not be sent.</span>
        </p>
      }
      @switch (retry.busy() ? 'failed' : store.state()) {
        @case ('refused') {
          <p class="refused" i18n>An organisation Owner or Admin manages customers.</p>
        }
        @case ('failed') {
          <app-page-state
            look="framed"
            kind="failed"
            message="The customers could not be loaded."
            i18n-message
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('loading') {
          <app-page-state kind="loading" message="Loading the customers…" i18n-message>
            <ul class="wl-list">
              @for (row of [1, 2, 3]; track row) {
                <li class="wl-row"><div class="wl-skeleton"></div></li>
              }
            </ul>
          </app-page-state>
        }
        @default {
          <div class="toolbar">
            <app-search-field
              label="Find a company or a person"
              i18n-label
              [value]="find()"
              (valueChange)="find.set($event)"
            />
            <button type="button" appButton="ink" size="md" (click)="add($event)">
              <app-icon name="plus" [size]="14" /><ng-container i18n>Add a company</ng-container>
            </button>
          </div>
          @if (shown().length) {
            <div class="wl-card table">
              <table aria-labelledby="customers-heading">
                <colgroup>
                  <col class="w-name" />
                  <col class="w-people" />
                  <col class="w-projects" />
                  <col class="w-last" />
                </colgroup>
                <thead>
                  <tr>
                    <th i18n>Company</th>
                    <th i18n>People</th>
                    <th i18n>Projects</th>
                    <th i18n>Last request</th>
                  </tr>
                </thead>
                <tbody>
                  @for (company of shown(); track company.id) {
                    <tr [class.archived]="company.archivedAt">
                      <td class="name">
                        <a class="row-link" [routerLink]="['/settings/customers', company.id]">{{
                          company.name
                        }}</a>
                        @if (company.archivedAt) {
                          <app-chip tone="quiet" i18n>Archived</app-chip>
                        }
                        @if (
                          company.domain ?? (company.people.length === 1 ? alone : null);
                          as line
                        ) {
                          <!-- "A person on their own" only for a company of one person (review I7). -->
                          <small>{{ line }}</small>
                        }
                      </td>
                      <td>
                        <span class="label" i18n>People</span>
                        <span class="people">
                          @for (person of company.people.slice(0, 3); track person.id) {
                            <span class="who"
                              ><app-customer-face [name]="person.name" [size]="20" />{{
                                person.name
                              }}</span
                            >
                          }
                          @if (company.people.length > 3) {
                            <span i18n>and others</span>
                          } @else if (!company.people.length) {
                            <span class="quiet" i18n>Nobody yet</span>
                          }
                        </span>
                      </td>
                      <td>
                        <span class="label" i18n>Projects</span>
                        <span class="tiles">
                          @for (project of company.projects; track project.key) {
                            <span class="tile" [title]="project.name"
                              ><app-project-tile
                                [project]="{ id: project.key, key: project.key }"
                                [size]="24"
                              /><span class="tw:sr-only">{{ project.name }}</span></span
                            >
                          } @empty {
                            <span class="quiet" i18n>None yet</span>
                          }
                        </span>
                      </td>
                      <td class="last">
                        <span class="label" i18n>Last request</span>
                        @if (company.lastRequestAt; as at) {
                          <time [attr.datetime]="at">{{ at | lastChange }}</time>
                        } @else {
                          <span class="quiet" i18n>None yet</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else if (store.companies().length) {
            <p class="none" i18n>No company or person matches “{{ find().trim() }}”.</p>
          } @else {
            <p class="none" i18n>No companies yet. Add one, then its people.</p>
          }
          <p class="hint" i18n>
            Customers sign in at <span class="mono">{{ portal }}</span>.
          </p>
        }
      }
    </section>
  `,
  styles: `
    :host {
      --find-width: 360px;
      --stacked-label: 6.5rem;
      display: block;
    }
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    /* A Member's answer, as Organisation › GitHub gives it: one quiet line. */
    .refused {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .mail {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin: 0 0 var(--space-16);
      color: var(--text);
    }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-12);
      margin-block-end: var(--space-16);
    }
    .toolbar app-search-field {
      flex: 0 1 var(--find-width);
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .w-name {
      inline-size: 24%;
    }
    .w-people {
      inline-size: 40%;
    }
    .w-projects {
      inline-size: 20%;
    }
    th {
      block-size: var(--control-xl);
      padding: 0 var(--space-12);
      box-shadow: var(--divider-below);
      text-align: start;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    th:first-child,
    td:first-child {
      padding-inline-start: var(--space-24);
    }
    td {
      padding: var(--space-12);
      vertical-align: middle;
      overflow-wrap: anywhere;
    }
    /* Every row as tall as one with its second line (a domain, "A person on their own"), so the rows are even (design review minor 8); a table row's height is its least. */
    tbody tr {
      position: relative;
      block-size: calc(var(--lh-emphasis) + var(--lh-small) + 2 * var(--space-12));
    }
    tbody tr + tr td {
      box-shadow: var(--divider);
    }
    @media (hover: hover) {
      tbody tr:hover {
        background: var(--hover-veil);
      }
    }
    .name a {
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
      color: var(--text);
      text-decoration: none;
    }
    /* The whole row takes the click and the focus ring; the name is the link's only words. */
    .row-link::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }
    .row-link:focus-visible {
      outline: none;
    }
    tbody tr:has(.row-link:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset-inset);
    }
    .name app-chip {
      margin-inline-start: var(--space-8);
    }
    small {
      display: block;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .archived .name a {
      color: var(--text2);
    }
    .people,
    .tiles {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-12);
    }
    .tiles {
      gap: var(--space-4);
    }
    .tile {
      line-height: 0;
    }
    .who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      white-space: nowrap;
    }
    .last,
    .quiet {
      color: var(--text2);
    }
    .label {
      display: none;
    }
    .none {
      margin: var(--space-24) 0;
      color: var(--text2);
    }
    .hint {
      margin: var(--space-20) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .mono {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      overflow-wrap: anywhere;
    }
    /* Below 760 px of sheet each company is a block: its name, then People, Projects and Last request as label and value lines. */
    @container sheet (width < 760px) {
      /* The headers become each cell's label. */
      thead {
        display: none;
      }
      table,
      tbody,
      tr,
      td {
        display: block;
      }
      tr,
      tbody tr {
        block-size: auto;
        padding: var(--space-14) var(--space-20);
      }
      tbody tr + tr {
        box-shadow: var(--divider);
      }
      tbody tr + tr td {
        box-shadow: none;
      }
      td,
      td:first-child {
        display: grid;
        grid-template-columns: var(--stacked-label) minmax(0, 1fr);
        align-items: center;
        gap: var(--space-12);
        padding: var(--space-4) 0;
      }
      td.name {
        display: block;
        padding-block-end: var(--space-8);
      }
      .label {
        display: block;
        font-size: var(--fs-small);
        color: var(--text3);
      }
    }
  `,
})
export class OrgCustomersSection {
  protected readonly store = inject(CustomersStore);
  private readonly organisation = inject(OrganisationStore);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  protected readonly retry = new Retry();
  protected readonly find = signal('');
  protected readonly alone = $localize`A person on their own`;
  protected readonly portal = portalAddress(inject(DOCUMENT).location.origin);
  protected readonly orgName = computed(
    () => this.organisation.organisation()?.name ?? $localize`the organisation`,
  );
  /** The companies that match, archived ones last (the server's order otherwise). */
  protected readonly shown = computed(() => {
    const found = this.store.companies().filter((company) => companyMatches(company, this.find()));
    return [
      ...found.filter((company) => !company.archivedAt),
      ...found.filter((company) => company.archivedAt),
    ];
  });

  constructor() {
    void this.store.load();
    void this.organisation.load();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  /** "Add a company": the dialog sends; once added, the company's page opens to add its people. */
  protected async add(event: Event): Promise<void> {
    const ref = openDialogCard<CustomerCompanyDetail, AddCompanyData, AddCompanyDialog>(
      this.dialog,
      AddCompanyDialog,
      { submit: (body) => this.store.create(body) },
      event.currentTarget as HTMLElement,
    );
    const added = await new Promise<CustomerCompanyDetail | undefined>((done) =>
      ref.closed.subscribe(done),
    );
    if (added) await this.router.navigate(['/settings/customers', added.id]);
  }
}

interface AddCompanyData {
  submit: (body: CreateCustomerCompany) => Promise<CustomerOutcome<CustomerCompanyDetail>>;
}

/** "Add a company" (prototype screen 6, the add-company dialog): its name, and an optional email domain that tells companies apart and warns when an address from elsewhere is added. Busy while it sends; a refusal is said under its field and what was typed stays. */
@Component({
  selector: 'app-add-company-dialog',
  imports: [ButtonDirective, DialogCard, FormField, InputDirective],
  template: `
    <app-dialog-card heading="Add a company" i18n-heading>
      <ng-container i18n
        >Add its people next. They sign in with a link sent to their address.</ng-container
      >
      <form cardExtra class="fields" novalidate [id]="formId" (submit)="send($event)">
        <app-form-field label="Name" i18n-label [error]="nameError()">
          <input
            appInput
            name="name"
            autocomplete="off"
            maxlength="100"
            data-autofocus
            placeholder="As people say it"
            i18n-placeholder
            [value]="name()"
            (input)="name.set($any($event.target).value)"
          />
        </app-form-field>
        <app-form-field
          label="Email domain"
          i18n-label
          optional
          hint="Tells companies apart, and warns when you add an address from elsewhere."
          i18n-hint
          [error]="domainError()"
        >
          <input
            appInput
            mono
            name="domain"
            autocomplete="off"
            spellcheck="false"
            placeholder="northwind.example"
            i18n-placeholder
            [value]="domain()"
            (input)="domain.set($any($event.target).value)"
          />
        </app-form-field>
      </form>
      <button type="button" cardAction appButton [unavailable]="busy()" (click)="ref.close()" i18n>
        Cancel
      </button>
      <button
        type="submit"
        cardAction
        appButton="ink"
        [attr.form]="formId"
        [busy]="busy()"
        busyLabel="Adding the company…"
        i18n-busyLabel
        i18n
      >
        Add the company
      </button>
    </app-dialog-card>
  `,
  styles: `
    :host {
      display: block;
    }
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      margin-block-start: var(--space-20);
    }
  `,
})
export class AddCompanyDialog {
  protected readonly data = inject<AddCompanyData & DialogIds>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CustomerCompanyDetail>>(DialogRef);
  protected readonly formId = `${this.data.headingId}-form`;
  protected readonly name = signal('');
  protected readonly domain = signal('');
  protected readonly busy = signal(false);
  protected readonly nameError = signal<string | null>(null);
  protected readonly domainError = signal<string | null>(null);

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const name = this.name().trim();
    const domain = this.domain().trim().replace(/^@/, '');
    this.nameError.set(name ? null : $localize`Type the company’s name.`);
    this.domainError.set(
      !domain || /^[^@\s]+\.[^@\s]+$/.test(domain)
        ? null
        : $localize`Type a domain such as northwind.example.`,
    );
    if (this.nameError() || this.domainError()) return;
    this.busy.set(true);
    this.ref.disableClose = true;
    const outcome = await this.data.submit({ name, ...(domain ? { domain } : {}) });
    this.busy.set(false);
    this.ref.disableClose = false;
    if (outcome.ok) {
      this.ref.close(outcome.data);
      return;
    }
    if (outcome.code === 'company_exists')
      this.nameError.set(customerRefusal('company_exists') ?? '');
    else if (outcome.fields['name']) this.nameError.set(nameErrorText(outcome.fields['name']));
    else if (outcome.fields['domain'])
      this.domainError.set($localize`Type a domain such as northwind.example.`);
    else
      this.nameError.set(
        customerRefusal(outcome.code) ?? $localize`The company was not added. Try again.`,
      );
  }
}
