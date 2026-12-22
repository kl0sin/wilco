import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DOCUMENT } from '@angular/common';
import {
  Component,
  LOCALE_ID,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProjectService, SolvedWhen, UpdateProjectService } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { Retry } from '../ui/atoms/retry';
import { Switch } from '../ui/atoms/switch';
import { NOW } from '../ui/format/now';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { PageState } from '../ui/molecules/page-state';
import { SaveBar } from '../ui/molecules/save-bar';
import { Select, type SelectOption } from '../ui/molecules/select';
import { KindsEditor, type KindDraft } from './kinds-editor';
import { portalAddress } from './org-customers-section';
import { OrganisationStore } from './organisation.store';
import { CONFLICT } from './refusals';
import { ServiceStore, type ServiceOutcome } from './service.store';
import { SettingsStore } from './settings.store';
import { SolvedWhenPart } from './solved-when-part';
import {
  TOO_LONG,
  TargetsPart,
  type TargetsDraft,
  targetsBody,
  targetsDraft,
} from './targets-part';
import { BROWSER_ZONE, browserZones, zoneOptions } from './time-zones';
import { askToLeave, warnBeforeUnload, type HasDraft } from './unsaved';

/** "Lena P., Marek D. and Ola S.": names in a sentence, the first two "and others" past three. */
function companyWords(names: readonly string[]): string {
  if (names.length > 2) return $localize`${names.slice(0, 2).join(', ')}:names: and others`;
  if (names.length === 2) return $localize`${names[0]}:first: and ${names[1]}:second:`;
  return names[0] ?? '';
}

/** What the "What customers see" fields hold as typed. */
interface SeeDraft {
  publicName: string;
  info: string;
  supportHours: string;
  contact: string;
  link: string;
}

const seeOf = (service: ProjectService): SeeDraft => ({
  publicName: service.publicName ?? '',
  info: service.info,
  supportHours: service.supportHours,
  contact: service.contact,
  link: service.link ?? '',
});
const kindsOf = (service: ProjectService): KindDraft[] =>
  service.kinds.map(({ id, label, description, typeId }) => ({ id, label, description, typeId }));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A draft follows what the server says, unless it was edited: an answer to another change (Notify me, a company) or a conflict's fresh read keeps what was typed. */
function keep<T>(
  service: ProjectService | null,
  previous: { source: ProjectService | null; value: T | null } | undefined,
  of: (service: ProjectService) => T,
): T | null {
  if (!service) return null;
  if (previous?.source && previous.value !== null && !same(previous.value, of(previous.source)))
    return previous.value;
  return of(service);
}

/**
 * Project › Settings › Customer Service (Customer Service prototype, screen 7; plan Task 6). The switch for the project, disabled with why while the install cannot send email; turning it on offers the three kinds when there are none, turning it off asks first and says what customers lose. While on, two stacks: the switch with where customers sign in and "View as customer" (a menu of the companies with access, each opening the portal's preview in a new tab), What customers see, Who hears about requests; then Kinds of request, Response targets with the pace, Tell the customer it is solved (solved-when-shipped design), Companies with access. One save bar for every field with a draft, sent in one PATCH; a version conflict keeps the draft and says so; leaving with a draft asks. Giving and taking a company and the watchers apply at once. A Member reads it all and switches only "Notify me about requests".
 */
