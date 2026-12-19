import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DOCUMENT } from '@angular/common';
import {
  Component,
  ElementRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { CustomerPerson } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { CopyButton } from '../ui/atoms/copy-button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { ProjectTile } from '../ui/atoms/project-tile';
import { Retry } from '../ui/atoms/retry';
import { formatDate } from '../ui/format/date';
import { calendarDays } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Select, type SelectOption } from '../ui/molecules/select';
import { CustomersStore, customerRefusal } from './customers.store';
import { portalAddress } from './org-customers-section';

/** "Signed in today", "Signed in yesterday", "Signed in Tue 15 Dec", or "Never signed in" (prototype screen 6). */
export function signedInWords(iso: string | null, now: Date, locale = 'en-US'): string {
  if (!iso) return $localize`Never signed in`;
  const at = new Date(iso);
  const days = calendarDays(at, now);
  if (days <= 0) return $localize`Signed in today`;
  if (days === 1) return $localize`Signed in yesterday`;
  return $localize`Signed in ${formatDate(at, 'EEE d MMM', locale)}:day:`;
}

/** "Lena P., Marek D. and Ola S.", or the first three "and the others". */
function names(list: readonly string[]): string {
  const three = list.slice(0, 3);
  if (list.length > 3) return $localize`${three.join(', ')}:names: and the others`;
  if (three.length < 2) return three[0] ?? '';
  return $localize`${three.slice(0, -1).join(', ')}:names: and ${three.at(-1)}:last:`;
}

/** Whether an address is outside the company's domain (and looks like an address at all). */
export const outsideDomain = (email: string, domain: string | null) =>
  !!domain && email.includes('@') && !email.trim().toLowerCase().endsWith(`@${domain}`);

