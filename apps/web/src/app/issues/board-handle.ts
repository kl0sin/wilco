import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon, type IconName } from '../ui/atoms/icon';
import { MENU_POSITIONS } from '../ui/atoms/menu';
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

/** The Move to button of a card and of a done panel row (board-c-moves frames 07 and 08; plan decision 16): a 24 px button named "Move FLT-449" (44 px below the split, where it is the only way to move), described by the board's keyboard sentence, that opens Move to (the shared `app-move-menu`): the allowed statuses with their glyphs, then the steps and edges, back to the backlog and the copy line, each group after a separator. Presentational: it emits the move picked. Task 14 makes it the drag handle too; until then it shows the "more" glyph. */
@Component({
  selector: 'app-board-handle',
  imports: [ButtonDirective, CdkMenuTrigger, Icon, MoveMenu],
  template: `
    <button
      type="button"
      class="handle"
      appButton="ghost"
      size="sm"
      [describedBy]="hintId()"
      [attr.aria-label]="label()"
      [attr.aria-keyshortcuts]="shortcuts"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="positions"
    >
      <app-icon name="more" />
    </button>
    <ng-template #menu>
      <app-move-menu [items]="items()" (picked)="pick($event)" />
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
    }
    /* Open: the ring a control takes while its menu is open, as the backlog's handle (backlog-c frame 15). */
    .handle[aria-expanded='true'] {
      background-image: linear-gradient(var(--hover-veil), var(--hover-veil));
      box-shadow: var(--ring-open);
      color: var(--text);
    }
    /* Below the split the handle is the way to move a card (no drag): a 44 px target (board-c frame 09). */
    @media (width < 900px) {
      .handle {
        --button-height: var(--handle-hit);
        --button-width: var(--handle-hit);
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
  readonly picked = output<CardMove>();
  protected readonly shortcuts = CARD_SHORTCUTS;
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

  protected pick(index: number): void {
    const move = this.moves()[index];
    if (move) this.picked.emit(move);
  }
}