@Component({
  selector: 'app-service-section',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Face,
    FormField,
    Icon,
    InputDirective,
    KindsEditor,
    LinkDirective,
    MenuItem,
    MenuPanel,
    PageState,
    RouterLink,
    SaveBar,
    Select,
    SolvedWhenPart,
    Switch,
    TargetsPart,
  ],
  providers: [ServiceStore, OrganisationStore],
  template: `
    @let project = settings.project();
    @switch (retry.busy() ? 'failed' : store.state()) {
      @case ('failed') {
        <app-page-state
          look="framed"
          kind="failed"
          message="Customer Service could not be loaded."
          i18n-message
          [busy]="retry.busy()"
          (retry)="tryAgain()"
        />
      }
      @case ('missing') {
        <p class="lead" i18n>This project takes no customer requests.</p>
      }
      @case ('loading') {
        <app-page-state kind="loading" message="Loading Customer Service…" i18n-message />
      }
      @default {
        @let service = store.service()!;
        @let name = project?.name ?? '';
        @let draft = see()!;
        <div class="grid" [class.off]="!service.enabled">
          <div class="half">
            <section aria-labelledby="cs-heading">
              <h2 id="cs-heading" class="wl-heading-section" i18n>Customer Service</h2>
              <p class="lead" i18n>
                Customers ask for help with {{ name }} in the portal and follow their requests
                there. Each request is a {{ name }} issue, worked on the board like any other.
              </p>
              <div class="wl-card card">
                <div class="switch-row">
                  <div>
                    <p class="title" id="cs-switch" i18n>Customer Service for {{ name }}</p>
                    <p class="state" id="cs-switch-state">
                      @if (service.enabled) {
                        <ng-container i18n
                          >On. Customers of the companies with access see {{ name }} in the
                          portal.</ng-container
                        >
                      } @else {
                        <ng-container i18n>Off. No customer sees {{ name }}.</ng-container>
                      }
                    </p>
                  </div>
                  <app-switch
                    labelledBy="cs-switch"
                    [describedBy]="
                      service.mailReady ? 'cs-switch-state' : 'cs-switch-state cs-no-mail'
                    "
                    [checked]="service.enabled"
                    [busy]="busy() === 'switch'"
                    [disabled]="!editable() || (!service.mailReady && !service.enabled)"
                    (toggled)="toggle($event)"
                  />
                </div>
                @if (!service.mailReady) {
                  <p class="no-mail" id="cs-no-mail">
                    <app-icon name="warning" [size]="14" /><span i18n
                      >This install cannot send email yet. Its administrator sets SMTP_URL and
                      MAIL_FROM.</span
                    >
                  </p>
                }
                @if (service.enabled) {
                  <div class="portal">
                    <span i18n
                      >Customers sign in at <span class="mono">{{ portal }}</span></span
                    >
                    @if (service.companies.length) {
                      <button
                        type="button"
                        appButton
                        size="md"
                        [cdkMenuTriggerFor]="viewAs"
                        [cdkMenuPosition]="positions"
                      >
                        <app-icon name="eye" [size]="16" /><ng-container i18n
                          >View as customer</ng-container
                        >
                      </button>
                    }
                  </div>
                }
              </div>
            </section>
            @if (service.enabled) {
              <section aria-labelledby="cs-see">
                <h2 id="cs-see" class="wl-heading-section" i18n>What customers see</h2>
                <p class="lead" i18n>
                  On the product’s card in the portal and beside each request. Customers never see
                  the project’s key.
                </p>
                <div class="wl-card card fields">
                  <app-form-field
                    label="Name customers see"
                    i18n-label
                    optional
                    [readonly]="!editable()"
                    [hint]="publicHint()"
                    [error]="errors()['publicName'] ?? null"
                  >
                    <input
                      appInput
                      autocomplete="off"
                      maxlength="100"
                      [readOnly]="!editable()"
                      [placeholder]="name"
                      [value]="draft.publicName"
                      (input)="editSee('publicName', $any($event.target).value)"
                    />
                  </app-form-field>
                  <app-form-field
                    label="Short description"
                    i18n-label
                    [readonly]="!editable()"
                    [error]="errors()['info'] ?? null"
                  >
                    <textarea
                      appInput
                      rows="3"
                      maxlength="4000"
                      [readOnly]="!editable()"
                      [value]="draft.info"
                      (input)="editSee('info', $any($event.target).value)"
                    ></textarea>
                  </app-form-field>
                  <app-form-field
                    label="Support hours"
                    i18n-label
                    [readonly]="!editable()"
                    [error]="errors()['supportHours'] ?? null"
                  >
                    <input
                      appInput
                      autocomplete="off"
                      maxlength="200"
                      [readOnly]="!editable()"
                      [value]="draft.supportHours"
                      (input)="editSee('supportHours', $any($event.target).value)"
                    />
                  </app-form-field>
                  <app-form-field
                    label="Contact line"
                    i18n-label
                    hint="For what cannot wait for an answer here."
                    i18n-hint
                    [readonly]="!editable()"
                    [error]="errors()['contact'] ?? null"
                  >
                    <input
                      appInput
                      autocomplete="off"
                      maxlength="200"
                      [readOnly]="!editable()"
                      [value]="draft.contact"
                      (input)="editSee('contact', $any($event.target).value)"
                    />
                  </app-form-field>
                  <app-form-field
                    label="Link"
                    i18n-label
                    optional
                    [readonly]="!editable()"
                    [error]="errors()['link'] ?? null"
                  >
                    <input
                      appInput
                      type="url"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="A status page or a help site"
                      i18n-placeholder
                      [readOnly]="!editable()"
                      [value]="draft.link"
                      (input)="editSee('link', $any($event.target).value)"
                    />
                  </app-form-field>
                </div>
              </section>
              <section aria-labelledby="cs-hear">
                <h2 id="cs-hear" class="wl-heading-section" i18n>Who hears about requests</h2>
                <p class="lead" i18n>
                  They follow each new request as it arrives, and hear of every customer message in
                  For you.
                </p>
                @if (!service.watchers.length) {
                  <!-- Nobody would hear about a new or late request (team review I1): said, with the way to fix it. -->
                  <p class="lead nobody">
                    @if (editable()) {
                      <ng-container i18n
                        >Nobody hears about new or late requests. Switch on Notify me about
                        requests, or add a person of the team.</ng-container
                      >
                    } @else {
                      <ng-container i18n
                        >Nobody hears about new or late requests. Switch on Notify me about
                        requests.</ng-container
                      >
                    }
                  </p>
                }
                <div class="wl-card card">
                  <div class="switch-row">
                    <div>
                      <p class="title" id="cs-me" i18n>Notify me about requests</p>
                      <p class="state" id="cs-me-state">
                        @if (service.watching) {
                          <ng-container i18n>On. You follow each new request.</ng-container>
                        } @else {
                          <ng-container i18n
                            >Off. Requests you already follow stay followed.</ng-container
                          >
                        }
                      </p>
                    </div>
                    <app-switch
                      labelledBy="cs-me"
                      [describedBy]="'cs-me-state'"
                      [checked]="service.watching"
                      [busy]="busy() === 'me'"
                      (toggled)="watchMe($event)"
                    />
                  </div>
                  @if (others().length) {
                    <ul class="rows">
                      @for (person of others(); track person.id) {
                        <li class="row">
                          <app-face [person]="person" [size]="28" decorative />
                          <b class="grow">{{ person.name }}</b>
                          @if (editable()) {
                            <button
                              type="button"
                              appButton
                              size="sm"
                              [unavailable]="!!busy()"
                              [attr.aria-label]="removeLabel(person.name)"
                              (click)="watcher(person.id, false)"
                              i18n
                            >
                              Remove
                            </button>
                          }
                        </li>
                      }
                    </ul>
                  }
                  @if (editable()) {
                    <div class="add">
                      <app-form-field label="Add a person of the team" i18n-label>
                        <app-select
                          searchable
                          [options]="watchable()"
                          [(value)]="adding"
                          placeholder="Choose a person"
                          i18n-placeholder
                        />
                      </app-form-field>
                      <button
                        type="button"
                        appButton="ink"
                        [busy]="busy() === 'watcher'"
                        (click)="adding() && watcher(adding()!, true)"
                        i18n
                      >
                        Add
                      </button>
                    </div>
                  }
                  <p class="hint" i18n>
                    Project Admins choose who is on the list. Anyone who can read {{ name }} can
                    turn notifying on for themselves.
                  </p>
                </div>
              </section>
            }
          </div>
          <div class="half">
            @if (!service.enabled) {
              <section aria-labelledby="cs-when">
                <h2 id="cs-when" class="wl-heading-section" i18n>When it is on</h2>
                <p class="lead" i18n>
                  You choose what customers see, which companies get in, what each kind of request
                  becomes, and who hears about requests.
                </p>
                <div class="wl-card card">
                  <ol class="steps">
                    <li i18n>
                      Customers of the companies you add sign in at /support with a link by email.
                    </li>
                    <li i18n>
                      A request becomes a {{ name }} issue with its customer on it. You work it on
                      the board.
                    </li>
                    <li i18n>
                      Comments stay internal. “Reply to customer” shows in the portal and emails the
                      customer.
                    </li>
                  </ol>
                </div>
              </section>
            } @else {
              <section aria-labelledby="cs-kinds">
                <h2 id="cs-kinds" class="wl-heading-section" i18n>Kinds of request</h2>
                <p class="lead" i18n>
                  The customer picks one. It becomes the issue’s type. At least one while Customer
                  Service is on.
                </p>
                <div class="wl-card card">
                  <app-kinds-editor
                    [kinds]="kinds() ?? []"
                    (kindsChange)="kinds.set($event); saved.set(false)"
                    [types]="project?.types ?? []"
                    [readonly]="!editable()"
                    [errors]="kindErrors()"
                  />
                </div>
              </section>
              <section aria-labelledby="cs-targets" id="h-tgt">
                <h2 id="cs-targets" class="wl-heading-section" i18n>Response targets</h2>
                <p class="lead" i18n>
                  How soon the team means to answer. Cards and the Customer requests list show what
                  is due; customers never see it.
                </p>
                <div class="wl-card card">
                  <app-targets-part
                    [draft]="targets()!"
                    (draftChange)="targets.set($event); saved.set(false)"
                    [pace]="service.pace"
                    [zones]="zones()"
                    [orgZone]="orgZone()"
                    [readonly]="!editable()"
                    [errors]="targetErrors()"
                  />
                </div>
              </section>
              <section aria-labelledby="cs-solved">
                <h2 id="cs-solved" class="wl-heading-section" i18n>
                  Tell the customer it is solved
                </h2>
                <p class="lead" i18n>
                  A request is solved for the team when it is Done. The customer hears it when the
                  fix reaches them.
                </p>
                <div class="wl-card card">
                  <app-solved-when-part
                    [value]="solvedWhen()!"
                    (valueChange)="pickSolved($event)"
                    [stored]="service.solvedWhen"
                    [project]="name"
                    [readonly]="!editable()"
                  />
                </div>
              </section>
              <section aria-labelledby="cs-companies">
                <h2 id="cs-companies" class="wl-heading-section" i18n>Companies with access</h2>
                <p class="lead" i18n>
                  Everyone in these companies sees {{ name }} and their own company’s requests.
                  Giving and taking access apply at once.
                </p>
                <div class="wl-card card">
                  @if (service.companies.length) {
                    <ul class="rows">
                      @for (company of service.companies; track company.id) {
                        <li class="row">
                          <app-icon name="organisation" [size]="16" />
                          <span class="grow words"
                            ><b>{{ company.name }}</b>
                            @if (company.shortName && company.shortName !== company.name) {
                              <small i18n>Marked {{ company.shortName }} on the team’s cards</small>
                            }
                          </span>
                          @if (editable()) {
                            <button
                              type="button"
                              appButton
                              size="sm"
                              [unavailable]="!!busy()"
                              [attr.aria-label]="removeLabel(company.name)"
                              (click)="take(company, $event)"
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
                      No company yet. Until one is added, nobody sees {{ name }} in the portal.
                    </p>
                  }
                  @if (editable()) {
                    <div class="add">
                      <app-form-field label="Give a company access" i18n-label>
                        <app-select
                          [options]="givable()"
                          [(value)]="giving"
                          placeholder="Choose a company"
                          i18n-placeholder
                          [disabled]="!givable().length"
                          disabledReason="Every company has access."
                          i18n-disabledReason
                        />
                      </app-form-field>
                      <button
                        type="button"
                        appButton="ink"
                        [busy]="busy() === 'give'"
                        (click)="give()"
                        i18n
                      >
                        Give access
                      </button>
                    </div>
                    <p class="hint">
                      <ng-container i18n>A new company? Add it in</ng-container>&ngsp;
                      @if (orgAdmin()) {
                        <a appLink routerLink="/settings/customers" i18n>Organisation › Customers</a
                        >.
                      } @else {
                        <span i18n>Organisation › Customers, as an organisation Admin.</span>
                      }
                    </p>
                  }
                </div>
              </section>
            }
          </div>
        </div>
        @if (service.enabled && editable()) {
          <app-save-bar
            [dirty]="dirty()"
            [busy]="busy() === 'save'"
            [saved]="saved()"
            (save)="save()"
            (discard)="discard()"
          />
        }
      }
    }
    <ng-template #viewAs>
      <div cdkMenu appMenuPanel aria-label="See the portal as" i18n-aria-label>
        @for (company of store.service()?.companies ?? []; track company.id) {
          <a cdkMenuItem appMenuItem target="_blank" [href]="'/support?preview=' + company.id">{{
            company.name
          }}</a>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-40);
    }
    @container sheet (width >= 844px) {
      .grid {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        align-items: start;
      }
    }
    .half {
      display: flex;
      flex-direction: column;
      gap: var(--space-40);
      min-inline-size: 0;
    }
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    p {
      margin: 0;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
      padding: var(--space-28);
    }
    .fields {
      gap: var(--space-16);
    }
    .switch-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-16);
    }
    .title {
      font-weight: var(--fw-semibold);
    }
    .state,
    .hint,
    small {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .no-mail {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      color: var(--text);
    }
    .no-mail app-icon {
      margin-block-start: var(--space-2);
    }
    .portal {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-12);
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .mono {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      color: var(--text);
      overflow-wrap: anywhere;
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
      padding-block: var(--space-14);
    }
    .row + .row {
      box-shadow: var(--divider);
    }
    .grow {
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .words {
      display: flex;
      flex-direction: column;
    }
    b {
      font-weight: var(--fw-semibold);
    }
    .add app-select {
      --select-width: 100%;
    }
    .portal button {
      margin-inline-start: auto;
    }
    .add {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: end;
      gap: var(--space-12);
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
    }
    .quiet {
      color: var(--text2);
    }
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      margin: 0;
      padding-inline-start: var(--space-20);
      color: var(--text2);
    }
    app-save-bar {
      grid-column: 1 / -1;
    }
  `,
})
export class ServiceSection implements HasDraft {
  protected readonly settings = inject(SettingsStore);
  protected readonly store = inject(ServiceStore);
  private readonly organisation = inject(OrganisationStore);
  private readonly session = inject(SessionStore);
  private readonly confirmer = inject(ConfirmDialog);
  private readonly toasts = inject(ToastService);
  private readonly locale = inject(LOCALE_ID);
  private readonly now = inject(NOW);
  private readonly browser = inject(BROWSER_ZONE);
  protected readonly retry = new Retry();
  protected readonly positions = MENU_POSITIONS;
  protected readonly portal = portalAddress(inject(DOCUMENT).location.origin);
  protected readonly busy = signal<'switch' | 'save' | 'me' | 'watcher' | 'give' | null>(null);
  protected readonly saved = signal(false);
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly giving = signal<string | null>(null);
  protected readonly adding = signal<string | null>(null);

