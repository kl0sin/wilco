import { CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, input, output } from '@angular/core';
import { Icon, type IconName } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { MenuItem, MenuPanel } from '../ui/atoms/menu';
import { StatusGlyph } from '../ui/atoms/status-glyph';

/** One item of Move to: its words, its picture (a status's glyph by its palette token, or an icon) and its group; a separator stands between two groups. */
export interface MoveItem {
  label: string;
  glyph?: string;
  icon?: IconName;
  group: number;
}

let menus = 0;

/** The Move to menu of a handle (backlog-c frames 15 to 18, board-c-moves frames 07 and 08): the "Move to" heading that names the menu, then the items, each with its glyph or icon, a separator between groups. As wide as the select's panel, so a long name wraps inside it; 44 px rows below the split, where the handle is the way to move. One part for the backlog row's handle and the board's; it emits the index of the item picked. Rendered inside the handle's menu template. */
@Component({
  selector: 'app-move-menu',
  imports: [CdkMenu, CdkMenuItem, Icon, IssueKey, MenuItem, MenuPanel, StatusGlyph],
  template: `
    <div appMenuPanel class="moves" [class.sheet]="key() !== null">
      @if (key(); as key) {
        <p class="heading" [id]="headingId" i18n>Move <app-issue-key size="md" [key]="key" /> to</p>
      } @else {
        <p class="heading" [id]="headingId" i18n>Move to</p>
      }
      <div cdkMenu class="items" [attr.aria-labelledby]="headingId">
        @for (item of items(); track $index; let i = $index) {
          @if (i > 0 && item.group !== items()[i - 1]?.group) {
            <div class="separator" role="separator"></div>
          }
          <button type="button" appMenuItem cdkMenuItem (cdkMenuItemTriggered)="picked.emit(i)">
            <span class="move">
              @if (item.glyph; as glyph) {
                <app-status-glyph [color]="glyph" />
              } @else if (item.icon; as icon) {
                <app-icon [name]="icon" />
              }
              <span>{{ item.label }}</span>
            </span>
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .moves {
      max-inline-size: var(--menu-min-width);
    }
    /* In a sheet (board-c-moves frame 30): as wide as the sheet, without a panel's own frame, its heading the sheet's title. */
    .moves.sheet {
      max-inline-size: none;
      padding: 0;
      box-shadow: none;
      background: none;
    }
    .sheet .heading {
      padding: var(--space-4) var(--space-10) var(--space-10);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
      color: var(--text);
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
      overflow-wrap: anywhere;
    }
    .move app-icon,
    .move app-status-glyph {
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
export class MoveMenu {
  readonly items = input.required<readonly MoveItem[]>();
  /** In a sheet below 640 px, the menu is titled with the issue it moves: "Move FLT-509 to" (board-c-moves frame 30). */
  readonly key = input<string | null>(null);
  readonly picked = output<number>();
  protected readonly headingId = `wl-moves-${++menus}`;
}
