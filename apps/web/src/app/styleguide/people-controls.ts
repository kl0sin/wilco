import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject, signal, viewChild, type TemplateRef } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { CopyButton } from '../ui/atoms/copy-button';
import { Icon } from '../ui/atoms/icon';
import { ResultSummary } from '../ui/atoms/result-summary';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { FilterMenu, type FilterOption } from '../ui/molecules/filter-menu';
import { FilterPill, type FilterFace } from '../ui/molecules/filter-pill';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { SearchField } from '../ui/atoms/search-field';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Select, type SelectOption } from '../ui/molecules/select';
import type { Invitation, PersonProject, UserListItem } from '@wilco/contracts';
import { InviteForm } from '../people/invite-form';
import { PeopleTable } from '../people/people-table';
import { rowActions } from '../people/row-actions';
import { NOW } from '../ui/format/now';

/** The day People's table sample is drawn on. */
const PEOPLE_NOW = new Date(2026, 11, 10, 12, 0);
const ago = (days: number) => new Date(2026, 11, 10 - days, 9, 0).toISOString();
const row = (
  id: string,
  name: string,
  organisationRole: UserListItem['organisationRole'],
  facts: Partial<UserListItem>,
): UserListItem => ({
  id: `019aa0c0-0000-7000-8000-00000000010${id}`,
  name,
  email: `${name.split(' ')[0]?.toLowerCase()}@example.com`,
  image: null,
  avatar: null,
  organisationRole,
  disabledAt: null,
  assistant: null,
  projects: [],
  ...facts,
});
const used = (name: string | null) => ({ name });

