import { Dialog, type DialogRef } from '@angular/cdk/dialog';
import { CdkMenuTrigger } from '@angular/cdk/menu';
import { createGlobalPositionStrategy } from '@angular/cdk/overlay';
import {
  Component,
  Injector,
  computed,
  inject,
  input,
  output,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon, type IconName } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuHeld } from '../ui/atoms/menu';
import { openDialog } from '../ui/molecules/confirm-dialog';
import type { CardMove } from './board';
import { MoveMenu, type MoveItem } from './move-menu';

/** Every way to move a card from the keyboard (plan decision 16), on its link and its handle. */
export const CARD_SHORTCUTS = 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight';

const ICONS: Readonly<Record<Exclude<CardMove['kind'], 'status'>, IconName>> = {
  up: 'arrow-up',
  down: 'arrow-down',
  top: 'to-top',
  bottom: 'to-bottom',
  backlog: 'backlog',
  copy: 'copy',
};

/** The group a move belongs to: the menu draws a separator between groups (board-c-moves frame 08). */
const groupOf = (move: CardMove): number =>
  move.kind === 'status' ? 0 : move.kind === 'backlog' ? 2 : move.kind === 'copy' ? 3 : 1;

/** The Move to button of a card and of a Done column row (board-c-moves frames 07 and 08; plan decision 16): a 24 px button named "Move FLT-449" (44 px below the split, where it is the only way to move), described by the board's keyboard sentence, that opens Move to (the shared `app-move-menu`): the allowed statuses with their glyphs, then the steps and edges, back to the backlog and the copy line, each group after a separator. Presentational: it emits the move picked. It is also the card's drag handle (the column makes it CDK's), drawn as a grip where a drag works and as "more" below the split. */
@Component({
  selector: 'app-board-handle',
  imports: [ButtonDirective, CdkMenuTrigger, Icon, MenuHeld, MoveMenu, NgTemplateOutlet],
  template: `
    <!-- Below 640 px Move to opens as a sheet at the window's foot (board-c-moves frame 30), else as a menu under the handle. -->
    @if (sheet()) {
      <button
        type="button"
        class="handle"
        appButton="ghost"
        size="sm"
        [attr.aria-haspopup]="'dialog'"
        [describedBy]="hintId()"
        [attr.aria-label]="label()"
        [attr.aria-keyshortcuts]="shortcuts()"
        (click)="openSheet()"
      >
        <ng-container [ngTemplateOutlet]="glyphs" />
      </button>
    } @else {
      <button
        type="button"
        class="handle"
        appButton="ghost"
        size="sm"
        [describedBy]="hintId()"
        [attr.aria-label]="label()"
        [attr.aria-keyshortcuts]="shortcuts()"
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="positions"
        [appMenuHeld]="held()"
      >
        <ng-container [ngTemplateOutlet]="glyphs" />
      </button>
    }
    <ng-template #glyphs
      ><app-icon class="glyph-grip" name="grip" /><app-icon class="glyph-more" name="more"
    /></ng-template>
    <ng-template #menu>
      <app-move-menu [items]="items()" (picked)="pick($event)" />
    </ng-template>
    <ng-template #sheetMenu>
      <div class="sheet">
        <app-move-menu [items]="items()" [key]="key()" (picked)="pick($event)" />
        <button type="button" class="cancel" appButton="line" size="md" (click)="closeSheet()" i18n>
          Cancel
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
    }
    /* 24 × 24 as drawn, through the button's public tokens. */
    .handle {
      --button-height: var(--handle);
      --button-width: var(--handle);
      --button-pad: 0;
      --button-pad-block: 0;
      color: var(--text2);
      cursor: grab;
    }
    /* The grip where a drag works; below the split, where Move to is the way, the "more" glyph (mockups report: a grip only where a drag works). */
    .glyph-more {
      display: none;
    }
    /* Open: the ring a control takes while its menu is open, as the backlog's handle (backlog-c frame 15). */
    .handle[aria-expanded='true'] {
      background-image: linear-gradient(var(--hover-veil), var(--hover-veil));
      box-shadow: var(--ring-open);
      color: var(--text);
    }
    /* Below the split the handle is the way to move a card (no drag): a 44 px target (board-c frame 09). */
    /* The sheet (board-c-moves frame 30): the panel surface across the window's foot, its 44 px rows, and a Cancel row. */
    .sheet {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      padding: var(--space-16) var(--space-8) var(--space-16);
      border-radius: var(--radius-panel) var(--radius-panel) 0 0;
      background: var(--panel);
      box-shadow: var(--menu-shadow);
    }
    .cancel {
      --button-height: var(--control-xxl);
      margin: 0 var(--space-6);
    }
    @media (width < 900px) {
      .handle {
        --button-height: var(--handle-hit);
        --button-width: var(--handle-hit);
        cursor: pointer;
      }
      .glyph-grip {
        display: none;
      }
      .glyph-more {
        display: inline-flex;
      }
    }
  `,
})
export class BoardHandle {
  /** The card's key: the button is named "Move FLT-449". */
  readonly key = input.required<string>();
  readonly moves = input.required<readonly CardMove[]>();
  /** The id of the board's keyboard sentence, which describes the button. */
  readonly hintId = input<string | null>(null);
  /** A drag just ended on it: the click that ends a drag opens nothing (as the backlog's handle). */
  readonly held = input(false);
  /** Below 640 px (the page says): Move to opens as a sheet. */
  readonly sheet = input(false);
  readonly picked = output<CardMove>();
  /** The keys that move it: all four on a card, Left and Right on a done row. */
  readonly shortcuts = input(CARD_SHORTCUTS);
  protected readonly positions = MENU_POSITIONS;
  protected readonly label = computed(() => $localize`Move ${this.key()}:key:`);
  /** Part A's words for the steps and edges (backlog-c frame 15), and the board's own. */
  private readonly words: Readonly<Record<Exclude<CardMove['kind'], 'status'>, string>> = {
    up: $localize`Move up`,
    down: $localize`Move down`,
    top: $localize`To the top`,
    bottom: $localize`To the bottom`,
    backlog: $localize`Back to the backlog`,
    copy: $localize`Copy line for assistant`,
  };
  protected readonly items = computed<MoveItem[]>(() =>
    this.moves().map((move) =>
      move.kind === 'status'
        ? { label: move.status.name, glyph: move.status.color, group: groupOf(move) }
        : { label: this.words[move.kind], icon: ICONS[move.kind], group: groupOf(move) },
    ),
  );

  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly sheetMenu = viewChild.required<TemplateRef<unknown>>('sheetMenu');
  private sheetRef: DialogRef<unknown> | null = null;

  protected pick(index: number): void {
    this.closeSheet();
    const move = this.moves()[index];
    if (move) this.picked.emit(move);
  }

  /** The sheet: a modal dialog over the veil at the window's foot, focus on its first move; Cancel, Escape or the veil close it and focus comes back to the handle. */
  protected openSheet(): void {
    if (this.sheetRef) return;
    this.sheetRef = openDialog(this.dialog, this.sheetMenu(), {
      positionStrategy: createGlobalPositionStrategy(this.injector).bottom('0').left('0'),
      width: '100%',
      hasBackdrop: true,
      backdropClass: 'wl-veil',
      panelClass: 'wl-move-sheet',
      ariaLabel: $localize`Move ${this.key()}:key: to`,
      autoFocus: '[role="menuitem"]',
      restoreFocus: true,
      injector: this.injector,
    });
    this.sheetRef.closed.subscribe(() => (this.sheetRef = null));
  }

  protected closeSheet(): void {
    this.sheetRef?.close();
  }
}