/** A company of Organisation › Customers (prototype screen 6, `s=company`; plan Task 5): its name as the page's title with "View as customer" and Archive, its domain and who sees what, its short name for the team's cards, then its People (each with their address, when they last signed in, and Disable, Enable or Remove; "Add a person" by name and address, then "Copy the portal address" and "Email them the portal address") beside its Projects (Remove, which asks first, and "Give access"). Removing, taking a project and archiving each ask first and say what the customer loses. */
@Component({
  selector: 'app-customer-company-page',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Chip,
    CopyButton,
    CustomerFace,
    FormField,
    Icon,
    InputDirective,
    MenuItem,
    MenuPanel,
    Page,
    PageHeader,
    PageState,
    ProjectTile,
    RouterLink,
    Select,
  ],
  providers: [CustomersStore],
  styleUrl: '../people/more-button.css',
  template: `
    <app-page width="settings">
      @switch (retry.busy() ? 'failed' : store.companyState()) {
        @case ('missing') {
          <app-page-state
            kind="missing"
            heading="This company is not here"
            i18n-heading
            message="It may have been taken away, or the address is wrong."
            i18n-message
          >
            <a action appButton routerLink="/settings/customers" i18n>All customers</a>
          </app-page-state>
        }
        @case ('failed') {
          <app-page-state
            kind="failed"
            heading="Customers"
            i18n-heading
            message="The company could not be loaded."
            i18n-message
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('loading') {
          <app-page-state
            kind="loading"
            heading="Customers"
            i18n-heading
            message="Loading the company…"
            i18n-message
          />
        }
        @default {
          @let co = company()!;
          <app-page-header [heading]="co.name">
            <nav crumb class="wl-crumbs" aria-label="Breadcrumb" i18n-aria-label>
              <span i18n>Workspace</span>
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <a routerLink="/settings" i18n>Organisation</a>
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <a routerLink="/settings/customers" i18n>Customers</a>
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <span [attr.aria-current]="'page'">{{ co.name }}</span>
            </nav>
            @if (!co.archivedAt && co.people.length && co.projects.length) {
              <a actions appButton size="md" target="_blank" [href]="'/support?preview=' + co.id"
                ><app-icon name="eye" [size]="16" /><ng-container i18n
                  >View as customer</ng-container
                ></a
              >
            }
            @if (!co.archivedAt) {
              <button
                #archiveButton
                actions
                type="button"
                appButton
                size="md"
                (click)="archive()"
                i18n
              >
                Archive
              </button>
            }
          </app-page-header>
          <p class="lead">
            @if (co.domain) {
              <span class="mono">{{ co.domain }}</span> ·
            }
            @if (co.archivedAt) {
              <ng-container i18n
                >Archived. Its people cannot sign in, and its requests stay with the
                team.</ng-container
              >
            } @else if (co.people.length === 1) {
              <ng-container i18n
                >A company of one: {{ co.people[0]!.name }} sees their own requests.</ng-container
              >
            } @else {
              <ng-container i18n
                >Everyone here sees every request of {{ co.name }} in its projects.</ng-container
              >
            }
          </p>
          @if (!store.mail().ready) {
            <p class="mail" role="note">
              <app-icon name="warning" [size]="14" /><span i18n
                >This install cannot send email yet. Its administrator sets SMTP_URL and
                MAIL_FROM.</span
              >
            </p>
          }
          @if (!co.archivedAt) {
            <form class="short" novalidate (submit)="saveShort($event)">
              <app-form-field
                label="Short name"
                i18n-label
                optional
                hint="Shown on the team’s cards; the name when empty."
                i18n-hint
                [error]="shortError()"
              >
                <input
                  appInput
                  name="shortName"
                  autocomplete="off"
                  maxlength="24"
                  [placeholder]="co.name"
                  [value]="short()"
                  (input)="short.set($any($event.target).value)"
                />
              </app-form-field>
              @if (short().trim() !== (co.shortName ?? '')) {
                <button
                  type="submit"
                  appButton="ink"
                  [busy]="busy() === 'short'"
                  busyLabel="Saving…"
                  i18n-busyLabel
                  i18n
                >
                  Save
                </button>
              }
            </form>
          }
          <div class="halves">
            <section aria-labelledby="people-heading">
              <h2 id="people-heading" class="wl-heading-section" i18n>People</h2>
              <p class="sub" i18n>
                They sign in at <span class="mono">{{ portal }}</span> with a link sent to their
                address.
              </p>
              <div class="wl-card card">
                @if (co.people.length) {
                  <ul class="rows">
                    @for (person of co.people; track person.id) {
                      <li class="row" [class.off]="person.disabledAt">
                        <app-customer-face [name]="person.name" [size]="28" />
                        <span class="words">
                          <b
                            >{{ person.name }}
                            @if (person.disabledAt) {
                              <app-chip tone="quiet" i18n>Disabled</app-chip>
                            }
                          </b>
                          <small class="email">{{ person.email }}</small>
                          <small>{{ seen(person) }}</small>
                        </span>
                        @if (!co.archivedAt) {
                          <span class="more">
                            <button
                              type="button"
                              [cdkMenuTriggerFor]="more"
                              [cdkMenuTriggerData]="{ $implicit: person }"
                              [cdkMenuPosition]="positions"
                              [attr.aria-label]="moreLabel(person.name)"
                              [attr.aria-disabled]="busy() ? 'true' : null"
                            >
                              <app-icon name="more" />
                            </button>
                          </span>
                        }
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="quiet" i18n>
                    Nobody yet. Add the first person; they sign in with a link.
                  </p>
                }
                @if (added(); as person) {
                  <div class="added" role="status">
                    <p i18n>
                      <b>{{ person.name }}</b> is added and can sign in. Tell them where to ask:
                    </p>
                    <div class="acts">
                      <app-copy-button
                        kind="named"
                        size="md"
                        label="Copy the portal address"
                        i18n-label
                        [text]="portal"
                      />
                      <button
                        type="button"
                        appButton
                        size="md"
                        [unavailable]="!store.mail().ready"
                        [busy]="busy() === 'mail'"
                        busyLabel="Sending…"
                        i18n-busyLabel
                        (click)="mail(person)"
                      >
                        <app-icon name="mail" [size]="16" /><ng-container i18n
                          >Email them the portal address</ng-container
                        >
                      </button>
                    </div>
                  </div>
                }
                @if (!co.archivedAt) {
                  <form class="add" novalidate (submit)="addPerson($event)">
                    <h3 class="add-h" i18n>Add a person</h3>
                    <div class="two">
                      <app-form-field #nameField label="Name" i18n-label [error]="nameError()">
                        <input
                          #nameInput
                          appInput
                          name="name"
                          autocomplete="off"
                          maxlength="100"
                          placeholder="As they sign"
                          i18n-placeholder
                          [value]="name()"
                          (input)="name.set($any($event.target).value)"
                        />
                      </app-form-field>
                      <app-form-field
                        label="Email"
                        i18n-label
                        [error]="emailError()"
                        [hint]="emailHint()"
                      >
                        <input
                          #emailInput
                          appInput
                          type="email"
                          name="email"
                          autocomplete="off"
                          spellcheck="false"
                          maxlength="254"
                          [placeholder]="'name@' + (co.domain ?? 'example.com')"
                          [value]="email()"
                          (input)="email.set($any($event.target).value)"
                        />
                      </app-form-field>
                      <button
                        type="submit"
                        appButton="ink"
                        [busy]="busy() === 'add'"
                        busyLabel="Adding…"
                        i18n-busyLabel
                        i18n
                      >
                        Add
                      </button>
                    </div>
                  </form>
                }
              </div>
            </section>
            <section aria-labelledby="projects-heading">
              <h2 id="projects-heading" class="wl-heading-section" i18n>Projects</h2>
              <p class="sub" i18n>
                The products they can ask about. A project needs Customer Service turned on.
              </p>
              <div class="wl-card card">
                @if (co.projects.length) {
                  <ul class="rows">
                    @for (project of co.projects; track project.key) {
                      <li class="row">
                        <app-project-tile
                          [project]="{ id: project.key, key: project.key }"
                          [size]="28"
                        />
                        <span class="words"
                          ><b>{{ project.name }}</b></span
                        >
                        @if (!co.archivedAt) {
                          <button
                            type="button"
                            appButton
                            size="sm"
                            [attr.aria-label]="takeLabel(project.name)"
                            [unavailable]="!!busy()"
                            (click)="take(project, $event)"
                            i18n
                          >
                            Remove
                          </button>
                        }
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="quiet" i18n>
                    No project yet. Until one is given, they see nothing in the portal.
                  </p>
                }
                @if (!co.archivedAt) {
                  @if (givable().length) {
                    <div class="give">
                      <app-form-field label="Give access to a project" i18n-label>
                        <app-select
                          [options]="givable()"
                          [(value)]="giving"
                          placeholder="Choose a project"
                          i18n-placeholder
                        />
                      </app-form-field>
                      <button
                        #giveButton
                        type="button"
                        appButton="ink"
                        [busy]="busy() === 'give'"
                        busyLabel="Giving access…"
                        i18n-busyLabel
                        (click)="give()"
                        i18n
                      >
                        Give access
                      </button>
                    </div>
                  } @else {
                    <p class="quiet" i18n>Every project with Customer Service on is given.</p>
                  }
                }
              </div>
            </section>
          </div>
        }
      }
    </app-page>
    <ng-template #more let-person>
      <div cdkMenu appMenuPanel>
        @if (person.disabledAt) {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            (cdkMenuItemTriggered)="enable(person)"
            i18n
          >
            Enable {{ person.name }}
          </button>
        } @else {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            (cdkMenuItemTriggered)="later(disable, person)"
            i18n
          >
            Disable {{ person.name }}…
          </button>
        }
        <button
          type="button"
          cdkMenuItem
          appMenuItem
          tone="danger"
          (cdkMenuItemTriggered)="later(remove, person)"
          i18n
        >
          Remove from {{ company()?.name }}…
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      /* A button beside a field stands level with the field, under its label. */
      --beside-label: 26px;
      --short-width: 520px;
      display: block;
    }
    .lead {
      margin: calc(var(--space-8) * -1) 0 var(--space-20);
      color: var(--text2);
    }
    .mono {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      color: var(--text);
      overflow-wrap: anywhere;
    }
    .mail {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin: 0 0 var(--space-20);
    }
    .short {
      display: flex;
      align-items: flex-start;
      gap: var(--space-12);
      max-inline-size: var(--short-width);
      margin-block-end: var(--space-28);
    }
    .short app-form-field {
      flex: 1 1 auto;
    }
    .short button {
      margin-block-start: var(--beside-label);
    }
    .halves {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: var(--space-40);
      align-items: start;
    }
    @container sheet (width < 900px) {
      .halves {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-32);
      }
    }
    h2 {
      margin: 0;
    }
    .sub {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    .card {
      padding: var(--space-12) var(--space-28) var(--space-28);
    }
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-14);
      padding: var(--space-14) 0;
    }
    .row + .row {
      box-shadow: var(--divider);
    }
    .words {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .words b {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-8);
      font-weight: var(--fw-strong);
    }
    small {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .email {
      overflow-wrap: anywhere;
    }
    .off .words b {
      color: var(--text2);
    }
    .quiet {
      margin: var(--space-16) 0 0;
      color: var(--text2);
    }
    .added {
      margin-block-start: var(--space-16);
      padding-block-start: var(--space-16);
      box-shadow: var(--divider);
    }
    .added p {
      margin: 0 0 var(--space-12);
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8) var(--space-12);
    }
    .add,
    .give {
      margin-block-start: var(--space-20);
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
    }
    .add-h {
      margin: 0 0 var(--space-12);
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr) auto;
      align-items: start;
      gap: var(--space-12);
    }
    .two button,
    .give button {
      margin-block-start: var(--beside-label);
    }
    .give {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      gap: var(--space-12);
    }
    @container sheet (width < 640px) {
      .card {
        padding: var(--space-8) var(--space-20) var(--space-20);
      }
      .two,
      .give {
        grid-template-columns: minmax(0, 1fr);
      }
      .two button,
      .give button,
      .short button {
        margin-block-start: 0;
        justify-self: start;
      }
      .short {
        flex-direction: column;
      }
      .short app-form-field {
        align-self: stretch;
      }
    }
  `,
})
export class CustomerCompanyPage {
  /** The company's id, from the address. */
  private readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );
  protected readonly store = inject(CustomersStore);
  private readonly confirmer = inject(ConfirmDialog);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly retry = new Retry();
  protected readonly positions = MENU_POSITIONS;
  protected readonly portal = portalAddress(inject(DOCUMENT).location.origin);
  protected readonly company = this.store.company;
  protected readonly busy = signal<'short' | 'add' | 'mail' | 'give' | 'person' | null>(null);
  protected readonly short = signal('');
  protected readonly shortError = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly nameError = signal<string | null>(null);
  protected readonly emailError = signal<string | null>(null);
  /** The person just added, for "Tell them where to ask". */
  protected readonly added = signal<CustomerPerson | null>(null);
  protected readonly giving = signal<string | null>(null);
  protected readonly givable = computed<SelectOption<string>[]>(() =>
    this.store.givable().map((project) => ({ value: project.key, label: project.name })),
  );
  protected readonly emailHint = computed(() =>
    outsideDomain(this.email(), this.company()?.domain ?? null)
      ? $localize`This address is not at ${this.company()?.domain}:domain:. Check it is theirs before you add it.`
      : $localize`After adding, you can send them the portal’s address.`,
  );
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput');
  private readonly archiveButton = viewChild<ElementRef<HTMLElement>>('archiveButton');

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) untracked(() => void this.store.loadCompany(id));
    });
    // The short name as stored, whenever the company is read again.
    effect(() => this.short.set(this.company()?.shortName ?? ''));
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.loadCompany(this.id()));
  }

  protected seen(person: CustomerPerson): string {
    return signedInWords(person.lastSeenAt, this.now(), this.locale);
  }

  protected moreLabel(name: string): string {
    return $localize`More for ${name}:name:`;
  }

  protected takeLabel(project: string): string {
    return $localize`Remove ${project}:project:`;
  }

  protected later(act: (person: CustomerPerson) => unknown, person: CustomerPerson): void {
    queueMicrotask(() => act.call(this, person));
  }

  protected async saveShort(event: Event): Promise<void> {
    event.preventDefault();
    const co = this.company();
    if (!co || this.busy()) return;
    const typed = this.short().trim();
    this.busy.set('short');
    const outcome = await this.store.update(co.id, { shortName: typed || null });
    this.busy.set(null);
    this.shortError.set(
      outcome.ok ? null : this.failed(outcome.code, $localize`Not saved. Try again.`),
    );
    if (outcome.ok) this.toasts.show($localize`The short name is saved.`, 'done');
  }

  protected async addPerson(event: Event): Promise<void> {
    event.preventDefault();
    const co = this.company();
    if (!co || this.busy()) return;
    const name = this.name().trim();
    const email = this.email().trim();
    this.nameError.set(name ? null : $localize`Type their name, as their colleagues know it.`);
    this.emailError.set(
      !email
        ? $localize`Type their email address.`
        : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
          ? null
          : $localize`That does not look like an email address.`,
    );
    if (this.nameError()) return this.nameInput()?.nativeElement.focus();
    if (this.emailError()) return this.emailInput()?.nativeElement.focus();
    this.busy.set('add');
    const outcome = await this.store.addPerson(co.id, { name, email });
    this.busy.set(null);
    if (!outcome.ok) {
      this.emailError.set(
        outcome.fields['email']
          ? $localize`That does not look like an email address.`
          : this.failed(outcome.code, $localize`Not added. Try again.`),
      );
      this.emailInput()?.nativeElement.focus();
      return;
    }
    this.name.set('');
    this.email.set('');
    this.added.set(outcome.data);
  }

  protected async mail(person: CustomerPerson): Promise<void> {
    const co = this.company();
    if (!co || this.busy()) return;
    this.busy.set('mail');
    const outcome = await this.store.portalEmail(co.id, person.id);
    this.busy.set(null);
    this.toasts.show(
      outcome.ok
        ? $localize`Sent to ${person.email}:email:, with the portal’s address and a link to sign in.`
        : this.failed(outcome.code, $localize`The email was not sent. Try again.`),
      outcome.ok ? 'done' : 'failure',
    );
  }

  protected async disable(person: CustomerPerson): Promise<void> {
    const co = this.company();
    if (!co) return;
    const yes = await this.confirmer.confirm({
      heading: $localize`Disable ${person.name}:name:?`,
      body: $localize`${person.name}:name: can no longer sign in or see the company’s requests until you enable them again. What they wrote keeps their name.`,
      action: $localize`Disable`,
      tone: 'danger',
    });
    if (!yes) return;
    await this.personChange(() => this.store.disable(co.id, person.id));
  }

  protected async enable(person: CustomerPerson): Promise<void> {
    const co = this.company();
    if (!co) return;
    await this.personChange(() => this.store.enable(co.id, person.id));
  }

  protected async remove(person: CustomerPerson): Promise<void> {
    const co = this.company();
    if (!co) return;
    const yes = await this.confirmer.confirm({
      heading: $localize`Remove ${person.name}:name: from ${co.name}:company:?`,
      body: $localize`${person.name}:name: can no longer sign in or see the company’s requests. What they wrote keeps their name.`,
      action: $localize`Remove`,
      tone: 'danger',
      returnTo: this.nameInput()?.nativeElement,
    });
    if (!yes) return;
    if (this.added()?.id === person.id) this.added.set(null);
    const done = await this.personChange(() => this.store.remove(co.id, person.id));
    if (done) this.toasts.show($localize`${person.name}:name: is removed.`, 'done');
  }

  protected async give(): Promise<void> {
    const co = this.company();
    const key = this.giving();
    if (!co || !key || this.busy()) return;
    const project = this.store.givable().find((each) => each.key === key);
    this.busy.set('give');
    const outcome = await this.store.access(co.id, key, true);
    this.busy.set(null);
    this.giving.set(null);
    this.toasts.show(
      outcome.ok
        ? $localize`${co.name}:company: sees ${project?.name}:project: now.`
        : this.failed(outcome.code, $localize`Access was not given. Try again.`),
      outcome.ok ? 'done' : 'failure',
    );
  }

  protected async take(project: { key: string; name: string }, event: Event): Promise<void> {
    const co = this.company();
    if (!co || this.busy()) return;
    const yes = await this.confirmer.confirm({
      heading: $localize`Take ${project.name}:project: from ${co.name}:company:?`,
      body: $localize`Everyone at ${co.name}:company: stops seeing ${project.name}:project: and its requests at once. The issues stay in ${project.name}:project:.`,
      action: $localize`Take it away`,
      tone: 'danger',
      returnTo: event.currentTarget as HTMLElement,
    });
    if (!yes) return;
    this.busy.set('give');
    const outcome = await this.store.access(co.id, project.key, false);
    this.busy.set(null);
    this.toasts.show(
      outcome.ok
        ? $localize`${co.name}:company: no longer sees ${project.name}:project:.`
        : this.failed(outcome.code, $localize`Access was not taken. Try again.`),
      outcome.ok ? 'done' : 'failure',
    );
  }

  protected async archive(): Promise<void> {
    const co = this.company();
    if (!co || this.busy()) return;
    const who = co.people.length
      ? $localize`${names(co.people.map((person) => person.name))}:people: can no longer sign in`
      : $localize`Nobody of it can sign in`;
    const what = co.projects.length
      ? names(co.projects.map((project) => project.name))
      : $localize`its projects`;
    const yes = await this.confirmer.confirm({
      heading: $localize`Archive ${co.name}:company:?`,
      body: $localize`${who}:who:, and the company loses ${what}:projects: in the portal. Their requests stay with the team.`,
      action: $localize`Archive the company`,
      tone: 'danger',
      returnTo: this.archiveButton()?.nativeElement,
    });
    if (!yes) return;
    const outcome = await this.store.archive(co.id);
    if (outcome.ok) {
      this.toasts.show($localize`${co.name}:company: is archived.`, 'done');
      await this.router.navigateByUrl('/settings/customers');
    } else this.toasts.show(this.failed(outcome.code, $localize`Not archived. Try again.`));
  }

  private async personChange(
    send: () => Promise<{ ok: boolean; code?: string }>,
  ): Promise<boolean> {
    this.busy.set('person');
    const outcome = await send();
    this.busy.set(null);
    if (!outcome.ok)
      this.toasts.show(this.failed(outcome.code ?? '', $localize`Not changed. Try again.`));
    return outcome.ok;
  }

  private failed(code: string, otherwise: string): string {
    return customerRefusal(code) ?? otherwise;
  }
}