  /** The drafts, set again from what the server last said whenever it answers. */
  protected readonly see = linkedSignal<ProjectService | null, SeeDraft | null>({
    source: this.store.service,
    computation: (service, previous) => keep(service, previous, seeOf),
  });
  protected readonly kinds = linkedSignal<ProjectService | null, readonly KindDraft[] | null>({
    source: this.store.service,
    computation: (service, previous) => keep(service, previous, kindsOf),
  });
  protected readonly solvedWhen = linkedSignal<ProjectService | null, SolvedWhen | null>({
    source: this.store.service,
    computation: (service, previous) => keep(service, previous, (each) => each.solvedWhen),
  });
  protected readonly targets = linkedSignal<ProjectService | null, TargetsDraft | null>({
    source: this.store.service,
    computation: (service, previous) =>
      keep(service, previous, (each) => targetsDraft(each.targets, each.dayMinutes)),
  });

  protected readonly editable = computed(
    () => this.settings.editable() && this.settings.project()?.kind === 'delivery',
  );
  protected readonly orgAdmin = computed(() =>
    ['Owner', 'Admin'].includes(this.session.role() ?? ''),
  );
  protected readonly orgZone = computed(() => this.organisation.organisation()?.timeZone ?? 'UTC');
  protected readonly zones = computed(() =>
    zoneOptions(
      this.now(),
      browserZones(this.browser),
      { browser: this.browser, saved: this.orgZone() },
      this.locale,
    ).map((zone) =>
      zone.value === this.orgZone() ? { ...zone, note: $localize`The organisation’s` } : zone,
    ),
  );
  protected readonly publicHint = computed(() => {
    const name = this.settings.project()?.name ?? '';
    return $localize`Empty, customers see the project’s name, ${name}:name:.`;
  });
  protected readonly others = computed(() => {
    const me = this.session.person()?.id;
    return (this.store.service()?.watchers ?? []).filter((person) => person.id !== me);
  });
  protected readonly watchable = computed<SelectOption<string>[]>(() => {
    const on = new Set(this.store.service()?.watchers.map((person) => person.id));
    const me = this.session.person()?.id;
    return this.store
      .people()
      .filter((person) => !on.has(person.id) && person.id !== me)
      .map((person) => ({ value: person.id, label: person.name, person }));
  });
  protected readonly givable = computed<SelectOption<string>[]>(() =>
    (this.store.service()?.others ?? []).map((company) => ({
      value: company.id,
      label: company.name,
    })),
  );

