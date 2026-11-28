import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, inject, signal, viewChild } from '@angular/core';
import { Icon, type IconName } from '../ui/atoms/icon';
import { MenuItem, MenuPanel } from '../ui/atoms/menu';
import { Face } from '../ui/atoms/face';
import { SessionStore } from '../session/session.store';
import { themeOptions } from '../theme/theme-options';
import { ThemeService, type ThemeChoice } from '../theme/theme.service';

/** Upward from the account row, so it never covers the page (overlays mockup); under it when there is no room above. */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
];

let menus = 0;

/** The account row at the foot of the sidebar and its menu (design 2026-11-23, overlays mockup): the person's face, name and email; the menu repeats them, then a labelled "Theme" row of Light, Dark and Auto (Auto follows the system and says so; the change grows as a circle of light from the chosen item), then Sign out. The organisation's pages that lived here are in the sidebar now. */
@Component({
  selector: 'app-user-menu',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemRadio,
    Face,
    Icon,
    MenuPanel,
    MenuItem,
  ],
  templateUrl: './user-menu.html',
  styleUrl: './user-menu.css',
})
export class UserMenu {
  private readonly store = inject(SessionStore);
  private readonly theme = inject(ThemeService);
  private readonly trigger = viewChild(CdkMenuTrigger);
  protected readonly person = this.store.person;
  protected readonly choice = this.theme.choice;
  /** The server did not confirm the last sign-out: the person is still signed in. */
  protected readonly signOutFailed = signal(false);
  protected readonly positions = POSITIONS;
  protected readonly options = themeOptions();
  protected readonly icons: Record<ThemeChoice, IconName> = {
    light: 'sun',
    dark: 'moon',
    system: 'auto',
  };
  protected readonly themeId = `wl-theme-${++menus}`;

  protected pick(choice: ThemeChoice, from: Element): void {
    this.theme.set(choice, from);
  }

  /** The menu closes on the click; when the sign-out fails it opens again, and the row says so. */
  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) return;
    this.signOutFailed.set(true);
    this.trigger()?.open();
  }
}
