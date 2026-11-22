import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { Face } from '../ui/atoms/face';
import { SessionStore } from '../session/session.store';
import { ThemeService, themeOptions, type ThemeChoice } from '../theme/theme.service';

@Component({
  selector: 'app-user-menu',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemRadio,
    ButtonDirective,
    Face,
    Icon,
    MenuPanel,
    MenuItem,
  ],
  templateUrl: './user-menu.html',
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    /* As large as the face it shows: a round hit area. */
    .trigger {
      --button-height: auto;
      --button-pad: 0;
    }
    .who {
      display: flex;
      flex-direction: column;
      padding: var(--space-4) var(--space-10) var(--space-8);
    }
    .name {
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .email {
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    .failed {
      margin: 0;
      font-size: var(--fs-caption);
      color: var(--danger-text);
    }
    /* The hairline between the theme and the two actions (connect mockup). */
    .separator {
      --separator-width: 1px;
      block-size: var(--separator-width);
      margin: var(--space-4) var(--space-2);
      background: var(--hairline2);
    }
    /* The places the menu takes the person to, in --text as the connect mockup draws them. */
    .place {
      color: var(--text);
      font-weight: var(--fw-ui);
    }
    [role='group'] {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
  `,
})
export class UserMenu {
  private readonly store = inject(SessionStore);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly trigger = viewChild(CdkMenuTrigger);
  protected readonly person = this.store.person;
  protected readonly choice = this.theme.choice;
  /** The server did not confirm the last sign-out: the person is still signed in. */
  protected readonly signOutFailed = signal(false);
  protected readonly label = computed(
    () => $localize`Signed in as ${this.person()?.name ?? ''}:name:`,
  );
  protected readonly positions = MENU_POSITIONS;
  protected readonly options = themeOptions();

  protected pick(choice: ThemeChoice): void {
    this.theme.set(choice);
  }

  /** Owners and Admins define the organisation's custom fields (plan M7 decision 29). */
  protected readonly definesFields = computed(() => this.store.can('defineFields', 'Organisation'));

  /** A button item, not a link: Enter and Space both take the person there (a link item navigates on Enter only, and Space closes the menu). */
  protected go(address: string): void {
    void this.router.navigateByUrl(address);
  }

  /** The menu closes on the click; when the sign-out fails it opens again, and the top bar says so. */
  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) return;
    this.signOutFailed.set(true);
    this.trigger()?.open();
  }
}
