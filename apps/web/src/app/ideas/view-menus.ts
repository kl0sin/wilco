import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { CdkConnectedOverlay } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { BoardField, CreateBoardField, IdeasBoard, PutBoardView } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { ColumnsPanel, type FieldResult, type OptionsBody } from './columns-panel';

interface Choice {
  value: string;
  label: string;
}

const BUILT_IN_GROUPS: Readonly<Record<string, string>> = {
  owner: $localize`Owner`,
  stage: $localize`Stage`,
  health: $localize`Health`,
  none: $localize`Nothing`,
};
/** The built-in sorts with their one direction (ideas design, "Sort"). */
const BUILT_IN_SORTS: readonly Choice[] = [
  { value: 'rank', label: $localize`Our order` },
  { value: 'health', label: $localize`Health, worst first` },
  { value: 'delivery', label: $localize`Delivery, furthest first` },
  { value: 'update', label: $localize`Latest update, newest first` },
  { value: 'title', label: $localize`Title` },
  { value: 'updated', label: $localize`Updated, newest first` },
];
/** The kinds a list can be sorted by: never one an idea holds several values of. */
const SORTABLE: ReadonlySet<string> = new Set(['select', 'number', 'date', 'text', 'user']);
const scale = (field: BoardField) => field.type === 'select' && field.look === 'scale';

/** A field's sort in words: a scale and a number highest first (a scale's other way offered beside it); the other way of anything else, as a stored view may hold it, by its kind. */
function sortWords(field: BoardField, reverse: boolean): string {
  const name = field.name;
  if (scale(field) || field.type === 'number')
    return reverse
      ? $localize`${name}:name:, lowest first`
      : $localize`${name}:name:, highest first`;
  if (!reverse) return name;
  if (field.type === 'date') return $localize`${name}:name:, latest first`;
  if (field.type === 'select') return $localize`${name}:name:, last option first`;
  return $localize`${name}:name:, Z to A`;
}

/** The menus' distance from their button (MENU_POSITIONS) and the window margin the app's overlays keep. */
const MENU_OFFSET = 8;
const MENU_MARGIN = 16;
/** MENU_POSITIONS for a panel that carries the window's margin as its own (`.panel`'s block margin): the CDK menu places its pane inside the window, margin and all, and the panel stands 8 px from its button as every menu does. */
const MARGINED_POSITIONS = MENU_POSITIONS.map((position) => ({
  ...position,
  offsetY: (position.offsetY ?? 0) + (position.originY === 'bottom' ? -MENU_MARGIN : MENU_MARGIN),
}));

/**
 * How the Ideas list is drawn (ideas design, "The header", "Sort", "Columns"; the prototype's `.vctl`): Group and Sort as quiet text buttons with their value in semibold ("Group: Horizon", "Sort: Our order") opening the app's menus of radio items, then a hairline and Columns, which opens the Columns panel (`app-columns-panel`) as a non-modal dialog on the app's menu panel, focus kept inside it until Escape or a click outside. Group offers the board's list and person fields, owner, stage, health or nothing (never a field an idea holds several values of); Sort offers our order, the built-ins with their directions and each shown field, a scale both ways, and says out of our order how to move ideas by hand. Below 640 px the three are one "View" menu: Group by, Sort, then "Columns…". Presentational: it emits the view the person chose; the page keeps it.
 */
