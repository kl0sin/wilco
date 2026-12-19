import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PortalMe } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { OrgMark, PersonDisc } from './portal-marks';

/** The portal's slim header (customer-service prototype): the organisation's mark and name with "Support", leading to the portal's start, and the person's menu (their name, address and company, then Sign out). In a team member's preview, Sign out is there but unavailable: it would end the team member's own session. A preview of no one in particular is drawn as the company. */
@Component({
  selector: 'app-portal-header',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Icon,
    MenuItem,
    MenuPanel,
    OrgMark,
    PersonDisc,
    RouterLink,
  ],
  template: `
    @let me = this.me();
    <div class="in">
      <a class="org" routerLink="/support"
        ><app-org-mark [name]="me.organisation.name" /><span
          ><b>{{ me.organisation.name }}</b
          >&ngsp;<span class="quiet" i18n>Support</span></span
        ></a
      >
      <span class="grow"></span>
      <button type="button" class="me" [cdkMenuTriggerFor]="menu" [cdkMenuPosition]="positions">
        <app-person-disc [name]="who()" [size]="28" /><span class="name">{{ who() }}</span
        ><app-icon name="chevron-down" [size]="10" />
      </button>
      <ng-template #menu>
        <div appMenuPanel class="panel">
          <p class="card-of">
            <b>{{ who() }}</b>
            @if (me.email) {
              <span>{{ me.email }}</span>
            }
            <span>{{ me.company.name }}</span>
          </p>
          <div cdkMenu class="items">
            <button
              type="button"
              appMenuItem
              cdkMenuItem
              [cdkMenuItemDisabled]="me.preview !== null"
              (cdkMenuItemTriggered)="signOut.emit()"
            >
              <app-icon name="sign-out" [size]="16" /><span i18n>Sign out</span>
            </button>
          </div>
        </div>
      </ng-template>
    </div>
  `,
  styles: `
    /* The header's ends line up with the page under it at every width: the shell's --portal-max and --portal-pad. */
    :host {
      --portal-head: 60px;
      --portal-menu: 280px;
      --one: 1px;
      display: block;
      background: var(--canvas);
      box-shadow: var(--divider-below);
    }
    .in {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      box-sizing: border-box;
      min-block-size: var(--portal-head);
      max-inline-size: var(--portal-max, none);
      margin-inline: auto;
      padding-inline: var(--portal-pad, var(--space-32));
    }
    .org {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--control-lg);
      color: var(--text);
      text-decoration: none;
    }
    .org b {
      font-weight: var(--fw-strong);
    }
    .quiet {
      margin-inline-start: var(--space-4);
      color: var(--text2);
    }
    .grow {
      flex: 1;
    }
    .me {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--control-lg);
      padding: 0 var(--space-8) 0 var(--space-4);
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: var(--fw-semibold);
      cursor: pointer;
    }
    .me:hover,
    .me[aria-expanded='true'] {
      background: var(--hover);
    }
    .me app-icon {
      color: var(--text3);
    }
    .panel {
      inline-size: var(--portal-menu);
      max-inline-size: calc(100vw - 2 * var(--gutter-narrow));
    }
    .card-of {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: var(--space-8) var(--space-10) var(--space-12);
      box-shadow: var(--divider-below);
      font-size: var(--fs-small);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .card-of b {
      color: var(--text);
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .items {
      display: flex;
      flex-direction: column;
      padding-block-start: var(--space-8);
    }
    @media (width < 640px) {
      .in {
        padding-inline: var(--portal-pad, var(--gutter-narrow));
      }
      .name {
        position: absolute;
        inline-size: var(--one);
        block-size: var(--one);
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
})
export class PortalHeader {
  readonly me = input.required<PortalMe>();
  readonly signOut = output();
  protected readonly positions = MENU_POSITIONS;
  protected readonly who = computed(() => this.me().person?.name ?? this.me().company.name);
}
