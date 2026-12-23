import { CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, LOCALE_ID, computed, inject, input, output, signal } from '@angular/core';
import type { Invitation, OrganisationRole, PersonAssistant, UserListItem } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import {
  MENU_POSITIONS,
  MenuHeld,
  MenuItem,
  MenuPanel,
  margined,
  menuRoom,
} from '../ui/atoms/menu';
import { formatDate } from '../ui/format/date';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { Select, type SelectOption } from '../ui/molecules/select';
import { PersonProjects, type ProjectsLoader } from './person-projects';
import { ROLE_NAMES } from './role-names';
import type { RowActions } from './row-actions';

/** When a person was last here, as People's table says it (connect and people design, round 3): "Today", "Yesterday", "3 days ago", "2 weeks ago", then the day ("11 Nov"); "Never signed in" when never. */
export function seenWords(iso: string | null | undefined, now: Date, locale = 'en-US'): string {
  if (!iso) return $localize`Never signed in`;
  const at = new Date(iso);
  const days = Math.max(0, calendarDays(at, now));
  if (days === 0) return $localize`Today`;
  if (days === 1) return $localize`Yesterday`;
  const say = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  if (days < 7) return say.format(-days, 'day');
  if (days < 28) return say.format(-Math.floor(days / 7), 'week');
  return lastChange(at, now, locale);
}

/** The assistant's name as the server worked it out (the name its client gave itself, else the one it registered under), or "An assistant" when it gave none. */
export const assistantName = (assistant: PersonAssistant): string =>
  assistant.name ?? $localize`An assistant`;

/** "Invited today by Anna K.", the day as Last seen words it: today, yesterday, "3 days ago", "2 weeks ago", then the day. */
export function invitedWords(invitation: Invitation, now: Date, locale = 'en-US'): string {
  const by = invitation.invitedBy;
  const at = new Date(invitation.createdAt);
  const days = Math.max(0, calendarDays(at, now));
  if (days === 0) return $localize`Invited today by ${by}:name:`;
  if (days === 1) return $localize`Invited yesterday by ${by}:name:`;
  const say = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const when =
    days < 7
      ? say.format(-days, 'day')
      : days < 28
        ? say.format(-Math.floor(days / 7), 'week')
        : lastChange(at, now, locale);
  return $localize`Invited ${when}:when: by ${by}:name:`;
}

const DAY = 86_400_000;
/** "Not seen for 2 weeks": no visit in the last 14 days, or never one. */
export const away = (person: UserListItem, now: Date) =>
  !person.lastSeenAt || now.getTime() - Date.parse(person.lastSeenAt) >= 14 * DAY;

export type PeopleSort = 'name' | 'role' | 'seen' | 'assistant' | 'projects' | 'joined';

const ROLE_ORDER: Record<OrganisationRole, number> = { Owner: 0, Admin: 1, Member: 2 };
const ALL_ROLES: readonly OrganisationRole[] = ['Owner', 'Admin', 'Member'];
const newest = (iso: string | null | undefined) => (iso ? -Date.parse(iso) : null);

/** The stacked table's Sort, as the Ideas list's: each item says its way, every column both ways, one phrase each. */
const SORTS: readonly { sort: PeopleSort; reversed: boolean; label: string }[] = [
  { sort: 'name', reversed: false, label: $localize`Person, A to Z` },
  { sort: 'name', reversed: true, label: $localize`Person, Z to A` },
  { sort: 'role', reversed: false, label: $localize`Role, Owner first` },
  { sort: 'role', reversed: true, label: $localize`Role, Member first` },
  { sort: 'seen', reversed: false, label: $localize`Last seen, most recent first` },
  { sort: 'seen', reversed: true, label: $localize`Last seen, least recent first` },
  { sort: 'assistant', reversed: false, label: $localize`Assistant, A to Z` },
  { sort: 'assistant', reversed: true, label: $localize`Assistant, Z to A` },
  { sort: 'projects', reversed: false, label: $localize`Projects, A to Z` },
  { sort: 'projects', reversed: true, label: $localize`Projects, Z to A` },
  { sort: 'joined', reversed: false, label: $localize`Joined, newest first` },
  { sort: 'joined', reversed: true, label: $localize`Joined, oldest first` },
];