const person = (id: string, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-00000000000${id}`,
  name,
  image: null,
});

/** The controls of milestone 6 (controls-m6 mockup) in every state, for the styleguide's "People and filter controls" section. Invented data only. */
@Component({
  selector: 'app-people-controls',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    ButtonDirective,
    Chip,
    CopyButton,
    Icon,
    MenuPanel,
    MenuItem,
    SearchField,
    Select,
    FilterMenu,
    FilterPill,
    ResultSummary,
    StatusGlyph,
    PeopleTable,
    InviteForm,
  ],
  providers: [{ provide: NOW, useValue: () => PEOPLE_NOW }],
  template: `
    <h3 i18n>Select menu with search</h3>
    <ul>
      <li>
        <app-select
          [options]="people"
          [(value)]="chosen"
          searchable
          searchLabel="Find a person"
          i18n-searchLabel
          label="Person to add"
          i18n-label
          placeholder="Choose a person"
          i18n-placeholder
        />
      </li>
      <li>
        <app-select
          [options]="people"
          [(value)]="piotr"
          searchable
          searchLabel="Find a person"
          i18n-searchLabel
          label="Person, chosen"
          i18n-label
          placeholder="Choose a person"
          i18n-placeholder
        />
      </li>
    </ul>

    <h3 i18n>Select menu states</h3>
    <ul class="top">
      <li>
        <app-select
          [options]="roles"
          [(value)]="owner"
          [disabled]="true"
          disabledReason="You are the only active Owner. Make someone else an Owner before you change your role."
          i18n-disabledReason
          label="Role of Anna K."
          i18n-label
        />
      </li>
      <li>
        <app-select [options]="roles" [(value)]="member" busy label="Role of Piotr" i18n-label />
      </li>
      <li>
        <app-select [options]="roles" [(value)]="admin" label="Role of Jan S." i18n-label />
      </li>
      <li>
        <app-select
          [options]="longRoles"
          [(value)]="longRole"
          label="Rola w projekcie"
          i18n-label
        />
      </li>
    </ul>

    <h3 i18n>Menu panel</h3>
    <ul>
      <li>
        <button
          type="button"
          appButton="ghost"
          size="md"
          [cdkMenuTriggerFor]="rowMenu"
          [cdkMenuPosition]="positions"
          aria-label="More for Piotr"
          i18n-aria-label
        >
          <app-icon name="more" />
        </button>
        <ng-template #rowMenu>
          <div cdkMenu appMenuPanel class="row-menu">
            <button type="button" cdkMenuItem appMenuItem i18n>Enable Tom R.</button>
            <button type="button" cdkMenuItem appMenuItem tone="danger" i18n>Remove…</button>
          </div>
        </ng-template>
      </li>
    </ul>

    <h3 i18n>Role menu for the last active Owner: the other roles quiet, the reason after them</h3>
    <ul>
      <li>
        <app-select
          look="property"
          snug
          [options]="lockedRoles"
          [(value)]="owner"
          note="You are the only active Owner. Make someone else an Owner before you change your role."
          i18n-note
          [menuMin]="300"
          label="Role of Anna K. in the table"
          i18n-label
        />
      </li>
    </ul>

    <h3 i18n>
      People's table, as an Owner sees it: two open invitations first, then everyone sorted by Last
      seen; a header sorts, again turns it round
    </h3>
    <div class="sheet">
      <app-people-table
        [people]="table"
        [invitations]="invited"
        [cancellable]="everyInvitation"
        [actionsFor]="tableActions"
        [projectsOf]="projectsOf"
        [me]="table[0]?.id"
        (role)="answer.set($event.person.name + ': ' + $event.role)"
      />
    </div>

    <h3 i18n>People's Invite line, as an Owner opens it, and with a refusal under the address</h3>
    <div class="invite-samples">
      <app-invite-form [roles]="inviteRoles" />
      <app-invite-form
        [roles]="inviteRoles"
        refusal="tom.r@gmail.com is already invited."
        i18n-refusal
      />
    </div>

    <h3 i18n>Role badge, "You" and Copy link</h3>
    <ul>
      <li><app-chip tone="role" i18n>Owner</app-chip></li>
      <li><app-chip tone="role" i18n>Viewer</app-chip></li>
      <li><app-chip i18n>You</app-chip></li>
      <li>
        <app-copy-button
          kind="link"
          size="sm"
          [text]="signInUrl"
          label="Copy link to the sign-in page"
          i18n-label
        />
      </li>
    </ul>

    <h3 i18n>Search field</h3>
    <div class="stack">
      <app-search-field label="Find by name or email" i18n-label [(value)]="query" />
      <app-search-field label="Find a person" i18n-label size="md" [(value)]="compact" />
    </div>

    <h3 i18n>Filter menu and filter pill</h3>
    <ng-template #todo><app-status-glyph color="st-todo" /></ng-template>
    <ng-template #progress><app-status-glyph color="st-progress" /></ng-template>
    <ng-template #review><app-status-glyph color="st-review" /></ng-template>
    <ng-template #done><app-status-glyph color="st-done" /></ng-template>
    <app-filter-menu
      #statusMenu
      label="Status"
      i18n-label
      [options]="statuses()"
      [(values)]="status"
    />
    <app-filter-menu
      #labelMenu
      label="Label"
      i18n-label
      searchable
      searchLabel="Find a label"
      i18n-searchLabel
      [options]="labels"
      [(values)]="label"
      [notFound]="missingLabels"
    />
    <app-filter-menu
      #assigneeMenu
      label="Assignee"
      i18n-label
      searchable
      searchLabel="Find a person"
      i18n-searchLabel
      [options]="assignees"
      [(values)]="assignee"
    />
    <!-- One value at most (the issue list's Sprint): radio items, the chosen one ink. -->
    <app-filter-menu
      #sprintMenu
      label="Sprint"
      i18n-label
      single
      [options]="sprints"
      [(values)]="sprint"
    />
    <ul>
      <li><app-filter-pill label="Priority" i18n-label [menu]="statusMenu.menu()" /></li>
      <li>
        <app-filter-pill
          label="Status"
          i18n-label
          clearLabel="Clear the status filter"
          i18n-clearLabel
          [values]="status()"
          [menu]="statusMenu.menu()"
          (cleared)="status.set([])"
        />
      </li>
      <li>
        <app-filter-pill
          label="Type"
          i18n-label
          clearLabel="Clear the type filter"
          i18n-clearLabel
          [values]="types"
          [menu]="statusMenu.menu()"
        />
      </li>
      <li>
        <app-filter-pill
          label="Label"
          i18n-label
          clearLabel="Clear the label filter"
          i18n-clearLabel
          [values]="labelNames()"
          [menu]="labelMenu.menu()"
          (cleared)="label.set([])"
        />
      </li>
      <li>
        <app-filter-pill
          label="Assignee"
          i18n-label
          [values]="assigneeNames()"
          [faces]="faces()"
          [menu]="assigneeMenu.menu()"
          (toggled)="toggle($event)"
        />
      </li>
      <li>
        <app-filter-pill
          label="Sprint"
          i18n-label
          clearLabel="Clear the sprint filter"
          i18n-clearLabel
          [values]="sprintNames()"
          [menu]="sprintMenu.menu()"
          (cleared)="sprint.set([])"
        />
      </li>
      <li class="narrow">
        <!-- Long names in a pill as wide as the bar at 390 px: each name gives way with an ellipsis, the faces, "Me" and the chevron keep their size. -->
        <app-filter-pill
          label="Assignee"
          i18n-label
          [values]="longNames"
          [faces]="longFaces"
          [menu]="assigneeMenu.menu()"
        />
      </li>
    </ul>
    <h3 i18n>Result summary</h3>
    <ul>
      <li><app-result-summary [text]="summary" /></li>
      <li><app-result-summary [text]="summary" busy /></li>
    </ul>

    <h3 i18n>Confirm dialog, default tone</h3>
    <ul>
      <li>
        <button type="button" appButton size="md" (click)="promote()" i18n>Ask to promote</button>
      </li>
    </ul>
    <p class="quiet" id="styleguide-promote-answer" i18n>Last answer: {{ answer() }}</p>
  `,
  styles: `
    :host {
      display: block;
    }
    /* The page's sheet, so the table stacks under 960 px here as it does in the app. */
    .sheet {
      container: sheet / inline-size;
    }
    .invite-samples {
      display: grid;
      gap: var(--space-24);
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .top {
      align-items: flex-start;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: var(--measure);
    }
    /* 342 px: the filter bar's width at 390 px. */
    .narrow {
      inline-size: calc(var(--space-18) * 19);
      max-inline-size: 100%;
    }
    .row-menu {
      --menu-min-width: 200px;
    }
    .quiet {
      margin: var(--space-8) 0 0;
      color: var(--text2);
    }
  `,
})
export class PeopleControls {
  private readonly dialog = inject(ConfirmDialog);
  protected readonly positions = MENU_POSITIONS;
  protected readonly people: readonly SelectOption<string | null>[] = [
    person('2', 'Jan S.'),
    person('3', 'Jan S. – test account for the maintenance crew'),
    person('4', 'Piotr'),
    person('5', 'Tom R.'),
  ].map((p) => ({ value: p.id, label: p.name, person: p }));
  protected readonly chosen = signal<string | null>(null);
  protected readonly piotr = signal<string | null>(person('4', 'Piotr').id);
  protected readonly roles: readonly SelectOption<string>[] = [
    { value: 'Owner', label: $localize`Owner` },
    { value: 'Admin', label: $localize`Admin` },
    { value: 'Member', label: $localize`Member` },
  ];
  protected readonly owner = signal('Owner');
  protected readonly lockedRoles: readonly SelectOption<string>[] = this.roles.map((role) => ({
    ...role,
    disabled: role.value !== 'Owner',
  }));
  protected readonly table: readonly UserListItem[] = [
    row('1', 'Anna K.', 'Owner', {
      lastSeenAt: ago(0),
      assistant: used('Claude Code'),
      projects: ['DPF', 'DSP', 'YRD'],
      moreProjects: true,
      joinedAt: new Date(2026, 8, 2).toISOString(),
    }),
    row('2', 'Ewa N.', 'Admin', {
      lastSeenAt: ago(1),
      assistant: used('Claude Desktop'),
      projects: ['DSP', 'YRD'],
      moreProjects: false,
      joinedAt: new Date(2026, 8, 4).toISOString(),
    }),
    row('3', 'Maja W.', 'Member', {
      lastSeenAt: ago(3),
      projects: ['YRD', 'DSP', 'DPF'],
      moreProjects: true,
      joinedAt: new Date(2026, 9, 20).toISOString(),
    }),
    row('4', 'Olek B.', 'Member', {
      lastSeenAt: ago(15),
      assistant: used('cursor-agent'),
      projects: ['DPF', 'DSP'],
      moreProjects: false,
      joinedAt: new Date(2026, 10, 1).toISOString(),
    }),
    row('5', 'Tom R.', 'Member', {
      lastSeenAt: ago(29),
      assistant: used('Codex'),
      projects: ['DSP'],
      moreProjects: false,
      joinedAt: new Date(2026, 8, 8).toISOString(),
      disabledAt: new Date(2026, 10, 12).toISOString(),
    }),
    row('6', 'Jan S.', 'Member', { lastSeenAt: null, joinedAt: ago(2) }),
  ];
  /** Open invitations, as an Owner sees them: she may cancel both. */
  protected readonly invited: readonly Invitation[] = [
    {
      id: '019aa0c0-0000-7000-8000-000000000301',
      email: 'tom.r@gmail.com',
      role: 'Member',
      createdAt: ago(0),
      invitedBy: 'Anna K.',
    },
    {
      id: '019aa0c0-0000-7000-8000-000000000302',
      email: 'olek.b.long.address.for.the.depot.floor@gmail.com',
      role: 'Owner',
      createdAt: ago(9),
      invitedBy: 'Ewa N.',
    },
  ];
  protected readonly everyInvitation = () => true;
  protected readonly inviteRoles = ['Member', 'Admin', 'Owner'] as const;
  /** Every project of a person, as GET /users/:id/projects answers: Maja W. is in thirty, so her list has Find a project. */
  protected readonly projectsOf = (id: string): Promise<readonly PersonProject[]> => {
    const first: PersonProject[] = [
      { key: 'YRD', name: 'Yard checks', role: 'Member' },
      { key: 'DSP', name: 'Dispatch', role: 'Viewer' },
      { key: 'DPF', name: 'Depot floor', role: 'Viewer' },
    ];
    const places = ['North', 'Harbour', 'Bridge', 'River', 'Hill', 'Mill'];
    const works = ['depot', 'yard', 'returns', 'cold store', 'fleet'];
    const rest = places.flatMap((place) =>
      works.map((work): PersonProject => ({
        key: `${place.slice(0, 2)}${work.slice(0, 1)}`.toUpperCase(),
        name: `${place} ${work}`,
        role: 'Viewer',
      })),
    );
    const by: Record<string, readonly PersonProject[]> = {
      [this.table[2]?.id ?? '']: [...first, ...rest],
      [this.table[3]?.id ?? '']: [first[2]!, first[1]!].map((project) => ({
        ...project,
        role: 'Member',
      })),
      [this.table[4]?.id ?? '']: [first[1]!],
    };
    return Promise.resolve(by[id] ?? []);
  };
  protected readonly tableActions = (person: UserListItem) =>
    rowActions({ id: this.table[0]?.id ?? '', role: 'Owner' }, person, 1);
  protected readonly member = signal('Member');
  protected readonly admin = signal('Admin');
  protected readonly longRoles: readonly SelectOption<string>[] = [
    { value: 'a', label: 'Project administrator for the maintenance crew' },
    { value: 'b', label: 'Observer' },
  ];
  protected readonly longRole = signal('a');
  protected readonly query = signal('');
  protected readonly compact = signal('Jan');
  protected readonly answer = signal($localize`none yet`);
  private readonly todo = viewChild.required<TemplateRef<unknown>>('todo');
  private readonly progress = viewChild.required<TemplateRef<unknown>>('progress');
  private readonly review = viewChild.required<TemplateRef<unknown>>('review');
  private readonly done = viewChild.required<TemplateRef<unknown>>('done');
  protected readonly statuses = computed<readonly FilterOption[]>(() => [
    { value: 'To do', label: $localize`To do`, glyph: this.todo() },
    { value: 'In progress', label: $localize`In progress`, glyph: this.progress() },
    { value: 'Code review', label: $localize`Code review`, glyph: this.review() },
    { value: 'Done', label: $localize`Done`, glyph: this.done() },
  ]);
  protected readonly status = signal<readonly string[]>(['In progress', 'Code review']);
  protected readonly types = [$localize`Bug`, $localize`Story`, $localize`Task`, $localize`Epic`];
  protected readonly labels: readonly FilterOption[] = ['auth', 'tablet', 'telemetry'].map(
    (value) => ({ value, label: value }),
  );
  protected readonly missingLabels = ['legacy-sync'];
  protected readonly label = signal<readonly string[]>(['legacy-sync']);
  protected readonly sprints: readonly FilterOption[] = [
    { value: 'backlog', label: $localize`Backlog` },
    { value: '14', label: $localize`Route stability · active` },
    { value: '15', label: $localize`Depot floor` },
  ];
  protected readonly sprint = signal<readonly string[]>(['14']);
  /** The pill names a sprint without "· active", as the issue list's does. */
  protected readonly sprintNames = computed(() =>
    this.sprint().map(
      (value) =>
        ({ backlog: $localize`Backlog`, '14': $localize`Route stability` })[value] ??
        $localize`Depot floor`,
    ),
  );
  protected readonly labelNames = computed(() =>
    this.label().map((value) =>
      this.missingLabels.includes(value) ? $localize`${value}:value: (not found)` : value,
    ),
  );
  private readonly anna = person('1', 'Anna K.');
  protected readonly assignees: readonly FilterOption[] = [
    { value: 'me', label: $localize`Me` },
    { value: 'none', label: $localize`Unassigned` },
    ...this.people.map((option) => ({ value: option.value ?? '', label: option.label })),
  ];
  protected readonly assignee = signal<readonly string[]>(['me']);
  protected readonly assigneeNames = computed(() =>
    this.assignee().map(
      (value) => this.assignees.find((option) => option.value === value)?.label ?? value,
    ),
  );
  protected readonly faces = computed<readonly FilterFace[]>(() => [
    { person: this.anna, pressed: this.assignee().includes('me'), label: $localize`Me` },
    ...this.people
      .filter((option) => option.value && this.assignee().includes(option.value))
      .map((option) => {
        const chosen = option.person as PersonRef;
        return { person: chosen, pressed: true, label: chosen.name };
      }),
  ]);
  private readonly longPeople = [
    person('3', 'Jan S. – test account for the maintenance crew'),
    person('6', 'Olek Bartłomiejczyk-Wiśniewski'),
    person('7', 'Ewa Nowakowska-Zielińska'),
  ];
  protected readonly longNames = [$localize`Me`, ...this.longPeople.map((each) => each.name)];
  protected readonly longFaces: readonly FilterFace[] = [
    { person: this.anna, pressed: true, label: $localize`Me` },
    ...this.longPeople.map((each) => ({ person: each, pressed: true, label: each.name })),
  ];
  protected readonly summary = $localize`Showing issues assigned to Anna K.`;
  protected readonly signInUrl = 'https://wilco.example.com/sign-in';

  protected toggle(id: string): void {
    const value = id === this.anna.id ? 'me' : id;
    this.assignee.update((values) =>
      values.includes(value) ? values.filter((each) => each !== value) : [...values, value],
    );
  }

  protected async promote(): Promise<void> {
    const yes = await this.dialog.confirm({
      heading: $localize`Make Jan S. an Owner?`,
      body: $localize`Owners can do everything, including changing your role and disabling you.`,
      action: $localize`Make Jan S. an Owner`,
      tone: 'default',
    });
    this.answer.set(yes ? $localize`promote` : $localize`cancel`);
  }
}
