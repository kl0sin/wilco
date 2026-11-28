import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output, viewChild } from '@angular/core';
import { Icon, type IconName } from '../ui/atoms/icon';
import { MENU_POSITIONS_START, MenuHeld } from '../ui/atoms/menu';
import { MoveMenu, type MoveItem } from './move-menu';
import { inBacklog, isGroup, type MenuMove } from './placement';

/** A move of the Move to menu with its words ("Move up", "Sprint 14 · active", "Backlog"); into an epic's group, the epic (its tag and key), and the words over its section. */
export interface LabelledMove extends MenuMove, Pick<MoveItem, 'epic' | 'meta' | 'section'> {
  label: string;
}

const FIND = $localize`Find a sprint or an epic`;
const HINT = $localize`Into an epic keeps its place in your order. Alt+Arrow moves it inside its group.`;

/** The shortcut of a backlog row, on its link and its Move to button (plan decision 30). */
export const ROW_SHORTCUTS = 'Alt+ArrowUp Alt+ArrowDown';

const ICONS: Readonly<Record<Exclude<MenuMove['kind'], 'list'>, IconName>> = {
  up: 'arrow-up',
  down: 'arrow-down',
  top: 'to-top',
  bottom: 'to-bottom',
};

/** The Move to button of a backlog row (backlog-c frames 08, 15 to 17 and 26; plan decision 30), drawn as "more": a menu button named "Move FLT-531" that opens Move to, the way a keyboard, a switch, a voice or a touch reaches every place a drag can. It draws no grip: the whole row is the drag's surface (the page's `PointerDrag`), and a press that starts on the button may still lift the row. Its items are the moves the list worked out, each only where it moves the row: one place up and down and the ends of the row's list, then, after a separator, every other list. A drag that just ended on it holds it, so the click that ends a drag does not open the menu. It lives after the row's link, so it paints over the link's stretched hit area and comes after the link in the tab order; the list puts it at the row's end: in a column of its own below the split and without hover, else out of sight until it holds keyboard focus or its menu is open, then over the face. */
@Component({
  selector: 'app-backlog-handle',
  host: { '[class.open]': 'trigger().isOpen()' },
  imports: [CdkMenuTrigger, Icon, MenuHeld, MoveMenu],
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
      <app-icon name="more" />
    </button>
    <ng-template #menu>
      <app-move-menu
        [items]="items()"
        [searchLabel]="grouped() ? find : null"
        [hint]="grouped() ? hint : null"
        (picked)="picked($event)"
      />
    </ng-template>
  `,
  styles: `
    :host {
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
      color: var(--text3);
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .handle:hover,
    .handle[aria-expanded='true'] {
      background: var(--hover-veil);
      color: var(--text);
    }
    /* Open: the ring a button that opens a menu takes (backlog-c frame 15). */
    .handle[aria-expanded='true'] {
      box-shadow: var(--ring-open);
    }
    /* Below the split the button is the way to move a row (drag is off): a 44 px target for touch (backlog-c frame 24, mockups report C2-I1). */
    @media (width < 900px) {
      .handle {
        inline-size: var(--handle-hit);
        block-size: var(--handle-hit);
      }
    }
  `,
})
export class BacklogHandle {
  /** The row's key: the button is named "Move FLT-531". */
  readonly key = input.required<string>();
  readonly moves = input.required<readonly LabelledMove[]>();
  /** A drag just ended: the click that may follow opens nothing. */
  readonly held = input(false);
  /** A row of the grouped backlog: Move to is found by typing and says how joining an epic works (epics design). */
  readonly grouped = input(false);
  readonly pick = output<MenuMove>();
  protected readonly find = FIND;
  protected readonly hint = HINT;
  protected readonly shortcuts = ROW_SHORTCUTS;
  protected readonly positions = MENU_POSITIONS_START;
  /** Open while its menu is: the list keeps the button drawn then. */
  protected readonly trigger = viewChild.required(CdkMenuTrigger);

  protected readonly label = computed(() => $localize`Move ${this.key()}:key:`);
  /** One place up and down and the ends first, then every other list after a separator. */
  protected readonly items = computed<MoveItem[]>(() =>
    this.moves().map((move) => ({
      label: move.label,
      icon: iconOf(move),
      group: move.kind !== 'list' ? 0 : isGroup(move.to) ? 2 : 1,
      ...(move.epic ? { epic: move.epic } : {}),
      ...(move.meta ? { meta: move.meta } : {}),
      ...(move.section ? { section: move.section } : {}),
    })),
  );

  protected picked(index: number): void {
    const move = this.moves()[index];
    if (move) this.pick.emit(move);
  }
}

function iconOf(move: MenuMove): IconName {
  if (move.kind !== 'list') return ICONS[move.kind];
  return inBacklog(move.to) ? 'backlog' : 'sprint';
}