  /** The body the save bar would send: only what differs from what is stored. */
  private readonly changes = computed<Omit<UpdateProjectService, 'version'>>(() => {
    const service = this.store.service();
    const see = this.see();
    if (!service || !see) return {};
    const stored = seeOf(service);
    const body: Omit<UpdateProjectService, 'version'> = {};
    if (see.publicName !== stored.publicName) body.publicName = see.publicName.trim() || null;
    if (see.info !== stored.info) body.info = see.info;
    if (see.supportHours !== stored.supportHours) body.supportHours = see.supportHours;
    if (see.contact !== stored.contact) body.contact = see.contact;
    if (see.link !== stored.link) body.link = see.link.trim() || null;
    const kinds = this.kinds() ?? [];
    const targets = this.targets();
    if (!same(kinds, kindsOf(service))) body.kinds = kinds.map((kind) => ({ ...kind }));
    if (targets && !same(targets, targetsDraft(service.targets, service.dayMinutes))) {
      const sent = targetsBody(targets);
      // A draft that cannot be sent still counts as a change: Save says what is wrong.
      body.targets = sent.ok ? sent.targets : service.targets;
    }
    const solvedWhen = this.solvedWhen();
    if (solvedWhen && solvedWhen !== service.solvedWhen) body.solvedWhen = solvedWhen;
    return body;
  });
  readonly dirty = computed(() => Object.keys(this.changes()).length > 0);
  protected readonly kindErrors = computed(() => {
    const errors = this.errors();
    return Object.fromEntries(
      Object.entries(errors)
        .filter(([field]) => field.startsWith('kinds.'))
        .map(([field, text]) => [Number(field.split('.')[1]), text]),
    );
  });
  protected readonly targetErrors = computed(() => {
    const errors = this.errors();
    return {
      ...(errors['first'] ? { first: errors['first'] } : {}),
      ...(errors['solve'] ? { solve: errors['solve'] } : {}),
      ...(errors['hours'] ? { hours: errors['hours'] } : {}),
    };
  });

