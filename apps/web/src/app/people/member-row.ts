import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '../ui/format/date';
import { Component, computed, input, output, viewChild } from '@angular/core';
import type { ProjectMember, ProjectRole, Visibility } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { Select, type SelectOption } from '../ui/molecules/select';
import { ROLE_NAMES } from './role-names';

const PROJECT_ROLES: readonly ProjectRole[] = ['Admin', 'Member', 'Viewer'];

/** One member on a project's members screen (people-members mockup), drawn as the people row is. For a caller who administers the project: a role select ("Role of Piotr in Secret") and "More for Piotr" with Remove ("Remove…" when a dialog follows); otherwise the role as a badge. A disabled member keeps a badge (the server changes no role of someone who is not active) and Remove. A Viewer of an organisation project gets decision 4's note: everyone in the organisation already works there. It changes nothing itself: a choice is emitted and the select goes back to the role the server last said, which a new `member` replaces. */
@Component({
  selector: 'app-member-row',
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
  host: { '[class.off]': 'member().disabledAt !== null' },
  styleUrls: ['./row.css', './more-button.css'],
  template: `
    @let member = this.member();
    @let person = member.person;
    <div class="who">
      <app-face [person]="person" [size]="32" decorative />
      <div class="names">
        <span class="line">
          <b class="name">{{ person.name }}</b>
          @if (you()) {
            <app-chip i18n>You</app-chip>
          }
        </span>
        @if (member.email; as email) {
          <span class="sub">{{ email }}</span>
        }
        @if (member.disabledAt; as at) {
          <span class="sub" i18n
            >Disabled <time [attr.datetime]="at">{{ at | date: 'd MMM' }}</time></span
          >
        }
      </div>
    </div>
    <div class="role">
      @if (administers() && member.disabledAt === null) {
        <app-select
          [options]="roleOptions"
          [value]="member.role"
          (valueChange)="pick($event)"
          [label]="roleLabel()"
          [busy]="busy()"
        />
      } @else {
        <app-chip tone="role">{{ roleNames[member.role] }}</app-chip>
      }
      @if (changesNothing()) {
        <p class="note" i18n>Members of the organisation can already work in this project.</p>
      }
    </div>
    <div class="more">
      @if (administers()) {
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
        <button
          type="button"
          cdkMenuItem
          appMenuItem
          tone="danger"
          (cdkMenuItemTriggered)="later()"
        >
          @if (confirms()) {
            <ng-container i18n>Remove…</ng-container>
          } @else {
            <ng-container i18n>Remove</ng-container>
          }
        </button>
      </div>
    </ng-template>
  `,
})
export class MemberRow {
  readonly member = input.required<ProjectMember>();
  readonly project = input.required<{ name: string; visibility: Visibility }>();
  /** The caller is the project's Admin. */
  readonly administers = input(false);
  /** The signed-in person's own row. */
  readonly you = input(false);
  /** A change of this member is on its way. */
  readonly busy = input(false);
  /** Removing asks first (it ends their access): the item says so with "…". */
  readonly confirms = input(false);
  readonly role = output<ProjectRole>();
  readonly remove = output<void>();

  protected readonly positions = MENU_POSITIONS;
  protected readonly roleNames = ROLE_NAMES;
  protected readonly roleOptions: readonly SelectOption<ProjectRole>[] = PROJECT_ROLES.map(
    (value) => ({ value, label: ROLE_NAMES[value] }),
  );
  private readonly select = viewChild(Select<ProjectRole>);
  protected readonly roleLabel = computed(
    () => $localize`Role of ${this.member().person.name}:name: in ${this.project().name}:project:`,
  );
  protected readonly moreLabel = computed(
    () => $localize`More for ${this.member().person.name}:name:`,
  );
  /** Decision 4: in an organisation project a Viewer binding gives nothing everyone does not have already. */
  protected readonly changesNothing = computed(
    () =>
      this.project().visibility === 'organisation' &&
      this.member().role === 'Viewer' &&
      this.member().disabledAt === null,
  );

  /** Emits the choice and shows the role the server last said again, until a new `member` brings the answer; after the select has closed and put focus back on its trigger, so a dialog returns focus there. */
  protected pick(role: ProjectRole): void {
    const current = this.member().role;
    if (role === current) return;
    this.select()?.value.set(current);
    queueMicrotask(() => this.role.emit(role));
  }

  /** After the menu has closed and put focus back on More, so a dialog returns focus there. */
  protected later(): void {
    queueMicrotask(() => this.remove.emit());
  }
}
