import { CdkMenu, CdkMenuItem, MENU_STACK } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Icon, type IconName } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { MenuItem, MenuPanel } from '../ui/atoms/menu';
import { SearchField } from '../ui/atoms/search-field';
import { StatusGlyph } from '../ui/atoms/status-glyph';

/** One item of Move to: its words, its picture (a status's glyph by its palette token, or an icon) and its group; a separator stands between two groups. */
export interface MoveItem {
  label: string;
  glyph?: string;
  icon?: IconName;
  /** An epic: its tag's glyph (the name hidden) before the label, and its key after it (`meta`). */
  epic?: EpicRef;
  meta?: string;
  group: number;
  /** Words over the group this item starts ("Into a sprint", "Into an epic"). */
  section?: string;
}

let menus = 0;
/** The least room between the menu and the window's edges. */
const KEEP_IN = 8;

/** The Move to menu of a handle (backlog-c frames 15 to 18, board-c-moves frames 07 and 08): the "Move to" heading that names the menu, then the items, each with its glyph or icon, a separator between groups. As wide as the select's panel, so a long name wraps inside it; 44 px rows below the split, where the handle is the way to move. One part for the backlog row's handle and the board's; it emits the index of the item picked. Rendered inside the handle's menu template. */
@Component({
  selector: 'app-move-menu',
  imports: [
    CdkMenu,
    CdkMenuItem,
    EpicTag,
    Icon,
    IssueKey,
    MenuItem,
    MenuPanel,
    SearchField,
    StatusGlyph,
  ],
  template: `
    <div
      appMenuPanel
      class="moves"
      [class.sheet]="key() !== null"
      [attr.data-cdk-menu-stack-id]="searchLabel() ? stack?.id : null"
    >
      @if (key(); as key) {
        <p class="heading" [id]="headingId" i18n>Move <app-issue-key size="md" [key]="key" /> to</p>
      } @else {
        <p class="heading" [id]="headingId" i18n>Move to</p>
      }
      @if (searchLabel(); as label) {
        <!-- Found by typing (epics design, Move to): Arrow Down goes on into the items. -->
        <app-search-field
          class="find"
          size="md"
          [label]="label"
          [(value)]="query"
          (keydown)="findKey($event, menu)"
          (focusin)="stack?.setHasFocus(true)"
          (focusout)="stack?.setHasFocus(false)"
        />
      }
      <div cdkMenu #menu="cdkMenu" class="items" [attr.aria-labelledby]="headingId">
        @for (shown of shown(); track shown.index; let i = $index) {
          @let item = shown.item;
          @if (i > 0 && item.group !== shown.after?.group) {
            <div class="separator" role="separator"></div>
          }
          @if (item.section && (i === 0 || item.group !== shown.after?.group)) {
            <p class="section" aria-hidden="true">{{ item.section }}</p>
          }
          <button
            type="button"
            appMenuItem
            cdkMenuItem
            (cdkMenuItemTriggered)="picked.emit(shown.index)"
          >
            <span class="move">
              @if (item.glyph; as glyph) {
                <app-status-glyph [color]="glyph" />
              } @else if (item.epic; as epic) {
                <app-epic-tag [epic]="epic" name="hidden" aria-hidden="true" />
              } @else if (item.icon; as icon) {
                <app-icon [name]="icon" />
              }
              <span class="label" [class.clamped]="item.epic">{{ item.label }}</span>
              @if (item.meta; as meta) {
                &ngsp;<span class="meta">{{ meta }}</span>
              }
            </span>
          </button>
        }
      </div>
      @if (hint(); as hint) {
        <p class="hint">{{ hint }}</p>
      }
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
    .move app-status-glyph,
    .move app-epic-tag {
      flex: none;
      margin-block-start: var(--space-2);
      color: var(--text2);
    }
    .label {
      flex: 1;
    }
    /* An epic's name on two lines at most; the item's name keeps it whole. */
    .label.clamped {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }
    /* Kept inside the window (keepIn): the items scroll between the field and the sentence. */
    .moves.kept .items {
      flex: 1 1 auto;
      min-block-size: 0;
      overflow-y: auto;
    }
    .meta {
      flex: none;
      font-family: var(--font-mono);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    .find {
      margin: 0 var(--space-4) var(--space-6);
    }
    .section,
    .hint {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-2);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .section {
      font-weight: var(--fw-semibold);
    }
    .hint {
      padding-block: var(--space-8) var(--space-4);
      max-inline-size: var(--menu-min-width);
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
  /** The search field's label and placeholder; none, no field. */
  readonly searchLabel = input<string | null>(null);
  /** A sentence under the items. */
  readonly hint = input<string | null>(null);
  readonly picked = output<number>();
  protected readonly headingId = `wl-moves-${++menus}`;
  protected readonly query = signal('');
  /** The items whose words hold what was typed, each with its index in `items` and the item shown before it. */
  protected readonly shown = computed(() => {
    const words = this.query().trim().toLowerCase();
    const found = this.items()
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => `${item.label} ${item.meta ?? ''}`.toLowerCase().includes(words));
    return found.map((each, i) => ({ ...each, after: found[i - 1]?.item }));
  });

  /** The menu's stack: the field is outside the items, so it tells the stack it holds focus (or the menu would close) and closes it on a second Escape. */
  protected readonly stack = inject(MENU_STACK, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // After the overlay has placed the menu (its own afterNextRender, in an earlier phase).
    afterNextRender({ read: () => this.keepIn() });
    // Found by typing: the field takes focus once the menu is open, as a searchable select's does; not on a touch screen, where it would raise the keyboard over the items.
    afterNextRender(() => {
      if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return;
      setTimeout(() => this.host.querySelector<HTMLInputElement>('.find input')?.focus());
    });
  }

  /** Keeps the menu 8 px inside the window, as the drag keeps its copy (`keptIn`): one taller than the room on its side of the handle keeps the edge it was placed by and scrolls its items. Not in a sheet, which places itself. */
  private keepIn(): void {
    const pane = this.host.closest<HTMLElement>('.cdk-overlay-pane');
    const panel = this.host.querySelector<HTMLElement>('.moves');
    if (!pane || !panel || panel.classList.contains('sheet')) return;
    const at = pane.getBoundingClientRect();
    const top = Math.max(at.top, KEEP_IN);
    const bottom = Math.min(at.bottom, innerHeight - KEEP_IN);
    if (top === at.top && bottom === at.bottom) return;
    panel.classList.add('kept');
    panel.style.marginBlockStart = `${top - at.top}px`;
    panel.style.maxBlockSize = `${bottom - top}px`;
  }

  /** Arrow Down goes on into the items (the first shown); Escape clears what was typed, then closes. */
  protected findKey(event: KeyboardEvent, menu: CdkMenu): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      menu.focusFirstItem('keyboard');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (this.query()) this.query.set('');
      else this.stack?.closeAll({ focusParentTrigger: true });
    }
  }
}