@Component({
  selector: 'app-idea-view-menus',
  imports: [
    ButtonDirective,
    CdkConnectedOverlay,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemRadio,
    CdkMenuTrigger,
    CdkTrapFocus,
    ColumnsPanel,
    Icon,
    MenuItem,
    MenuPanel,
  ],
  template: `
    <div class="wide" role="group" aria-label="How the list is drawn" i18n-aria-label>
      <button
        type="button"
        appButton="ghost"
        size="md"
        #groupButton
        class="ctl"
        [title]="groupTitle()"
        [cdkMenuTriggerFor]="groupMenu"
        [cdkMenuPosition]="menuPositions"
        (cdkMenuOpened)="measure(groupButton)"
      >
        <span
          ><ng-container i18n>Group:</ng-container>&ngsp;<b>{{ groupName() }}</b></span
        >
      </button>
      <button
        type="button"
        appButton="ghost"
        size="md"
        #sortButton
        class="ctl"
        [title]="sortTitle()"
        [cdkMenuTriggerFor]="sortMenu"
        [cdkMenuPosition]="menuPositions"
        (cdkMenuOpened)="measure(sortButton)"
      >
        <span
          ><ng-container i18n>Sort:</ng-container>&ngsp;<b>{{ sortName() }}</b></span
        >
      </button>
      <span class="sep" aria-hidden="true"></span>
      <button
        #columnsButton
        type="button"
        appButton="ghost"
        size="md"
        class="ctl"
        [attr.aria-haspopup]="'dialog'"
        [attr.aria-expanded]="columnsOpen()"
        (click)="toggleColumns(columnsButton)"
      >
        <span i18n>Columns</span>
      </button>
    </div>
    <button
      #viewButton
      type="button"
      appButton="ghost"
      size="md"
      class="ctl view"
      [cdkMenuTriggerFor]="viewMenu"
      [cdkMenuPosition]="menuPositions"
      (cdkMenuOpened)="measure(viewButton)"
    >
      <span i18n>View</span><app-icon name="chevron-down" [size]="10" />
    </button>

    <ng-template #groupMenu>
      <div
        appMenuPanel
        class="panel"
        [style.--menu-room.px]="room()"
        cdkMenu
        aria-label="Group by"
        i18n-aria-label
      >
        <p class="heading" aria-hidden="true" i18n>Group by</p>
        @for (choice of groups(); track choice.value) {
          <button
            type="button"
            cdkMenuItemRadio
            appMenuItem
            [cdkMenuItemChecked]="choice.value === board().view.group"
            (cdkMenuItemTriggered)="choose({ group: choice.value })"
          >
            {{ choice.label }}
          </button>
        }
      </div>
    </ng-template>
    <ng-template #sortMenu>
      <div appMenuPanel class="panel" [style.--menu-room.px]="room()">
        <div cdkMenu class="items" aria-label="Sort" i18n-aria-label>
          <p class="heading" aria-hidden="true" i18n>Sort</p>
          @for (choice of sorts(); track choice.value) {
            <button
              type="button"
              cdkMenuItemRadio
              appMenuItem
              [cdkMenuItemChecked]="choice.value === board().view.sort"
              (cdkMenuItemTriggered)="choose({ sort: choice.value })"
            >
              {{ choice.label }}
            </button>
          }
        </div>
        @if (board().view.sort !== 'rank') {
          <p class="hint" i18n>Back to our order to move ideas by hand</p>
        }
      </div>
    </ng-template>
    <ng-template #viewMenu>
      <div appMenuPanel class="panel" [style.--menu-room.px]="room()" cdkMenu>
        <div cdkMenuGroup class="items" aria-label="Group by" i18n-aria-label>
          <p class="heading" aria-hidden="true" i18n>Group by</p>
          @for (choice of groups(); track choice.value) {
            <button
              type="button"
              cdkMenuItemRadio
              appMenuItem
              [cdkMenuItemChecked]="choice.value === board().view.group"
              (cdkMenuItemTriggered)="choose({ group: choice.value })"
            >
              {{ choice.label }}
            </button>
          }
        </div>
        <div cdkMenuGroup class="items divided" aria-label="Sort" i18n-aria-label>
          <p class="heading" aria-hidden="true" i18n>Sort</p>
          @for (choice of sorts(); track choice.value) {
            <button
              type="button"
              cdkMenuItemRadio
              appMenuItem
              [cdkMenuItemChecked]="choice.value === board().view.sort"
              (cdkMenuItemTriggered)="choose({ sort: choice.value })"
            >
              {{ choice.label }}
            </button>
          }
        </div>
        <div cdkMenuGroup class="items divided">
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            (cdkMenuItemTriggered)="openColumns(viewButton)"
            i18n
          >
            Columns…
          </button>
        </div>
      </div>
    </ng-template>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="anchor() ?? host"
      [cdkConnectedOverlayOpen]="columnsOpen()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="16"
      [cdkConnectedOverlayDisableClose]="true"
      (overlayOutsideClick)="closeColumns(false)"
      (detach)="closeColumns(true)"
      (attach)="enterColumns()"
      (overlayKeydown)="columnsKey($event)"
    >
      <div
        class="wl-menu-panel columns"
        role="dialog"
        aria-label="Columns"
        i18n-aria-label
        cdkTrapFocus
      >
        <app-columns-panel
          [board]="board()"
          [add]="add()"
          [saveOptions]="saveOptions()"
          (columns)="choose({ columns: $event })"
          (added)="addedField($event)"
        />
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      --view-button-max: 120px;
      display: flex;
      align-items: center;
      margin-inline-start: auto;
    }
    .wide {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    /* Quiet text buttons on the filter bar's line (the prototype's .chipf): no fill and no ring at rest, the value in semibold. */
    .ctl {
      gap: var(--space-6);
      max-inline-size: var(--view-button-max);
      padding-inline: var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-medium);
      color: var(--text2);
      white-space: nowrap;
    }
    /* A long value ("Effort, lowest first") is cut, whole in the button's title, so the line holds at 1440 (the prototype's .chipf cuts at 260). */
    .ctl > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ctl:hover,
    .ctl[aria-expanded='true'] {
      color: var(--text);
    }
    .ctl b {
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .sep {
      --sep-width: 1px;
      inline-size: var(--sep-width);
      block-size: var(--space-18);
      margin-inline: var(--space-2);
      background: var(--hairline2);
    }
    .view {
      display: none;
    }
    .panel {
      --menu-min-width: 220px;
      max-inline-size: calc(100vw - 2 * var(--space-16));
      --view-menu-tallest: 520px;
      /* Never past the window's 16 px margin on the side it opens to: the margin is the panel's own (MARGINED_POSITIONS), so the menu opens on a side only where panel and margin fit, and its height is capped to the larger side's room (measure()), which holds the panel's padding too. */
      box-sizing: border-box;
      margin-block: var(--space-16);
      max-block-size: min(var(--view-menu-tallest), 70dvh, var(--menu-room, 70dvh));
      overflow-y: auto;
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      outline: none;
    }
    .divided {
      margin-block-start: var(--space-6);
      padding-block-start: var(--space-6);
      box-shadow: var(--divider);
    }
    .heading,
    .hint {
      margin: 0;
      padding: var(--space-4) var(--space-10);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .heading {
      font-weight: var(--fw-semibold);
    }
    .columns {
      --menu-min-width: 0;
      /* The prototype's .cols: 340 wide; at most 640 tall, scrolling inside. */
      --columns-width: 340px;
      --columns-tallest: 640px;
      inline-size: min(var(--columns-width), 100vw - 2 * var(--space-16));
      max-block-size: min(var(--columns-tallest), 75dvh);
      overflow-y: auto;
      padding: var(--space-8) var(--space-6) var(--space-6);
    }
    @media (width < 640px) {
      .wide {
        display: none;
      }
      .view {
        display: inline-flex;
      }
    }
  `,
})
export class ViewMenus {
  readonly board = input.required<IdeasBoard>();
  readonly add = input.required<(body: CreateBoardField) => Promise<FieldResult>>();
  readonly saveOptions =
    input.required<(field: BoardField, body: OptionsBody) => Promise<FieldResult>>();
  /** The view the person chose. */
  readonly changed = output<PutBoardView>();
  /** A field added from Columns. */
  readonly added = output<BoardField>();

  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly panel = viewChild(ColumnsPanel);
  private readonly overlay = viewChild(CdkConnectedOverlay);
  protected readonly positions = MENU_POSITIONS;
  protected readonly menuPositions = MARGINED_POSITIONS;
  protected readonly columnsOpen = signal(false);
  /** The height Group's, Sort's or the View menu's panel may take: the larger room under or over its button, less the menu's 8 px offset and the window's 16 px margin, which other overlays keep with a viewport margin and a CDK menu cannot. Measured as the menu opens, before it is placed, so it opens on the side that holds it and never touches the window's edge. */
  protected readonly room = signal<number | null>(null);
  protected readonly anchor = signal<HTMLElement | null>(null);