  constructor() {
    effect(() => {
      const key = this.settings.project()?.key;
      if (!key) return;
      untracked(() => {
        void this.store.load(key).then(() => {
          if (this.editable()) void this.store.loadPeople();
        });
        void this.organisation.load();
      });
    });
    warnBeforeUnload(this.dirty);
  }

  canLeave(): boolean | Promise<boolean> {
    return askToLeave(this.confirmer, this.dirty(), this.busy() === 'save');
  }

  protected tryAgain(): void {
    const key = this.settings.project()?.key;
    if (key) void this.retry.again(() => this.store.load(key));
  }

  protected removeLabel(name: string): string {
    return $localize`Remove ${name}:name:`;
  }

  protected pickSolved(value: SolvedWhen): void {
    this.solvedWhen.set(value);
    this.saved.set(false);
  }

  protected editSee(field: keyof SeeDraft, value: string): void {
    this.see.update((see) => see && { ...see, [field]: value });
    this.saved.set(false);
  }

  protected discard(): void {
    const service = this.store.service();
    if (!service) return;
    this.see.set(seeOf(service));
    this.kinds.set(kindsOf(service));
    this.targets.set(targetsDraft(service.targets, service.dayMinutes));
    this.solvedWhen.set(service.solvedWhen);
    this.errors.set({});
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const errors: Record<string, string> = {};
    (this.kinds() ?? []).forEach((kind, i) => {
      if (!kind.label.trim()) errors[`kinds.${i}`] = $localize`Type what the customer picks.`;
    });
    const draft = this.targets();
    const targets = draft ? targetsBody(draft) : null;
    if (targets && !targets.ok) Object.assign(errors, targets.errors);
    this.errors.set(errors);
    if (Object.keys(errors).length) return;
    const body = this.changes();
    // A kind's label and line are sent as typed, trimmed.
    if (body.kinds)
      body.kinds = body.kinds.map((kind) => ({
        ...kind,
        label: kind.label.trim(),
        description: kind.description.trim(),
      }));
    this.busy.set('save');
    const outcome = await this.store.save(body);
    this.busy.set(null);
    if (outcome.ok) {
      this.discard();
      this.saved.set(true);
      return;
    }
    this.refused(outcome);
  }

