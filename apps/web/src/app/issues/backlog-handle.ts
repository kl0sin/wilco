import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output, viewChild } from '@angular/core';
import { Icon, type IconName } from '../ui/atoms/icon';
import { MENU_POSITIONS_START, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import type { MenuMove } from './placement';

/** A move of the Move to menu with its words ("Move up", "Sprint 14 · active", "Backlog"). */
export interface LabelledMove extends MenuMove {
  label: string;
}

/** The shortcut of a backlog row, on its link and its handle (plan decision 30). */
export const ROW_SHORTCUTS = 'Alt+ArrowUp Alt+ArrowDown';

const ICONS: Readonly<Record<Exclude<MenuMove['kind'], 'list'>, IconName>> = {
  up: 'arrow-up',
  down: 'arrow-down',
  top: 'to-top',
  bottom: 'to-bottom',
};

let handles = 0;

/** The handle of a backlog row (backlog-c frames 08, 15 to 17 and 26; plan decision 30): the drag handle (the list makes it CDK's) and a menu button named "Move FLT-531" that opens Move to, the way a keyboard, a switch, a voice or a touch reaches every place a drag can. Its items are the moves the list worked out, each only where it moves the row: one place up and down and the ends of the row's list, then, after a separator, every other list. A drag that just ended on it holds it, so the click that ends a drag does not open the menu. It lives in the row's lead cell, after the link, so it paints over the link's stretched hit area and comes after the link in the tab order. */
@Component({
  selector: 'app-backlog-handle',
  host: { '[class.open]': 'trigger().isOpen()' },
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, Icon, MenuHeld, MenuItem, MenuPanel],
  template: `
    <button
      type="button"
      class="handle"
      [attr.aria-label]="label()"
      [attr.aria-keyshortcuts]="shortcuts"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="positions"
      [appMenuHeld]="held()"
    >
      <app-icon name="grip" />
    </button>
    <ng-template #menu>
      <div appMenuPanel class="moves">
        <p class="heading" [id]="headingId" i18n>Move to</p>
        <div cdkMenu class="items" [attr.aria-labelledby]="headingId">
          @for (move of moves(); track $index; let first = $first) {
            @if (move.kind === 'list' && !first && moves()[$index - 1]?.kind !== 'list') {
              <div class="separator" role="separator"></div>
            }
            <button type="button" appMenuItem cdkMenuItem (cdkMenuItemTriggered)="pick.emit(move)">
              <span class="move"
                ><app-icon [name]="iconOf(move)" /><span>{{ move.label }}</span></span
              >
            </button>
          }
        </div>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      --handle: 24px;
      --handle-hit: var(--control-xxl);
      --handle-open-ring: inset 0 0 0 1.5px var(--select-ring);
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .handle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--handle);
      block-size: var(--handle);
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text2);
      cursor: grab;
      transition: var(--transition-colors);
    }
    .handle:hover,
    .handle[aria-expanded='true'] {
      background: var(--hover-veil);
      color: var(--text);
    }
    /* Open: the ring a button that opens a menu takes (backlog-c frame 15). */
    .handle[aria-expanded='true'] {
      box-shadow: var(--handle-open-ring);
    }
    /* Below the split the handle is the way to move a row (drag is off): a 44 px target for touch (backlog-c frame 24, mockups report C2-I1). */
    @media (width < 900px) {
      .handle {
        inline-size: var(--handle-hit);
        block-size: var(--handle-hit);
        cursor: pointer;
      }
    }
    /* As wide as the select's panel, as the status control's Move to (backlog-c frame 18: a long sprint name wraps inside it). */
    .moves {
      max-inline-size: var(--menu-min-width);
    }
    .heading {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-6);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .separator {
      margin: var(--space-4) var(--space-6);
      box-shadow: var(--divider);
      min-block-size: var(--space-2);
    }
    .move {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      padding-block: var(--space-6);
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    .move app-icon {
      margin-block-start: var(--space-2);
      color: var(--text2);
    }
    /* The 44 px touch row below the split, through the menu item's public height token. */
    @media (width < 900px) {
      .items {
        --menu-item-height: var(--control-xxl);
      }
    }
  `,
})
export class BacklogHandle {
  /** The row's key: the handle is named "Move FLT-531". */
  readonly key = input.required<string>();
  readonly moves = input.required<readonly LabelledMove[]>();
  /** A drag just ended: the click that may follow opens nothing. */
  readonly held = input(false);
  readonly pick = output<MenuMove>();
  protected readonly shortcuts = ROW_SHORTCUTS;
  protected readonly positions = MENU_POSITIONS_START;
  protected readonly headingId = `wl-row-moves-${++handles}`;
  /** Open while its menu is: the list keeps the handle drawn then. */
  protected readonly trigger = viewChild.required(CdkMenuTrigger);

  protected readonly label = computed(() => $localize`Move ${this.key()}:key:`);

  protected iconOf(move: MenuMove): IconName {
    if (move.kind !== 'list') return ICONS[move.kind];
    return move.to === 'backlog' ? 'backlog' : 'sprint';
  }
}
