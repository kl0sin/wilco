import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Face } from '../people/face';
import { SessionStore } from '../session/session.store';
import { ThemeService, type ThemeChoice } from '../theme/theme.service';

@Component({
  selector: 'app-user-menu',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuGroup, CdkMenuItem, CdkMenuItemRadio, Face],
  templateUrl: './user-menu.html',
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .trigger {
      display: flex;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      cursor: pointer;
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 240px;
      padding: 8px;
      border-radius: 12px;
      background: var(--panel);
      box-shadow: var(--panel-shadow);
      color: var(--text);
    }
    .who {
      display: flex;
      flex-direction: column;
      padding: 4px 10px 8px;
    }
    .name {
      font-size: 14px;
      font-weight: 600;
    }
    .email {
      font-size: 12px;
      color: var(--text3);
    }
    .failed {
      margin: 0;
      font-size: 12px;
      color: var(--danger-text);
    }
    [role='group'] {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .item {
      display: flex;
      align-items: center;
      height: 32px;
      padding: 0 10px;
      border: 0;
      border-radius: 8px;
      background: none;
      font: inherit;
      color: var(--text2);
      text-align: left;
      cursor: pointer;
    }
    .item[aria-checked='true'] {
      background: var(--ink);
      box-shadow: inset 0 0 0 1px var(--ink-ring);
      color: var(--on-ink);
      font-weight: 600;
    }
  `,
})
export class UserMenu {
  private readonly store = inject(SessionStore);
  private readonly theme = inject(ThemeService);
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
  protected readonly options: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: $localize`System` },
    { value: 'light', label: $localize`Light` },
    { value: 'dark', label: $localize`Dark` },
  ];

  protected pick(choice: ThemeChoice): void {
    this.theme.set(choice);
  }

  /** The menu closes on the click; when the sign-out fails it opens again, and the top bar says so. */
  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) return;
    this.signOutFailed.set(true);
    this.trigger()?.open();
  }
}