  protected async toggle(on: boolean): Promise<void> {
    const service = this.store.service();
    const name = this.settings.project()?.name ?? '';
    if (!service || this.busy()) return;
    let yes: boolean;
    if (on) {
      const types = this.settings.project()?.types ?? [];
      const has = (type: string) =>
        types.some((each) => each.name === type && each.level === 'standard');
      const becomes = (type: string) =>
        has(type) ? $localize`becomes a ${type}:type:` : $localize`becomes the nearest type`;
      yes = await this.confirmer.confirm({
        heading: $localize`Turn on Customer Service for ${name}:name:?`,
        body: service.kinds.length
          ? $localize`Customers of the companies with access see ${name}:name: in the portal and can raise requests.`
          : $localize`Customers choose a kind of request when they ask. Start with these; you can reword them, add others or change the issue type afterwards.`,
        more: service.kinds.length
          ? []
          : [
              $localize`Something is broken: ${becomes('Bug')}:becomes:.`,
              $localize`I have a question: ${becomes('Task')}:becomes:.`,
              $localize`I’d like something new: ${becomes('Story')}:becomes:.`,
            ],
        action: $localize`Turn on`,
        tone: 'default',
      });
    } else {
      const companies = companyWords(service.companies.map((company) => company.name));
      yes = await this.confirmer.confirm({
        heading: $localize`Turn off Customer Service for ${name}:name:?`,
        body: companies
          ? $localize`Customers of ${companies}:companies: stop seeing ${name}:name: and its requests at once. The issues stay in ${name}:name:, and turning it on again brings them back.`
          : $localize`No customer sees ${name}:name: until it is on again. The issues stay in ${name}:name:.`,
        action: $localize`Turn off`,
        tone: 'danger',
      });
    }
    if (!yes) return;
    this.busy.set('switch');
    const outcome = on
      ? await this.store.switchOn(!service.kinds.length)
      : await this.store.switchOff();
    this.busy.set(null);
    if (!outcome.ok) this.refused(outcome);
  }