  protected measure(button: HTMLElement): void {
    const { top, bottom } = button.getBoundingClientRect();
    this.room.set(Math.max(window.innerHeight - bottom, top) - MENU_OFFSET - MENU_MARGIN);
  }

  private readonly fieldOf = (id: string) =>
    this.board().fields.find((field) => `field:${field.id}` === id);

  /** The horizon first, then owner, stage and health, the other list fields, the person fields, nothing. */
  protected readonly groups = computed<Choice[]>(() => {
    const fields = this.board().fields;
    const choice = (field: BoardField): Choice => ({
      value: `field:${field.id}`,
      label: field.name,
    });
    const lists = fields.filter((field) => field.type === 'select');
    return [
      ...lists.filter((field) => field.role === 'horizon').map(choice),
      ...['owner', 'stage', 'health'].map((value) => ({ value, label: BUILT_IN_GROUPS[value]! })),
      ...lists.filter((field) => field.role !== 'horizon').map(choice),
      ...fields.filter((field) => field.type === 'user').map(choice),
      { value: 'none', label: BUILT_IN_GROUPS['none']! },
    ];
  });
  protected readonly groupName = computed(() => {
    const group = this.board().view.group;
    return BUILT_IN_GROUPS[group] ?? this.fieldOf(group)?.name ?? BUILT_IN_GROUPS['stage']!;
  });

