import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '../ui/format/date';
import { Component, LOCALE_ID, computed, inject, input, output, viewChild } from '@angular/core';
import type { OrganisationRole, PersonAssistant, UserListItem } from '@wilco/contracts';
import { clientDisplayName, connectionName } from '../connect/clients';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { NOW } from '../ui/format/now';
import { daysAgo } from '../ui/format/relative-time';
import { Select, type SelectOption } from '../ui/molecules/select';
import { ROLE_NAMES } from './role-names';
import type { RowActions } from './row-actions';

/** An assistant by the name people know it by: the name its MCP client gave itself ("Claude Code"), else the name "Your connections" shows. */
function assistantName(assistant: PersonAssistant): string {
  if (assistant.lastClient) return clientDisplayName(assistant.lastClient);
  return connectionName({
    kind: assistant.clientName === null ? 'token' : 'sign-in',
    clientName: assistant.clientName,
    name: assistant.name,
  });
}

/** One person on the people screen (people mockup): face, name, "You", their email for Owners and Admins, "Disabled 12 Nov"; for Owners and Admins also when they were last seen and their latest assistant (connect and people design, option A: two columns, which go under the email as one line on a sheet under 1000 px and on a phone; the `cols` class is the switch); their role as a select ("Role of Piotr") or as a badge with its reason as visible text under it; and "More for Piotr" with Disable or Enable, as `rowActions` decides. It changes nothing itself: a choice is emitted and the select goes back to the role the server last said, which a new `person` replaces once the server answers (never optimistic, decision 38). While `busy` the select keeps the old role and says so, and More does not open, so two requests never race on one row. */
@Component({
  selector: 'app-person-row',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    DatePipe,
    Chip,
    Face,
    Icon,
    MenuHeld,
    MenuPanel,
    MenuItem,
    Select,
  ],
  host: { '[class.off]': 'person().disabledAt !== null', '[class.cols]': 'facts() !== null' },
  styleUrl: './row.css',
  template: `
    @let person = this.person();
    <div class="who">
      <app-face [person]="person" [size]="32" decorative />
      <div class="names">
        <span class="line">
          <b class="name">{{ person.name }}</b>
          @if (you()) {
            <app-chip i18n>You</app-chip>
          }
        </span>
        @if (person.email; as email) {
          <span class="sub">{{ email }}</span>
        }
        @if (person.disabledAt; as at) {
          <span class="sub" i18n
            >Disabled <time [attr.datetime]="at">{{ at | date: 'd MMM' }}</time></span
          >
        }
        @if (facts(); as facts) {
          <span class="facts"
            ><span>{{ facts.seen }}</span
            ><span>{{ facts.assistant }}</span></span
          >
        }
      </div>
    </div>
    @if (facts(); as facts) {
      <div class="seen">{{ facts.seen }}</div>
      <div class="ai" [class.none]="!facts.connected">
        @if (facts.connected) {
          <app-icon name="beacon" />
        }
        <span>{{ facts.assistant }}</span>
      </div>
    }
    <div class="role">
      @if (actions().roles.length) {
        <app-select
          [options]="roleOptions()"
          [value]="person.organisationRole"
          (valueChange)="pick($event)"
          [label]="roleLabel()"
          [busy]="busy()"
          [disabled]="actions().locked"
          [disabledReason]="actions().reason ?? undefined"
        />
      } @else {
        <app-chip tone="role">{{ roleNames[person.organisationRole] }}</app-chip>
        @if (actions().reason; as reason) {
          <p class="note">{{ reason }}</p>
        }
      }
    </div>
    <div class="more">
      @if (actions().disable || actions().enable) {
        <button
          type="button"
          [cdkMenuTriggerFor]="menu"
          [appMenuHeld]="busy()"
          [cdkMenuPosition]="positions"
          [attr.aria-label]="moreLabel()"
          [attr.aria-disabled]="busy() ? 'true' : null"
        >
          <app-icon name="more" />
        </button>
      }
    </div>
    <ng-template #menu>
      <div cdkMenu appMenuPanel class="row-menu">
        @if (actions().disable) {
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            tone="danger"
            (cdkMenuItemTriggered)="later(disable)"
            i18n
          >
            Disable {{ person.name }}…
          </button>
        }
        @if (actions().enable) {
          <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="later(enable)" i18n>
            Enable {{ person.name }}
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class PersonRow {
  readonly person = input.required<UserListItem>();
  readonly actions = input.required<RowActions>();
  /** The signed-in person's own row. */
  readonly you = input(false);
  /** A change of this person is on its way. */
  readonly busy = input(false);
  readonly role = output<OrganisationRole>();
  readonly disable = output<void>();
  readonly enable = output<void>();

  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** When the person was last seen and their latest assistant, in words; null where the server sent neither (a Member's list). */
  protected readonly facts = computed(() => {
    const { lastSeenAt, assistant } = this.person();
    if (lastSeenAt === undefined) return null;
    const now = this.now();
    const ago = (iso: string) => daysAgo(new Date(iso), now, this.locale);
    return {
      seen: lastSeenAt ? $localize`Seen ${ago(lastSeenAt)}:when:` : $localize`Never signed in`,
      assistant: assistant
        ? $localize`${assistantName(assistant)}:assistant:, used ${ago(assistant.usedAt)}:when:`
        : $localize`No assistant yet`,
      connected: !!assistant,
    };
  });

  protected readonly positions = MENU_POSITIONS;
  protected readonly roleNames = ROLE_NAMES;
  private readonly select = viewChild(Select<OrganisationRole>);
  protected readonly roleOptions = computed<readonly SelectOption<OrganisationRole>[]>(() =>
    this.actions().roles.map((value) => ({ value, label: ROLE_NAMES[value] })),
  );
  protected readonly roleLabel = computed(() => $localize`Role of ${this.person().name}:name:`);
  protected readonly moreLabel = computed(() => $localize`More for ${this.person().name}:name:`);

  /** Emits the choice and shows the role the server last said again, until a new `person` brings the answer. */
  protected pick(role: OrganisationRole): void {
    const current = this.person().organisationRole;
    if (role === current) return;
    this.select()?.value.set(current);
    this.later(this.role, role);
  }

  /** Emits once the select or the menu has closed and put focus back on its trigger, so a dialog the page opens returns focus there, not to an option or an item that is gone. */
  protected later<T>(event: { emit(value: T): void }, value?: T): void {
    queueMicrotask(() => event.emit(value as T));
  }
}