  protected async watchMe(on: boolean): Promise<void> {
    const me = this.session.person()?.id;
    if (!me || this.busy()) return;
    this.busy.set('me');
    const outcome = await this.store.watcher(me, on);
    this.busy.set(null);
    if (!outcome.ok) this.refused(outcome);
  }

  protected async watcher(userId: string, on: boolean): Promise<void> {
    if (this.busy()) return;
    this.busy.set('watcher');
    const outcome = await this.store.watcher(userId, on);
    this.busy.set(null);
    this.adding.set(null);
    if (!outcome.ok) this.refused(outcome);
  }

  protected async give(): Promise<void> {
    const id = this.giving();
    const company = this.store.service()?.others.find((each) => each.id === id);
    if (!company || this.busy()) return;
    this.busy.set('give');
    const outcome = await this.store.company(company.id, true);
    this.busy.set(null);
    this.giving.set(null);
    const name = this.settings.project()?.name ?? '';
    if (outcome.ok)
      this.toasts.show($localize`${company.name}:company: sees ${name}:name: now.`, 'done');
    else this.refused(outcome);
  }

  protected async take(company: { id: string; name: string }, event: Event): Promise<void> {
    if (this.busy()) return;
    const name = this.settings.project()?.name ?? '';
    const yes = await this.confirmer.confirm({
      heading: $localize`Remove ${company.name}:company: from ${name}:name:?`,
      body: $localize`Everyone at ${company.name}:company: stops seeing ${name}:name: and its requests at once, in the middle of any conversation. The issues stay in ${name}:name:.`,
      action: $localize`Remove access`,
      tone: 'danger',
      returnTo: event.currentTarget as HTMLElement,
    });
    if (!yes) return;
    this.busy.set('give');
    const outcome = await this.store.company(company.id, false);
    this.busy.set(null);
    if (outcome.ok)
      this.toasts.show($localize`${company.name}:company: no longer sees ${name}:name:.`, 'done');
    else this.refused(outcome);
  }