  /** Our order and the built-ins, then each shown field in column order (a scale both ways), and the field sorted by now if it is not shown. */
  protected readonly sorts = computed<Choice[]>(() => {
    const { view } = this.board();
    const fields = view.columns
      .map((column) => this.fieldOf(column))
      .filter((field): field is BoardField => !!field && SORTABLE.has(field.type));
    const choices = [...BUILT_IN_SORTS];
    for (const field of fields) {
      choices.push({ value: `field:${field.id}`, label: sortWords(field, false) });
      if (scale(field))
        choices.push({ value: `field:${field.id}:reverse`, label: sortWords(field, true) });
    }
    if (!choices.some((choice) => choice.value === view.sort)) {
      const current = this.current();
      if (current) choices.push({ value: view.sort, label: current });
    }
    return choices;
  });
  /** The sort chosen, in words, when it is a field's. */
  private readonly current = computed(() => {
    const match = /^field:([0-9a-f-]{36})(:reverse)?$/.exec(this.board().view.sort);
    const field = match ? this.fieldOf(`field:${match[1]}`) : undefined;
    return field && match ? sortWords(field, match[2] !== undefined) : null;
  });
  protected readonly sortName = computed(() => {
    const sort = this.board().view.sort;
    return (
      BUILT_IN_SORTS.find((choice) => choice.value === sort)?.label ??
      this.current() ??
      BUILT_IN_SORTS[0]!.label
    );
  });

  protected readonly groupTitle = computed(() => $localize`Group: ${this.groupName()}:value:`);
  protected readonly sortTitle = computed(() => $localize`Sort: ${this.sortName()}:value:`);

  protected choose(change: {
    columns?: PutBoardView['columns'];
    group?: string;
    sort?: string;
  }): void {
    const { columns, group, sort } = this.board().view;
    this.changed.emit({ columns, group, sort, ...change } as PutBoardView);
  }

  protected toggleColumns(button: HTMLElement): void {
    if (this.columnsOpen()) this.closeColumns(true);
    else this.openColumns(button);
  }

  protected openColumns(button: HTMLElement): void {
    this.anchor.set(button);
    this.columnsOpen.set(true);
  }

  /** The panel's size while open: Options and Add a field are not as tall as the columns, so it is placed again whenever it changes, pushed back inside the window's margins. */
  private sizes: ResizeObserver | null = null;

  /** Into the panel, on its first checkbox. */
  protected enterColumns(): void {
    afterNextRender(
      () => {
        this.panel()?.focus();
        const overlay = this.overlay()?.overlayRef;
        const pane = overlay?.overlayElement.firstElementChild;
        if (!overlay || !pane || typeof ResizeObserver === 'undefined') return;
        this.sizes = new ResizeObserver(() => overlay.updatePosition());
        this.sizes.observe(pane);
      },
      { injector: this.injector },
    );
  }

  /** Escape outside a form closes the panel, focus back on what opened it; a form's own Escape goes back to the columns. */
  protected columnsKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || (event.target as Element | null)?.closest('form')) return;
    event.preventDefault();
    this.closeColumns(true);
  }

  /** `refocus` puts focus back on the button that opened it; a click outside leaves it where the person clicked. */
  closeColumns(refocus: boolean): void {
    if (!this.columnsOpen()) return;
    this.sizes?.disconnect();
    this.sizes = null;
    this.columnsOpen.set(false);
    const anchor = this.anchor();
    if (refocus && anchor) {
      // At 390 the View menu's own button: the menu is gone, its trigger stays.
      anchor.focus();
    }
  }

  /** A list or person field added: the panel closes so its menu can open on the first row; any other (several of a list too, which the row only reads) stays in the panel, its checkbox focused. */
  protected addedField(field: BoardField): void {
    if (field.type === 'select' || field.type === 'user') this.closeColumns(false);
    this.added.emit(field);
  }
}
