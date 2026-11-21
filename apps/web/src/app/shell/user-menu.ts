import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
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
    .connect {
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
  /** Under the button, aligned to its right edge; above it when there is no room below. */
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
  ];
  protected readonly options = themeOptions();

  protected pick(choice: ThemeChoice): void {
    this.theme.set(choice);
  }

  /** A button item, not a link: Enter and Space both take the person there (a link item navigates on Enter only, and Space closes the menu). */
  protected connect(): void {
    void this.router.navigateByUrl('/connect');
  }

  /** The menu closes on the click; when the sign-out fails it opens again, and the top bar says so. */
  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) return;
    this.signOutFailed.set(true);
    this.trigger()?.open();
  }
}