  /** A refusal in words: a conflict keeps the draft and says so, a refused field under its field, the rest in a toast. */
  private refused(outcome: Exclude<ServiceOutcome, { ok: true }>): void {
    if (outcome.code === 'version_conflict') return this.toasts.show(CONFLICT);
    if (outcome.code === 'mail_not_ready')
      return this.toasts.show(
        $localize`This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM.`,
      );
    if (outcome.code === 'no_kinds')
      return this.toasts.show($localize`Keep at least one kind of request.`);
    const fields = outcome.fields;
    if (Object.keys(fields).length) {
      const errors: Record<string, string> = {};
      for (const [field, code] of Object.entries(fields)) {
        if (field === 'targets.firstReplyMinutes')
          errors['first'] = code === 'too_long' ? TOO_LONG : $localize`Check this target.`;
        else if (field === 'targets.solveMinutes')
          errors['solve'] = code === 'too_long' ? TOO_LONG : $localize`Check this target.`;
        else if (field.startsWith('targets')) errors['hours'] = $localize`Check the working hours.`;
        else if (field.startsWith('kinds.') && field.endsWith('.typeId'))
          errors[`kinds.${field.split('.')[1]}`] = $localize`Choose a type that is not an epic.`;
        else if (field.startsWith('kinds.'))
          errors[`kinds.${field.split('.')[1]}`] = $localize`Check this kind.`;
        else if (field === 'link')
          errors['link'] = $localize`Type a web address that starts with https://.`;
        else errors[field] = $localize`Check this field.`;
      }
      this.errors.set(errors);
      return;
    }
    this.toasts.show(
      outcome.status === 403
        ? $localize`You can no longer do this. Your role may have changed.`
        : $localize`Customer Service was not changed. Try again.`,
    );
  }
}