/** What each column sorts by, in its natural order: A to Z, Owner first, seen most recently first, newest first; null for an empty cell, which sorts last either way. */
const KEYS: Record<PeopleSort, (person: UserListItem) => string | number | null> = {
  name: (person) => person.name,
  role: (person) => ROLE_ORDER[person.organisationRole],
  seen: (person) => newest(person.lastSeenAt),
  assistant: (person) => (person.assistant ? assistantName(person.assistant) : null),
  // "Every project" (an Owner or Admin) before any key, "No projects" last.
  projects: (person) =>
    ['Owner', 'Admin'].includes(person.organisationRole)
      ? ''
      : person.projects?.length
        ? person.projects.join(' ')
        : null,
  joined: (person) => newest(person.joinedAt),
};

/** People as an Owner or Admin sees them (connect and people design, round 3, option A): a real table with the person (face, name, "You", "Disabled 12 Nov", email), the role as quiet words that open the role menu, when they were last seen, their latest assistant, up to three of their projects as tiles (`PersonProjects`) and the day they joined; "More for Piotr" at the row's end. A header sorts by its column (`aria-sort`), again turns it round; Last seen, most recent first, by default. Below 960 px of sheet each person becomes label and value lines, and the headers' sort is one "Sort: Last seen, most recent first" control over them (the Ideas list's). Presentational, as `PersonRow`: a choice is emitted and the role shown stays the one the server last said. */
@Component({
  selector: 'app-people-table',
  imports: [
    ButtonDirective,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemRadio,
    Chip,
    Face,
    Icon,
    MenuHeld,
    MenuPanel,
    MenuItem,
    PersonProjects,
    Select,
  ],
  styleUrls: ['./people-table.css', './more-button.css', './people-sort.css'],
  template: `
    <!-- Stacked (under 960 px of sheet) the headers go: their sort is this one control, the Ideas list's Sort, its menu each column both ways in words. -->
    <div class="sorting">
      <!-- Twelve items: the menu takes the room it has on the larger side and scrolls past it, never past the window's edge (the Ideas list's Sort, menuRoom()). -->
      <button
        #sortButton
        type="button"
        appButton="ghost"
        size="md"
        [cdkMenuTriggerFor]="sortMenu"
        [cdkMenuPosition]="sortPositions"
        (cdkMenuOpened)="sortRoom.set(menuRoom(sortButton))"
      >
        <span
          ><ng-container i18n>Sort:</ng-container>&ngsp;<b>{{ sortWords() }}</b></span
        >
      </button>
    </div>
    <ng-template #sortMenu>
      <div
        cdkMenu
        appMenuPanel
        class="sort-menu"
        [style.--menu-room.px]="sortRoom()"
        aria-label="Sort"
        i18n-aria-label
      >
        <p class="heading" aria-hidden="true" i18n>Sort</p>
        @for (choice of sorts; track choice.label) {
          <button
            type="button"
            cdkMenuItemRadio
            appMenuItem
            [cdkMenuItemChecked]="sort() === choice.sort && reversed() === choice.reversed"
            (cdkMenuItemTriggered)="sort.set(choice.sort); reversed.set(choice.reversed)"
          >
            {{ choice.label }}
          </button>
        }
      </div>
    </ng-template>
    <table aria-labelledby="people-list">
      <colgroup>
        <col class="w-who" />
        <col class="w-role" />
        <col class="w-seen" />
        <col class="w-ai" />
        <col class="w-keys" />
        <col class="w-joined" />
        <col class="w-more" />
      </colgroup>
      <thead>
        <tr>
          @for (column of columns; track column.key) {
            <th [attr.aria-sort]="ariaSort(column.key)">
              <button type="button" class="sort" (click)="sortBy(column.key)">
                {{ column.label }}
                @if (sort() === column.key) {
                  <app-icon [name]="reversed() ? 'arrow-up' : 'arrow-down'" [size]="12" />
                }
              </button>
            </th>
          }
          <th><span class="tw:sr-only" i18n>Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <!-- Invited people first, whatever the sort: they wait for someone (sign-in invitations design, "The People page", option A). -->
        @for (invitation of invitations(); track invitation.id) {
          <tr class="invited">
            <td class="who">
              <div class="person">
                <span class="invitee" aria-hidden="true">@</span>
                <div class="names">
                  <span class="line">
                    <!-- The address breaks before "@" or "." first, and inside a part only when the part alone is wider than the cell. -->
                    <b class="name">
                      @for (part of emailParts(invitation.email); track $index) {
                        @if (!$first) {
                          <wbr />
                        }
                        <span>{{ part }}</span>
                      }
                    </b>
                    <app-chip i18n>Invited</app-chip>
                  </span>
                  <span class="sub">{{ invited(invitation) }}</span>
                </div>
              </div>
            </td>
            <td class="role" [attr.data-label]="labels.role">{{ roleNames[invitation.role] }}</td>
            <td [attr.data-label]="labels.seen">
              <span class="none">{{ seen(null) }}</span>
            </td>
            <td class="blank"><span aria-hidden="true">–</span></td>
            <td class="blank"><span aria-hidden="true">–</span></td>
            <td class="blank"><span aria-hidden="true">–</span></td>
            <td class="more">
              @if (cancellable()(invitation)) {
                <button
                  type="button"
                  [cdkMenuTriggerFor]="invitationMore"
                  [cdkMenuTriggerData]="{ $implicit: invitation }"
                  [appMenuHeld]="busy().has(invitation.id)"
                  [cdkMenuPosition]="positions"
                  [attr.aria-label]="moreLabel(invitation.email)"
                  [attr.aria-disabled]="busy().has(invitation.id) ? 'true' : null"
                >
                  <app-icon name="more" />
                </button>
              }
            </td>
          </tr>
        }
        @for (person of sorted(); track person.id) {
          @let actions = actionsFor()(person);
          @let off = person.disabledAt !== null;
          <tr [class.off]="off">
            <td class="who">
              <div class="person">
                <app-face [person]="person" [size]="32" decorative />
                <div class="names">
                  <span class="line">
                    <b class="name">{{ person.name }}</b>
                    @if (person.id === me()) {
                      <app-chip i18n>You</app-chip>
                    }
                    @if (person.disabledAt; as at) {
                      <app-chip tone="quiet" i18n
                        >Disabled <time [attr.datetime]="at">{{ day(at) }}</time></app-chip
                      >
                    }
                  </span>
                  @if (person.email; as email) {
                    <!-- An email breaks only before "@" or ".", never inside a word. -->
                    <span class="sub email">
                      @for (part of emailParts(email); track $index) {
                        @if (!$first) {
                          <wbr />
                        }
                        <span>{{ part }}</span>
                      }
                    </span>
                  }
                </div>
              </div>
            </td>
            <td class="role" [attr.data-label]="labels.role">
              @let menu = roleMenu(person, actions);
              @if (menu) {
                <app-select
                  look="property"
                  snug
                  [options]="menu.options"
                  [value]="person.organisationRole"
                  controlled
                  (picked)="pick(person, $event)"
                  [note]="menu.note"
                  [menuMin]="300"
                  [label]="roleLabel(person)"
                  [busy]="busy().has(person.id)"
                />
              } @else {
                <span class="plain">{{ roleNames[person.organisationRole] }}</span>
              }
            </td>
            <td [attr.data-label]="labels.seen">
              <span class="seen">
                @if (person.lastSeenAt && !off && seenToday(person.lastSeenAt)) {
                  <span class="here" aria-hidden="true"></span>
                }
                @if (person.lastSeenAt; as at) {
                  <time [attr.datetime]="at">{{ seen(at) }}</time>
                } @else {
                  <span class="none">{{ seen(null) }}</span>
                }
              </span>
            </td>
            <td [attr.data-label]="labels.assistant">
              @if (person.assistant; as assistant) {
                @let name = assistantName(assistant);
                <span class="client">
                  <app-icon
                    [name]="name === 'Claude Desktop' ? 'desktop' : 'terminal'"
                    [size]="14"
                  />
                  {{ name }}
                </span>
              } @else {
                <span class="none" i18n>No assistant yet</span>
              }
            </td>
            <td class="projects" [attr.data-label]="labels.projects">
              <app-person-projects [person]="person" [load]="projectsOf()" />
            </td>
            <td [attr.data-label]="labels.joined">
              @if (person.joinedAt; as at) {
                <time [attr.datetime]="at">{{ day(at) }}</time>
              }
            </td>
            <td class="more">
              @if (actions.disable || actions.enable) {
                <button
                  type="button"
                  [cdkMenuTriggerFor]="more"
                  [cdkMenuTriggerData]="{ $implicit: person, actions }"
                  [appMenuHeld]="busy().has(person.id)"
                  [cdkMenuPosition]="positions"
                  [attr.aria-label]="moreLabel(person.name)"
                  [attr.aria-disabled]="busy().has(person.id) ? 'true' : null"
                >
                  <app-icon name="more" />
                </button>
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
    <ng-template #invitationMore let-invitation>
      <div cdkMenu appMenuPanel class="row-menu">
        <button
          type="button"
          cdkMenuItem
          appMenuItem
          (cdkMenuItemTriggered)="later(cancelInvitation, invitation)"
          i18n
        >
          Cancel invitation
        </button>
      </div>
    </ng-template>
    <ng-template #more let-person let-actions="actions">
      <div cdkMenu appMenuPanel class="row-menu">
        @if (actions.disable) {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            tone="danger"
            (cdkMenuItemTriggered)="later(disable, person)"
            i18n
          >
            Disable {{ person.name }}…
          </button>
        }
        @if (actions.enable) {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            (cdkMenuItemTriggered)="later(enable, person)"
            i18n
          >
            Enable {{ person.name }}
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class PeopleTable {
  readonly people = input.required<readonly UserListItem[]>();
  /** What each row offers its viewer (`rowActions`). */
  readonly actionsFor = input.required<(person: UserListItem) => RowActions>();
  /** The signed-in person's id. */
  readonly me = input<string>();
  /** Every project of a person, asked when their Projects list opens. */
  readonly projectsOf = input.required<ProjectsLoader>();
  /** The people and invitations a change is on its way for, by id. */
  readonly busy = input<ReadonlySet<string>>(new Set());
  /** Open invitations, drawn first as rows of their own. */
  readonly invitations = input<readonly Invitation[]>([]);
  /** Whether the viewer may cancel an invitation: an Admin may not cancel an Owner's. */
  readonly cancellable = input<(invitation: Invitation) => boolean>(() => false);
  readonly role = output<{ person: UserListItem; role: OrganisationRole }>();
  readonly cancelInvitation = output<Invitation>();
  readonly disable = output<UserListItem>();
  readonly enable = output<UserListItem>();

  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly positions = MENU_POSITIONS;
  protected readonly roleNames = ROLE_NAMES;
  protected readonly assistantName = assistantName;
  protected readonly labels = {
    role: $localize`Role`,
    seen: $localize`Last seen`,
    assistant: $localize`Assistant`,
    projects: $localize`Projects`,
    joined: $localize`Joined`,
  };
  protected readonly columns: readonly { key: PeopleSort; label: string }[] = [
    { key: 'name', label: $localize`Person` },
    { key: 'role', label: this.labels.role },
    { key: 'seen', label: this.labels.seen },
    { key: 'assistant', label: this.labels.assistant },
    { key: 'projects', label: this.labels.projects },
    { key: 'joined', label: this.labels.joined },
  ];

  readonly sort = signal<PeopleSort>('seen');
  /** The column's natural order turned round. */
  readonly reversed = signal(false);
  protected readonly sorted = computed(() => {
    const key = KEYS[this.sort()];
    const sign = this.reversed() ? -1 : 1;
    const compare = (a: UserListItem, b: UserListItem) => {
      const [x, y] = [key(a), key(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return sign * (typeof x === 'number' ? x - Number(y) : x.localeCompare(String(y)));
    };
    return [...this.people()].sort((a, b) => compare(a, b) || a.name.localeCompare(b.name));
  });

  protected sortBy(column: PeopleSort): void {
    if (this.sort() === column) this.reversed.update((back) => !back);
    else {
      this.sort.set(column);
      this.reversed.set(false);
    }
  }

  protected readonly sorts = SORTS;
  protected readonly sortPositions = margined(MENU_POSITIONS);
  protected readonly sortRoom = signal<number | null>(null);
  protected readonly menuRoom = menuRoom;
  /** The sort in words, for the stacked table's Sort. */
  protected readonly sortWords = computed(
    () =>
      SORTS.find((each) => each.sort === this.sort() && each.reversed === this.reversed())!.label,
  );

  /** Last seen and Joined run newest first, the others A to Z, Owner first. */
  protected ariaSort(column: PeopleSort): string | null {
    if (this.sort() !== column) return null;
    const newestFirst = column === 'seen' || column === 'joined';
    return newestFirst !== this.reversed() ? 'descending' : 'ascending';
  }

  /** The role menu, or null for plain words (a disabled person). The roles the viewer may give are offered; where none may be (the last active Owner, an Owner seen by an Admin) every role is shown, the others quiet, with the reason after them. */
  protected roleMenu(
    person: UserListItem,
    actions: RowActions,
  ): { options: SelectOption<OrganisationRole>[]; note?: string } | null {
    const option = (value: OrganisationRole, disabled = false) => ({
      value,
      label: ROLE_NAMES[value],
      disabled,
    });
    if (actions.roles.length && !actions.locked)
      return { options: actions.roles.map((value) => option(value)) };
    if (!actions.reason) return null;
    return {
      options: ALL_ROLES.map((value) => option(value, value !== person.organisationRole)),
      note: actions.reason,
    };
  }

  protected seen(iso: string | null): string {
    return seenWords(iso, this.now(), this.locale);
  }

  protected seenToday(iso: string): boolean {
    return calendarDays(new Date(iso), this.now()) <= 0;
  }

  protected day(iso: string): string {
    const at = new Date(iso);
    const thisYear = at.getFullYear() === this.now().getFullYear();
    return formatDate(at, thisYear ? 'd MMM' : 'd MMM y', this.locale);
  }

  protected emailParts(email: string): string[] {
    return email.split(/(?=[@.])/);
  }

  protected roleLabel(person: UserListItem): string {
    return $localize`Role of ${person.name}:name:`;
  }

  protected moreLabel(name: string): string {
    return $localize`More for ${name}:name:`;
  }

  protected invited(invitation: Invitation): string {
    return invitedWords(invitation, this.now(), this.locale);
  }

  protected pick(person: UserListItem, role: OrganisationRole): void {
    if (role === person.organisationRole) return;
    this.later(this.role, { person, role });
  }

  /** Emits once the menu has closed and put focus back on its trigger, so a dialog the page opens returns focus there. */
  protected later<T>(event: { emit(value: T): void }, value: T): void {
    queueMicrotask(() => event.emit(value));
  }
}
